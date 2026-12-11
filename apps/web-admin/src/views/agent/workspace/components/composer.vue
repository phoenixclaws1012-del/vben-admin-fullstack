<script lang="ts" setup>
import type { AgentAttachmentMeta } from '#/api/agent';

import { computed, ref } from 'vue';

import { ArrowUp, Link2, Square } from '@vben/icons';

import { TextArea, Tooltip } from 'antdv-next';

import { uploadAgentAttachment } from '#/api/agent';
import { message } from '#/utils/message';

/**
 * 输入框（Sender 风格）。
 *
 * Enter 发送、Shift+Enter 换行；生成中把发送换成停止，
 * 停止走服务端 stop 接口，不是单纯断流。
 * 附件走既有文件存储与解析链路，支持图片与常见文档，单文件 ≤20MB。
 */
const props = defineProps<{ busy: boolean }>();

const emit = defineEmits<{
  send: [text: string, attachments: AgentAttachmentMeta[]];
  stop: [];
}>();

const ALLOWED_EXTS = new Set([
  'docx',
  'jpeg',
  'jpg',
  'md',
  'pdf',
  'png',
  'txt',
  'webp',
]);
const MAX_SIZE_MB = 20;
const MAX_BYTES = MAX_SIZE_MB * 1024 * 1024;
const acceptedTypes = [...ALLOWED_EXTS].map((ext) => `.${ext}`).join(',');

const text = ref('');
const attachments = ref<AgentAttachmentMeta[]>([]);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement>();

const canSend = computed(
  () =>
    !props.busy &&
    (text.value.trim().length > 0 || attachments.value.length > 0),
);

function extension(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function pickFile() {
  fileInput.value?.click();
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  input.value = '';
  if (files.length === 0) return;

  for (const file of files) {
    const ext = extension(file.name);
    if (!ALLOWED_EXTS.has(ext)) {
      message.error(`不支持的文件类型：${file.name}`);
      continue;
    }
    if (file.size > MAX_BYTES) {
      message.error(`文件 ${file.name} 超过 ${MAX_SIZE_MB} MB 限制`);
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

function removeAttachment(id: string) {
  attachments.value = attachments.value.filter((item) => item.id !== id);
}

function submit() {
  const value = text.value.trim();
  if (!canSend.value) return;
  emit('send', value, [...attachments.value]);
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
  <div class="border-t border-border bg-card px-4 py-3">
    <div
      class="flex items-end gap-2 rounded-2xl border border-border bg-card px-3 py-2 transition-shadow focus-within:ring-2 focus-within:ring-primary/20"
    >
      <Tooltip title="上传附件（图片 / PDF / DOCX / TXT / MD）">
        <button
          class="mb-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          aria-label="附件"
          :disabled="props.busy || uploading"
          @click="pickFile"
        >
          <Link2 class="size-4" />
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

      <TextArea
        v-model:value="text"
        :auto-size="{ maxRows: 6, minRows: 1 }"
        :bordered="false"
        class="min-w-0 flex-1 bg-transparent"
        placeholder="问一个业务问题，工作台会自动选择合适的 Agent"
        @keydown="onKeydown"
      />

      <button
        v-if="busy"
        class="mb-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground transition-colors hover:bg-destructive/90"
        type="button"
        aria-label="停止生成"
        @click="emit('stop')"
      >
        <Square class="size-4" />
      </button>
      <button
        v-else
        class="mb-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        type="button"
        aria-label="发送"
        :disabled="!canSend"
        @click="submit"
      >
        <ArrowUp class="size-4" />
      </button>
    </div>

    <div
      v-if="attachments.length > 0"
      class="mt-2 flex flex-wrap items-center gap-2 px-1"
    >
      <div
        v-for="attachment in attachments"
        :key="attachment.id"
        class="flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-1 text-xs"
      >
        <span
          class="inline-flex size-2 shrink-0 rounded-full"
          :class="attachment.kind === 'image' ? 'bg-primary' : 'bg-success'"
        ></span>
        <span class="max-w-[160px] truncate">{{ attachment.name }}</span>
        <span class="text-muted-foreground">{{
          formatSize(attachment.size)
        }}</span>
        <button
          class="text-muted-foreground transition-colors hover:text-foreground"
          type="button"
          aria-label="移除附件"
          @click="removeAttachment(attachment.id)"
        >
          ×
        </button>
      </div>
    </div>

    <div
      class="mt-2 flex items-center justify-between px-1 text-xs text-muted-foreground"
    >
      <span>Enter 发送 · Shift+Enter 换行</span>
      <span>{{ text.length }} 字</span>
    </div>
  </div>
</template>
