/** 通知类型：1 通知、2 公告 */
export type NoticeType = 1 | 2;

/** 通知状态：0 草稿、1 已发布、2 已撤回 */
export type NoticeStatus = 0 | 1 | 2;

/** 通知公告（管理列表口径） */
export interface NoticeItem {
  /** 主键 */
  id: string;
  /** 标题 */
  title: string;
  /** 类型 */
  type: NoticeType;
  /** 状态 */
  status: NoticeStatus;
  /** 正文 */
  content: string;
  /** 接收部门，空表示全员 */
  deptId: null | string;
  /** 接收部门名称 */
  deptName: string;
  /** 是否包含下级部门 */
  includeChild: boolean;
  /** 发布人姓名 */
  publisherName: null | string;
  /** 发布时间 */
  publishedAt: null | string;
  /** 备注 */
  remark: null | string;
  /** 创建时间 */
  createTime: string;
  /** 更新时间 */
  updateTime: string;
  /** 已读人数 */
  readCount: number;
}

/** 通知公告列表查询 */
export interface NoticeListQuery {
  /** 标题关键字 */
  title?: string;
  /** 类型 */
  type?: NoticeType;
  /** 状态 */
  status?: NoticeStatus;
  /** 页码 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
}

/** 通知公告分页结果 */
export interface NoticeListResult {
  items: NoticeItem[];
  total: number;
}

/** 创建通知公告 */
export interface CreateNoticeInput {
  /** 标题 */
  title: string;
  /** 类型 */
  type?: NoticeType;
  /** 正文 */
  content: string;
  /** 接收部门，空表示全员 */
  deptId?: null | string;
  /** 是否包含下级部门 */
  includeChild?: boolean;
  /** 备注式摘要，可选 */
  remark?: null | string;
}

/** 更新通知公告 */
export interface UpdateNoticeInput {
  /** 标题 */
  title?: string;
  /** 类型 */
  type?: NoticeType;
  /** 正文 */
  content?: string;
  /** 接收部门，空表示全员 */
  deptId?: null | string;
  /** 是否包含下级部门 */
  includeChild?: boolean;
  /** 备注式摘要，可选 */
  remark?: null | string;
}

/** 我的站内信 */
export interface MyNoticeItem {
  /** 主键 */
  id: string;
  /** 标题 */
  title: string;
  /** 类型 */
  type: NoticeType;
  /** 正文 */
  content: string;
  /** 发布时间 */
  publishedAt: string;
  /** 是否已读 */
  isRead: boolean;
  /** 阅读时间 */
  readAt: null | string;
}

/** 我的站内信查询 */
export interface MyNoticeListQuery {
  /** 只看未读 */
  onlyUnread?: boolean;
  /** 页码 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
}

/** 我的站内信分页结果 */
export interface MyNoticeListResult {
  items: MyNoticeItem[];
  total: number;
  /** 未读数 */
  unread: number;
}

/** 未读数结果 */
export interface NoticeUnreadResult {
  /** 未读数量 */
  count: number;
}
