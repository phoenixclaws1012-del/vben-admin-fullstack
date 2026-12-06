import process from 'node:process';

import { defineConfig } from 'playwright/test';

const webBaseURL = process.env.WEB_BASE_URL ?? 'http://127.0.0.1:5777';
const webPort = new URL(webBaseURL).port || '5777';

/**
 * 浏览器级 E2E：使用真实登录页和真实 API。
 *
 * 本地默认复用已启动的 5777 开发服务器；
 * CI 中由 webServer 自动启动，API 由 workflow 在前一步启动。
 */
export default defineConfig({
  testDir: './tests/e2e-ui',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: webBaseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { height: 900, width: 1440 },
  },
  webServer: {
    command: `pnpm --dir apps/web-admin exec vite --mode development --host 127.0.0.1 --port ${webPort}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    url: webBaseURL,
  },
});
