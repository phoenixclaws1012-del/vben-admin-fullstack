# P1 回写飞书文档清单

> 飞书原文：<https://my.feishu.cn/docx/TJX5dAYtro0CgGxnhKIcxAMcnwc>
> 本文只列 P1 实现与原文不一致、需要回写的地方；飞书正文章节未改，文末追加了「15. P1 实现回写」「16. P1 收口记录」。
>
> 2026-12-10 已把第 1–5 节追加到飞书文末「15. P1 实现回写（2026-12-10）」；第 6、7 节仍待确认。
> 查询改写与发布门槛已追加到「16. P1 收口记录（2026-12-10）」，见第 8 节。

## 1. 定义表字段补 `routing_keywords`

原文第 3 章的定义表只有 `key/name/description/model/tools/...`，没有路由关键词字段；当前实现用 `sys_agent_definition.routing_keywords` 做规则路由。

建议在字段表增加：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `routing_keywords` | string[] | 否 | 规则路由关键词；命中唯一最高分直接选该 Agent，空数组则走小模型/描述路由 |

YAML 示例同步增加 `routing_keywords`。

## 2. 变更与生效补两条

原文已写“修改走版本号”“运行中的会话锁定启动时的版本”，但没写编辑已发布版本时的行为。建议补：

- 编辑 `published` 版本时，不原地修改，派生下一个 `draft` 版本；发布后才生效。
- 会话创建时落 `agent_key + agent_version`；老会话不再重新路由，换 Agent 需新建会话。

## 3. 流式协议补响应头

原文第 9 章只列了 chunk 类型，没有列响应头。当前实现：

- `x-agent-session-id`
- `x-agent-run-id`
- `x-agent-key`
- `x-agent-name`

建议在流式接口表或 chunk 表前补一行，前端用它显示当前 Agent 和排查 trace。

## 4. 菜单编号 215–219 已占用

原文第 4 章写“新菜单挂 215–219”，但现库：

| 菜单 | 现状                  |
| ---- | --------------------- |
| 215  | 岗位管理 `SystemPost` |
| 216  | 文件管理 `SystemFile` |
| 217  | Agent 顶级目录        |
| 218  | Agent 配置            |
| 219  | 运行与链路            |

建议改成：Agent 菜单用 217–219；知识库管理后续挂 `21805`，不要占用 215/216。

## 5. 工具权限的校验口径

原文第 5 章写“工具可见性按角色过滤”，但当前权限体系是 `sys_menu.auth_code`，角色先映射成权限码。建议明确：

- 工具的 `permission_code` 是菜单权限码，不是角色编码；
- 运行时用 `MenuService.codesForUser(user.roles)` 解析后再过滤工具与工具目录。

## 6. `timeout_ms` 默认值需要定

原文 YAML 示例是 `timeout_ms: 20000`；当前定义创建默认 `90000`，统计 Agent 也是 90000。两者需要统一：

- 如果按原文，代码默认改 20000；
- 如果保留 90000，原文示例和默认值说明要改。

这是口径选择，不自行改。

## 7. `knowledge_domains` 的 P2 缺口

原文第 3 章要求 `knowledge_domains` 参与检索 ACL，但第 6 章 `kb_document` 只有 `acl_scope` / `owner_dept_id`，没有“知识域”字段。P2 落库前必须二选一：

1. `kb_document` 增加 `domain_key`；
2. 暂时去掉 `knowledge_domains` 的过滤语义，只保留 `acl_scope`。

这是原文缺口，等确认后再迁移。

## 8. 查询改写与发布门槛的实现口径

这两项已落地，属于对原文的补充，不是冲突：

- 查询改写只对已有会话执行；新会话没有上下文，跳过。优先 `AGENT_ROUTER_MODEL`，不可用退回定义主模型，1000ms 超时沿用原文。
- 改写只进本轮上下文，PG 保留用户原话；每次请求多一条 `rewrite` span。
- 发布门槛同步跑 `sys_agent_eval_case` 的指标选择，低于 85% 返回 422；无启用用例时放行并 warning。
- 没有单独的报告表；若要求审计每次发布，需要再补报告表。这一条已写进飞书第 16 节。
