import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** 标记接口无需登录即可访问 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const SKIP_WRAP_KEY = 'skipWrap';
/** 标记接口跳过统一响应包装（如刷新 token 直接返回字符串） */
export const SkipWrap = () => SetMetadata(SKIP_WRAP_KEY, true);

export const PERMISSIONS_KEY = 'permissions';
/**
 * 标记接口需要的权限码，多个权限码之间为“或”关系。
 *
 * 权限码来源于菜单（按钮）的 `authCode`，由角色授权后汇总得到。
 * 用法：@Permissions('System:User:Create')。
 */
export const Permissions = (...codes: string[]) =>
  SetMetadata(PERMISSIONS_KEY, codes);
