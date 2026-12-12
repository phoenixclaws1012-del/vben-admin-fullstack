import type { AuthUser } from '../../common/current-user.decorator';

import { AsyncLocalStorage } from 'node:async_hooks';

import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource, SelectQueryBuilder } from 'typeorm';

/** 解析后的数据范围 */
export interface ResolvedDataScope {
  /** 是否可见全部数据 */
  all: boolean;
  /** 可见部门 ID；`all=false` 且 `selfOnly=false` 时，空数组表示无任何数据权限 */
  deptIds: string[];
  /** 是否只能查看本人数据 */
  selfOnly: boolean;
  /** 当前用户 ID，仅本人范围时使用 */
  userId: string;
}

/** 角色上与数据范围相关的字段（原始 SQL 投影） */
interface ScopedRole {
  dataScope: number;
  deptIds: string[];
}

/**
 * 数据权限服务。
 *
 * 根据用户角色上的数据范围（全部 / 自定义部门 / 本部门 / 本部门及以下 / 仅本人）
 * 计算可见部门集合，并提供用户、部门查询与写操作的越权校验。
 *
 * 多角色取并集：任一角色为全部数据则可见全部；否则合并各部门范围；
 * 只要存在部门范围，就不再退化为“仅本人”。
 *
 * 横切模块不直接依赖业务实体，角色/部门表通过原始 SQL 读取。
 */
@Injectable()
export class DataScopeService {
  /** 请求级缓存，同一请求内按用户维度只解析一次数据范围 */
  private static readonly scopeStorage = new AsyncLocalStorage<
    Map<string, Promise<ResolvedDataScope>>
  >();

  constructor(private readonly dataSource: DataSource) {}

  /**
   * 在独立的请求作用域中执行回调，期间 `resolve` 的结果会被缓存。
   *
   * @param callback 请求处理逻辑
   */
  static runWithCache<T>(callback: () => T): T {
    return DataScopeService.scopeStorage.run(new Map(), callback);
  }

  /**
   * 把数据范围应用到用户查询。
   *
   * @param qb 用户查询构造器
   * @param alias 用户表别名
   * @param scope 数据范围
   * @returns 是否可能查到数据；`false` 表示无权限，应直接返回空结果
   */
  applyUserQuery(
    qb: SelectQueryBuilder<any>,
    alias: string,
    scope: ResolvedDataScope,
  ): boolean {
    if (scope.all) return true;
    if (scope.selfOnly) {
      qb.andWhere(`${alias}.id = :dataScopeUserId`, {
        dataScopeUserId: scope.userId,
      });
      return true;
    }
    if (scope.deptIds.length === 0) return false;
    // 部门范围之外始终允许看到自己，避免自定义部门未包含本部门时列表里找不到自己
    qb.andWhere(
      `(${alias}.dept_id IN (:...dataScopeDeptIds) OR ${alias}.id = :dataScopeUserId)`,
      {
        dataScopeDeptIds: scope.deptIds,
        dataScopeUserId: scope.userId,
      },
    );
    return true;
  }

  /**
   * 校验部门是否在数据范围内，越权时抛出 403。
   *
   * @param scope 数据范围
   * @param deptId 部门 ID
   * @param message 错误提示
   */
  assertDeptAccessible(
    scope: ResolvedDataScope,
    deptId: null | string | undefined,
    message = '无权访问该部门',
  ): void {
    if (!this.canAccessDept(scope, deptId)) {
      throw new ForbiddenException(message);
    }
  }

  /**
   * 校验是否具备管理全局配置的数据范围。
   *
   * 角色、菜单、字典属于全局配置，没有部门归属；只有全部数据范围
   * 的管理员可以查看和修改，避免部门管理员改动全站配置。
   *
   * @param operator 当前操作人
   */
  async assertGlobalConfigAccess(operator: AuthUser): Promise<void> {
    const scope = await this.resolve(operator);
    if (!scope.all) {
      throw new ForbiddenException('当前数据范围仅能查看，不能管理全局配置');
    }
  }

  /**
   * 校验目标用户是否在数据范围内，越权时抛出 403。
   *
   * @param scope 数据范围
   * @param user 目标用户
   * @param message 错误提示
   */
  assertUserAccessible(
    scope: ResolvedDataScope,
    user: { deptId?: null | string; id: string },
    message = '无权操作该用户',
  ): void {
    if (!this.canAccessUser(scope, user)) {
      throw new ForbiddenException(message);
    }
  }

  /**
   * 判断当前范围能否访问指定部门。
   *
   * @param scope 数据范围
   * @param deptId 部门 ID
   */
  canAccessDept(scope: ResolvedDataScope, deptId?: null | string): boolean {
    if (scope.all) return true;
    if (!deptId) return false;
    return scope.deptIds.includes(deptId);
  }

  /**
   * 判断当前范围能否管理指定用户。
   *
   * 本人始终可以管理自己；部门范围按用户所属部门判断。
   *
   * @param scope 数据范围
   * @param user 目标用户
   */
  canAccessUser(
    scope: ResolvedDataScope,
    user: { deptId?: null | string; id: string },
  ): boolean {
    if (scope.all) return true;
    if (user.id === scope.userId) return true;
    if (scope.selfOnly) return false;
    return !!user.deptId && scope.deptIds.includes(user.deptId);
  }

