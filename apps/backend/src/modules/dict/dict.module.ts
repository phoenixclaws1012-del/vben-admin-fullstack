import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DictDataEntity } from './dict-data.entity';
import { DictTypeEntity } from './dict-type.entity';
import { DictController, SystemDictController } from './dict.controller';
import { DictService } from './dict.service';

@Module({
  imports: [TypeOrmModule.forFeature([DictTypeEntity, DictDataEntity])],
  controllers: [SystemDictController, DictController],
  providers: [DictService],
  exports: [DictService],
})
/** 字典模块：注册字典类型与数据实体、控制器与服务。 */
export class DictModule {}
