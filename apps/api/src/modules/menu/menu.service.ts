import type { SystemMenuImpact } from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';
import type { MenuType } from './entities/menu.entity';

import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { RedisService } from '../../redis/redis.service';
import { RoleEntity } from '../roles/entities/role.entity';
import { UserEntity } from '../users/entities/user.entity';
import { CreateMenuDto } from './dto/create-menu.dto';
import { UpdateMenuDto } from './dto/update-menu.dto';
import { MenuTrashEntity } from './entities/menu-trash.entity';
import { MenuEntity } from './entities/menu.entity';

const MENU_TYPES = new Set<MenuType>([
  'button',
  'catalog',
  'embedded',
  'link',
  'menu',
]);

const CACHE_KEY = 'cache:menu:all';

/**
 * 菜单服务：菜单树查询、用户菜单裁剪、权限码计算与菜单维护。
 */
@Injectable()
export class MenuService {
  constructor(
    @InjectRepository(MenuEntity)
    private readonly repo: Repository<MenuEntity>,
    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,
    private readonly redis: RedisService,
    @InjectRepository(UserEntity)
    private readonly userRepo?: Repository<UserEntity>,
    @InjectRepository(MenuTrashEntity)
    private readonly trashRepo?: Repository<MenuTrashEntity>,
  ) {}

  /**
   * 计算当前用户的按钮权限码。
   *
   * 超级管理员返回全部权限码，其他角色按授权菜单 ID 过滤。
   *
   * @param roles 当前用户的角色编码
   */
  async codesForUser(roles: string[]) {
    const rows = await this.findAllCached();
    if (roles?.includes('super')) {
      return rows.map((item) => item.authCode).filter(Boolean);
    }
    const allowed = await this.resolveAllowedIds(roles);
    const set = new Set(allowed);
    return rows
      .filter((item) => set.has(item.id))
      .map((item) => item.authCode)
      .filter(Boolean);
  }

  /**
   * 创建菜单，并校验名称与路由地址唯一。
   *
   * @param body 菜单信息
   */
  async create(body: CreateMenuDto) {
    const payload = await this.normalizePayload(body);
    if (await this.repo.findOne({ where: { name: payload.name } })) {
      throw new BadRequestException('菜单名称已存在');
    }
    if (
      payload.path &&
      (await this.repo.findOne({ where: { path: payload.path } }))
    ) {
      throw new BadRequestException('路由地址已存在');
    }
    const entity = this.repo.create({
      ...payload,
      id: randomUUID(),
      pid: payload.pid ?? null,
      status: payload.status ?? 1,
      sort: payload.meta?.order ?? payload.sort ?? 0,
    });
    const saved = await this.repo.save(entity);
    await this.invalidateCache();
    return saved;
  }

  /**
   * 查询全部菜单，优先读取 Redis 缓存，缓存时间 60 秒。
   */
  async findAllCached(): Promise<MenuEntity[]> {
    const cached = await this.redis.getJson<MenuEntity[]>(CACHE_KEY);
    if (cached) {
      return cached.map((item) => ({
        ...item,
        createTime: new Date(item.createTime),
        updateTime: new Date(item.updateTime),
      }));
    }
    const rows = await this.repo.find();
    await this.redis.setJson(CACHE_KEY, rows, 60);
    return rows;
  }

  /**
   * 菜单变更影响分析。
   *
   * 汇总「删除该菜单会一并删掉哪些下级」「哪些角色会失去这个入口」
   * 「这些角色下有多少用户」，用于删除或调整权限码前的影响预览。
   *
   * @param id 菜单 ID
   */
  async impact(id: string): Promise<SystemMenuImpact> {
    const rows = await this.findAllCached();
    const target = rows.find((item) => item.id === id);
    if (!target) throw new NotFoundException('菜单不存在');

    const childrenOf = new Map<string, MenuEntity[]>();
    for (const row of rows) {
      if (!row.pid) continue;
      const list = childrenOf.get(row.pid) ?? [];
      list.push(row);
      childrenOf.set(row.pid, list);
    }

    const affected = [target];
    const seen = new Set([target.id]);
    for (let index = 0; index < affected.length; index++) {
      const current = affected[index];
      if (!current) continue;
      for (const child of childrenOf.get(current.id) ?? []) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        affected.push(child);
      }
    }

