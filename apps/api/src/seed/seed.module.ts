import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DeptEntity } from '../modules/depts/entities/dept.entity';
import { DictDataEntity } from '../modules/dict/entities/dict-data.entity';
import { DictTypeEntity } from '../modules/dict/entities/dict-type.entity';
import { JobEntity } from '../modules/job/entities/job.entity';
import { MenuEntity } from '../modules/menu/entities/menu.entity';
import { NoticeReadEntity } from '../modules/notice/entities/notice-read.entity';
import { NoticeEntity } from '../modules/notice/entities/notice.entity';
import { PostEntity } from '../modules/posts/entities/post.entity';
import { RoleEntity } from '../modules/roles/entities/role.entity';
import { TransferTaskEntity } from '../modules/transfer/entities/transfer-task.entity';
import { UserEntity } from '../modules/users/entities/user.entity';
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
