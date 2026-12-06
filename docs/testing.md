# 测试说明

本文说明系统管理模块的单测、API E2E、浏览器 E2E 如何运行，以及 CI 中的执行顺序和常见问题。

## 1. 测试分层

| 层级 | 位置 | 数量（2026-12-07） | 覆盖内容 |
| --- | --- | --- | --- |
| 后端单测 | `apps/api/src/**/*.spec.ts` | 13 个套件 / 55 个用例 | 登录、改密、权限、数据范围、用户、角色、菜单、部门、字典、日志、导入导出 |
| API E2E | `tests/e2e/api.spec.ts` | 9 个用例 | 健康检查、登录日志、用户列表、CSV 导出、角色对比、用户历史、角色复制、退出/刷新日志 |
| 浏览器 E2E | `tests/e2e-ui/ui.spec.ts` | 1 个主用例 | 真实登录 → 用户新增/修改 → 操作历史 → 登录日志 → 删除 |

浏览器 E2E 的 1 个用例是一条完整业务链路，内部包含 6 个阶段，不是只验证页面能打开。

## 2. 前置条件

- Node.js 22、pnpm 11。
- PostgreSQL 与 Redis 已启动，迁移已执行：

```bash
pnpm --filter @vben/api migration:run
```

- API 默认 `http://127.0.0.1:5320`，Web 默认 `http://127.0.0.1:5777`。
- 演示账号 `vben / 123456`。该账号只用于本地和 CI，不要在公网环境使用。

## 3. 后端单测

```bash
pnpm -F @vben/api exec jest --runInBand
```

预期：13 个套件、55 个用例全部通过。单测不依赖正在运行的 API，但部分用例需要测试数据库配置。

## 4. API E2E

先启动 API：

```bash
pnpm -F @vben/api dev
# 或使用构建产物
pnpm -F @vben/api build && node apps/api/dist/main.js
```

另开终端执行：

```bash
pnpm exec playwright test --config=playwright.e2e.config.ts
```

预期：9/9 通过。可通过环境变量覆盖地址与账号：

```bash
API_BASE_URL=http://127.0.0.1:5320 \
E2E_USERNAME=vben \
E2E_PASSWORD=123456 \
pnpm exec playwright test --config=playwright.e2e.config.ts
```

## 5. 浏览器 E2E

浏览器 E2E 使用真实登录页、真实前端和真实 API，不使用接口注入 token。

首次运行先安装 Chromium：

```bash
pnpm exec playwright install chromium
```

确保 API（5320）已启动，然后执行：

```bash
pnpm exec playwright test --config=playwright.ui.config.ts
```

本地默认复用 `http://127.0.0.1:5777` 上已启动的 Web；如果该端口没有服务，Playwright 会通过 `webServer` 自动启动 Vite。需要换端口时：

```bash
WEB_BASE_URL=http://127.0.0.1:5778 \
pnpm exec playwright test --config=playwright.ui.config.ts
```

`playwright.ui.config.ts` 会从 `WEB_BASE_URL` 解析端口，并用同一端口启动 Vite。

### 5.1 用例流程

1. 打开 `/auth/login`，填写 `vben / 123456`，拖动滑块并登录。
2. 进入 `/system/user`，点击“新增用户名”。
3. 在抽屉中填写用户名、登录账号、密码，部门选择“总部”，提交。
4. 用登录账号搜索，点击“修改”，修改用户名并保存。
5. 打开行操作的“操作历史”，断言同时包含“新增”和“修改”。
6. 进入 `/system/log`，打开“登录日志”，断言包含 `vben` 和“登录成功”。
7. 回到用户列表，重新搜索测试账号，删除并确认。
8. `finally` 中通过 API 再清理一次 `e2e_ui_*` 测试用户。

测试账号格式为 `e2e_ui_<时间戳>`，每次运行独立生成。正常通过时用例会自行删除；异常中断时可能残留，可按第 7 节清理。

## 6. CI

`.github/workflows/ci.yml` 的执行顺序：

1. 安装依赖。
2. API / Web / Request 类型检查。
3. Jest 单测。
4. 构建 API 与 Web。
5. 启动 API，等待 `/api/health` 返回 200。
6. 运行 9 个 API E2E。
7. 安装 Chromium 及其系统依赖。
8. 运行浏览器 E2E；`CI=true` 时由 Playwright 自动启动 Vite，端口 5777。
9. 失败时上传 `test-results/` 和 API 日志。

CI 使用的数据库和 Redis 是 workflow 中的 service 容器，不连接本地环境。

## 7. 失败排查

- **登录超时**：确认 5320 的 API 和 5777 的 Web 都可访问；滑块必须拖到轨道右侧，测试中有 600ms 等待。
- **搜索后列表未过滤**：用户列表的搜索按钮文本是“搜 索”，仅按 Enter 不会提交；E2E 已改为点击按钮。
- **找不到“修改/详情”**：表格右侧固定列是独立渲染的，按行 `tr` 定位可能拿不到操作按钮；E2E 使用页面上第一个可见操作按钮。
- **删除确认点不到**：确认按钮实际文本是“确认”，不是“确 定”；以 `getByRole('button', { name: '确认' })` 为准。
- **抽屉关不掉**：操作历史和登录日志抽屉不响应 Escape；点击抽屉头部第一个按钮关闭。
- **残留测试用户**：登录后查询并删除：

```bash
curl -s 'http://127.0.0.1:5320/api/system/user/list?page=1&pageSize=50&username=e2e_ui' \
  -H "Authorization: Bearer <accessToken>"
```

拿到 `data.items[].id` 后逐个调用 `DELETE /api/system/user/:id`。

- **查看失败现场**：`test-results/` 下有失败截图、`trace.zip` 和 `error-context.md`；可用 `pnpm exec playwright show-trace <trace.zip>` 回放。

## 8. 当前结果

2026-12-07 本地复跑：

```text
Jest：13 suites / 55 tests passed
API E2E：9/9 passed
浏览器 E2E：1/1 passed（约 19 秒）
```

浏览器 E2E 同时用 `CI=1`、独立端口 5778 验证过自动启动 Web 的路径，用户已启动的 5777/5320 服务未被停止。
