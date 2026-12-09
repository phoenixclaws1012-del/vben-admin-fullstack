import type { APIRequestContext } from 'playwright/test';

import { Buffer } from 'node:buffer';

import { expect, test } from 'playwright/test';

const username = process.env.E2E_USERNAME ?? 'vben';
const password = process.env.E2E_PASSWORD ?? '123456';

let token = '';

test.beforeAll(async ({ request }) => {
  let response;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    response = await request.post('/api/auth/login', {
      data: { password, username },
    });
    if (response.ok()) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  expect(response?.ok()).toBeTruthy();
  const body = await response.json();
  token = body.data.accessToken;
  expect(token).toBeTruthy();
});

test('健康检查', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
});

test('登录日志已记录成功登录', async ({ request }) => {
  const response = await request.get(
    '/api/system/log/login?page=1&pageSize=10',
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.data.total).toBeGreaterThan(0);
  expect(
    body.data.items.some(
      (item: any) => item.username === username && item.status === 1,
    ),
  ).toBeTruthy();
});

/** 轮询任务直到进入终态 */
async function waitTransferTask(
  request: APIRequestContext,
  headers: Record<string, string>,
  taskId: string,
) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const response = await request.get(
      `/api/system/transfer/detail/${taskId}`,
      {
        headers,
      },
    );
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    if (['failed', 'partial', 'success'].includes(body.data.status)) {
      return body.data;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`任务 ${taskId} 未在预期时间内完成`);
}

test('用户列表分页可用', async ({ request }) => {
  const response = await request.get(
    '/api/system/user/list?page=1&pageSize=20',
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.data.items.length).toBeGreaterThan(0);
  expect(body.data.total).toBeGreaterThanOrEqual(body.data.items.length);
});

test('用户导出任务完成后可下载 CSV', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const response = await request.get(
    '/api/system/user/export?page=1&pageSize=5',
    { headers },
  );
  expect(response.ok()).toBeTruthy();
  const queued = await response.json();
  expect(queued.data.status).toBe('pending');
  expect(queued.data.taskId).toBeTruthy();

  const task = await waitTransferTask(request, headers, queued.data.taskId);
  expect(task.status).toBe('success');
  expect(task.total).toBeGreaterThan(0);
  expect(task.hasFile).toBe(true);

  const file = await request.get(`/api/system/transfer/${task.id}/download`, {
    headers,
  });
  expect(file.ok()).toBeTruthy();
  const text = await file.text();
  expect(text.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe(
    '用户ID,登录账号,姓名,性别,状态,部门,角色,岗位,备注,创建时间',
  );
});

test('操作日志导出任务完成后可下载 CSV', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const response = await request.get(
    '/api/system/log/export?page=1&pageSize=5',
    { headers },
  );
  expect(response.ok()).toBeTruthy();
  const queued = await response.json();
  const task = await waitTransferTask(request, headers, queued.data.taskId);
  expect(task.status).toBe('success');

  const file = await request.get(`/api/system/transfer/${task.id}/download`, {
    headers,
  });
  expect(file.ok()).toBeTruthy();
  const text = await file.text();
  expect(text.startsWith('\uFEFF')).toBeTruthy();
  expect(text.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe(
    '操作时间,操作账号,姓名,模块,动作,请求方法,请求路径,IP,IP 归属地,状态,HTTP 状态,耗时(ms),目标ID,错误信息,请求参数',
  );
});

test('登录日志导出任务完成后可下载 CSV', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const response = await request.get(
    '/api/system/log/login/export?page=1&pageSize=5',
    { headers },
  );
  expect(response.ok()).toBeTruthy();
  const queued = await response.json();
  const task = await waitTransferTask(request, headers, queued.data.taskId);
  expect(task.status).toBe('success');

  const file = await request.get(`/api/system/transfer/${task.id}/download`, {
    headers,
  });
  expect(file.ok()).toBeTruthy();
  const text = await file.text();
  expect(text.startsWith('\uFEFF')).toBeTruthy();
  expect(text.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe(
    '登录时间,登录账号,姓名,状态,结果说明,IP,IP 归属地,浏览器,操作系统,User-Agent',
  );
});

