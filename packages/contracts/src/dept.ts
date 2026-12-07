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
  /** 负责人 */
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
  leader?: null | string;
  phone?: null | string;
  email?: null | string;
  status?: Status;
  remark?: null | string;
  sort?: number;
}

/** 更新部门入参 */
export type UpdateDeptInput = Partial<CreateDeptInput>;
