import type {
  CreateUserInput as CreateUserContract,
  SystemUser as SystemUserContract,
  UpdateUserInput as UpdateUserContract,
  UserListQuery as UserListQueryContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemUserApi {
  export type SystemUser = SystemUserContract;
  export type CreateUserInput = CreateUserContract;
  export type UpdateUserInput = UpdateUserContract;
  export type UserListQuery = UserListQueryContract;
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
  return requestClient.post('/system/user', data);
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

export { createUser, deleteUser, getUserList, updateUser };
