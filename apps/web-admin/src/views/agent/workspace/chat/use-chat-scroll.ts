import type { Ref, WatchSource } from 'vue';

import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import {
  bottomScrollTop,
  isNearBottom,
  resetStick,
  SCROLL_THRESHOLD,
  shouldStick,
} from './model';

/**
 * 聊天消息区滚动跟随。
 *
 * 触发跟随的来源：
 * - 消息 parts 深层变化（流式 text / artifact 增长，不只看 messages.length）；
 * - 容器内容尺寸变化（ResizeObserver）；
 * - 生成结束 / 切换会话时确保一次到底。
 *
 * 贴底判断：`scrollHeight - scrollTop - clientHeight ≤ 阈值`；
 * 用户主动上滚离开底部即打断跟随，后续增长不拽回，点“回到底部”或切会话才恢复。
 */
export function useChatScroll(options?: {
  containerRef?: Ref<HTMLDivElement | null>;
  threshold?: number;
}) {
  const threshold = options?.threshold ?? SCROLL_THRESHOLD;
  const containerRef =
    options?.containerRef ?? ref<HTMLDivElement | null>(null);
  const nearBottom = ref(true);
  const stick = ref(true);
  let observer: null | ResizeObserver = null;

  function measure() {
    const el = containerRef.value;
    if (!el) return;
    nearBottom.value = isNearBottom(el, threshold);
    stick.value = shouldStick(stick.value, nearBottom.value);
  }

  function onScroll() {
    measure();
  }

  async function scrollToBottom(smooth = false) {
    await nextTick();
    const el = containerRef.value;
    if (!el) return;
    el.scrollTo({
      behavior: smooth ? 'smooth' : 'auto',
      top: bottomScrollTop(el),
    });
  }

  /** 仅在仍跟随底部时滚到底，避免打断上滚阅读 */
  function ensureBottom() {
    if (stick.value) void scrollToBottom(false);
  }

  /** 切换会话 / 打开历史：重置为跟随并滚到底 */
  function resetFollow() {
    stick.value = resetStick();
    nearBottom.value = true;
    void scrollToBottom(false);
  }

  /** 监听消息源（深层），变化时按跟随状态贴底 */
  function followOnChange(source: WatchSource<unknown>) {
    watch(source, () => ensureBottom(), { deep: true });
  }

  onMounted(() => {
    const el = containerRef.value;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => ensureBottom());
      observer.observe(el);
    }
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    observer = null;
  });

  return {
    containerRef,
    ensureBottom,
    followOnChange,
    nearBottom,
    onScroll,
    resetFollow,
    scrollToBottom,
    stick,
    threshold,
  };
}
