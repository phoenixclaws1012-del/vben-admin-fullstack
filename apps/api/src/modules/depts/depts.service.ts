import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { DataScopeService } from '../data-scope/data-scope.service';
import { UserEntity } from '../users/user.entity';
import { DeptEntity } from './dept.entity';
import { CreateDeptDto } from './dto/create-dept.dto';
import { UpdateDeptDto } from './dto/update-dept.dto';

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
    const entity = this.repo.create({
      name,
      pid: body?.pid ?? null,
      leader: body?.leader ?? null,
      phone: body?.phone ?? null,
      email: body?.email ?? null,
      status: Number(body?.status ?? 1),
      remark: body?.remark ?? null,
      sort: Number(body?.sort ?? 0),
    });
    return this.repo.save(entity);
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
    const nodes = new Map<string, any>();
    for (const row of rows) {
      nodes.set(row.id, { ...row, children: [] });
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
    if (body?.phone !== undefined) dept.phone = body.phone || null;
    if (body?.email !== undefined) dept.email = body.email || null;
    if (body?.remark !== undefined) dept.remark = body.remark || null;
    if (body?.sort !== undefined) dept.sort = Number(body.sort);
    return this.repo.save(dept);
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
}
