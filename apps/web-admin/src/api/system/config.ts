import type {
  ConfigListQuery as ConfigListQueryContract,
  ConfigLogItem as ConfigLogItemContract,
  ConfigLogListResult as ConfigLogListResultContract,
  CreateConfigInput as CreateConfigContract,
  InitPasswordPolicy,
  PasswordPolicy,
  SystemConfig as SystemConfigContract,
  UpdateConfigInput as UpdateConfigContract,
} from '@vben/contracts';
import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace SystemConfigApi {
  export type Config = SystemConfigContract;
  export type CreateConfigInput = CreateConfigContract;
  export type UpdateConfigInput = UpdateConfigContract;
  export type ConfigListQuery = ConfigListQueryContract;
  export type ConfigLogItem = ConfigLogItemContract;
  export type ConfigLogListResult = ConfigLogListResultContract;

  /** 密码策略与初始密码模式 */
  export interface PasswordPolicyResult extends PasswordPolicy {
    init: InitPasswordPolicy;
    reset: InitPasswordPolicy;
  }
}

/**
 * 获取参数列表
 *
 * @param params 查询参数
 */
async function getConfigList(params: Recordable<any>) {
  return requestClient.get<{
    items: SystemConfigApi.Config[];
    total: number;
  }>('/system/config/list', { params });
}

/**
 * 创建参数
 *
 * @param data 参数信息
 */
async function createConfig(data: SystemConfigApi.CreateConfigInput) {
  return requestClient.post<SystemConfigApi.Config>('/system/config', data);
}

/**
 * 更新参数
 *
 * @param id 参数 ID
 * @param data 更新内容
 */
async function updateConfig(
  id: string,
  data: SystemConfigApi.UpdateConfigInput,
) {
  return requestClient.put<SystemConfigApi.Config>(
    `/system/config/${id}`,
    data,
  );
}

/**
 * 删除参数
 *
 * @param id 参数 ID
 */
async function deleteConfig(id: string) {
  return requestClient.delete(`/system/config/${id}`);
}

/**
 * 查看敏感参数明文
 *
 * @param id 参数 ID
 */
async function getConfigSecret(id: string) {
  return requestClient.get<{ configValue: string }>(
    `/system/config/${id}/secret`,
  );
}

/**
 * 获取参数变更记录
 *
 * @param id 参数 ID
 * @param params 分页参数
 */
async function getConfigLogs(
  id: string,
  params?: { page?: number; pageSize?: number },
) {
  return requestClient.get<SystemConfigApi.ConfigLogListResult>(
    `/system/config/${id}/logs`,
    { params },
  );
}

/**
 * 获取密码策略与初始密码模式，供用户表单使用
 */
async function getPasswordPolicy() {
  return requestClient.get<SystemConfigApi.PasswordPolicyResult>(
    '/system/config/password-policy',
  );
}

/**
 * 获取公开参数，供前端启动时读取分页、上传限制与水印开关
 */
async function getPublicConfigs() {
  return requestClient.get<Record<string, any>>('/system/config/public');
}

export {
  createConfig,
  deleteConfig,
  getConfigList,
  getConfigLogs,
  getConfigSecret,
  getPasswordPolicy,
  getPublicConfigs,
  updateConfig,
};
