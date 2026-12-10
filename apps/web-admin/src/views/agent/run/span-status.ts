import type { AgentSpanStatus } from '@vben/contracts';

/**
 * 链路节点状态映射（本目录私有）。
 *
 * `shared/status.ts` 已冻结不改；这里沿用同一套约定：文案 + 状态点 + 文字色，
 * 颜色全部走 Tailwind 语义 token（success / destructive / warning / primary /
 * muted-foreground），不写 info 或硬编码 hex。
 */
export interface SpanStatusMeta {
  /** 中文文案 */
  label: string;
  /** 状态圆点的背景类 */
  dot: string;
  /** 文字颜色类 */
  text: string;
}

/** 链路节点状态，与运行状态一一对应但独立维护，避免耦合冻结文件 */
export const SPAN_STATUS_META: Record<AgentSpanStatus, SpanStatusMeta> = {
  failed: {
    dot: 'bg-destructive',
    label: '失败',
    text: 'text-destructive',
  },
  running: {
    dot: 'bg-primary',
    label: '进行中',
    text: 'text-primary',
  },
  stopped: {
    dot: 'bg-warning',
    label: '已停止',
    text: 'text-warning',
  },
  succeeded: {
    dot: 'bg-success',
    label: '成功',
    text: 'text-success',
  },
};

/**
 * 后端可能返回未来新增的状态，取不到时降级成中性样式，避免页面出现空白标签。
 *
 * @param status 原始状态值
 */
export function spanStatusMeta(status: string): SpanStatusMeta {
  return (
    SPAN_STATUS_META[status as AgentSpanStatus] ?? {
      dot: 'bg-muted-foreground',
      label: status || '未知',
      text: 'text-muted-foreground',
    }
  );
}
