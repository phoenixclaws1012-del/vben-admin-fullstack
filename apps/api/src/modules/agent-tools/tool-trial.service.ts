import type { AgentToolTrialResult } from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';
import type { ResolvedDataScope } from '../data-scope/data-scope.service';
import type { ToolRunContext } from './tool-context';

import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AgentToolEntity } from '../agent-core/entities/agent-tool.entity';
import { DataScopeService } from '../data-scope/data-scope.service';
import { ToolRegistryService } from './tool-registry.service';

/** 试运行超时兜底（毫秒） */
const TRIAL_TIMEOUT_MS = 10_000;

/** 试运行一次性预算：步数 1、token 仅作占位，不参与真实扣费 */
const TRIAL_BUDGET = {
  maxSteps: 1,
  timeoutMs: TRIAL_TIMEOUT_MS,
  tokenBudget: 2000,
};

/** 试运行时区（用户未单独配置时的默认值） */
const DEFAULT_TIME_ZONE = 'Asia/Shanghai';

/** 落库拦截错误的固定标记，避免把内部异常文案透出给前端 */
const ARTIFACT_BLOCKED_MESSAGE = '试运行环境不允许保存结果';

/** 工具类型到人话说明：write 可能写库，interactive 需要等待用户交互 */
const KIND_REJECT_REASON: Record<string, string> = {
  interactive:
    '只有只读工具支持试运行，该工具类型为 interactive（交互），需要等待用户交互，不能在后台直接执行',
  write:
    '只有只读工具支持试运行，该工具类型为 write（写入），可能产生写操作，不允许试运行',
};

/** 试运行用到的最小 schema 形状：ai 包的 FlexibleSchema 不直接暴露 safeParse */
interface TrialSchema {
  safeParse: (value: unknown) => {
    data?: unknown;
    error?: { issues?: { message: string }[] };
    success: boolean;
  };
}

/** 试运行用到的最小工具形状，绕开 ai 包 Tool 泛型里必填的 context 类型 */
interface TrialTool {
  execute?: (
    input: Record<string, unknown>,
    options: {
      abortSignal: AbortSignal;
      messages: unknown[];
      toolCallId: string;
    },
  ) => Promise<unknown>;
  inputSchema?: TrialSchema;
}

/** 超时专用错误类型，便于在兜底文案里识别 */
class TrialTimeoutError extends Error {
  constructor() {
    super('trial timeout');
    this.name = 'TrialTimeoutError';
  }
}

/**
 * 工具试运行。
 *
 * 构造一个「干跑上下文」执行单个只读工具：不写 session / message / artifact，
 * 不发阶段推送；artifact 落库路径直接抛错拦截。任何失败只返回稳定文案，
 * 不携带堆栈、SQL、连接串或密钥。
 */
@Injectable()
export class ToolTrialService {
  /** 进程内并发锁：key = userId::toolKey，同一用户同一工具同时只允许一次 */
  private readonly locks = new Set<string>();

  private readonly logger = new Logger(ToolTrialService.name);

  constructor(
    @InjectRepository(AgentToolEntity)
    private readonly toolRepo: Repository<AgentToolEntity>,
    private readonly registry: ToolRegistryService,
    private readonly dataScope: DataScopeService,
  ) {}

