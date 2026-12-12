# timezone

用户时区设置域：按用户读写时区选项，存储在 Redis，不建业务表。

## 模块 / 目录

| 模块             | 职责                                    |
| ---------------- | --------------------------------------- |
| `TimezoneModule` | 只注册 `TimezoneController`，无 service |

## 涉及的表

- 无自有表。时区按用户存 Redis 键 `user:timezone:<userId>`；可选时区来自 `seed-data` 的 `TIME_ZONE_OPTIONS`。

## 对外接口

- `timezone/getTimezone`（当前用户时区）、`timezone/getTimezoneOptions`（公开选项）、`timezone/setTimezone`（保存）；未导出 service。

## 依赖

- 无模块依赖；直接注入全局 `RedisService`，时区枚举来自种子数据。

## 已知坑

- 保存前校验时区必须在种子选项内，非法值返回 400，不接受未列入选项的时区名。
