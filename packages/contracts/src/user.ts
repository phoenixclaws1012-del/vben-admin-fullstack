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
  /** 所属部门名称，列表接口回填 */
  deptName?: null | string;
  /** 备注 */
  remark: null | string;
  /** 角色编码列表 */
  roles: string[];
  /** 角色名称列表，列表接口回填 */
  roleNames?: string[];
  /** 岗位 ID 列表 */
  postIds?: string[];
  /** 岗位名称列表，列表接口回填 */
  postNames?: string[];
  /** 登录后的默认首页 */
  homePath: string;
  /** 是否必须先修改初始密码 */
  mustChangePassword?: boolean;
  /** 创建时间，ISO 字符串 */
  createTime: string;
}

/** 创建用户入参 */
export interface CreateUserInput {
  /** 登录用户名；不传时后端自动生成 */
  username?: string;
  /** 初始登录密码；不传时按系统初始密码策略取固定值或随机生成 */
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
  /** 岗位 ID 列表 */
  postIds?: string[];
  /** 默认首页 */
  homePath?: string;
}

/** 创建用户结果；仅随机密码模式会返回一次性明文 */
export interface CreateUserResult extends SystemUser {
  /** 系统随机生成的初始密码，只在创建响应中出现一次 */
  initialPassword?: string;
}

/** 重置密码结果；仅随机密码模式会返回一次性明文 */
export interface ResetPasswordResult {
  /** 是否由系统随机生成 */
  generated: boolean;
  /** 随机生成的密码，只展示一次 */
  initialPassword?: string;
}

/** 更新用户入参 */
export type UpdateUserInput = Partial<CreateUserInput>;

/** 用户下拉选项，供部门负责人等选择器使用 */
export interface SystemUserOption {
  /** 用户 ID */
  id: string;
  /** 用户姓名 */
  name: string;
  /** 登录用户名 */
  username: string;
  /** 所属部门 ID */
  deptId: null | string;
  /** 所属部门名称 */
  deptName?: null | string;
  /** 是否已停用：停用用户仍可回显，但不能被新选中 */
  disabled: boolean;
}

/** 用户作为负责人的部门，用于转部门或停用前的影响提示 */
export interface SystemUserLeaderDept {
  /** 部门 ID */
  id: string;
  /** 部门名称 */
  name: string;
}

/** 单个用户作为负责人的部门汇总，用于批量停用前的影响提示 */
export interface SystemUserLeaderDeptImpact {
  /** 用户 ID */
  userId: string;
  /** 用户姓名 */
  userName: string;
  /** 该用户担任负责人的部门名称 */
  deptNames: string[];
}

/** 用户列表查询参数 */
export interface UserListQuery {
  /** 当前页码 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
  /** 用户姓名，模糊匹配 */
  name?: string;
  /** 登录账号，模糊匹配 */
  username?: string;
  /** 用户 ID */
  id?: string;
  /** 备注，模糊匹配 */
  remark?: string;
  /** 部门 ID */
  deptId?: string;
  /** 是否包含下级部门：'1' 包含、'0' 仅当前部门 */
  includeChildDept?: string;
  /** 状态字符串 */
  status?: string;
  /** 性别字符串 */
  gender?: string;
  /** 创建时间下界 */
  startTime?: string;
  /** 创建时间上界 */
  endTime?: string;
}
