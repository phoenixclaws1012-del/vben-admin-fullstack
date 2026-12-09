import type {
  CreateUserInput as CreateUserContract,
  CreateUserResult as CreateUserResultContract,
  OperationLog as OperationLogContract,
  ResetPasswordResult as ResetPasswordResultContract,
  SystemUser as SystemUserContract,
  SystemUserLeaderDept as SystemUserLeaderDeptContract,
  SystemUserLeaderDeptImpact as SystemUserLeaderDeptImpactContract,
  SystemUserOption as SystemUserOptionContract,
  TransferEnqueueResult as TransferEnqueueResultContract,
  UpdateUserInput as UpdateUserContract,
  UserListQuery as UserListQueryContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemUserApi {
  export type SystemUser = SystemUserContract;
  export type CreateUserInput = CreateUserContract;
  export type CreateUserResult = CreateUserResultContract;
  export type ResetPasswordResult = ResetPasswordResultContract;
  export type UpdateUserInput = UpdateUserContract;
  export type UserListQuery = UserListQueryContract;
  export type UserOption = SystemUserOptionContract;
  export type UserLeaderDept = SystemUserLeaderDeptContract;
  export type UserLeaderDeptImpact = SystemUserLeaderDeptImpactContract;
  export type TransferEnqueueResult = TransferEnqueueResultContract;
  export type UserHistoryItem = OperationLogContract;
  export interface UserImportError {
    data?: Record<string, string>;
    message: string;
    row: number;
    username?: string;
  }
  export interface BatchUserResult {
    errors: Array<{ id: string; message: string }>;
    failed: number;
    success: number;
    total: number;
  }
  export interface UserImportResult {
    errors: UserImportError[];
    failed: number;
    success: number;
    total: number;
    /** 失败明细 XLSX 的 base64，失败行大于 0 时返回 */
    failedReport?: string;
  }
}

/**
 * 获取用户列表数据
 */
async function getUserList(
  params: Recordable<any> | SystemUserApi.UserListQuery,
) {
  return requestClient.get<Array<SystemUserApi.SystemUser>>(
    '/system/user/list',
    { params },
  );
}

/**
 * 创建用户
 * @param data 用户数据
 */
async function createUser(data: SystemUserApi.CreateUserInput) {
  return requestClient.post<SystemUserApi.CreateUserResult>(
    '/system/user',
    data,
  );
}

/**
 * 重置用户密码；不传密码时按系统策略取固定值或随机生成
 *
 * @param id 用户 ID
 * @param password 新密码
 */
async function resetUserPassword(id: string, password?: string) {
  return requestClient.post<SystemUserApi.ResetPasswordResult>(
    `/system/user/${id}/reset-password`,
    { password },
  );
}

/**
 * 更新用户
 *
 * @param id 用户 ID
 * @param data 用户数据
 */
async function updateUser(id: string, data: SystemUserApi.UpdateUserInput) {
  return requestClient.put(`/system/user/${id}`, data);
}

/**
 * 删除用户
 * @param id 用户 ID
 */
async function deleteUser(id: string) {
  return requestClient.delete(`/system/user/${id}`);
}

/**
 * 获取用户详情
 * @param id 用户 ID
 */
async function getUserDetail(id: string) {
  return requestClient.get<SystemUserApi.SystemUser>(`/system/user/${id}`);
}

/**
 * 查询指定用户的操作历史
 * @param id 用户 ID
 * @param params 分页参数
 */
async function getUserHistory(id: string, params: Recordable<any> = {}) {
  return requestClient.get<{
    items: SystemUserApi.UserHistoryItem[];
    total: number;
  }>(`/system/user/${id}/history`, { params });
}

/**
 * 获取用户下拉选项，供部门负责人等选择器使用
 * @param keyword 姓名或账号关键词
 */
async function getUserOptions(keyword?: string) {
  return requestClient.get<Array<SystemUserApi.UserOption>>(
    '/system/user/options',
    { params: { keyword } },
  );
}

/**
 * 查询指定用户担任负责人的部门
 * @param id 用户 ID
 */
async function getUserLeaderDepts(id: string) {
  return requestClient.get<Array<SystemUserApi.UserLeaderDept>>(
    `/system/user/${id}/leader-depts`,
  );
}

/**
 * 批量查询用户担任负责人的部门，用于批量停用/删除前的影响提示
 * @param ids 用户 ID 列表
 */
async function getUserLeaderDeptImpacts(ids: string[]) {
  return requestClient.post<Array<SystemUserApi.UserLeaderDeptImpact>>(
    '/system/user/leader-depts/batch',
    { ids },
  );
}

/**
 * 按当前筛选条件导出用户 CSV
 * @param params 查询参数
 */
async function exportUsers(params: Recordable<any>) {
  return requestClient.get<SystemUserApi.TransferEnqueueResult>(
    '/system/user/export',
    { params },
  );
}

/**
 * 批量修改用户状态
 */
async function batchUpdateUserStatus(ids: string[], status: 0 | 1) {
  return requestClient.post<SystemUserApi.BatchUserResult>(
    '/system/user/batch/status',
    { ids, status },
  );
}

/**
 * 批量设置用户岗位（整体覆盖）
 */
async function batchUpdateUserPosts(ids: string[], postIds: string[]) {
  return requestClient.post<SystemUserApi.BatchUserResult>(
    '/system/user/batch/posts',
    { ids, postIds },
  );
}

/**
 * 导出指定用户的操作历史 CSV
 */
async function exportUserHistory(id: string) {
  return requestClient.download(`/system/user/${id}/history/export`);
}

/**
 * 批量调整用户部门
 */
async function batchUpdateUserDept(ids: string[], deptId: string) {
  return requestClient.post<SystemUserApi.BatchUserResult>(
    '/system/user/batch/dept',
    { deptId, ids },
  );
}

/**
 * 批量删除用户
 */
async function batchDeleteUsers(ids: string[]) {
  return requestClient.post<SystemUserApi.BatchUserResult>(
    '/system/user/batch/delete',
    { ids },
  );
}

/**
 * 下载用户批量导入模板
 */
async function downloadUserImportTemplate() {
  return requestClient.download('/system/user/import-template/xlsx');
}

/**
 * 批量导入用户
 * @param file CSV 文件
 */
async function importUsers(file: File) {
  return requestClient.upload<SystemUserApi.TransferEnqueueResult>(
    '/system/user/import',
    { file },
  );
}

export {
  batchDeleteUsers,
  batchUpdateUserDept,
  batchUpdateUserPosts,
  batchUpdateUserStatus,
  createUser,
  deleteUser,
  downloadUserImportTemplate,
  exportUserHistory,
  exportUsers,
  getUserDetail,
  getUserHistory,
  getUserLeaderDeptImpacts,
  getUserLeaderDepts,
  getUserList,
  getUserOptions,
  importUsers,
  resetUserPassword,
  updateUser,
};
