import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from './modules/auth/auth.module';
import { DeptsModule } from './modules/depts/depts.module';
import { DictModule } from './modules/dict/dict.module';
import { MenuModule } from './modules/menu/menu.module';
import { MiscModule } from './modules/misc/misc.module';
import { RolesModule } from './modules/roles/roles.module';
import { TimezoneModule } from './modules/timezone/timezone.module';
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
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: String(config.get('DB_HOST', '127.0.0.1')),
        port: Number(config.get('DB_PORT', 5432)),
        username: String(config.get('DB_USER', 'vben')),
        password: String(config.get('DB_PASSWORD', 'vben123456')),
        database: String(config.get('DB_NAME', 'vben_admin')),
        autoLoadEntities: true,
        synchronize: true,
        logging: false,
      }),
    }),
    RedisModule,
    SeedModule,
    AuthModule,
    UsersModule,
    RolesModule,
    MenuModule,
    DeptsModule,
    DictModule,
    TimezoneModule,
    MiscModule,
  ],
})
export class AppModule {}
