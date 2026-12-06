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

import { CreateRoleDto } from './dto/create-role.dto';
import { RoleListQueryDto } from './dto/role-list-query.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RolesService } from './roles.service';

/**
 * 角色管理接口。
 */
@ApiBearerAuth()
@ApiTags('系统-角色')
@Controller('system/role')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  /** 创建角色 */
  @ApiOperation({ summary: '创建角色' })
  @Post()
  async create(@Body() body: CreateRoleDto) {
    return this.roles.create(body);
  }

  /** 分页查询角色列表 */
  @ApiOperation({ summary: '分页查询角色列表' })
  @Get('list')
  async list(@Query() query: RoleListQueryDto) {
    const { items, total } = await this.roles.list(query);
    return {
      code: 0,
      data: { items, total },
      error: null,
      message: 'ok',
    };
  }

  /** 删除角色 */
  @ApiOperation({ summary: '删除角色' })
  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.roles.remove(id);
  }

  /** 更新角色 */
  @ApiOperation({ summary: '更新角色' })
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: UpdateRoleDto) {
    return this.roles.update(id, body);
  }
}
