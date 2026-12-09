import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
/** 标记接口无需登录即可访问 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const SKIP_WRAP_KEY = 'skipWrap';
/** 标记接口跳过统一响应包装（如刷新 token 直接返回字符串） */
export const SkipWrap = () => SetMetadata(SKIP_WRAP_KEY, true);

export const LIST_SCOPE_KEY = 'listScope';
export type ListScope = 'global' | 'user';

/**
 * 标记列表接口按当前登录用户的数据范围过滤（部门 / 本人）。
 *
 * 该标记本身不改变运行时行为，作用是把“这个列表需要数据权限”显式写进代码，
 * 由 `scripts/check-data-scope.mjs` 在 CI 中核对：所有列表接口必须二选一标注，
 * 避免新增接口漏掉数据范围过滤。
 */
export const ScopedList = () => SetMetadata(LIST_SCOPE_KEY, 'user');

/** 标记列表接口为全局配置数据，不受数据范围限制（菜单、字典、参数等） */
export const GlobalList = () => SetMetadata(LIST_SCOPE_KEY, 'global');

export const PERMISSIONS_KEY = 'permissions';
/**
 * 标记接口需要的权限码，多个权限码之间为“或”关系。
 *
 * 权限码来源于菜单（按钮）的 `authCode`，由角色授权后汇总得到。
 * 用法：@Permissions('System:User:Create')。
 */
export const Permissions = (...codes: string[]) =>
  SetMetadata(PERMISSIONS_KEY, codes);
