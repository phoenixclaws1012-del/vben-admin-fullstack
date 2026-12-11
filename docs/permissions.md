# 权限码与角色

## 模型

- 权限以**菜单表**为唯一授权来源：`sys_menu.auth_code` 即权限码，`type=button` 的菜单代表按钮权限。
- 角色通过 `sys_role.permissions` 保存菜单 ID 数组；用户通过角色获得权限。
- 登录后 `GET /auth/codes` 返回权限码集合，前端 `v-access:code` 指令、`auth:` 标记据此控制按钮渲染。
- 后端以 `@Permissions('System:User:Create')` 校验接口，**不信任前端**。
- `super` 角色在鉴权与数据范围中按通配处理，不受菜单授权限制。

## 命名规范

```
System:<模块>:<动作>
```

模块用单数英文单词，动作固定为 `List` / `Create` / `Edit` / `Delete`。同一模块的页面权限使用 `List`。

## 权限码清单

系统管理下的菜单 ID 与权限码（数据库中真实对应关系）：

| 权限码 | 菜单 ID | 作用 |
| --- | --- | --- |
| （无，靠菜单分配） | 1 | 概览目录 |
| （无，靠菜单分配） | 101 | 分析页 |
| （无，靠菜单分配） | 102 | 工作台 |
| `System:Menu:List` | 201 | 菜单管理页面与列表 |
| `System:Menu:Create` | 20101 | 新增菜单/按钮 |
| `System:Menu:Edit` | 20102 | 修改菜单 |
| `System:Menu:Delete` | 20103 | 删除菜单 |
| `System:Dept:List` | 202 | 部门管理页面与列表 |
| `System:Dept:Create` | 20201 | 新增部门 |
| `System:Dept:Edit` | 20202 | 修改部门 |
| `System:Dept:Delete` | 20203 | 删除部门 |
| `System:Dict:List` | 203 | 字典管理页面、类型列表、导出、模板 |
| `System:Dict:Create` | 20301 | 新增字典类型/数据、导入 |
| `System:Dict:Edit` | 20302 | 修改字典、刷新缓存 |
| `System:Dict:Delete` | 20303 | 删除字典类型/数据 |
| `System:User:List` | 204 | 用户管理页面、列表/详情/历史/导出 |
| `System:User:Create` | 20401 | 新增用户、导入用户 |
| `System:User:Edit` | 20402 | 修改用户、批量启停、重置密码 |
| `System:User:Delete` | 20403 | 删除用户、批量删除 |
| `System:User:ResetPwd` | 20404 | 重置用户密码 |
| `System:Role:List` | 205 | 角色管理页面、列表/对比/成员 |
| `System:Role:Create` | 20501 | 新增角色、复制角色 |
| `System:Role:Edit` | 20502 | 修改角色与权限 |
| `System:Role:Delete` | 20503 | 删除角色 |
| `System:Dict:Data` | 206 | 字典数据页（隐藏在字典页内打开） |
| `System:Log:List` | 207 | 日志管理页面、操作/登录日志列表与导出 |
| `System:Log:Delete` | 20701 | 清空操作日志、登录日志 |
| `System:Config:List` | 208 | 参数配置页面与列表、公开参数 |
| `System:Config:Create` | 20801 | 新增参数 |
| `System:Config:Edit` | 20802 | 修改参数、恢复默认值 |
| `System:Config:Delete` | 20803 | 删除自定义参数 |
| `System:Config:Secret` | 20804 | 查看敏感参数明文 |
| `System:Online:List` | 209 | 在线用户列表 |
| `System:Online:ForceLogout` | 20901 | 强制下线 |
| `System:Monitor:Server` | 210 | 服务监控大盘 |
| `System:Cache:List` | 211 | 缓存分组列表 |
| `System:Cache:Clear` | 21101 | 按组清理缓存 |
| `System:Notice:List` | 212 | 公告列表、我的通知 |
| `System:Notice:Create` | 21201 | 新建公告 |
| `System:Notice:Edit` | 21202 | 修改公告 |
| `System:Notice:Delete` | 21203 | 删除公告 |
| `System:Notice:Publish` | 21204 | 发布/撤回公告 |
| `System:Job:List` | 213 | 定时任务列表与执行日志 |
| `System:Job:Create` | 21301 | 新建任务 |
| `System:Job:Edit` | 21302 | 修改任务、启停 |
| `System:Job:Delete` | 21303 | 删除任务 |
| `System:Job:Run` | 21304 | 立即执行一次 |
| `System:Transfer:List` | 214 | 导入导出中心列表与下载 |
| `System:Transfer:Create` | 21401 | 提交导入导出、重试失败行 |
| `System:Post:List` | 215 | 岗位管理页面与列表、用户表单下拉 |
| `System:Post:Create` | 21501 | 新增岗位 |
| `System:Post:Edit` | 21502 | 修改岗位 |
| `System:Post:Delete` | 21503 | 删除岗位 |
| `System:File:List` | 216 | 文件管理页面与列表、下载 |
| `System:File:Upload` | 21601 | 上传文件、调整引用计数 |
| `System:File:Delete` | 21602 | 删除文件、清理临时文件 |
| （无，靠菜单分配） | 217 | Agent 顶级目录 |
| `Agent:Workspace:Use` | 21701 | Agent 工作台、对话、续流与停止 |
| `Agent:Definition:List` | 21801 | Agent 定义列表 |
| `Agent:Definition:Edit` | 2180101 | 修改定义（提示词、模型、预算、工具） |
| `Agent:Definition:Publish` | 2180102 | 发布定义版本 |
| `Agent:Tool:List` | 21802 | 工具列表 |
| `Agent:Tool:Edit` | 2180201 | 启停工具、调整超时与审批策略 |
| `Agent:Metric:List` | 21803 | 指标列表 |
| `Agent:Metric:Create` | 2180301 | 新增指标 |
| `Agent:Metric:Edit` | 2180302 | 修改指标 |
| `Agent:Metric:Delete` | 2180303 | 删除指标 |
| `Agent:Model:List` | 21804 | 模型与供应商列表 |
| `Agent:Model:Edit` | 2180401 | 修改模型参数、启用/停用、维护供应商 |
| `Agent:Model:Create` | 2180402 | 新增模型、新增供应商 |
| `Agent:Model:Delete` | 2180403 | 删除模型；只授 `super` |
| `Agent:Knowledge:List` | 21805 | 知识库页面、列表、详情、切片与原件查看 |
| `Agent:Knowledge:Upload` | 2180501 | 上传文档 |
| `Agent:Knowledge:Reindex` | 2180502 | 重建索引 |
| `Agent:Knowledge:Delete` | 2180503 | 删除文档 |
| `Agent:Knowledge:Search` | 2180504 | 检索测试；同时是 `search_knowledge` 工具的权限 |
| `Agent:Run:List` | 219 | 运行记录、span 树与用量 |

