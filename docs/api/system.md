# 系统管理接口

## 通用约定

- **Base URL**：`/api`，除登录外全部需要 `Authorization: Bearer <accessToken>`。
- **统一响应**：成功 `{ code: 0, data, error: null, message: "ok" }`；失败 `code: -1`，HTTP 状态同步为 400/401/403/404，`error` 为提示文案。
- **分页参数**：`page`（默认 1）、`pageSize`（默认 20，最大 200），返回 `{ items, total }`。
- **权限**：控制器方法上的 `@Permissions('System:Xxx:Yyy')` 对应菜单表 `auth_code`；`super` 角色在鉴权时按通配处理。
- **CSV 导出**：统一 UTF-8 BOM + CRLF，便于 Excel 直接打开；导出量上限见各接口说明。
- **审计**：写操作由全局拦截器写入 `sys_log`，记录操作人、模块、动作、目标 ID、IP、耗时、请求参数；覆盖范围仅 `/system/*`、`/user/profile`、`/auth/password`，`/api/agent/*` 不在内。

## 认证与个人中心

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/auth/captcha` | 公开 | 获取图形验证码；返回 `{ enabled, id, image, expiresIn }`，未开启时 `enabled=false` |
| POST | `/auth/login` | 公开 | 账号密码登录，返回 accessToken 并写入 refresh Cookie；开启验证码时需带 `captchaId`、`captchaCode` |
| POST | `/auth/refresh` | 公开（Cookie） | 使用 refresh Cookie 换新 accessToken |
| POST | `/auth/logout` | 登录 | 吊销 refresh token |
| GET | `/auth/codes` | 登录 | 当前用户按钮权限码列表 |
| PUT | `/auth/password` | 登录 | 修改密码，成功后吊销全部 refresh token |
| GET | `/user/info` | 登录 | 当前用户资料（含 avatar、角色名、homePath） |
| PUT | `/user/profile` | 登录 | 修改姓名、个人简介 |
| POST | `/user/avatar` | 登录 | 上传头像，`multipart/form-data` 字段 `file`；JPG/PNG/WebP，≤2MB；返回 `{ avatar: "/uploads/avatars/xxx.png" }` |

## 用户管理

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/system/user/list` | System:User:List | 分页查询，支持 username/name/status/deptId/roleCode/时间范围 |
| GET | `/system/user/:id` | System:User:List | 用户详情 |
| POST | `/system/user` | System:User:Create | 新增用户，初始密码需满足 8 位且含字母数字 |
| PUT | `/system/user/:id` | System:User:Edit | 修改用户，密码留空表示不变 |
| DELETE | `/system/user/:id` | System:User:Delete | 删除用户，禁止删除自己 |
| POST | `/system/user/batch/status` | System:User:Edit | 批量启停 |
| POST | `/system/user/batch/delete` | System:User:Delete | 批量删除 |
| GET | `/system/user/:id/history` | System:User:List | 用户操作历史 |
| GET | `/system/user/export` | System:User:List | 按筛选条件导出 CSV，最多 5000 条 |
| POST | `/system/user/import` | System:User:Create | 导入 CSV/XLSX，≤5MB，单次 200 行；允许部分成功，返回失败行与 `failedReport`（失败明细 XLSX 的 base64） |
| GET | `/system/user/import-template` | System:User:List | 下载 CSV 模板 |
| GET | `/system/user/import-template/xlsx` | System:User:List | 下载 XLSX 模板 |

## 角色管理

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/system/role/list` | System:Role:List | 分页查询角色 |
| GET | `/system/role/all` | System:Role:List | 全部启用角色，供用户表单选择 |
| POST | `/system/role` | System:Role:Create | 新增角色 |
| PUT | `/system/role/:id` | System:Role:Edit | 修改角色；`permissions` 传菜单 ID 数组 |
| DELETE | `/system/role/:id` | System:Role:Delete | 删除角色，存在成员时拒绝 |
| POST | `/system/role/:id/copy` | System:Role:Create | 复制角色，副本默认禁用 |
| GET | `/system/role/compare` | System:Role:List | 对比两个角色的权限差异 |
| GET | `/system/role/:id/users` | System:Role:List | 角色成员列表 |

角色权限树在保存前会展示新增/移除项（前端 diff 预览），便于确认变更。

## 菜单管理

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/system/menu/list` | System:Menu:List | 菜单树，支持 title/status/type 筛选 |
| POST | `/system/menu` | System:Menu:Create | 新增菜单/按钮，`type` 为 catalog/menu/button |
| PUT | `/system/menu/:id` | System:Menu:Edit | 修改菜单；权限码变更会影响按钮可见性 |
| DELETE | `/system/menu/:id` | System:Menu:Delete | 删除菜单，存在子节点时拒绝 |

