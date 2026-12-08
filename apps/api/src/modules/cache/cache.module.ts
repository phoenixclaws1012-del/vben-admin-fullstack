import { Module } from '@nestjs/common';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { CacheController } from './cache.controller';
import { CacheService } from './cache.service';

@Module({
  imports: [DataScopeModule],
  controllers: [CacheController],
  providers: [CacheService],
})
/** 缓存管理模块：分组统计与白名单清理。 */
export class CacheModule {}
