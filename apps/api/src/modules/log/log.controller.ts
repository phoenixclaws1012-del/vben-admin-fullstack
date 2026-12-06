import { Controller, Delete, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Permissions } from '../../common/decorators';
import { LogListQueryDto } from './dto/log-list-query.dto';
import { LogService } from './log.service';

/**
 * 操作日志接口：分页查询与清空。
 */
@ApiBearerAuth()
@ApiTags('系统-日志')
@Controller('system/log')
export class LogController {
  constructor(private readonly logs: LogService) {}

  /** 清空全部操作日志 */
  @ApiOperation({ summary: '清空操作日志' })
  @Delete('clear')
  @Permissions('System:Log:Delete')
  async clear() {
    return this.logs.clear();
  }

  /** 分页查询操作日志 */
  @ApiOperation({ summary: '分页查询操作日志' })
  @Get('list')
  @Permissions('System:Log:List')
  async list(@Query() query: LogListQueryDto) {
    return this.logs.list(query);
  }
}
