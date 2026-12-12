# 数据库迁移与初始化

> 数据源：`apps/api/src/database/data-source.ts`
> 迁移目录：`apps/api/src/database/migrations/`
> 原则：生产环境 `DB_SYNCHRONIZE=false`，所有表结构变更必须通过迁移

## 1. 迁移列表

| 迁移 | 作用 | 说明 |
| --- | --- | --- |
| `1796554214154-InitialSchema.ts` | 初始表结构 | 用户、角色、菜单、部门、字典 |
| `1796554300000-FixUserGenderDict.ts` | 修正性别字典 | 旧库：0 女/2 未知 → 0 未知/2 女，并交换存量用户 |
| `1796554400000-AddUserIntroduction.ts` | 用户简介 | `sys_user.introduction` |
| `1796554500000-CreateSysLogAndMenu.ts` | 操作日志 | `sys_log` 表、日志菜单和权限点 |
| `1796554600000-AddRoleDataScope.ts` | 角色数据范围 | `data_scope`、`dept_ids` |
| `1796554700000-AddUserMustChangePassword.ts` | 首次改密标记 | `sys_user.must_change_password` |
| `1796554800000-CreateLoginLog.ts` | 登录日志 | `sys_login_log` 表及时间/账号索引 |
| `1796554900000-AddLogTargetIds.ts` | 操作日志对象 | `sys_log.target_ids` jsonb 数组及 GIN 索引 |
| `1796555000000-AddDeptContact.ts` | 部门联系方式 | `sys_dept.phone`、`sys_dept.email` |
| `1796555100000-AddUserAvatar.ts` | 用户头像 | `sys_user.avatar` |
| `1796555200000-BindDeptLeader.ts` | 部门负责人外键 | `sys_dept.leader_id` 及索引，按姓名回填 |
| `1796555250000-SysLogArchive.ts` | 日志归档表 | 补建 `sys_log_archive`（此前只由开发环境 synchronize 建出） |
| `1796555300000-TrimDemoData.ts` | 精简演示数据 | 只留 5 个部门、5 个用户，重绑负责人，清空测试日志 |
| `1796555400000-DeptLeaderLog.ts` | 部门负责人变更记录 | 新增 `sys_dept_leader_log`，记录旧/新负责人与操作人 |
| `1796555500000-RoleScopeLog.ts` | 角色数据范围记录 | 新增 `sys_role_scope_log`，记录旧/新范围、部门列表与操作人 |
| `1796555600000-MenuTrash.ts` | 菜单回收站 | 新增 `sys_menu_trash`，保存删除快照与角色权限，支持恢复 |
| `1796555700000-SystemConfig.ts` | 系统参数 | 新增 `sys_config`，含唯一键与分类索引，内置项启动时补齐 |
| `1796555800000-SysNotice.ts` | 通知公告 | 新增 `sys_notice`、`sys_notice_read`，唯一键 `(notice_id,user_id)` 保证已读幂等 |
| `1796555900000-SysJob.ts` | 定时任务 | 新增 `sys_job`、`sys_job_log`，含处理器/状态/任务 ID 与时间索引 |
| `1796556000000-SysTransferTask.ts` | 导入导出任务 | 新增 `sys_transfer_task`，记录类型/模块/成功失败条数/错误文件与操作人 |
| `1796556100000-ConfigEncryption.ts` | 参数加密与审计 | `sys_config` 增加 `is_encrypted`；新增 `sys_config_log` 记录变更前后值与操作人 |
| `1796556200000-JobLockRetry.ts` | 任务锁与重试 | `sys_job` 增加 `retry_times/retry_interval`；`sys_job_log` 增加 `attempt/worker_id` |
| `1796556300000-TransferAsync.ts` | 导入导出异步化 | `sys_transfer_task` 增加 `payload/file_path/expires_at/retry_count/worker_id/started_at/finished_at` 与过期索引 |
| `1796556400000-TransferErrorPayload.ts` | 失败明细留存 | `sys_transfer_task` 增加 `error_payload`（加密的失败行，供重导与明细分页） |
| `1796556500000-MenuGrouping.ts` | 系统管理菜单分组 | 新增 4 个二级目录（220–223），14 个子菜单改挂分组并同步排序；按已有子菜单给非超管角色补目录 ID |
| `1796556600000-AdminPermissionAlign.ts` | 管理员权限对齐 | 按当前种子快照给 `admin` 补齐缺失的菜单与按钮 ID（不含超管专属 210/211），幂等合并、不删已有授权 |
| `1796556700000-ViewGroupingPaths.ts` | 页面目录与分组对齐 | 14 个系统管理页面的 `component` 改为 `views/system/<分组>/<模块>`，访问路径 `/system/xxx` 不变 |
| `1796556800000-SanitizeNoticeContent.ts` | 历史公告正文清洗 | 按富文本白名单重写 `sys_notice.content`，去掉脚本、事件属性与危险链接；纯文本正文保持不变 |
| `1796556900000-SysPost.ts` | 岗位管理 | 新增 `sys_post`、`sys_user.post_ids`；写入菜单 215/21501–21503、`admin` 的 List+Edit 权限与 4 个演示岗位，并按用户名给演示账号补岗位 |
| `1796557000000-SysFile.ts` | 文件管理 | 新增 `sys_file` 元信息表（`storage_key` 唯一，`hash`/`biz_type` 索引）；写入菜单 216/21601–21602 与 `admin` 的 List+Upload 权限；建表与菜单均幂等 |
| `1796641000000-AgentCoreSchema.ts` | Agent 会话与追踪 | `sys_agent_session/message/artifact/run/span`；会话状态、消息序号唯一、run/span 索引；含 3 会话/3 消息/2 artifact/1 run/6 span 演示数据 |
| `1796642000000-AgentConfigSchema.ts` | Agent 配置 | `sys_agent_definition/tool/model_provider/model/metric_definition`；definition 唯一 `key`、model 唯一 `key`；5 工具/3 定义/5 指标演示数据，模型 `api_key_cipher` 留空 |
| `1796643000000-AgentMemoryEval.ts` | 长期记忆与评测 | `sys_agent_user_memory`（用户+Agent 唯一）、`sys_agent_eval_case`；3 条记忆、5 条评测用例 |
| `1796644000000-AgentMenu.ts` | Agent 菜单与授权 | 顶级目录 217（Agent）+21701（工作台）、218（配置目录）+21801–21804 及按钮、219（运行记录）；给 `admin` 授权 List/Edit，不含发布与删除 |
| `1796645000000-AgentModelPricing.ts` | 模型缓存命中价 | `sys_agent_model` 增加 `price_cached_in`，每 1M token 口径，老数据默认 0 |
| `1796646000000-KnowledgeBase.ts` | P2 知识库基础表 | `kb_document`/`kb_chunk`/`kb_ingest_task`；启用 `vector`、`pg_trgm`，HNSW cosine 与正文 GIN 索引；ACL 用 `acl_scope` + `owner_dept_id`，不建 domain_key |
| `1796647000000-KnowledgeDocumentFile.ts` | 知识库文件关联 | `kb_document.file_id` 绑定 `sys_file`，避免上传文件被临时清理 |
| `1796648000000-KnowledgeSearchTool.ts` | 知识检索工具 | 登记 `search_knowledge` 与 `Agent:Knowledge:Search`，追加统计 Agent 工具白名单和提示词 |
| `1796649000000-KnowledgeMenu.ts` | 知识库菜单 | 新增 21805 菜单与上传/重建/删除/检索按钮，授权 admin/super |
| `1796656000000-MetricScopePolicy.ts` | 指标范围策略收回代码 | 删除 `sys_metric_definition.scope_tag`，范围改由取数表策略决定；日志/任务表补 `user_id` / `operator_id` 索引 |
| `1796657000000-MetricSemanticFields.ts` | 指标结构化语义 | 增加 `aggregation` / `measure` / `filters`；`COUNT(*)` 与 `COUNT(*) FILTER (WHERE status = 0)` 回填为结构化口径，其余保留 `custom` |
| `1796658000000-ToolLifecycle.ts` | 工具配置生命周期 | `sys_agent_tool` 增加版本、负责人、风险等级、弃用、最近修改人；新建 `sys_agent_tool_revision` 不可变快照，并为存量工具补 v1 |
| `1796659000000-AgentFeedback.ts` | 运行反馈 | 新建 `sys_agent_feedback`（run 唯一、问答快照、处理状态）；`sys_agent_message` 增加 `run_id` 与索引，历史消息精确关联运行 |
| `1796640000000-PasswordUpdatedAt.ts` | 密码更新时间 | `sys_user` 增加 `password_updated_at`，默认当前时间；已有用户迁移时统一回填为迁移时间 |

