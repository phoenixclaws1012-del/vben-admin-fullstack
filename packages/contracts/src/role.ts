import type { Status } from './common';

/**
 * 系统角色契约。
 */

/**
 * 数据范围：1 全部、2 自定义部门、3 本部门、4 本部门及以下、5 仅本人、
 * 6 本人负责的部门（含下级部门）
 */
export type DataScope = 1 | 2 | 3 | 4 | 5 | 6;

/** 角色 */
export interface SystemRole {
  /** 角色 ID */
  id: string;
  /** 角色名称 */
  name: string;
  /** 角色编码 */
  code: string;
  /** 状态 */
  status: Status;
  /** 备注 */
  remark: null | string;
  /** 授权的菜单/按钮 ID 列表 */
  permissions: string[];
  /** 数据范围 */
  dataScope: DataScope;
  /** 自定义数据范围下的部门 ID 列表 */
  deptIds: string[];
  /** 角色成员数量，列表接口回填 */
  memberCount?: number;
  /** 创建时间，ISO 字符串 */
  createTime: string;
}

/** 角色成员 */
export interface RoleMember {
  /** 用户 ID */
  id: string;
  /** 登录账号 */
  username: string;
  /** 用户姓名 */
  name: string;
  /** 所属部门 ID */
  deptId: null | string;
  /** 所属部门名称 */
  deptName: null | string;
  /** 状态 */
  status: Status;
  /** 创建时间 */
  createTime: string;
}

/** 创建角色入参 */
export interface CreateRoleInput {
  /** 角色名称 */
  name: string;
  /** 角色编码；不传时后端自动生成 */
  code?: string;
  /** 状态 */
  status?: Status;
  /** 备注 */
  remark?: null | string;
  /** 授权 ID 列表 */
  permissions?: string[];
  /** 数据范围，默认 5（仅本人） */
  dataScope?: DataScope;
  /** 自定义数据范围下的部门 ID 列表 */
  deptIds?: string[];
}

/** 更新角色入参 */
export type UpdateRoleInput = Partial<CreateRoleInput>;

/** 角色成员查询参数 */
export interface RoleMemberQuery {
  page?: number;
  pageSize?: number;
  name?: string;
  username?: string;
  status?: string;
}

/** 角色列表查询参数 */
export interface RoleListQuery {
  page?: number;
  pageSize?: number;
  name?: string;
  id?: string;
  remark?: string;
  status?: string;
  startTime?: string;
  endTime?: string;
}

/** 角色数据范围变更记录 */
export interface RoleScopeLog {
  id: string;
  roleId: string;
  roleName: string;
  oldScope: DataScope;
  newScope: DataScope;
  oldDeptIds: string[];
  newDeptIds: string[];
  operatorId: null | string;
  operatorName: null | string;
  createTime: string;
}