## 部门管理

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/system/dept/list` | System:Dept:List | 部门树，按数据范围过滤 |
| POST | `/system/dept` | System:Dept:Create | 新增部门，支持 leader/phone/email |
| PUT | `/system/dept/:id` | System:Dept:Edit | 修改部门，禁止移动到自己的下级 |
| DELETE | `/system/dept/:id` | System:Dept:Delete | 删除部门，存在子部门或用户时拒绝 |

部门字段：`name`、`pid`、`leader`、`phone`、`email`、`sort`、`status`、`remark`。

## 字典管理

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/system/dict/type/list` | System:Dict:List | 字典类型分页 |
| GET | `/system/dict/type/code-exists` | System:Dict:List | 校验字典编码是否已存在，参数 `code` |
| POST | `/system/dict/type` | System:Dict:Create | 新增类型，编码唯一 |
| PUT | `/system/dict/type/:id` | System:Dict:Edit | 修改类型，改编码会同步数据 |
| DELETE | `/system/dict/type/:id` | System:Dict:Delete | 删除类型并级联删除数据 |
| GET | `/system/dict/data/list` | System:Dict:List | 按 `dictCode` 分页查询字典数据 |
| POST | `/system/dict/data` | System:Dict:Create | 新增字典数据 |
| PUT | `/system/dict/data/:id` | System:Dict:Edit | 修改字典数据 |
| DELETE | `/system/dict/data/:id` | System:Dict:Delete | 删除字典数据 |
| GET | `/system/dict/export` | System:Dict:List | 导出全部字典（类型 + 数据）CSV |
| GET | `/system/dict/import-template` | System:Dict:List | 下载导入模板（含示例行） |
| POST | `/system/dict/import` | System:Dict:Create | 导入 CSV/XLSX，≤5MB，单次 500 行；编码须已存在，同编码同键值更新 |
| POST | `/system/dict/refresh-cache` | System:Dict:Edit | 手动清理字典缓存并递增版本号 |
| GET | `/dict/all` | 公开 | 前台读取全部启用字典（60 秒缓存） |
| GET | `/dict/data` | 公开 | 按 `code` 查询单个字典的启用数据列表 |
| GET | `/dict/version` | 公开 | 字典版本号，用于前端判断是否需要刷新 |

## 日志管理

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/system/log/list` | System:Log:List | 操作日志分页，支持用户/模块/动作/状态/时间范围 |
| GET | `/system/log/archive` | System:Log:List | 归档日志分页，筛选参数同操作日志 |
| GET | `/system/log/login` | System:Log:List | 登录日志分页，支持账号/IP/状态/时间范围 |
| GET | `/system/log/export` | System:Log:List | 按筛选条件导出操作日志 CSV，最多 5000 条 |
| GET | `/system/log/login/export` | System:Log:List | 按筛选条件导出登录日志 CSV，最多 5000 条 |
| DELETE | `/system/log/clear` | System:Log:Delete | 清空操作日志 |
| DELETE | `/system/log/login/clear` | System:Log:Delete | 清空登录日志 |

操作日志 CSV 列：操作时间、操作账号、姓名、模块、动作、请求方法、请求路径、IP、IP 归属地、状态、HTTP 状态、耗时(ms)、目标ID、错误信息、请求参数。

登录日志 CSV 列：登录时间、登录账号、姓名、状态、结果说明、IP、IP 归属地、浏览器、操作系统、User-Agent。

- 列表返回 `ipLocation`：回环地址为“本机”，内网为“内网”；公网地址需设置 `IP_GEO_ENABLED=true` 才调用 `IP_GEO_API`（默认 ip-api.com）解析，结果缓存 Redis 7 天，失败返回空串。
- 导出会写一条 `action=export` 的操作日志，`params` 记录导出类型、筛选条件与条数，便于审计谁在何时导出了哪些日志。
- 日志归档：超过 `LOG_RETENTION_DAYS`（默认 180 天）的日志先复制到 `sys_log_archive`，成功后再从 `sys_log` 删除；归档失败不删原数据。归档表按 `LOG_ARCHIVE_RETENTION_DAYS`（默认 365 天）清理。每日定时执行，并在应用启动 30 秒后跑一次。

## 错误与排查

- 校验失败：HTTP 400，`error` 为 class-validator 的首条消息。
- 无权限：HTTP 403，`error` 提示缺少的权限。
- 数据范围外：HTTP 403，提示“无权访问该部门/用户”。
- 服务端异常：HTTP 500，`error` 为“服务内部错误”，真实堆栈只写服务端日志；前端 toast 会带 requestId，可用它检索日志。

## 其他模块

- Agent 接口见 [`./agent.md`](./agent.md)。
