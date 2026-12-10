import type { AgentApi } from '#/api/agent';

import { getDefinitionList, getModelList } from '#/api/agent';

export interface ModelReferenceResult {
  /** 引用该模型的 Agent key（已去重） */
  agentKeys: string[];
  /** 引用数据是否成功加载；false 表示无权限或接口失败，走降级提示 */
  loaded: boolean;
}

/**
 * 统计哪些 Agent 把指定模型作为主模型或兜底模型。
 * 定义列表含所有版本，按 key 去重。
 * 取不到定义列表（无 Agent:Definition:List 权限或接口异常）时静默降级，
 * 不抛错、不重复弹提示，由确认弹窗展示“无法获取引用信息”。
 */
export async function collectModelReferences(
  modelKey: string,
): Promise<ModelReferenceResult> {
  if (!modelKey) {
    return { agentKeys: [], loaded: true };
  }
  try {
    const definitions = await getDefinitionList();
    const agentKeys = [
      ...new Set(
        definitions
          .filter(
            (item) =>
              item.model === modelKey || item.fallbackModel === modelKey,
          )
          .map((item) => item.key),
      ),
    ];
    return { agentKeys, loaded: true };
  } catch {
    return { agentKeys: [], loaded: false };
  }
}

/** 统计指定供应商下挂的模型数量（含停用模型），用于停用前的影响提示。 */
export function modelsCountByProvider(
  models: AgentApi.Model[],
  providerId: string,
): number {
  return models.filter((item) => item.providerId === providerId).length;
}

export interface ModelListResult {
  items: AgentApi.Model[];
  /** 模型列表是否加载成功；false 表示接口异常或无权限，走降级提示 */
  loaded: boolean;
}

/** 拉取模型列表；失败返回空列表并标记 loaded=false，避免供应商弹窗初始化连带报错。 */
export async function fetchModelList(): Promise<ModelListResult> {
  try {
    return { items: await getModelList(), loaded: true };
  } catch {
    return { items: [], loaded: false };
  }
}
