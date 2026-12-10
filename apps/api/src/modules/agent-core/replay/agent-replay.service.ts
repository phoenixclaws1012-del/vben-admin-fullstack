import type { AgentRunReplayResult } from '@vben/contracts';

import type { AuthUser } from '../../../common/current-user.decorator';
import type { AgentRunEntity } from '../entities/agent-run.entity';
import type { AgentSessionEntity } from '../entities/agent-session.entity';

import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { AgentDefinitionService, canSee } from '../agent-definition.service';
import { AgentChatService } from '../chat/chat.service';
import { AgentSessionService } from '../session/agent-session.service';
import { AgentTraceService } from '../trace/trace.service';

/**
 * 运行记录重放。
 *
 * 重放等价于替用户发起一次真实对话：会产生模型与工具调用，
 * 因此权限门槛不低于开新会话（复用 `Agent:Workspace:Use`，与聊天接口一致）；
 * `Agent:Run:List` 是只读权限，门槛太低，不作为重放权限。
 *
 * 行为：读原 run → 取原输入 → 按原 agentKey + agentVersion 解析定义 →
 * 新建带重放溯源的会话 → 复用现有聊天链路触发一次真实运行 →
 * 立刻返回新 sessionId / runId，运行在后台继续，异常只记日志不外抛。
 */
@Injectable()
export class AgentReplayService {
  private readonly logger = new Logger(AgentReplayService.name);

  constructor(
    private readonly chat: AgentChatService,
    private readonly definitions: AgentDefinitionService,
    private readonly sessions: AgentSessionService,
    private readonly trace: AgentTraceService,
  ) {}

  /**
   * 重放一条历史运行记录。
   *
   * @param user 当前用户
   * @param runId 原运行 ID
   */
  async replay(user: AuthUser, runId: string): Promise<AgentRunReplayResult> {
    const run = await this.trace.findRun(runId);
    if (!run || run.userId !== user.id) {
      throw new NotFoundException('运行记录不存在');
    }

    const definition = await this.definitions.resolveVersion(
      run.agentKey,
      run.agentVersion,
    );
    if (!definition) {
      throw new UnprocessableEntityException('原 Agent 版本已删除，无法重放');
    }
    if (!canSee(definition.permissionScope, user)) {
      throw new ForbiddenException('没有该 Agent 的访问权限');
    }

    const question = await this.resolveReplayQuestion(run);
    if (!question) {
      throw new UnprocessableEntityException('原运行没有可重放的输入');
    }

    // 新建会话并写入重放溯源；stream 内部会按会话锁定的版本建 run
    const session: AgentSessionEntity = await this.sessions.create(
      user.id,
      definition,
      question,
      run.id,
    );

    const result = await this.chat.stream(
      user,
      {
        messages: [
          {
            parts: [{ text: question, type: 'text' }],
            role: 'user',
          },
        ],
        sessionId: session.id,
      },
      new AbortController().signal,
    );

    // 运行在后台继续：消费掉返回流，编排内部异常已由聊天链路落库，这里只补日志
    void this.drain(result.stream);

    return {
      agentKey: result.agentKey,
      agentVersion: definition.version,
      replayOfRunId: run.id,
      runId: result.runId,
      sessionId: result.sessionId,
    };
  }

  /**
   * 后台消费完流；异常只记日志，不向调用方外抛。
   *
   * @param stream 聊天返回的 UI 流
   */
  private async drain(stream: ReadableStream<unknown>): Promise<void> {
    try {
      const reader = stream.getReader();
      for (;;) {
        const { done } = await reader.read();
        if (done) break;
      }
    } catch (error) {
      this.logger.error(`重放运行后台消费失败：${String(error)}`);
    }
  }

  /**
   * 取重放输入：优先 route span 的 `payload.question`（chat 流程写的原始问题）；
   * 取不到再回退到该会话最早一条 user 消息；都没有返回 null。
   *
   * @param run 原运行记录
   */
  private async resolveReplayQuestion(
    run: AgentRunEntity,
  ): Promise<null | string> {
    const routeQuestion = await this.trace.routeQuestion(run.id);
    if (routeQuestion) return routeQuestion;

    const messages = await this.sessions.listMessages(run.sessionId);
    const firstUser = messages.find((message) => message.role === 'user');
    if (!firstUser) return null;
    const text = textOfParts(firstUser.parts);
    return text || null;
  }
}

/**
 * 从消息 parts 里抽文本。
 *
 * @param parts UI parts
 */
function textOfParts(parts: Record<string, unknown>[]): string {
  return (parts ?? [])
    .filter(
      (part) =>
        part &&
        part.type === 'text' &&
        typeof (part as { text?: unknown }).text === 'string',
    )
    .map((part) => String((part as { text: string }).text))
    .join('')
    .trim();
}
