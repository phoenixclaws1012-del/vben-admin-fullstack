import type { Status } from './common';

/**
 * 岗位契约。
 *
 * 岗位只做组织画像，不参与权限判断；用户通过 `postIds` 关联多个岗位。
 */

/** 岗位 */
export interface SystemPost {
  /** 岗位 ID */
  id: string;
  /** 岗位编码，全局唯一 */
  code: string;
  /** 岗位名称 */
  name: string;
  /** 排序值，越小越靠前 */
  sort: number;
  /** 状态：1 启用、0 禁用 */
  status: Status;
  /** 备注 */
  remark: null | string;
  /** 在岗人数，列表接口回填 */
  memberCount: number;
  /** 创建时间，ISO 字符串 */
  createTime: string;
}

/** 创建岗位入参 */
export interface CreatePostInput {
  /** 岗位编码 */
  code: string;
  /** 岗位名称 */
  name: string;
  /** 排序值 */
  sort?: number;
  /** 状态 */
  status?: Status;
  /** 备注 */
  remark?: null | string;
}

/** 更新岗位入参 */
export type UpdatePostInput = Partial<CreatePostInput>;

/** 岗位下拉选项 */
export interface SystemPostOption {
  /** 岗位 ID */
  id: string;
  /** 岗位编码 */
  code: string;
  /** 岗位名称 */
  name: string;
}
