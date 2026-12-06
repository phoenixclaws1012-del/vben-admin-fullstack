import { BadRequestException, Body, Controller, Get, Post } from '@nestjs/common';

import {
  CurrentUser,
  type AuthUser,
} from '../../common/current-user.decorator';
import { Public } from '../../common/decorators';
import { RedisService } from '../../redis/redis.service';
import { TIME_ZONE_OPTIONS } from '../../seed/seed-data';

@Controller('timezone')
export class TimezoneController {
  constructor(private readonly redis: RedisService) {}

  @Public()
  @Get('getTimezoneOptions')
  options() {
    return TIME_ZONE_OPTIONS.map((item) => ({
      label: `${item.timezone} (GMT${item.offset >= 0 ? `+${item.offset}` : item.offset})`,
      value: item.timezone,
    }));
  }

  @Get('getTimezone')
  async get(@CurrentUser() user: AuthUser) {
    return this.redis.get(`user:timezone:${user.id}`);
  }

  @Post('setTimezone')
  async set(@CurrentUser() user: AuthUser, @Body() body: Record<string, any>) {
    const timezone = typeof body?.timezone === 'string' ? body.timezone : '';
    const allowed = TIME_ZONE_OPTIONS.some((item) => item.timezone === timezone);
    if (!timezone || !allowed) {
      throw new BadRequestException('Invalid timezone');
    }
    await this.redis.set(`user:timezone:${user.id}`, timezone);
    return {};
  }
}
