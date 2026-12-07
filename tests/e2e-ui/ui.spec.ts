import { expect, test } from 'playwright/test';

const apiBase = process.env.API_BASE_URL ?? 'http://127.0.0.1:5320';

/**
 * 通过登录页完成一次真实登录。
 *
 * 登录页带滑块验证，这里按可视区域拖动到轨道右侧；
 * 不使用接口注入 token，确保覆盖登录页本身。
 */
async function login(page: import('playwright/test').Page) {
  await page.goto('/auth/login');
  await page.locator('input[name="username"]:visible').fill('vben');
  await page.locator('input[name="password"]:visible').fill('123456');

  const slider = page.locator('[name="captcha-action"]:visible').first();
  await expect(slider).toBeVisible();
  // 滑块容器就是 action 的父节点，用它算右边界，避免依赖外层表单项宽度
  const track = slider.locator('xpath=..');

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const sliderBox = await slider.boundingBox();
    const trackBox = await track.boundingBox();
    if (!sliderBox || !trackBox) throw new Error('滑块尺寸不可用');

    const y = sliderBox.y + sliderBox.height / 2;
    await page.mouse.move(sliderBox.x + sliderBox.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(trackBox.x + trackBox.width + 20, y, { steps: 24 });
    await page.mouse.up();
    await page.waitForTimeout(400);

    const passed = await expect(page.getByText('验证通过'))
      .toBeVisible({ timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    if (passed) break;
    if (attempt === 2) throw new Error('滑块验证未通过');
  }

  await page.locator('button[aria-label="login"]').click();
  try {
    // 登录成功后还要拉取用户信息和菜单，CI 冷启动需要更长时间
    await expect(page).toHaveURL(/dashboard/, { timeout: 20_000 });
  } catch (error) {
    const body = await page.locator('body').innerText();
    throw new Error(
      `登录后仍停留在 ${page.url()}，页面文本：${body.replaceAll('\n', ' ').slice(0, 600)}`,
      { cause: error },
    );
  }
}

/**
 * 清理测试用户，避免 UI 失败时留下脏数据。
 */
async function deleteTestUser(username: string) {
  // 使用 Node 原生 fetch，不依赖 Playwright 的 request context；
  // 这样即使用例超时、context 已关闭，finally 里的清理仍能执行。
  const loginResponse = await fetch(`${apiBase}/api/auth/login`, {
    body: JSON.stringify({ password: '123456', username: 'vben' }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  if (!loginResponse.ok) return;
  const loginBody = await loginResponse.json();
  const token = loginBody.data.accessToken;
  const listResponse = await fetch(
    `${apiBase}/api/system/user/list?page=1&pageSize=50&username=${username}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!listResponse.ok) return;
  const listBody = await listResponse.json();
  const items = listBody.data.items ?? [];
  for (const item of items) {
    if (item.username !== username) continue;
    await fetch(`${apiBase}/api/system/user/${item.id}`, {
      headers: { Authorization: `Bearer ${token}` },
      method: 'DELETE',
    });
  }
}

test('登录 → 用户新增/修改/删除 → 操作历史与登录日志', async ({ page }) => {
  const suffix = Date.now();
  const username = `e2e_ui_${suffix}`;
  const name = `UI E2E ${suffix}`;
  const updatedName = `${name} 已修改`;

  try {
    await login(page);

    await page.goto('/system/user');
    await expect(page).toHaveURL(/\/system\/user/, { timeout: 15_000 });
    // 首次访问需要按需编译路由与页面，CI 冷启动会明显慢于本地
    await expect(page.getByText('用户列表')).toBeVisible({ timeout: 30_000 });
    await page.getByText('新增用户名').click();

    let dialog = page.getByRole('dialog');
    await expect(dialog.getByText('新增')).toBeVisible();
    const createInputs = dialog.locator('input');
    await createInputs.nth(0).fill(name);
    await createInputs.nth(1).fill(username);
    await createInputs.nth(2).fill('Abc12345');
    await createInputs.nth(3).click();
    await page.getByText('总部', { exact: true }).last().click();
    await dialog.locator('button', { hasText: '确 认' }).click();
    await expect(dialog).toBeHidden();

    const search = page.locator('input[name="username"]:visible').last();
    await search.fill(username);
    await page.locator('button', { hasText: '搜 索' }).first().click();
    await expect(page.getByText(username).first()).toBeVisible();

    await page.locator('button', { hasText: '修改' }).first().click();
    dialog = page.getByRole('dialog');
    await expect(dialog.getByText('修改')).toBeVisible();
    await dialog.locator('input').nth(0).fill(updatedName);
    await dialog.locator('button', { hasText: '确 认' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText(updatedName).first()).toBeVisible();

    await page
      .locator('button', { hasText: '详情' })
      .first()
      .locator('xpath=following-sibling::button[2]')
      .click();
    await page.getByText('操作历史').last().click();
    const history = page.getByRole('dialog').filter({ hasText: '操作历史' });
    await expect(history).toContainText('新增');
    await expect(history).toContainText('修改');
    await history.locator('button').first().click();
    await expect(history).toBeHidden();

    await page.goto('/system/log');
    await expect(page.getByText('操作日志')).toBeVisible({ timeout: 30_000 });
    await page.getByText('登录日志').last().click();
    const loginLog = page.getByRole('dialog').filter({ hasText: '登录日志' });
    await expect(loginLog).toBeVisible();
    await expect(loginLog).toContainText('vben');
    await expect(loginLog).toContainText('登录成功');
    await loginLog.locator('button').first().click();
    await expect(loginLog).toBeHidden();

    await page.goto('/system/user');
    await page.locator('input[name="username"]:visible').last().fill(username);
    await page.locator('button', { hasText: '搜 索' }).first().click();
    await expect(page.getByText(username).first()).toBeVisible();
    await page
      .locator('button', { hasText: '详情' })
      .first()
      .locator('xpath=following-sibling::button[2]')
      .click();
    await page.getByText('删除').last().click();
    await page.getByRole('button', { name: '确认' }).last().click();
    await expect(page.getByText(updatedName)).toHaveCount(0);
  } finally {
    await deleteTestUser(username);
  }
});
