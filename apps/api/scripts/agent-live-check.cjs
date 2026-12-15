/**
 * 真实链路检查：用编译产物（tsc 保留装饰器元数据）跑应用 DI + 库里配置的模型，
 * 不经过 HTTP 与鉴权。tsx/esbuild 不产出 emitDecoratorMetadata，所以必须走 dist。
 *
 * 跑法：`pnpm -F @vben/api build && node scripts/agent-live-check.cjs "本月新增用户有多少"`
 */
/* oxlint-disable no-console, typescript/no-require-imports, typescript/no-var-requires */
// 必须用 CommonJS 跑 dist：ESM/tsx 不产出装饰器元数据，Nest DI 会拿不到构造参数类型。
const { NestFactory } = require('@nestjs/core');
const { DataSource } = require('typeorm');

const { AppModule } = require('../dist/app.module');
const { AgentChatService } = require('../dist/modules/agent/chat/chat.service');

const QUESTION = process.argv[2] ?? '本月新增用户有多少';
const SESSION_ID = process.argv[3];

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const chat = app.get(AgentChatService);
    const dataSource = app.get(DataSource);
    const rows = await dataSource.query(
      `select id, username, name, roles, dept_id as "deptId" from sys_user where username = 'admin' limit 1`,
    );
    const user = rows[0];
    if (!user) throw new Error('找不到 admin 账号');

    const abort = new AbortController();
    setTimeout(() => abort.abort(), 90_000);

    const startedAt = Date.now();
    const result = await chat.stream(
      { ...user, roles: user.roles ?? ['admin'] },
      {
        messages: [
          {
            id: 'live-m1',
            parts: [{ text: QUESTION, type: 'text' }],
            role: 'user',
          },
        ],
        sessionId: SESSION_ID,
        trigger: 'submit-message',
      },
      abort.signal,
    );

    const reader = result.stream.getReader();
    let text = '';
    let metadata = null;
    const events = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      events.push(value.type);
      if (value.type === 'text-delta' && value.delta) text += value.delta;
      if (value.type === 'finish') metadata = value.messageMetadata ?? null;
    }

    console.log('question   :', QUESTION);
    console.log('agent      :', result.agentKey, result.agentName);
    console.log('events     :', events.join(' → '));
    console.log('answer     :', text.trim());
    console.log('metadata   :', JSON.stringify(metadata));
    console.log('elapsed    :', `${Date.now() - startedAt}ms`);
    console.log('session    :', result.sessionId);
    console.log('run        :', result.runId);

    const ok =
      result.agentKey === 'statistics' && text.trim().length > 0 && !!metadata;
    console.log(ok ? 'LIVE OK' : 'LIVE FAILED');
    process.exitCode = ok ? 0 : 1;
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error('LIVE ERROR', error);
  process.exitCode = 1;
});