test('角色权限对比可用', async ({ request }) => {
  const list = await request.get('/api/system/role/list?page=1&pageSize=20', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await list.json();
  expect(body.data.items.length).toBeGreaterThan(1);
  const [left, right] = body.data.items;
  const response = await request.get(
    `/api/system/role/compare?leftId=${left.id}&rightId=${right.id}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const raw = await response.text();
  expect(response.ok(), raw).toBeTruthy();
  const diff = JSON.parse(raw);
  expect(diff.data.left.id).toBe(left.id);
  expect(Array.isArray(diff.data.added)).toBeTruthy();
});
test('用户操作历史可按目标用户查询', async ({ request }) => {
  const username = `e2e_user_${Date.now()}`;
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/system/user', {
    data: {
      deptId: '11111111-1111-4111-8111-111111111107',
      gender: 1,
      name: 'E2E 历史用户',
      password: 'Abc12345',
      roles: ['user'],
      status: 1,
      username,
    },
    headers,
  });
  expect(created.ok()).toBeTruthy();
  const createdBody = await created.json();
  const user = createdBody.data;

  try {
    const updated = await request.put(`/api/system/user/${user.id}`, {
      data: { name: 'E2E 历史用户（已修改）' },
      headers,
    });
    expect(updated.ok()).toBeTruthy();

    const history = await request.get(
      `/api/system/user/${user.id}/history?page=1&pageSize=10`,
      { headers },
    );
    expect(history.ok()).toBeTruthy();
    const body = await history.json();
    expect(body.data.total).toBeGreaterThanOrEqual(2);
    expect(body.data.items.map((item: any) => item.action)).toEqual(
      expect.arrayContaining(['create', 'update']),
    );
  } finally {
    await request.delete(`/api/system/user/${user.id}`, { headers });
  }
});

test('角色复制生成禁用副本并可删除', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const list = await request.get('/api/system/role/list?page=1&pageSize=20', {
    headers,
  });
  const listBody = await list.json();
  const roles = listBody.data.items;
  const source = roles.find((role: any) => role.code !== 'super');
  expect(source).toBeTruthy();

  const copied = await request.post(`/api/system/role/${source.id}/copy`, {
    headers,
  });
  expect(copied.ok()).toBeTruthy();
  const copiedBody = await copied.json();
  const copy = copiedBody.data;
  expect(copy.code.startsWith(`${source.code}_copy`)).toBeTruthy();
  expect(copy.status).toBe(0);
  expect(copy.permissions).toEqual(source.permissions);

  const removed = await request.delete(`/api/system/role/${copy.id}`, {
    headers,
  });
  expect(removed.ok()).toBeTruthy();
});

test('退出登录写入登录日志', async ({ request }) => {
  const login = await request.post('/api/auth/login', {
    data: { password, username },
  });
  expect(login.ok()).toBeTruthy();
  const loginBody = await login.json();
  const accessToken = loginBody.data.accessToken;

  const logout = await request.post('/api/auth/logout', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  expect(logout.ok()).toBeTruthy();

  // 会话已注销，旧 token 立即失效
  const afterLogout = await request.get('/api/user/info', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  expect(afterLogout.status()).toBe(401);

  const logs = await request.get('/api/system/log/login?page=1&pageSize=10', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await logs.json();
  expect(
    body.data.items.some(
      (item: any) => item.username === username && item.message === '退出登录',
    ),
  ).toBeTruthy();
});

test('刷新令牌写入登录日志', async ({ request }) => {
  const login = await request.post('/api/auth/login', {
    data: { password, username },
  });
  expect(login.ok()).toBeTruthy();
  const loginBody = await login.json();
  const accessToken = loginBody.data.accessToken;

  const refreshed = await request.post('/api/auth/refresh');
  expect(refreshed.ok()).toBeTruthy();

  const logs = await request.get('/api/system/log/login?page=1&pageSize=10', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = await logs.json();
  expect(
    body.data.items.some(
      (item: any) =>
        item.username === username && item.message === '刷新令牌成功',
    ),
  ).toBeTruthy();
});

test('菜单变更影响分析返回受影响角色与用户数', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const list = await request.get('/api/system/menu/list', { headers });
  const listBody = await list.json();
  const flat: any[] = [];
  const walk = (nodes: any[]) => {
    for (const node of nodes) {
      flat.push(node);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(listBody.data);
  const target = flat.find((node) => node.children?.length);
  expect(target).toBeTruthy();

  const response = await request.get(`/api/system/menu/${target.id}/impact`, {
    headers,
  });
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.data.menu.id).toBe(target.id);
  expect(body.data.roles.length).toBeGreaterThan(0);
  expect(body.data.userCount).toBeGreaterThan(0);
  expect(body.data.descendants.length).toBe(target.children.length);
});

test('系统管理菜单按四个目录分组且子菜单路径不变', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const response = await request.get('/api/menu/all', { headers });
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  const system = body.data.find((node: any) => node.name === 'System');
  expect(system).toBeTruthy();

  const groups = system.children.map((node: any) => node.id);
  expect(groups).toEqual(['220', '221', '222', '223']);
  expect(system.children.map((node: any) => node.name)).toEqual([
    'SystemAccess',
    'SystemSettings',
    'SystemNotify',
    'SystemOps',
  ]);

  const byId = new Map<string, any>(
    system.children.map((node: any) => [node.id, node]),
  );
  const access = byId.get('220');
  const notify = byId.get('222');
  const ops = byId.get('223');
  expect(access?.children.map((node: any) => node.path)).toEqual([
    '/system/user',
    '/system/role',
    '/system/menu',
    '/system/dept',
    '/system/post',
  ]);
  expect(notify?.children.map((node: any) => node.id)).toContain('214');
  expect(ops?.children.map((node: any) => node.id)).toContain('207');

  // 页面目录与分组一致，组件路径不再平铺在 /system/<模块>
  const components = [
    ...(access?.children ?? []),
    ...(byId.get('221')?.children ?? []),
    ...(notify?.children ?? []),
    ...(ops?.children ?? []),
  ].map((node: any) => node.component);
  expect(components).toContain('/system/access/user/list');
  expect(components).toContain('/system/settings/dict/list');
  expect(components).toContain('/system/notify/transfer/list');
  expect(components).toContain('/system/ops/monitor/index');
});

test('管理员角色可见四个分组，超管专属菜单不下发', async ({ request }) => {
  const login = await request.post('/api/auth/login', {
    data: { password: '123456', username: 'admin' },
  });
  expect(login.ok()).toBeTruthy();
  const loginBody = await login.json();
  const adminToken = loginBody.data.accessToken;

  const response = await request.get('/api/menu/all', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const body = await response.json();
  const system = body.data.find((node: any) => node.name === 'System');
  expect(system.children.map((node: any) => node.id)).toEqual([
    '220',
    '221',
    '222',
    '223',
  ]);

  const flat: string[] = [];
  const walk = (nodes: any[]) => {
    for (const node of nodes) {
      flat.push(node.id);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(system.children);
  expect(flat).toContain('214');
  expect(flat).toContain('213');
  expect(flat).not.toContain('210');
  expect(flat).not.toContain('211');
});

test('角色数据范围变更写入审计', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const suffix = Date.now();
  const roleCode = `e2e_scope_log_${suffix}`;
  const create = await request.post('/api/system/role', {
    headers,
    data: { code: roleCode, dataScope: 5, name: `E2E 范围审计 ${suffix}` },
  });
  expect(create.ok()).toBeTruthy();
  const created = await create.json();
  const roleId = created.data.id;
  try {
    const update = await request.put(`/api/system/role/${roleId}`, {
      headers,
      data: { dataScope: 4 },
    });
    expect(update.ok()).toBeTruthy();

    const logs = await request.get(`/api/system/role/${roleId}/scope-logs`, {
      headers,
    });
    expect(logs.ok()).toBeTruthy();
    const body = await logs.json();
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data[0].oldScope).toBe(5);
    expect(body.data[0].newScope).toBe(4);
  } finally {
    await request.delete(`/api/system/role/${roleId}`, { headers });
  }
});

test('菜单删除进入回收站并可恢复', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const suffix = Date.now();
  const name = `E2ETrash${suffix}`;
  const create = await request.post('/api/system/menu', {
    headers,
    data: {
      name,
      path: `/e2e-trash-${suffix}`,
      type: 'catalog',
      meta: { order: 9999, title: `回收站测试 ${suffix}` },
    },
  });
  expect(create.ok()).toBeTruthy();
  const created = await create.json();
  const menuId = created.data.id;

  const remove = await request.delete(`/api/system/menu/${menuId}`, {
    headers,
  });
  expect(remove.ok()).toBeTruthy();

  const trash = await request.get('/api/system/menu/trash', { headers });
  const trashBody = await trash.json();
  const record = trashBody.data.find(
    (item: any) => item.rootName === `回收站测试 ${suffix}`,
  );
  expect(record).toBeTruthy();

  const restore = await request.post(
    `/api/system/menu/trash/${record.id}/restore`,
    {
      headers,
    },
  );
  expect(restore.ok()).toBeTruthy();

  const list = await request.get('/api/system/menu/list', { headers });
  const listBody = await list.json();
  const flat: any[] = [];
  const walk = (nodes: any[]) => {
    for (const node of nodes) {
      flat.push(node);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(listBody.data);
  expect(flat.some((node) => node.id === menuId)).toBeTruthy();

  // 再次删除并彻底清理
  await request.delete(`/api/system/menu/${menuId}`, { headers });
  const trashAgain = await request.get('/api/system/menu/trash', { headers });
  const againBody = await trashAgain.json();
  const again = againBody.data.find(
    (item: any) => item.rootName === `回收站测试 ${suffix}`,
  );
  if (again) {
    await request.delete(`/api/system/menu/trash/${again.id}`, { headers });
  }
});

test('公开参数只返回白名单且不含敏感值', async ({ request }) => {
  const response = await request.get('/api/system/config/public');
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.data['ui.table.pageSize']).toBeGreaterThan(0);
  expect(body.data['user.initPassword.value']).toBeUndefined();
  expect(body.data['user.resetPassword.value']).toBeUndefined();
});

test('参数列表对敏感值打码', async ({ request }) => {
  const response = await request.get(
    '/api/system/config/list?page=1&pageSize=50',
    { headers: { Authorization: `Bearer ${token}` } },
  );
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  const secret = body.data.items.find(
    (item: any) => item.configKey === 'user.initPassword.value',
  );
  expect(secret).toBeTruthy();
  expect(secret.configValue).toBe('');
  expect(secret.hasValue).toBe(true);
});

test('参数可新增并删除，内置项不可删除', async ({ request }) => {
  const key = `e2e.demo.flag${Date.now()}`;
  const created = await request.post('/api/system/config', {
    data: {
      category: 'basic',
      configKey: key,
      configValue: 'true',
      isPublic: true,
      valueType: 'boolean',
    },
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(created.ok()).toBeTruthy();
  const createdBody = await created.json();
  expect(createdBody.data.configValue).toBe('true');

  const removed = await request.delete(
    `/api/system/config/${createdBody.data.id}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  expect(removed.ok()).toBeTruthy();

  const list = await request.get('/api/system/config/list?page=1&pageSize=50', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const listBody = await list.json();
  const builtin = listBody.data.items.find(
    (item: any) => item.configKey === 'user.initPassword.value',
  );
  const denied = await request.delete(`/api/system/config/${builtin.id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(denied.status()).toBe(400);
});

test('在线用户可见，强制下线后旧 token 立即失效', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const userList = await request.get(
    '/api/system/user/list?username=jack&page=1&pageSize=20',
    { headers },
  );
  const userBody = await userList.json();
  const users = userBody.data.items;
  expect(users.length).toBeGreaterThan(0);
  // 先清掉 jack 的历史会话，保证下面的登录是唯一会话
  const reset = await request.delete(`/api/system/online/user/${users[0].id}`, {
    headers,
  });
  expect(reset.ok()).toBeTruthy();

  const login = await request.post('/api/auth/login', {
    data: { password: '123456', username: 'jack' },
  });
  expect(login.ok()).toBeTruthy();
  const loginBody = await login.json();
  const jackToken = loginBody.data.accessToken;

  const online = await request.get(
    '/api/system/online/list?username=jack&page=1&pageSize=20',
    { headers },
  );
  const onlineBody = await online.json();
  const sessions = onlineBody.data.items;
  expect(sessions.length).toBe(1);
  expect(sessions[0].username).toBe('jack');
  expect(sessions[0].deptName).toBeTruthy();

  const byDept = await request.get(
    `/api/system/online/list?deptId=${sessions[0].deptId}&page=1&pageSize=20`,
    { headers },
  );
  const byDeptBody = await byDept.json();
  expect(byDeptBody.data.items.length).toBeGreaterThan(0);
  expect(
    byDeptBody.data.items.every(
      (item: { deptId: string }) => item.deptId === sessions[0].deptId,
    ),
  ).toBe(true);

  const kick = await request.delete(`/api/system/online/${sessions[0].sid}`, {
    headers,
  });
  expect(kick.ok()).toBeTruthy();

  const profile = await request.get('/api/user/info', {
    headers: { Authorization: `Bearer ${jackToken}` },
  });
  expect(profile.status()).toBe(401);
});

test('缓存分组可查询，受保护分组拒绝清理', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const groupsRes = await request.get('/api/system/cache/groups', { headers });
  expect(groupsRes.ok()).toBeTruthy();
  const groupsBody = await groupsRes.json();
  const groups = groupsBody.data.groups;
  const keys = groups.map((item: any) => item.key);
  expect(keys).toContain('menu');
  expect(keys).toContain('dict');
  expect(keys).toContain('session');

  const denied = await request.post('/api/system/cache/clear', {
    data: { group: 'dict' },
    headers,
  });
  expect(denied.status()).toBe(400);

  const cleared = await request.post('/api/system/cache/clear', {
    data: { group: 'menu' },
    headers,
  });
  expect(cleared.ok()).toBeTruthy();
  const clearBody = await cleared.json();
  const result = clearBody.data;
  expect(result.group).toBe('menu');
  expect(result.cleared).toBeGreaterThanOrEqual(0);
});

test('服务监控返回 CPU、内存与依赖连通性', async ({ request }) => {
  const response = await request.get('/api/system/monitor/server', {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(response.ok()).toBeTruthy();
  const monitorBody = await response.json();
  const body = monitorBody.data;
  expect(body.cpu.cores).toBeGreaterThan(0);
  expect(body.memory.total).toBeGreaterThan(0);
  expect(body.disk.total).toBeGreaterThan(0);
  expect(body.database.connected).toBe(true);
  expect(body.redis.connected).toBe(true);
  expect(body.csvWorker.enabled).toBe(true);
  expect(body.csvWorker.poolSize).toBeGreaterThan(0);

  const historyResponse = await request.get('/api/system/monitor/history', {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(historyResponse.ok()).toBeTruthy();
  const historyBody = await historyResponse.json();
  expect(Array.isArray(historyBody.data)).toBe(true);
  expect(historyBody.data.length).toBeGreaterThan(0);
  expect(historyBody.data[0].collectedAt).toBeTruthy();
  expect(historyBody.data[0].cpuPercent).toBeGreaterThanOrEqual(0);
  expect(historyBody.data[0].memoryPercent).toBeGreaterThan(0);
});

test('通知可创建、发布、已读、撤回并删除', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post('/api/system/notice', {
    data: {
      content: 'E2E 通知正文，用于验证发布与已读流程。',
      title: 'E2E 通知测试',
      type: 1,
    },
    headers,
  });
  expect(created.ok()).toBeTruthy();
  const createdBody = await created.json();
  const noticeId = createdBody.data.id as string;
  expect(noticeId).toBeTruthy();

  const published = await request.post(
    `/api/system/notice/${noticeId}/publish`,
    { headers },
  );
  expect(published.ok()).toBeTruthy();
  const publishedBody = await published.json();
  expect(publishedBody.data.status).toBe(1);

  const myBefore = await request.get(
    '/api/system/notice/my?page=1&pageSize=50',
    { headers },
  );
  expect(myBefore.ok()).toBeTruthy();
  const myBeforeBody = await myBefore.json();
  const target = myBeforeBody.data.items.find(
    (item: any) => item.id === noticeId,
  );
  expect(target).toBeTruthy();
  expect(target.isRead).toBe(false);
  expect(myBeforeBody.data.unread).toBeGreaterThan(0);

  const read = await request.post(`/api/system/notice/${noticeId}/read`, {
    headers,
  });
  expect(read.ok()).toBeTruthy();

  const myAfter = await request.get(
    '/api/system/notice/my?page=1&pageSize=50',
    { headers },
  );
  const myAfterBody = await myAfter.json();
  expect(
    myAfterBody.data.items.find((item: any) => item.id === noticeId).isRead,
  ).toBe(true);

  const withdrawn = await request.post(
    `/api/system/notice/${noticeId}/withdraw`,
    { headers },
  );
  expect(withdrawn.ok()).toBeTruthy();
  const myWithdrawn = await request.get(
    '/api/system/notice/my?page=1&pageSize=50',
    { headers },
  );
  const myWithdrawnBody = await myWithdrawn.json();
  expect(
    myWithdrawnBody.data.items.some((item: any) => item.id === noticeId),
  ).toBe(false);

  const removed = await request.delete(`/api/system/notice/${noticeId}`, {
    headers,
  });
  expect(removed.ok()).toBeTruthy();
});

test('定时任务可创建、立即执行、记录日志并拒绝非法配置', async ({
  request,
}) => {
  const headers = { Authorization: `Bearer ${token}` };

  const invalidCron = await request.post('/api/system/job', {
    data: {
      cron: '61 * * * *',
      handler: 'sessionCleanup',
      name: 'E2E 非法任务',
    },
    headers,
  });
  expect(invalidCron.status()).toBe(400);

  const invalidHandler = await request.post('/api/system/job', {
    data: {
      cron: '*/5 * * * *',
      handler: 'rm-rf',
      name: 'E2E 非法处理器',
    },
    headers,
  });
  expect(invalidHandler.status()).toBe(400);

  const invalidRetry = await request.post('/api/system/job', {
    data: {
      cron: '*/5 * * * *',
      handler: 'sessionCleanup',
      name: 'E2E 非法重试次数',
      retryTimes: 6,
    },
    headers,
  });
  expect(invalidRetry.status()).toBe(400);

  const created = await request.post('/api/system/job', {
    data: {
      cron: '*/5 * * * *',
      handler: 'sessionCleanup',
      name: 'E2E 会话清理',
      remark: 'API E2E',
      retryInterval: 1,
      retryTimes: 2,
      status: 0,
    },
    headers,
  });
  expect(created.ok()).toBeTruthy();
  const createdBody = await created.json();
  const jobId = createdBody.data.id as string;

  const run = await request.post(`/api/system/job/${jobId}/run`, { headers });
  expect(run.ok()).toBeTruthy();
  const runBody = await run.json();
  expect(runBody.data.status).toBe(1);
  expect(runBody.data.message).toContain('空闲会话');
  expect(runBody.data.attempts).toBe(1);

  const list = await request.get(
    '/api/system/job/list?page=1&pageSize=20&name=E2E%20%E4%BC%9A%E8%AF%9D%E6%B8%85%E7%90%86',
    { headers },
  );
  expect(list.ok()).toBeTruthy();
  const listBody = await list.json();
  const jobItem = listBody.data.items.find((item: any) => item.id === jobId);
  expect(jobItem.retryTimes).toBe(2);
  expect(jobItem.retryInterval).toBe(1);

  const logs = await request.get(
    `/api/system/job/logs?jobId=${jobId}&page=1&pageSize=10`,
    { headers },
  );
  expect(logs.ok()).toBeTruthy();
  const logsBody = await logs.json();
  expect(logsBody.data.total).toBeGreaterThan(0);
  expect(logsBody.data.items[0].trigger).toBe('manual');
  expect(logsBody.data.items[0].attempt).toBe(1);
  expect(logsBody.data.items[0].workerId).toContain('#');

  const updated = await request.put(`/api/system/job/${jobId}`, {
    data: { retryInterval: 60, retryTimes: 0 },
    headers,
  });
  expect(updated.ok()).toBeTruthy();
  const updatedList = await request.get(
    '/api/system/job/list?page=1&pageSize=20&name=E2E%20%E4%BC%9A%E8%AF%9D%E6%B8%85%E7%90%86',
    { headers },
  );
  const updatedBody = await updatedList.json();
  const updatedItem = updatedBody.data.items.find(
    (item: any) => item.id === jobId,
  );
  expect(updatedItem.retryTimes).toBe(0);
  expect(updatedItem.retryInterval).toBe(60);

  const enabled = await request.post(`/api/system/job/${jobId}/status`, {
    data: { status: 1 },
    headers,
  });
  expect(enabled.ok()).toBeTruthy();

  const handlers = await request.get('/api/system/job/handlers', { headers });
  expect(handlers.ok()).toBeTruthy();
  const handlersBody = await handlers.json();
  expect(handlersBody.data.length).toBeGreaterThanOrEqual(3);

  const removed = await request.delete(`/api/system/job/${jobId}`, {
    headers,
  });
  expect(removed.ok()).toBeTruthy();
});

test('导入导出中心可查看任务并下载错误文件', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const all = await request.get('/api/system/transfer/list?page=1&pageSize=1', {
    headers,
  });
  expect(all.ok()).toBeTruthy();
  const allBody = await all.json();
  expect(allBody.data.total).toBeGreaterThanOrEqual(4);

  const response = await request.get(
    '/api/system/transfer/list?page=1&pageSize=200&module=user&status=partial',
    { headers },
  );
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  const partial = body.data.items.find(
    (item: any) => item.id === '44444444-4444-4444-8444-444444444401',
  );
  expect(partial).toBeTruthy();
  expect(partial.status).toBe('partial');
  expect(partial.failed).toBe(1);
  expect(partial.hasErrorFile).toBe(true);

  const errorFile = await request.get(
    `/api/system/transfer/${partial.id}/error-file`,
    { headers },
  );
  expect(errorFile.ok()).toBeTruthy();
  const text = await errorFile.text();
  expect(text).toContain('行号');
  expect(text).toContain('部门不存在');
  // 错误文件不能带出用户初始密码
  expect(text).not.toContain('初始密码');
});

test('导出用户后自动生成导出任务记录', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const exported = await request.get(
    '/api/system/user/export?page=1&pageSize=5',
    { headers },
  );
  expect(exported.ok()).toBeTruthy();
  const queued = await exported.json();
  const task = await waitTransferTask(request, headers, queued.data.taskId);

  const list = await request.get(
    '/api/system/transfer/list?kind=export&module=user&page=1&pageSize=20',
    { headers },
  );
  expect(list.ok()).toBeTruthy();
  const body = await list.json();
  const item = body.data.items.find((entry: any) => entry.id === task.id);
  expect(item).toBeTruthy();
  expect(item.fileName).toBe('users.csv');
  expect(item.status).toBe('success');
  expect(item.total).toBeGreaterThan(0);
});

test('导入用户失败时记录任务并生成脱敏错误文件', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const csv = [
    '登录账号,姓名,初始密码,部门名称,角色编码,性别,状态,备注',
    'e2e_import_fail,导入失败,E2e12345,不存在的部门,user,男,启用,',
  ].join('\r\n');
  const imported = await request.post('/api/system/user/import', {
    headers,
    multipart: {
      file: {
        buffer: Buffer.from(csv),
        mimeType: 'text/csv',
        name: 'e2e-users.csv',
      },
    },
  });
  expect(imported.ok()).toBeTruthy();
  const importedBody = await imported.json();
  expect(importedBody.data.status).toBe('pending');
  expect(importedBody.data.taskId).toBeTruthy();

  const task = await waitTransferTask(
    request,
    headers,
    importedBody.data.taskId,
  );
  expect(task.total).toBe(1);
  expect(task.success).toBe(0);
  expect(task.failed).toBe(1);
  expect(task.status).toBe('failed');
  expect(task.hasErrorFile).toBe(true);

  const file = await request.get(`/api/system/transfer/${task.id}/error-file`, {
    headers,
  });
  expect(file.ok()).toBeTruthy();
  const text = await file.text();
  expect(text).toContain('不存在的部门');
  expect(text).not.toContain('E2e12345');
});

test('失败明细分页脱敏，失败行重导只重新入队失败行', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const suffix = Date.now().toString().slice(-6);
  const okName = `e2e_rx_ok_${suffix}`;
  const csv = [
    '登录账号,姓名,初始密码,部门名称,角色编码,性别,状态,备注',
    `${okName},重试成功行,E2e12345,总部,user,男,启用,`,
    `e2e_rx_bad_${suffix},重试失败行,E2e12345,不存在的部门,user,男,启用,`,
  ].join('\r\n');
  const imported = await request.post('/api/system/user/import', {
    headers,
    multipart: {
      file: {
        buffer: Buffer.from(csv),
        mimeType: 'text/csv',
        name: `e2e-retry-${suffix}.csv`,
      },
    },
  });
  expect(imported.ok()).toBeTruthy();
  const importedBody = await imported.json();
  const task = await waitTransferTask(
    request,
    headers,
    importedBody.data.taskId,
  );
  expect(task.status).toBe('partial');
  expect(task.failed).toBe(1);
  expect(task.canRetry).toBe(true);

  const errors = await request.get(
    `/api/system/transfer/${task.id}/errors?page=1&pageSize=10`,
    { headers },
  );
  expect(errors.ok()).toBeTruthy();
  const errorBody = await errors.json();
  expect(errorBody.data.total).toBe(1);
  const failedRow = errorBody.data.items[0];
  expect(failedRow.row).toBe(3);
  expect(failedRow.message).toContain('部门不存在');
  expect(failedRow.data['登录账号']).toBe(`e2e_rx_bad_${suffix}`);
  expect(JSON.stringify(failedRow.data)).not.toContain('E2e12345');

  const retried = await request.post(
    `/api/system/transfer/${task.id}/retry-failed`,
    { headers },
  );
  expect(retried.ok()).toBeTruthy();
  const retriedBody = await retried.json();
  expect(retriedBody.data.status).toBe('pending');
  const retryTask = await waitTransferTask(
    request,
    headers,
    retriedBody.data.taskId,
  );
  expect(retryTask.fileName).toBe(`e2e-retry-${suffix}-retry.csv`);
  expect(retryTask.total).toBe(1);
  expect(retryTask.failed).toBe(1);
});

test('成功任务没有失败明细时拒绝重试', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const suffix = Date.now().toString().slice(-6);
  const csv = [
    '登录账号,姓名,初始密码,部门名称,角色编码,性别,状态,备注',
    `e2e_rx_done_${suffix},全部成功,E2e12345,总部,user,男,启用,`,
  ].join('\r\n');
  const imported = await request.post('/api/system/user/import', {
    headers,
    multipart: {
      file: {
        buffer: Buffer.from(csv),
        mimeType: 'text/csv',
        name: `e2e-retry-done-${suffix}.csv`,
      },
    },
  });
  const importedBody = await imported.json();
  const task = await waitTransferTask(
    request,
    headers,
    importedBody.data.taskId,
  );
  expect(task.status).toBe('success');
  expect(task.canRetry).toBe(false);

  const retried = await request.post(
    `/api/system/transfer/${task.id}/retry-failed`,
    { headers },
  );
  expect(retried.status()).toBe(400);
  const body = await retried.json();
  expect(body.message).toContain('没有可重试的失败明细');
});

test('导入用户单行超长时在入队前拒绝', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const csv = [
    '登录账号,姓名,初始密码,部门名称,角色编码,性别,状态,备注',
    `e2e_long_line,${'长'.repeat(8000)},E2e12345,,,,启用,`,
  ].join('\r\n');
  const imported = await request.post('/api/system/user/import', {
    headers,
    multipart: {
      file: {
        buffer: Buffer.from(csv),
        mimeType: 'text/csv',
        name: 'e2e-long-line.csv',
      },
    },
  });
  expect(imported.status()).toBe(400);
  const body = await imported.json();
  expect(body.message).toContain('超过单行 16 KB 限制');

  const list = await request.get(
    '/api/system/transfer/list?kind=import&module=user&page=1&pageSize=20',
    { headers },
  );
  const listBody = await list.json();
  const items = listBody.data.items;
  expect(items.some((item: any) => item.fileName === 'e2e-long-line.csv')).toBe(
    false,
  );
});

test('导入用户超过 200 条时任务失败并提示拆分', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const lines = ['登录账号,姓名,初始密码,部门名称,角色编码,性别,状态,备注'];
  for (let index = 0; index < 201; index += 1) {
    lines.push(`e2e_bulk_${index},批量${index},E2e12345,,,,启用,`);
  }
  const imported = await request.post('/api/system/user/import', {
    headers,
    multipart: {
      file: {
        buffer: Buffer.from(lines.join('\r\n')),
        mimeType: 'text/csv',
        name: 'e2e-bulk-users.csv',
      },
    },
  });
  expect(imported.ok()).toBeTruthy();
  const importedBody = await imported.json();
  const task = await waitTransferTask(
    request,
    headers,
    importedBody.data.taskId,
  );
  expect(task.status).toBe('failed');
  expect(task.message).toContain('单次最多导入 200 条用户');
  expect(task.success).toBe(0);
});

test('敏感参数加密存储、明文查看与变更记录脱敏', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const key = `e2e.secret.${Date.now()}`;
  const created = await request.post('/api/system/config', {
    data: {
      category: 'basic',
      configKey: key,
      configValue: 'E2eSecret123',
      valueType: 'secret',
    },
    headers,
  });
  expect(created.ok()).toBeTruthy();
  const createdBody = await created.json();
  const id = createdBody.data.id;
  expect(createdBody.data.configValue).toBe('');
  expect(createdBody.data.hasValue).toBe(true);

  const secret = await request.get(`/api/system/config/${id}/secret`, {
    headers,
  });
  expect(secret.ok()).toBeTruthy();
  const secretBody = await secret.json();
  expect(secretBody.data.configValue).toBe('E2eSecret123');

  const updated = await request.put(`/api/system/config/${id}`, {
    data: { configValue: 'E2eSecret456' },
    headers,
  });
  expect(updated.ok()).toBeTruthy();

  const logs = await request.get(`/api/system/config/${id}/logs`, {
    headers,
  });
  expect(logs.ok()).toBeTruthy();
  const logsBody = await logs.json();
  expect(logsBody.data.total).toBeGreaterThanOrEqual(2);
  const serialized = JSON.stringify(logsBody.data.items);
  expect(serialized).not.toContain('E2eSecret123');
  expect(serialized).not.toContain('E2eSecret456');
  expect(serialized).toContain('******');

  await request.delete(`/api/system/config/${id}`, { headers });
});

test('普通参数变更记录保留前后值', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const key = `e2e.plain.${Date.now()}`;
  const created = await request.post('/api/system/config', {
    data: {
      category: 'basic',
      configKey: key,
      configValue: 'before-value',
      valueType: 'string',
    },
    headers,
  });
  const createdBody = await created.json();
  const id = createdBody.data.id;
  await request.put(`/api/system/config/${id}`, {
    data: { configValue: 'after-value' },
    headers,
  });
  const logs = await request.get(`/api/system/config/${id}/logs`, {
    headers,
  });
  const logsBody = await logs.json();
  const items = logsBody.data.items;
  const update = items.find((item: any) => item.action === 'update');
  expect(update.oldValue).toBe('before-value');
  expect(update.newValue).toBe('after-value');
  expect(update.operatorName).toBeTruthy();
  await request.delete(`/api/system/config/${id}`, { headers });
});

test('岗位成员清单、停用二次确认与批量设置岗位', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const stamp = Date.now();
  const postIds: string[] = [];
  const create = async (code: string, name: string) => {
    const response = await request.post('/api/system/post', {
      data: { code, name, sort: 90 },
      headers,
    });
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    postIds.push(body.data.id);
    return body.data.id as string;
  };
  const p1 = await create(`e2e_m_${stamp}`, 'E2E成员岗');
  const p2 = await create(`e2e_b_${stamp}`, 'E2E批量岗');

  const users = await request.get(
    '/api/system/user/list?page=1&pageSize=10&username=jack',
    { headers },
  );
  const usersBody = await users.json();
  const jack = usersBody.data.items[0];
  expect(jack?.id).toBeTruthy();
  const originalPostIds: string[] = jack.postIds ?? [];

  try {
    // 单个用户挂岗位后，成员清单可查到并回填部门
    const assign = await request.put(`/api/system/user/${jack.id}`, {
      data: { postIds: [p1] },
      headers,
    });
    expect(assign.ok()).toBeTruthy();

    const members = await request.get(
      `/api/system/post/${p1}/members?page=1&pageSize=10&name=jack`,
      { headers },
    );
    expect(members.ok()).toBeTruthy();
    const memberBody = await members.json();
    expect(memberBody.data.total).toBe(1);
    expect(memberBody.data.items[0].username).toBe('jack');
    expect(memberBody.data.items[0].deptName).toBeTruthy();

    // 停用仍有在岗用户的岗位：不带 force 拒绝，带 force 放行
    const blocked = await request.put(`/api/system/post/${p1}`, {
      data: { status: 0 },
      headers,
    });
    expect(blocked.status()).toBe(400);
    const blockedBody = await blocked.json();
    expect(blockedBody.message).toContain('仍有 1 个在岗用户');

    const forced = await request.put(`/api/system/post/${p1}`, {
      data: { force: true, status: 0 },
      headers,
    });
    expect(forced.ok()).toBeTruthy();
    const forcedBody = await forced.json();
    expect(forcedBody.data.status).toBe(0);

    // 重新启用后再批量设置，验证整体覆盖
    const reenabled = await request.put(`/api/system/post/${p1}`, {
      data: { status: 1 },
      headers,
    });
    expect(reenabled.ok()).toBeTruthy();

    const batch = await request.post('/api/system/user/batch/posts', {
      data: { ids: [jack.id], postIds: [p1, p2] },
      headers,
    });
    expect(batch.ok()).toBeTruthy();
    const batchBody = await batch.json();
    expect(batchBody.data.success).toBe(1);
    expect(batchBody.data.failed).toBe(0);

    const detail = await request.get(`/api/system/user/${jack.id}`, {
      headers,
    });
    const detailBody = await detail.json();
    expect(detailBody.data.postIds).toHaveLength(2);
    expect(detailBody.data.postIds).toEqual(expect.arrayContaining([p1, p2]));

    const clear = await request.post('/api/system/user/batch/posts', {
      data: { ids: [jack.id], postIds: [] },
      headers,
    });
    expect(clear.ok()).toBeTruthy();
    const cleared = await request.get(`/api/system/user/${jack.id}`, {
      headers,
    });
    const clearedBody = await cleared.json();
    expect(clearedBody.data.postIds).toEqual([]);
  } finally {
    await request.put(`/api/system/user/${jack.id}`, {
      data: { postIds: originalPostIds },
      headers,
    });
    for (const id of postIds) {
      await request.delete(`/api/system/post/${id}`, { headers });
    }
  }
});

test('导入用户支持可选的岗位列，未知岗位按行报错', async ({ request }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const suffix = Date.now().toString().slice(-8);
  const okName = `e2e_post_ok_${suffix}`;
  const badName = `e2e_post_bad_${suffix}`;
  const csv = [
    '登录账号,姓名,初始密码,部门名称,角色编码,岗位,性别,状态,备注',
    `${okName},导入岗位,Import123,总部,user,前端开发,男,启用,`,
    `${badName},未知岗位,Import123,总部,user,不存在的岗位,女,启用,`,
  ].join('\r\n');
  const imported = await request.post('/api/system/user/import', {
    headers,
    multipart: {
      file: {
        buffer: Buffer.from(csv),
        mimeType: 'text/csv',
        name: `e2e-post-${suffix}.csv`,
      },
    },
  });
  expect(imported.ok()).toBeTruthy();
  const importedBody = await imported.json();
  const task = await waitTransferTask(
    request,
    headers,
    importedBody.data.taskId,
  );
  expect(task.success).toBe(1);
  expect(task.failed).toBe(1);
  expect(task.hasErrorFile).toBe(true);

  const errors = await request.get(
    `/api/system/transfer/${task.id}/errors?page=1&pageSize=10`,
    { headers },
  );
  const errorsBody = await errors.json();
  expect(errorsBody.data.items[0].message).toContain('岗位不存在');

  const list = await request.get(
    `/api/system/user/list?page=1&pageSize=10&username=${okName}`,
    { headers },
  );
  const listBody = await list.json();
  const created = listBody.data.items[0];
  expect(created?.postIds).toContain('22222222-2222-4222-8222-222222222202');
  if (created?.id) {
    await request.delete(`/api/system/user/${created.id}`, { headers });
  }
});

test('岗位：编码唯一、创建后不可改编码、占用岗位禁止删除', async ({
  request,
}) => {
  const headers = { Authorization: `Bearer ${token}` };
  const code = `e2e${Date.now()}`;
  const created = await request.post('/api/system/post', {
    data: { code, name: 'E2E岗位', remark: '接口用例', sort: 99 },
    headers,
  });
  expect(created.ok()).toBeTruthy();
  const createdBody = await created.json();
  const id = createdBody.data.id;
  expect(id).toBeTruthy();

  try {
    const duplicate = await request.post('/api/system/post', {
      data: { code, name: '重复编码' },
      headers,
    });
    expect(duplicate.status()).toBe(400);

    const changeCode = await request.put(`/api/system/post/${id}`, {
      data: { code: `${code}x` },
      headers,
    });
    expect(changeCode.status()).toBe(400);

    const renamed = await request.put(`/api/system/post/${id}`, {
      data: { name: 'E2E岗位改', status: 0 },
      headers,
    });
    expect(renamed.ok()).toBeTruthy();
    const renamedBody = await renamed.json();
    expect(renamedBody.data.name).toBe('E2E岗位改');
    expect(renamedBody.data.status).toBe(0);
    expect(renamedBody.data.memberCount).toBe(0);

    const list = await request.get(
      `/api/system/post/list?page=1&pageSize=50&code=${code}`,
      { headers },
    );
    const listBody = await list.json();
    expect(listBody.data.total).toBe(1);
    expect(listBody.data.items[0].code).toBe(code);

    // 停用的岗位不能再分配给用户
    const users = await request.get(
      '/api/system/user/list?page=1&pageSize=10&username=jack',
      { headers },
    );
    const usersBody = await users.json();
    const jack = usersBody.data.items[0];
    expect(jack?.id).toBeTruthy();
    const disabledAssign = await request.put(`/api/system/user/${jack.id}`, {
      data: { postIds: [id] },
      headers,
    });
    expect(disabledAssign.status()).toBe(400);
    const disabledBody = await disabledAssign.json();
    expect(disabledBody.message).toContain('已停用');

    // 演示数据里架构师有 2 个在岗用户，删除必须被拦截
    const blocked = await request.delete(
      '/api/system/post/22222222-2222-4222-8222-222222222201',
      { headers },
    );
    expect(blocked.status()).toBe(400);
    const blockedBody = await blocked.json();
    expect(blockedBody.message).toContain('用户在使用');
  } finally {
    await request.delete(`/api/system/post/${id}`, { headers });
  }
});

test('富文本上传登记 sys_file，公告正文图片自动绑定与释放', async ({
  request,
}) => {
  const headers = { Authorization: `Bearer ${token}` };
  const stamp = Date.now();
  const fileName = `e2e_notice_ref_${stamp}.png`;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  let fileId = '';
  let noticeId = '';

  try {
    const uploaded = await request.post('/api/upload', {
      headers,
      multipart: {
        bizType: 'attachment',
        file: { buffer: png, mimeType: 'image/png', name: fileName },
      },
    });
    expect(uploaded.ok()).toBeTruthy();
    const uploadedBody = await uploaded.json();
    fileId = uploadedBody.data.id;
    const url = uploadedBody.data.url;
    expect(fileId).toBeTruthy();
    expect(url).toContain('/uploads/');

    const listed = await request.get(
      `/api/system/file/list?page=1&pageSize=10&name=${fileName}`,
      { headers },
    );
    const listedBody = await listed.json();
    expect(listedBody.data.total).toBe(1);
    expect(listedBody.data.items[0].refCount).toBe(0);

    const created = await request.post('/api/system/notice', {
      data: {
        content: `<p>引用图片</p><img src="${url}">`,
        title: `E2E图片公告${stamp}`,
      },
      headers,
    });
    expect(created.ok()).toBeTruthy();
    const createdBody = await created.json();
    noticeId = createdBody.data.id;

    const bound = await request.get(
      `/api/system/file/list?page=1&pageSize=10&name=${fileName}`,
      { headers },
    );
    const boundBody = await bound.json();
    expect(boundBody.data.items[0].refCount).toBe(1);

    const updated = await request.put(`/api/system/notice/${noticeId}`, {
      data: { content: '<p>图片已移除</p>' },
      headers,
    });
    expect(updated.ok()).toBeTruthy();
    const released = await request.get(
      `/api/system/file/list?page=1&pageSize=10&name=${fileName}`,
      { headers },
    );
    const releasedBody = await released.json();
    expect(releasedBody.data.items[0].refCount).toBe(0);
  } finally {
    if (noticeId) {
      await request.delete(`/api/system/notice/${noticeId}`, { headers });
    }
    if (fileId) {
      await request.delete(`/api/system/file/${fileId}`, { headers });
    }
  }
});

test('文件管理：上传记录元信息、引用保护、删除与非法类型拒绝', async ({
  request,
}) => {
  const headers = { Authorization: `Bearer ${token}` };
  const name = `e2e-${Date.now()}.png`;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );

  let id = '';
  try {
    const uploaded = await request.post('/api/system/file/upload', {
      headers,
      multipart: {
        bizType: 'common',
        file: { buffer: png, mimeType: 'image/png', name },
      },
    });
    expect(uploaded.ok()).toBeTruthy();
    const uploadedBody = await uploaded.json();
    id = uploadedBody.data.id;
    expect(id).toBeTruthy();
    expect(uploadedBody.data.name).toBe(name);
    expect(uploadedBody.data.mime).toBe('image/png');
    expect(uploadedBody.data.size).toBe(png.length);
    expect(uploadedBody.data.url).toContain('/uploads/');
    expect(uploadedBody.data.hash).toHaveLength(64);

    const list = await request.get(
      `/api/system/file/list?page=1&pageSize=20&name=${name}`,
      { headers },
    );
    const listBody = await list.json();
    expect(listBody.data.total).toBe(1);
    expect(listBody.data.items[0].id).toBe(id);

    // 被引用时禁止删除
    const bound = await request.post(`/api/system/file/${id}/reference`, {
      data: { delta: 1 },
      headers,
    });
    expect(bound.ok()).toBeTruthy();
    const blocked = await request.delete(`/api/system/file/${id}`, { headers });
    expect(blocked.status()).toBe(400);
    const blockedBody = await blocked.json();
    expect(blockedBody.message).toContain('引用');

    const unbound = await request.post(`/api/system/file/${id}/reference`, {
      data: { delta: -1 },
      headers,
    });
    expect(unbound.ok()).toBeTruthy();

    const removed = await request.delete(`/api/system/file/${id}`, {
      headers,
    });
    expect(removed.ok()).toBeTruthy();
    id = '';

    const after = await request.get(
      `/api/system/file/list?page=1&pageSize=20&name=${name}`,
      { headers },
    );
    const afterBody = await after.json();
    expect(afterBody.data.total).toBe(0);

    // 白名单外的扩展名直接拒绝
    const rejected = await request.post('/api/system/file/upload', {
      headers,
      multipart: {
        file: {
          buffer: Buffer.from('MZ'),
          mimeType: 'application/octet-stream',
          name: 'evil.exe',
        },
      },
    });
    expect(rejected.status()).toBe(400);
  } finally {
    if (id) {
      await request.delete(`/api/system/file/${id}`, { headers });
    }
  }
});
