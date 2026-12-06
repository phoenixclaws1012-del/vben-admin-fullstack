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
import { MenuService } from './menu.service';

/**
 * 菜单管理接口：菜单树查询、唯一性校验与 CRUD。
 */
@Controller('system/menu')
export class SystemMenuController {
  constructor(private readonly menus: MenuService) {}

  /** 查询完整菜单树 */
  @Get('list')
  async list() {
    return this.menus.tree();
  }

  /** 校验菜单名称是否已存在 */
  @Get('name-exists')
  async nameExists(@Query('name') name: string, @Query('id') id?: string) {
    return this.menus.nameExists(name, id);
  }

  /** 校验路由地址是否已存在 */
  @Get('path-exists')
  async pathExists(@Query('path') path: string, @Query('id') id?: string) {
    return this.menus.pathExists(path, id);
  }

  /** 创建菜单 */
  @Post()
  async create(@Body() body: Record<string, any>) {
    return this.menus.create(body);
  }

  /** 更新菜单 */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.menus.update(id, body);
  }

  /** 删除菜单及其子菜单 */
  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.menus.remove(id);
  }
}

/**
 * 当前用户菜单接口，供前端生成动态路由与侧边栏。
 */
@Controller('menu')
export class MenuController {
  constructor(private readonly menus: MenuService) {}

  /** 登录用户可见的菜单（用于动态路由与侧边栏） */
  @Get('all')
  async all(@CurrentUser() user: AuthUser) {
    return this.menus.menusForUser(user.roles);
  }
}
