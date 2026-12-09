import { expect, test } from 'playwright/test';

import { apiFetch, findDeptByName, login } from './helpers';

test('部门管理：新增带负责人和联系方式的部门，删除后清理', async ({ page }) => {
  const suffix = Date.now();
  const name = `E2E部门${suffix}`;
  let deptId: string | undefined;

  try {
    await login(page);
    await page.goto('/system/dept');
    await expect(page.getByText('部门列表')).toBeVisible({ timeout: 30_000 });

    await page.locator('button', { hasText: '新增部门' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('新增')).toBeVisible();

    await dialog.getByLabel('部门名称').fill(name);
    // 负责人已改为下拉选择（ApiSelect）：输入关键字过滤后回车选中
    const leaderSelect = dialog.getByLabel('负责人', { exact: true });
    await leaderSelect.click();
    await leaderSelect.fill('Admin');
    await leaderSelect.press('Enter');
    const leaderText = await dialog
      .locator('[name="leaderId"] .ant-select-content')
      .innerText();
    const leaderName = leaderText.split('（')[0].trim();
    expect(leaderName).toBe('Admin');
    await dialog.getByLabel('联系电话').fill('13800009999');
    await dialog.getByLabel('联系邮箱').fill('e2e@example.com');
    await dialog.locator('button', { hasText: '确 认' }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    const row = page.locator('tr', { hasText: name }).first();
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row.getByText(leaderName)).toBeVisible();
    await expect(row.getByText('13800009999')).toBeVisible();

    const list = await apiFetch<{ data: any[] }>('/api/system/dept/list');
    deptId = findDeptByName(list.data, name)?.id;
    expect(deptId).toBeTruthy();
  } finally {
    if (deptId) {
      await apiFetch(`/api/system/dept/${deptId}`, { method: 'DELETE' });
    }
  }
});

test('字典管理：导入入口、缓存刷新与字典数据页可用', async ({ page }) => {
  await login(page);
  await page.goto('/system/dict');
  await expect(page.getByText('字典类型列表')).toBeVisible({
    timeout: 30_000,
  });

  // 导入已改为工具栏圆形图标按钮，按 title 定位
  await page.locator('.vxe-toolbar button[title="导入"]').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('批量导入字典')).toBeVisible();
  await expect(dialog.getByText(/单次最多 500 条/)).toBeVisible();
  await expect(dialog.getByText(/单行不超过 16KB/)).toBeVisible();
  await dialog.locator('button', { hasText: '关 闭' }).click();
  await expect(dialog).toBeHidden();

  await page.locator('button', { hasText: '刷新缓存' }).click();
  await expect(page.getByText('字典缓存已刷新')).toBeVisible({
    timeout: 10_000,
  });

  await page.getByText('字典数据').first().click();
  await expect(page).toHaveURL(/\/system\/dict\/data\//, { timeout: 15_000 });
  await expect(page.getByText('字典数据列表')).toBeVisible({
    timeout: 20_000,
  });
});

test('菜单管理：树表可搜索且可打开新增表单', async ({ page }) => {
  await login(page);
  await page.goto('/system/menu');
  const createButton = page.locator('button', { hasText: '新增菜单' });
  await expect(createButton).toBeVisible({ timeout: 30_000 });

  // 搜索走真实接口，验证菜单树筛选链路
  await page.getByLabel('标题').first().fill('日志管理');
  await page.locator('button', { hasText: '搜 索' }).first().click();
  await expect(page.locator('tr', { hasText: '系统管理' }).first()).toBeVisible(
    {
      timeout: 15_000,
    },
  );

  // 树表展开按钮依赖行 hover，这里改为验证新增表单渲染，避免依赖内部样式
  await createButton.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('菜单名称')).toBeVisible();
  await expect(dialog.getByText('权限标识')).toBeVisible();
  await dialog.locator('button').first().click();
  await expect(dialog).toBeHidden();
});

