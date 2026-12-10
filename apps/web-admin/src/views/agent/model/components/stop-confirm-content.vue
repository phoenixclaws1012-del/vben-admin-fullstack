<script setup lang="ts">
import { computed } from 'vue';

import { Alert, Tag } from 'antdv-next';

const props = defineProps<{
  kind: 'model' | 'provider';
  /** 被停用对象的展示名（模型名 / 供应商名称） */
  name: string;
  /** 引用该模型的 Agent key（模型停用场景） */
  agentKeys?: string[];
  /** 模型引用数据是否加载成功（模型停用场景） */
  loaded?: boolean;
  /** 供应商下挂模型数量（供应商停用场景） */
  modelCount?: number;
  /** 模型数量是否加载成功（供应商停用场景） */
  modelCountLoaded?: boolean;
}>();

const agentKeys = computed(() => props.agentKeys ?? []);
const loaded = computed(() => props.loaded ?? true);
const modelCount = computed(() => props.modelCount ?? 0);
const modelCountLoaded = computed(() => props.modelCountLoaded ?? true);
</script>

<template>
  <Alert type="warning" show-icon>
    <template #message>
      <span v-if="kind === 'model'">停用模型「{{ name }}」</span>
      <span v-else>停用供应商「{{ name }}」</span>
    </template>
    <template #description>
      <div class="flex flex-col gap-2">
        <template v-if="kind === 'model'">
          <p v-if="!loaded" class="text-foreground/60">
            当前账号无法获取 Agent 引用信息（权限不足或接口异常），请确认没有
            Agent 正在使用该模型后再停用。
          </p>
          <template v-else-if="agentKeys.length > 0">
            <p>
              以下 {{ agentKeys.length }} 个 Agent
              正在把该模型作为主模型或兜底模型：
            </p>
            <div class="flex flex-wrap gap-1">
              <Tag v-for="key in agentKeys" :key="key">{{ key }}</Tag>
            </div>
          </template>
          <p v-else>当前没有 Agent 把该模型作为主模型或兜底模型。</p>
          <p class="text-foreground/60">
            停用后，引用该模型的 Agent 调用会失败；已配置兜底模型的 Agent
            会走兜底模型。
          </p>
        </template>
        <template v-else>
          <p v-if="!modelCountLoaded" class="text-foreground/60">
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
