import type { Gender, Status } from './common';

/**
 * 系统用户契约。
 */

/** 用户列表项 */
export interface SystemUser {
  /** 用户 ID */
  id: string;
  /** 登录用户名 */
  username: string;
  /** 用户姓名 */
  name: string;
  /** 性别：0 未知、1 男、2 女 */
  gender: Gender;
  /** 状态：1 启用、0 禁用 */
  status: Status;
  /** 所属部门 ID */
  deptId: null | string;
  /** 备注 */
  remark: null | string;
  /** 角色编码列表 */
  roles: string[];
  /** 登录后的默认首页 */
  homePath: string;
  /** 创建时间，ISO 字符串 */
  createTime: string;
}

/** 创建用户入参 */
export interface CreateUserInput {
  /** 登录用户名；不传时后端自动生成 */
  username?: string;
  /** 登录密码；不传时默认 123456 */
  password?: string;
  /** 用户姓名 */
  name: string;
  /** 性别 */
  gender?: Gender;
  /** 状态 */
  status?: Status;
  /** 所属部门 ID */
  deptId?: null | string;
  /** 备注 */
  remark?: null | string;
  /** 角色编码列表 */
  roles?: string[];
  /** 默认首页 */
  homePath?: string;
}

/** 更新用户入参 */
export type UpdateUserInput = Partial<CreateUserInput>;

/** 用户列表查询参数 */
export interface UserListQuery {
  /** 当前页码 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
  /** 用户姓名，模糊匹配 */
  name?: string;
  /** 用户 ID */
  id?: string;
  /** 备注，模糊匹配 */
  remark?: string;
  /** 部门 ID */
  deptId?: string;
  /** 状态字符串 */
  status?: string;
  /** 性别字符串 */
  gender?: string;
  /** 创建时间下界 */
  startTime?: string;
  /** 创建时间上界 */
  endTime?: string;
}
