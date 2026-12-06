import type { BasicUserInfo } from '@vben-core/typings';

/** 用户信息 */
interface UserInfo extends BasicUserInfo {
  /**
   * 用户描述
   */
  desc: string;
  /**
   * 首页地址
   */
  homePath: string;

  /**
   * 是否必须先修改初始密码
   */
  mustChangePassword?: boolean;

  /**
   * accessToken
   */
  token: string;
}

export type { UserInfo };
