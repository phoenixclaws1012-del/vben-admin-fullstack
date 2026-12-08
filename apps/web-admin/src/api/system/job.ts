import type {
  CreateJobInput as CreateJobInputContract,
  JobHandlerItem as JobHandlerItemContract,
  JobItem as JobItemContract,
  JobListQuery as JobListQueryContract,
  JobListResult as JobListResultContract,
  JobLogItem as JobLogItemContract,
  JobLogListQuery as JobLogListQueryContract,
  JobLogListResult as JobLogListResultContract,
  UpdateJobInput as UpdateJobInputContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemJobApi {
  export type JobItem = JobItemContract;
  export type JobListQuery = JobListQueryContract;
  export type JobListResult = JobListResultContract;
  export type CreateJobInput = CreateJobInputContract;
  export type UpdateJobInput = UpdateJobInputContract;
  export type JobLogItem = JobLogItemContract;
  export type JobLogListQuery = JobLogListQueryContract;
  export type JobLogListResult = JobLogListResultContract;
  export type JobHandlerItem = JobHandlerItemContract;
}

/**
 * 定时任务列表
 *
 * @param params 查询参数
 */
async function getJobList(params: Recordable<any> | SystemJobApi.JobListQuery) {
  return requestClient.get<SystemJobApi.JobListResult>('/system/job/list', {
    params,
  });
}

/**
 * 白名单处理器
 */
async function getJobHandlers() {
  return requestClient.get<SystemJobApi.JobHandlerItem[]>(
    '/system/job/handlers',
  );
}

/**
 * 创建任务
 *
 * @param data 创建入参
 */
async function createJob(data: SystemJobApi.CreateJobInput) {
  return requestClient.post<{ id: string }>('/system/job', data);
}

/**
 * 更新任务
 *
 * @param id 任务 ID
 * @param data 更新入参
 */
async function updateJob(id: string, data: SystemJobApi.UpdateJobInput) {
  return requestClient.put<{ id: string }>(`/system/job/${id}`, data);
}

/**
 * 删除任务
 *
 * @param id 任务 ID
 */
async function deleteJob(id: string) {
  return requestClient.delete<{ id: string }>(`/system/job/${id}`);
}

/**
 * 启停任务
 *
 * @param id 任务 ID
 * @param status 目标状态
 */
async function setJobStatus(id: string, status: number) {
  return requestClient.post<{ id: string; status: number }>(
    `/system/job/${id}/status`,
    { status },
  );
}

/**
 * 立即执行一次
 *
 * @param id 任务 ID
 */
async function runJob(id: string) {
  return requestClient.post<{
    attempts: number;
    durationMs: number;
    message: string;
    status: number;
  }>(`/system/job/${id}/run`);
}

/**
 * 执行记录
 *
 * @param params 查询参数
 */
async function getJobLogs(
  params: Recordable<any> | SystemJobApi.JobLogListQuery,
) {
  return requestClient.get<SystemJobApi.JobLogListResult>('/system/job/logs', {
    params,
  });
}

export {
  createJob,
  deleteJob,
  getJobHandlers,
  getJobList,
  getJobLogs,
  runJob,
  setJobStatus,
  updateJob,
};
