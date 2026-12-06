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
import { MenuService } from './menu.service';

@Controller('system/menu')
export class SystemMenuController {
  constructor(private readonly menus: MenuService) {}

  @Get('list')
  async list() {
    return this.menus.tree();
  }

  @Get('name-exists')
  async nameExists(@Query('name') name: string, @Query('id') id?: string) {
    return this.menus.nameExists(name, id);
  }

  @Get('path-exists')
  async pathExists(@Query('path') path: string, @Query('id') id?: string) {
    return this.menus.pathExists(path, id);
  }

  @Post()
  async create(@Body() body: Record<string, any>) {
    return this.menus.create(body);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.menus.update(id, body);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.menus.remove(id);
  }
}

@Controller('menu')
export class MenuController {
  constructor(private readonly menus: MenuService) {}

  /** 登录用户可见的菜单（用于动态路由与侧边栏） */
  @Get('all')
  async all(@CurrentUser() user: AuthUser) {
    return this.menus.menusForUser(user.roles);
  }
}
