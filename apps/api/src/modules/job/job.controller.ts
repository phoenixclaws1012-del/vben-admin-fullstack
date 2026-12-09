import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { GlobalList, Permissions } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { CreateJobDto } from './dto/create-job.dto';
import { JobListQueryDto } from './dto/job-list-query.dto';
import { JobLogListQueryDto } from './dto/job-log-list-query.dto';
import { UpdateJobStatusDto } from './dto/update-job-status.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { JobHandlersService } from './job-handlers.service';
import { JobService } from './job.service';

/**
 * 定时任务接口。
 *
 * 只支持白名单处理器；调度使用 Redis 锁与失败重试，任务配置与执行记录分开查询。
 */
@ApiBearerAuth()
@ApiTags('系统-定时任务')
@Controller('system/job')
@UseGuards(DataScopeGuard)
export class JobController {
  constructor(
    private readonly jobs: JobService,
    private readonly handlers: JobHandlersService,
  ) {}

  /** 创建任务 */
  @ApiOperation({ summary: '创建任务' })
  @Permissions('System:Job:Create')
  @Post()
  @RequireGlobalScope()
  async create(@Body() body: CreateJobDto) {
    return this.jobs.create(body);
  }

  /** 白名单处理器 */
  @ApiOperation({ summary: '任务处理器列表' })
  @Get('handlers')
  @Permissions('System:Job:List')
  async handlerList() {
    return this.handlers.list();
  }

  /** 分页查询任务 */
  @ApiOperation({ summary: '任务列表' })
  @GlobalList()
  @Get('list')
  @Permissions('System:Job:List')
  @RequireGlobalScope()
  async list(@Query() query: JobListQueryDto) {
    return this.jobs.list(query);
  }

  /** 分页查询执行记录 */
  @ApiOperation({ summary: '任务执行记录' })
  @Get('logs')
  @Permissions('System:Job:List')
  @RequireGlobalScope()
  async logs(@Query() query: JobLogListQueryDto) {
    return this.jobs.logList(query);
  }

  /** 删除任务 */
  @ApiOperation({ summary: '删除任务' })
  @Delete(':id')
  @Permissions('System:Job:Delete')
  @RequireGlobalScope()
  async remove(@Param('id') id: string) {
    return this.jobs.remove(id);
  }

  /** 立即执行一次 */
  @ApiOperation({ summary: '立即执行任务' })
  @Permissions('System:Job:Run')
  @Post(':id/run')
  @RequireGlobalScope()
  async run(@Param('id') id: string) {
    return this.jobs.runOnce(id);
  }

  /** 启停任务 */
  @ApiOperation({ summary: '启停任务' })
  @Permissions('System:Job:Edit')
  @Post(':id/status')
  @RequireGlobalScope()
  async status(@Param('id') id: string, @Body() body: UpdateJobStatusDto) {
    return this.jobs.setStatus(id, body.status);
  }

  /** 更新任务 */
  @ApiOperation({ summary: '更新任务' })
  @Permissions('System:Job:Edit')
  @Put(':id')
  @RequireGlobalScope()
  async update(@Param('id') id: string, @Body() body: UpdateJobDto) {
    return this.jobs.update(id, body);
  }
}
