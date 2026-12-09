import { Buffer } from 'node:buffer';

import { expect, test } from 'playwright/test';

import { apiFetch, login } from './helpers';

interface FileListResponse {
  data: {
    items: Array<{ id: string; name: string; url: string }>;
    total: number;
  };
}

test('文件管理：上传图片、列表回显并删除清理', async ({ page }) => {
  const name = `e2e-ui-${Date.now()}.png`;

  try {
    await login(page);
    await page.goto('/system/file');
    await expect(page.getByText('文件列表')).toBeVisible({ timeout: 30_000 });

    // 隐藏的 file input 由工具栏按钮触发，测试直接投放文件
    await page.locator('input[type="file"]').setInputFiles({
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        'base64',
      ),
      mimeType: 'image/png',
      name,
    });

    const row = page.locator('tr', { hasText: name }).first();
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row.getByText('公共文件')).toBeVisible();
    // 固定操作列由 vxe 单独渲染，按页面级可见按钮断言
    await expect(
      page.locator('button:visible').filter({ hasText: '预览' }).first(),
    ).toBeVisible();

    const list = await apiFetch<FileListResponse>(
      `/api/system/file/list?page=1&pageSize=20&name=${name}`,
    );
    expect(list.data.total).toBe(1);
    expect(list.data.items[0]?.url).toContain('/uploads/');

    // 删除走操作列内置 Popconfirm
    await page
      .locator('button:visible')
      .filter({ hasText: '删除' })
      .first()
      .click();
    const confirm = page.getByRole('tooltip');
    await expect(confirm.getByText(/确定删除/)).toBeVisible();
    await confirm.getByRole('button', { name: /确\s*定/ }).click();
    await expect(row).toBeHidden({ timeout: 15_000 });

    const after = await apiFetch<FileListResponse>(
      `/api/system/file/list?page=1&pageSize=20&name=${name}`,
    );
    expect(after.data.total).toBe(0);
  } finally {
    const list = await apiFetch<FileListResponse>(
      `/api/system/file/list?page=1&pageSize=20&name=${name}`,
    ).catch(() => undefined);
    for (const item of list?.data.items ?? []) {
      await apiFetch(`/api/system/file/${item.id}`, { method: 'DELETE' }).catch(
        () => undefined,
      );
    }
  }
});
