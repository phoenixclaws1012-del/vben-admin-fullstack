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
export class DictModule {}
