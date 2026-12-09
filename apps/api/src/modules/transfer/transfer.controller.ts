import type { Response } from 'express';

import type { AuthUser } from '../../common/current-user.decorator';

import {
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { GlobalList, Permissions, SkipWrap } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { TransferTaskListQueryDto } from './dto/transfer-task-list-query.dto';
import { TransferService } from './transfer.service';

/**
 * 导入导出中心接口：任务记录、结果文件与错误文件。
 */
@ApiBearerAuth()
@ApiTags('系统-导入导出')
@Controller('system/transfer')
@RequireGlobalScope()
@UseGuards(DataScopeGuard)
export class TransferController {
  constructor(private readonly transfers: TransferService) {}

  /** 查询任务详情，供导入弹窗轮询 */
  @ApiOperation({ summary: '导入导出任务详情' })
  @Get('detail/:id')
  @Permissions('System:Transfer:List')
  async detail(@Param('id') id: string) {
    return this.transfers.detail(id);
  }

  /** 下载导出结果文件 */
  @ApiOperation({ summary: '下载导出结果文件' })
  @Get(':id/download')
  @Permissions('System:Transfer:List')
  @SkipWrap()
  async download(@Param('id') id: string, @Res() res: Response) {
    const file = await this.transfers.download(id);
    res.download(file.path, file.fileName);
  }

  /** 下载导入错误文件 */
  @ApiOperation({ summary: '下载导入错误文件' })
  @Get(':id/error-file')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="transfer-errors.csv"')
  @Permissions('System:Transfer:List')
  @SkipWrap()
  async errorFile(@Param('id') id: string) {
    const file = await this.transfers.errorFile(id);
    return file.content;
  }

  /** 分页预览失败明细，密码类字段已剔除 */
  @ApiOperation({ summary: '导入失败明细' })
  @Get(':id/errors')
  @Permissions('System:Transfer:List')
  async errors(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.transfers.errorDetail(
      id,
      page ? Number(page) : 1,
      pageSize ? Number(pageSize) : 20,
    );
  }

  /** 分页查询导入导出任务 */
  @ApiOperation({ summary: '导入导出任务列表' })
  @GlobalList()
  @Get('list')
  @Permissions('System:Transfer:List')
  async list(@Query() query: TransferTaskListQueryDto) {
    return this.transfers.list(query);
  }

  /** 失败行重导，只重新入队失败行 */
  @ApiOperation({ summary: '重试失败行' })
  @Permissions('System:Transfer:Create')
  @Post(':id/retry-failed')
  async retryFailed(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.transfers.retryFailed(id, user);
  }
}
