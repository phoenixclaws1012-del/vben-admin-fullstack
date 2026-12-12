import type { AuthUser } from '../../../common/current-user.decorator';

import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { AgentFeedbackService } from './agent-feedback.service';

/** 造一个当前用户 */
const user: AuthUser = {
  deptId: 'dept-1',
  id: 'user-1',
  name: '张三',
  roles: ['admin'],
  username: 'zhangsan',
};

/** 造一条运行记录 */
const run = {
  agentKey: 'statistics',
  agentVersion: 3,
  createdAt: new Date('2026-12-12T10:00:00.000Z'),
  id: 'run-1',
  sessionId: 'session-1',
  userId: 'user-1',
};

/** 造一条消息 */
function message(role: 'assistant' | 'user', text: string) {
  return {
    createdAt: new Date('2026-12-12T10:00:01.000Z'),
    parts: [{ text, type: 'text' }],
    role,
  };
}

describe('agentFeedbackService', () => {
  let feedback: {
    create: jest.Mock;
    createQueryBuilder: jest.Mock;
    findOne: jest.Mock;
    save: jest.Mock;
  };
  let messages: { findOne: jest.Mock };
  let runs: { findOne: jest.Mock };
  let trace: { routeQuestion: jest.Mock };
  let dataScope: { canAccessUser: jest.Mock; resolve: jest.Mock };
  let queryBuilder: {
    andWhere: jest.Mock;
    clone: jest.Mock;
    getCount: jest.Mock;
    getManyAndCount: jest.Mock;
    getRawMany: jest.Mock;
    groupBy: jest.Mock;
    orderBy: jest.Mock;
    select: jest.Mock;
    skip: jest.Mock;
    take: jest.Mock;
    addSelect: jest.Mock;
  };
  let service: AgentFeedbackService;

  beforeEach(() => {
    feedback = {
      create: jest.fn((row: unknown) => row),
      createQueryBuilder: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(async (row: Record<string, unknown>) => ({
        ...row,
        createdAt: row.createdAt ?? new Date('2026-12-12T10:00:00.000Z'),
        updatedAt: new Date('2026-12-12T10:00:00.000Z'),
      })),
    };
    messages = { findOne: jest.fn() };
    runs = { findOne: jest.fn(async () => run) };
    trace = { routeQuestion: jest.fn(async () => '本月新增用户数') };
    dataScope = {
      canAccessUser: jest.fn(() => true),
      resolve: jest.fn(async () => ({
        all: true,
        deptIds: [],
        selfOnly: false,
        userId: user.id,
      })),
    };

    queryBuilder = {
      addSelect: jest.fn(() => queryBuilder),
      andWhere: jest.fn(() => queryBuilder),
      clone: jest.fn(() => queryBuilder),
      getCount: jest.fn(async () => 0),
      getManyAndCount: jest.fn(async () => [[], 0]),
      getRawMany: jest.fn(async () => []),
      groupBy: jest.fn(() => queryBuilder),
      orderBy: jest.fn(() => queryBuilder),
      select: jest.fn(() => queryBuilder),
      skip: jest.fn(() => queryBuilder),
      take: jest.fn(() => queryBuilder),
    };
    feedback.createQueryBuilder.mockReturnValue(queryBuilder);

    service = new AgentFeedbackService(
      feedback as never,
      runs as never,
      messages as never,
      trace as never,
      dataScope as never,
    );
  });

  it('提交自己的 run：固化问题与回答，差评原因缺省为 other', async () => {
    messages.findOne.mockResolvedValue(message('assistant', '本月新增 12 人'));
    feedback.findOne.mockResolvedValue(null);

    const result = await service.submit(user, {
      comment: '数字不对',
      rating: 'down',
      runId: 'run-1',
    });

    expect(result.agentKey).toBe('statistics');
    expect(result.question).toBe('本月新增用户数');
    expect(result.answer).toBe('本月新增 12 人');
    expect(result.reasonCode).toBe('other');
    expect(result.status).toBe('open');
    expect(result.userName).toBe('张三');
    expect(result.comment).toBe('数字不对');
  });

  it('不能评价他人的 run', async () => {
    runs.findOne.mockResolvedValue({ ...run, userId: 'user-2' });

    const error = await service
      .submit(user, { rating: 'up', runId: 'run-1' })
      .catch((error_) => error_);

    expect(error).toBeInstanceOf(NotFoundException);
  });

  it('重复提交会覆盖并重新打开已处理反馈', async () => {
    feedback.findOne.mockResolvedValue({
      ...run,
      answer: '旧回答',
      createdAt: new Date('2026-12-12T10:00:00.000Z'),
      handledAt: new Date('2026-12-12T11:00:00.000Z'),
      handledBy: 'admin-1',
      handledByName: '管理员',
      id: 'feedback-1',
      question: '旧问题',
      rating: 'up',
      status: 'resolved',
      updatedAt: new Date('2026-12-12T11:00:00.000Z'),
      userName: '张三',
    });
    messages.findOne.mockResolvedValue(message('assistant', '新回答'));

    const result = await service.submit(user, {
      rating: 'up',
      runId: 'run-1',
    });

    expect(result.status).toBe('open');
    expect(result.handledAt).toBeNull();
    expect(result.handledByName).toBeNull();
    expect(result.answer).toBe('新回答');
  });

  it('列表按数据范围过滤并返回分页', async () => {
    dataScope.resolve.mockResolvedValue({
      all: false,
      deptIds: ['dept-1'],
      selfOnly: false,
      userId: user.id,
    });
    queryBuilder.getManyAndCount.mockResolvedValue([
      [
        {
          agentKey: 'statistics',
          agentVersion: 1,
          answer: 'a',
          comment: null,
          createdAt: new Date('2026-12-12T10:00:00.000Z'),
          deptId: 'dept-1',
          handledAt: null,
          handledByName: null,
          id: 'f1',
          question: 'q',
          rating: 'down',
          reasonCode: 'wrong_answer',
          runId: 'run-1',
          sessionId: 'session-1',
          status: 'open',
          updatedAt: new Date('2026-12-12T10:00:00.000Z'),
          userId: 'user-1',
          userName: '张三',
        },
      ],
      1,
    ]);

    const result = await service.list(user, { rating: 'down' });

    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      '(feedback.deptId IN (:...scopeDeptIds) OR feedback.userId = :scopeUserId)',
      { scopeDeptIds: ['dept-1'], scopeUserId: user.id },
    );
    expect(queryBuilder.andWhere).toHaveBeenCalledWith(
      'feedback.rating = :rating',
      { rating: 'down' },
    );
    expect(result.total).toBe(1);
    expect(result.items[0]?.runId).toBe('run-1');
  });

  it('汇总计算好评率与待处理负反馈', async () => {
    queryBuilder.getCount
      .mockResolvedValueOnce(10)
      .mockResolvedValueOnce(7)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(2);
    queryBuilder.getRawMany.mockResolvedValue([
      { count: '2', reasonCode: 'wrong_answer' },
      { count: '1', reasonCode: 'too_slow' },
    ]);

    const result = await service.summary(user, {});

    expect(result).toEqual({
      byReason: [
        { count: 2, reasonCode: 'wrong_answer' },
        { count: 1, reasonCode: 'too_slow' },
      ],
      down: 3,
      open: 2,
      total: 10,
      up: 7,
      upRate: 0.7,
    });
  });

  it('处理反馈时校验数据范围', async () => {
    feedback.findOne.mockResolvedValue({
      createdAt: new Date(),
      deptId: 'dept-2',
      id: 'f1',
      status: 'open',
      updatedAt: new Date(),
      userId: 'user-2',
    });
    dataScope.canAccessUser.mockReturnValue(false);

    const error = await service
      .updateStatus(user, 'f1', { status: 'resolved' })
      .catch((error_) => error_);

    expect(error).toBeInstanceOf(ForbiddenException);
  });
});
