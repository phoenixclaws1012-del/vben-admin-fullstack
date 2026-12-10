<script lang="ts" setup>
import type { AgentArtifact } from '@vben/contracts';

import type { AgentUIMessage } from '../types';

import { computed } from 'vue';

import { Alert, Tag } from 'antdv-next';

import { DEGRADED_META } from '../../shared/status';
import ArtifactChart from './artifact-chart.vue';
import ArtifactCitation from './artifact-citation.vue';
import ArtifactTable from './artifact-table.vue';
import ToolApproval from './tool-approval.vue';
import ToolCall from './tool-call.vue';

/**
 * 单条消息渲染。
 *
 * 先把 parts 归一成有限的展示块（文本 / 工具 / 图表 / 表格 / 错误），
 * 模板里不再判断 AI SDK 的联合类型，未知 part 直接丢弃。
 */
type Block =
  | {
      approvalId: string;
      errorText?: string;
      input?: unknown;
      kind: 'tool';
      name: string;
      output?: unknown;
      state: string;
    }
  | {
      citations: Extract<AgentArtifact, { type: 'citation' }>[];
      kind: 'citation';
    }
  | { kind: 'chart'; spec: Extract<AgentArtifact, { type: 'chart' }> }
  | { kind: 'error'; message: string }
  | { kind: 'table'; artifact: Extract<AgentArtifact, { type: 'table' }> }
  | { kind: 'text'; text: string };

const props = defineProps<{ message: AgentUIMessage }>();

const emit = defineEmits<{
  approval: [payload: { approved: boolean; id: string }];
}>();

const isUser = computed(() => props.message.role === 'user');

const degraded = computed(() => props.message.metadata?.degraded === true);

/** 聊天区不做完整 Markdown 渲染，先去掉模型常带的轻量标记 */
function cleanText(text: string) {
  return text.replaceAll('**', '').replaceAll('`', '');
}

const blocks = computed<Block[]>(() => {
  const result: Block[] = [];
  const citations: Block[] = [];
  let lastCitation: null | {
    citations: Extract<AgentArtifact, { type: 'citation' }>[];
    kind: 'citation';
  } = null;
  for (const raw of props.message.parts as unknown[]) {
    const part = raw as Record<string, unknown>;
    const type = String(part.type ?? '');
    if (type === 'text') {
      result.push({ kind: 'text', text: String(part.text ?? '') });
      continue;
    }
    if (type === 'dynamic-tool' || type.startsWith('tool-')) {
      const approval = part.approval as undefined | { id?: string };
      result.push({
        approvalId: approval?.id ?? '',
        errorText: part.errorText as string | undefined,
        input: part.input,
        kind: 'tool',
        name: type === 'dynamic-tool' ? String(part.toolName) : type.slice(5),
        output: part.output,
        state: String(part.state ?? ''),
      });
      continue;
    }
    if (type === 'data-artifact') {
      const artifact = part.data as AgentArtifact;
      if (artifact.type === 'chart')
        result.push({ kind: 'chart', spec: artifact });
      if (artifact.type === 'table') result.push({ kind: 'table', artifact });
      if (artifact.type === 'citation') {
        if (lastCitation) lastCitation.citations.push(artifact);
        else {
          lastCitation = { citations: [artifact], kind: 'citation' };
          citations.push(lastCitation);
        }
      }
      continue;
    }
    if (type === 'data-error') {
      const data = part.data as { message?: string };
      result.push({
        kind: 'error',
        message: data.message ?? '当前不可用，请稍后再试',
      });
    }
  }
  return [...result, ...citations];
});
</script>

<template>
  <div class="flex" :class="isUser ? 'justify-end' : 'justify-start'">
    <div
      class="max-w-[80%] min-w-0 space-y-2 rounded-lg border px-4 py-3 text-sm"
      :class="
        isUser
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-card text-foreground'
      "
    >
      <div v-if="degraded" class="flex justify-start">
        <Tag :color="DEGRADED_META.tag">{{ DEGRADED_META.label }}</Tag>
      </div>
      <template v-for="(block, index) in blocks" :key="index">
        <p v-if="block.kind === 'text'" class="whitespace-pre-wrap break-words">
          {{ cleanText(block.text) }}
        </p>

        <template v-else-if="block.kind === 'tool'">
          <ToolCall
            :error-text="block.errorText"
            :input="block.input"
            :name="block.name"
            :output="block.output"
            :state="block.state"
          />
          <ToolApproval
            v-if="block.state === 'approval-requested' && block.approvalId"
            :approval-id="block.approvalId"
            :tool-name="block.name"
            @respond="emit('approval', $event)"
          />
        </template>

        <ArtifactChart v-else-if="block.kind === 'chart'" :spec="block.spec" />

        <ArtifactTable
          v-else-if="block.kind === 'table'"
          :artifact-id="block.artifact.artifactId"
          :columns="block.artifact.columns"
          :preview="block.artifact.preview"
          :row-count="block.artifact.rowCount"
        />

        <ArtifactCitation
          v-else-if="block.kind === 'citation'"
          :citations="block.citations"
        />

        <Alert
          v-else-if="block.kind === 'error'"
          :message="block.message"
          show-icon
          type="warning"
        />
      </template>
    </div>
  </div>
</template>
