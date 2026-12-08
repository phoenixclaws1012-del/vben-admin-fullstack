import { Module } from '@nestjs/common';

import { DictModule } from '../dict/dict.module';
import { JobModule } from '../job/job.module';
import { LogModule } from '../log/log.module';
import { UsersModule } from '../users/users.module';
import { TransferWorkerService } from './transfer-worker.service';
import { TransferModule } from './transfer.module';

/**
 * 导入导出 worker 模块。
 *
 * 单独成模块，避免 TransferModule 反向依赖 Users/Log/Dict 造成循环。
 */
@Module({
  imports: [TransferModule, JobModule, UsersModule, LogModule, DictModule],
  providers: [TransferWorkerService],
})
export class TransferWorkerModule {}
