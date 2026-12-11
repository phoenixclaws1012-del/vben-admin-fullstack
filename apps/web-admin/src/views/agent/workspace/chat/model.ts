import type { AgentArtifact, AgentChartSpec } from '@vben/contracts';

import type { AgentAttachmentMeta } from '#/api/agent';

/**
 * 工作台聊天视图模型（纯函数，无组件 / SDK 运行时依赖）。
 *
 * 所有展示归一成有限的块类型，组件模板只消费这些块；
 * parts 归一、Markdown 表格、工具分组、附件大小、图表 option、滚动跟随判断
 * 都在这里完成，便于直接单测。
 */

/** 文本块内的普通段落或 Markdown 表格 */
export interface TextSegmentTable {
  kind: 'table';
  headers: string[];
  rows: string[][];
}

export interface TextSegmentText {
  kind: 'text';
  text: string;
}

export type TextSegment = TextSegmentTable | TextSegmentText;

/** 归一后的展示块 */
export type MessageBlock =
  | { kind: 'attachment'; meta: AgentAttachmentMeta }
  | { kind: 'chart'; spec: Extract<AgentArtifact, { type: 'chart' }> }
  | {
      kind: 'citation';
      citations: Extract<AgentArtifact, { type: 'citation' }>[];
    }
  | { kind: 'error'; message: string }
  | { kind: 'table'; artifact: Extract<AgentArtifact, { type: 'table' }> }
  | { kind: 'text'; segments: TextSegment[]; streaming: boolean }
  | {
      kind: 'tool';
      name: string;
      state: string;
      input?: unknown;
      output?: unknown;
      errorText?: string;
      approvalId: string;
    };

/** 连续工具调用合并后的分组块 */
export interface ToolGroupBlock {
  kind: 'tool-group';
  tools: Extract<MessageBlock, { kind: 'tool' }>[];
}

export type BlockOrGroup = MessageBlock | ToolGroupBlock;

/** 去掉模型常带的轻量 Markdown 标记，用于复制纯文本 */
export function cleanText(text: string): string {
  return text.replaceAll('**', '').replaceAll('`', '');
}

