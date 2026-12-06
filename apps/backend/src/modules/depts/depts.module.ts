import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { UserEntity } from '../users/user.entity';
import { DeptEntity } from './dept.entity';
import { DeptsController } from './depts.controller';
import { DeptsService } from './depts.service';

@Module({
  imports: [TypeOrmModule.forFeature([DeptEntity, UserEntity])],
  controllers: [DeptsController],
  providers: [DeptsService],
  exports: [DeptsService],
})
export class DeptsModule {}
