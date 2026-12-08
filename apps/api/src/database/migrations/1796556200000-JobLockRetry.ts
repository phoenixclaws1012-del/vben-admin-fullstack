import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 定时任务分布式锁与失败重试。
 *
 * 任务增加重试次数与间隔；执行记录增加尝试序号和实例标识。
 */
export class JobLockRetry1796556200000 implements MigrationInterface {
  name = 'JobLockRetry1796556200000';

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_job_log" DROP COLUMN "worker_id"`,
    );
    await queryRunner.query(`ALTER TABLE "sys_job_log" DROP COLUMN "attempt"`);
    await queryRunner.query(
      `ALTER TABLE "sys_job" DROP COLUMN "retry_interval"`,
    );
    await queryRunner.query(`ALTER TABLE "sys_job" DROP COLUMN "retry_times"`);
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "sys_job" ADD "retry_times" int NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_job" ADD "retry_interval" int NOT NULL DEFAULT 60`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_job_log" ADD "attempt" int NOT NULL DEFAULT 1`,
    );
    await queryRunner.query(
      `ALTER TABLE "sys_job_log" ADD "worker_id" varchar(128)`,
    );
  }
}
