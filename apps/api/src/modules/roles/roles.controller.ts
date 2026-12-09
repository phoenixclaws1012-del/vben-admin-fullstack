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
import { GlobalList, Permissions, ScopedList } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { CreateRoleDto } from './dto/create-role.dto';
import { RoleCompareQueryDto } from './dto/role-compare-query.dto';
import { RoleListQueryDto } from './dto/role-list-query.dto';
import { RoleMemberQueryDto } from './dto/role-member-query.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RolesService } from './roles.service';

/**
 * 角色管理接口。
 */
@ApiBearerAuth()
@ApiTags('系统-角色')
@Controller('system/role')
@UseGuards(DataScopeGuard)
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  /** 查询全部角色，用于用户表单的角色选择 */
  @ApiOperation({ summary: '查询全部角色' })
  @Get('all')
  @Permissions('System:Role:List', 'System:User:Create', 'System:User:Edit')
  async all(@CurrentUser() user: AuthUser) {
    return this.roles.findAllAssignable(user);
  }

  /** 对比两个角色的权限差异 */
  @ApiOperation({ summary: '对比角色权限' })
  @Get('compare')
  @Permissions('System:Role:List')
  async compare(@Query() query: RoleCompareQueryDto) {
    return this.roles.comparePermissions(query.leftId, query.rightId);
  }

  /** 复制角色 */
  @ApiOperation({ summary: '复制角色' })
  @Permissions('System:Role:Create')
  @Post(':id/copy')
  @RequireGlobalScope()
  async copy(@Param('id') id: string) {
    return this.roles.copy(id);
  }

  /** 创建角色 */
  @ApiOperation({ summary: '创建角色' })
  @Permissions('System:Role:Create')
  @Post()
  @RequireGlobalScope()
  async create(@Body() body: CreateRoleDto, @CurrentUser() user: AuthUser) {
    return this.roles.create(body, user);
  }

  /** 分页查询角色列表 */
  @ApiOperation({ summary: '分页查询角色列表' })
  @GlobalList()
  @Get('list')
  @Permissions('System:Role:List')
  async list(@Query() query: RoleListQueryDto, @CurrentUser() user: AuthUser) {
    const { items, total } = await this.roles.list(query, user);
    return {
      code: 0,
      data: { items, total },
      error: null,
      message: 'ok',
    };
  }

  /** 分页查询角色成员 */
  @ApiOperation({ summary: '分页查询角色成员' })
  @ScopedList()
  @Get(':id/users')
  @Permissions('System:Role:List')
  async members(
    @Param('id') id: string,
    @Query() query: RoleMemberQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    const { items, total } = await this.roles.listMembers(id, query, user);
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
  @RequireGlobalScope()
  async remove(@Param('id') id: string) {
    return this.roles.remove(id);
  }

  /** 角色数据范围变更记录 */
  @ApiOperation({ summary: '角色数据范围变更记录' })
  @Get(':id/scope-logs')
  @Permissions('System:Role:List')
  @RequireGlobalScope()
  async scopeLogs(@Param('id') id: string) {
    return this.roles.scopeLogs(id);
  }

  /** 更新角色 */
  @ApiOperation({ summary: '更新角色' })
  @Permissions('System:Role:Edit')
  @Put(':id')
  @RequireGlobalScope()
  async update(
    @Param('id') id: string,
    @Body() body: UpdateRoleDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.roles.update(id, body, user);
  }
}
