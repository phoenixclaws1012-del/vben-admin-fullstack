/**
 * 文件管理契约。
 *
 * 文件本体存于 `uploads/`（或对象存储），元信息记录在 `sys_file`。
 * `refCount` 大于 0 时删除会被拒绝。
 */

/** 文件业务类型 */
export type FileBizType = 'avatar' | 'common' | 'import' | 'notice';

/** 系统文件 */
export interface SystemFile {
  /** 文件 ID */
  id: string;
  /** 原始文件名 */
  name: string;
  /** 存储键，相对于上传根目录 */
  storageKey: string;
  /** 访问地址，形如 `/uploads/2026/12/xxx.png` */
  url: string;
  /** MIME 类型 */
  mime: string;
  /** 文件大小（字节） */
  size: number;
  /** sha256 哈希 */
  hash: string;
  /** 业务类型 */
  bizType: FileBizType;
  /** 引用计数 */
  refCount: number;
  /** 上传人 ID */
  uploaderId: null | string;
  /** 上传人名称 */
  uploaderName: null | string;
  /** 创建时间，ISO 字符串 */
  createTime: string;
}

/** 上传文件结果 */
export type UploadFileResult = SystemFile;
