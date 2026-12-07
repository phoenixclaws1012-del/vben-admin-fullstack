/**
 * 认证相关契约。
 */

/** 登录参数 */
export interface LoginParams {
  /** 登录用户名 */
  username: string;
  /** 登录密码 */
  password: string;
  /** 图形验证码 ID，开启验证码时必填 */
  captchaId?: string;
  /** 图形验证码内容，开启验证码时必填 */
  captchaCode?: string;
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
  /** 是否必须先修改初始密码 */
  mustChangePassword: boolean;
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
  /** 个人简介 */
  introduction?: null | string;
  /** 角色编码列表 */
  roles: string[];
  /** 角色名称列表 */
  roleNames?: string[];
  /** 登录后的默认首页 */
  homePath: string;
  /** 是否必须先修改初始密码 */
  mustChangePassword: boolean;
}

/** 修改密码参数 */
export interface ChangePasswordParams {
  /** 原密码 */
  oldPassword: string;
  /** 新密码，至少 8 位且包含字母和数字 */
  newPassword: string;
}

/** 更新个人资料参数 */
export interface UpdateProfileParams {
  /** 个人简介 */
  introduction?: string;
  /** 姓名 */
  realName?: string;
}

/** 刷新令牌返回（baseRequestClient 包装后的结构） */
export interface RefreshTokenResult {
  /** 新的 access token */
  data: string;
  /** HTTP 状态码 */
  status: number;
}
