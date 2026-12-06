import type { Status } from './common';

/**
 * 字典契约。
 */

/** 字典类型 */
export interface DictType {
  /** 字典类型 ID */
  id: string;
  /** 字典名称 */
  name: string;
  /** 字典编码 */
  code: string;
  /** 状态 */
  status: Status;
  /** 备注 */
  remark: null | string;
  /** 创建时间，ISO 字符串 */
  createTime: string;
}

/** 字典数据项 */
export interface DictData {
  /** 字典数据 ID */
  id: string;
  /** 所属字典编码 */
  dictCode: string;
  /** 显示文本 */
  label: string;
  /** 实际值 */
  value: number | string;
  /** 标签颜色 */
  color: null | string;
  /** 排序值 */
  sort: number;
  /** 状态 */
  status: Status;
  /** 备注 */
  remark: null | string;
  /** 创建时间，ISO 字符串 */
  createTime: string;
}

/** 前台字典项 */
export interface DictItem {
  /** 显示文本 */
  label: string;
  /** 实际值 */
  value: number | string;
  /** 标签颜色 */
  color?: string;
}

/** 创建字典类型入参 */
export interface CreateDictTypeInput {
  name: string;
  code: string;
  status?: Status;
  remark?: null | string;
}

/** 更新字典类型入参 */
export type UpdateDictTypeInput = Partial<CreateDictTypeInput>;

/** 创建字典数据入参 */
export interface CreateDictDataInput {
  dictCode: string;
  label: string;
  value: string;
  color?: null | string;
  sort?: number;
  status?: Status;
  remark?: null | string;
}

/** 更新字典数据入参 */
export type UpdateDictDataInput = Partial<CreateDictDataInput>;
