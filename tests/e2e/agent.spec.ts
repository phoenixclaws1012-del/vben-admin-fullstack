import { expect, test } from 'playwright/test';

/**
 * Agent 配置与运行 API E2E。
 *
 * 覆盖：发布门槛（golden set 通过率不足 422）、删除全部版本的下线前置校验、
 * 只读工具试运行、interactive 工具试运行拦截、运行导出鉴权与 CSV、缺删除权限 403。
 *
 * 造数均在用例内自清理，不长期污染本地库；super 用 `vben`，缺权限用例用 `admin`。
 */

const SUPER_USER = process.env.E2E_USERNAME ?? 'vben';
const SUPER_PASSWORD = process.env.E2E_PASSWORD ?? '123456';
const ADMIN_USER = 'admin';
const ADMIN_PASSWORD = '123456';

const CHAT_MODEL = 'zai-org-glm-5.3-flash';

async function login(
  request: import('playwright/test').APIRequestContext,
  username: string,
  password: string,
) {
  const response = await request.post('/api/auth/login', {
    data: { password, username },
  });
  expect(response.ok(), '登录应成功').toBeTruthy();
  const body = await response.json();
  return body.data.accessToken as string;
}

/** 新建一条临时草稿定义，返回落库后的定义行 */
async function createDefinition(
  request: import('playwright/test').APIRequestContext,
  token: string,
  key: string,
) {
  const response = await request.post('/api/agent/definition', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      description: 'E2E 临时定义，用例结束后清理',
      key,
      maxSteps: 5,
      model: CHAT_MODEL,
      name: `E2E ${key}`,
      routingKeywords: [],
      systemPrompt: 'E2E 临时提示词',
      tools: [],
    },
  });
  expect(response.ok(), `创建定义 ${key} 应成功`).toBeTruthy();
  const body = await response.json();
  return body.data as { id: string; key: string };
}