test('运维页面：在线用户、服务监控与缓存管理可用', async ({ page }) => {
  await login(page);

  await page.goto('/system/online');
  await expect(page.getByText('在线用户列表')).toBeVisible({
    timeout: 30_000,
  });
  const onlineRow = page.locator('tr', { hasText: 'vben' }).first();
  await expect(onlineRow).toBeVisible({ timeout: 15_000 });
  // 操作列是固定列，vxe 会渲染在独立的固定列表格里，不能按行内文本定位
  await expect(page.getByText('强制下线').first()).toBeVisible();
  await page.getByText('会话详情').first().click();
  await expect(page.getByText('User-Agent').first()).toBeVisible({
    timeout: 10_000,
  });
  await page.keyboard.press('Escape');

  await page.goto('/system/monitor');
  await expect(page.getByText('服务监控').first()).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('PostgreSQL')).toBeVisible();
  await expect(page.getByText('Redis', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('正常').first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('最近采样').first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('采集时间').first()).toBeVisible();

  await page.goto('/system/cache');
  await expect(page.getByText('缓存管理').first()).toBeVisible({
    timeout: 30_000,
  });
  const menuRow = page.locator('tr', { hasText: '菜单缓存' }).first();
  await expect(menuRow).toBeVisible({ timeout: 15_000 });
  const dictRow = page.locator('tr', { hasText: '字典缓存' }).first();
  await expect(dictRow.locator('button', { hasText: '清理' })).toBeDisabled();

  await menuRow.locator('button', { hasText: '清理' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/确定清理/)).toBeVisible();
  await dialog.locator('button', { hasText: '确 定' }).click();
  await expect(page.getByText(/已清理/)).toBeVisible({ timeout: 10_000 });
});

