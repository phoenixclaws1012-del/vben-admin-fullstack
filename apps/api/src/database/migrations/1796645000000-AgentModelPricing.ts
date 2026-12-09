import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 模型缓存命中单价。
 *
 * 部分网关对命中缓存的输入 token 单独计价；沿用每 1M token 口径，
 * 老数据默认 0，成本计算时缓存命中的输入按该价折算。
 */
export class AgentModelPricing1796645000000 implements MigrationInterface {
  name = 'AgentModelPricing1796645000000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_agent_model" DROP COLUMN IF EXISTS "price_cached_in"`,
    );
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_agent_model"
       ADD COLUMN IF NOT EXISTS "price_cached_in" numeric(12,4) NOT NULL DEFAULT 0`,
    );
  }
}
