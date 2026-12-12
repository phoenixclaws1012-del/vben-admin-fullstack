import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { TransferModule } from '../transfer/transfer.module';
import { DictController, SystemDictController } from './dict.controller';
import { DictService } from './dict.service';
import { DictDataEntity } from './entities/dict-data.entity';
import { DictTypeEntity } from './entities/dict-type.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([DictTypeEntity, DictDataEntity]),
    DataScopeModule,
    TransferModule,
  ],
  controllers: [SystemDictController, DictController],
  providers: [DictService],
  exports: [DictService],
})
/** 字典模块：注册字典类型与数据实体、控制器与服务。 */
export class DictModule {}