  /**
   * 计算指定用户的数据范围。
   *
   * @param operator 当前登录用户
   */
  async resolve(
    operator: Pick<AuthUser, 'deptId' | 'id' | 'roles'>,
  ): Promise<ResolvedDataScope> {
    const store = DataScopeService.scopeStorage.getStore();
    if (!store) return this.computeScope(operator);
    const key = [
      operator?.id ?? '',
      operator?.deptId ?? '',
      (operator?.roles ?? []).join(','),
    ].join('::');
    const cached = store.get(key);
    if (cached) return cached;
    const pending = this.computeScope(operator);
    store.set(key, pending);
    try {
      return await pending;
    } catch (error) {
      // 解析失败不缓存，避免同一请求内后续调用拿到已失败的 Promise
      store.delete(key);
      throw error;
    }
  }

  /**
   * 计算数据范围，不经过请求级缓存。
   *
   * @param operator 当前登录用户
   */
  private async computeScope(
    operator: Pick<AuthUser, 'deptId' | 'id' | 'roles'>,
  ): Promise<ResolvedDataScope> {
    const userId = operator?.id ?? '';
    const noAccess: ResolvedDataScope = {
      all: false,
      deptIds: [],
      selfOnly: false,
      userId,
    };
    if (!userId) return noAccess;

    const codes = operator.roles ?? [];
    if (codes.includes('super')) {
      return { all: true, deptIds: [], selfOnly: false, userId };
    }
    if (codes.length === 0) return noAccess;

    const roles = await this.loadRoles(codes);
    if (roles.length === 0) return noAccess;
    if (roles.some((role) => role.dataScope === 1)) {
      return { all: true, deptIds: [], selfOnly: false, userId };
    }

    const deptIds = new Set<string>();
    let deptScoped = false;
    let selfOnly = false;

    for (const role of roles) {
      switch (role.dataScope) {
        case 2: {
          deptScoped = true;
          for (const id of role.deptIds) deptIds.add(String(id));
          break;
        }
        case 3: {
          deptScoped = true;
          if (operator.deptId) deptIds.add(operator.deptId);
          break;
        }
        case 4: {
          deptScoped = true;
          if (operator.deptId) {
            deptIds.add(operator.deptId);
            const descendants = await this.expandWithDescendants([
              operator.deptId,
            ]);
            for (const id of descendants) deptIds.add(id);
          }
          break;
        }
        case 5: {
          selfOnly = true;
          break;
        }
        case 6: {
          // 本人负责的部门：按负责人绑定关系取部门，并包含其下级部门
          deptScoped = true;
          const ledIds = await this.loadLedDeptIds(userId);
          for (const id of ledIds) deptIds.add(id);
          if (ledIds.length > 0) {
            const descendants = await this.expandWithDescendants(ledIds);
            for (const id of descendants) deptIds.add(id);
          }
          break;
        }
      }
    }

    if (deptScoped) {
      // 部门范围为空（例如用户没有部门）时退化为仅本人，避免完全看不到自己
      if (deptIds.size === 0) {
        return { all: false, deptIds: [], selfOnly: true, userId };
      }
      return {
        all: false,
        deptIds: [...deptIds],
        selfOnly: false,
        userId,
      };
    }
    if (selfOnly) {
      return { all: false, deptIds: [], selfOnly: true, userId };
    }
    return noAccess;
  }

  /**
   * 批量展开多个根部门的全部下级部门 ID（不含根部门自身）。
   *
   * 部门表只查一次，避免多根节点时重复全表扫描。
   *
   * @param rootIds 根部门 ID 列表
   */
  private async expandWithDescendants(rootIds: string[]): Promise<string[]> {
    if (rootIds.length === 0) return [];
    const rows = await this.dataSource.query<
      { id: string; pid: null | string }[]
    >(`SELECT id, pid FROM sys_dept`);
    const children = new Map<string, string[]>();
    for (const row of rows) {
      if (!row.pid) continue;
      const list = children.get(row.pid) ?? [];
      list.push(row.id);
      children.set(row.pid, list);
    }

    const result: string[] = [];
    const visited = new Set<string>(rootIds);
    const queue = rootIds.flatMap((id) => children.get(id) ?? []);
    while (queue.length > 0) {
      const id = queue.shift();
      if (id === undefined) break;
      if (visited.has(id)) continue;
      visited.add(id);
      result.push(id);
      queue.push(...(children.get(id) ?? []));
    }
    return result;
  }

  /**
   * 查询负责人为指定用户的部门 ID。
   *
   * @param userId 用户 ID
   */
  private async loadLedDeptIds(userId: string): Promise<string[]> {
    const rows = await this.dataSource.query<{ id: string }[]>(
      `SELECT id FROM sys_dept WHERE leader_id = $1`,
      [userId],
    );
    return rows.map((row) => row.id);
  }

  /**
   * 按角色编码查询启用状态的角色，投影数据范围相关字段。
   *
   * @param codes 角色编码列表
   */
  private async loadRoles(codes: string[]): Promise<ScopedRole[]> {
    const rows = await this.dataSource.query<
      {
        code: string;
        data_scope: null | number;
        dept_ids: null | string[];
      }[]
    >(
      `SELECT code, data_scope, dept_ids FROM sys_role WHERE code = ANY($1) AND status = 1`,
      [codes],
    );
    return rows.map((row) => ({
      dataScope: Number(row.data_scope),
      deptIds: Array.isArray(row.dept_ids) ? row.dept_ids.map(String) : [],
    }));
  }
}
