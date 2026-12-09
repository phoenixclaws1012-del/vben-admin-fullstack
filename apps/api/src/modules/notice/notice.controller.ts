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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions, ScopedList } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { CreateNoticeDto } from './dto/create-notice.dto';
import { MyNoticeListQueryDto } from './dto/my-notice-list-query.dto';
import { NoticeListQueryDto } from './dto/notice-list-query.dto';
import { UpdateNoticeDto } from './dto/update-notice.dto';
import { NoticeService } from './notice.service';

/**
 * 通知公告接口。
 *
 * 管理端维护与发布通知；`my`、`unread-count`、`read` 面向所有登录用户，
 * 不需要额外权限码。
 */
@ApiBearerAuth()
@ApiTags('系统-通知公告')
@Controller('system/notice')
@UseGuards(DataScopeGuard)
export class NoticeController {
  constructor(private readonly notices: NoticeService) {}

  /** 创建通知，默认草稿 */
  @ApiOperation({ summary: '创建通知' })
  @Permissions('System:Notice:Create')
  @Post()
  @RequireGlobalScope()
  async create(@Body() body: CreateNoticeDto) {
    return this.notices.create(body);
  }

  /** 分页查询管理列表 */
  @ApiOperation({ summary: '通知公告列表' })
  @ScopedList()
  @Get('list')
  @Permissions('System:Notice:List')
  @RequireGlobalScope()
  async list(@Query() query: NoticeListQueryDto) {
    return this.notices.list(query);
  }

  /** 我的站内信 */
  @ApiOperation({ summary: '我的站内信' })
  @Get('my')
  async my(
    @CurrentUser() user: AuthUser,
    @Query() query: MyNoticeListQueryDto,
  ) {
    return this.notices.myList(user, query);
  }

  /** 发布通知 */
  @ApiOperation({ summary: '发布通知' })
  @Permissions('System:Notice:Publish')
  @Post(':id/publish')
  @RequireGlobalScope()
  async publish(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.notices.publish(id, user);
  }

  /** 标记单条已读 */
  @ApiOperation({ summary: '标记通知已读' })
  @Post(':id/read')
  async read(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.notices.markRead(id, user);
  }

  /** 全部标记已读 */
  @ApiOperation({ summary: '全部标记已读' })
  @Post('read-all')
  async readAll(@CurrentUser() user: AuthUser) {
    return this.notices.markAllRead(user);
  }

  /** 删除通知 */
  @ApiOperation({ summary: '删除通知' })
  @Delete(':id')
  @Permissions('System:Notice:Delete')
  @RequireGlobalScope()
  async remove(@Param('id') id: string) {
    return this.notices.remove(id);
  }

  /** 未读数量 */
  @ApiOperation({ summary: '未读数量' })
  @Get('unread-count')
  async unread(@CurrentUser() user: AuthUser) {
    return this.notices.unreadCount(user);
  }

  /** 更新通知 */
  @ApiOperation({ summary: '更新通知' })
  @Permissions('System:Notice:Edit')
  @Put(':id')
  @RequireGlobalScope()
  async update(@Param('id') id: string, @Body() body: UpdateNoticeDto) {
    return this.notices.update(id, body);
  }

  /** 撤回通知 */
  @ApiOperation({ summary: '撤回通知' })
  @Permissions('System:Notice:Publish')
  @Post(':id/withdraw')
  @RequireGlobalScope()
  async withdraw(@Param('id') id: string) {
    return this.notices.withdraw(id);
  }
}
