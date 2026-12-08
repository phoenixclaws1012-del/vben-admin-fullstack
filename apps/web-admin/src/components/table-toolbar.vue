<script lang="ts" setup>
/**
 * 表格右上角操作区统一布局。
 *
 * 约定（全站列表页一致）：
 * - 文字按钮在左（`buttons` 插槽），圆形图标按钮在右（`icons` 插槽）；
 * - 整组贴右，图标紧挨表格内置的搜索/刷新/全屏等图标，形成一组；
 * - 间距统一 8px，不再依赖各页面手写 `mr-2`，避免出现「图标夹在按钮中间」的错乱。
 *
 * 用法：
 * <TableToolbar>
 *   <template #buttons>文字按钮</template>
 *   <template #icons>圆形图标按钮</template>
 * </TableToolbar>
 *
 * 图标组不额外设置 gap：vxe 的圆形按钮自带 6px 间距，正好与表格内置的
 * 搜索/刷新/全屏图标对齐，避免出现「自建图标比内置图标更散」的问题。
 */
</script>

<template>
  <div class="flex items-center">
    <div v-if="$slots.buttons" class="flex items-center gap-2">
      <slot name="buttons"></slot>
    </div>
    <div
      v-if="$slots.icons"
      class="flex items-center"
      :class="{ 'ml-2': $slots.buttons }"
    >
      <slot name="icons"></slot>
    </div>
  </div>
</template>
