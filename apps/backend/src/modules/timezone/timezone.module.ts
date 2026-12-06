import { Module } from '@nestjs/common';

import { TimezoneController } from './timezone.controller';

@Module({
  controllers: [TimezoneController],
})
/** 时区模块：注册时区设置控制器。 */
export class TimezoneModule {}
