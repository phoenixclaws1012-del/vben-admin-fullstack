import { DashboardService } from './dashboard.service';

/** 构造一条会话记录，只填测试关心的字段 */
function session(userId: string, username: string) {
  return { userId, username };
}

describe('dashboard service', () => {
  let config: { get: jest.Mock };
  let dataSource: {
    driver: { escapeQueryWithParameters: jest.Mock };
    query: jest.Mock;
  };
  let dataScope: { applyUserQuery: jest.Mock; resolve: jest.Mock };
  let notices: { myList: jest.Mock };
  let redis: {
    get: jest.Mock;
    getJson: jest.Mock;
    setJson: jest.Mock;
  };
  let sessions: { list: jest.Mock };
  let userQb: Record<string, jest.Mock>;
  let users: { createQueryBuilder: jest.Mock; findOne: jest.Mock };
  let service: DashboardService;

  const user = {
    id: 'u1',
    name: 'Vben',
    roles: ['super'],
    username: 'vben',
  };

  /** 按 Promise.all 的构造顺序依次返回查询结果 */
  function queueRows(...rows: unknown[][]) {
    for (const row of rows) {
      dataSource.query.mockResolvedValueOnce(row);
    }
  }

  beforeEach(() => {
    config = {
      get: jest.fn((key: string, fallback?: unknown) =>
        key === 'APP_TIMEZONE' ? 'Asia/Shanghai' : fallback,
      ),
    };
    dataSource = {
      driver: {
        // 保留占位符原样，方便断言 SQL 片段与参数
        escapeQueryWithParameters: jest.fn(
          (sql: string, params: Record<string, unknown>) => [sql, params],
        ),
      },
      query: jest.fn(),
    };
    dataScope = {
      applyUserQuery: jest.fn().mockReturnValue(true),
      resolve: jest.fn().mockResolvedValue({
        all: true,
        deptIds: [],
        selfOnly: false,
        userId: 'u1',
      }),
    };
    notices = { myList: jest.fn().mockResolvedValue({ items: [], unread: 0 }) };
    redis = {
      get: jest.fn().mockResolvedValue(null),
      getJson: jest.fn().mockResolvedValue(null),
      setJson: jest.fn().mockResolvedValue(undefined),
    };
    sessions = { list: jest.fn().mockResolvedValue([]) };
    userQb = {
      addSelect: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
      getRawOne: jest.fn().mockResolvedValue({ today: '0', total: '0' }),
      select: jest.fn().mockReturnThis(),
      setParameter: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
    };
    users = {
      createQueryBuilder: jest.fn(() => userQb),
      findOne: jest.fn(),
    };

    service = new DashboardService(
      config as any,
      dataSource as any,
      dataScope as any,
      notices as any,
      redis as any,
      sessions as any,
      users as any,
    );
  });

  it('工作台只统计本人数据，并按用户时区格式化登录时间', async () => {
    redis.get.mockResolvedValue('Asia/Tokyo');
    notices.myList.mockResolvedValue({
      items: [
        {
          content: '<p>正文</p>',
          id: 'n1',
          publishedAt: '2026-12-09 10:00:00',
          title: '系统维护通知',
          type: 'notice',
        },
      ],
      unread: 2,
    });
    sessions.list.mockResolvedValue([
      session('u1', 'vben'),
      session('u2', 'admin'),
    ]);
    queueRows(
      [{ failed: 1, total: 3 }],
      [{ total: 7 }],
      [
        {
          browser: 'Chrome',
          create_time: new Date('2026-12-09T20:00:00Z'),
          id: 'l1',
          ip: '1.2.3.4',
          message: '登录成功',
          os: 'macOS',
          status: 1,
        },
      ],
      [{ date: '2026-12-09', logins: 3, operations: 7 }],
    );

    const result = await service.mine(user);

    expect(result.kpi).toEqual({
      loginsToday: 3,
      operationsToday: 7,
      // 只算当前用户自己的会话
      sessions: 1,
      unreadNotices: 2,
    });
    expect(result.notices).toHaveLength(1);
    expect(result.notices[0]).toMatchObject({
      id: 'n1',
      title: '系统维护通知',
    });
    // UTC 20:00 在东九区是次日 05:00，验证没有按 UTC 或默认时区输出
    expect(result.recentLogins[0]?.loginTime).toBe('2026-12-10 05:00:00');
    expect(result.trend).toEqual([
      { date: '2026-12-09', logins: 3, operations: 7 },
    ]);
    // 工作台不进缓存
    expect(redis.setJson).not.toHaveBeenCalled();
    // 所有统计 SQL 都带时区参数，避免“今日”按 UTC 跨天
    expect(dataSource.driver.escapeQueryWithParameters).toHaveBeenCalledWith(
      expect.stringContaining('AT TIME ZONE :tz'),
      expect.objectContaining({ tz: 'Asia/Tokyo' }),
      {},
    );
  });

  it('时区缓存值非法时回退到 APP_TIMEZONE', async () => {
    redis.get.mockResolvedValue('Mars/Olympus');
    queueRows([], [], [], []);

    await service.mine(user);

    expect(dataSource.driver.escapeQueryWithParameters).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ tz: 'Asia/Shanghai' }),
      {},
    );
  });

  it('概况命中缓存时直接返回，不再查库', async () => {
    const cached = {
      collectedAt: '2026-12-09 17:00:00',
      kpi: {
        failedLoginsToday: 0,
        failedOperationsToday: 0,
        loginsToday: 1,
        newUsersToday: 0,
        onlineSessions: 1,
        onlineUsers: 1,
        operationsToday: 0,
        totalUsers: 9,
      },
      browsers: [],
      modules: [],
      recentOperations: [],
      trend: [],
    };
    redis.getJson.mockResolvedValue(cached);
    dataScope.resolve.mockResolvedValue({
      all: true,
      deptIds: [],
      selfOnly: false,
      userId: 'u1',
    });

    const result = await service.overview(user);

    expect(result).toBe(cached);
    expect(dataSource.query).not.toHaveBeenCalled();
    expect(users.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('概况按数据范围过滤日志、会话，并写入 60 秒缓存', async () => {
    dataScope.resolve.mockResolvedValue({
      all: false,
      deptIds: ['d1'],
      selfOnly: false,
      userId: 'u1',
    });
    userQb.getRawMany.mockResolvedValue([
      { username: 'alice' },
      { username: 'bob' },
    ]);
    userQb.getRawOne.mockResolvedValue({ today: '2', total: '12' });
    sessions.list.mockResolvedValue([
      session('u1', 'alice'),
      session('u1', 'alice'),
      session('u3', 'carol'),
    ]);
    queueRows(
      [{ failed: 2, total: 5 }],
      [{ failed: 1, total: 9 }],
      [{ date: '2026-12-09', logins: 5, operations: 9 }],
      [{ name: 'Chrome', value: 3 }],
      [{ name: 'user', value: 4 }],
      [
        {
          action: 'create',
          create_time: new Date('2026-12-09T01:00:00Z'),
          id: 'log1',
          ip: '1.1.1.1',
          module: 'user',
          name: 'Alice',
          status: 1,
          username: 'alice',
        },
      ],
    );

    const result = await service.overview(user);

    expect(result.kpi).toEqual({
      failedLoginsToday: 2,
      failedOperationsToday: 1,
      loginsToday: 5,
      newUsersToday: 2,
      // 同一账号两条会话算两个会话、一个在线用户
      onlineSessions: 2,
      onlineUsers: 1,
      operationsToday: 9,
      totalUsers: 12,
    });
    expect(result.recentOperations[0]?.createTime).toBe('2026-12-09 09:00:00');
    // 非全局范围必须带账号过滤，且把可见账号传给 SQL
    expect(dataSource.driver.escapeQueryWithParameters).toHaveBeenCalledWith(
      expect.stringContaining('username = ANY(:scopeUsernames)'),
      expect.objectContaining({
        scopeUsernames: ['alice', 'bob'],
        tz: 'Asia/Shanghai',
      }),
      {},
    );
    expect(dataScope.applyUserQuery).toHaveBeenCalled();
    expect(redis.setJson).toHaveBeenCalledWith(
      expect.stringMatching(/^dashboard:overview:dept:[0-9a-f]{12}$/),
      result,
      60,
    );
  });

  it('全部数据范围不加账号过滤，缓存键为 all', async () => {
    dataScope.resolve.mockResolvedValue({
      all: true,
      deptIds: [],
      selfOnly: false,
      userId: 'u1',
    });
    sessions.list.mockResolvedValue([
      session('u1', 'vben'),
      session('u2', 'admin'),
    ]);
    queueRows([], [], [], [], [], []);

    const result = await service.overview(user);

    expect(result.kpi.onlineSessions).toBe(2);
    expect(result.kpi.onlineUsers).toBe(2);
    expect(
      dataSource.driver.escapeQueryWithParameters,
    ).not.toHaveBeenCalledWith(
      expect.stringContaining('ANY(:scopeUsernames)'),
      expect.anything(),
      expect.anything(),
    );
    expect(redis.setJson).toHaveBeenCalledWith(
      'dashboard:overview:all',
      result,
      60,
    );
  });

  it('部门范围为空的用户看不到任何统计数据', async () => {
    dataScope.resolve.mockResolvedValue({
      all: false,
      deptIds: [],
      selfOnly: false,
      userId: 'u1',
    });
    sessions.list.mockResolvedValue([session('u2', 'admin')]);
    queueRows([], [], [], [], [], []);

    const result = await service.overview(user);

    expect(result.kpi.onlineSessions).toBe(0);
    expect(result.kpi.totalUsers).toBe(0);
    // 空部门集合不再回表查账号，直接用空数组过滤
    expect(userQb.getRawMany).not.toHaveBeenCalled();
    expect(dataSource.driver.escapeQueryWithParameters).toHaveBeenCalledWith(
      expect.stringContaining('ANY(:scopeUsernames)'),
      expect.objectContaining({ scopeUsernames: [] }),
      {},
    );
  });
});
