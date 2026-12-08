import type { AuthUser } from '../../common/current-user.decorator';

import { Controller, Delete, Get, Header, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions, SkipWrap } from '../../common/decorators';
import { TransferService } from '../transfer/transfer.service';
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
    private readonly transfers: TransferService,
  ) {}

  /** 分页查询归档日志 */
  @ApiOperation({ summary: '分页查询归档日志' })
  @Get('archive')
  @Permissions('System:Log:List')
  async archive(@Query() query: LogListQueryDto) {
    return this.logs.listArchive(query);
  }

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

  /** 按当前筛选条件导出操作日志 CSV */
  @ApiOperation({ summary: '导出操作日志 CSV' })
  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="operation-logs.csv"')
  @Permissions('System:Log:List')
  @SkipWrap()
  async export(
    @Query() query: LogListQueryDto,
    @CurrentUser() user: AuthUser,
    @Req() request: { ip?: string },
  ) {
    const content = await this.logs.exportCsv(query, user, request.ip);
    await this.transfers.recordExport({
      content,
      fileName: 'operation-logs.csv',
      module: 'operationLog',
      operator: user,
    });
    return content;
  }

  /** 按当前筛选条件导出登录日志 CSV */
  @ApiOperation({ summary: '导出登录日志 CSV' })
  @Get('login/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="login-logs.csv"')
  @Permissions('System:Log:List')
  @SkipWrap()
  async exportLoginLogs(
    @Query() query: LoginLogListQueryDto,
    @CurrentUser() user: AuthUser,
    @Req() request: { ip?: string },
  ) {
    const content = await this.loginLogs.exportCsv(query, user, request.ip);
    await this.transfers.recordExport({
      content,
      fileName: 'login-logs.csv',
      module: 'loginLog',
      operator: user,
    });
    return content;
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
