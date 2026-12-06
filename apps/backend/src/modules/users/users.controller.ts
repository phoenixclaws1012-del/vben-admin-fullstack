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

import {
  CurrentUser,
  type AuthUser,
} from '../../common/current-user.decorator';
import { pageSuccess } from '../../common/response';
import { UsersService } from './users.service';

/**
 * 用户管理接口。
 */
@Controller('system/user')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** 分页查询用户列表 */
  @Get('list')
  async list(@Query() query: Record<string, any>) {
    const { items, total } = await this.users.list(query);
    return {
      code: 0,
      data: { items, total },
      error: null,
      message: 'ok',
    };
  }

  /** 创建用户 */
  @Post()
  async create(@Body() body: Record<string, any>) {
    return this.users.create(body);
  }

  /** 更新用户 */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.users.update(id, body);
  }

  /** 删除用户，不能删除自己 */
  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.users.remove(id, user.id);
  }
}
