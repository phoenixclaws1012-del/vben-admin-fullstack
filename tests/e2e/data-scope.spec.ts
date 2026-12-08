import { expect, test } from 'playwright/test';

/**
 * 数据权限矩阵 E2E：六档数据范围全覆盖。
 *
 * 用临时角色 + 临时用户验证「全部数据 / 自定义部门 / 本部门 / 本部门及以下 /
 * 仅本人 / 本人负责的部门」六档的列表过滤、部门树可见范围与越权写入拦截，
 * 用例结束后按「部门 → 用户 → 角色」顺序清理。
 */

const superUsername = process.env.E2E_USERNAME ?? 'vben';
const superPassword = process.env.E2E_PASSWORD ?? '123456';
const initPassword = 'InitPass123';
const nextPassword = 'ScopePass456';

interface DeptNode {
  children?: DeptNode[];
  id: string;
  name: string;
  pid: null | string;
}

interface MenuNode {
  authCode?: null | string;
  children?: MenuNode[];
  id: string;
}

interface UserRow {
  deptId: null | string;
  username: string;
}

/** 展开部门树 */
function flattenDepts(nodes: DeptNode[]): DeptNode[] {
  return nodes.flatMap((node) => [node, ...flattenDepts(node.children ?? [])]);
}

/** 展开菜单树 */
function flattenMenus(nodes: MenuNode[]): MenuNode[] {
  return nodes.flatMap((node) => [node, ...flattenMenus(node.children ?? [])]);
}

/** 收集某部门及其全部下级部门 ID */
function withDescendants(depts: DeptNode[], rootId: string) {
  const ids = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const dept of depts) {
      if (dept.pid && ids.has(dept.pid) && !ids.has(dept.id)) {
        ids.add(dept.id);
        changed = true;
      }
    }
  }
  return ids;
}

/** 登录并返回 accessToken */
async function login(
  request: import('playwright/test').APIRequestContext,
  username: string,
  password: string,
) {
  const response = await request.post('/api/auth/login', {
    data: { password, username },
  });
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  return body.data.accessToken as string;
}

