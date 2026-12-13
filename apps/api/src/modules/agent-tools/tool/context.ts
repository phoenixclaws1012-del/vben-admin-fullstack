import type { AgentArtifact } from '@vben/contracts';

import type { AuthUser } from '../../../common/current-user.decorator';
import type { ResolvedDataScope } from '../../data-scope/data-scope.service';

/** 单次工具调用能看到的运行上下文，由 runtime 注入，模型改不了 */
export interface ToolRunContext {
  /** 会话 ID */
  sessionId: string;
  /** 当前助手消息 ID，artifact 挂在这条消息上 */
  messageId: string;
  /** 链路 ID */
  traceId: string;
  /** 当前用户 */
  user: AuthUser;
  /** 已解析的数据范围 */
  scope: ResolvedDataScope;
  /** 用户时区，按天分桶用 */
  timeZone: string;
  /** 本次运行预算 */
  budget: { maxSteps: number; timeoutMs: number; tokenBudget: number };
  /** 推阶段提示 */
  emitStage: (label: string, toolKey?: string) => void;
  /** 推 artifact */
  emitArtifact: (artifact: AgentArtifact) => void;
  /** 落 artifact，返回 ID */
  saveArtifact: (input: {
    payload: Record<string, unknown>;
    rowCount: number;
    type: 'chart' | 'table';
  }) => Promise<string>;
  /** 读回 artifact 数据，图表基于查询结果生成，避免模型复述数字 */
  loadArtifact: (
    id: string,
  ) => Promise<null | { columns: string[]; rows: Record<string, unknown>[] }>;
  /** 反问配额，一次运行最多一次 */
  clarify: { used: boolean };
  /** 记录工具返回过的数字，用于答案数值溯源 */
  recordNumbers: (values: (number | string)[]) => void;
}
