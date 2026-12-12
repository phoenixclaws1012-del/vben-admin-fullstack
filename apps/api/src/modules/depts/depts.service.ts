import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { DataScopeService } from '../data-scope/data-scope.service';
import { RoleEntity } from '../roles/entities/role.entity';
import { UserEntity } from '../users/entities/user.entity';
import { CreateDeptDto } from './dto/create-dept.dto';
import { UpdateDeptDto } from './dto/update-dept.dto';
import { DeptLeaderLogEntity } from './entities/dept-leader-log.entity';
import { DeptEntity } from './entities/dept.entity';

/**
 * 部门服务：负责部门树的查询与维护。
 */
@Injectable()
export class DeptsService {
  constructor(
    @InjectRepository(DeptEntity)
    private readonly repo: Repository<DeptEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(DeptLeaderLogEntity)
    private readonly leaderLogRepo: Repository<DeptLeaderLogEntity>,
    private readonly dataScope: DataScopeService,
  ) {}

  /**
   * 创建部门。
   *
   * @param body 部门信息
   * @param operator 当前登录用户，用于数据范围校验
   */
  async create(body: CreateDeptDto, operator: AuthUser) {
    const scope = await this.dataScope.resolve(operator);
    if (!scope.all) {
      this.dataScope.assertDeptAccessible(
        scope,
        body?.pid,
        '只能在自己可见的部门下创建子部门',
      );
    }
    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('部门名称不能为空');
    const leaderId = body?.leaderId ? String(body.leaderId) : null;
    await this.assertValidLeader(leaderId);
    const entity = this.repo.create({
      name,
      pid: body?.pid ?? null,
      leaderId,
      // 绑定用户后不再保留历史文本，避免两个来源展示不一致
      leader: leaderId ? null : (body?.leader ?? null),
      phone: body?.phone ?? null,
      email: body?.email ?? null,
      status: Number(body?.status ?? 1),
      remark: body?.remark ?? null,
      sort: Number(body?.sort ?? 0),
    });
    const saved = await this.repo.save(entity);
    if (saved.leaderId) {
      // 新建即带负责人时也留一条记录，保证履历完整
      await this.recordLeaderChange(
        saved,
        null,
        null,
        saved.leaderId,
        operator,
      );
    }
    return saved;
  }

  /**
   * 查询部门的负责人变更记录，按时间倒序。
   *
   * @param id 部门 ID
   * @param operator 当前登录用户，用于数据范围校验
   * @param limit 最多返回条数
   */
  async leaderLogs(id: string, operator: AuthUser, limit = 50) {
    const dept = await this.repo.findOne({ where: { id } });
    if (!dept) throw new NotFoundException('部门不存在');
    const scope = await this.dataScope.resolve(operator);
    this.dataScope.assertDeptAccessible(scope, dept.id);
    const take = Math.min(200, Math.max(1, Number(limit) || 50));
    return this.leaderLogRepo.find({
      order: { createTime: 'DESC' },
      take,
      where: { deptId: id },
    });
  }

  /**
   * 合并部门：把源部门整体并入目标部门后删除源部门。
   *
   * 迁移内容包括用户归属、子部门父级、角色自定义数据范围里的部门 ID；
   * 目标部门没有负责人时继承源部门负责人。两个部门都必须在数据范围内，
   * 且目标不能是源的下级，避免形成环。
   *
   * @param sourceId 源部门 ID
   * @param targetId 目标部门 ID
   * @param operator 当前登录用户
   */
  async merge(sourceId: string, targetId: string, operator: AuthUser) {
    if (sourceId === targetId) {
      throw new BadRequestException('不能把部门合并到自身');
    }
    const [source, target, all] = await Promise.all([
      this.repo.findOne({ where: { id: sourceId } }),
      this.repo.findOne({ where: { id: targetId } }),
      this.repo.find(),
    ]);
    if (!source || !target) throw new NotFoundException('部门不存在');
    const scope = await this.dataScope.resolve(operator);
    this.dataScope.assertDeptAccessible(scope, sourceId, '无权合并该部门');
    this.dataScope.assertDeptAccessible(scope, targetId, '无权合并到该部门');

    const parentMap = new Map(all.map((item) => [item.id, item.pid]));
    let cursor = target.pid;
    while (cursor) {
      if (cursor === sourceId) {
        throw new BadRequestException('不能合并到自己的下级部门');
      }
      cursor = parentMap.get(cursor) ?? null;
    }

    return this.repo.manager.transaction(async (manager) => {
      const users = await manager.update(
        UserEntity,
        { deptId: sourceId },
        { deptId: targetId },
      );
      const children = await manager.update(
        DeptEntity,
        { pid: sourceId },
        { pid: targetId },
      );

      const roles = await manager.getRepository(RoleEntity).find();
      let roleCount = 0;
      for (const role of roles) {
        if (!Array.isArray(role.deptIds) || !role.deptIds.includes(sourceId)) {
          continue;
        }
        const next = [
          ...new Set(
            role.deptIds.map((id) => (id === sourceId ? targetId : id)),
          ),
        ];
        await manager.update(RoleEntity, role.id, { deptIds: next });
        roleCount += 1;
      }

      let leaderMoved = false;
      if (source.leaderId && !target.leaderId) {
        await manager.update(DeptEntity, targetId, {
          leader: null,
          leaderId: source.leaderId,
        });
        leaderMoved = true;
      }

      await manager.delete(DeptEntity, sourceId);
      return {
        users: users.affected ?? 0,
        children: children.affected ?? 0,
        roles: roleCount,
        leaderMoved,
      };
    });
  }

