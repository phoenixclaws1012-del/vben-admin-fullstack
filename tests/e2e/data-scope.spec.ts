import { expect, test } from 'playwright/test';

/**
 * 数据权限矩阵 E2E。
 *
 * 用「仅本人（5）」和「本部门及以下（4）」两个临时角色验证列表接口的过滤结果，
 * 用例结束后清理临时用户与角色，避免污染演示数据。
 */

const superUsername = process.env.E2E_USERNAME ?? 'vben';
const superPassword = process.env.E2E_PASSWORD ?? '123456';
const initPassword = 'InitPass123';
const nextPassword = 'ScopePass456';

interface DeptNode {
  children?: DeptNode[];
  id: string;
  name: string;
}

interface MenuNode {
  authCode?: null | string;
  children?: MenuNode[];
  id: string;
}

/** 展开部门树 */
function flattenDepts(nodes: DeptNode[]): DeptNode[] {
  return nodes.flatMap((node) => [node, ...flattenDepts(node.children ?? [])]);
}

/** 展开菜单树 */
function flattenMenus(nodes: MenuNode[]): MenuNode[] {
  return nodes.flatMap((node) => [node, ...flattenMenus(node.children ?? [])]);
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

test('数据权限矩阵：仅本人与本部门及以下', async ({ request }) => {
  const superToken = await login(request, superUsername, superPassword);
  const auth = { Authorization: `Bearer ${superToken}` };

  const deptResponse = await request.get('/api/system/dept/list', {
    headers: auth,
  });
  const deptBody = await deptResponse.json();
  const rd = flattenDepts(deptBody.data).find(
    (dept) => dept.name === '研发中心',
  );
  if (!rd) throw new Error('未找到研发中心');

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

  /** 建角色：指定数据范围与只读菜单权限 */
  const createRole = async (name: string, dataScope: number) => {
    const code = `e2e_scope_${dataScope}_${suffix}`;
    const response = await request.post('/api/system/role', {
      headers: auth,
      data: {
        code,
        dataScope,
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
  const createUser = async (label: string, roles: string[]) => {
    const username = `e2e_${label}_${suffix}`;
    const response = await request.post('/api/system/user', {
      headers: auth,
      data: {
        deptId: rd.id,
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
    return username;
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

  try {
    // 场景一：仅本人
    const selfRole = await createRole('E2E 仅本人', 5);
    const selfUser = await createUser('self', [selfRole]);
    const selfToken = await loginAs(selfUser);

    const selfList = await request.get(
      '/api/system/user/list?page=1&pageSize=50',
      { headers: { Authorization: `Bearer ${selfToken}` } },
    );
    const selfBody = await selfList.json();
    expect(selfBody.data.total).toBe(1);
    expect(selfBody.data.items.map((item: any) => item.username)).toEqual([
      selfUser,
    ]);

    const selfDepts = await request.get('/api/system/dept/list', {
      headers: { Authorization: `Bearer ${selfToken}` },
    });
    const selfDeptBody = await selfDepts.json();
    expect(selfDeptBody.data).toHaveLength(0);

    // 场景二：本部门及以下
    const subRole = await createRole('E2E 本部门及以下', 4);
    const subUser = await createUser('sub', [subRole]);
    const subToken = await loginAs(subUser);

    const subList = await request.get(
      '/api/system/user/list?page=1&pageSize=50',
      { headers: { Authorization: `Bearer ${subToken}` } },
    );
    const subBody = await subList.json();
    const usernames = subBody.data.items
      .map((item: any) => item.username)
      .toSorted();
    // 研发中心及其下级：Admin、Jack、刘洋（后端组）与两个临时用户；
    // 总部的小叶、产品设计部的何欣不可见
    expect(usernames).toEqual(
      ['admin', 'jack', 'liuyang', selfUser, subUser].toSorted(),
    );
    expect(usernames).not.toContain('vben');
    expect(usernames).not.toContain('hexin');

    const subDepts = await request.get('/api/system/dept/list', {
      headers: { Authorization: `Bearer ${subToken}` },
    });
    const subDeptBody = await subDepts.json();
    const deptNames = flattenDepts(subDeptBody.data)
      .map((dept) => dept.name)
      .toSorted();
    expect(deptNames).toEqual(['前端组', '后端组', '研发中心'].toSorted());

    // 越权写操作在守卫层被拦下
    const forbidden = await request.delete(`/api/system/dept/${rd.id}`, {
      headers: { Authorization: `Bearer ${subToken}` },
    });
    expect(forbidden.status()).toBe(403);
  } finally {
    for (const id of createdUsers) {
      await request.delete(`/api/system/user/${id}`, { headers: auth });
    }
    for (const id of createdRoles) {
      await request.delete(`/api/system/role/${id}`, { headers: auth });
    }
  }
});
