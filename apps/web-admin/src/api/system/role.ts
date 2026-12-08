import type {
  CreateRoleInput as CreateRoleContract,
  RoleMember as RoleMemberContract,
  RoleMemberQuery as RoleMemberQueryContract,
  RoleScopeLog as RoleScopeLogContract,
  SystemRole as SystemRoleContract,
  UpdateRoleInput as UpdateRoleContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemRoleApi {
  export type SystemRole = SystemRoleContract;
  export type CreateRoleInput = CreateRoleContract;
  export type UpdateRoleInput = UpdateRoleContract;
  export type RoleMember = RoleMemberContract;
  /** 角色数据范围变更记录 */
  export type RoleScopeLog = RoleScopeLogContract;
  export type RoleMemberQuery = RoleMemberQueryContract;
  export interface RolePermissionItem {
    authCode: null | string;
    id: string;
    name: string;
    path: null | string;
    title: string;
    type: string;
  }
  export interface RolePermissionDiff {
    added: RolePermissionItem[];
    common: number;
    left: {
      code: string;
      id: string;
      name: string;
      permissionCount: number;
    };
    removed: RolePermissionItem[];
    right: {
      code: string;
      id: string;
      name: string;
      permissionCount: number;
    };
  }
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
 * 角色数据范围变更记录
 * @param id 角色 ID
 */
async function getRoleScopeLogs(id: string) {
  return requestClient.get<Array<SystemRoleApi.RoleScopeLog>>(
    `/system/role/${id}/scope-logs`,
  );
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
 * 复制角色，副本默认禁用
 * @param id 源角色 ID
 */
async function copyRole(id: string) {
  return requestClient.post<SystemRoleApi.SystemRole>(
    `/system/role/${id}/copy`,
  );
}

/**
 * 删除角色
 * @param id 角色 ID
 */
async function deleteRole(id: string) {
  return requestClient.delete(`/system/role/${id}`);
}

/**
 * 对比两个角色的权限差异
 */
async function compareRolePermissions(leftId: string, rightId: string) {
  return requestClient.get<SystemRoleApi.RolePermissionDiff>(
    '/system/role/compare',
    { params: { leftId, rightId } },
  );
}

/**
 * 分页查询角色成员
 * @param id 角色 ID
 * @param params 查询参数
 */
async function getRoleMembers(
  id: string,
  params: SystemRoleApi.RoleMemberQuery,
) {
  return requestClient.get<{
    items: SystemRoleApi.RoleMember[];
    total: number;
  }>(`/system/role/${id}/users`, { params });
}

export {
  compareRolePermissions,
  copyRole,
  createRole,
  deleteRole,
  getRoleAll,
  getRoleList,
  getRoleMembers,
  getRoleScopeLogs,
  updateRole,
};