  /**
   * 删除部门；存在子部门或关联用户时拒绝删除。
   *
   * @param id 部门 ID
   * @param operator 当前登录用户，用于数据范围校验
   */
  async remove(id: string, operator: AuthUser) {
    const dept = await this.repo.findOne({ where: { id } });
    if (!dept) throw new NotFoundException('部门不存在');
    const scope = await this.dataScope.resolve(operator);
    this.dataScope.assertDeptAccessible(scope, dept.id);
    const children = await this.repo.count({ where: { pid: id } });
    if (children > 0) {
      throw new BadRequestException('该部门下存在子部门，无法删除');
    }
    const users = await this.userRepo.count({ where: { deptId: id } });
    if (users > 0) {
      throw new BadRequestException('该部门下存在用户，无法删除');
    }
    await this.repo.remove(dept);
    return null;
  }

  /**
   * 查询部门树，按 sort 升序组装父子层级。
   *
   * 非全部数据范围只返回可见部门；父节点不可见时，该部门作为根节点展示。
   *
   * @param operator 当前登录用户
   */
  async tree(operator: AuthUser) {
    const scope = await this.dataScope.resolve(operator);
    let rows = await this.repo.find({ order: { sort: 'ASC' } });
    if (!scope.all) {
      rows = rows.filter((row) => scope.deptIds.includes(row.id));
    }
    const leaderMap = await this.buildLeaderMap(rows);
    const nodes = new Map<string, any>();
    for (const row of rows) {
      const leader = row.leaderId ? leaderMap.get(row.leaderId) : undefined;
      nodes.set(row.id, {
        ...row,
        // 优先展示绑定用户的最新姓名，未绑定时回退到历史文本
        leaderName: leader?.name ?? row.leader ?? null,
        leaderStatus: leader?.status ?? null,
        children: [],
      });
    }
    const roots: any[] = [];
    for (const node of nodes.values()) {
      const parent = node.pid ? nodes.get(node.pid) : undefined;
      if (parent && parent.id !== node.id) {
        parent.children.push(node);
      } else {
        roots.push(node);
      }
    }
    const clean = (list: any[]) => {
      for (const item of list) {
        if (item.children?.length) {
          clean(item.children);
        } else {
          delete item.children;
        }
      }
    };
    clean(roots);
    return roots;
  }

  /**
   * 更新部门；不允许把上级设置为自己。
   *
   * @param id 部门 ID
   * @param body 待更新字段
   * @param operator 当前登录用户，用于数据范围校验
   */
  async update(id: string, body: UpdateDeptDto, operator: AuthUser) {
    const dept = await this.repo.findOne({ where: { id } });
    if (!dept) throw new NotFoundException('部门不存在');
    const previousLeaderId = dept.leaderId ?? null;
    const scope = await this.dataScope.resolve(operator);
    this.dataScope.assertDeptAccessible(scope, dept.id);
    if (body?.name !== undefined) dept.name = String(body.name).trim();
    if (body?.pid !== undefined) {
      if (body.pid === id) throw new BadRequestException('上级部门不能是自己');
      if (!scope.all) {
        this.dataScope.assertDeptAccessible(
          scope,
          body.pid,
          '无权把部门移动到该上级部门',
        );
      }
      if (body.pid) await this.assertNotDescendant(id, body.pid);
      dept.pid = body.pid || null;
    }
    if (body?.status !== undefined) dept.status = Number(body.status);
    if (body?.leader !== undefined) dept.leader = body.leader || null;
    if (body?.leaderId !== undefined) {
      const leaderId = body.leaderId ? String(body.leaderId) : null;
      await this.assertValidLeader(leaderId);
      dept.leaderId = leaderId;
      // 绑定用户后清空历史文本；解绑时两个字段一起清空，语义保持一致
      dept.leader = null;
    }
    if (body?.phone !== undefined) dept.phone = body.phone || null;
    if (body?.email !== undefined) dept.email = body.email || null;
    if (body?.remark !== undefined) dept.remark = body.remark || null;
    if (body?.sort !== undefined) dept.sort = Number(body.sort);
    const saved = await this.repo.save(dept);
    if ((saved.leaderId ?? null) !== previousLeaderId) {
      await this.recordLeaderChange(
        saved,
        previousLeaderId,
        null,
        saved.leaderId ?? null,
        operator,
      );
    }
    return saved;
  }

