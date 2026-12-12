<script lang="ts" setup>
import type { AgentToolTrialResult } from '@vben/contracts';

import type { AgentApi } from '#/api/agent';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Alert, Button, Empty, TextArea } from 'antdv-next';

import { trialRunTool } from '#/api/agent';

import AgentJsonViewer from '../../shared/agent-json-viewer.vue';
import { DRAWER_WIDTH } from '../../shared/layout';

/**
 * 工具试运行抽屉（仅只读工具）。
 *
 * 入参在前端先做 JSON.parse 校验，提交中按钮禁用防连点；结果用统一 JsonViewer
 * 展示。`executed=false` 时顶部显著标注「未执行」并给出稳定原因，绝不假装成功。
 * write / interactive 工具入口在列表即禁用，抽屉内也会再次拦截并说明原因。
 */
const tool = ref<AgentApi.Tool | null>(null);
const inputText = ref('{}');
const parseError = ref('');
const runError = ref('');
const result = ref<AgentToolTrialResult | null>(null);
const submitting = ref(false);

const isReadOnly = computed(() => tool.value?.kind === 'read');

/** 非只读工具的人话说明，与后端拒绝文案对齐 */
const nonReadReason = computed(() => {
  if (tool.value?.kind === 'write') {
    return '该工具类型为写入（write），可能产生写操作，不支持试运行';
  }
  if (tool.value?.kind === 'interactive') {
    return '该工具类型为交互（interactive），需要等待用户交互，不能在后台直接执行';
  }
  return '该工具不支持试运行';
});

/** 按入参 JSON Schema 生成骨架默认值；取不到 properties 时退化为空对象 */
function buildSkeleton(schema: Record<string, unknown> | undefined) {
  const properties = (
    schema as {
      properties?: Record<string, { default?: unknown; type?: string }>;
    }
  )?.properties;
  if (!properties || typeof properties !== 'object') return {};
  const skeleton: Record<string, unknown> = {};
  for (const [key, prop] of Object.entries(properties)) {
    const item = prop ?? {};
    if (item.default !== undefined) {
      skeleton[key] = item.default;
    } else if (item.type === 'number') {
      skeleton[key] = 0;
    } else if (item.type === 'boolean') {
      skeleton[key] = false;
    } else if (item.type === 'array') {
      skeleton[key] = [];
    } else if (item.type === 'object') {
      skeleton[key] = {};
    } else {
      skeleton[key] = '';
    }
  }
  return skeleton;
}

const [Drawer, drawerApi] = useVbenDrawer<AgentApi.Tool>({
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = drawerApi.getData();
    if (!data) return;
    tool.value = data;
    parseError.value = '';
    runError.value = '';
    result.value = null;
    submitting.value = false;
    inputText.value = JSON.stringify(buildSkeleton(data.inputSchema), null, 2);
  },
});

/** 从请求错误里取可读线索；拦截器已弹过全局提示，这里只做抽屉内展示 */
function extractError(error: unknown): string {
  const data =
    (error as { response?: { data?: Record<string, unknown> } })?.response
      ?.data ?? {};
  const message =
    typeof (data.error ?? data.message) === 'string'
      ? String(data.error ?? data.message)
      : '';
  return message || '试运行请求失败，请稍后重试';
}

async function onSubmit() {
  if (!tool.value || submitting.value) return;
  parseError.value = '';
  runError.value = '';

  let input: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(inputText.value);
    if (
      parsed === null ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed)
    ) {
      parseError.value = '入参必须是 JSON 对象';
      return;
    }
    input = parsed as Record<string, unknown>;
  } catch (error) {
    parseError.value = `JSON 解析失败：${(error as Error).message}`;
    return;
  }

  submitting.value = true;
  result.value = null;
  try {
    result.value = await trialRunTool(tool.value.id, input);
  } catch (error) {
    runError.value = extractError(error);
  } finally {
    submitting.value = false;
  }
}

function show(row: AgentApi.Tool) {
  drawerApi.setData(row).open();
}

defineExpose({ show });
</script>

<template>
  <Drawer :footer="false" :class="DRAWER_WIDTH.md" title="工具试运行">
    <div class="flex flex-col gap-3">
      <p v-if="tool" class="text-sm text-muted-foreground">
        「{{ tool.name }}」（{{
          tool.key
        }}）将以当前登录用户的数据范围干跑一次，不会写库、不会发消息
      </p>

      <Alert
        v-if="!isReadOnly"
        type="warning"
        show-icon
        :message="nonReadReason"
      />

      <div v-else class="flex flex-col gap-2">
        <label class="text-sm font-medium">入参 JSON</label>
        <TextArea
          v-model:value="inputText"
          :auto-size="{ maxRows: 12, minRows: 6 }"
          :disabled="submitting"
          placeholder="例如 { &quot;question&quot;: &quot;本月新增用户数&quot; }"
          spellcheck="false"
        />
        <p v-if="parseError" class="text-xs text-destructive">
          {{ parseError }}
        </p>

        <div class="flex items-center gap-2">
          <Button
            :disabled="submitting"
            :loading="submitting"
            type="primary"
            @click="onSubmit"
          >
            {{ submitting ? '试运行中…' : '开始试运行' }}
          </Button>
          <span class="text-xs text-muted-foreground">
            超时 10 秒自动终止；依赖落库的工具会被拦截
          </span>
        </div>
      </div>

      <Alert v-if="runError" type="error" show-icon :message="runError" />

      <div v-if="result" class="flex flex-col gap-2">
        <Alert
          v-if="!result.executed"
          type="warning"
          show-icon
          message="未执行"
          :description="result.error ?? '工具未执行'"
        />
        <Alert
          v-else
          type="success"
          show-icon
          :message="`执行完成（${result.durationMs} ms）`"
        />
        <AgentJsonViewer
          v-if="result.executed"
          :value="result.result"
          empty-text="工具未返回内容"
          :expand-depth="2"
          max-height="320px"
        />
      </div>
      <Empty v-else-if="!runError" description="提交后在此展示试运行结果" />
    </div>
  </Drawer>
</template>
