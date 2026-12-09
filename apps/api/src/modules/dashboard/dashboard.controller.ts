import type { AuthUser } from '../../common/current-user.decorator';

import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { DashboardService } from './dashboard.service';

/**
 * 仪表盘接口。
 *
 * 面向所有登录用户，因此不设置权限码：概况按当前用户的数据范围聚合，
 * 工作台只返回当前用户自己的数据，不会越权拿到别人的记录。
 */
@ApiBearerAuth()
@ApiTags('系统-仪表盘')
@Controller('system/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  /** 查询我的工作台数据 */
  @ApiOperation({ summary: '我的工作台数据' })
  @Get('mine')
  async mine(@CurrentUser() user: AuthUser) {
    return this.dashboard.mine(user);
  }

  /** 查询系统运营概况 */
  @ApiOperation({ summary: '系统运营概况' })
  @Get('overview')
  async overview(@CurrentUser() user: AuthUser) {
    return this.dashboard.overview(user);
  }
}