  /**
   * 按工具 id 试运行。
   *
   * @param toolId 工具主键
   * @param user 当前登录用户
   * @param input 入参 JSON 对象
   */
  async runById(
    toolId: string,
    user: AuthUser,
    input: Record<string, unknown>,
  ): Promise<AgentToolTrialResult> {
    const tool = await this.toolRepo.findOne({ where: { id: toolId } });
    if (!tool) {
      throw new NotFoundException('工具不存在或已删除');
    }

    if (tool.kind !== 'read') {
      throw new BadRequestException(
        KIND_REJECT_REASON[tool.kind] ?? '只有只读工具支持试运行',
      );
    }

    const lockKey = `${user.id}::${tool.key}`;
    if (this.locks.has(lockKey)) {
      throw new ConflictException(
        '该工具正在试运行中，请等待本次执行结束后再试',
      );
    }
    this.locks.add(lockKey);

    const startedAt = Date.now();
    try {
      const scope = await this.dataScope.resolve({
        deptId: user.deptId ?? null,
        id: user.id,
        roles: user.roles ?? [],
      });
      const context = this.buildDryRunContext(user, scope);
      const built = this.registry.buildOne(tool.key, context, tool.description);
      if (!built) {
        return this.finished(false, startedAt, '工具实现缺失，无法试运行');
      }
      const toolImpl = built as unknown as TrialTool;

      const validation = this.validateInput(toolImpl, input);
      if (!validation.ok) {
        return this.finished(false, startedAt, validation.error);
      }
      if (!toolImpl.execute) {
        return this.finished(false, startedAt, '工具缺少执行函数，无法试运行');
      }

      const result = await this.executeWithTimeout(
        toolImpl.execute,
        validation.value,
      );
      return this.finished(true, startedAt, null, result);
    } catch (error) {
      this.logger.warn(`工具试运行失败：${tool.key}`);
      return this.finished(false, startedAt, this.sanitize(error));
    } finally {
      this.locks.delete(lockKey);
    }
  }

  /**
   * 构造干跑上下文：所有副作用出口均为 no-op 或拦截，不触达运行时与存储。
   */
  private buildDryRunContext(
    user: AuthUser,
    scope: ResolvedDataScope,
  ): ToolRunContext {
    return {
      budget: { ...TRIAL_BUDGET },
      clarify: { used: false },
      emitArtifact: () => undefined,
      emitStage: () => undefined,
      loadArtifact: async () => null,
      messageId: '',
      recordNumbers: () => undefined,
      saveArtifact: async () => {
        // 落库路径直接抛错：保证不会产生 session / message / artifact 行
        throw new Error(ARTIFACT_BLOCKED_MESSAGE);
      },
      scope,
      sessionId: 'tool-trial',
      timeZone: DEFAULT_TIME_ZONE,
      traceId: randomUUID(),
      user,
    };
  }

  /** 带超时兜底执行；abortSignal 尽力而为，现有工具实现以超时 race 为准 */
  private async executeWithTimeout(
    execute: NonNullable<TrialTool['execute']>,
    input: Record<string, unknown>,
  ): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TRIAL_TIMEOUT_MS);
    try {
      return await Promise.race([
        execute(input, {
          abortSignal: controller.signal,
          messages: [],
          toolCallId: 'tool-trial',
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new TrialTimeoutError()), TRIAL_TIMEOUT_MS),
        ),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private finished(
    executed: boolean,
    startedAt: number,
    error: null | string,
    result?: unknown,
  ): AgentToolTrialResult {
    return {
      durationMs: Date.now() - startedAt,
      error,
      executed,
      ...(result === undefined ? {} : { result }),
    };
  }

  /** 异常转稳定文案：不透出堆栈、SQL、连接串、密钥 */
  private sanitize(error: unknown): string {
    if (error instanceof TrialTimeoutError) {
      return '试运行超时（超过 10 秒），已终止执行';
    }
    if (error instanceof Error && error.message === ARTIFACT_BLOCKED_MESSAGE) {
      return '试运行环境不允许保存结果，该工具依赖 artifact 落库后才能继续，已拦截本次写入';
    }
    return '工具执行失败，请检查入参或稍后重试';
  }

  /**
   * 用工具自身的 zod schema 校验入参；取不到 schema 时退化为基本对象校验，
   * 校验失败不执行工具。
   */
  private validateInput(
    toolImpl: TrialTool,
    input: Record<string, unknown>,
  ):
    | { error: string; ok: false }
    | { ok: true; value: Record<string, unknown> } {
    const schema = toolImpl.inputSchema;
    if (!schema) {
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        return { error: '入参必须是 JSON 对象', ok: false };
      }
      return { ok: true, value: input };
    }

    const parsed = schema.safeParse(input);
    if (parsed.success) {
      return {
        ok: true,
        value: parsed.data as Record<string, unknown>,
      };
    }
    const issues = parsed.error?.issues ?? [];
    const detail = issues
      .map((issue) => issue.message)
      .filter(Boolean)
      .join('；');
    return {
      error: `入参未通过校验：${detail || '参数类型或必填项不满足要求'}`,
      ok: false,
    };
  }
}
