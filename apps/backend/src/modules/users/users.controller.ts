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

import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { pageSuccess } from '../../common/response';
import { UsersService } from './users.service';

@Controller('system/user')
export class UsersController {
  constructor(private readonly users: UsersService) {}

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

  @Post()
  async create(@Body() body: Record<string, any>) {
    return this.users.create(body);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.users.update(id, body);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.users.remove(id, user.id);
  }
}
