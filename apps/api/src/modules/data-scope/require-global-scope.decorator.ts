import { SetMetadata } from '@nestjs/common';

/** 全局配置数据范围校验的元数据键 */
export const GLOBAL_SCOPE_KEY = 'dataScope:requireGlobalScope';

/**
 * 标记接口需要“全部数据”范围才能访问。
 *
 * 用于角色、菜单、字典等全局配置接口，配合 `DataScopeGuard` 在进入
 * handler 前完成校验，替代各控制器中重复的 `assertGlobalConfigAccess` 调用。
 */
export const RequireGlobalScope = () => SetMetadata(GLOBAL_SCOPE_KEY, true);
