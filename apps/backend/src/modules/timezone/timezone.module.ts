import { Module } from '@nestjs/common';

import { TimezoneController } from './timezone.controller';

@Module({
  controllers: [TimezoneController],
})
export class TimezoneModule {}
