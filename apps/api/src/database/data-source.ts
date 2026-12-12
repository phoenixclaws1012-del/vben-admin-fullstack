import { join } from 'node:path';

import { DataSource } from 'typeorm';

import { DeptEntity } from '../modules/depts/entities/dept.entity';
import { DictDataEntity } from '../modules/dict/entities/dict-data.entity';
import { DictTypeEntity } from '../modules/dict/entities/dict-type.entity';
import { LogEntity } from '../modules/log/entities/log.entity';
import { LoginLogEntity } from '../modules/log/entities/login-log.entity';
import { MenuEntity } from '../modules/menu/entities/menu.entity';
import { RoleEntity } from '../modules/roles/entities/role.entity';
import { UserEntity } from '../modules/users/entities/user.entity';

import 'reflect-metadata';
import 'dotenv/config';

/**
 * TypeORM CLI 使用的数据源。
 *
 * 应用运行时由 `TypeOrmModule` 管理连接；本文件只给 migration
 * 命令使用，因此固定 `synchronize: false`，避免 CLI 改动表结构。
 */
export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 55_432),
  username: process.env.DB_USER ?? 'vben',
  password: process.env.DB_PASSWORD ?? 'vben123456',
  database: process.env.DB_NAME ?? 'vben_admin',
  entities: [
    UserEntity,
    RoleEntity,
    MenuEntity,
    DeptEntity,
    DictTypeEntity,
    DictDataEntity,
    LogEntity,
    LoginLogEntity,
  ],
  migrations: [
    // oxlint-disable-next-line unicorn/prefer-module
    join(__dirname, 'migrations/*{.ts,.js}'),
  ],
  synchronize: false,
  logging: false,
});
