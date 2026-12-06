import type {
  CreateRoleInput as CreateRoleContract,
  SystemRole as SystemRoleContract,
  UpdateRoleInput as UpdateRoleContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemRoleApi {
  export type SystemRole = SystemRoleContract;
  export type CreateRoleInput = CreateRoleContract;
  export type UpdateRoleInput = UpdateRoleContract;
}

/**
 * 获取角色列表数据
 */
async function getRoleList(params: Recordable<any>) {
  return requestClient.get<Array<SystemRoleApi.SystemRole>>(
    '/system/role/list',
    { params },
  );
}

/**
 * 获取全部角色，用于用户表单的角色选择
 */
async function getRoleAll() {
  return requestClient.get<Array<SystemRoleApi.SystemRole>>('/system/role/all');
}

/**
 * 创建角色
 * @param data 角色数据
 */
async function createRole(data: SystemRoleApi.CreateRoleInput) {
  return requestClient.post('/system/role', data);
}

/**
 * 更新角色
 *
 * @param id 角色 ID
 * @param data 角色数据
 */
async function updateRole(id: string, data: SystemRoleApi.UpdateRoleInput) {
  return requestClient.put(`/system/role/${id}`, data);
}

/**
 * 删除角色
 * @param id 角色 ID
 */
async function deleteRole(id: string) {
  return requestClient.delete(`/system/role/${id}`);
}

export { createRole, deleteRole, getRoleAll, getRoleList, updateRole };
