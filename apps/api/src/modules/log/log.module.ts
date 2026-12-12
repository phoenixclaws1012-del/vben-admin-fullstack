import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { TransferModule } from '../transfer/transfer.module';
import { LogArchiveEntity } from './entities/log-archive.entity';
import { LogEntity } from './entities/log.entity';
import { LoginLogEntity } from './entities/login-log.entity';
import { IpLocationService } from './ip-location.service';
import { LogController } from './log.controller';
import { LogInterceptor } from './log.interceptor';
import { LogService } from './log.service';
import { LoginLogService } from './login-log.service';

/**
 * 操作日志模块：注册日志实体、接口、全局拦截器。
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([LogArchiveEntity, LogEntity, LoginLogEntity]),
    DataScopeModule,
    TransferModule,
  ],
  controllers: [LogController],
  providers: [
    LogService,
    LoginLogService,
    IpLocationService,
    {
      provide: APP_INTERCEPTOR,
      useClass: LogInterceptor,
    },
  ],
  exports: [LoginLogService, LogService],
})
export class LogModule {}
