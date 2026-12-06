import { Logger } from '@nestjs/common';

import { AppDataSource } from './data-source';

/**
 * 容器启动时执行待运行迁移，再交给 `main.ts` 启动应用。
 */
async function runMigrations() {
  await AppDataSource.initialize();
  try {
    const migrations = await AppDataSource.runMigrations();
    Logger.log(`executed ${migrations.length} migration(s)`, 'Migration');
  } finally {
    await AppDataSource.destroy();
  }
}

runMigrations().catch((error) => {
  Logger.error(error, undefined, 'Migration');
  process.exitCode = 1;
});
