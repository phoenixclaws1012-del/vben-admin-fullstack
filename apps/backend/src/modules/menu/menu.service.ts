import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';

import { firstString } from '../../common/query.util';
import { RedisService } from '../../redis/redis.service';
import { RoleEntity } from '../roles/role.entity';
import { MenuEntity, type MenuType } from './menu.entity';

const MENU_TYPES: MenuType[] = [
  'catalog',
  'menu',
  'embedded',
  'link',
  'button',
];

const CACHE_KEY = 'cache:menu:all';

@Injectable()
export class MenuService {
  constructor(
    @InjectRepository(MenuEntity)
    private readonly repo: Repository<MenuEntity>,
    @InjectRepository(RoleEntity)
    private readonly roleRepo: Repository<RoleEntity>,
    private readonly redis: RedisService,
  ) {}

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

  async invalidateCache() {
    await this.redis.del(CACHE_KEY);
  }

  async tree() {
    const rows = await this.findAllCached();
    return this.buildTree(rows);
  }

  /** 当前用户可访问的菜单树（过滤禁用、按钮，并按角色授权裁剪） */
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

  /** 当前用户的按钮权限码 */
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

  async nameExists(name: string, id?: string) {
    if (!name) return false;
    const found = await this.repo.findOne({ where: { name } });
    return !!found && found.id !== id;
  }

  async pathExists(path: string, id?: string) {
    if (!path) return false;
    const found = await this.repo.findOne({ where: { path } });
    return !!found && found.id !== id;
  }

  async create(body: Record<string, any>) {
    const payload = await this.normalizePayload(body);
    if (await this.repo.findOne({ where: { name: payload.name } })) {
      throw new BadRequestException('菜单名称已存在');
    }
    if (payload.path && (await this.repo.findOne({ where: { path: payload.path } }))) {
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

  async update(id: string, body: Record<string, any>) {
    const current = await this.repo.findOne({ where: { id } });
    if (!current) throw new NotFoundException('菜单不存在');

    const payload = await this.normalizePayload({ ...current, ...body });

    if (payload.name !== current.name) {
      const sameName = await this.repo.findOne({ where: { name: payload.name } });
      if (sameName && sameName.id !== id) {
        throw new BadRequestException('菜单名称已存在');
      }
    }
    if (payload.path && payload.path !== current.path) {
      const samePath = await this.repo.findOne({ where: { path: payload.path } });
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

  async remove(id: string) {
    const current = await this.repo.findOne({ where: { id } });
    if (!current) throw new NotFoundException('菜单不存在');
    const ids = [id, ...(await this.collectDescendantIds(id))];
    await this.repo.delete({ id: In(ids) });
    await this.invalidateCache();
    return null;
  }

  private async normalizePayload(body: Record<string, any>) {
    const type = String(body?.type ?? 'menu') as MenuType;
    if (!MENU_TYPES.includes(type)) {
      throw new BadRequestException('菜单类型不合法');
    }
    const name = String(body?.name ?? '').trim();
    if (!name) throw new BadRequestException('菜单名称不能为空');
    const meta = body?.meta && typeof body.meta === 'object' ? { ...body.meta } : {};
    if (meta.title === undefined || meta.title === null || meta.title === '') {
      throw new BadRequestException('菜单标题不能为空');
    }

    let path = body?.path ? String(body.path).trim() : null;
    let component = body?.component ? String(body.component).trim() : null;
    let redirect = body?.redirect ? String(body.redirect).trim() : null;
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

  private withIframeComponent(rows: MenuEntity[]) {
    return rows.map((item) => {
      if (item.type === 'embedded' && !item.component) {
        return { ...item, component: 'IFrameView' };
      }
      return item;
    });
  }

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
      list.sort((a, b) => {
        const ao = Number(a.meta?.order ?? a.sort ?? 999);
        const bo = Number(b.meta?.order ?? b.sort ?? 999);
        if (ao !== bo) return ao - bo;
        return String(a.name).localeCompare(String(b.name));
      });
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
}
