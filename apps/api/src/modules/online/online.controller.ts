import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions, ScopedList } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { OnlineListQueryDto } from './dto/online-list-query.dto';
import { OnlineService } from './online.service';

/**
 * 在线用户接口。
 *
 * 会话数据来自 Redis，只有查看与强制下线两类操作。
 */
@ApiBearerAuth()
@ApiTags('系统-在线用户')
@Controller('system/online')
@UseGuards(DataScopeGuard)
export class OnlineController {
  constructor(private readonly online: OnlineService) {}

  /** 强制下线单个会话 */
  @ApiOperation({ summary: '强制下线单个会话' })
  @Delete(':sid')
  @Permissions('System:Online:ForceLogout')
  @RequireGlobalScope()
  async forceLogout(@Param('sid') sid: string, @CurrentUser() user: AuthUser) {
    if (sid === user?.sid) {
      throw new BadRequestException('不能下线当前会话');
    }
    return this.online.forceLogout(sid);
  }

  /** 强制下线某个用户的全部会话 */
  @ApiOperation({ summary: '强制下线用户全部会话' })
  @Delete('user/:userId')
  @Permissions('System:Online:ForceLogout')
  @RequireGlobalScope()
  async forceLogoutUser(
    @Param('userId') userId: string,
    @CurrentUser() user: AuthUser,
  ) {
    if (userId === user?.id) {
      throw new BadRequestException('不能下线当前登录账号的全部会话');
    }
    return this.online.forceLogoutUser(userId);
  }

  /** 分页查询在线用户 */
  @ApiOperation({ summary: '分页查询在线用户' })
  @ScopedList()
  @Get('list')
  @Permissions('System:Online:List')
  @RequireGlobalScope()
  async list(@Query() query: OnlineListQueryDto) {
    return this.online.list(query);
  }
}
