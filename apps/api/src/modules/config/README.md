# config

系统参数：键值配置维护、公开参数下发、密码策略与敏感参数读码；参数变更留痕。

## 涉及的表

| 表名             | 实体              |
| ---------------- | ----------------- |
| `sys_config`     | `ConfigEntity`    |
| `sys_config_log` | `ConfigLogEntity` |

## 对外接口

- `system/config` 前缀：列表、创建、更新、删除、`/:id/logs`、`/:id/secret`、`/public`、`/password-policy`。
- 导出服务：`SystemConfigService`，供登录、文件、会话等模块读取配置。

## 依赖

- `DataScopeModule`：管理接口走全局数据范围守卫。
- Redis（`RedisService`）：参数缓存。

## 已知坑

- 内置项只能改值，不能删、改键或改类型；敏感值列表打码，明文仅超管可查。
- 敏感值加密存储；开发环境允许回退密钥，生产必须显式提供（见 `config-crypto.util.ts`）。
