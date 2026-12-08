import type { MenuSeedNode } from './seed-data';

import { MENU_SEED, ROLE_SEED } from './seed-data';

/**
 * 超管专属菜单：服务监控、缓存管理只对 super 开放。
 */
const SUPER_ONLY_IDS = new Set(['210', '211']);

/** 展平菜单种子，收集所有可见菜单（目录 + 页面 + 外链）的 ID */
function collectMenuIds(nodes: MenuSeedNode[], result: string[] = []) {
  for (const node of nodes) {
    if (node.type !== 'button') result.push(node.id);
    if (node.children?.length) collectMenuIds(node.children, result);
  }
  return result;
}

describe('seed-data 菜单与角色权限一致性', () => {
  it('admin 种子覆盖除超管专属外的所有菜单', () => {
    const admin = ROLE_SEED.find((role) => role.code === 'admin');
    expect(admin).toBeTruthy();
    const permissions = new Set(admin?.permissions);

    const missing = collectMenuIds(MENU_SEED).filter(
      (id) => !SUPER_ONLY_IDS.has(id) && !permissions.has(id),
    );
    expect(missing).toEqual([]);
  });

  it('admin 种子包含系统管理四个分组与导入导出入口', () => {
    const admin = ROLE_SEED.find((role) => role.code === 'admin');
    const permissions = new Set(admin?.permissions);
    for (const id of ['220', '221', '222', '223', '214', '21401']) {
      expect(permissions.has(id)).toBe(true);
    }
    expect(permissions.has('210')).toBe(false);
    expect(permissions.has('211')).toBe(false);
  });
});
