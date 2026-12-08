import type { Status } from './common';

/**
 * 组织部门契约。
 */

/** 部门 */
export interface SystemDept {
  /** 部门 ID */
  id: string;
  /** 上级部门 ID */
  pid: null | string;
  /** 部门名称 */
  name: string;
  /** 负责人用户 ID，为空表示未设置负责人 */
  leaderId: null | string;
  /** 负责人姓名，列表接口回填；负责人未绑定时兜底返回历史文本 */
  leaderName?: null | string;
  /** 负责人状态：1 启用、0 禁用；未设置负责人时为空 */
  leaderStatus?: null | Status;
  /**
   * 负责人历史文本。
   * @deprecated 已改为 `leaderId` 绑定系统用户，仅用于兼容旧数据展示
   */
  leader: null | string;
  /** 联系电话 */
  phone: null | string;
  /** 联系邮箱 */
  email: null | string;
  /** 状态 */
  status: Status;
  /** 备注 */
  remark: null | string;
  /** 同级排序值 */
  sort: number;
  /** 创建时间，ISO 字符串 */
  createTime: string;
  /** 子部门 */
  children?: SystemDept[];
}

/** 创建部门入参 */
export interface CreateDeptInput {
  name: string;
  pid?: null | string;
  /** 负责人用户 ID */
  leaderId?: null | string;
  /**
   * 负责人历史文本。
   * @deprecated 请改用 `leaderId`
   */
  leader?: null | string;
  phone?: null | string;
  email?: null | string;
  status?: Status;
  remark?: null | string;
  sort?: number;
}

/** 更新部门入参 */
export type UpdateDeptInput = Partial<CreateDeptInput>;

/** 部门负责人变更记录 */
export interface SystemDeptLeaderLog {
  /** 记录 ID */
  id: string;
  /** 部门 ID */
  deptId: string;
  /** 部门名称快照 */
  deptName: string;
  /** 旧负责人 ID，首次设置时为空 */
  oldLeaderId: null | string;
  /** 旧负责人姓名快照 */
  oldLeaderName: null | string;
  /** 新负责人 ID，解绑时为空 */
  newLeaderId: null | string;
  /** 新负责人姓名快照 */
  newLeaderName: null | string;
  /** 操作人姓名 */
  operatorName: null | string;
  /** 变更时间，ISO 字符串 */
  createTime: string;
}
