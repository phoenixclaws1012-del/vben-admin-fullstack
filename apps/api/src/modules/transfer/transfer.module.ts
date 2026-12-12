import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { TransferTaskEntity } from './entities/transfer-task.entity';
import { TransferController } from './transfer.controller';
import { TransferService } from './transfer.service';

@Module({
  imports: [TypeOrmModule.forFeature([TransferTaskEntity]), DataScopeModule],
  controllers: [TransferController],
  exports: [TransferService],
  providers: [TransferService],
})
/** 导入导出中心模块：任务记录与错误文件。 */
export class TransferModule {}
