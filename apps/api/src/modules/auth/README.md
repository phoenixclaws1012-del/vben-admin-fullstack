# auth

认证与登录态：登录、刷新令牌、登出、权限码查询、个人资料与头像上传；装配全局 JWT 守卫与权限守卫。

## 涉及的表

暂无自有实体；用户表、会话与登录日志分别在 `users`、`log` 等模块。

## 对外接口

- `auth` 前缀：`/auth/login`、`/auth/refresh`、`/auth/logout`、`/auth/captcha`、`/auth/codes`、`/auth/password`。
- `user` 前缀：`/user/info`、`/user/profile`、`/user/avatar`。
- 导出服务：`SessionService`，会话读写与巡检。

## 依赖

- `UsersModule`：账号校验、资料读写；`MenuModule`：聚合菜单与按钮权限码。
- `FilesModule`：头像上传、引用计数与旧头像释放。
- `LogModule`：写登录日志（可选注入）；`SystemConfigModule`：登录与密码策略配置。

## 已知坑

- refresh token 写 HttpOnly Cookie（`jwt`），安全标记随 `COOKIE_SECURE` 与生产环境决定。
- 登录失败次数、会话与会话索引存 Redis，不在本模块建表。
