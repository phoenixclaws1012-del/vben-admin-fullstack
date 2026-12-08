import type {
  CreateNoticeInput as CreateNoticeInputContract,
  MyNoticeItem as MyNoticeItemContract,
  MyNoticeListQuery as MyNoticeListQueryContract,
  MyNoticeListResult as MyNoticeListResultContract,
  NoticeItem as NoticeItemContract,
  NoticeListQuery as NoticeListQueryContract,
  NoticeListResult as NoticeListResultContract,
  NoticeUnreadResult as NoticeUnreadResultContract,
  UpdateNoticeInput as UpdateNoticeInputContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemNoticeApi {
  export type NoticeItem = NoticeItemContract;
  export type NoticeListQuery = NoticeListQueryContract;
  export type NoticeListResult = NoticeListResultContract;
  export type CreateNoticeInput = CreateNoticeInputContract;
  export type UpdateNoticeInput = UpdateNoticeInputContract;
  export type MyNoticeItem = MyNoticeItemContract;
  export type MyNoticeListQuery = MyNoticeListQueryContract;
  export type MyNoticeListResult = MyNoticeListResultContract;
  export type NoticeUnreadResult = NoticeUnreadResultContract;
}

/**
 * 通知公告管理列表
 *
 * @param params 查询参数
 */
async function getNoticeList(
  params: Recordable<any> | SystemNoticeApi.NoticeListQuery,
) {
  return requestClient.get<SystemNoticeApi.NoticeListResult>(
    '/system/notice/list',
    { params },
  );
}

/**
 * 创建通知公告
 *
 * @param data 创建入参
 */
async function createNotice(data: SystemNoticeApi.CreateNoticeInput) {
  return requestClient.post<{ id: string }>('/system/notice', data);
}

/**
 * 更新通知公告
 *
 * @param id 通知 ID
 * @param data 更新入参
 */
async function updateNotice(
  id: string,
  data: SystemNoticeApi.UpdateNoticeInput,
) {
  return requestClient.put<{ id: string }>(`/system/notice/${id}`, data);
}

/**
 * 删除通知公告
 *
 * @param id 通知 ID
 */
async function deleteNotice(id: string) {
  return requestClient.delete<{ id: string }>(`/system/notice/${id}`);
}

/**
 * 发布通知公告
 *
 * @param id 通知 ID
 */
async function publishNotice(id: string) {
  return requestClient.post<{ id: string; status: number }>(
    `/system/notice/${id}/publish`,
  );
}

/**
 * 撤回通知公告
 *
 * @param id 通知 ID
 */
async function withdrawNotice(id: string) {
  return requestClient.post<{ id: string; status: number }>(
    `/system/notice/${id}/withdraw`,
  );
}

/**
 * 我的站内信
 *
 * @param params 查询参数
 */
async function getMyNotices(
  params?: Recordable<any> | SystemNoticeApi.MyNoticeListQuery,
) {
  return requestClient.get<SystemNoticeApi.MyNoticeListResult>(
    '/system/notice/my',
    { params },
  );
}

/**
 * 未读数量
 */
async function getNoticeUnreadCount() {
  return requestClient.get<SystemNoticeApi.NoticeUnreadResult>(
    '/system/notice/unread-count',
  );
}

/**
 * 标记单条已读
 *
 * @param id 通知 ID
 */
async function markNoticeRead(id: string) {
  return requestClient.post<{ id: string }>(`/system/notice/${id}/read`);
}

/**
 * 全部标记已读
 */
async function markAllNoticesRead() {
  return requestClient.post<{ count: number }>('/system/notice/read-all');
}

export {
  createNotice,
  deleteNotice,
  getMyNotices,
  getNoticeList,
  getNoticeUnreadCount,
  markAllNoticesRead,
  markNoticeRead,
  publishNotice,
  updateNotice,
  withdrawNotice,
};
