<script setup lang="ts">
import { computed } from 'vue';

import { Popover, Tag } from 'antdv-next';

const props = withDefaults(
  defineProps<{
    /** 真值为 true 的能力 key，已过滤 */
    keys: string[];
    /** 能力 key -> 中文标签映射 */
    labels: Record<string, string>;
    /** 单元格内最多直接展示的标签数，超出部分收进 +N */
    maxShow?: number;
  }>(),
  { maxShow: 2 },
);

const visibleKeys = computed(() => props.keys.slice(0, props.maxShow));
const overflowCount = computed(() =>
  Math.max(0, props.keys.length - props.maxShow),
);

const labelOf = (key: string) => props.labels[key] ?? key;
const showKey = (key: string) =>
  Object.prototype.hasOwnProperty.call(props.labels, key);
</script>

<template>
  <div class="flex flex-wrap items-center gap-1">
    <Tag v-for="key in visibleKeys" :key="key" class="mr-0">
      {{ labelOf(key) }}
    </Tag>
    <Popover v-if="overflowCount > 0" trigger="hover">
      <template #content>
        <div class="flex max-w-64 flex-col gap-1">
          <div
            v-for="key in keys"
            :key="key"
            class="break-all text-xs leading-5"
          >
            {{ labelOf(key) }}
            <span v-if="showKey(key)" class="text-muted-foreground">
              （{{ key }}）
            </span>
          </div>
        </div>
      </template>
      <Tag class="mr-0" color="default">+{{ overflowCount }}</Tag>
    </Popover>
  </div>
</template>