    const affectedIds = new Set(affected.map((item) => item.id));
    const roles = await this.roleRepo.find();
    const matched: SystemMenuImpact['roles'] = [];
    for (const role of roles) {
      const permissions = role.permissions ?? [];
      const isSuper = role.code === 'super' || permissions.includes('*');
      if (!isSuper && !permissions.some((item) => affectedIds.has(item))) {
        continue;
      }
      matched.push({
        code: role.code,
        id: role.id,
        memberCount: 0,
        name: role.name,
        reason: isSuper ? 'super' : 'explicit',
        status: role.status as 0 | 1,
      });
    }

    const counts = await this.countMembers(matched.map((role) => role.code));
    for (const role of matched) {
      role.memberCount = counts.get(role.code) ?? 0;
    }

    return {
      descendants: affected
        .filter((item) => item.id !== target.id)
        .map((item) => ({
          authCode: item.authCode,
          id: item.id,
          meta: item.meta,
          name: item.name,
          type: item.type,
        })),
      menu: {
        authCode: target.authCode,
        id: target.id,
        meta: target.meta,
        name: target.name,
        type: target.type,
      },
      permissionCodes: affected
        .map((item) => item.authCode)
        .filter((code): code is string => Boolean(code)),
      roles: matched,
      userCount: await this.countUsers(matched.map((role) => role.code)),
    };
  }

  /** 清除菜单缓存，菜单写操作后调用 */
  async invalidateCache() {
    await this.redis.del(CACHE_KEY);
  }

  /**
   * 当前用户可访问的菜单树。
   *
   * 过滤禁用与按钮类型，并按角色授权的菜单 ID 向上补齐祖先节点。
   *
   * @param roles 当前用户的角色编码
   */
  async menusForUser(roles: string[]) {
    const rows = await this.findAllCached();
    const visible = rows.filter(
      (item) => item.status === 1 && item.type !== 'button',
    );

    const isSuper = roles?.includes('super');
    if (isSuper) {
      return this.buildTree(this.withIframeComponent(visible));
    }

    const allowed = await this.resolveAllowedIds(roles);
    const byId = new Map(visible.map((item) => [item.id, item]));
    const finalIds = new Set<string>();
    for (const id of allowed) {
      let current = byId.get(id);
      while (current) {
        if (finalIds.has(current.id)) break;
        finalIds.add(current.id);
        current = current.pid ? byId.get(current.pid) : undefined;
      }
    }
    const filtered = visible.filter((item) => finalIds.has(item.id));
    return this.buildTree(this.withIframeComponent(filtered));
  }

  /**
   * 判断菜单名称是否已被其他记录占用。
   *
   * @param name 菜单名称
   * @param id 编辑时排除的记录 ID
   */
  async nameExists(name: string, id?: string) {
    if (!name) return false;
    const found = await this.repo.findOne({ where: { name } });
    return !!found && found.id !== id;
  }

  /**
   * 判断路由地址是否已被其他记录占用。
   *
   * @param path 路由地址
   * @param id 编辑时排除的记录 ID
   */
  async pathExists(path: string, id?: string) {
    if (!path) return false;
    const found = await this.repo.findOne({ where: { path } });
    return !!found && found.id !== id;
  }

  /**
   * 彻底删除回收站记录，不做恢复。
   *
   * @param trashId 回收站记录 ID
   */
  async purge(trashId: string) {
    if (!this.trashRepo) throw new NotFoundException('回收站记录不存在');
    const result = await this.trashRepo.delete({ id: trashId });
    if (!result.affected) throw new NotFoundException('回收站记录不存在');
    return null;
  }

  /**
   * 删除菜单，并级联删除其所有子菜单。
   *
   * 删除前先把整棵子树与各角色被移除的权限写入回收站，便于误删恢复。
   *
   * @param id 菜单 ID
   * @param operator 当前登录用户，写入删除快照
   */
  async remove(id: string, operator?: AuthUser) {
    const current = await this.repo.findOne({ where: { id } });
    if (!current) throw new NotFoundException('菜单不存在');
    const ids = [id, ...(await this.collectDescendantIds(id))];
    if (this.trashRepo) {
      const idSet = new Set(ids);
      const rows = await this.repo.find();
      const snapshot = rows
        .filter((row) => idSet.has(row.id))
        .map((row) => this.toMenuSnapshot(row));
      const roles = await this.roleRepo.find();
      const removed = roles
        .filter((role) => role.code !== 'super')
        .map((role) => ({
          permissions: (role.permissions ?? []).filter((item) =>
            idSet.has(item),
          ),
          roleId: role.id,
        }))
        .filter((item) => item.permissions.length > 0);
      await this.trashRepo.save(
        this.trashRepo.create({
          menus: snapshot,
          operatorId: operator?.id ?? null,
          operatorName: operator?.name ?? null,
          rolePermissions: removed,
          rootId: current.id,
          rootName: String(current.meta?.title ?? current.name),
        }),
      );
    }
    await this.repo.delete({ id: In(ids) });
    await this.removeFromRolePermissions(ids);
    await this.invalidateCache();
    return null;
  }

  /**
   * 从回收站恢复一整棵菜单子树。
   *
   * 已存在的菜单 ID 会跳过；角色权限按删除前被移除的部分回填。
   *
   * @param trashId 回收站记录 ID
   */
  async restore(trashId: string) {
    if (!this.trashRepo) throw new NotFoundException('回收站记录不存在');
    const entry = await this.trashRepo.findOne({ where: { id: trashId } });
    if (!entry) throw new NotFoundException('回收站记录不存在');

    const currentRows = await this.repo.find();
    const existing = new Set(currentRows.map((row) => row.id));
    const missing = entry.menus.filter((row) => !existing.has(String(row.id)));
    if (missing.length > 0) {
      await this.repo.save(
        missing.map((row) => this.repo.create(row as Partial<MenuEntity>)),
      );
    }
    for (const item of entry.rolePermissions ?? []) {
      const role = await this.roleRepo.findOne({ where: { id: item.roleId } });
      if (!role) continue;
      const merged = new Set([
        ...(role.permissions ?? []),
        ...item.permissions,
      ]);
      role.permissions = [...merged];
      await this.roleRepo.save(role);
    }
    await this.trashRepo.delete({ id: entry.id });
    await this.invalidateCache();
    return { restored: missing.length };
  }

  /**
   * 回收站列表，只返回展示所需字段。
   *
   * @param limit 最多返回条数
   */
  async trashList(limit = 50) {
    if (!this.trashRepo) return [];
    const take = Math.min(200, Math.max(1, Number(limit) || 50));
    const rows = await this.trashRepo.find({
      order: { createTime: 'DESC' },
      take,
    });
    return rows.map((row) => ({
      createTime: row.createTime,
      id: row.id,
      menuCount: row.menus.length,
      operatorName: row.operatorName,
      rootName: row.rootName,
    }));
  }

  /** 查询完整菜单树，后台管理页使用 */
  async tree() {
    const rows = await this.findAllCached();
    return this.buildTree(rows);
  }

  /**
   * 更新菜单，并校验名称、路由地址唯一以及父子关系合法性。
   *
   * @param id 菜单 ID
   * @param body 待更新字段
   */
  async update(id: string, body: UpdateMenuDto) {
    const current = await this.repo.findOne({ where: { id } });
    if (!current) throw new NotFoundException('菜单不存在');

    const payload = await this.normalizePayload({ ...current, ...body });

    if (payload.name !== current.name) {
      const sameName = await this.repo.findOne({
        where: { name: payload.name },
      });
      if (sameName && sameName.id !== id) {
        throw new BadRequestException('菜单名称已存在');
      }
    }
    if (payload.path && payload.path !== current.path) {
      const samePath = await this.repo.findOne({
        where: { path: payload.path },
      });
      if (samePath && samePath.id !== id) {
        throw new BadRequestException('路由地址已存在');
      }
    }

    const newPid = payload.pid ?? null;
    if (newPid) {
      if (newPid === id) throw new BadRequestException('上级菜单不能是自己');
      const descendants = await this.collectDescendantIds(id);
      if (descendants.includes(newPid)) {
        throw new BadRequestException('上级菜单不能是自己的子级');
      }
    }

    Object.assign(current, payload);
    current.pid = newPid;
    current.sort = payload.meta?.order ?? payload.sort ?? 0;
    const saved = await this.repo.save(current);
    await this.invalidateCache();
    return saved;
  }

  /**
   * 批量更新菜单排序值，供前端拖拽排序使用。
   *
   * 只更新 sort，不改变父子关系；重复或缺失的 ID 会整体拒绝。
   *
   * @param items 排序项
   */
  async updateSort(items: Array<{ id: string; sort: number }>) {
    const ids = items.map((item) => item.id);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('存在重复的菜单 ID');
    }
    const rows = await this.repo.find({ where: { id: In(ids) } });
    if (rows.length !== ids.length) {
      throw new BadRequestException('存在无效的菜单 ID');
    }
    const byId = new Map(rows.map((row) => [row.id, row]));
    await this.repo.manager.transaction(async (manager) => {
      for (const item of items) {
        const row = byId.get(item.id);
        if (!row) continue;
        row.sort = item.sort;
        row.meta = {
          ...row.meta,
          order: item.sort,
        } as MenuEntity['meta'];
        await manager.save(row);
      }
    });
    await this.invalidateCache();
    return { updated: items.length };
  }

  /**
   * 把扁平菜单列表组装为树，并按 sort 排序（meta.order 作为兼容回退）。
   *
   * @param rows 菜单列表
   */
  private buildTree(rows: MenuEntity[]) {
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
    const sortNodes = (list: any[]) => {
      const sorted = list.toSorted((a, b) => {
        const ao = Number(a.sort ?? a.meta?.order ?? 999);
        const bo = Number(b.sort ?? b.meta?.order ?? 999);
        if (ao !== bo) return ao - bo;
        return String(a.name).localeCompare(String(b.name));
      });
      // 保持原数组引用，父节点与 children 的指向不变
      list.splice(0, list.length, ...sorted);
      for (const item of list) {
        if (item.children?.length) {
          sortNodes(item.children);
        } else {
          delete item.children;
        }
      }
    };
    sortNodes(roots);
    return roots;
  }

  /**
   * 收集指定菜单的所有后代 ID。
   *
   * @param rootId 根菜单 ID
   */
  private async collectDescendantIds(rootId: string) {
    const rows = await this.repo.find();
    const childrenMap = new Map<string, string[]>();
    for (const row of rows) {
      if (!row.pid) continue;
      const list = childrenMap.get(row.pid) ?? [];
      list.push(row.id);
      childrenMap.set(row.pid, list);
    }
    const result: string[] = [];
    const walk = (pid: string) => {
      for (const childId of childrenMap.get(pid) ?? []) {
        result.push(childId);
        walk(childId);
      }
    };
    walk(rootId);
    return result;
  }

  /**
   * 统计角色编码对应的成员数。
   *
   * @param codes 角色编码
   */
  private async countMembers(codes: string[]) {
    const counts = new Map<string, number>();
    if (codes.length === 0 || !this.userRepo) return counts;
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

  /**
   * 统计受影响的去重用户数。
   *
   * @param codes 角色编码
   */
  private async countUsers(codes: string[]) {
    if (codes.length === 0 || !this.userRepo) return 0;
    const rows: Array<{ count: number | string }> = await this.userRepo.query(
      `SELECT COUNT(*)::int AS "count"
       FROM "sys_user" u
       WHERE EXISTS (
         SELECT 1 FROM jsonb_array_elements_text(u.roles) AS t(role_code)
         WHERE t.role_code = ANY($1::text[])
       )`,
      [codes],
    );
    return Number(rows[0]?.count ?? 0);
  }

  /**
   * 规范化菜单写入参数。
   *
   * 统一处理类型、路径、组件、状态和 meta，并按类型修正冗余字段。
   *
   * @param body 原始请求体
   */
  private async normalizePayload(body: Record<string, any>) {
    const type = String(body?.type ?? 'menu') as MenuType;
    if (!MENU_TYPES.has(type)) {
      throw new BadRequestException('菜单类型不合法');
    }
    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('菜单名称不能为空');
    const meta =
      body?.meta && typeof body.meta === 'object' ? { ...body.meta } : {};
    if (meta.title === undefined || meta.title === null || meta.title === '') {
      throw new BadRequestException('菜单标题不能为空');
    }

    let path = body?.path ? String(body.path).trim() : null;
    let component = body?.component ? String(body.component).trim() : null;
    const redirect = body?.redirect ? String(body.redirect).trim() : null;
    if (type === 'button' || type === 'link') {
      path = type === 'button' ? null : path;
      component = null;
    }
    if (type === 'embedded' && meta.iframeSrc) {
      component = component || 'IFrameView';
    }
    if (type === 'link' && meta.link) {
      component = 'IFrameView';
    }

    return {
      pid: body?.pid ? String(body.pid) : null,
      name,
      path,
      component,
      redirect,
      type,
      authCode: body?.authCode ? String(body.authCode) : null,
      status: body?.status === undefined ? 1 : Number(body.status),
      meta,
      sort: Number(meta.order ?? body?.sort ?? 0),
    };
  }

  /**
   * 菜单删除后，同步清理角色权限里残留的菜单 ID。
   *
   * 超级管理员使用 `['*']`，不需要处理。
   *
   * @param removedIds 被删除的菜单 ID（含子级）
   */
  private async removeFromRolePermissions(removedIds: string[]) {
    const removed = new Set(removedIds);
    const roles = await this.roleRepo.find();
    const changed: RoleEntity[] = [];
    for (const role of roles) {
      if (role.code === 'super') continue;
      const current = role.permissions ?? [];
      const next = current.filter((item) => !removed.has(item));
      if (next.length !== current.length) {
        role.permissions = next;
        changed.push(role);
      }
    }
    if (changed.length > 0) {
      await this.roleRepo.save(changed);
    }
  }

  /**
   * 汇总多个角色被授权的菜单 ID。
   *
   * @param roles 角色编码列表
   */
  private async resolveAllowedIds(roles: string[]) {
    if (!roles?.length) return [];
    const roleRows = await this.roleRepo.find({ where: { code: In(roles) } });
    const ids = new Set<string>();
    for (const role of roleRows) {
      if (role.status !== 1) continue;
      for (const id of role.permissions ?? []) {
        ids.add(String(id));
      }
    }
    return [...ids];
  }

  /**
   * 去掉实体里的时间戳，避免恢复时写入过期时间。
   *
   * @param row 菜单行
   */
  private toMenuSnapshot(row: MenuEntity) {
    const { createTime: _createTime, updateTime: _updateTime, ...rest } = row;
    return rest as Record<string, any>;
  }

  /**
   * 为缺少组件的内嵌菜单补上 IFrameView。
   *
   * @param rows 菜单列表
   */
  private withIframeComponent(rows: MenuEntity[]) {
    return rows.map((item) => {
      if (item.type === 'embedded' && !item.component) {
        return { ...item, component: 'IFrameView' };
      }
      return item;
    });
  }
}