## Agent 操作与权限码对应

- 评测用例：用例列表、立即评测用 `Agent:Definition:List`；新增 / 更新 / 删除用例用 `Agent:Definition:Edit`。
- 定义生命周期：单版本删除、删除全部版本、下线（撤回发布）、编辑定义用 `Agent:Definition:Edit`；发布用 `Agent:Definition:Publish`。
- 工具引用反查与工具试运行：用 `Agent:Tool:List`。
- 运行记录导出、链路（span 树）与汇总：用 `Agent:Run:List`。
- 重放历史运行：用 `Agent:Workspace:Use`。

## permissionScope 与系统 RBAC 的区别

- `Agent.permissionScope`（`all` / `role:xxx` / `dept:xxx`，多个值逗号并列）决定工作台能不能路由到该 Agent，是 **Agent 路由可见范围**，不是系统 RBAC 的数据范围（部门 / 本人那套见 [数据权限](./data-scope.md)）。
- 两套机制互相独立：permissionScope 控制“看得到哪个 Agent”，数据范围控制“Agent 工具取数能看哪些行”，不能互相替代。
- `super` 在两类判断里都直接放行。

## 种子角色默认权限

| 角色 | code | 数据范围 | 默认权限 |
| --- | --- | --- | --- |
| 超级管理员 | `super` | 全部数据 | 通配（菜单授权表仅用于展示） |
| 管理员 | `admin` | 全部数据 | 概览 + 系统管理全部菜单；**不含**任何“新增”按钮与日志清空 |
| 普通用户 | `user` | 仅本人 | 概览、分析页、工作台 |
| 访客 | `guest` | 仅本人 | 概览、工作台 |

`admin` 的定位是“可查看与维护、不可新建”：适合给运维/审计人员。需要新建能力时，在角色编辑里勾选对应按钮权限即可。

知识库权限由迁移 `1796649000000-KnowledgeMenu` 落地：`admin` 默认获得 5 个知识库菜单 ID（`21805`、`2180501`–`2180504`），`super` 按通配放行。

## 新增一个权限的完整流程

1. **建菜单**：新增迁移，向 `sys_menu` 插入 `type=button` 的记录，`parent_id` 指向所属页面菜单，`auth_code` 按规范命名；同时决定是否给 `admin` 角色补该菜单 ID（`super` 无需补）。
2. **后端校验**：在对应控制器方法加 `@Permissions('System:Xxx:Yyy')`。
3. **前端渲染**：按钮加 `v-access:code="'System:Xxx:Yyy'"`，或在路由/操作列配置里使用 `auth:`。
4. **跑校验**：`pnpm check:permissions`。脚本会扫描菜单种子/迁移、后端 `@Permissions`、前端权限字符串，任一方引用了不存在的权限码即报错。
5. **补文案与测试**：多语言文件加按钮文案；必要时在 `tests/e2e/api.spec.ts` 增加无权限 403 断言。

CI 的 `Permission codes` 步骤会执行第 4 步，权限码漂移会直接失败。

## 常见问题

- **按钮不显示**：先看 `GET /auth/codes` 是否包含该码，再看角色 `permissions` 是否含对应菜单 ID，最后确认前端用的是同一字符串。
- **接口 403 但按钮可见**：前端权限码与后端 `@Permissions` 不一致，跑 `pnpm check:permissions` 能定位。
- **改了权限码不生效**：菜单修改后需要用户重新登录（权限码在登录时下发）。
- **不要用角色 code 做权限判断**：除 `super` 通配外，业务逻辑一律走权限码，避免角色调整后逻辑失效。
