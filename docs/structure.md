# 目录与模块化规范

适用范围：`apps/api/src`、`apps/web-admin/src`。

目标只有一个：**改某个功能时能在三次点击内定位到文件，而不是靠全文搜索猜。**

## 1. 一句话规则

- 后端：一个业务域一个目录；实体只在 `entities/`、DTO 只在 `dto/`，跨域只 import module，不按值 import 实体。
- 前端：一个页面一个目录，列表页只做编排；列、搜索、表单、纯逻辑各有固定位置。

## 2. 后端（NestJS）

### 2.1 目标结构

```text
apps/api/src/
  modules/
    agent/                     # Agent 域
      agent.module.ts          # 入口，只 imports / 汇总 exports（导出模块，不导出 provider）
      agent-entities.module.ts # agent_* / metric_* 全部实体，各 feature 统一 import
      entities/ dto/           # 实体与 DTO 唯一定义处
      core/                    # runtime/context/session/router/quota/trace/artifact 的 provider
      definition/ chat/ model/ tool/ eval/ trace/ artifact/
      runtime/ context/ session/ router/ quota/ replay/
    agent-tools/               # Agent 域工具体系：指标目录、SQL 守卫、只读池、tools/
    agents/statistics/         # 统计 Agent 的配置与评测集（不是 Nest 模块）
    audit/                     # Agent 操作审计（sys_agent_audit_log）
    knowledge/                 # 知识库域：entities/ dto/ + 解析 / 切片 / 向量 / 召回
    data-scope/                # 横切：数据范围（原始 SQL，不依赖业务实体）
    auth/ users/ roles/ depts/ posts/ menu/ dict/ config/ notice/ job/ log/
    files/ transfer/ csv/ dashboard/ monitor/ online/ cache/ misc/
    timezone/ health/          # system 域，扁平排列
  common/                      # 响应、异常、分页、装饰器
```

### 2.2 规则

1. **目录名 = 业务域名词**，路由前缀由 controller 决定（`system/<资源>`、`agent`、`agent/knowledge`）。目录名用资源集合（`users/roles/depts/posts`）或单数域名词（`menu/dict/job/config/log/notice`），**同一域内保持一致**；新增模块按所属域既有风格命名，不为了整齐而重命名既有目录（§7 D1）。
2. **每个 feature 的固定文件**：`x.module.ts`、`x.controller.ts`、`x.service.ts`、`entities/`、`dto/`、`*.spec.ts`。实体只能放 `<module>/entities/`（模块根或 `dto/` 下出现 `*.entity.ts` 会被 `check:structure` 拦），DTO 只能放 `dto/`，测试与被测文件同名同目录。
3. **controller 与 service 必须同层**。不允许 controller 在模块根、service 在子目录；一个 feature 的 service 超过 2 个才建子目录。
4. **依赖只能向下**：`common ← data-scope / audit ← 业务域`。模块之间只 import 对方的 module（或 module exports 的 service），**不按值 import 对方 entities**；`import type` 只借类型、不产生运行时依赖，允许，`check:structure` 会登记数量。
5. **域划分与边界**（`check:structure` 按这张表判定跨域）：

| 域 | 模块 | 说明 |
| --- | --- | --- |
| agent | `agent/`、`agent-tools/`、`agents/`、`audit/` | 表 `sys_agent_*`、`sys_metric_*` 统一在 `agent/entities/`；`agent-tools` 与 `audit` 是域内独立 Nest 模块，便于被任意 Agent 复用 |
| knowledge | `knowledge/` | 表 `kb_*`；向量模型与密钥经 `agent` 的 `AgentModelResolverService` 取，不注册 agent 实体 |
| platform | `data-scope/` | 横切，不依赖任何业务实体；用原始 SQL 读 `sys_role` / `sys_dept` |
| system | `auth/ users/ roles/ depts/ posts/ menu/ dict/ config/ notice/ job/ log/ files/ transfer/ csv/ dashboard/ monitor/ online/ cache/ misc/ timezone/ health/` | 系统管理域；用户 / 部门 / 角色 / 岗位天然互联，域内允许共享实体 |

6. **横切模块不依赖业务实体**。`data-scope` 不 import `depts` / `roles` 实体，用 `AuthUser` + 原始查询；`audit` 只暴露 service。
7. **一个模块一个 `README.md`**：职责、涉及的表、对外接口、依赖、已知坑，10–25 行。`check:structure` 会拦新增模块缺 README。
8. **组合根例外**：`src/seed/`、`src/database/data-source.ts`、`apps/api/scripts/*` 是应用装配与离线脚本，允许直接 import 实体；它们不算 `modules/` 之间的跨域依赖。

