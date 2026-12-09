import type {
  CreateDeptInput as CreateDeptContract,
  SystemDept as SystemDeptContract,
  SystemDeptLeaderLog as SystemDeptLeaderLogContract,
  UpdateDeptInput as UpdateDeptContract,
} from '@vben/contracts';

import { requestClient } from '#/api/request';

export namespace SystemDeptApi {
  export type SystemDept = SystemDeptContract;
  export type CreateDeptInput = CreateDeptContract;
  export type UpdateDeptInput = UpdateDeptContract;
  export type SystemDeptLeaderLog = SystemDeptLeaderLogContract;
}

/**
 * 获取部门列表数据
 */
async function getDeptList() {
  return requestClient.get<Array<SystemDeptApi.SystemDept>>(
    '/system/dept/list',
  );
}

/**
 * 查询部门负责人变更记录
 * @param id 部门 ID
 * @param limit 最多返回条数
 */
async function getDeptLeaderLogs(id: string, limit = 50) {
  return requestClient.get<Array<SystemDeptApi.SystemDeptLeaderLog>>(
    `/system/dept/${id}/leader-logs`,
    { params: { limit } },
  );
}

/**
 * 创建部门
 * @param data 部门数据
 */
async function createDept(data: SystemDeptApi.CreateDeptInput) {
  return requestClient.post('/system/dept', data);
}

/**
 * 更新部门
 *
 * @param id 部门 ID
 * @param data 部门数据
 */
async function updateDept(id: string, data: SystemDeptApi.UpdateDeptInput) {
  return requestClient.put(`/system/dept/${id}`, data);
}

/**
 * 删除部门
 * @param id 部门 ID
 */
async function deleteDept(id: string) {
  return requestClient.delete(`/system/dept/${id}`);
}

/**
 * 合并部门：把源部门整体并入目标部门
 * @param sourceId 源部门 ID
 * @param targetId 目标部门 ID
 */
async function mergeDepts(sourceId: string, targetId: string) {
  return requestClient.post<{
    children: number;
    leaderMoved: boolean;
    roles: number;
    users: number;
  }>('/system/dept/merge', { sourceId, targetId });
}

/**
 * 批量更新部门排序（拖拽排序）
 * @param items 排序项
 */
async function sortDepts(items: Array<{ id: string; sort: number }>) {
  return requestClient.post('/system/dept/sort', { items });
}

export {
  createDept,
  deleteDept,
  getDeptLeaderLogs,
  getDeptList,
  mergeDepts,
  sortDepts,
  updateDept,
};