/** 按 key 取工具 id */
async function findToolId(
  request: import('playwright/test').APIRequestContext,
  token: string,
  toolKey: string,
) {
  const response = await request.get('/api/agent/tool/list', {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.ok()).toBeTruthy();
  const toolsBody = await response.json();
  const tools = toolsBody.data as Array<{
    id: string;
    key: string;
    kind: string;
  }>;
  const tool = tools.find((item) => item.key === toolKey);
  expect(tool, `工具 ${toolKey} 应存在`).toBeTruthy();
  return tool ? tool.id : '';
}

test('发布门槛：启用用例通过率不足时返回 422', async ({ request }) => {
  const token = await login(request, SUPER_USER, SUPER_PASSWORD);
  const suffix = Date.now().toString(36);
  const key = `e2e-gate-${suffix}`;
  let caseId = '';
  let definitionId = '';

  try {
    const definition = await createDefinition(request, token, key);
    definitionId = definition.id;

    const caseRes = await request.post('/api/agent/eval/case', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        agentKey: key,
        enabled: true,
        expected: ['new_users'],
        input: '星系光谱红移与宇宙膨胀曲率测量',
        tags: [],
      },
    });
    expect(caseRes.ok()).toBeTruthy();
    const caseBody = await caseRes.json();
    caseId = caseBody.data.id;

    const publish = await request.post(
      `/api/agent/definition/${definition.id}/publish`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    expect(publish.status()).toBe(422);
    const body = await publish.json();
    expect(body.message).toContain('golden set 未通过');
  } finally {
    if (caseId) {
      await request.delete(`/api/agent/eval/case/${caseId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    if (definitionId) {
      await request.delete(`/api/agent/definition/${definitionId}/versions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  }
});

test('未下线删除全部版本 422，下线后删除全部版本成功', async ({ request }) => {
  const token = await login(request, SUPER_USER, SUPER_PASSWORD);
  const suffix = Date.now().toString(36);
  const key = `e2e-del-${suffix}`;

  const definition = await createDefinition(request, token, key);

  // 无启用用例，发布门槛跳过
  const publish = await request.post(
    `/api/agent/definition/${definition.id}/publish`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  expect([200, 201]).toContain(publish.status());

  // 仍处于已发布状态：删除全部版本被拦截 422
  const blocked = await request.delete(
    `/api/agent/definition/${definition.id}/versions`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  expect(blocked.status()).toBe(422);
  const blockedBody = await blocked.json();
  expect(blockedBody.message).toContain('还有已发布版本');

  // 先下线，再删除全部版本
  const unpublish = await request.post(
    `/api/agent/definition/${definition.id}/unpublish`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  expect([200, 201]).toContain(unpublish.status());

  const removed = await request.delete(
    `/api/agent/definition/${definition.id}/versions`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  expect(removed.ok()).toBeTruthy();
  const removedBody = await removed.json();
  expect(removedBody.data.key).toBe(key);

  // 兜底清理：若中途失败仍残留定义则删除
  await request.delete(`/api/agent/definition/${definition.id}/versions`, {
    headers: { Authorization: `Bearer ${token}` },
  });
});

test('只读工具试运行返回 2xx 并执行成功', async ({ request }) => {
  const token = await login(request, SUPER_USER, SUPER_PASSWORD);
  const toolId = await findToolId(request, token, 'describe_metric');

  const trial = await request.post(`/api/agent/tool/${toolId}/trial`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { input: { key: 'logins' } },
  });
  expect([200, 201]).toContain(trial.status());
  const body = await trial.json();
  expect(body.data.executed).toBe(true);
  expect(body.data.result).toBeTruthy();
});

test('interactive 工具试运行被拒绝（400，interactive 分支）', async ({
  request,
}) => {
  const token = await login(request, SUPER_USER, SUPER_PASSWORD);
  // 本地工具注册表没有 write 工具；clarify 是 interactive 类型，走同一只读拦截分支
  const toolId = await findToolId(request, token, 'clarify');

  const trial = await request.post(`/api/agent/tool/${toolId}/trial`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { input: {} },
  });
  expect(trial.status()).toBe(400);
  const body = await trial.json();
  expect(body.message).toContain('interactive');
});

test('运行导出：未登录 401，登录后返回 text/csv', async ({ request }) => {
  // 未登录：守卫直接 401
  const anonymous = await request.get('/api/agent/run/export');
  expect(anonymous.status()).toBe(401);

  const token = await login(request, SUPER_USER, SUPER_PASSWORD);
  const exported = await request.get('/api/agent/run/export', {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(exported.ok()).toBeTruthy();
  const contentType = exported.headers()['content-type'] ?? '';
  expect(contentType).toContain('text/csv');
  const text = await exported.text();
  expect(text.replace(/^﻿/, '').split(/\r?\n/)[0]).toBe(
    'runId,sessionId,agentKey,version,status,startedAt,finishedAt,latencyMs,inputTokens,outputTokens,cost,errorCode',
  );
});

test('admin 缺少 Agent:Model:Delete 时删除模型返回 403', async ({
  request,
}) => {
  const adminToken = await login(request, ADMIN_USER, ADMIN_PASSWORD);
  const superToken = await login(request, SUPER_USER, SUPER_PASSWORD);

  // 取一个现有模型 id（删除动作在权限拦截阶段即返回，不触碰库内数据）
  const models = await request.get('/api/agent/model/list', {
    headers: { Authorization: `Bearer ${superToken}` },
  });
  expect(models.ok()).toBeTruthy();
  const modelsBody = await models.json();
  const modelList = modelsBody.data as Array<{ id: string }>;
  expect(modelList.length).toBeGreaterThan(0);

  const denied = await request.delete(`/api/agent/model/${modelList[0].id}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  expect(denied.status()).toBe(403);
  const body = await denied.json();
  expect(body.errorCode).toBe('FORBIDDEN');
});