## 2. 新库初始化

### 2.1 构建机 / 有源码的环境

```bash
# 1. 配置 apps/api/.env，确保 DB_SYNCHRONIZE=false
# 2. 执行全部迁移
pnpm --filter @vben/api migration:run

# 3. 启动 API，SeedService 在空表时写入种子数据
pnpm --filter @vben/api start:prod
```

### 2.1.1 演示数据

种子只写「够演示、看得清」的最小集合（`apps/api/src/seed/seed-data.ts`）：

- 部门：总部 → 研发中心（前端组、后端组）、产品设计部
- 用户：`vben`（超管）、`admin`（管理员）、`jack`（普通用户）、何欣、刘洋（停用示例），密码均为 `123456`
- 负责人：总部→vben、研发中心→admin、产品设计部→何欣、前端组→jack、后端组→刘洋（停用，用于演示「负责人已停用」）
- 角色：`super/admin/user/guest`；字典：性别、通用状态、是否

### 2.2 2C2G 发布包（服务器只有产物）

发布包已经编译了 `dist/database/run-migrations.js`，服务器不需要源码和 `tsx`：

```bash
cd /opt/vben/current/api
node dist/database/run-migrations.js
systemctl start vben-api
```

顺序不能反：

- 先迁移，后启动 API；
- SeedService 只写数据，不建表；
- 如果先启动 API，表不存在会直接失败；
- 迁移可能先写入日志菜单 `207`，其余菜单由 API 启动时的 `SeedService.seedMenus()` 按 ID 补齐；登录日志迁移 `1796554800000` 在操作日志迁移之后执行；对象 ID 迁移 `1796554900000` 最后执行。迁移数量以第 1 节列表为准（当前 31 个）。

