import { runStatusMeta } from '../shared/status';

/**
 * 链路节点状态（链路专属视图模型）。
 *
 * 状态语义与运行状态一致，文案与语义色直接复用 shared/status.ts；
 * 这里只抽取圆点、文案、文字色，不携带 Tag color，也不维护第二套颜色。
 */
export interface SpanStatusMeta {
  /** 中文文案 */
  label: string;
  /** 状态圆点的背景类 */
  dot: string;
  /** 文字颜色类 */
  text: string;
}

/**
 * 后端可能返回未来新增的状态，取不到时降级成中性样式，避免页面出现空白标签。
 *
 * @param status 原始状态值
 */
export function spanStatusMeta(status: string): SpanStatusMeta {
  const meta = runStatusMeta(status);
  return { dot: meta.dot, label: meta.label, text: meta.text };
}
