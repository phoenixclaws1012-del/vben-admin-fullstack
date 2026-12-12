import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { firstInt, firstString } from '../../common/query.util';
import { DataScopeService } from '../data-scope/data-scope.service';
import { DeptEntity } from '../depts/entities/dept.entity';
import { MenuEntity } from '../menu/entities/menu.entity';
import { UserEntity } from '../users/entities/user.entity';
import { CreateRoleDto } from './dto/create-role.dto';
import { RoleListQueryDto } from './dto/role-list-query.dto';
import { RoleMemberQueryDto } from './dto/role-member-query.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RoleScopeLogEntity } from './entities/role-scope-log.entity';
import { RoleEntity } from './entities/role.entity';

/**
 * 角色服务：负责角色查询、创建、修改与删除。
 */
@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(RoleEntity)
    private readonly repo: Repository<RoleEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepo: Repository<DeptEntity>,
    @InjectRepository(MenuEntity)
    private readonly menuRepo: Repository<MenuEntity>,
    @InjectRepository(RoleScopeLogEntity)
    private readonly scopeLogRepo: Repository<RoleScopeLogEntity>,
    private readonly dataScope: DataScopeService,
  ) {}

  /**
   * 对比两个角色的菜单/按钮权限差异。
   *
   * `*` 视为拥有全部菜单；结果返回新增、移除和交集数量，
   * 前端可以直接展示“右角色比左角色多了哪些权限”。
   *
   * @param leftId 左侧角色 ID
   * @param rightId 右侧角色 ID
   */
  async comparePermissions(leftId: string, rightId: string) {
    const [left, right] = await Promise.all([
      this.repo.findOne({ where: { id: leftId } }),
      this.repo.findOne({ where: { id: rightId } }),
    ]);
    if (!left) throw new NotFoundException('左侧角色不存在');
    if (!right) throw new NotFoundException('右侧角色不存在');

    const menus = await this.menuRepo.find({ order: { sort: 'ASC' } });
    const allIds = menus.map((menu) => menu.id);
    const expand = (permissions: string[] | undefined) =>
      permissions?.includes('*') ? allIds : (permissions ?? []);
    const leftSet = new Set(expand(left.permissions));
    const rightSet = new Set(expand(right.permissions));
    const menuMap = new Map(menus.map((menu) => [menu.id, menu]));
    const toItem = (id: string) => {
      const menu = menuMap.get(id);
      return {
        id,
        name: menu?.name ?? id,
        type: menu?.type ?? 'menu',
        path: menu?.path ?? null,
        authCode: menu?.authCode ?? null,
        title: (menu?.meta?.title as string | undefined) ?? menu?.name ?? id,
      };
    };
    const added = [...rightSet]
      .filter((id) => !leftSet.has(id))
      .map((id) => toItem(id));
    const removed = [...leftSet]
      .filter((id) => !rightSet.has(id))
      .map((id) => toItem(id));
    const common = [...leftSet].filter((id) => rightSet.has(id)).length;

    return {
      left: {
        id: left.id,
        name: left.name,
        code: left.code,
        permissionCount: leftSet.size,
      },
      right: {
        id: right.id,
        name: right.name,
        code: right.code,
        permissionCount: rightSet.size,
      },
      added,
      removed,
      common,
    };
  }

  /**
   * 复制角色：复制权限、数据范围和备注，生成新的角色编码。
   *
   * 副本默认禁用，避免复制后立即获得与原角色相同的访问能力；
   * 内置超级管理员角色不允许复制。
   *
   * @param id 源角色 ID
   */
  async copy(id: string) {
    const source = await this.repo.findOne({ where: { id } });
    if (!source) throw new NotFoundException('角色不存在');
    if (source.code === 'super') {
      throw new BadRequestException('内置超级管理员角色不支持复制');
    }
    const code = await this.nextCopyCode(source.code);
    const name = `${source.name} 副本`.slice(0, 64);
    const entity = this.repo.create({
      name,
      code,
      status: 0,
      remark: source.remark,
      permissions: [...(source.permissions ?? [])],
      dataScope: source.dataScope,
      deptIds: [...(source.deptIds ?? [])],
    });
    return this.repo.save(entity);
  }

  /**
   * 创建角色。
   *
   * @param body 角色信息与权限 ID 列表
   * @param operator 当前登录用户，仅超级管理员可配置数据范围
   */
  async create(body: CreateRoleDto, operator: AuthUser) {
    const isSuper = this.isSuper(operator);
    const dataScope = this.normalizeDataScope(body?.dataScope);
    if (!isSuper && dataScope !== 5) {
      throw new ForbiddenException('仅超级管理员可配置数据范围');
    }
    if (!isSuper && body?.deptIds?.length) {
      throw new ForbiddenException('仅超级管理员可配置可见部门');
    }
    const deptIds = this.normalizeDeptIds(dataScope, body?.deptIds);
    await this.assertDeptsExist(deptIds);

    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('角色名称不能为空');
    let code = String(body?.code ?? '').trim();
    if (!code) {
      code = `role_${Date.now()}`;
    }
    if (code === 'super' && !isSuper) {
      throw new ForbiddenException('仅超级管理员可创建超级管理员角色');
    }
    if (await this.repo.findOne({ where: { code } })) {
      throw new BadRequestException('角色标识已存在');
    }
    const entity = this.repo.create({
      name,
      code,
      status: Number(body?.status ?? 1),
      remark: body?.remark ?? null,
      permissions: Array.isArray(body?.permissions)
        ? body.permissions.map(String)
        : [],
      dataScope,
      deptIds,
    });
    return this.repo.save(entity);
  }

  /** 查询全部角色，按创建时间升序 */
  async findAll() {
    return this.repo.find({
      where: { status: 1 },
      order: { createTime: 'ASC' },
    });
  }

  /**
   * 查询当前操作人可分配的角色。
   *
   * 非超级管理员只能分配“仅本人”数据范围的角色，避免通过角色赋值提权。
   *
   * @param operator 当前登录用户
   */
  async findAllAssignable(operator: AuthUser) {
    const roles = await this.findAll();
    if (this.isSuper(operator)) return roles;
    const own = new Set(operator.roles);
    return roles.filter(
      (role) =>
        role.code !== 'super' &&
        (Number(role.dataScope) === 5 || own.has(role.code)),
    );
  }

  /**
   * 按角色编码批量查询角色。
   *
   * @param codes 角色编码列表
   */
  async findByCodes(codes: string[]) {
    if (!codes?.length) return [];
    const all = await this.repo.find();
    return all.filter((role) => codes.includes(role.code));
  }

  /**
   * 分页查询角色列表。
   *
   * @param query 查询参数
   */
  async list(query: RoleListQueryDto, operator?: AuthUser) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = this.repo.createQueryBuilder('role');
    if (operator) {
      const scope = await this.dataScope.resolve(operator);
      if (!scope.all) {
        qb.andWhere(
          '(role.code IN (:...ownRoleCodes) OR role.data_scope = 5)',
          {
            ownRoleCodes: operator.roles?.length ? operator.roles : [''],
          },
        );
      }
    }

    const name = firstString(query.name);
    if (name) qb.andWhere('role.name ILIKE :name', { name: `%${name}%` });
    const id = firstString(query.id);
    if (id) qb.andWhere('role.id = :id', { id });
    const remark = firstString(query.remark);
    if (remark)
      qb.andWhere('role.remark ILIKE :remark', { remark: `%${remark}%` });
    const status = firstString(query.status);
    if (['0', '1'].includes(status))
      qb.andWhere('role.status = :status', { status: Number(status) });
    const startTime = firstString(query.startTime);
    if (startTime) qb.andWhere('role.create_time >= :startTime', { startTime });
    const endTime = firstString(query.endTime);
    if (endTime) qb.andWhere('role.create_time <= :endTime', { endTime });

    qb.orderBy('role.create_time', 'DESC').addOrderBy('role.id', 'ASC');
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const counts = await this.countMembers(items.map((role) => role.code));
    return {
      items: items.map((role) => ({
        ...role,
        memberCount: counts.get(role.code) ?? 0,
      })),
      total,
    };
  }

  /**
   * 分页查询角色成员。
   *
   * 成员列表会叠加当前操作人的数据范围，避免通过角色成员接口越权看到其他部门用户。
   *
   * @param id 角色 ID
   * @param query 查询参数
   * @param operator 当前登录用户
   */
  async listMembers(id: string, query: RoleMemberQueryDto, operator: AuthUser) {
    const role = await this.repo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('角色不存在');

    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = this.userRepo
      .createQueryBuilder('user')
      .where('user.roles @> CAST(:roleCodes AS jsonb)', {
        roleCodes: JSON.stringify([role.code]),
      });

    const scope = await this.dataScope.resolve(operator);
    if (!this.dataScope.applyUserQuery(qb, 'user', scope)) {
      return { items: [], total: 0 };
    }

    const name = firstString(query.name);
    if (name) qb.andWhere('user.name ILIKE :name', { name: `%${name}%` });
    const username = firstString(query.username);
    if (username)
      qb.andWhere('user.username ILIKE :username', {
        username: `%${username}%`,
      });
    const status = firstString(query.status);
    if (['0', '1'].includes(status))
      qb.andWhere('user.status = :status', { status: Number(status) });

    qb.orderBy('user.create_time', 'DESC').addOrderBy('user.id', 'ASC');
    const [users, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    const deptIds = [
      ...new Set(users.map((user) => user.deptId).filter(Boolean)),
    ] as string[];
    const depts =
      deptIds.length > 0
        ? await this.deptRepo.find({ where: { id: In(deptIds) } })
        : [];
    const deptMap = new Map(depts.map((dept) => [dept.id, dept.name]));

    return {
      items: users.map((user) => ({
        id: user.id,
        username: user.username,
        name: user.name,
        deptId: user.deptId,
        deptName: user.deptId ? (deptMap.get(user.deptId) ?? null) : null,
        status: user.status,
        createTime: user.createTime,
      })),
      total,
    };
  }

  /**
   * 删除角色；内置 super 角色或仍被用户引用的角色不可删除。
   *
   * @param id 角色 ID
   */
  async remove(id: string) {
    const role = await this.repo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('角色不存在');
    if (role.code === 'super') {
      throw new BadRequestException('内置超级管理员角色不可删除');
    }
    const users = await this.userRepo.find();
    const used = users.some((user) => (user.roles ?? []).includes(role.code));
    if (used) {
      throw new BadRequestException('该角色下仍有用户，无法删除');
    }
    await this.repo.remove(role);
    return null;
  }

  /**
   * 查询角色数据范围的变更记录，按时间倒序。
   *
   * @param id 角色 ID
   * @param limit 最多返回条数
   */
  async scopeLogs(id: string, limit = 50) {
    const role = await this.repo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('角色不存在');
    const take = Math.min(200, Math.max(1, Number(limit) || 50));
    return this.scopeLogRepo.find({
      order: { createTime: 'DESC' },
      take,
      where: { roleId: id },
    });
  }

  /**
   * 更新角色；super 角色状态会被强制为启用。
   *
   * @param id 角色 ID
   * @param body 待更新字段
   * @param operator 当前登录用户，仅超级管理员可配置数据范围
   */
  async update(id: string, body: UpdateRoleDto, operator: AuthUser) {
    const role = await this.repo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('角色不存在');
    const oldScope = role.dataScope;
    const oldDeptIds = [...(role.deptIds ?? [])];
    const isSuper = this.isSuper(operator);
    if (!isSuper && role.code === 'super') {
      throw new ForbiddenException('仅超级管理员可修改超级管理员角色');
    }
    if (
      body?.dataScope !== undefined &&
      !isSuper &&
      Number(body.dataScope) !== Number(role.dataScope)
    ) {
      throw new ForbiddenException('仅超级管理员可配置数据范围');
    }
    if (
      body?.deptIds !== undefined &&
      !isSuper &&
      !this.sameIds(body.deptIds, role.deptIds ?? [])
    ) {
      throw new ForbiddenException('仅超级管理员可配置可见部门');
    }

    if (body?.name !== undefined) role.name = String(body.name).trim();
    if (body?.status !== undefined) role.status = Number(body.status);
    if (body?.remark !== undefined) role.remark = body.remark || null;
    if (Array.isArray(body?.permissions)) {
      role.permissions = body.permissions.map(String);
    }
    if (body?.dataScope !== undefined || body?.deptIds !== undefined) {
      const dataScope = this.normalizeDataScope(
        body.dataScope === undefined ? role.dataScope : body.dataScope,
      );
      const deptIds = this.normalizeDeptIds(
        dataScope,
        body.deptIds === undefined ? role.deptIds : body.deptIds,
      );
      await this.assertDeptsExist(deptIds);
      role.dataScope = dataScope;
      role.deptIds = deptIds;
    }
    if (role.code === 'super') {
      // 内置超管始终拥有全部数据范围，避免误配置造成界面与行为不一致
      role.status = 1;
      role.dataScope = 1;
      role.deptIds = [];
    }
    const saved = await this.repo.save(role);
    if (
      oldScope !== saved.dataScope ||
      !this.sameIds(oldDeptIds, saved.deptIds ?? [])
    ) {
      await this.scopeLogRepo.save(
        this.scopeLogRepo.create({
          newDeptIds: saved.deptIds ?? [],
          newScope: saved.dataScope,
          oldDeptIds,
          oldScope,
          operatorId: operator?.id ?? null,
          operatorName: operator?.name ?? null,
          roleId: saved.id,
          roleName: saved.name,
        }),
      );
    }
    return saved;
  }

  /** 校验部门 ID 均存在 */
  private async assertDeptsExist(ids: string[]) {
    if (ids.length === 0) return;
    const count = await this.deptRepo.count({ where: { id: In(ids) } });
    if (count !== ids.length) {
      throw new BadRequestException('数据范围包含不存在的部门');
    }
  }

  /**
   * 统计每个角色下的用户数量。
   *
   * 使用 jsonb 展开 + GROUP BY 一次聚合，避免按角色遍历全量用户。
   *
   * @param codes 角色编码列表
   */
  private async countMembers(codes: string[]) {
    const counts = new Map<string, number>();
    if (codes.length === 0) return counts;
    const rows: Array<{ count: number | string; roleCode: string }> =
      await this.userRepo.query(
        `SELECT t.role_code AS "roleCode", COUNT(*)::int AS "count"
         FROM "sys_user" u
         CROSS JOIN LATERAL jsonb_array_elements_text(u.roles) AS t(role_code)
         WHERE t.role_code = ANY($1::text[])
         GROUP BY t.role_code`,
        [codes],
      );
    for (const row of rows) {
      counts.set(row.roleCode, Number(row.count));
    }
    return counts;
  }

  /** 判断操作人是否超级管理员 */
  private isSuper(operator: AuthUser): boolean {
    return operator?.roles?.includes('super') ?? false;
  }

  /** 生成不重复的角色副本编码 */
  private async nextCopyCode(base: string): Promise<string> {
    const prefix = `${base.slice(0, 54)}_copy`;
    let candidate = prefix;
    let index = 2;
    while (await this.repo.findOne({ where: { code: candidate } })) {
      candidate = `${prefix}${index}`;
      index += 1;
    }
    return candidate;
  }

  /** 校验并归一化数据范围 */
  private normalizeDataScope(value?: number): 1 | 2 | 3 | 4 | 5 | 6 {
    const scope = Number(value ?? 5);
    if (![1, 2, 3, 4, 5, 6].includes(scope)) {
      throw new BadRequestException('数据范围不合法');
    }
    return scope as 1 | 2 | 3 | 4 | 5 | 6;
  }

  /** 仅自定义部门范围保留部门列表 */
  private normalizeDeptIds(dataScope: number, ids?: string[]): string[] {
    if (dataScope !== 2) return [];
    const unique = [
      ...new Set((ids ?? []).map((id) => String(id).trim()).filter(Boolean)),
    ];
    if (unique.length === 0) {
      throw new BadRequestException('自定义数据范围至少选择一个部门');
    }
    return unique;
  }

  /** 比较两个部门 ID 集合是否一致（忽略顺序与重复） */
  private sameIds(left: string[], right: string[]): boolean {
    const normalize = (ids: string[]) =>
      [...new Set(ids.map(String))].toSorted();
    const a = normalize(left);
    const b = normalize(right);
    return a.length === b.length && a.every((id, index) => id === b[index]);
  }
}
