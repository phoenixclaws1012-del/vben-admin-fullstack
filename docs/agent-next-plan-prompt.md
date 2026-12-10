# 下一步计划与交接提示词

写于 2026-12-10，P2 知识库主体收口之后。当前基线：`993782d`，28 + 正文档提交，后端 50 suites / 290 tests 全绿。

## 一、先回答一个问题：该不该进 P3

**不该。** `docs/agent-p2-plan.md` 写的三条触发条件，现在一条都没满足：

| 触发条件 | 现状 | 结论 |
| --- | --- | --- |
| 工具数逼近 8–10 个，工具选择准确率下降 | 6 个（`search_metrics` / `describe_metric` / `query_metric` / `render_chart` / `clarify` / `search_knowledge`） | 没到 |
| 知识片段污染统计上下文 | 4/4 注入用例通过，`note` 字段 + 提示词双重约束 | 未观测到 |
| 需要独立评测/发布/长任务循环 | 还是一次性问答 + 工具调用 | 不需要 |

而且第二条的"有没有污染"其实**没有量化证据**——没测过工具选对率。所以下一步的正确顺序是：先把 P2 的账补完并拿到数据，用数据决定要不要进 P3，而不是靠"感觉差不多了"。

## 二、下一阶段计划（按优先级）

### 批次 1：P2.5 欠账（必做，半天到一天）

**1.1 端到端工具选对率**

现在只有检索召回率，没有"模型在真实对话里有没有选对工具"的指标。这是判断 P3 的唯一硬依据，必须先补。

做法：20–30 条问题，覆盖三类——该查数（`query_metric`）、该查资料（`search_knowledge`）、该反问（`clarify`），再加少量"两者都沾边"的边界题。走真实 `/api/agent/chat` SSE，解析实际调用了哪个工具，统计选对率与误选分布。

落点：`apps/api/scripts/agent-tool-choice-eval.ts`，报告 `docs/reports/agent-tool-choice-eval.md`。判定只看**首个工具调用**，不评价后续轮次。

**验收**：整体选对率 ≥ 85%，边界题不出现"知识库题直接查表"或"查数题去检索文档"。低于则先改提示词与工具描述，不改架构。

**1.2 超时与中断用例**

现在没有测过模型超时、SSE 半途断开、embedding 超时这几种情况下用户看到什么。要保证的是：不静默返回空答案，有明确的重试提示。

落点：`agent-chat` 与 `knowledge/search` 两条链路的容错用例，单测层面覆盖即可，不必真打外部服务。

**1.3 飞书规范文档回写**

《Agent 接入规范 v1》里 P2.3–P2.5、切片质量、注入、压测几节还没写。这件事一直挂着，属于交付完整性问题，不做完 P2 不算结项。

### 批次 2：检索侧的两个已知瓶颈（按需，1 天）

**2.1 同句向量缓存**

压测结论很明确：瓶颈在外部 embedding，不在 pgvector。同一问句重复打会重复调外部接口，既是延迟也是配额。加一层缓存（进程内 LRU 或 Redis，键为归一化后的问题文本）能把 P95 再压一档，并顺带缓解 429。

**验收**：同一问题 10 次连续请求，只有 1 次真实调用外部接口；缓存命中时 P95 < 50ms。缓存要能按文档版本失效——文档重建后旧向量不能继续命中。

**2.2 OCR**

扫描件 PDF 现在是明确报错。**建议先不做**，除非真的出现扫描件需求。理由：OCR 要引外部服务或本地模型，成本和维护面都不小，而制度类文档基本都是电子版。先记录在案，等有真实文件再说。

### 批次 3：前端补一个口子（半小时）

公告富文本编辑器（`RichEditor`）没开图片上传按钮。上传目录受控出口改造后 `/uploads` 图片链路已经通了（前端 `signHtml` 会补 token），但编辑器里没有入口，等于链路空转。把图片上传接上，顺便端到端验证一次 `notice` 类型文件的匿名/鉴权分支。

### 批次 4：LangChain PoC（可选，半天，只为结掉这个争议）

你之前对"不用 LangChain"有异议，当时结论只有分析、没有实测。要么做一次 4 小时的对照实验把它钉死，要么明确写进"不做"并不再提。

做法：同一 golden set 30 条，用 `ParentDocumentRetriever` + `PGVectorStore` 起一个最小实现（不接进主链路，独立脚本），对比 Recall@1/@5 与 P95。预期结论是持平甚至略差（多一层 docstore 往返），但**用数据说话**。

不做的话，直接在 `docs/agent-p2-plan.md` 的"不做"里补一行理由，别留着悬案。

### 批次 5：P3 前置（数据触发，不预设时间）

