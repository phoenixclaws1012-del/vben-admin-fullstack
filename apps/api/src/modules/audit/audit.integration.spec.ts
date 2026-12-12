import type { AuditContext } from './audit-context';

import { DataSource, Repository } from 'typeorm';

import { AUDIT_ACTION, AUDIT_RESOURCE } from './audit-actions';
import { AgentAuditService } from './audit.service';
import { AgentAuditEntity } from './entities/audit.entity';

import 'dotenv/config';

const TEST_REQUEST_ID = 'audit-integration-smoke';

const TEST_CONTEXT: AuditContext = {
  actorId: 'u-integration-test',
  actorName: 'vben',
  ip: '127.0.0.1',
  requestId: TEST_REQUEST_ID,
};

describe('审计记录真实落库（本地库）', () => {
  let dataSource: DataSource | null = null;
  let dbAvailable = false;
  let repo: Repository<AgentAuditEntity>;

  beforeAll(async () => {
    try {
      dataSource = new DataSource({
        database: process.env.DB_NAME ?? 'vben_admin',
        entities: [AgentAuditEntity],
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
      repo = dataSource.getRepository(AgentAuditEntity);
      dbAvailable = true;
    } catch {
      dbAvailable = false;
    }
  });

  afterAll(async () => {
    await dataSource?.destroy();
  });

  it('record() 不显式给 id：插入后行 id 非空且为合法 uuid，库里确有该行', async () => {
    if (!dbAvailable) return;

    const service = new AgentAuditService(repo);
    await service.record({
      action: AUDIT_ACTION.MetricTest,
      after: { rowCount: 1 },
      context: TEST_CONTEXT,
      resourceKey: 'failed_logins',
      resourceType: AUDIT_RESOURCE.Metric,
    });

    const row = await repo.findOne({
      where: { requestId: TEST_REQUEST_ID },
    });
    expect(row).not.toBeNull();
    if (!row) return;

    expect(row.id).toBeTruthy();
    expect(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        row.id,
      ),
    ).toBe(true);
    expect(row.action).toBe(AUDIT_ACTION.MetricTest);
    expect(row.resourceKey).toBe('failed_logins');

    // 清理：只删本用例产生的行
    await repo.delete(row.id);
  });
});
