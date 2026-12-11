<script lang="ts" setup>
import type { AgentAttachmentMeta } from '#/api/agent';

import { computed, ref } from 'vue';

import { ArrowUp, Link2, Square } from '@vben/icons';

import { TextArea, Tooltip } from 'antdv-next';

import { uploadAgentAttachment } from '#/api/agent';
import { message } from '#/utils/message';

import ChatAttachmentChip from './ChatAttachmentChip.vue';
import { canSend, COMPOSER_ALLOWED_EXTS, validateFile } from './model';

/**
 * 高输入区：附件、停止 / 发送、字数、快捷键。
 * Enter 发送、Shift+Enter 换行；生成中把发送换成停止。
 * 支持粘贴 / 拖拽图片与文档；附件在发送前即以下拉 chip 展示，发送后随乐观消息呈现。
 */
const props = defineProps<{ busy: boolean }>();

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
  <div class="border-t border-border bg-card px-4 py-3">
    <div
      class="composer-input flex items-end gap-2 rounded-2xl border border-border bg-card px-3 py-2 transition-colors focus-within:bg-muted/30"
      @drop.prevent="onDrop"
      @dragover.prevent
    >
      <Tooltip title="上传附件（图片 / PDF / DOCX / TXT / MD）">
        <button
          class="mb-0.5 flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          type="button"
          aria-label="附件"
          :disabled="busy || uploading"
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
        :auto-size="{ maxRows: 8, minRows: 3 }"
        :bordered="false"
        class="min-w-0 flex-1 bg-transparent"
        placeholder="问一个业务问题，工作台会自动选择合适的 Agent"
        @keydown="onKeydown"
        @paste="onPaste"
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
        :disabled="!ready"
        @click="submit"
      >
        <ArrowUp class="size-4" />
      </button>
    </div>

    <div
      v-if="attachments.length > 0"
      class="mt-2 flex flex-wrap items-center gap-2 px-1"
    >
      <ChatAttachmentChip
        v-for="attachment in attachments"
        :key="attachment.id"
        :meta="attachment"
        @remove="removeAttachment"
      />
    </div>

    <div
      class="mt-2 flex items-center justify-between px-1 text-xs text-muted-foreground"
    >
      <span>Enter 发送 · Shift+Enter 换行</span>
      <span>{{ text.length }} 字</span>
    </div>
  </div>
</template>

<style scoped>
/* antdv-next TextArea 内部 textarea，内联 min-height 由 auto-size 计算，这里 !important 兜底三行高 */
.composer-input :deep(textarea) {
  min-height: 96px !important;
}
</style>
