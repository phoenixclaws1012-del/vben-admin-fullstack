<script lang="ts" setup>
import type { AgentAttachmentMeta } from '#/api/agent';

import { computed, ref } from 'vue';

import { ArrowUp, Plus, Square } from '@vben/icons';

import { TextArea, Tooltip } from 'antdv-next';

import { uploadAgentAttachment } from '#/api/agent';
import { message } from '#/utils/message';

import ChatAttachmentChip from './ChatAttachmentChip.vue';
import { canSend, COMPOSER_ALLOWED_EXTS, validateFile } from './model';

/**
 * 豆包式输入卡片：
 * 大圆角卡片内自上而下为：文本区 → 附件 chip → 工具栏（+ 附件 / Agent 标签 / 字数 + 圆形发送停止）。
 * 纯展示容器，上传 / 发送状态由上层 composable 持有；Enter 发送、Shift+Enter 换行，支持粘贴 / 拖拽。
 */
const props = withDefaults(
  defineProps<{
    agentName?: string;
    busy: boolean;
  }>(),
  { agentName: '' },
);

const emit = defineEmits<{
  send: [text: string, attachments: AgentAttachmentMeta[]];
  stop: [];
}>();

const text = ref('');
const attachments = ref<AgentAttachmentMeta[]>([]);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement>();

const acceptedTypes = [...COMPOSER_ALLOWED_EXTS]
  .map((ext) => `.${ext}`)
  .join(',');

const ready = computed(() =>
  canSend({
    attachments: attachments.value,
    busy: props.busy,
    text: text.value,
  }),
);

async function pickFile() {
  fileInput.value?.click();
}

async function ingestFiles(fileList: File[] | FileList) {
  const files = [...fileList];
  if (files.length === 0) return;
  for (const file of files) {
    const validation = validateFile(file);
    if (!validation.ok) {
      message.error(validation.reason ?? '文件不支持');
      continue;
    }
    uploading.value = true;
    try {
      const meta = await uploadAgentAttachment(file);
      attachments.value.push(meta);
    } catch {
      // 拦截器已弹出可读原因
    } finally {
      uploading.value = false;
    }
  }
}

function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  void ingestFiles(input.files ?? []);
  input.value = '';
}

function onDrop(event: DragEvent) {
  if (event.dataTransfer?.files) void ingestFiles(event.dataTransfer.files);
}

function onPaste(event: ClipboardEvent) {
  const files = event.clipboardData?.files;
  if (files && files.length > 0) void ingestFiles(files);
}

function removeAttachment(id: string) {
  attachments.value = attachments.value.filter((item) => item.id !== id);
}

function submit() {
  if (!ready.value) return;
  emit('send', text.value.trim(), [...attachments.value]);
  text.value = '';
  attachments.value = [];
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submit();
  }
}
</script>

<template>
  <div class="shrink-0 px-4 py-3">
    <div
      class="composer-card rounded-[24px] border border-border/70 bg-card px-3 pb-2 pt-3 shadow-sm"
      @drop.prevent="onDrop"
      @dragover.prevent
    >
      <TextArea
        v-model:value="text"
        :auto-size="{ maxRows: 8, minRows: 3 }"
        :bordered="false"
        class="min-w-0 flex-1 bg-transparent"
        placeholder="问一个业务问题，工作台会自动选择合适的 Agent"
        @keydown="onKeydown"
        @paste="onPaste"
      />

      <div
        v-if="attachments.length > 0"
        class="mt-2 flex flex-wrap items-center gap-2"
      >
        <ChatAttachmentChip
          v-for="attachment in attachments"
          :key="attachment.id"
          :meta="attachment"
          @remove="removeAttachment"
        />
      </div>

      <div class="flex items-center gap-2 pt-2">
        <Tooltip title="上传附件（图片 / PDF / DOCX / TXT / MD）">
          <button
            class="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            type="button"
            aria-label="附件"
            :disabled="busy || uploading"
            @click="pickFile"
          >
            <Plus class="size-4" />
          </button>
        </Tooltip>
        <input
          ref="fileInput"
          class="hidden"
          type="file"
          multiple
          :accept="acceptedTypes"
          @change="onFileChange"
        />

        <span class="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {{ agentName || 'Agent 工作台' }}
        </span>

        <span class="shrink-0 text-xs text-muted-foreground">
          {{ text.length }} 字
        </span>

        <button
          v-if="busy"
          class="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground transition-colors hover:bg-destructive/90"
          type="button"
          aria-label="停止生成"
          @click="emit('stop')"
        >
          <Square class="size-4" />
        </button>
        <button
          v-else
          class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          aria-label="发送"
          :disabled="!ready"
          @click="submit"
        >
          <ArrowUp class="size-4" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 内层 textarea：无边框 / 无 outline / 无 box-shadow，聚焦只保留外层卡片边框，不出现第二圈框 */
.composer-card :deep(textarea) {
  min-height: 96px !important;
  resize: none;
  outline: none !important;
  background: transparent;
  border: none !important;
  box-shadow: none !important;
}

.composer-card :deep(textarea:focus),
.composer-card :deep(textarea:focus-visible),
.composer-card :deep(textarea:focus:not(:focus-visible)) {
  outline: none !important;
  box-shadow: none !important;
}
</style>
