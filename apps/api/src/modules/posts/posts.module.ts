import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { DeptEntity } from '../depts/dept.entity';
import { UserEntity } from '../users/user.entity';
import { PostEntity } from './post.entity';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([DeptEntity, PostEntity, UserEntity]),
    DataScopeModule,
  ],
  controllers: [PostsController],
  providers: [PostsService],
  exports: [PostsService],
})
/** 岗位模块：注册岗位实体、控制器与服务。 */
export class PostsModule {}
