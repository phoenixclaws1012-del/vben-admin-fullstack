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

test('用户导出 CSV 表头正确', async ({ request }) => {
  const response = await request.get(
    '/api/system/user/export?page=1&pageSize=5',
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  expect(response.ok()).toBeTruthy();
  const text = await response.text();
  expect(text.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe(
    '用户ID,登录账号,姓名,性别,状态,部门,角色,备注,创建时间',
  );
});

test('操作日志导出 CSV 表头正确', async ({ request }) => {
  const response = await request.get(
    '/api/system/log/export?page=1&pageSize=5',
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  expect(response.ok()).toBeTruthy();
  const text = await response.text();
  expect(text.startsWith('\uFEFF')).toBeTruthy();
  expect(text.replace(/^\uFEFF/, '').split('\r\n')[0]).toBe(
    '操作时间,操作账号,姓名,模块,动作,请求方法,请求路径,IP,IP 归属地,状态,HTTP 状态,耗时(ms),目标ID,错误信息,请求参数',
  );
});

test('登录日志导出 CSV 表头正确', async ({ request }) => {
  const response = await request.get(
    '/api/system/log/login/export?page=1&pageSize=5',
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  expect(response.ok()).toBeTruthy();
  const text = await response.text();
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

  const logs = await request.get('/api/system/log/login?page=1&pageSize=10', {
    headers: { Authorization: `Bearer ${accessToken}` },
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
