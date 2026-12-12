<script lang="ts" setup>
import { ref } from 'vue';

import { Button } from 'antdv-next';

import { getArtifact } from '#/api/agent';

/**
 * 表格 artifact。
 *
 * 消息里只带前 5 行预览；「查看全部」才去拉全量，
 * 大结果不会进消息历史。
 */
const props = defineProps<{
  artifactId?: string;
  columns: string[];
  preview: Record<string, unknown>[];
  rowCount: number;
}>();

const rows = ref<Record<string, unknown>[]>([...props.preview]);
const loading = ref(false);

async function loadAll() {
  if (!props.artifactId || loading.value) return;
  loading.value = true;
  try {
    const data = await getArtifact(props.artifactId);
    rows.value = data.rows;
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="space-y-2">
    <div class="overflow-x-auto rounded-xl border border-border">
      <table class="w-full text-sm">
        <thead class="bg-muted text-left text-muted-foreground">
          <tr>
            <th v-for="column in columns" :key="column" class="px-3 py-2">
              {{ column }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, index) in rows"
            :key="index"
            class="border-t border-border"
          >
            <td
              v-for="column in columns"
              :key="column"
              class="break-words px-3 py-2"
            >
              {{ row[column] ?? '-' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="flex items-center gap-2 text-xs text-muted-foreground">
      <span>共 {{ rowCount }} 行</span>
      <Button
        v-if="artifactId && rowCount > preview.length"
        :loading="loading"
        size="small"
        type="link"
        @click="loadAll"
      >
        查看全部
      </Button>
    </div>
  </div>
</template>
