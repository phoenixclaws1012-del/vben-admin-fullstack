import { requestClient } from '#/api/request';

/**
 * 工作台附件：元信息类型与上传。
 */
/** 工作台附件元信息 */
export interface AgentAttachmentMeta {
  ext: string;
  id: string;
  kind: 'document' | 'image';
  mime: string;
  name: string;
  size: number;
  url: string;
}

/** 工作台附件上传 */
export function uploadAgentAttachment(file: File) {
  return requestClient.upload<AgentAttachmentMeta>('/agent/attachment/upload', {
    file,
  });
}
