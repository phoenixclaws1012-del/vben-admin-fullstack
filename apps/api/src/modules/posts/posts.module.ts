import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { DeptEntity } from '../depts/entities/dept.entity';
import { UserEntity } from '../users/entities/user.entity';
import { PostEntity } from './entities/post.entity';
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
