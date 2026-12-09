import { expect, test } from 'playwright/test';

import { apiFetch, login } from './helpers';

interface ConfigRow {
  configKey: string;
  configValue: string;
  id: string;
}

test('后台水印开关：开启后页面出现水印', async ({ page }) => {
  const list = await apiFetch<{ data: { items: ConfigRow[] } }>(
    '/api/system/config/list?page=1&pageSize=200',
  );
  const item = list.data.items.find(
    (row) => row.configKey === 'ui.watermark.enabled',
  );
  expect(item).toBeTruthy();
  const original = item.configValue;
  try {
    await apiFetch(`/api/system/config/${item.id}`, {
      body: JSON.stringify({ configValue: 'true' }),
      headers: { 'content-type': 'application/json' },
      method: 'PUT',
    });
    await login(page);
    await page.goto('/dashboard/workspace');
    await expect(
      page
        .locator(
          'div[style*="pointer-events: none"][style*="background-image"]',
        )
        .first(),
    ).toBeVisible({ timeout: 30_000 });
  } finally {
    await apiFetch(`/api/system/config/${item.id}`, {
      body: JSON.stringify({ configValue: original }),
      headers: { 'content-type': 'application/json' },
      method: 'PUT',
    });
  }
});
