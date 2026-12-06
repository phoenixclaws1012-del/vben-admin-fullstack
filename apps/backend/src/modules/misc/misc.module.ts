import { Module } from '@nestjs/common';

import { MiscController } from './misc.controller';
import { TableController } from './table.controller';

@Module({
  controllers: [MiscController, TableController],
})
/** 杂项模块：注册健康检查、上传与演示表格控制器。 */
export class MiscModule {}
