/* oxlint-disable unicorn/no-thenable -- Joi.when 的 then/otherwise 是配置字段 */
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
  /** 允许跨域的前端地址，多个用逗号分隔；生产环境必填且不能为 * */
  CORS_ORIGIN: Joi.string()
    .allow('')
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().min(1).required(),
      otherwise: Joi.string().allow('').default(''),
    }),
  /** 是否启用 Swagger 文档；未配置时生产环境默认关闭 */
  SWAGGER_ENABLED: Joi.boolean().optional(),
  /** refresh token Cookie 是否只允许 HTTPS；未配置时生产环境默认开启 */
  COOKIE_SECURE: Joi.boolean().optional(),
  /** 是否信任反向代理的 X-Forwarded-For，部署在 Nginx/网关后时开启 */
  TRUST_PROXY: Joi.boolean().default(false),

  /** PostgreSQL 主机 */
  DB_HOST: Joi.string().default('127.0.0.1'),
  /** PostgreSQL 端口 */
  DB_PORT: Joi.number().port().default(55_432),
  /** PostgreSQL 用户名 */
  DB_USER: Joi.string().default('vben'),
  /** PostgreSQL 密码 */
  DB_PASSWORD: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.string().min(12).invalid('vben123456').required(),
    otherwise: Joi.string().default('vben123456'),
  }),
  /** PostgreSQL 数据库名 */
  DB_NAME: Joi.string().default('vben_admin'),
  /** 是否自动同步表结构；生产环境必须关闭并改用 migration */
  DB_SYNCHRONIZE: Joi.boolean()
    .default(true)
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.boolean().valid(false).required(),
    }),

  /** Redis 主机 */
  REDIS_HOST: Joi.string().default('127.0.0.1'),
  /** Redis 端口 */
  REDIS_PORT: Joi.number().port().default(56_379),
  /** Redis 密码，可为空 */
  REDIS_PASSWORD: Joi.string()
    .allow('')
    .default('vben123456')
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().min(8).invalid('vben123456').required(),
    }),

  /** access token 签名密钥 */
  JWT_ACCESS_SECRET: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.string().min(32).invalid('access_token_secret').required(),
    otherwise: Joi.string().default('access_token_secret'),
  }),
  /** refresh token 签名密钥 */
  JWT_REFRESH_SECRET: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.string().min(32).invalid('refresh_token_secret').required(),
    otherwise: Joi.string().default('refresh_token_secret'),
  }),
  /** access token 有效期 */
  JWT_ACCESS_EXPIRES: Joi.string().default('7d'),
  /** refresh token 有效期 */
  JWT_REFRESH_EXPIRES: Joi.string().default('30d'),

  /** Agent 模型网关密钥；库内未配置密文时回落到这里 */
  AGENT_MODEL_API_KEY: Joi.string().allow('').default(''),
  /** Agent 路由用模型 key */
  AGENT_ROUTER_MODEL: Joi.string().default('standard-chat'),
  /** 统计查询超时（毫秒） */
  AGENT_SQL_TIMEOUT_MS: Joi.number().integer().min(500).default(5000),
  /** 统计查询最多返回行数 */
  AGENT_SQL_MAX_ROWS: Joi.number().integer().min(1).max(1000).default(200),
  /** 只读库连接，未配置时复用 DB_* */
  AGENT_DB_HOST: Joi.string().allow('').optional(),
  AGENT_DB_PORT: Joi.number().port().optional(),
  AGENT_DB_USER: Joi.string().allow('').optional(),
  AGENT_DB_PASSWORD: Joi.string().allow('').optional(),
  AGENT_DB_NAME: Joi.string().allow('').optional(),
  /** artifact 落盘目录 */
  AGENT_ARTIFACT_DIR: Joi.string().default('storage/agent-artifacts'),
  /** 单用户每日对话请求次数上限，0 或负数表示不限制 */
  AGENT_DAILY_REQUESTS_PER_USER: Joi.number().min(0).default(200),
  /** 单用户每日 token 合计上限（输入 + 输出），0 或负数表示不限制 */
  AGENT_DAILY_TOKENS_PER_USER: Joi.number().min(0).default(200_000),
  /** 单 Agent 每日折算成本上限，口径复用 run 成本公式，0 或负数表示不限制 */
  AGENT_DAILY_COST_PER_AGENT: Joi.number().min(0).default(5),

  /** 操作日志保留天数，0 表示不自动清理 */
  LOG_RETENTION_DAYS: Joi.number().integer().min(0).default(180),
});
