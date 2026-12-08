import { SetMetadata } from '@nestjs/common';

/** 部门数据范围校验的元数据键 */
export const DEPT_SCOPE_KEY = 'data_scope_dept_param';

/**
 * 标记接口需要校验某个部门参数是否在当前操作人的数据范围内。
 *
 * 参数会依次从路由参数、请求体、查询串中读取；读不到时放行，
 * 交给业务层继续校验（例如创建子部门时校验的是上级部门）。
 *
 * @param param 参数名，默认 `id`
 */
export const RequireDeptScope = (param = 'id') =>
  SetMetadata(DEPT_SCOPE_KEY, param);
