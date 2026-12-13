import type { SelectQueryBuilder } from 'typeorm';

import type { AuthUser } from '../../common/current-user.decorator';
import type { UserListQueryDto } from './dto/user-list-query.dto';
import type { UserListItem } from './users-view';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { firstBool, firstInt, firstString } from '../../common/query.util';
import { DataScopeService } from '../data-scope/data-scope.service';
import { DeptEntity } from '../depts/entities/dept.entity';
import { PostEntity } from '../posts/entities/post.entity';
import { RoleEntity } from '../roles/entities/role.entity';
import { UserEntity } from './entities/user.entity';
import { toUserListItem } from './users-view';

/**
 * 用户查询服务：列表、下拉选项、数据权限过滤与名称回填。
 *
 * 只做读操作，写操作留在 `UsersService`，导入导出复用这里的查询构造器。
 */
@Injectable()
export class UsersQueryService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly repo: Repository<UserEntity>,
    @InjectRepository(DeptEntity)
    private readonly deptRepo: Repository<DeptEntity>,
    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,
    @InjectRepository(PostEntity)
    private readonly postRepo: Repository<PostEntity>,
    private readonly dataScope: DataScopeService,
  ) {}

  /**
   * 构造带数据权限与筛选条件的用户查询。
   *
   * @param query 查询参数
   * @param operator 当前登录用户
   * @returns 查询构造器；无数据权限时返回 null
   */
  async createListQuery(
    query: UserListQueryDto,
    operator: AuthUser,
  ): Promise<null | SelectQueryBuilder<UserEntity>> {
    const qb = this.repo.createQueryBuilder('user');
    const scope = await this.dataScope.resolve(operator);
    if (!this.dataScope.applyUserQuery(qb, 'user', scope)) {
      return null;
    }

    const name = firstString(query.name);
    if (name) qb.andWhere('user.name ILIKE :name', { name: `%${name}%` });

    const username = firstString(query.username);
    if (username)
      qb.andWhere('user.username ILIKE :username', {
        username: `%${username}%`,
      });

    const id = firstString(query.id);
    if (id) qb.andWhere('user.id = :id', { id });

    const remark = firstString(query.remark);
    if (remark)
      qb.andWhere('user.remark ILIKE :remark', { remark: `%${remark}%` });

    const deptId = firstString(query.deptId);
    if (deptId) {
      const includeChild =
        query.includeChildDept === undefined ||
        firstBool(query.includeChildDept);
      if (includeChild) {
        const deptIds = await this.expandDeptIds(deptId);
        qb.andWhere('user.dept_id IN (:...deptIds)', { deptIds });
      } else {
        qb.andWhere('user.dept_id = :deptId', { deptId });
      }
    }

    const status = firstString(query.status);
    if (['0', '1'].includes(status))
      qb.andWhere('user.status = :status', { status: Number(status) });

    const gender = firstString(query.gender);
    if (['0', '1', '2'].includes(gender))
      qb.andWhere('user.gender = :gender', { gender: Number(gender) });

    const startTime = firstString(query.startTime);
    if (startTime) qb.andWhere('user.create_time >= :startTime', { startTime });

    const endTime = firstString(query.endTime);
    if (endTime) qb.andWhere('user.create_time <= :endTime', { endTime });

    qb.orderBy('user.create_time', 'DESC').addOrderBy('user.id', 'ASC');
    return qb;
  }

  /**
   * 为一批用户回填部门、角色与岗位名称。
   *
   * @param users 当前页用户
   */
  async decorate(users: UserEntity[]): Promise<UserListItem[]> {
    if (users.length === 0) return [];
    const deptMap = await this.buildDeptMap(users);
    const roleMap = await this.buildRoleMap(users);
    const postMap = await this.buildPostMap(users);
    return users.map((user) => toUserListItem(user, deptMap, roleMap, postMap));
  }

  /**
   * 分页查询用户列表。
   *
   * 支持按姓名、ID、备注、部门、状态、性别和创建时间范围筛选。
   *
   * @param query 查询参数
   * @param operator 当前登录用户，用于数据范围过滤
   */
  async list(query: UserListQueryDto, operator: AuthUser) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = await this.createListQuery(query, operator);
    if (!qb) return { items: [], total: 0 };

    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return { items: await this.decorate(items), total };
  }

  /**
   * 查询用户下拉选项，供部门负责人选择器使用。
   *
   * 只返回当前操作人可见范围内的用户，以及可见部门的现任负责人
   * （负责人可能来自上级部门，需保证编辑时能正常回显）。
   *
   * @param keyword 姓名或账号关键词
   * @param operator 当前登录用户
   */
  async options(keyword: string | undefined, operator: AuthUser) {
    const kw = String(keyword ?? '').trim();
    const qb = this.repo
      .createQueryBuilder('user')
      .orderBy('user.status', 'DESC')
      .addOrderBy('user.name', 'ASC')
      .take(200);
    if (kw) {
      qb.andWhere('(user.name ILIKE :kw OR user.username ILIKE :kw)', {
        kw: `%${kw}%`,
      });
    }
    const scope = await this.dataScope.resolve(operator);
    if (!scope.all) {
      const conds: string[] = [];
      const params: Record<string, unknown> = { scopeUserId: scope.userId };
      if (scope.selfOnly) conds.push('user.id = :scopeUserId');
      if (scope.deptIds.length > 0) {
        params.scopeDeptIds = scope.deptIds;
        conds.push(
          'user.dept_id IN (:...scopeDeptIds)',
          `user.id IN (SELECT d.leader_id FROM sys_dept d WHERE d.leader_id IS NOT NULL AND d.id IN (:...scopeDeptIds))`,
        );
      }
      if (conds.length === 0) return [];
      qb.andWhere(`(${conds.join(' OR ')})`, params);
    }
    const items = await qb.getMany();
    const deptMap = await this.buildDeptMap(items);
    return items.map((item) => ({
      id: item.id,
      name: item.name,
      username: item.username,
      deptId: item.deptId,
      deptName: item.deptId ? (deptMap.get(item.deptId) ?? null) : null,
      disabled: item.status !== 1,
    }));
  }

  /**
   * 批量查询用户所属部门名称，避免前端只显示部门 ID。
   *
   * @param users 当前页用户
   */
  private async buildDeptMap(users: UserEntity[]) {
    const ids = [
      ...new Set(
        users
          .map((user) => user.deptId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const map = new Map<string, string>();
    if (ids.length === 0) return map;
    const depts = await this.deptRepo.find({ where: { id: In(ids) } });
    for (const dept of depts) {
      map.set(dept.id, dept.name);
    }
    return map;
  }

  /**
   * 构造用户岗位名称映射，缺失的岗位原样返回 ID。
   *
   * @param users 当前页用户
   */
  private async buildPostMap(users: UserEntity[]) {
    const ids = [...new Set(users.flatMap((user) => user.postIds ?? []))];
    const map = new Map<string, string>();
    if (ids.length === 0) return map;
    const posts = await this.postRepo.find({ where: { id: In(ids) } });
    for (const post of posts) {
      map.set(post.id, post.name);
    }
    return map;
  }

  /**
   * 批量查询角色名称，用于列表与详情展示。
   *
   * @param users 当前页用户
   */
  private async buildRoleMap(users: UserEntity[]) {
    const codes = [...new Set(users.flatMap((user) => user.roles ?? []))];
    const map = new Map<string, string>();
    if (codes.length === 0) return map;
    const roles = await this.roleRepo.find({ where: { code: In(codes) } });
    for (const role of roles) {
      map.set(role.code, role.name);
    }
    return map;
  }

  /**
   * 展开部门及其全部下级部门 ID。
   *
   * 部门数量有限，直接在内存里构建父子映射并广度遍历，
   * 避免为一次筛选引入递归 SQL。
   *
   * @param rootId 根部门 ID
   */
  private async expandDeptIds(rootId: string): Promise<string[]> {
    const rows = await this.deptRepo.find({
      select: { id: true, pid: true },
    });
    const children = new Map<string, string[]>();
    for (const row of rows) {
      if (!row.pid) continue;
      const list = children.get(row.pid) ?? [];
      list.push(row.id);
      children.set(row.pid, list);
    }
    const result: string[] = [];
    const queue = [rootId];
    const seen = new Set<string>();
    while (queue.length > 0) {
      const id = queue.shift();
      if (!id) break;
      if (seen.has(id)) continue;
      seen.add(id);
      result.push(id);
      queue.push(...(children.get(id) ?? []));
    }
    return result;
  }
}