## 3. 旧库升级

```bash
# 升级前备份
pg_dump -h 127.0.0.1 -p 55432 -U vben -d vben_admin -Fc -f backup_before_migration.dump

# 查看待执行迁移
pnpm --filter @vben/api migration:show

# 执行迁移
pnpm --filter @vben/api migration:run
```

重点：

- `FixUserGenderDict` 已是幂等迁移：如果字典 0 已经是“未知”，不会再次交换用户性别。
- 旧库如果手工执行过性别数据修正，但 `migrations` 表没有记录，执行本迁移会先检查字典状态，避免二次翻转。
- 生产执行前必须在备份库演练一次，并核对 `sys_user.gender` 的数量分布。

岗位（`SysPost`）：

- 属于**有数据变更的迁移**：建表、加 `post_ids` 列、写菜单/权限/演示岗位。
- 菜单与岗位使用 `ON CONFLICT DO NOTHING`，`admin` 权限用 jsonb 合并判断，重复执行幂等；用户岗位只补 `post_ids='[]'` 的演示账号，不覆盖人工调整。

文件（`SysFile`）：

- 建表、索引、菜单与 `admin` 权限全部使用 `IF NOT EXISTS` / `ON CONFLICT`，可重复执行。
- 不写演示文件记录：文件本体不在仓库里，避免库里出现指向缺失文件的记录。
- 本地开发库若由 synchronize 建表，只需补菜单与权限 SQL，无需重复建表。

