import { Global, Module } from '@nestjs/common';

import { RedisService } from './redis.service';

@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
/** Redis 模块：向全局提供 RedisService。 */
export class RedisModule {}
