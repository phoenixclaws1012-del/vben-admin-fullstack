import type {
  CreatePostInput as CreatePostInputContract,
  PostMember as PostMemberContract,
  SystemPost as SystemPostContract,
  SystemPostOption as SystemPostOptionContract,
  UpdatePostInput as UpdatePostInputContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemPostApi {
  export type SystemPost = SystemPostContract;
  export type SystemPostOption = SystemPostOptionContract;
  export type PostMember = PostMemberContract;
  export type CreatePostInput = CreatePostInputContract;
  export type UpdatePostInput = UpdatePostInputContract;
}

/**
 * 获取岗位分页列表
 * @param params 查询参数
 */
async function getPostList(params: Recordable<any>) {
  return requestClient.get<{
    items: SystemPostApi.SystemPost[];
    total: number;
  }>('/system/post/list', { params });
}

/**
 * 获取启用岗位下拉选项
 */
async function getPostOptions() {
  return requestClient.get<SystemPostApi.SystemPostOption[]>(
    '/system/post/options',
  );
}

/**
 * 获取岗位成员分页列表
 * @param id 岗位 ID
 * @param params 查询参数
 */
async function getPostMembers(id: string, params: Recordable<any>) {
  return requestClient.get<{
    items: SystemPostApi.PostMember[];
    total: number;
  }>(`/system/post/${id}/members`, { params });
}

/**
 * 创建岗位
 * @param data 岗位数据
 */
async function createPost(data: SystemPostApi.CreatePostInput) {
  return requestClient.post<SystemPostApi.SystemPost>('/system/post', data);
}

/**
 * 更新岗位
 * @param id 岗位 ID
 * @param data 岗位数据
 */
async function updatePost(id: string, data: SystemPostApi.UpdatePostInput) {
  return requestClient.put<SystemPostApi.SystemPost>(
    `/system/post/${id}`,
    data,
  );
}

/**
 * 删除岗位
 * @param id 岗位 ID
 */
async function deletePost(id: string) {
  return requestClient.delete(`/system/post/${id}`);
}

/**
 * 岗位编码是否已存在
 * @param code 岗位编码
 * @param id 当前编辑的岗位 ID（可选）
 */
async function isPostCodeExists(code: string, id?: string) {
  return requestClient.get<boolean>('/system/post/code-exists', {
    params: { code, id },
  });
}

export {
  createPost,
  deletePost,
  getPostList,
  getPostMembers,
  getPostOptions,
  isPostCodeExists,
  updatePost,
};
