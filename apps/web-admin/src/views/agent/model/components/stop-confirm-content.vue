<script setup lang="ts">
import type { AgentApi } from '#/api/agent';

import { computed } from 'vue';

import { Alert, Tag } from 'antdv-next';

import { DEFINITION_STATUS_META, unknownMeta } from '../../shared/status';

const props = defineProps<{
  kind: 'model' | 'provider';
  /** 操作语义：停用（默认）还是物理删除 */
  action?: 'delete' | 'stop';
  /** 被操作对象的展示名（模型名 / 供应商名称） */
  name: string;
  /** 模型 key，删除模型时在标题里展示 */
  code?: string;
  /** 引用该模型的 Agent key（停用场景兜底） */
  agentKeys?: string[];
  /** 引用该模型的逐版本明细（删除场景优先使用） */
  references?: AgentApi.ModelReference[];
  /** 模型引用数据是否加载成功（模型停用 / 删除场景） */
  loaded?: boolean;
  /** 供应商下挂模型数量（供应商停用场景） */
  modelCount?: number;
  /** 模型数量是否加载成功（供应商停用场景） */
  modelCountLoaded?: boolean;
}>();

const agentKeys = computed(() => props.agentKeys ?? []);
const references = computed(() => props.references ?? []);
const loaded = computed(() => props.loaded ?? true);
const modelCount = computed(() => props.modelCount ?? 0);
const modelCountLoaded = computed(() => props.modelCountLoaded ?? true);
const isDelete = computed(() => props.action === 'delete');

/** 版本状态文案统一走 shared/status.ts，未知状态降级中性样式 */
function statusLabel(status: AgentApi.ModelReference['status']) {
  return (DEFINITION_STATUS_META[status] ?? unknownMeta(status)).label;
}
</script>

<template>
  <Alert :type="isDelete ? 'error' : 'warning'" show-icon>
    <template #message>
      <span v-if="kind === 'model'">
        <template v-if="isDelete">
          删除模型「{{ name }}」（key：{{ code }}）——物理删除后不可恢复
        </template>
        <template v-else>停用模型「{{ name }}」</template>
      </span>
      <span v-else>停用供应商「{{ name }}」</span>
    </template>
    <template #description>
      <div class="flex flex-col gap-2">
        <template v-if="kind === 'model'">
          <p v-if="!loaded" class="text-muted-foreground">
            {{
              isDelete
                ? '当前账号无法获取 Agent 引用信息（权限不足或接口异常），无法确认引用情况，删除可能失败。请确认没有 Agent 正在使用该模型后再删除。'
                : '当前账号无法获取 Agent 引用信息（权限不足或接口异常），请确认没有 Agent 正在使用该模型后再停用。'
            }}
          </p>
          <template v-else-if="references.length > 0">
            <p>
              以下 {{ references.length }} 个 Agent
              版本正在把该模型作为主模型或兜底模型：
            </p>
            <div class="flex flex-col gap-1">
              <div
                v-for="ref in references"
                :key="ref.id"
                class="flex flex-wrap items-center gap-1"
              >
                <Tag>{{ ref.key }} v{{ ref.version }}</Tag>
                <span class="text-xs text-muted-foreground">
                  {{ ref.name }} · {{ statusLabel(ref.status) }}
                </span>
              </div>
            </div>
            <p v-if="isDelete" class="text-muted-foreground">
              需先解除这些 Agent 版本的引用后才能删除。
            </p>
          </template>
          <template v-else-if="agentKeys.length > 0">
            <p>
              以下 {{ agentKeys.length }} 个 Agent
              正在把该模型作为主模型或兜底模型：
            </p>
            <div class="flex flex-wrap gap-1">
              <Tag v-for="key in agentKeys" :key="key">{{ key }}</Tag>
            </div>
            <p v-if="isDelete" class="text-muted-foreground">
              需先解除这些 Agent 的引用后才能删除。
            </p>
          </template>
          <p v-else>当前没有 Agent 把该模型作为主模型或兜底模型。</p>
          <p v-if="isDelete" class="text-muted-foreground">
            物理删除后模型配置不可恢复；被引用的模型后端会拒绝删除。
          </p>
          <p v-else class="text-muted-foreground">
            停用后，引用该模型的 Agent 调用会失败；已配置兜底模型的 Agent
            会走兜底模型。
          </p>
        </template>
        <template v-else>
          <p v-if="!modelCountLoaded" class="text-muted-foreground">
            无法获取该供应商下的模型数量，请确认相关模型已迁移或停用后再操作。
          </p>
          <p v-else-if="modelCount > 0">
            该供应商下挂 {{ modelCount }}
            个模型；停用后这些模型均不可用，需先迁移或停用。
          </p>
          <p v-else>该供应商下暂未挂载模型。</p>
        </template>
      </div>
    </template>
  </Alert>
</template>
