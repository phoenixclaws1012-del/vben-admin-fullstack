import type {
  CreateMenuInput as CreateMenuContract,
  SystemMenu as SystemMenuContract,
  SystemMenuImpact as SystemMenuImpactContract,
  UpdateMenuInput as UpdateMenuContract,
} from '@vben/contracts';

// oxlint-disable-next-line unicorn/prefer-export-from
import { BADGE_TYPES, BADGE_VARIANTS, MENU_TYPES } from '@vben/contracts';

import { requestClient } from '#/api/request';

export namespace SystemMenuApi {
  /** 徽标颜色集合 */
  export const BadgeVariants = BADGE_VARIANTS;
  /** 徽标类型集合 */
  export const BadgeTypes = BADGE_TYPES;
  /** 菜单类型集合 */
  export const MenuTypes = MENU_TYPES;

  export type SystemMenu = SystemMenuContract;
  /** 菜单变更影响分析结果 */
  export type SystemMenuImpact = SystemMenuImpactContract;
  export type CreateMenuInput = CreateMenuContract;
  export type UpdateMenuInput = UpdateMenuContract;
}

/**
 * 获取菜单数据列表
 */
async function getMenuList() {
  return requestClient.get<Array<SystemMenuApi.SystemMenu>>(
    '/system/menu/list',
  );
}

async function isMenuNameExists(
  name: string,
  id?: SystemMenuApi.SystemMenu['id'],
) {
  return requestClient.get<boolean>('/system/menu/name-exists', {
    params: { id, name },
  });
}

async function isMenuPathExists(
  path: string,
  id?: SystemMenuApi.SystemMenu['id'],
) {
  return requestClient.get<boolean>('/system/menu/path-exists', {
    params: { id, path },
  });
}

/**
 * 创建菜单
 * @param data 菜单数据
 */
async function createMenu(data: SystemMenuApi.CreateMenuInput) {
  return requestClient.post('/system/menu', data);
}

/**
 * 更新菜单
 *
 * @param id 菜单 ID
 * @param data 菜单数据
 */
async function updateMenu(id: string, data: SystemMenuApi.UpdateMenuInput) {
  return requestClient.put(`/system/menu/${id}`, data);
}

/**
 * 删除菜单
 * @param id 菜单 ID
 */
async function deleteMenu(id: string) {
  return requestClient.delete(`/system/menu/${id}`);
}

/**
 * 菜单变更影响分析：删除或改权限码前，查看受影响的角色与用户。
 * @param id 菜单 ID
 */
async function getMenuImpact(id: string) {
  return requestClient.get<SystemMenuApi.SystemMenuImpact>(
    `/system/menu/${id}/impact`,
  );
}

/**
 * 批量更新菜单排序（拖拽排序）
 * @param items 排序项
 */
async function sortMenus(items: Array<{ id: string; sort: number }>) {
  return requestClient.post('/system/menu/sort', { items });
}

export {
  createMenu,
  deleteMenu,
  getMenuImpact,
  getMenuList,
  isMenuNameExists,
  isMenuPathExists,
  sortMenus,
  updateMenu,
};
