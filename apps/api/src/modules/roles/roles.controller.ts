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
import { Permissions } from '../../common/decorators';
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

  /** 查询全部角色，用于用户表单的角色选择 */
  @ApiOperation({ summary: '查询全部角色' })
  @Get('all')
  @Permissions('System:Role:List', 'System:User:Create', 'System:User:Edit')
  async all(@CurrentUser() user: AuthUser) {
    return this.roles.findAllAssignable(user);
  }

  /** 创建角色 */
  @ApiOperation({ summary: '创建角色' })
  @Permissions('System:Role:Create')
  @Post()
  async create(@Body() body: CreateRoleDto, @CurrentUser() user: AuthUser) {
    return this.roles.create(body, user);
  }

  /** 分页查询角色列表 */
  @ApiOperation({ summary: '分页查询角色列表' })
  @Get('list')
  @Permissions('System:Role:List')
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
  @Permissions('System:Role:Delete')
  async remove(@Param('id') id: string) {
    return this.roles.remove(id);
  }

  /** 更新角色 */
  @ApiOperation({ summary: '更新角色' })
  @Permissions('System:Role:Edit')
  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() body: UpdateRoleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.roles.update(id, body, user);
  }
}
