<script setup lang="ts">
import type { SystemNoticeApi } from '#/api';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { VbenTiptapPreview } from '@vben/plugins/tiptap';

import { Button, Tag } from 'antdv-next';

import { $t } from '#/locales';
import { useUploadUrl } from '#/utils/upload-url';

import { NOTICE_STATUS_OPTIONS, NOTICE_TYPE_OPTIONS } from '../data';

const notice = ref<SystemNoticeApi.NoticeItem>();

const [Modal, modalApi] = useVbenModal<null | SystemNoticeApi.NoticeItem>({
  footer: false,
  onOpenChange(isOpen) {
    notice.value = isOpen ? (modalApi.getData() ?? undefined) : undefined;
  },
});

const { signHtml } = useUploadUrl();
/** 公告正文里可能内嵌 /uploads 图片，渲染前补 token */
const contentHtml = computed(() => signHtml(notice.value?.content ?? ''));

const typeLabel = computed(
  () =>
    NOTICE_TYPE_OPTIONS.find((item) => item.value === notice.value?.type)
      ?.label ?? '',
);
const statusLabel = computed(
  () =>
    NOTICE_STATUS_OPTIONS.find((item) => item.value === notice.value?.status)
      ?.label ?? '',
);
const statusColor = computed(() => {
  if (notice.value?.status === 1) return 'green';
  if (notice.value?.status === 2) return 'orange';
  return 'default';
});
const audienceLabel = computed(() => {
  const current = notice.value;
  if (!current?.deptName) return $t('system.notice.audienceAll');
  return current.includeChild
    ? `${current.deptName}（${$t('system.notice.includeChildShort')}）`
    : current.deptName;
});
</script>

<template>
  <Modal :title="notice?.title" class="w-[720px] max-w-[92vw]">
    <div class="mb-3 flex flex-wrap items-center gap-2 text-xs">
      <Tag :color="notice?.type === 1 ? 'blue' : 'purple'">
        {{ typeLabel }}
      </Tag>
      <Tag :color="statusColor">{{ statusLabel }}</Tag>
      <Tag color="default">{{ audienceLabel }}</Tag>
      <span v-if="notice?.publisherName" class="text-foreground/60">
        {{ notice.publisherName }}
      </span>
      <span v-if="notice?.publishedAt" class="text-foreground/60">
        {{ notice.publishedAt }}
      </span>
    </div>
    <div
      class="max-h-[60vh] overflow-y-auto rounded-lg border border-border p-4"
    >
      <VbenTiptapPreview :content="contentHtml" :min-height="120" />
    </div>
    <p v-if="notice?.remark" class="mt-3 text-xs text-foreground/60">
      {{ $t('system.notice.remark') }}：{{ notice.remark }}
    </p>
    <div class="mt-4 flex justify-end">
      <Button @click="modalApi.close()">{{ $t('common.close') }}</Button>
    </div>
  </Modal>
</template>
