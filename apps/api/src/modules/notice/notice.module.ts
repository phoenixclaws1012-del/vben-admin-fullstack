import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { DeptEntity } from '../depts/entities/dept.entity';
import { FilesModule } from '../files/files.module';
import { NoticeReadEntity } from './entities/notice-read.entity';
import { NoticeEntity } from './entities/notice.entity';
import { NoticeController } from './notice.controller';
import { NoticeService } from './notice.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([NoticeEntity, NoticeReadEntity, DeptEntity]),
    DataScopeModule,
    FilesModule,
  ],
  controllers: [NoticeController],
  exports: [NoticeService],
  providers: [NoticeService],
})
/** 通知公告模块：管理端维护、发布撤回与站内信已读。 */
export class NoticeModule {}
