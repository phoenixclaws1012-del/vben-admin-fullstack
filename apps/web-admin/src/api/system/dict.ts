import type {
  CreateDictDataInput as CreateDictDataContract,
  CreateDictTypeInput as CreateDictTypeContract,
  DictData as DictDataContract,
  DictType as DictTypeContract,
  TransferEnqueueResult,
  UpdateDictDataInput as UpdateDictDataContract,
  UpdateDictTypeInput as UpdateDictTypeContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemDictApi {
  export type SystemDictType = DictTypeContract;
  export type SystemDictData = DictDataContract;
  export type CreateDictTypeInput = CreateDictTypeContract;
  export type UpdateDictTypeInput = UpdateDictTypeContract;
  export type CreateDictDataInput = CreateDictDataContract;
  export type UpdateDictDataInput = UpdateDictDataContract;

  export interface DictImportError {
    data?: Record<string, string>;
    message: string;
    row: number;
  }

  export interface DictImportResult {
    errors: DictImportError[];
    failed: number;
    success: number;
    total: number;
  }
}

/**
 * 获取字典类型列表
 */
async function getDictTypeList(params: Recordable<any>) {
  return requestClient.get<{
    items: SystemDictApi.SystemDictType[];
    total: number;
  }>('/system/dict/type/list', { params });
}

/**
 * 创建字典类型
 * @param data 字典类型数据
 */
async function createDictType(data: SystemDictApi.CreateDictTypeInput) {
  return requestClient.post('/system/dict/type', data);
}

/**
 * 更新字典类型
 * @param id 字典类型 ID
 * @param data 字典类型数据
 */
async function updateDictType(
  id: string,
  data: SystemDictApi.UpdateDictTypeInput,
) {
  return requestClient.put(`/system/dict/type/${id}`, data);
}

/**
 * 删除字典类型
 * @param id 字典类型 ID
 */
async function deleteDictType(id: string) {
  return requestClient.delete(`/system/dict/type/${id}`);
}

/**
 * 字典编码是否已存在
 * @param code 字典编码
 * @param id 当前编辑的字典类型 ID（可选）
 */
async function isDictCodeExists(
  code: string,
  id?: SystemDictApi.SystemDictType['id'],
) {
  return requestClient.get<boolean>('/system/dict/type/code-exists', {
    params: { code, id },
  });
}

/**
 * 获取字典数据列表
 */
async function getDictDataList(params: Recordable<any>) {
  return requestClient.get<{
    items: SystemDictApi.SystemDictData[];
    total: number;
  }>('/system/dict/data/list', { params });
}

/**
 * 创建字典数据
 * @param data 字典数据
 */
async function createDictData(data: SystemDictApi.CreateDictDataInput) {
  return requestClient.post('/system/dict/data', data);
}

/**
 * 更新字典数据
 * @param id 字典数据 ID
 * @param data 字典数据
 */
async function updateDictData(
  id: string,
  data: SystemDictApi.UpdateDictDataInput,
) {
  return requestClient.put(`/system/dict/data/${id}`, data);
}

/**
 * 删除字典数据
 * @param id 字典数据 ID
 */
async function deleteDictData(id: string) {
  return requestClient.delete(`/system/dict/data/${id}`);
}

/**
 * 手动刷新字典缓存
 */
async function refreshDictCache() {
  return requestClient.post<{ version: number }>('/system/dict/refresh-cache');
}

/**
 * 导出全部字典 CSV
 */
async function exportDicts() {
  return requestClient.get<TransferEnqueueResult>('/system/dict/export');
}

/**
 * 下载字典导入模板
 */
async function downloadDictImportTemplate() {
  return requestClient.download('/system/dict/import-template');
}

/**
 * 批量导入字典数据
 * @param file CSV 或 XLSX 文件
 */
async function importDicts(file: File) {
  return requestClient.upload<TransferEnqueueResult>('/system/dict/import', {
    file,
  });
}

export {
  createDictData,
  createDictType,
  deleteDictData,
  deleteDictType,
  downloadDictImportTemplate,
  exportDicts,
  getDictDataList,
  getDictTypeList,
  importDicts,
  isDictCodeExists,
  refreshDictCache,
  updateDictData,
  updateDictType,
};
