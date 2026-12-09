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
