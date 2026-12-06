import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DeptEntity } from '../modules/depts/dept.entity';
import { DictDataEntity } from '../modules/dict/dict-data.entity';
import { DictTypeEntity } from '../modules/dict/dict-type.entity';
import { MenuEntity } from '../modules/menu/menu.entity';
import { RoleEntity } from '../modules/roles/role.entity';
import { UserEntity } from '../modules/users/user.entity';
import { SeedService } from './seed.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      MenuEntity,
      UserEntity,
      RoleEntity,
      DeptEntity,
      DictTypeEntity,
      DictDataEntity,
    ]),
  ],
  providers: [SeedService],
})
/** 种子模块：应用启动时写入演示数据。 */
export class SeedModule {}