### 2.3 现状与迁移状态

迁移已全部落地（2026-12-12）：

| 项 | 状态 | 落点 |
| --- | --- | --- |
| `agent-core/` 改名 `agent/` 并按 feature 拆模块 | 完成 | `modules/agent/`：8 个 Nest 模块 + runtime/context/session/router/quota/replay 能力目录 |
| 实体统一 `entities/` | 完成 | 37 个实体全部在 `modules/*/entities/`，模块根 0 个 |
| `data-scope` 反向依赖 `depts` / `roles` 实体 | 完成 | 改 `DataSource` + 原始 SQL，module 去掉 `forFeature` |
| `knowledge` 直接注册 agent 模型表 | 完成 | 新增 `agent/model/model-resolver.service.ts`，knowledge 只注入 service |
| 模块 README | 完成 | 27 个 `modules/<module>/README.md` |
| Agent 域 DI 接线 | 完成 | `agent.module` 导出模块（Nest 不允许跨模块按类名再导出 provider）；`agent-tools` 补注册 `ToolReferenceService` / `ToolTrialService` 并改用 `AgentEntitiesModule` |

决定不做（理由见 §7）：

- 目录单复数批量重命名（`users/roles/depts/posts` → `user/role/dept/post`）。
- `modules/system/` 再分层。

## 3. 前端（Vue）

### 3.1 页面模板

```text
views/<domain>/<page>/
  list.vue          # 列表页：只做编排，≤ 400 行
  data.ts           # 列、搜索项、表单 schema、导出列、状态映射
  model.ts          # 纯逻辑：分组、payload、错误解析，可单测
  modules/          # 本页私有组件与 helper：表单、抽屉、弹窗、impact.ts
  __tests__/        # model.ts 的测试
```

非列表整页用 `index.vue`；命名规则只有这两类，不再出现第三种。

### 3.2 规则

1. **`list.vue` 硬上限 400 行**（script + template）。超过 300 行时优先考虑拆：列/搜索进 `data.ts`，表单进 `modules/`，计算进 `model.ts`；超过 400 行 `check:structure` 直接拦。
2. **配置与逻辑不写在 `.vue` 里**。列定义、搜索 schema、导出列进 `data.ts`；分组、提交体、错误解析进 `model.ts` 并配测试。
3. **页面私有组件与 helper 统一放 `modules/`**。`src/components/` 只放跨页共享组件（目前是 `table-toolbar`、`document-preview`、`message-bridge`）。
4. **页面之间不互相 import**。跨页面复用先提升到 `src/components/` 或 `views/<domain>/shared/`。
5. **API 按域拆目录 + barrel**。`api/system/*.ts` 与 `api/agent/*.ts` 均已按域拆分，页面统一从 `#/api/<domain>` 引入，不直接指向子文件。
6. **跨目录引用用 `#/` 别名**，相对路径只用于同页内。
7. **状态映射只有一处**。运行状态、定义状态、知识库状态、启停、链路类型统一在 `views/agent/shared/status.ts`（`runStatusMeta` / `definitionStatusMeta` / `knowledgeStatusMeta` / `enabledMeta` / `unknownMeta`），页面与抽屉不再各自写 `statusMeta`。

### 3.3 现状与迁移状态

已迁移（`components/` 已并入 `modules/`）：

| 页面 | 原行数 | 现在 | 新增文件 |
| --- | --- | --- | --- |
| `agent/definition` | 836 | 355 | `data.ts`、`model.ts`、`modules/definition-form.vue` |
| `agent/metric` | 605 | 269 | `data.ts`、`model.ts`、`modules/metric-form.vue` |
| `agent/model` | 568 | 370 | `data.ts`、`model.ts`、`modules/impact.ts`、`modules/delete-model-modal.vue`、`modules/test-result-content.vue` |
| `agent/run` | 480 | 333 | `data.ts`、`model.ts` |
| `agent/tool` | 416 | 204 | `data.ts`、`model.ts`、`modules/tool-form.vue`、`modules/tool-detail-drawer.vue` |
| `agent/knowledge` | 366 | 269 | `data.ts`、`model.ts` |
| `agent/audit` | 286 | 160 | `data.ts`、`model.ts` |
| `system/access/user` | 598 | 389 | `modules/batch-actions.ts`、`modules/use-dept-tree.ts` |

