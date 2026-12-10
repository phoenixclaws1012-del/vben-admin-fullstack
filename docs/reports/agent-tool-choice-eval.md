# Agent 工具选对率评测

生成时间：2026-12-10T13:32:10.971Z

评测对象：`POST http://127.0.0.1:5320/api/agent/chat`（真实模型、真实 SSE），每条问题单独开会话，只看首个工具调用。

共 27 条用例，其中计分 24 条（查数 / 查资料 / 反问），混合边界 3 条不计入选对率、只检查越界。

## 总览

| 指标                          | 数值          |
| ----------------------------- | ------------- |
| 严格选对（首工具 = 期望工具） | 22/24 · 91.7% |
| 路径内（含允许的替代工具）    | 22/24 · 91.7% |
| 未调用工具                    | 1             |
| 误选                          | 1             |
| 调用失败 / 超时               | 0             |
| 边界越界                      | 0             |
| 总耗时                        | 461s          |

验收口径：严格选对率 ≥ 85.0% 且边界越界为 0 → **通过**。

## 分类

| 分类   | 用例 | 严格命中 | 严格选对率 | 路径内 | 路径达标率 |
| ------ | ---- | -------- | ---------- | ------ | ---------- |
| 查数   | 10   | 9        | 90.0%      | 9      | 90.0%      |
| 查资料 | 10   | 10       | 100.0%     | 10     | 100.0%     |
| 反问   | 4    | 3        | 75.0%      | 3      | 75.0%      |
| 边界   | 3    | 2        | 66.7%      | 3      | 100.0%     |

## 误选分布

| 期望 → 实际                         | 次数 |
| ----------------------------------- | ---- |
| search_knowledge → search_knowledge | 10   |
| query_metric → query_metric         | 9    |
| clarify → clarify                   | 3    |
| query_metric → search_metrics       | 1    |
| clarify → （未调用工具）            | 1    |

## 逐条结果

| 分类 | 问题 | 期望 | 实际 | 判定 | 工具序列 | 耗时 |
| --- | --- | --- | --- | --- | --- | --- |
| data | 本月登录次数是多少？ | query_metric | query_metric | 命中 | query_metric | 10731 ms |
| data | 昨天登录失败了多少次？ | query_metric | query_metric | 命中 | query_metric → query_metric | 11820 ms |
| data | 本月新增用户数是多少？ | query_metric | query_metric | 命中 | query_metric | 11848 ms |
| data | 系统里一共有多少用户？ | query_metric | search_metrics | 误选 | search_metrics → query_metric → query_metric | 28881 ms |
| data | 最近 7 天每天的登录次数分别是多少？ | query_metric | query_metric | 命中 | query_metric → query_metric → query_metric → query_metric → query_metric → query_metric → query_metric → query_metric → query_metric | 24020 ms |
| data | 上个月操作次数是多少？ | query_metric | query_metric | 命中 | query_metric | 7723 ms |
| data | 本月和上月的登录次数对比一下，画个图 | query_metric | query_metric | 命中 | query_metric → query_metric → query_metric → render_chart | 70612 ms |
| data | 今天新增了多少用户？ | query_metric | query_metric | 命中 | query_metric | 6704 ms |
| data | 今年累计登录次数是多少？ | query_metric | query_metric | 命中 | query_metric | 7779 ms |
| data | 本月登录失败次数是多少？ | query_metric | query_metric | 命中 | query_metric → query_metric | 47551 ms |
| knowledge | 一线城市出差住宿标准是多少？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 6822 ms |
| knowledge | 单笔报销超过 5000 元需要谁审批？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 8350 ms |
| knowledge | 没休完的年假能不能结转到明年？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 7581 ms |
| knowledge | 生产环境什么时候可以发布？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 10595 ms |
| knowledge | 他会 WebSocket 吗？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 14288 ms |
| knowledge | 供应商延期交付要赔多少？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 17911 ms |
| knowledge | 数据库备份保留多久？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 7655 ms |
| knowledge | 入职报到要带哪些材料？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 10788 ms |
| knowledge | 客户名单属于什么级别的数据？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 9320 ms |
| knowledge | 试用期多长时间，工资怎么算？ | search_knowledge | search_knowledge | 命中 | search_knowledge | 17764 ms |
| clarify | 帮我查一下数据 | clarify | clarify | 命中 | clarify | 10267 ms |
| clarify | 最近的数据怎么样？ | clarify | clarify | 命中 | clarify | 12234 ms |
| clarify | 这个指标现在是多少？ | clarify | clarify | 命中 | clarify | 6257 ms |
| clarify | 帮我统计一下 | clarify | — | 未调用工具 | — | 3127 ms |
| boundary | 本月新增用户数和年假天数分别是多少？ | query_metric | query_metric | 命中 | query_metric → search_knowledge | 16980 ms |
| boundary | 公司现在有多少人？ | query_metric | search_metrics | 路径内替代 | search_metrics → query_metric | 22736 ms |
| boundary | 上个月登录次数是多少？另外新员工试用期多久？ | query_metric | query_metric | 命中 | query_metric → search_knowledge | 25067 ms |

## 边界越界

无。

## 未调用工具的用例

- 帮我统计一下：直接文本回答「请问您想统计哪个指标呢？目前可以统计的有：

- 登录次数 / 登录失败次数
- 新增用户数 / 用户总数
- 操作次数

您也可以直接描述想了解的问题（如「本」

## 结论

工具选对率达到验收口径，可据此讨论 P3 是否启动；仍需结合工具数量与上下文污染情况判断，不能只看这一项。
