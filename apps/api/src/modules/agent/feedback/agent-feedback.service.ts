import type {
  AgentFeedback,
  AgentFeedbackReason,
  AgentFeedbackStatusInput,
  AgentFeedbackSubmitInput,
  AgentFeedbackSummary,
} from '@vben/contracts';

import type { AuthUser } from '../../../common/current-user.decorator';
import type { AgentFeedbackFilter } from './agent-feedback.types';

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  And,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';

import { DataScopeService } from '../../data-scope/data-scope.service';
import { AgentFeedbackEntity } from '../entities/agent-feedback.entity';
import { AgentMessageEntity } from '../entities/agent-message.entity';
import { AgentRunEntity } from '../entities/agent-run.entity';
import { AgentTraceService } from '../trace/trace.service';

/** 单条问题快照上限，避免把整段长上下文写进反馈表 */
const MAX_QUESTION_CHARS = 4000;
/** 单条回答快照上限，保留足够定位问题的上下文 */
const MAX_ANSWER_CHARS = 20_000;

/**
 * 运行反馈服务。
 *
 * 反馈以 run 为唯一键：用户可在同一条回答上改评分或补充备注，运营侧
 * 按数据范围查看并推进 `open → resolved / dismissed`。问题和回答在提交时
 * 固化，避免后续消息变化后无法复盘当时上下文。
 */
@Injectable()
export class AgentFeedbackService {
  constructor(
    @InjectRepository(AgentFeedbackEntity)
    private readonly feedback: Repository<AgentFeedbackEntity>,
    @InjectRepository(AgentRunEntity)
    private readonly runs: Repository<AgentRunEntity>,
    @InjectRepository(AgentMessageEntity)
    private readonly messages: Repository<AgentMessageEntity>,
    private readonly trace: AgentTraceService,
    private readonly dataScope: DataScopeService,
  ) {}

  /**
   * 按数据范围分页查询反馈。
   *
   * @param user 当前用户
   * @param filter 筛选与分页
   */
  async list(
    user: AuthUser,
    filter: AgentFeedbackFilter,
  ): Promise<{ items: AgentFeedback[]; total: number }> {
    const qb = await this.buildQuery(user, filter);
    qb.orderBy('feedback.createdAt', 'DESC')
      .skip(((filter.page ?? 1) - 1) * (filter.pageSize ?? 20))
      .take(filter.pageSize ?? 20);
    const [rows, total] = await qb.getManyAndCount();
    return { items: rows.map((row) => toDto(row)), total };
  }

  /**
   * 提交或更新当前用户对一条 run 的反馈。
   *
   * 用户只能评价自己的 run；重复提交按 run 覆盖，并把状态重新打开，
   * 避免「已处理」的旧结论文档掩盖用户后来改的差评。
   *
   * @param user 当前用户
   * @param input 反馈内容
   */
  async submit(
    user: AuthUser,
    input: AgentFeedbackSubmitInput,
  ): Promise<AgentFeedback> {
    const run = await this.runs.findOne({ where: { id: input.runId } });
    if (!run || run.userId !== user.id) {
      throw new NotFoundException('运行记录不存在');
    }

    const question = await this.resolveQuestion(run);
    if (!question) {
      throw new BadRequestException('无法获取本轮问题，暂时不能反馈');
    }
    const answer = await this.resolveAnswer(run);

    const existing = await this.feedback.findOne({
      where: { runId: run.id },
    });
    const entity =
      existing ??
      this.feedback.create({
        agentKey: run.agentKey,
        agentVersion: run.agentVersion,
        deptId: user.deptId ?? null,
        question,
        rating: input.rating,
        runId: run.id,
        sessionId: run.sessionId,
        status: 'open',
        userId: user.id,
        userName: user.name || user.username,
      });

    const comment = input.comment?.trim() ?? '';
    const reasonCode =
      input.rating === 'down' ? (input.reasonCode ?? 'other') : null;

    Object.assign(entity, {
      agentKey: run.agentKey,
      agentVersion: run.agentVersion,
      answer,
      comment: comment ? truncate(comment, 2000) : null,
      deptId: user.deptId ?? entity.deptId ?? null,
      question,
      rating: input.rating,
      reasonCode,
      status: 'open',
      userId: user.id,
      userName: user.name || user.username,
    });
    // 重新提交视为重新打开，清掉上一位处理人的结论
    entity.handledAt = null;
    entity.handledBy = null;
    entity.handledByName = null;

    return toDto(await this.feedback.save(entity));
  }

  /**
   * 反馈汇总：好评率、待处理负反馈与原因分布。
   *
   * @param user 当前用户
   * @param filter 筛选条件（不含分页）
   */
  async summary(
    user: AuthUser,
    filter: Omit<AgentFeedbackFilter, 'page' | 'pageSize'>,
  ): Promise<AgentFeedbackSummary> {
    const base = await this.buildQuery(user, filter);
    const total = await base.clone().getCount();
    const up = await base
      .clone()
      .andWhere('feedback.rating = :upRating', { upRating: 'up' })
      .getCount();
    const down = await base
      .clone()
      .andWhere('feedback.rating = :downRating', { downRating: 'down' })
      .getCount();
    const open = await base
      .clone()
      .andWhere('feedback.rating = :downRating', { downRating: 'down' })
      .andWhere('feedback.status = :openStatus', { openStatus: 'open' })
      .getCount();

    const reasons = await base
      .clone()
      .select('feedback.reasonCode', 'reasonCode')
      .addSelect('COUNT(*)', 'count')
      .andWhere('feedback.rating = :downRating', { downRating: 'down' })
      .andWhere('feedback.reasonCode IS NOT NULL')
      .groupBy('feedback.reasonCode')
      .orderBy('count', 'DESC')
      .getRawMany<{ count: string; reasonCode: string }>();

    const answered = up + down;
    return {
      byReason: reasons.map((item) => ({
        count: Number(item.count),
        reasonCode: item.reasonCode as AgentFeedbackReason,
      })),
      down,
      open,
      total,
      up,
      upRate: answered === 0 ? null : up / answered,
    };
  }

