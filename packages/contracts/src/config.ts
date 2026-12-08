/**
 * 系统参数契约。
 */

/** 参数值类型 */
export type ConfigValueType =
  | 'boolean'
  | 'enum'
  | 'json'
  | 'number'
  | 'secret'
  | 'string';

/** 参数额外约束 */
export interface ConfigOptions {
  /** 枚举可选值 */
  choices?: string[];
  /** 数值上限 */
  max?: number;
  /** 数值下限 */
  min?: number;
}

/** 系统参数列表项 */
export interface SystemConfig {
  /** 主键 */
  id: string;
  /** 配置键 */
  configKey: string;
  /** 配置值；敏感项返回空字符串 */
  configValue: string;
  /** 值类型 */
  valueType: ConfigValueType;
  /** 分类 */
  category: string;
  /** 是否内置 */
  isBuiltin: boolean;
  /** 是否公开 */
  isPublic: boolean;
  /** 是否敏感 */
  isSecret: boolean;
  /** 是否已有值，敏感项用于前端显示「已设置」 */
  hasValue: boolean;
  /** 额外约束 */
  options?: ConfigOptions | null;
  /** 备注 */
  remark?: null | string;
  /** 排序 */
  sort: number;
  /** 更新时间 */
  updateTime: string;
  /** 最后修改人 */
  updatedBy?: null | string;
}

/** 创建参数入参 */
export interface CreateConfigInput {
  configKey: string;
  configValue?: string;
  valueType: ConfigValueType;
  category?: string;
  isPublic?: boolean;
  options?: ConfigOptions | null;
  remark?: null | string;
  sort?: number;
}

/** 更新参数入参 */
export type UpdateConfigInput = {
  /** 敏感项留空表示不修改 */
  configValue?: string;
} & Partial<Omit<CreateConfigInput, 'configKey' | 'valueType'>>;

/** 参数列表查询 */
export interface ConfigListQuery {
  page?: number;
  pageSize?: number;
  category?: string;
  keyword?: string;
}

/** 初始密码模式 */
export type InitPasswordMode = 'fixed' | 'manual' | 'random';

/** 初始密码策略，前端用于决定表单展示方式 */
export interface InitPasswordPolicy {
  mode: InitPasswordMode;
  forceChange: boolean;
}

/** 密码策略，前后端共用 */
export interface PasswordPolicy {
  minLength: number;
  requireMixed: boolean;
  expireDays: number;
}

/** 参数变更动作 */
export type ConfigLogAction = 'create' | 'delete' | 'update';

/** 参数变更记录 */
export interface ConfigLogItem {
  /** 主键 */
  id: string;
  /** 参数 ID */
  configId: string;
  /** 参数键 */
  configKey: string;
  /** 动作 */
  action: ConfigLogAction;
  /** 变更前值，敏感值打码 */
  oldValue: null | string;
  /** 变更后值，敏感值打码 */
  newValue: null | string;
  /** 操作人姓名 */
  operatorName: null | string;
  /** 操作 IP */
  ip: null | string;
  /** 时间 */
  createTime: string;
}

/** 参数变更记录分页结果 */
export interface ConfigLogListResult {
  items: ConfigLogItem[];
  total: number;
}
