import Joi from 'joi';

/**
 * 环境变量校验规则。
 *
 * 使用 Joi 在应用启动阶段校验配置，缺少必填项或类型不正确时直接失败，
 * 避免把错误配置带到运行期。
 */
export const envValidationSchema = Joi.object({
  /** 运行环境 */
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  /** HTTP 监听端口 */
  PORT: Joi.number().port().default(5320),
  /** 对外访问地址，用于拼接上传文件 URL */
  PUBLIC_BASE_URL: Joi.string().uri().default('http://localhost:5320'),

  /** PostgreSQL 主机 */
  DB_HOST: Joi.string().default('127.0.0.1'),
  /** PostgreSQL 端口 */
  DB_PORT: Joi.number().port().default(55_432),
  /** PostgreSQL 用户名 */
  DB_USER: Joi.string().default('vben'),
  /** PostgreSQL 密码 */
  DB_PASSWORD: Joi.string().default('vben123456'),
  /** PostgreSQL 数据库名 */
  DB_NAME: Joi.string().default('vben_admin'),
  /** 是否自动同步表结构；生产环境应关闭并改用 migration */
  DB_SYNCHRONIZE: Joi.boolean().default(true),

  /** Redis 主机 */
  REDIS_HOST: Joi.string().default('127.0.0.1'),
  /** Redis 端口 */
  REDIS_PORT: Joi.number().port().default(56_379),
  /** Redis 密码，可为空 */
  REDIS_PASSWORD: Joi.string().allow('').default('vben123456'),

  /** access token 签名密钥 */
  JWT_ACCESS_SECRET: Joi.string().default('access_token_secret'),
  /** refresh token 签名密钥 */
  JWT_REFRESH_SECRET: Joi.string().default('refresh_token_secret'),
  /** access token 有效期 */
  JWT_ACCESS_EXPIRES: Joi.string().default('7d'),
  /** refresh token 有效期 */
  JWT_REFRESH_EXPIRES: Joi.string().default('30d'),
});
