import { randomUUID } from 'node:crypto';

import { DataSource, Repository } from 'typeorm';

import { AgentArtifactEntity } from '../entities/agent-artifact.entity';
import { AgentMessageEntity } from '../entities/agent-message.entity';
import { AgentSessionEntity } from '../entities/agent-session.entity';
import { AgentArtifactService } from './artifact.service';

import 'dotenv/config';

/** 集成测试专用用户，只删本用例自建的会话/消息/artifact */
const TEST_USER_ID = '00000000-0000-4000-8000-0000000000aa';

describe('agent artifact 落库与回放（本地库）', () => {
  let dataSource: DataSource | null = null;
  let dbAvailable = false;
  let artifactRepo: Repository<AgentArtifactEntity>;
  let sessionRepo: Repository<AgentSessionEntity>;
  let messageRepo: Repository<AgentMessageEntity>;
  let service: AgentArtifactService;

  beforeAll(async () => {
    try {
      dataSource = new DataSource({
        database: process.env.DB_NAME ?? 'vben_admin',
        entities: [AgentArtifactEntity, AgentMessageEntity, AgentSessionEntity],
        host: process.env.DB_HOST ?? '127.0.0.1',
        logging: false,
        migrations: [],
        password: process.env.DB_PASSWORD ?? 'vben123456',
        port: Number(process.env.DB_PORT ?? 55_432),
        synchronize: false,
        type: 'postgres',
        username: process.env.DB_USER ?? 'vben',
      });
      await dataSource.initialize();
      artifactRepo = dataSource.getRepository(AgentArtifactEntity);
      sessionRepo = dataSource.getRepository(AgentSessionEntity);
      messageRepo = dataSource.getRepository(AgentMessageEntity);
      service = new AgentArtifactService(artifactRepo, sessionRepo, {
        get: (_key: string, fallback: string) => fallback,
      } as never);
      dbAvailable = true;
    } catch {
      dbAvailable = false;
    }
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  it('工具产物迁到最终助手消息后，回放能还原图表/表格且结论文本仍在', async () => {
    if (!dbAvailable) return;

    const session = await sessionRepo.save(
      sessionRepo.create({
        agentKey: 'statistics',
        agentVersion: 1,
        lastActiveAt: new Date(),
        state: {},
        userId: TEST_USER_ID,
      }),
    );
    const assistantMsg = await messageRepo.save(
      messageRepo.create({
        parts: [{ text: '各部门本月新增用户对比见下表', type: 'text' }],
        role: 'assistant',
        sessionId: session.id,
      }),
    );
    const requestId = randomUUID();

    const tableRows = Array.from({ length: 8 }, (_, index) => ({
      dimension: `部门${index + 1}`,
      value: index + 1,
    }));
    await service.save({
      messageId: requestId,
      payload: { columns: ['dimension', 'value'], rows: tableRows, unit: '人' },
      rowCount: tableRows.length,
      sessionId: session.id,
      type: 'table',
    });
    await service.save({
      messageId: requestId,
      payload: {
        categories: ['部门1', '部门2'],
        markType: 'bar',
        measures: ['value'],
        series: [{ data: [3, 5], name: 'value' }],
      },
      rowCount: 2,
      sessionId: session.id,
      type: 'chart',
    });

    // 迁移前：产物挂在运行请求 ID 上
    const before = await artifactRepo.find({ where: { messageId: requestId } });
    expect(before.length).toBe(2);

    await service.migrateToMessage(session.id, requestId, assistantMsg.id);

    // 迁移后：请求 ID 下不再有产物，助手消息 ID 下能读到
    const afterRequest = await artifactRepo.find({
      where: { messageId: requestId },
    });
    expect(afterRequest.length).toBe(0);
    const records = await service.listForMessage(assistantMsg.id);
    expect(records.length).toBe(2);

    const table = records.find((item) => item.type === 'table');
    const chart = records.find((item) => item.type === 'chart');
    expect(table).toBeDefined();
    expect(chart).toBeDefined();
    if (!table || !chart) throw new Error('缺少测试产物');

    const tableDto = service.toReplayArtifact(table);
    expect(tableDto.columns).toEqual(['dimension', 'value']);
    expect(tableDto.preview).toHaveLength(5);
    expect(tableDto.rowCount).toBe(8);

    const chartDto = service.toReplayArtifact(chart);
    expect(chartDto.type).toBe('chart');
    expect(chartDto.categories).toEqual(['部门1', '部门2']);
    expect(chartDto.series).toEqual([{ data: [3, 5], name: 'value' }]);

    // 回放 parts：artifact 插到文本之前，最终文本不丢
    const parts = [...assistantMsg.parts];
    const artifactParts = records.map((record) => ({
      data: service.toReplayArtifact(record),
      type: 'data-artifact',
    }));
    let insertAt = parts.length;
    for (let index = parts.length - 1; index >= 0; index -= 1) {
      if (parts[index]?.type === 'text') {
        insertAt = index;
        break;
      }
    }
    parts.splice(insertAt, 0, ...artifactParts);

    expect(parts.filter((part) => part.type === 'data-artifact')).toHaveLength(
      2,
    );
    const textPart = parts.find((part) => part.type === 'text');
    expect(textPart).toBeDefined();
    expect(String((textPart as { text: string }).text)).toContain(
      '各部门本月新增用户对比',
    );
    // artifact part 必须位于文本 part 之前
    expect(
      parts.findIndex((part) => part.type === 'data-artifact'),
    ).toBeLessThan(parts.findIndex((part) => part.type === 'text'));

    // 清理：只删本用例产生的行
    await artifactRepo.delete({ sessionId: session.id });
    await messageRepo.delete({ sessionId: session.id });
    await sessionRepo.delete(session.id);
  });

  it('历史消息没有 artifact 时回放 parts 原样返回，不报错', async () => {
    if (!dbAvailable) return;

    const session = await sessionRepo.save(
      sessionRepo.create({
        agentKey: 'statistics',
        agentVersion: 1,
        lastActiveAt: new Date(),
        state: {},
        userId: TEST_USER_ID,
      }),
    );
    const message = await messageRepo.save(
      messageRepo.create({
        parts: [{ text: '历史结论', type: 'text' }],
        role: 'assistant',
        sessionId: session.id,
      }),
    );

    const records = await service.listForMessage(message.id);
    expect(records.length).toBe(0);

    await artifactRepo.delete({ sessionId: session.id });
    await messageRepo.delete({ sessionId: session.id });
    await sessionRepo.delete(session.id);
  });
});
