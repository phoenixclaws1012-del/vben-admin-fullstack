import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { envValidationSchema } from './config/env.validation';
import { AgentCoreModule } from './modules/agent-core/agent-core.module';
import { AuthModule } from './modules/auth/auth.module';
import { CacheModule } from './modules/cache/cache.module';
import { SystemConfigModule } from './modules/config/config.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { DeptsModule } from './modules/depts/depts.module';
import { DictModule } from './modules/dict/dict.module';
import { FilesModule } from './modules/files/files.module';
import { HealthModule } from './modules/health/health.module';
import { JobModule } from './modules/job/job.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { LogModule } from './modules/log/log.module';
import { MenuModule } from './modules/menu/menu.module';
import { MiscModule } from './modules/misc/misc.module';
import { MonitorModule } from './modules/monitor/monitor.module';
import { NoticeModule } from './modules/notice/notice.module';
import { OnlineModule } from './modules/online/online.module';
import { PostsModule } from './modules/posts/posts.module';
import { RolesModule } from './modules/roles/roles.module';
import { TimezoneModule } from './modules/timezone/timezone.module';
import { TransferWorkerModule } from './modules/transfer/transfer-worker.module';
import { TransferModule } from './modules/transfer/transfer.module';
import { UsersModule } from './modules/users/users.module';
import { RedisModule } from './redis/redis.module';
import { SeedModule } from './seed/seed.module';

/**
 * 应用根模块：装配配置、数据库、Redis、种子数据以及所有业务模块。
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      validationSchema: envValidationSchema,
      validationOptions: {
        allowUnknown: true,
        abortEarly: false,
      },
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: String(config.get('DB_HOST', '127.0.0.1')),
        port: Number(config.get('DB_PORT', 55_432)),
        username: String(config.get('DB_USER', 'vben')),
        password: String(config.get('DB_PASSWORD', 'vben123456')),
        database: String(config.get('DB_NAME', 'vben_admin')),
        autoLoadEntities: true,
        synchronize:
          String(config.get('DB_SYNCHRONIZE', 'true')).toLowerCase() === 'true',
        logging: false,
      }),
    }),
    RedisModule,
    SeedModule,
    HealthModule,
    AuthModule,
    UsersModule,
    DashboardModule,
    RolesModule,
    PostsModule,
    MenuModule,
    DeptsModule,
    DictModule,
    SystemConfigModule,
    FilesModule,
    LogModule,
    TimezoneModule,
    MiscModule,
    OnlineModule,
    MonitorModule,
    CacheModule,
    NoticeModule,
    JobModule,
    TransferModule,
    TransferWorkerModule,
    AgentCoreModule,
    KnowledgeModule,
  ],
})
export class AppModule {}
