import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';

/**
 * 只读查询池。
 *
 * 统计类查询走独立连接，不复用业务连接池：
 * 会话级 `default_transaction_read_only=on` + `statement_timeout`，
 * 再叠加 SQL 外层的 LIMIT，避免慢查询拖垮主库。
 */
@Injectable()
export class ReadonlyQueryService implements OnModuleDestroy {
  private readonly logger = new Logger(ReadonlyQueryService.name);

  private readonly pool: Pool;

  constructor(config: ConfigService) {
    const timeout = Number(config.get('AGENT_SQL_TIMEOUT_MS', 5000));
    this.pool = new Pool({
      database: config.get(
        'AGENT_DB_NAME',
        config.get('DB_NAME', 'vben_admin'),
      ),
      host: config.get('AGENT_DB_HOST', config.get('DB_HOST', '127.0.0.1')),
      max: Number(config.get('AGENT_DB_POOL_MAX', 5)),
      options: '-c default_transaction_read_only=on',
      password: config.get(
        'AGENT_DB_PASSWORD',
        config.get('DB_PASSWORD', 'vben123456'),
      ),
      port: Number(config.get('AGENT_DB_PORT', config.get('DB_PORT', 55_432))),
      statement_timeout: timeout,
      user: config.get('AGENT_DB_USER', config.get('DB_USER', 'vben')),
    });
    this.pool.on('error', (error) => {
      this.logger.error(`只读连接池异常：${error.message}`);
    });
  }

  /** 关闭连接池 */
  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  /**
   * 执行只读查询。
   *
   * @param sql SQL 文本，占位符为 $1..$n
   * @param params 参数
   */
  async query<T extends Record<string, unknown>>(
    sql: string,
    params: unknown[],
  ): Promise<T[]> {
    const result = await this.pool.query(sql, params as never[]);
    return result.rows as T[];
  }
}
