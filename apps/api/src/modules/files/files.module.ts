import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SystemConfigModule } from '../config/config.module';
import { DataScopeModule } from '../data-scope/data-scope.module';
import { FileEntity } from './entities/file.entity';
import { FileStorageService } from './file-storage.service';
import { FilesController } from './files.controller';
import { FilesService } from './files.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([FileEntity]),
    DataScopeModule,
    SystemConfigModule,
  ],
  controllers: [FilesController],
  providers: [FileStorageService, FilesService],
  exports: [FileStorageService, FilesService],
})
/** 文件模块：本地存储、元信息治理与引用计数。 */
export class FilesModule {}
