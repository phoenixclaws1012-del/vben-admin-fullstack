/** 任务类型：导入或导出 */
export type TransferKind = 'export' | 'import';

/** 任务所属模块 */
export type TransferModule = 'dict' | 'loginLog' | 'operationLog' | 'user';

/** 任务状态：排队、执行中、成功、部分成功、失败 */
export type TransferStatus =
  | 'failed'
  | 'partial'
  | 'pending'
  | 'running'
  | 'success';

/** 导入失败明细行 */
export interface TransferErrorRow {
  /** 原文件行号，从 1 开始（含表头） */
  row: number;
  /** 失败原因 */
  message: string;
  /** 账号，字典导入为空 */
  username?: string;
  /** 原始数据，已剔除密码类字段 */
  data?: Record<string, string>;
}

/** 导入失败明细分页结果 */
export interface TransferErrorPage {
  /** 当前页明细 */
  items: TransferErrorRow[];
  /** 失败总条数 */
  total: number;
}

/** 导入导出任务记录 */
export interface TransferTaskItem {
  /** 主键 */
  id: string;
  /** 任务类型 */
  kind: TransferKind;
  /** 业务模块 */
  module: TransferModule;
  /** 文件名 */
  fileName: string;
  /** 总条数 */
  total: number;
  /** 成功条数 */
  success: number;
  /** 失败条数 */
  failed: number;
  /** 状态 */
  status: TransferStatus;
  /** 结果说明 */
  message: null | string;
  /** 是否有错误文件 */
  hasErrorFile: boolean;
  /** 是否有可下载的结果文件 */
  hasFile: boolean;
  /** 已重试次数 */
  retryCount: number;
  /** 是否可重试失败行（保留了加密的失败明细） */
  canRetry: boolean;
  /** 操作人姓名 */
  operatorName: null | string;
  /** 创建时间 */
  createTime: string;
}

/** 导入导出任务入队结果 */
export interface TransferEnqueueResult {
  /** 任务 ID */
  taskId: string;
  /** 初始状态 */
  status: 'pending';
}

/** 导入导出任务列表查询 */
export interface TransferTaskListQuery {
  /** 任务类型 */
  kind?: TransferKind;
  /** 业务模块 */
  module?: TransferModule;
  /** 任务状态 */
  status?: TransferStatus;
  /** 页码 */
  page?: number;
  /** 每页条数 */
  pageSize?: number;
}

/** 导入导出任务分页结果 */
export interface TransferTaskListResult {
  items: TransferTaskItem[];
  total: number;
}

/** 导入结果（现有接口返回结构） */
export interface ImportTaskResult {
  /** 总条数 */
  total: number;
  /** 成功条数 */
  success: number;
  /** 失败条数 */
  failed: number;
  /** 错误明细 */
  errors?: Array<{
    row: number;
    message: string;
    username?: string;
    data?: Record<string, string>;
  }>;
}