test('通知公告与定时任务页面可用', async ({ page }) => {
  const suffix = Date.now();
  const title = `E2E通知${suffix}`;
  let noticeId: string | undefined;

  try {
    await login(page);
    await page.goto('/system/notice');
    await expect(page.getByText('通知公告列表')).toBeVisible({
      timeout: 30_000,
    });

    await page.locator('button', { hasText: '新增通知' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('新增')).toBeVisible();
    await dialog.getByLabel('标题').fill(title);
    // 正文使用 VbenTiptap 富文本编辑器，直接写入 contenteditable
    await dialog.locator('.vben-tiptap-content').fill('E2E 创建的公告正文');
    await dialog.locator('button', { hasText: '确 认' }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    const row = page.locator('tr', { hasText: title }).first();
    await expect(row).toBeVisible({ timeout: 15_000 });

    const list = await apiFetch<{ data: { items: any[] } }>(
      `/api/system/notice/list?title=${encodeURIComponent(title)}`,
    );
    noticeId = list.data.items[0]?.id;
    expect(noticeId).toBeTruthy();

    // 固定列操作按钮在独立的固定表格中，发布走接口，页面刷新后校验状态
    await apiFetch(`/api/system/notice/${noticeId}/publish`, {
      method: 'POST',
    });
    await page.reload();
    await expect(
      page.locator('tr', { hasText: title }).first().getByText('已发布'),
    ).toBeVisible({ timeout: 15_000 });

    await page.goto('/system/job');
    await expect(page.getByText('定时任务列表')).toBeVisible({
      timeout: 30_000,
    });
    await expect(
      page.locator('tr', { hasText: '空闲会话巡检' }).first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('重试策略').first()).toBeVisible();

    await page.locator('button', { hasText: '新增任务' }).click();
    const jobDialog = page.getByRole('dialog');
    await expect(jobDialog.getByText('失败重试次数')).toBeVisible();
    await expect(jobDialog.getByText('重试间隔（秒）')).toBeVisible();
    await jobDialog.locator('button', { hasText: '取 消' }).click();
    await expect(jobDialog).toBeHidden({ timeout: 15_000 });

    await page.getByText('执行记录').first().click();
    await expect(page.getByText(/执行记录 - /).first()).toBeVisible({
      timeout: 15_000,
    });
  } finally {
    if (noticeId) {
      await apiFetch(`/api/system/notice/${noticeId}`, { method: 'DELETE' });
    }
  }
});

test('导入导出中心：任务列表与错误文件入口可用', async ({ page }) => {
  await login(page);
  await page.goto('/system/transfer');
  await expect(page.getByText('导入导出任务列表')).toBeVisible({
    timeout: 30_000,
  });

  // E2E 会不断新增任务，先按“部分成功”缩小到种子任务，避免被挤出第一页
  await page.getByLabel('状态').first().click();
  await page.getByText('部分成功', { exact: true }).last().click();
  await page.locator('button', { hasText: '搜 索' }).first().click();

  const row = page.locator('tr', { hasText: '部分成功' }).first();
  await expect(row).toBeVisible({ timeout: 15_000 });
  // 操作列是固定列，按文本定位下载入口
  await expect(page.getByText('失败明细').first()).toBeVisible();

  // 按类型筛选仍保留任务
  await page.getByLabel('类型').first().click();
  await page.getByText('导入', { exact: true }).last().click();
  await page.locator('button', { hasText: '搜 索' }).first().click();
  await expect(page.locator('tr', { hasText: '部分成功' }).first()).toBeVisible(
    { timeout: 15_000 },
  );
});

test('导入导出中心：失败明细可预览并重试失败行', async ({ page }) => {
  const suffix = Date.now();
  const fileName = `e2e-ui-retry-${suffix}.csv`;
  const csv = [
    '登录账号,姓名,初始密码,部门名称,角色编码,性别,状态,备注',
    `e2e_ui_bad_${suffix},界面重试,E2e12345,不存在的部门,user,男,启用,`,
  ].join('\r\n');
  const form = new FormData();
  form.set('file', new Blob([csv], { type: 'text/csv' }), fileName);
  const created = await apiFetch('/api/system/user/import', {
    body: form,
    method: 'POST',
  });
  const taskId = created.data.taskId;
  let task: any;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const detail = await apiFetch(`/api/system/transfer/detail/${taskId}`);
    task = detail.data;
    if (['failed', 'partial', 'success'].includes(task.status)) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  expect(task.status).toBe('failed');
  expect(task.canRetry).toBe(true);

  await login(page);
  await page.goto('/system/transfer');
  const row = page.locator('tr', { hasText: fileName }).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  // 操作列是固定列，vxe 会单独渲染一份，按按钮文本定位最新任务的操作
  await page.getByRole('button', { name: '失败明细' }).first().click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(fileName)).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByText('不存在的部门')).toBeVisible({
    timeout: 15_000,
  });
  await dialog.getByRole('button', { name: '重试失败行' }).click();
  await page
    .locator('.ant-modal-confirm-btns')
    .getByRole('button')
    .last()
    .click();
  await expect(page.getByText(/已提交重试/).first()).toBeVisible({
    timeout: 15_000,
  });

  const retryName = `${fileName.replace(/\.csv$/, '')}-retry.csv`;
  await expect(page.locator('tr', { hasText: retryName }).first()).toBeVisible({
    timeout: 30_000,
  });
});

test('参数变更记录：入口与脱敏字段可见', async ({ page }) => {
  await login(page);
  await page.goto('/system/config');
  await expect(page.getByText('参数列表')).toBeVisible({ timeout: 30_000 });

  await page.getByText('变更记录').first().click();
  await expect(page.getByText(/变更记录 - /).first()).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('变更前').first()).toBeVisible();
  await expect(page.getByText('变更后').first()).toBeVisible();
});

test('系统管理菜单分组：四个二级目录可见且分组页面直达', async ({ page }) => {
  await login(page);
  await page.goto('/system/user');
  await expect(page.getByText('用户列表')).toBeVisible({ timeout: 30_000 });

  // 系统管理默认展开，四个分组目录都应出现在侧边栏
  for (const group of ['权限与组织', '系统配置', '通知与任务', '运维监控']) {
    await expect(page.getByRole('menu').getByText(group).first()).toBeVisible();
  }

  // 分组只做收纳，页面仍走原绝对路径
  await page.goto('/system/transfer');
  await expect(page.getByText('导入导出任务')).toBeVisible({ timeout: 30_000 });
  await page.goto('/system/monitor');
  await expect(page.getByText('服务监控').first()).toBeVisible({
    timeout: 30_000,
  });
});
