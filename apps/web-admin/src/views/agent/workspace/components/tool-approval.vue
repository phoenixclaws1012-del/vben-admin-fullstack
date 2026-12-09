<script lang="ts" setup>
import { Button } from 'antdv-next';

/**
 * 工具审批。
 *
 * 只在 `approval-requested` 状态出现；写入类工具在 runtime 里配了
 * `toolApproval`，模型必须先拿到用户同意才能执行。
 */
const props = defineProps<{
  approvalId: string;
  toolName: string;
}>();

const emit = defineEmits<{
  respond: [payload: { approved: boolean; id: string }];
}>();

function respond(approved: boolean) {
  emit('respond', { approved, id: props.approvalId });
}
</script>

<template>
  <div
    class="flex items-center justify-between gap-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm"
  >
    <span class="text-amber-800">
      工具 <span class="font-mono">{{ toolName }}</span> 需要你确认后才会执行
    </span>
    <div class="flex gap-2">
      <Button danger size="small" @click="respond(false)">拒绝</Button>
      <Button size="small" type="primary" @click="respond(true)">允许</Button>
    </div>
  </div>
</template>
