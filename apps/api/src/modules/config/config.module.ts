import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DataScopeModule } from '../data-scope/data-scope.module';
import { ConfigAdminService } from './config-admin.service';
import { ConfigBootstrapService } from './config-bootstrap.service';
import { ConfigCacheService } from './config-cache.service';
import { ConfigLogService } from './config-log.service';
import { SystemConfigController } from './config.controller';
import { SystemConfigService } from './config.service';
import { ConfigLogEntity } from './entities/config-log.entity';
import { ConfigEntity } from './entities/config.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([ConfigEntity, ConfigLogEntity]),
    DataScopeModule,
  ],
  controllers: [SystemConfigController],
  exports: [SystemConfigService],
  providers: [
    SystemConfigService,
    ConfigCacheService,
    ConfigLogService,
    ConfigAdminService,
    ConfigBootstrapService,
  ],
})
/** 系统参数模块：参数维护、公开参数下发与密码策略读取。 */
export class SystemConfigModule {}