  /**
   * 批量更新部门排序，供前端拖拽排序使用。
   *
   * 只更新 sort；每个部门都必须落在操作人的数据范围内。
   *
   * @param items 排序项
   * @param operator 当前登录用户
   */
  async updateSort(
    items: Array<{ id: string; sort: number }>,
    operator: AuthUser,
  ) {
    const ids = items.map((item) => item.id);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('存在重复的部门 ID');
    }
    const rows = await this.repo.find({ where: { id: In(ids) } });
    if (rows.length !== ids.length) {
      throw new BadRequestException('存在无效的部门 ID');
    }
    const scope = await this.dataScope.resolve(operator);
    for (const id of ids) {
      this.dataScope.assertDeptAccessible(scope, id);
    }
    await this.repo.manager.transaction(async (manager) => {
      for (const item of items) {
        await manager.update(DeptEntity, item.id, { sort: item.sort });
      }
    });
    return { updated: items.length };
  }

  /**
   * 校验新的上级部门不是当前部门的下级，避免形成环。
   *
   * @param id 当前部门 ID
   * @param pid 新上级部门 ID
   */
  private async assertNotDescendant(id: string, pid: string) {
    const rows = await this.repo.find({ select: ['id', 'pid'] });
    const parentMap = new Map(rows.map((row) => [row.id, row.pid]));
    let current: null | string = pid;
    const visited = new Set<string>();
    while (current) {
      if (current === id) {
        throw new BadRequestException('上级部门不能是自己的下级部门');
      }
      if (visited.has(current)) break;
      visited.add(current);
      current = parentMap.get(current) ?? null;
    }
  }

  /**
   * 校验负责人用户存在且处于启用状态。
   *
   * @param leaderId 负责人用户 ID，为空表示不设置负责人
   */
  private async assertValidLeader(leaderId: null | string): Promise<void> {
    if (!leaderId) return;
    const user = await this.userRepo.findOne({
      where: { id: leaderId },
      select: ['id', 'status'],
    });
    if (!user) throw new BadRequestException('负责人用户不存在');
    if (user.status !== 1) {
      throw new BadRequestException('负责人账号已停用，请选择启用状态的用户');
    }
  }

  /**
   * 批量查询部门负责人，避免树形渲染时逐行查库。
   *
   * @param rows 部门列表
   */
  private async buildLeaderMap(rows: DeptEntity[]) {
    const ids = [
      ...new Set(
        rows.map((row) => row.leaderId).filter((id): id is string => !!id),
      ),
    ];
    if (ids.length === 0) return new Map<string, UserEntity>();
    const users = await this.userRepo.find({
      where: { id: In(ids) },
      select: ['id', 'name', 'status'],
    });
    return new Map(users.map((user) => [user.id, user]));
  }
  /**
   * 写入一条负责人变更记录。
   *
   * 姓名按当前用户表落快照，用户改名或删除后历史仍然可读。
   *
   * @param dept 变更后的部门
   * @param oldLeaderId 旧负责人 ID
   * @param oldLeaderName 旧负责人姓名，为空时按 ID 反查
   * @param newLeaderId 新负责人 ID
   * @param operator 操作人
   */
  private async recordLeaderChange(
    dept: DeptEntity,
    oldLeaderId: null | string,
    oldLeaderName: null | string,
    newLeaderId: null | string,
    operator: AuthUser,
  ) {
    const ids = [oldLeaderId, newLeaderId].filter((id): id is string => !!id);
    const users =
      ids.length > 0
        ? await this.userRepo.find({ where: { id: In([...new Set(ids)]) } })
        : [];
    const nameMap = new Map(users.map((user) => [user.id, user.name]));
    try {
      await this.leaderLogRepo.insert({
        deptId: dept.id,
        deptName: dept.name,
        oldLeaderId,
        oldLeaderName: oldLeaderId
          ? (oldLeaderName ?? nameMap.get(oldLeaderId) ?? null)
          : null,
        newLeaderId,
        newLeaderName: newLeaderId ? (nameMap.get(newLeaderId) ?? null) : null,
        operatorId: operator.id,
        operatorName: operator.name,
      });
    } catch {
      // 审计写入失败不应阻断业务，操作日志里仍有这次部门修改
    }
  }
}
