import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Permissions, SkipWrap } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { TransferTaskListQueryDto } from './dto/transfer-task-list-query.dto';
import { TransferService } from './transfer.service';

/**
 * 导入导出中心接口：只读任务记录与错误文件。
 */
@ApiBearerAuth()
@ApiTags('系统-导入导出')
@Controller('system/transfer')
@UseGuards(DataScopeGuard)
export class TransferController {
  constructor(private readonly transfers: TransferService) {}

  /** 下载导入错误文件 */
  @ApiOperation({ summary: '下载导入错误文件' })
  @Get(':id/error-file')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="transfer-errors.csv"')
  @Permissions('System:Transfer:List')
  @RequireGlobalScope()
  @SkipWrap()
  async errorFile(@Param('id') id: string) {
    const file = await this.transfers.errorFile(id);
    return file.content;
  }

  /** 分页查询导入导出任务 */
  @ApiOperation({ summary: '导入导出任务列表' })
  @Get('list')
  @Permissions('System:Transfer:List')
  @RequireGlobalScope()
  async list(@Query() query: TransferTaskListQueryDto) {
    return this.transfers.list(query);
  }
}
