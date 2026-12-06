import { Module } from '@nestjs/common';

import { MiscController } from './misc.controller';
import { TableController } from './table.controller';

@Module({
  controllers: [MiscController, TableController],
})
export class MiscModule {}
