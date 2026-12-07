import type {
  ChangePasswordParams,
  LoginParams as LoginParamsContract,
  LoginResult as LoginResultContract,
  RefreshTokenResult as RefreshTokenResultContract,
} from '@vben/contracts';

import { baseRequestClient, requestClient } from '#/api/request';

export namespace AuthApi {
  /** 登录接口参数 */
  export type LoginParams = LoginParamsContract;

  /** 登录接口返回值 */
  export type LoginResult = LoginResultContract;

  export type RefreshTokenResult = RefreshTokenResultContract;
}

/** 图形验证码返回值 */
export interface CaptchaResult {
  enabled: boolean;
  expiresIn?: number;
  id?: string;
  image?: string;
}

/**
 * 获取登录图形验证码；后端未开启时 enabled=false
 */
export async function getCaptchaApi() {
  return requestClient.get<CaptchaResult>('/auth/captcha');
}

/**
 * 登录
 */
export async function loginApi(data: AuthApi.LoginParams) {
  return requestClient.post<AuthApi.LoginResult>('/auth/login', data, {
    withCredentials: true,
  });
}

/**
 * 刷新accessToken
 */
export async function refreshTokenApi() {
  return baseRequestClient.post<AuthApi.RefreshTokenResult>(
    '/auth/refresh',
    null,
    {
      withCredentials: true,
    },
  );
}

/**
 * 退出登录
 */
export async function logoutApi() {
  return baseRequestClient.post('/auth/logout', null, {
    withCredentials: true,
  });
}

/**
 * 获取用户权限码
 */
export async function getAccessCodesApi() {
  return requestClient.get<string[]>('/auth/codes');
}

/**
 * 修改当前用户密码
 */
export async function changePasswordApi(data: ChangePasswordParams) {
  return requestClient.put('/auth/password', data);
}
