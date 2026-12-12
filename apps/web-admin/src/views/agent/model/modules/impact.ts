import type { AgentApi } from '#/api/agent';

import { getDefinitionList, getModelList } from '#/api/agent';

/**
 * 模型配置页的跨页数据编排。
 *
 * 统计引用方、拉模型列表都按「失败静默降级」处理：弹窗展示
 * “无法获取引用信息”，而不是把异常抛到页面上。
 */

/** 引用该模型的 Agent 汇总 */
export interface ModelReferenceResult {
  /** 引用该模型的 Agent key（已去重） */
  agentKeys: string[];
  /** 引用数据是否成功加载；false 表示无权限或接口失败，走降级提示 */
  loaded: boolean;
}

/** 模型列表加载结果 */
export interface ModelListResult {
  items: AgentApi.Model[];
  /** 模型列表是否加载成功；false 表示接口异常或无权限，走降级提示 */
  loaded: boolean;
}

/**
 * 统计哪些 Agent 把指定模型作为主模型或兜底模型。
 *
 * 定义列表含所有版本，按 key 去重。取不到定义列表（无
 * `Agent:Definition:List` 权限或接口异常）时静默降级，不抛错、不重复弹提示。
 *
 * @param modelKey 模型 key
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

/**
 * 拉取模型列表；失败返回空列表并标记 loaded=false，避免供应商弹窗初始化连带报错。
 */
export async function fetchModelList(): Promise<ModelListResult> {
  try {
    return { items: await getModelList(), loaded: true };
  } catch {
    return { items: [], loaded: false };
  }
}
