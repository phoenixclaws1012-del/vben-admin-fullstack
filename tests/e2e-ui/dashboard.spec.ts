import { expect, test } from 'playwright/test';

import { apiFetch, login } from './helpers';

interface OverviewResponse {
  data: {
    collectedAt: string;
    kpi: {
      onlineSessions: number;
      totalUsers: number;
    };
  };
}

interface MineResponse {
  data: {
    kpi: {
      loginsToday: number;
      sessions: number;
    };
  };
}

/** 按标题定位 KPI 卡片，取卡片正文里的数字（数字动画结束后为终值） */
function kpiValue(page: import('playwright/test').Page, title: string) {
  return page
    .locator('[data-slot="card"]', { hasText: title })
    .first()
    .locator('[data-slot="card-content"] .text-xl');
}

test('工作台与运营概况：页面数字与接口聚合一致', async ({ page }) => {
  await login(page);

  // 登录后落在个人工作台（homePath=/dashboard/workspace）
  const mine = await apiFetch<MineResponse>('/api/system/dashboard/mine');
  await expect(page.getByText('最近登录')).toBeVisible({ timeout: 30_000 });
  // 数字会随登录次数变化，这里断言结构而不是固定值
  await expect(page.getByText(/今日登录 \d+ 次/)).toBeVisible();
  expect(mine.data.kpi.sessions).toBeGreaterThanOrEqual(1);
  await expect(page.getByText('快捷入口')).toBeVisible();
  await expect(page.getByText('未读公告').first()).toBeVisible();
  await expect(page.getByText('我的近 14 天登录与操作趋势')).toBeVisible();

  // 运营概况页：KPI、趋势、分布与最近操作
  await page.goto('/dashboard/analytics');
  await expect(page.getByText(/统计截至/)).toBeVisible({ timeout: 30_000 });
  for (const title of ['用户总数', '在线会话', '今日登录', '今日操作']) {
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText('近 14 天登录与操作趋势')).toBeVisible();
  await expect(page.getByText(/登录浏览器来源/)).toBeVisible();
  await expect(page.getByText(/操作模块分布/)).toBeVisible();
  await expect(page.getByText('最近操作', { exact: true })).toBeVisible();

  const overview = await apiFetch<OverviewResponse>(
    '/api/system/dashboard/overview',
  );
  const { onlineSessions, totalUsers } = overview.data.kpi;
  await expect(kpiValue(page, '用户总数')).toHaveText(String(totalUsers), {
    timeout: 10_000,
  });
  await expect(kpiValue(page, '在线会话')).toHaveText(String(onlineSessions), {
    timeout: 10_000,
  });

  // 刷新按钮重新拉取概况，不出现错误提示
  await page
    .getByRole('button', { name: /刷\s*新/ })
    .first()
    .click();
  await expect(page.getByText(/统计截至/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('加载失败，请稍后重试')).toBeHidden();
});
