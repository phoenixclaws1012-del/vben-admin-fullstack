<script setup lang="ts">
import type { ActionItem, TableActionTooltip } from './types';

import { computed, ref } from 'vue';

import { useSimpleLocale } from '@vben-core/composables';
import { cn } from '@vben-core/shared/utils';

import {
  DropdownMenuItem,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../ui';
import { VbenButton } from '../button';
import { VbenIcon } from '../icon';

const props = defineProps<{ action: ActionItem }>();
const emit = defineEmits<{ confirm: [] }>();
const { $t } = useSimpleLocale();
const open = ref(false);

const itemClass = computed(() =>
  cn(
    'cursor-pointer gap-2',
    props.action.danger && 'text-destructive focus:text-destructive',
    props.action.class,
  ),
);

/** 带提示的下拉项：不用原生 disabled（会置 pointer-events:none，tooltip 收不到悬停事件），
 *  保留指针事件使提示可见，点击由 action.onClick 内自行拦截。 */
const hasTooltip = computed(
  () => Boolean(props.action.tooltip) && !props.action.popConfirm,
);

function tooltipSide(): TableActionTooltip['side'] {
  const tooltip = props.action.tooltip;
  return typeof tooltip === 'object' ? (tooltip.side ?? 'bottom') : 'bottom';
}

function tooltipContent(): string {
  const tooltip = props.action.tooltip;
  return typeof tooltip === 'object' ? tooltip.content : (tooltip ?? '');
}

function onClick() {
  if (props.action.disabled) return;
  props.action.onClick?.();
}

function onConfirm() {
  open.value = false;
  const pc = props.action.popConfirm;
  if (pc?.confirm) {
    pc.confirm();
  } else {
    props.action.onClick?.();
  }
  // 确认后关闭整个下拉菜单
  emit('confirm');
}

function onCancel() {
  open.value = false;
}

/**
 * 阻止 reka-ui 事件的默认行为，用于：
 * - @select：阻止点击菜单项后自动关闭菜单，以便弹出气泡确认框；
 * - @open-auto-focus：阻止弹层抢占焦点（避免与菜单的焦点陷阱冲突）；
 * - @focus-outside：阻止因菜单夺回焦点而被误判为「焦点移出」从而关闭弹层。
 */
function preventDefault(event: Event) {
  event.preventDefault();
}
</script>

<template>
  <!-- 气泡确认：菜单项同时作为 Popover 触发器。 -->
  <Popover v-if="action.popConfirm" v-model:open="open">
    <PopoverTrigger as-child>
      <DropdownMenuItem
        as-child
        :class="itemClass"
        :disabled="action.disabled"
        @select="preventDefault"
      >
        <div>
          <VbenIcon v-if="action.icon" :icon="action.icon" class="size-4" />
          {{ action.text }}
        </div>
      </DropdownMenuItem>
    </PopoverTrigger>
    <PopoverContent
      class="z-popup w-60"
      side="left"
      @focus-outside="preventDefault"
      @open-auto-focus="preventDefault"
    >
      <div class="text-foreground mb-3 text-sm">
        {{ action.popConfirm.title ?? $t('common.confirm-title') }}
      </div>
      <div class="flex justify-end gap-2">
        <VbenButton size="sm" variant="outline" @click="onCancel">
          {{ action.popConfirm.cancelText ?? $t('common.cancel') }}
        </VbenButton>
        <VbenButton
          :variant="action.danger ? 'destructive' : 'default'"
          size="sm"
          @click="onConfirm"
        >
          {{ action.popConfirm.okText ?? $t('common.confirm') }}
        </VbenButton>
      </div>
    </PopoverContent>
  </Popover>

  <!-- 带提示的普通下拉项 -->
  <TooltipProvider v-else-if="hasTooltip" :delay-duration="0">
    <Tooltip>
      <TooltipTrigger as-child tabindex="-1">
        <DropdownMenuItem :class="itemClass" @click="onClick">
          <VbenIcon v-if="action.icon" :icon="action.icon" class="size-4" />
          {{ action.text }}
        </DropdownMenuItem>
      </TooltipTrigger>
      <TooltipContent
        :side="tooltipSide()"
        class="side-content bg-accent text-popover-foreground rounded-md"
      >
        {{ tooltipContent() }}
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>

  <!-- 普通下拉项 -->
  <DropdownMenuItem
    v-else
    :class="itemClass"
    :disabled="action.disabled"
    @click="onClick"
  >
    <VbenIcon v-if="action.icon" :icon="action.icon" class="size-4" />
    {{ action.text }}
  </DropdownMenuItem>
</template>
