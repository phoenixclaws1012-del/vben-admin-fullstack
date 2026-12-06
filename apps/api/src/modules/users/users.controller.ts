import type { AuthUser } from '../../common/current-user.decorator';

import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions } from '../../common/decorators';
import { DataScopeService } from '../data-scope/data-scope.service';
import { MenuService } from '../menu/menu.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserListQueryDto } from './dto/user-list-query.dto';
import { UsersService } from './users.service';

/**
 * 用户管理接口。
 */
@ApiBearerAuth()
@ApiTags('系统-用户')
@Controller('system/user')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly menus: MenuService,
    private readonly dataScope: DataScopeService,
  ) {}

  /** 创建用户 */
  @ApiOperation({ summary: '创建用户' })
  @Permissions('System:User:Create')
  @Post()
  async create(@Body() body: CreateUserDto, @CurrentUser() user: AuthUser) {
    await this.assertCanAssignRoles(user, body.roles);
    return this.users.create(body, user);
  }

  /** 分页查询用户列表 */
  @ApiOperation({ summary: '分页查询用户列表' })
  @Get('list')
  @Permissions('System:User:List')
  async list(@Query() query: UserListQueryDto, @CurrentUser() user: AuthUser) {
    const { items, total } = await this.users.list(query, user);
    return {
      code: 0,
      data: { items, total },
      error: null,
      message: 'ok',
    };
  }

  /** 删除用户，不能删除自己 */
  @ApiOperation({ summary: '删除用户' })
  @Delete(':id')
  @Permissions('System:User:Delete')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.users.remove(id, user);
  }

  /** 更新用户 */
  @ApiOperation({ summary: '更新用户' })
  @Permissions('System:User:Edit')
  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() body: UpdateUserDto,
    @CurrentUser() user: AuthUser,
  ) {
    await this.assertCanAssignRoles(user, body.roles, id);
    return this.users.update(id, body, user);
  }

  /**
   * 角色赋值属于高危操作，单独要求 `System:Role:Edit` 权限，
   * 避免只有用户编辑权限的人把账号改成超级管理员。
   *
   * @param operator 当前操作人
   * @param roles 本次提交的角色列表
   * @param targetUserId 编辑时的目标用户 ID，用于识别“未变更”的角色
   */
  private async assertCanAssignRoles(
    operator: AuthUser,
    roles?: string[],
    targetUserId?: string,
  ): Promise<void> {
    if (!Array.isArray(roles)) return;
    if (roles.includes('super') && !operator.roles?.includes('super')) {
      throw new ForbiddenException('只有超级管理员可以分配超级管理员角色');
    }
    const codes = await this.menus.codesForUser(operator.roles ?? []);
    if (!codes.includes('System:Role:Edit')) {
      throw new ForbiddenException('没有分配角色的权限');
    }

    const scope = await this.dataScope.resolve(operator);
    if (!scope.all) {
      const targetUser = targetUserId
        ? await this.users.findById(targetUserId)
        : null;
      const currentRoles = targetUser?.roles ?? [];
      const changed = roles.filter((code) => !currentRoles.includes(code));
      const own = new Set(operator.roles);
      const targetRoles = await this.users.findRolesByCodes(changed);
      const unsafe = targetRoles.filter(
        (role) =>
          role.code !== 'super' &&
          Number(role.dataScope) !== 5 &&
          !own.has(role.code),
      );
      if (unsafe.length > 0) {
        throw new ForbiddenException('不能分配超出自身数据范围的角色');
      }
    }
  }
}
