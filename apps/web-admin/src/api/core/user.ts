import type { UpdateProfileParams } from '@vben/contracts';
import type { UserInfo } from '@vben/types';

import { requestClient } from '#/api/request';

/** 当前用户资料，业务字段在基础 UserInfo 上扩展 */
export type CurrentUserInfo = UserInfo & {
  introduction?: string;
  roleNames?: string[];
};

/**
 * 获取用户信息
 */
export async function getUserInfoApi() {
  return requestClient.get<CurrentUserInfo>('/user/info');
}

/**
 * 更新当前用户个人资料
 */
export async function updateProfileApi(data: UpdateProfileParams) {
  return requestClient.put('/user/profile', data);
}

/**
 * 上传当前用户头像
 */
export async function uploadAvatarApi(file: File) {
  return requestClient.upload<{ avatar: string }>('/user/avatar', { file });
}