只有当 1.1 测出选对率明显下降（比如 < 80%）或工具数涨到 8 个以上，才做 P3 骨架：

- 按领域拆子 Agent，**只以 agent-as-tool 暴露，最多一层**；
- 父 Agent 只做选择与结果汇总，不做 Supervisor 自主规划；
- 先做统计子 Agent 一个，验证编排成本，再考虑第二个。

这条现在不动手，写在这里是为了防止"顺手就上了"。

## 三、优先级一句话

**先补 1.1 工具选对率（拿数据）→ 1.2/1.3 收尾 → 2.1 缓存提性能 → 3 前端小口子 → 4 LangChain 了结 → 5 看数据再决定 P3。**

不建议先做的是 OCR 和 P3，两者都不缺需求、只缺理由。

---

## 四、交接提示词（可直接复制给新会话）

```text
你在维护 Vben Admin 全栈 Monorepo 的 Agent 管理后台，仓库在 /Users/y2001/code/agent/vben（Mac 本机，分支 main）。
先读 docs/agent-p2-plan.md、docs/agent-p2-changes.md、docs/agent-kb-rag-pipeline.md 建立上下文，再动手。

【当前基线】
- 最新提交 993782d；后端 50 suites / 290 tests 全绿；oxlint/eslint/stylelint 干净（仓库另有 2 条与本次无关的历史 lint error）。
- 知识库 P2 已完成：200 token 切片、40 重叠、伪标题识别、章节回带（700/3200）、双路召回 + RRF(k=60)、向量阈值 0.4、字面阈值 0.15。
- 指标：Recall@1 96.3% / @3 100% / @5 100% / MRR 0.9815；注入 4/4；压测 50 并发 P95 347.5ms。
- 工具 6 个：search_metrics / describe_metric / query_metric / render_chart / clarify / search_knowledge。

【本轮任务，按顺序做，一批一提交】
1. 新增 apps/api/scripts/agent-tool-choice-eval.ts：20-30 条问题覆盖三类（该查数 / 该查资料 / 该反问）+ 少量边界题，走真实 /api/agent/chat SSE，解析实际调用的首个工具，统计选对率与误选分布，报告写 docs/reports/agent-tool-choice-eval.md|.json。
2. 补超时与中断用例：模型超时、SSE 半程断开、embedding 超时，单测层面覆盖，要求是「不静默返回空答案、有明确重试提示」。
3. 同句向量缓存：键为归一化问题文本，进程内 LRU 或 Redis；文档重建后旧缓存必须失效。验收：同问题连打 10 次只真实调用 1 次外部接口，命中时 P95 < 50ms。
4. 公告富文本（RichEditor）接图片上传，打通 /uploads 图片链路的端到端验证。

【硬约束】
- 不引入 LangChain / LlamaIndex / MCP / A2A；检索层保持自写（ACL 在 SQL 里过滤是安全边界，不能套抽象层拉长审计路径）。
- 不改现有检索参数（200 token / 0.4 / RRF 60 / 700-3200），除非有 golden set 前后对比数据支撑。
- 不碰 src/modules/agent-tools 的工具实现语义，只允许改工具描述与提示词。
- 遵守仓库 lint：禁 console（脚本用 process.stdout.write）、数组用 toSorted()、模板字符串不拼接、测试名不以大写拉丁字母开头、commitlint scope 只认 @vben/api / @vben/web-admin。
- 小步提交，一个闭环一次 commit；提交信息写清「改了什么 + 为什么」。

【完成标准】
- pnpm -F @vben/api test 全绿，pnpm oxlint apps/api/src 无新增 error。
- 每项验收数字写进 docs/reports/ 对应报告，并在 docs/agent-p2-plan.md 补一节。
- 拿到工具选对率后，明确给出「是否进 P3」的结论与理由；若 < 80%，先改提示词与工具描述，不改架构。

【不要做】
- 不要做 OCR、不要做多 Agent 父子编排、不要做 Supervisor、不要做写工具、不要提前做 skill 按需加载。
- 不要为了通过测试而放宽断言或跳过用例。
```

## 五、环境备忘

- 仓库、Docker、运行中的服务都在 Mac 本机；`vm` 上没有这个仓库，跑命令前先确认环境。
- API `http://127.0.0.1:5320`，在 `apps/api` 下用 `node dist/main.js` 起，日志 `/tmp/vben-api.log`。
- 数据库容器 `vben-postgres` 端口 55432，Redis `vben-redis` 端口 56379。
- 登录 `admin` / `123456`（dev 关闭图形验证码）。
- 脚本必须 `cd apps/api` 后用 `pnpm exec tsx`，根目录 `pnpm -F` 透传参数要写 `-- --key value`。
