import type { AuthUser } from '../../common/current-user.decorator';

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions, ScopedList } from '../../common/decorators';
import { SortItemsDto } from '../../common/dto/sort-items.dto';
import { RequireDeptScope } from '../data-scope/require-dept-scope.decorator';
import { DeptsService } from './depts.service';
import { CreateDeptDto } from './dto/create-dept.dto';
import { MergeDeptDto } from './dto/merge-dept.dto';
import { UpdateDeptDto } from './dto/update-dept.dto';

/**
 * 部门管理接口。
 */
@ApiBearerAuth()
@ApiTags('系统-部门')
@Controller('system/dept')
export class DeptsController {
  constructor(private readonly depts: DeptsService) {}

  /** 创建部门 */
  @ApiOperation({ summary: '创建部门' })
  @Permissions('System:Dept:Create')
  @Post()
  async create(@Body() body: CreateDeptDto, @CurrentUser() user: AuthUser) {
    return this.depts.create(body, user);
  }

  /** 查询部门负责人变更记录 */
  @ApiOperation({ summary: '查询部门负责人变更记录' })
  @Get(':id/leader-logs')
  @Permissions('System:Dept:List')
  @RequireDeptScope()
  async leaderLogs(
    @Param('id') id: string,
    @Query('limit') limit: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.depts.leaderLogs(id, user, Number(limit));
  }

  /** 查询部门树 */
  @ApiOperation({ summary: '查询部门树' })
  @Get('list')
  @Permissions('System:Dept:List')
  @ScopedList()
  async list(@CurrentUser() user: AuthUser) {
    return this.depts.tree(user);
  }

  /** 合并部门 */
  @ApiOperation({ summary: '合并部门' })
  @Permissions('System:Dept:Edit')
  @Post('merge')
  async merge(@Body() body: MergeDeptDto, @CurrentUser() user: AuthUser) {
    return this.depts.merge(body.sourceId, body.targetId, user);
  }

  /** 删除部门 */
  @ApiOperation({ summary: '删除部门' })
  @Delete(':id')
  @Permissions('System:Dept:Delete')
  @RequireDeptScope()
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.depts.remove(id, user);
  }

  /** 批量更新部门排序（拖拽排序） */
  @ApiOperation({ summary: '批量更新部门排序' })
  @Permissions('System:Dept:Edit')
  @Post('sort')
  async sort(@Body() body: SortItemsDto, @CurrentUser() user: AuthUser) {
    return this.depts.updateSort(body.items, user);
  }

  /** 更新部门 */
  @ApiOperation({ summary: '更新部门' })
  @Permissions('System:Dept:Edit')
  @Put(':id')
  @RequireDeptScope()
  async update(
    @Param('id') id: string,
    @Body() body: UpdateDeptDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.depts.update(id, body, user);
  }
}
