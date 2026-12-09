import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DeptEntity } from '../modules/depts/dept.entity';
import { DictDataEntity } from '../modules/dict/dict-data.entity';
import { DictTypeEntity } from '../modules/dict/dict-type.entity';
import { JobEntity } from '../modules/job/job.entity';
import { MenuEntity } from '../modules/menu/menu.entity';
import { NoticeReadEntity } from '../modules/notice/notice-read.entity';
import { NoticeEntity } from '../modules/notice/notice.entity';
import { PostEntity } from '../modules/posts/post.entity';
import { RoleEntity } from '../modules/roles/role.entity';
import { TransferTaskEntity } from '../modules/transfer/transfer-task.entity';
import { UserEntity } from '../modules/users/user.entity';
import { SeedService } from './seed.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      MenuEntity,
      UserEntity,
      RoleEntity,
      PostEntity,
      DeptEntity,
      DictTypeEntity,
      DictDataEntity,
      NoticeEntity,
      NoticeReadEntity,
      JobEntity,
      TransferTaskEntity,
    ]),
  ],
  providers: [SeedService],
})
/** 种子模块：应用启动时写入演示数据。 */
export class SeedModule {}
