import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { DeptEntity } from '../depts/dept.entity';
import { NoticeReadEntity } from './notice-read.entity';
import { NoticeController } from './notice.controller';
import { NoticeEntity } from './notice.entity';
import { NoticeService } from './notice.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([NoticeEntity, NoticeReadEntity, DeptEntity]),
    DataScopeModule,
  ],
  controllers: [NoticeController],
  exports: [NoticeService],
  providers: [NoticeService],
})
/** 通知公告模块：管理端维护、发布撤回与站内信已读。 */
export class NoticeModule {}