富文本正文（公告）：

- `SanitizeNoticeContent` 会遍历 `sys_notice`，按白名单重写正文，属于**有数据变更的迁移**，升级时先迁移、再启动 API。
- 清洗规则在 `apps/api/src/common/rich-text.util.ts`：保留 `p/br/hr/h1-h4/strong/em/u/s/code/pre/ul/ol/li/blockquote/a/img/span/mark`，外链自动补 `rel="noopener noreferrer" target="_blank"`，样式只留 `color/background-color/text-align`。
- 编辑器新增节点（表格、视频、附件等）时要同步扩白名单，否则保存后会被清洗掉。
- 本地开发库 `DB_SYNCHRONIZE=true`，不会执行这条迁移；种子与编辑器写入的正文不含可执行内容，无需手工处理。

## 4. 种子数据

SeedService 在应用启动时执行，幂等：

| 数据 | 行为                                                               |
| ---- | ------------------------------------------------------------------ |
| 菜单 | 按菜单 ID 补齐缺失项；已存在的不覆盖，即使表里已有部分菜单也会补写 |
| 部门 | `sys_dept` 为空时写入                                              |
| 角色 | `sys_role` 为空时写入                                              |
| 用户 | `sys_user` 为空时写入，默认密码 `123456`                           |
| 字典 | `sys_dict_type` 为空时写入                                         |

菜单不再以 `sys_menu` 是否为空作为整体跳过条件。历史库如果先由迁移写入了日志菜单 `207`，重启 API 后也会补齐 Dashboard、系统管理等其余种子菜单，不需要手工执行 SQL。

种子账号：

- `vben`：超级管理员
- `admin`：管理员
- `jack`：普通用户
- 默认密码均为 `123456`

**生产要求**：首次登录后立即修改默认密码。新建用户现在必须设置至少 8 位、包含字母和数字的初始密码，并在首次登录时强制改密；种子账号的 `must_change_password` 默认是 `false`，需要人工处理或禁用演示账号。

## 5. 回滚

```bash
# 构建机 / 有源码环境：只回滚最近一个迁移
pnpm --filter @vben/api migration:revert
```

2C2G 发布包不带 `src` 和 `tsx`，服务器不执行 `migration:revert`。确需回滚迁移时，在构建机连接目标库执行，并先备份。

注意：

- 回滚前先备份；
- 一次只回滚一个迁移，确认业务兼容后再继续；
- `FixUserGenderDict` 的 `down` 也会先判断字典状态，避免重复翻转；
- 生产回滚迁移属于高风险操作，需要人工审批。

## 6. 常见问题

**Q：启动时报“relation sys_user does not exist”？**

A：没有先执行迁移。生产环境不能靠 `DB_SYNCHRONIZE=true` 建表。

**Q：执行迁移后种子数据没有写入？**

A：部门、角色、用户、字典只在对应表为空时写入；菜单按 ID 补齐，已有菜单不会覆盖，缺失菜单会在 API 启动时补写。若菜单仍缺失，检查 `seed-data.ts` 中的菜单 ID 与数据库记录，以及 API 启动日志中是否有种子执行错误。

**Q：迁移记录表 `migrations` 是空的，但表已经存在？**

A：不要直接执行 `migration:run`，否则初始迁移可能重复建表。先核对实际表结构，手工登记已执行的迁移，或在备份库重建后重新迁移。

**Q：为什么生产必须关闭 `DB_SYNCHRONIZE`？**

A：自动同步可能在不确认的情况下改列、删列或改类型，且无法回滚。生产必须使用可审计的迁移文件。
