/**
 * 认证相关契约。
 */

/** 登录参数 */
export interface LoginParams {
  /** 登录用户名 */
  username: string;
  /** 登录密码 */
  password: string;
}

/** 登录成功返回 */
export interface LoginResult {
  /** 用户 ID */
  userId: string;
  /** 登录用户名 */
  username: string;
  /** 用户姓名 */
  realName: string;
  /** 头像地址 */
  avatar: string;
  /** 角色编码列表 */
  roles: string[];
  /** 登录后的默认首页 */
  homePath: string;
  /** 访问令牌 */
  accessToken: string;
}

/** 当前登录用户信息 */
export interface UserInfo {
  /** 用户 ID */
  userId: string;
  /** 登录用户名 */
  username: string;
  /** 用户姓名 */
  realName: string;
  /** 头像地址 */
  avatar: string;
  /** 角色编码列表 */
  roles: string[];
  /** 登录后的默认首页 */
  homePath: string;
}

/** 刷新令牌返回（baseRequestClient 包装后的结构） */
export interface RefreshTokenResult {
  /** 新的 access token */
  data: string;
  /** HTTP 状态码 */
  status: number;
}
