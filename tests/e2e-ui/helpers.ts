import type { Page } from 'playwright/test';

import process from 'node:process';

import { expect } from 'playwright/test';

export const apiBase = process.env.API_BASE_URL ?? 'http://127.0.0.1:5320';

/**
 * 通过登录页完成一次真实登录。
 *
 * 登录页带滑块验证，这里按可视区域拖动到轨道右侧；
 * 不使用接口注入 token，确保覆盖登录页本身。
 */
export async function login(page: Page) {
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

/** 通过接口获取超管 token，供测试数据准备与清理使用 */
export async function getApiToken(): Promise<string> {
  const response = await fetch(`${apiBase}/api/auth/login`, {
    body: JSON.stringify({ password: '123456', username: 'vben' }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  if (!response.ok) throw new Error(`登录接口失败：${response.status}`);
  const body = await response.json();
  return body.data.accessToken;
}

/** 调用后端接口并返回 JSON，避免每个用例重复拼 token */
export async function apiFetch<T = any>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = await getApiToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${apiBase}${path}`, { ...init, headers });
  if (!response.ok) {
    throw new Error(`${init.method ?? 'GET'} ${path} 失败：${response.status}`);
  }
  return (await response.json()) as T;
}

interface DeptNode {
  children?: DeptNode[];
  id: string;
  name: string;
}

/** 在部门树中按名称查找节点 */
export function findDeptByName(
  nodes: DeptNode[],
  name: string,
): DeptNode | undefined {
  for (const node of nodes ?? []) {
    if (node.name === name) return node;
    const hit = findDeptByName(node.children ?? [], name);
    if (hit) return hit;
  }
  return undefined;
}
