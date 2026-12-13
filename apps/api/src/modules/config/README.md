# config

系统参数：键值配置维护、公开参数下发、密码策略与敏感参数读码；参数变更留痕。

## 文件结构

| 文件 | 职责 |
| --- | --- |
| `config.controller.ts` | `system/config` 路由 |
| `config.service.ts` | `SystemConfigService`：业务读取（`getString` 等）与密码策略 |
| `config-admin.service.ts` | `ConfigAdminService`：创建、列表、更新、删除、敏感值明文 |
| `config-log.service.ts` | `ConfigLogService`：变更记录写入（打码）与分页查询 |
| `config-cache.service.ts` | `ConfigCacheService`：全量参数缓存（只存密文）、公开参数、缓存失效 |
| `config-bootstrap.service.ts` | 启动自检：补内置项、校验密钥、迁移历史明文 |
| `config.constants.ts` | 内置参数清单、缓存键、密文相关常量 |
| `config-value.ts` | 纯函数：类型转换、值校验、随机密码、日志打码 |
| `config-crypto.util.ts` | 敏感值加解密（AES-GCM） |
| `dto/`、`entities/` | 入参与实体 |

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
- 缓存里只放密文，`getMap()` 读取时再解密，避免明文进 Redis。
- 敏感值更新传空串表示「不修改」，不要当成清空处理。
