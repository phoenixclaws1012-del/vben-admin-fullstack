import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { ConfigLogEntity } from './config-log.entity';
import { SystemConfigController } from './config.controller';
import { ConfigEntity } from './config.entity';
import { SystemConfigService } from './config.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ConfigEntity, ConfigLogEntity]),
    DataScopeModule,
  ],
  controllers: [SystemConfigController],
  exports: [SystemConfigService],
  providers: [SystemConfigService],
})
/** 系统参数模块：参数维护、公开参数下发与密码策略读取。 */
export class SystemConfigModule {}
