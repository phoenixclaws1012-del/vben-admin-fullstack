import type { AgentApi } from './types';

import { requestClient } from '#/api/request';

/**
 * 知识库：文档列表、上传、重建、删除、切片/原件预览与检索测试。
 */
/** 知识库文档列表 */
export function getKnowledgeList(params: AgentApi.KnowledgeListParams) {
  return requestClient.get<{
    items: AgentApi.KnowledgeDocument[];
    total: number;
  }>('/agent/knowledge/list', { params });
}

/** 上传知识库文档 */
export function uploadKnowledge(
  file: File,
  data: { aclScope?: string; title?: string },
) {
  return requestClient.upload<AgentApi.KnowledgeDocument>(
    '/agent/knowledge/upload',
    { ...data, file },
  );
}

/** 重建知识库文档 */
export function reindexKnowledge(id: string) {
  return requestClient.post<{ queued: boolean }>(
    `/agent/knowledge/${id}/reindex`,
  );
}

/** 删除知识库文档 */
export function deleteKnowledge(id: string) {
  return requestClient.delete(`/agent/knowledge/${id}`);
}

/** 知识库文档详情 */
export function getKnowledgeDocument(id: string) {
  return requestClient.get<{
    aclScope: string;
    fileUrl: null | string;
    id: string;
    status: AgentApi.KnowledgeDocument['status'];
    title: string;
    version: number;
  }>(`/agent/knowledge/${id}`);
}

/** 知识库文档切片，用于页面内预览原文 */
export function getKnowledgeChunks(id: string) {
  return requestClient.get<AgentApi.KnowledgeChunk[]>(
    `/agent/knowledge/${id}/chunks`,
  );
}

/** 知识库文档原件信息 */
export function getKnowledgeSource(id: string) {
  return requestClient.get<AgentApi.KnowledgeSource>(
    `/agent/knowledge/${id}/source`,
  );
}

/** 知识库文档原件字节，用于 PDF 内嵌与下载 */
export function getKnowledgeSourceBlob(id: string) {
  return requestClient.get<Blob>(`/agent/knowledge/${id}/source/raw`, {
    responseType: 'blob',
  });
}

/** 知识库检索测试 */
export function searchKnowledge(query: string, topK?: number) {
  return requestClient.post<{
    items: AgentApi.KnowledgeHit[];
    total: number;
  }>('/agent/knowledge/search', { query, topK });
}
