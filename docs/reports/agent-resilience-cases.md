# Agent 与知识库超时、中断用例

生成时间：2026-12-10

验收口径：任何依赖超时或流中断都不能静默返回空答案，必须留下可重试的明确信号。

## 覆盖范围

| 场景 | 用例 | 期望 |
| --- | --- | --- |
| 模型超时 | `agent-runtime.service.spec.ts` | 写出 `data-error`（`UNAVAILABLE`）、`error` 与 `finish`，状态 `failed` |
| 客户端中途断开 | `agent-runtime.service.spec.ts` | 只写 `finish`、状态 `stopped`，不当作故障 |
| embedding 超时 | `knowledge-embedding.service.spec.ts` | 抛 `ServiceUnavailableException`，文案含「稍后重试」 |
| 两路召回都失败 | `knowledge-search.service.spec.ts` | 抛 503，不返回空数组 |
| 单路召回失败 | `knowledge-search.service.spec.ts` | 另一路有结果时照常返回 |
| 工具层兜底 | `search-knowledge.tool.spec.ts` | 返回 `RETRIEVAL_UNAVAILABLE` + 重试提示，不出现 `results: []` |

## 行为变化

- `KnowledgeSearchService.search` 记录向量召回与字面召回是否异常；两路都异常且合并结果为空时抛 `知识库检索暂时不可用，请稍后重试`。此前异常被 catch 成 `[]`，模型会回答「没找到」，把故障说成事实。
- `search_knowledge` 捕获上述 503，返回结构化错误与提示，模型应告知用户稍后重试，而不是补全常识。
- 模型超时与客户端断开的既有行为由运行时用例钉住，避免后续改动把 `finish` 丢掉。

## 回归结果

`pnpm -F @vben/api test`：51 suites / 298 tests 全绿。
