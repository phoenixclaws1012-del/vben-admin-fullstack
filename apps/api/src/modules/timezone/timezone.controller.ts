import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Public } from '../../common/decorators';
import { RedisService } from '../../redis/redis.service';
import { TIME_ZONE_OPTIONS } from '../../seed/seed-data';
import { SetTimezoneDto } from './dto/set-timezone.dto';

/**
 * 时区设置接口，时区按用户保存在 Redis 中。
 */
@ApiBearerAuth()
@ApiTags('时区')
@Controller('timezone')
export class TimezoneController {
  constructor(private readonly redis: RedisService) {}

  /** 查询当前用户设置的时区 */
  @ApiOperation({ summary: '查询当前用户时区' })
  @Get('getTimezone')
  async get(@CurrentUser() user: AuthUser) {
    return this.redis.get(`user:timezone:${user.id}`);
  }

  /** 查询可选时区列表 */
  @ApiOperation({ summary: '查询可选时区列表' })
  @Get('getTimezoneOptions')
  @Public()
  options() {
    return TIME_ZONE_OPTIONS.map((item) => ({
      label: `${item.timezone} (GMT${item.offset >= 0 ? `+${item.offset}` : item.offset})`,
      value: item.timezone,
    }));
  }

  /** 设置当前用户的时区 */
  @ApiOperation({ summary: '设置当前用户时区' })
  @Post('setTimezone')
  async set(@CurrentUser() user: AuthUser, @Body() body: SetTimezoneDto) {
    const timezone = body.timezone;
    const allowed = TIME_ZONE_OPTIONS.some(
      (item) => item.timezone === timezone,
    );
    if (!timezone || !allowed) {
      throw new BadRequestException('Invalid timezone');
    }
    await this.redis.set(`user:timezone:${user.id}`, timezone);
    return {};
  }
}
