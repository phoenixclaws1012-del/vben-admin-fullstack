import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';

import { LogController } from './log.controller';
import { LogEntity } from './log.entity';
import { LogInterceptor } from './log.interceptor';
import { LogService } from './log.service';

/**
 * 操作日志模块：注册日志实体、接口、全局拦截器。
 */
@Module({
  imports: [TypeOrmModule.forFeature([LogEntity])],
  controllers: [LogController],
  providers: [
    LogService,
    {
      provide: APP_INTERCEPTOR,
      useClass: LogInterceptor,
    },
  ],
  exports: [LogService],
})
export class LogModule {}