/** 附件大小展示：≥1MB 用 MB，否则 KB */
export function formatSize(bytes: number): string {
  const size = Number.isFinite(bytes) ? bytes : 0;
  if (size >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

/** 解析一行表格：去掉外层管道后按 `|` 切分并去空白 */
export function splitRow(line: string): string[] {
  const withoutOuter = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return withoutOuter.split('|').map((cell) => cell.trim());
}

/** 表头分隔行，例如 | --- | --- | */
export function isSeparator(line: string): boolean {
  return line.includes('-') && /^\s*\|?[\s:-]+(\|[\s:-]+)+\|?\s*$/.test(line);
}

/**
 * 把模型文本拆成普通段落与 Markdown 表格。
 * 表格用 Vue 插值渲染（自动转义），不使用 v-html。
 */
export function parseMarkdown(text: string): TextSegment[] {
  const lines = text.split('\n');
  const segments: TextSegment[] = [];
  let plain: string[] = [];
  let index = 0;

  const flushPlain = () => {
    if (plain.length > 0 && plain.join('\n').trim()) {
      segments.push({ kind: 'text', text: plain.join('\n') });
      plain = [];
    }
  };

  while (index < lines.length) {
    const line = lines[index] ?? '';
    const nextLine = lines[index + 1] ?? '';
    if (
      line.includes('|') &&
      index + 1 < lines.length &&
      isSeparator(nextLine)
    ) {
      flushPlain();
      const headers = splitRow(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && (lines[index] ?? '').includes('|')) {
        rows.push(splitRow(lines[index] ?? ''));
        index += 1;
      }
      segments.push({ headers, kind: 'table', rows });
    } else {
      plain.push(line);
      index += 1;
    }
  }
  flushPlain();
  return segments;
}

/** 判断 part 是否为工具调用（dynamic-tool 或 tool-xxx） */
function isToolPart(type: string): boolean {
  return type === 'dynamic-tool' || type.startsWith('tool-');
}

/** 把原始消息 parts 归一成展示块；未知 part 直接丢弃 */
export function normalizeParts(parts?: unknown[]): MessageBlock[] {
  const result: MessageBlock[] = [];
  const citations: Extract<AgentArtifact, { type: 'citation' }>[] = [];

  for (const raw of parts ?? []) {
    const part = raw as Record<string, unknown>;
    const type = typeof part.type === 'string' ? part.type : '';

    if (type === 'text') {
      result.push({
        kind: 'text',
        segments: parseMarkdown(typeof part.text === 'string' ? part.text : ''),
        streaming: part.state === 'streaming',
      });
      continue;
    }

    if (isToolPart(type)) {
      const approval = part.approval as undefined | { id?: string };
      result.push({
        approvalId: approval?.id ?? '',
        errorText: part.errorText as string | undefined,
        input: part.input,
        kind: 'tool',
        name: type === 'dynamic-tool' ? String(part.toolName) : type.slice(5),
        output: part.output,
        state: typeof part.state === 'string' ? part.state : '',
      });
      continue;
    }

    if (type === 'data-artifact') {
      const artifact = part.data as AgentArtifact;
      if (artifact.type === 'chart') {
        result.push({ kind: 'chart', spec: artifact });
      } else if (artifact.type === 'table') {
        result.push({ kind: 'table', artifact });
      } else if (artifact.type === 'citation') {
        citations.push(artifact);
      }
      continue;
    }

    if (type === 'data-error') {
      const data = part.data as { message?: string };
      result.push({
        kind: 'error',
        message: data.message ?? '当前不可用，请稍后再试',
      });
      continue;
    }

    if (type === 'attachment') {
      result.push({
        kind: 'attachment',
        meta: part.data as AgentAttachmentMeta,
      });
    }
  }

  if (citations.length > 0) {
    result.push({ citations, kind: 'citation' });
  }
  return result;
}

/**
 * 连续的工具调用合并成一个“执行过程 · N 步”分组，
 * 非工具块打断分组；分组默认收起，最终结论 / 图表 / 表格在其后直接可见。
 */
export function groupToolBlocks(blocks: MessageBlock[]): BlockOrGroup[] {
  const out: BlockOrGroup[] = [];
  let buffer: Extract<MessageBlock, { kind: 'tool' }>[] = [];

  const flush = () => {
    if (buffer.length > 0) {
      out.push({ kind: 'tool-group', tools: [...buffer] });
      buffer = [];
    }
  };

  for (const block of blocks) {
    if (block.kind === 'tool') {
      buffer.push(block);
    } else {
      flush();
      out.push(block);
    }
  }
  flush();
  return out;
}

/** 复制源：仅文本块的普通段落（去掉表格 / 工具 / 附件 / 图表） */
export function buildCopyText(blocks: MessageBlock[]): string {
  return blocks
    .flatMap((block) =>
      block.kind === 'text'
        ? block.segments
            .filter(
              (segment): segment is TextSegmentText => segment.kind === 'text',
            )
            .map((segment) => cleanText(segment.text))
        : [],
    )
    .join('\n')
    .trim();
}

/* ---------------- 图表 option（纯数据，不引入 echarts） ---------------- */

/** 标签截断长度 */
export const CHART_MAX_LABEL = 10;
/** 纵向柱状转横向条形的类目数阈值 */
export const CHART_HORIZONTAL_COUNT = 8;
/** 超过该字符长度视为长标签 */
export const CHART_LONG_LABEL = 8;

export function truncateLabel(label: unknown, max = CHART_MAX_LABEL): string {
  const text = typeof label === 'string' ? label : '';
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function longestCategoryLabel(spec: AgentChartSpec): number {
  return Math.max(...spec.categories.map((c) => c.length), 0);
}

/** 类目多或标签长时，横向条形更易读 */
export function isHorizontalChart(spec: AgentChartSpec): boolean {
  return (
    spec.markType === 'bar' &&
    (spec.categories.length > CHART_HORIZONTAL_COUNT ||
      longestCategoryLabel(spec) > CHART_LONG_LABEL)
  );
}

/** 容器高度按图表类型与类目数自适应 */
export function chartHeight(spec: AgentChartSpec): number {
  if (spec.markType === 'pie') return 320;
  if (isHorizontalChart(spec)) {
    return Math.max(220, spec.categories.length * 36);
  }
  return 280;
}

/** 拼 ECharts 通用 option（纯对象，模型无法直接下发 option） */
export function buildChartOption(
  spec: AgentChartSpec,
): Record<string, unknown> {
  if (spec.markType === 'pie') {
    return {
      series: [
        {
          avoidLabelOverlap: true,
          data: spec.categories.map((name, index) => ({
            name,
            value: spec.series[0]?.data[index] ?? 0,
          })),
          label: {
            formatter: (params: { name: string }) => truncateLabel(params.name),
          },
          radius: ['40%', '68%'],
          type: 'pie',
        },
      ],
      tooltip: { trigger: 'item' },
    };
  }

  const horizontal = isHorizontalChart(spec);
  const rotate = spec.categories.length > 6 && !horizontal ? 30 : 0;
  const baseGrid = {
    bottom: horizontal ? 16 : 32,
    containLabel: true,
    left: 16,
    right: 16,
    top: 24,
  };

  const series = spec.series.map((item) => ({
    barMaxWidth: 32,
    data: item.data,
    name: item.name,
    smooth: spec.markType === 'line',
    type: spec.markType === 'line' ? ('line' as const) : ('bar' as const),
  }));

  if (horizontal) {
    return {
      grid: baseGrid,
      series,
      tooltip: { trigger: 'axis' },
      xAxis: { type: 'value' },
      yAxis: {
        axisLabel: { formatter: truncateLabel, interval: 'auto' },
        data: spec.categories,
        type: 'category',
      },
    };
  }

  return {
    grid: baseGrid,
    series,
    tooltip: { trigger: 'axis' },
    xAxis: {
      axisLabel: { formatter: truncateLabel, interval: 'auto', rotate },
      data: spec.categories,
      type: 'category',
    },
    yAxis: { type: 'value' },
  };
}

/* ---------------- 输入框校验（纯函数） ---------------- */

export const COMPOSER_ALLOWED_EXTS = new Set([
  'docx',
  'jpeg',
  'jpg',
  'md',
  'pdf',
  'png',
  'txt',
  'webp',
]);

export const COMPOSER_MAX_SIZE_MB = 20;
export const COMPOSER_MAX_BYTES = COMPOSER_MAX_SIZE_MB * 1024 * 1024;

export function extensionOf(name: string): string {
  if (!name.includes('.')) return '';
  return name.split('.').pop()?.toLowerCase() ?? '';
}

export function isAllowedExt(ext: string): boolean {
  return COMPOSER_ALLOWED_EXTS.has(ext);
}

export function isOversize(
  size: number,
  maxBytes = COMPOSER_MAX_BYTES,
): boolean {
  return size > maxBytes;
}

export function canSend(payload: {
  attachments: unknown[];
  busy: boolean;
  text: string;
}): boolean {
  return (
    !payload.busy &&
    (payload.text.trim().length > 0 || payload.attachments.length > 0)
  );
}

export interface FileValidation {
  ok: boolean;
  reason?: string;
}

/** 校验单个待上传文件：类型 / 大小；返回可读原因（组件负责弹提示） */
export function validateFile(file: {
  name: string;
  size: number;
}): FileValidation {
  const ext = extensionOf(file.name);
  if (!isAllowedExt(ext)) {
    return { ok: false, reason: `不支持的文件类型：${file.name}` };
  }
  if (isOversize(file.size)) {
    return {
      ok: false,
      reason: `文件 ${file.name} 超过 ${COMPOSER_MAX_SIZE_MB} MB 限制`,
    };
  }
  return { ok: true };
}

/* ---------------- 滚动跟随（纯函数） ---------------- */

export const SCROLL_THRESHOLD = 80;

export interface ScrollRect {
  clientHeight: number;
  scrollHeight: number;
  scrollTop: number;
}

/** 是否贴近底部（含阈值缓冲） */
export function isNearBottom(
  rect: ScrollRect,
  threshold = SCROLL_THRESHOLD,
): boolean {
  const distance = rect.scrollHeight - rect.scrollTop - rect.clientHeight;
  return distance <= threshold;
}

/**
 * 跟随状态：贴近底部则保持跟随；用户主动上滚离开底部则停止跟随。
 * 一旦打断，后续流式增长不会把“已上滚”的用户拽回底部；
 * 只有重新贴近底部（或点“回到底部” / 切换会话）才恢复跟随。
 */
export function shouldStick(
  previousStick: boolean,
  nearBottom: boolean,
): boolean {
  if (nearBottom) return true;
  return previousStick && nearBottom;
}

/** 回到底部的目标 scrollTop */
export function bottomScrollTop(rect: ScrollRect): number {
  return Math.max(0, rect.scrollHeight - rect.clientHeight);
}

/** 切换会话 / 打开历史时重置为跟随到底 */
export function resetStick(): boolean {
  return true;
}
