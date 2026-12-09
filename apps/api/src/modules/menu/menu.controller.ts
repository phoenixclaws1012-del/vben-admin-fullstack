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
import { GlobalList, Permissions } from '../../common/decorators';
import { SortItemsDto } from '../../common/dto/sort-items.dto';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { CreateMenuDto } from './dto/create-menu.dto';
import { UpdateMenuDto } from './dto/update-menu.dto';
import { MenuService } from './menu.service';

/**
 * 菜单管理接口：菜单树查询、唯一性校验与 CRUD。
 */
@ApiBearerAuth()
@ApiTags('系统-菜单')
@Controller('system/menu')
@UseGuards(DataScopeGuard)
export class SystemMenuController {
  constructor(private readonly menus: MenuService) {}

  /** 创建菜单 */
  @ApiOperation({ summary: '创建菜单' })
  @Permissions('System:Menu:Create')
  @Post()
  @RequireGlobalScope()
  async create(@Body() body: CreateMenuDto) {
    return this.menus.create(body);
  }

  /** 菜单变更影响分析 */
  @ApiOperation({ summary: '菜单变更影响分析' })
  @Get(':id/impact')
  @Permissions('System:Menu:List')
  @RequireGlobalScope()
  async impact(@Param('id') id: string) {
    return this.menus.impact(id);
  }

  /** 查询完整菜单树 */
  @ApiOperation({ summary: '查询完整菜单树' })
  @GlobalList()
  @Get('list')
  @Permissions('System:Menu:List')
  @RequireGlobalScope()
  async list() {
    return this.menus.tree();
  }

  /** 校验菜单名称是否已存在 */
  @ApiOperation({ summary: '校验菜单名称是否存在' })
  @Get('name-exists')
  @Permissions('System:Menu:List')
  @RequireGlobalScope()
  async nameExists(@Query('name') name: string, @Query('id') id?: string) {
    return this.menus.nameExists(name, id);
  }

  /** 校验路由地址是否已存在 */
  @ApiOperation({ summary: '校验路由地址是否存在' })
  @Get('path-exists')
  @Permissions('System:Menu:List')
  @RequireGlobalScope()
  async pathExists(@Query('path') path: string, @Query('id') id?: string) {
    return this.menus.pathExists(path, id);
  }

  /** 彻底删除回收站记录 */
  @ApiOperation({ summary: '彻底删除回收站记录' })
  @Delete('trash/:id')
  @Permissions('System:Menu:Delete')
  @RequireGlobalScope()
  async purge(@Param('id') id: string) {
    return this.menus.purge(id);
  }

  /** 删除菜单及其子菜单（写入回收站） */
  @ApiOperation({ summary: '删除菜单及其子菜单' })
  @Delete(':id')
  @Permissions('System:Menu:Delete')
  @RequireGlobalScope()
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.menus.remove(id, user);
  }

  /** 从回收站恢复菜单子树 */
  @ApiOperation({ summary: '从回收站恢复菜单' })
  @Permissions('System:Menu:Delete')
  @Post('trash/:id/restore')
  @RequireGlobalScope()
  async restore(@Param('id') id: string) {
    return this.menus.restore(id);
  }

  /** 批量更新菜单排序（拖拽排序） */
  @ApiOperation({ summary: '批量更新菜单排序' })
  @Permissions('System:Menu:Edit')
  @Post('sort')
  @RequireGlobalScope()
  async sort(@Body() body: SortItemsDto) {
    return this.menus.updateSort(body.items);
  }

  /** 菜单回收站列表 */
  @ApiOperation({ summary: '菜单回收站列表' })
  @Get('trash')
  @Permissions('System:Menu:List')
  @RequireGlobalScope()
  async trash() {
    return this.menus.trashList();
  }

  /** 更新菜单 */
  @ApiOperation({ summary: '更新菜单' })
  @Permissions('System:Menu:Edit')
  @Put(':id')
  @RequireGlobalScope()
  async update(@Param('id') id: string, @Body() body: UpdateMenuDto) {
    return this.menus.update(id, body);
  }
}

/**
 * 当前用户菜单接口，供前端生成动态路由与侧边栏。
 */
@ApiBearerAuth()
@ApiTags('菜单')
@Controller('menu')
@UseGuards(DataScopeGuard)
export class MenuController {
  constructor(private readonly menus: MenuService) {}

  /** 登录用户可见的菜单（用于动态路由与侧边栏） */
  @ApiOperation({ summary: '查询当前用户可见菜单' })
  @Get('all')
  async all(@CurrentUser() user: AuthUser) {
    return this.menus.menusForUser(user.roles);
  }
}
