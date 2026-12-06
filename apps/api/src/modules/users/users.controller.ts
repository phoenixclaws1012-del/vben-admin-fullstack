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
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserListQueryDto } from './dto/user-list-query.dto';
import { UsersService } from './users.service';

/**
 * 用户管理接口。
 */
@ApiBearerAuth()
@ApiTags('系统-用户')
@Controller('system/user')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** 创建用户 */
  @ApiOperation({ summary: '创建用户' })
  @Post()
  async create(@Body() body: CreateUserDto) {
    return this.users.create(body);
  }

  /** 分页查询用户列表 */
  @ApiOperation({ summary: '分页查询用户列表' })
  @Get('list')
  async list(@Query() query: UserListQueryDto) {
    const { items, total } = await this.users.list(query);
    return {
      code: 0,
      data: { items, total },
      error: null,
      message: 'ok',
    };
  }

  /** 删除用户，不能删除自己 */
  @ApiOperation({ summary: '删除用户' })
  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.users.remove(id, user.id);
  }

  /** 更新用户 */
  @ApiOperation({ summary: '更新用户' })
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: UpdateUserDto) {
    return this.users.update(id, body);
  }
}
