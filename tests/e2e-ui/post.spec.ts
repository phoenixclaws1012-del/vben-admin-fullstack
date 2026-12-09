import { expect, test } from 'playwright/test';

import { apiFetch, login } from './helpers';

interface PostListResponse {
  data: {
    items: Array<{ id: string; memberCount: number; name: string }>;
  };
}

test('岗位管理：新增岗位并回显在岗人数，删除后清理', async ({ page }) => {
  const suffix = Date.now();
  const code = `e2e${suffix}`;
  const name = `E2E岗位${suffix}`;
  let postId: string | undefined;

  try {
    await login(page);
    await page.goto('/system/post');
    await expect(page.getByText('岗位列表')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('在岗人数').first()).toBeVisible();
    await expect(
      page.locator('tr', { hasText: '架构师' }).first(),
    ).toBeVisible();

    await page.locator('button', { hasText: '新增岗位' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('新增')).toBeVisible();
    await dialog.getByLabel('岗位名称').fill(name);
    await dialog.getByLabel('岗位编码').fill(code);
    await dialog.locator('button', { hasText: /确\s*认/ }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    const row = page.locator('tr', { hasText: name }).first();
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row.getByText(code)).toBeVisible();

    // 新建岗位没有在岗用户，列表回填 0
    const list = await apiFetch<PostListResponse>(
      `/api/system/post/list?page=1&pageSize=50&code=${code}`,
    );
    const created = list.data.items[0];
    expect(created?.name).toBe(name);
    expect(created?.memberCount).toBe(0);

    // 删除按钮走确认框，确认后行消失
    await row.getByText('删除', { exact: true }).click();
    // 表格操作删除走 Popconfirm（role=tooltip），不是 Modal
    const confirm = page.getByRole('tooltip');
    await expect(confirm.getByText(/确定删除/)).toBeVisible();
    await confirm.getByRole('button', { name: /确\s*定/ }).click();
    await expect(row).toBeHidden({ timeout: 15_000 });

    const afterDelete = await apiFetch<PostListResponse>(
      `/api/system/post/list?page=1&pageSize=50&code=${code}`,
    );
    expect(afterDelete.data.items).toHaveLength(0);

    // 有在岗用户的岗位删除被后端拦截，并提示具体人数
    const architectRow = page.locator('tr', { hasText: '架构师' }).first();
    await architectRow.getByText('删除', { exact: true }).click();
    await page
      .getByRole('tooltip')
      .getByRole('button', { name: /确\s*定/ })
      .click();
    await expect(page.getByText(/仍有 2 个用户在使用/)).toBeVisible({
      timeout: 10_000,
    });
  } finally {
    if (!postId) {
      const list = await apiFetch<PostListResponse>(
        `/api/system/post/list?page=1&pageSize=50&code=${code}`,
      ).catch(() => undefined);
      postId = list?.data.items[0]?.id;
    }
    if (postId) {
      await apiFetch(`/api/system/post/${postId}`, { method: 'DELETE' });
    }
  }
});

test('岗位管理：成员抽屉可查在岗用户，停用需二次确认', async ({ page }) => {
  const architectId = '22222222-2222-4222-8222-222222222201';
  try {
    await login(page);
    await page.goto('/system/post');
    await expect(page.getByText('岗位列表')).toBeVisible({ timeout: 30_000 });
    const architectRow = page.locator('tr', { hasText: '架构师' }).first();
    await expect(architectRow).toBeVisible();

    // 成员入口打开抽屉，展示在岗用户与部门
    await architectRow.getByText('成员', { exact: true }).click();
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByText('成员 · 架构师')).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      drawer.locator('tr', { hasText: 'vben' }).first(),
    ).toBeVisible();
    await drawer.locator('button').first().click();
    await expect(drawer).toBeHidden({ timeout: 10_000 });

    // 停用仍有在岗用户的岗位，先弹二次确认
    await architectRow.getByText('修改', { exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '修改岗位' });
    await expect(dialog).toBeVisible();
    await dialog.getByText('已禁用', { exact: true }).first().click();
    await dialog.locator('button', { hasText: /确\s*认/ }).click();
    await expect(page.getByText(/该岗位仍有 2 个在岗用户/)).toBeVisible({
      timeout: 10_000,
    });
    await page
      .getByRole('dialog', { name: '停用岗位' })
      .getByRole('button', { name: /确\s*定/ })
      .click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(architectRow.getByText('已禁用').first()).toBeVisible({
      timeout: 10_000,
    });
  } finally {
    await apiFetch(`/api/system/post/${architectId}`, {
      body: JSON.stringify({ status: 1 }),
      headers: { 'content-type': 'application/json' },
      method: 'PUT',
    }).catch(() => undefined);
  }
});