待迁移：无。`check:structure` 白名单已清空，`components/` 全部并入 `modules/`，`statusMeta` 已收敛到 `shared/status.ts`。

包级循环依赖已清零：`pnpm check:circular` 输出 “No circular dependencies found”。原先 6 条 form-ui（`types.ts` 反向依赖 `form-api.ts` / `form-render/utils.ts`）与 1 条 vxe-table（`types.ts ⇄ api.ts`）的纯类型回边按 §7 D6 拆除，未在扫描器里加 `ignore`。

后端 e2e 可真实执行：`pnpm -F @vben/api test:e2e` 启动完整 `AppModule`（含 Agent 工具链的 `ai` ESM 依赖），2 个 spec / 2 个用例全绿，处理方式见 §7 D7。

`@vben-core/form-ui` 单测不再有随机红：连续 5 轮 `16 files / 140 tests` 全绿（断言时序根因与实现侧竞态分别见 §7 D8）；`apps/api` 的 e2e 日志 0 条 ERROR（关闭时序见 §7 D9），单测基线仍是 73 suites / 528 tests。

`api/agent` 已拆为 11 个子文件 + barrel：`types.ts` 承载类型，函数按域归档，页面仍从 `#/api/agent` 引入。

存量白名单在 `scripts/check-structure.mjs`，**只允许缩小，不允许扩大**。

## 4. 新增功能检查清单

新增一个后端模块：

1. 建 `modules/<domain>/`，按 §2.1 放 6 类文件；实体进 `entities/`，DTO 进 `dto/`。
2. 需要别的域的数据：import 对方 module，注入它的 service；不要 import 对方实体（需要类型时用 `import type`）。
3. 列表接口标 `@ScopedList()` 或 `@GlobalList()`（`check:data-scope` 会拦）。
4. 新权限码写进 `seed-data.ts`，前端 `v-access`、后端 `@Permissions` 与菜单三方一致（`check:permissions` 会拦）。
5. 补 `README.md` 与 `*.service.spec.ts`，被 `pnpm -F @vben/api exec jest` 覆盖。
6. 跑 `pnpm check:structure`。

新增一个前端页面：

1. 建 `views/<domain>/<page>/`，按 §3.1 放文件。
2. 列与搜索项进 `data.ts`，不要写在 `list.vue`。
3. 工具栏用 `@/components/table-toolbar.vue`：文字按钮在左、圆形图标按钮在右，导入导出走右上角圆形图标。
4. 状态文案与颜色从 `views/agent/shared/status.ts` 取（Agent 页），不要新写映射表。
5. 跑 `pnpm check:structure`。

## 5. 迁移顺序

已全部执行完，顺序留档：

1. 立规范 + 代码地图 + `check:structure`（新代码生效，零风险）。
2. Agent 页面抽 `data.ts`（definition / metric / model / run / tool / knowledge / audit）。
3. `api/agent` 拆目录 + barrel。
4. `agent-core/` 改名 `agent/`、controller 归位、按 feature 拆 module；22 个模块实体上提 `entities/`。
5. `components/` 并入 `modules/`；`statusMeta` 收敛到 `views/agent/shared/status.ts`。
6. `data-scope` 解耦业务实体；`knowledge` 的模型配置改为走 agent 的 resolver。
7. 单复数重命名、`modules/system/` 分层：评估后决定不做（§7）。

## 6. 检查

```bash
pnpm check:structure
```

脚本检查 7 件事：

1. 列表页是否有同目录 `data.ts`；
2. 列表页是否超过 400 行；
3. 是否新建了页面内 `components/`；
4. `agent/` 根目录是否散放 controller / service；
5. 实体是否只放在 `<module>/entities/`；
6. 是否跨域按值 import 其他域的实体（`import type` 登记放行）；
7. 每个后端模块是否有 `README.md`。

存量页面按白名单放行，迁移完一处就从白名单删一处（目前为空）。

全量门禁：

```bash
pnpm check   # circular → dep → permissions → data-scope → structure → type → cspell
```

## 7. 决策记录

