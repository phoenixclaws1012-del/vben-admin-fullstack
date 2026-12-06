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

import { RolesService } from './roles.service';

/**
 * 角色管理接口。
 */
@Controller('system/role')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  /** 分页查询角色列表 */
  @Get('list')
  async list(@Query() query: Record<string, any>) {
    const { items, total } = await this.roles.list(query);
    return {
      code: 0,
      data: { items, total },
      error: null,
      message: 'ok',
    };
  }

  /** 创建角色 */
  @Post()
  async create(@Body() body: Record<string, any>) {
    return this.roles.create(body);
  }

  /** 更新角色 */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.roles.update(id, body);
  }

  /** 删除角色 */
  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.roles.remove(id);
  }
}
