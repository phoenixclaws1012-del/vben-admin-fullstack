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
import { SortItemsDto } from '../../common/dto/sort-items.dto';
import { DataScopeService } from '../data-scope/data-scope.service';
import { CreateMenuDto } from './dto/create-menu.dto';
import { UpdateMenuDto } from './dto/update-menu.dto';
import { MenuService } from './menu.service';

/**
 * 菜单管理接口：菜单树查询、唯一性校验与 CRUD。
 */
@ApiBearerAuth()
@ApiTags('系统-菜单')
@Controller('system/menu')
export class SystemMenuController {
  constructor(
    private readonly menus: MenuService,
    private readonly dataScope: DataScopeService,
  ) {}

  /** 创建菜单 */
  @ApiOperation({ summary: '创建菜单' })
  @Permissions('System:Menu:Create')
  @Post()
  async create(@Body() body: CreateMenuDto, @CurrentUser() user: AuthUser) {
    await this.dataScope.assertGlobalConfigAccess(user);
    return this.menus.create(body);
  }

  /** 查询完整菜单树 */
  @ApiOperation({ summary: '查询完整菜单树' })
  @Get('list')
  @Permissions('System:Menu:List')
  async list(@CurrentUser() user: AuthUser) {
    await this.dataScope.assertGlobalConfigAccess(user);
    return this.menus.tree();
  }

  /** 校验菜单名称是否已存在 */
  @ApiOperation({ summary: '校验菜单名称是否存在' })
  @Get('name-exists')
  @Permissions('System:Menu:List')
  async nameExists(
    @Query('name') name: string,
    @Query('id') id?: string,
    @CurrentUser() user?: AuthUser,
  ) {
    if (user) await this.dataScope.assertGlobalConfigAccess(user);
    return this.menus.nameExists(name, id);
  }

  /** 校验路由地址是否已存在 */
  @ApiOperation({ summary: '校验路由地址是否存在' })
  @Get('path-exists')
  @Permissions('System:Menu:List')
  async pathExists(
    @Query('path') path: string,
    @Query('id') id?: string,
    @CurrentUser() user?: AuthUser,
  ) {
    if (user) await this.dataScope.assertGlobalConfigAccess(user);
    return this.menus.pathExists(path, id);
  }

  /** 删除菜单及其子菜单 */
  @ApiOperation({ summary: '删除菜单及其子菜单' })
  @Delete(':id')
  @Permissions('System:Menu:Delete')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    await this.dataScope.assertGlobalConfigAccess(user);
    return this.menus.remove(id);
  }

  /** 批量更新菜单排序（拖拽排序） */
  @ApiOperation({ summary: '批量更新菜单排序' })
  @Permissions('System:Menu:Edit')
  @Post('sort')
  async sort(@Body() body: SortItemsDto, @CurrentUser() user: AuthUser) {
    await this.dataScope.assertGlobalConfigAccess(user);
    return this.menus.updateSort(body.items);
  }

  /** 更新菜单 */
  @ApiOperation({ summary: '更新菜单' })
  @Permissions('System:Menu:Edit')
  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() body: UpdateMenuDto,
    @CurrentUser() user: AuthUser,
  ) {
    await this.dataScope.assertGlobalConfigAccess(user);
    return this.menus.update(id, body);
  }
}

/**
 * 当前用户菜单接口，供前端生成动态路由与侧边栏。
 */
@ApiBearerAuth()
@ApiTags('菜单')
@Controller('menu')
export class MenuController {
  constructor(
    private readonly menus: MenuService,
    private readonly dataScope: DataScopeService,
  ) {}

  /** 登录用户可见的菜单（用于动态路由与侧边栏） */
  @ApiOperation({ summary: '查询当前用户可见菜单' })
  @Get('all')
  async all(@CurrentUser() user: AuthUser) {
    return this.menus.menusForUser(user.roles);
  }
}