| 编号 | 决策 | 理由 |
| --- | --- | --- |
| D1 | 不做 `users/roles/depts/posts` → `user/role/dept/post` 的批量重命名 | 纯路径改动：4 个目录牵动上百处 import、全部文档路径与脚本，收益只是命名整齐；目录名与路由前缀本就允许不同（`system/user` 配 `users/`）。规范改为「同一域内命名一致」，新增模块按既有风格走，不为此重命名。 |
| D2 | 不做 `modules/system/` 分层 | 27 个模块已按域命名、依赖全部显式；再加一层只增加路径深度，不改善定位（§1 的三次点击目标已满足）。 |
| D3 | `agent-tools/` 保留为独立 Nest 模块，但归 Agent 域 | 工具体系不含 Agent 业务、可被任意 Agent 复用，独立模块便于 exports；表仍归 `agent/entities/`，域内共享实体符合 §2.2 第 5 条。 |
| D4 | `audit/` 归 Agent 域 | 表是 `sys_agent_audit_log`、路由是 `/agent/audit`、只服务 Agent 侧埋点；放 system 域会误导定位。 |
| D5 | 实体目录 `entities/` 一次性全量迁移，不留白名单 | 37 个实体位置可预测是「三次点击」的核心收益；纯搬运 + 全量测试覆盖，风险可控，且此后由 `check:structure` 持续拦截。 |
| D6 | 类型循环用「结构化契约接口 / 叶子文件」拆，不屏蔽扫描器 | 循环扫描按文件建图、不区分纯类型导入，`import type` 也照记；往 `ignoreDirs` 里塞包只是把问题藏起来。form-ui：`types.ts` 内定义 `FormApiContract`（`class FormApi implements FormApiContract` 在编译期兜底同步），`ExtendedFormApi = FormApiContract & { useStore }`；`useFormLabelWidth` 下移到 `form-render/use-form-label-width.ts` 叶子文件，`utils.ts` 保持同名 re-export。vxe-table：`ExtendedVxeGridApi` 外移到 `vxe-table/extended-api.ts`，`types.ts` 不再 import `api.ts`（也**不要**在 `types.ts` re-export，否则重建回边）。对外导出与类型行为不变。 |
| D7 | jest e2e 用 ts-jest 转译 ESM-only 依赖，不换框架 | `ai@7` 只发 ESM（连带 `@ai-sdk/*`、`@workflow/serde`、`eventsource-parser`），Jest 默认忽略 `node_modules` 转译，导致 `AppModule` 整包起不来。`apps/api/test/jest-e2e.json` 把 `transform` 扩到 `[tj]s`，`transformIgnorePatterns` 只放行这几个包（兼容 pnpm `.pnpm` 路径），配 `test/tsconfig.e2e.json` 开 `allowJs + isolatedModules`。单测 `jest`（rootDir `src`）配置不动，仍 73 suites / 528 tests；e2e 不许 skip 用例换绿。 |
| D8 | 表单异步校验的测试断言「等条件成立」，实现侧丢弃排队中的校验 | TanStack Form 的 async 校验先 `setTimeout(asyncDebounceMs, 默认 0)` 再 `await` 校验器，定时器注入点晚于 `flushPromises` 自带的那一个，单次 flush 是否赶上写回取决于微任务深度——这是 `form-ui` 那两条既有红用例（`respects blur…`、`useCustomFieldValue` 文案断言）的真实原因，不是校验逻辑错。测试侧改成 `vi.waitFor(...)` 等条件成立（断言内容一条没改、没有放宽），`reset` 用例额外放行一个宏任务做「不该冒错」的哨兵；实现侧 `invalidateFieldValidation()` 增加 abort 该字段排队中的异步校验——`reset()`/手动设错时，队列里那次校验会拿重置后的值重跑并写回，是真实竞态（点一下自定义组件后立刻 reset 会立刻弹必填错误）。 |
| D9 | `TransferWorkerService` 关闭时等在途调度、静默关闭期失败 | 原 `onModuleDestroy` 只 `clearInterval`，不处理在途 `tick()`；应用关闭时数据库/Redis 连接随各自模块 destroy 断开，在途 tick 落在死连接上就打出 `导入导出调度失败：Connection terminated` 的 ERROR（e2e 每个 spec 起一次 AppModule 就会看到）。改为记录 `runningTick`，destroy 先置 `shuttingDown`、清定时器，再 `await` 在途调度；关闭期间的失败不再按 error 记录（运行期失败照旧记 error），轮询间隔、认领与处理逻辑不变。 |
