import type { AuthUser } from '../../common/current-user.decorator';

import { Controller, Delete, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions } from '../../common/decorators';
import { LogListQueryDto } from './dto/log-list-query.dto';
import { LoginLogListQueryDto } from './dto/login-log-list-query.dto';
import { LogService } from './log.service';
import { LoginLogService } from './login-log.service';

/**
 * 操作日志接口：分页查询与清空。
 */
@ApiBearerAuth()
@ApiTags('系统-日志')
@Controller('system/log')
export class LogController {
  constructor(
    private readonly logs: LogService,
    private readonly loginLogs: LoginLogService,
  ) {}

  /** 清空全部操作日志 */
  @ApiOperation({ summary: '清空操作日志' })
  @Delete('clear')
  @Permissions('System:Log:Delete')
  async clear() {
    return this.logs.clear();
  }

  /** 清空全部登录日志 */
  @ApiOperation({ summary: '清空登录日志' })
  @Delete('login/clear')
  @Permissions('System:Log:Delete')
  async clearLoginLogs() {
    return this.loginLogs.clear();
  }

  /** 分页查询操作日志 */
  @ApiOperation({ summary: '分页查询操作日志' })
  @Get('list')
  @Permissions('System:Log:List')
  async list(@Query() query: LogListQueryDto, @CurrentUser() user: AuthUser) {
    return this.logs.list(query, user);
  }

  /** 分页查询登录日志 */
  @ApiOperation({ summary: '分页查询登录日志' })
  @Get('login')
  @Permissions('System:Log:List')
  async loginList(
    @Query() query: LoginLogListQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.loginLogs.list(query, user);
  }
}
