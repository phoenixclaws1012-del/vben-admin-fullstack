import type {
  AgentDefinition,
  AgentRunStatus,
  AgentSpanType,
} from '@vben/contracts';

/**
 * Agent 管理页的状态映射。
 *
 * 同一状态在列表、抽屉、详情里必须用同一套颜色与文案，
 * 所以集中放这里，页面不要再各自写 statusColors / statusLabels。
 *
 * 颜色取 Tailwind 语义类（success / warning / destructive / primary / muted-foreground），
 * 不写 gray-xxx 或硬编码 hex，暗色模式跟着主题变量走。
 * `tag` 是 antdv Tag 的 color 值，与语义类一一对应。
 */
export interface StatusMeta {
  /** 中文文案 */
  label: string;
  /** antdv Tag 的颜色 */
  tag: 'blue' | 'default' | 'green' | 'orange' | 'red';
  /** 状态圆点的背景类 */
  dot: string;
  /** 文字颜色类 */
  text: string;
}

/** 运行状态 */
export const RUN_STATUS_META: Record<AgentRunStatus, StatusMeta> = {
  failed: {
    dot: 'bg-destructive',
    label: '失败',
    tag: 'red',
    text: 'text-destructive',
  },
  running: {
    dot: 'bg-primary',
    label: '进行中',
    tag: 'blue',
    text: 'text-primary',
  },
  stopped: {
    dot: 'bg-warning',
    label: '已停止',
    tag: 'orange',
    text: 'text-warning',
  },
  succeeded: {
    dot: 'bg-success',
    label: '成功',
    tag: 'green',
    text: 'text-success',
  },
};

/** 定义版本状态 */
export const DEFINITION_STATUS_META: Record<
  AgentDefinition['status'],
  StatusMeta
> = {
  draft: {
    dot: 'bg-warning',
    label: '草稿',
    tag: 'orange',
    text: 'text-warning',
  },
  published: {
    dot: 'bg-success',
    label: '已发布',
    tag: 'green',
    text: 'text-success',
  },
};

/** 知识库文档状态 */
export const KNOWLEDGE_STATUS_META: Record<
  'failed' | 'parsing' | 'pending' | 'ready',
  StatusMeta
> = {
  failed: {
    dot: 'bg-destructive',
    label: '失败',
    tag: 'red',
    text: 'text-destructive',
  },
  parsing: {
    dot: 'bg-primary',
    label: '解析中',
    tag: 'blue',
    text: 'text-primary',
  },
  pending: {
    dot: 'bg-muted-foreground',
    label: '待处理',
    tag: 'default',
    text: 'text-muted-foreground',
  },
  ready: {
    dot: 'bg-success',
    label: '就绪',
    tag: 'green',
    text: 'text-success',
  },
};

/** 启用 / 停用（模型、供应商、工具、指标共用一套） */
export const ENABLED_META: Record<'disabled' | 'enabled', StatusMeta> = {
  disabled: {
    dot: 'bg-muted-foreground',
    label: '停用',
    tag: 'default',
    text: 'text-muted-foreground',
  },
  enabled: {
    dot: 'bg-success',
    label: '启用',
    tag: 'green',
    text: 'text-success',
  },
};

/** 降级标记 */
export const DEGRADED_META: StatusMeta = {
  dot: 'bg-warning',
  label: '降级',
  tag: 'orange',
  text: 'text-warning',
};

/** 链路节点类型：标签文案 + 语义色 */
export const SPAN_TYPE_META: Record<
  AgentSpanType,
  { label: string; tone: string }
> = {
  agent: { label: 'Agent', tone: 'bg-primary/10 text-primary' },
  llm: { label: 'LLM', tone: 'bg-secondary text-secondary-foreground' },
  route: { label: '路由', tone: 'bg-muted text-muted-foreground' },
  tool: { label: '工具', tone: 'bg-warning/10 text-warning' },
};

/**
 * 运行状态元数据；未知状态降级成中性样式，避免页面出现空白标签。
 *
 * @param status 原始状态值
 */
export function runStatusMeta(status: string): StatusMeta {
  return RUN_STATUS_META[status as AgentRunStatus] ?? unknownMeta(status);
}

/**
 * 定义（草稿 / 已发布）状态元数据；未知状态降级成中性样式。
 *
 * @param status 原始状态值
 */
export function definitionStatusMeta(status: string): StatusMeta {
  return (
    DEFINITION_STATUS_META[status as AgentDefinition['status']] ??
    unknownMeta(status)
  );
}

/**
 * 知识库文档状态元数据；未知状态或空值降级成中性样式。
 *
 * @param status 原始状态值，空值按未知处理
 */
export function knowledgeStatusMeta(status?: null | string): StatusMeta {
  return status
    ? (KNOWLEDGE_STATUS_META[status as keyof typeof KNOWLEDGE_STATUS_META] ??
        unknownMeta(status))
    : unknownMeta('');
}

/**
 * 启用 / 停用元数据；truthy 视为启用，其余视为停用。
 *
 * @param enabled 启用标记（boolean 或后端 1 / 0）
 */
export function enabledMeta(enabled: boolean | number): StatusMeta {
  return ENABLED_META[enabled ? 'enabled' : 'disabled'];
}

/**
 * 未知状态的兜底样式。
 *
 * @param label 原始值
 */
export function unknownMeta(label: string): StatusMeta {
  return {
    dot: 'bg-muted-foreground',
    label: label || '未知',
    tag: 'default',
    text: 'text-muted-foreground',
  };
}