  /**
   * 更新反馈处理状态；操作人必须能访问提交人所在数据范围。
   *
   * @param user 当前操作人
   * @param id 反馈主键
   * @param input 目标状态
   */
  async updateStatus(
    user: AuthUser,
    id: string,
    input: AgentFeedbackStatusInput,
  ): Promise<AgentFeedback> {
    const found = await this.feedback.findOne({ where: { id } });
    if (!found) throw new NotFoundException('反馈不存在');

    const scope = await this.dataScope.resolve(user);
    if (
      !this.dataScope.canAccessUser(scope, {
        deptId: found.deptId,
        id: found.userId,
      })
    ) {
      throw new ForbiddenException('无权处理该反馈');
    }

    found.status = input.status;
    if (input.status === 'open') {
      found.handledAt = null;
      found.handledBy = null;
      found.handledByName = null;
    } else {
      found.handledAt = new Date();
      found.handledBy = user.id;
      found.handledByName = user.name || user.username;
    }
    return toDto(await this.feedback.save(found));
  }

  /**
   * 构造带数据范围与筛选条件的查询。
   *
   * @param user 当前用户
   * @param filter 筛选条件
   */
  private async buildQuery(
    user: AuthUser,
    filter: Omit<AgentFeedbackFilter, 'page' | 'pageSize'>,
  ): Promise<SelectQueryBuilder<AgentFeedbackEntity>> {
    const scope = await this.dataScope.resolve(user);
    const qb = this.feedback.createQueryBuilder('feedback');

    if (!scope.all) {
      if (scope.selfOnly) {
        qb.andWhere('feedback.userId = :scopeUserId', {
          scopeUserId: scope.userId,
        });
      } else if (scope.deptIds.length > 0) {
        // 部门范围之外始终允许看到自己，与系统用户列表的范围语义一致
        qb.andWhere(
          '(feedback.deptId IN (:...scopeDeptIds) OR feedback.userId = :scopeUserId)',
          {
            scopeDeptIds: scope.deptIds,
            scopeUserId: scope.userId,
          },
        );
      } else {
        qb.andWhere('feedback.userId = :scopeUserId', {
          scopeUserId: scope.userId,
        });
      }
    }

    if (filter.agentKey) {
      qb.andWhere('feedback.agentKey = :agentKey', {
        agentKey: filter.agentKey,
      });
    }
    if (filter.rating) {
      qb.andWhere('feedback.rating = :rating', { rating: filter.rating });
    }
    if (filter.status) {
      qb.andWhere('feedback.status = :status', { status: filter.status });
    }
    if (filter.startTime) {
      qb.andWhere('feedback.createdAt >= :startTime', {
        startTime: new Date(filter.startTime),
      });
    }
    if (filter.endTime) {
      qb.andWhere('feedback.createdAt <= :endTime', {
        endTime: new Date(filter.endTime),
      });
    }
    return qb;
  }

  /**
   * 取本轮回答：run 开始后第一条助手消息，截断到安全长度。
   *
   * @param run 运行记录
   */
  private async resolveAnswer(run: AgentRunEntity): Promise<null | string> {
    const message = await this.messages.findOne({
      order: { createdAt: 'ASC' },
      where: {
        createdAt: And(
          MoreThanOrEqual(new Date(run.createdAt.getTime() - 1000)),
          LessThanOrEqual(run.finishedAt ?? new Date()),
        ),
        role: 'assistant',
        sessionId: run.sessionId,
      },
    });
    const text = message ? textOfParts(message.parts) : '';
    return text ? truncate(text, MAX_ANSWER_CHARS) : null;
  }

  /**
   * 取本轮问题：优先 route span 的原始问题，兜底会话里最近一条用户消息。
   *
   * @param run 运行记录
   */
  private async resolveQuestion(run: AgentRunEntity): Promise<null | string> {
    const fromSpan = await this.trace.routeQuestion(run.id);
    if (fromSpan) return truncate(fromSpan, MAX_QUESTION_CHARS);

    const message = await this.messages.findOne({
      order: { createdAt: 'DESC' },
      where: {
        createdAt: LessThanOrEqual(run.finishedAt ?? new Date()),
        role: 'user',
        sessionId: run.sessionId,
      },
    });
    const text = message ? textOfParts(message.parts) : '';
    return text ? truncate(text, MAX_QUESTION_CHARS) : null;
  }
}

/** 实体转契约对象 */
function toDto(row: AgentFeedbackEntity): AgentFeedback {
  return {
    agentKey: row.agentKey,
    agentVersion: row.agentVersion,
    answer: row.answer,
    comment: row.comment,
    createTime: row.createdAt.toISOString(),
    handledAt: row.handledAt ? row.handledAt.toISOString() : null,
    handledByName: row.handledByName,
    id: row.id,
    question: row.question,
    rating: row.rating,
    reasonCode: row.reasonCode as AgentFeedbackReason | null,
    runId: row.runId,
    sessionId: row.sessionId,
    status: row.status,
    updateTime: row.updatedAt.toISOString(),
    userId: row.userId,
    userName: row.userName,
  };
}

/** 拼接文本 parts，忽略工具结果与 artifact */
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

/** 截断到指定字符数，超长加省略标记 */
function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}