test('数据权限矩阵：六档范围过滤与越权拦截', async ({ request }) => {
  const superToken = await login(request, superUsername, superPassword);
  const auth = { Authorization: `Bearer ${superToken}` };

  const deptResponse = await request.get('/api/system/dept/list', {
    headers: auth,
  });
  const deptBody = await deptResponse.json();
  const depts = flattenDepts(deptBody.data);
  const rd = depts.find((dept) => dept.name === '研发中心');
  const fe = depts.find((dept) => dept.name === '前端组');
  if (!rd || !fe) throw new Error('未找到研发中心或前端组');

  const menuResponse = await request.get('/api/system/menu/list', {
    headers: auth,
  });
  const menuBody = await menuResponse.json();
  const menus = flattenMenus(menuBody.data);
  const permissionIds = ['System:User:List', 'System:Dept:List'].map(
    (code) => menus.find((menu) => menu.authCode === code)?.id,
  );
  expect(permissionIds.every(Boolean)).toBeTruthy();

  const suffix = Date.now();
  const createdUsers: string[] = [];
  const createdRoles: string[] = [];
  let tempDeptId = '';

  /** 阅读全部用户的用户名与部门，作为动态期望值 */
  const readAllUsers = async (): Promise<UserRow[]> => {
    const response = await request.get(
      '/api/system/user/list?page=1&pageSize=200',
      { headers: auth },
    );
    const body = await response.json();
    return body.data.items.map((item: any) => ({
      deptId: item.deptId ?? null,
      username: item.username,
    }));
  };

  /** 建角色：指定数据范围与只读菜单权限 */
  const createRole = async (
    name: string,
    dataScope: number,
    deptIds?: string[],
  ) => {
    const code = `e2e_scope_${dataScope}_${suffix}`;
    const response = await request.post('/api/system/role', {
      headers: auth,
      data: {
        code,
        dataScope,
        ...(deptIds ? { deptIds } : {}),
        name,
        permissions: permissionIds,
        status: 1,
      },
    });
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    createdRoles.push(body.data.id);
    return code;
  };

  /** 建用户并返回可用于登录的账号 */
  const createUser = async (label: string, roles: string[], deptId: string) => {
    const username = `e2e_${label}_${suffix}`;
    const response = await request.post('/api/system/user', {
      headers: auth,
      data: {
        deptId,
        name: `E2E ${label}`,
        password: initPassword,
        roles,
        status: 1,
        username,
      },
    });
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    createdUsers.push(body.data.id);
    return { id: body.data.id, username };
  };

  /** 首次登录强制改密，改完用新密码重新登录 */
  const loginAs = async (username: string) => {
    const first = await login(request, username, initPassword);
    const change = await request.put('/api/auth/password', {
      headers: { Authorization: `Bearer ${first}` },
      data: { newPassword: nextPassword, oldPassword: initPassword },
    });
    expect(change.ok()).toBeTruthy();
    return login(request, username, nextPassword);
  };

  /** 断言某档范围下用户列表与部门列表 */
  const assertScope = async (
    token: string,
    expectedUsers: string[],
    expectedDepts: string[],
  ) => {
    const headers = { Authorization: `Bearer ${token}` };
    const usersResponse = await request.get(
      '/api/system/user/list?page=1&pageSize=200',
      { headers },
    );
    const usersBody = await usersResponse.json();
    expect(usersBody.data.total).toBe(expectedUsers.length);
    expect(
      usersBody.data.items.map((item: any) => item.username).toSorted(),
    ).toEqual(expectedUsers.toSorted());

    const deptList = await request.get('/api/system/dept/list', { headers });
    const deptListBody = await deptList.json();
    expect(
      flattenDepts(deptListBody.data)
        .map((dept) => dept.name)
        .toSorted(),
    ).toEqual(expectedDepts.toSorted());
  };

  try {
    const role1 = await createRole('E2E 全部数据', 1);
    const role2 = await createRole('E2E 自定义部门', 2, [fe.id]);
    const role3 = await createRole('E2E 本部门', 3);
    const role4 = await createRole('E2E 本部门及以下', 4);
    const role5 = await createRole('E2E 仅本人', 5);
    const role6 = await createRole('E2E 本人负责', 6);

    const user1 = await createUser('all', [role1], rd.id);
    const user2 = await createUser('custom', [role2], fe.id);
    const user3 = await createUser('dept', [role3], rd.id);
    const user4 = await createUser('sub', [role4], rd.id);
    const user5 = await createUser('self', [role5], rd.id);
    const user6 = await createUser('leader', [role6], rd.id);

    // 让 user6 成为临时部门负责人，用于「本人负责的部门」档
    const tempDeptName = `E2E 临时部门 ${suffix}`;
    const deptCreate = await request.post('/api/system/dept', {
      headers: auth,
      data: {
        leaderId: user6.id,
        name: tempDeptName,
        pid: rd.id,
        status: 1,
      },
    });
    expect(deptCreate.ok()).toBeTruthy();
    const deptCreated = await deptCreate.json();
    tempDeptId = deptCreated.data.id;

    // 建完临时数据后取全量快照，作为各档期望值的基准
    const allUsers = await readAllUsers();
    const deptAfter = await request.get('/api/system/dept/list', {
      headers: auth,
    });
    const deptAfterBody = await deptAfter.json();
    const allDepts = flattenDepts(deptAfterBody.data);
    const rdAllTree = withDescendants(allDepts, rd.id);

    // 场景一：全部数据
    await assertScope(
      await loginAs(user1.username),
      allUsers.map((user) => user.username),
      allDepts.map((dept) => dept.name),
    );

    // 场景二：自定义部门（前端组）
    await assertScope(
      await loginAs(user2.username),
      allUsers
        .filter((user) => user.deptId === fe.id)
        .map((user) => user.username),
      [fe.name],
    );

    // 场景三：本部门（研发中心，不含下级）
    await assertScope(
      await loginAs(user3.username),
      allUsers
        .filter((user) => user.deptId === rd.id)
        .map((user) => user.username),
      [rd.name],
    );

    // 场景四：本部门及以下
    await assertScope(
      await loginAs(user4.username),
      allUsers
        .filter((user) => user.deptId && rdAllTree.has(user.deptId))
        .map((user) => user.username),
      allDepts
        .filter((dept) => rdAllTree.has(dept.id))
        .map((dept) => dept.name),
    );

    // 场景五：仅本人
    const selfToken = await loginAs(user5.username);
    await assertScope(selfToken, [user5.username], []);

    // 场景六：本人负责的部门 + 下级
    await assertScope(
      await loginAs(user6.username),
      [user6.username],
      [tempDeptName],
    );

    // 越权写操作在守卫层被拦下
    const forbidden = await request.delete(`/api/system/dept/${rd.id}`, {
      headers: { Authorization: `Bearer ${selfToken}` },
    });
    expect(forbidden.status()).toBe(403);
  } finally {
    if (tempDeptId) {
      await request.delete(`/api/system/dept/${tempDeptId}`, {
        headers: auth,
      });
    }
    for (const id of createdUsers) {
      await request.delete(`/api/system/user/${id}`, { headers: auth });
    }
    for (const id of createdRoles) {
      await request.delete(`/api/system/role/${id}`, { headers: auth });
    }
  }
});
