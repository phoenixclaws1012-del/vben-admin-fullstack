import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions, ScopedList, SkipWrap } from '../../common/decorators';
import { DataScopeService } from '../data-scope/data-scope.service';
import { RequireDeptScope } from '../data-scope/require-dept-scope.decorator';
import { LogListQueryDto } from '../log/dto/log-list-query.dto';
import { LogService } from '../log/log.service';
import { MenuService } from '../menu/menu.service';
import { TransferService } from '../transfer/transfer.service';
import {
  BatchUserDeleteDto,
  BatchUserDeptDto,
  BatchUserLeaderDeptsDto,
  BatchUserPostsDto,
  BatchUserStatusDto,
} from './dto/batch-user.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserListQueryDto } from './dto/user-list-query.dto';
import { UsersBatchService } from './users-batch.service';
import { UsersImportService } from './users-import.service';
import { UsersQueryService } from './users-query.service';
import { UsersService } from './users.service';

/* eslint-disable perfectionist/sort-classes -- 路由按声明顺序注册，静态路由必须排在 :id 之前 */

/**
 * 用户管理接口。
 */
@ApiBearerAuth()
@ApiTags('系统-用户')
@Controller('system/user')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly batch: UsersBatchService,
    private readonly imports: UsersImportService,
    private readonly query: UsersQueryService,
    private readonly menus: MenuService,
    private readonly dataScope: DataScopeService,
    private readonly logs: LogService,
    private readonly transfers: TransferService,
  ) {}

  /** 批量删除用户 */
  @ApiOperation({ summary: '批量删除用户' })
  @Permissions('System:User:Delete')
  @Post('batch/delete')
  async batchDelete(
    @Body() body: BatchUserDeleteDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.batch.batchRemove(body.ids, user);
  }

  /** 批量调整用户部门 */
  @ApiOperation({ summary: '批量调整用户部门' })
  @Permissions('System:User:Edit')
  @Post('batch/dept')
  @RequireDeptScope('deptId')
  async batchDept(
    @Body() body: BatchUserDeptDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.batch.batchUpdateDept(body.ids, body.deptId, user);
  }

  /** 批量设置用户岗位 */
  @ApiOperation({ summary: '批量设置用户岗位' })
  @Permissions('System:User:Edit')
  @Post('batch/posts')
  async batchPosts(
    @Body() body: BatchUserPostsDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.batch.batchUpdatePosts(body.ids, body.postIds, user);
  }

  /** 批量修改用户状态 */
  @ApiOperation({ summary: '批量修改用户状态' })
  @Permissions('System:User:Edit')
  @Post('batch/status')
  async batchStatus(
    @Body() body: BatchUserStatusDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.batch.batchUpdateStatus(body.ids, body.status, user);
  }

  /** 创建用户 */
  @ApiOperation({ summary: '创建用户' })
  @Permissions('System:User:Create')
  @Post()
  async create(@Body() body: CreateUserDto, @CurrentUser() user: AuthUser) {
    await this.assertCanAssignRoles(user, body.roles);
    return this.users.create(body, user);
  }

  /** 按当前筛选条件创建用户导出任务 */
  @ApiOperation({ summary: '导出用户 CSV' })
  @Get('export')
  @Permissions('System:User:List')
  async export(
    @Query() query: UserListQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.transfers.enqueueExport({
      fileName: 'users.csv',
      module: 'user',
      operator: user,
      query: { ...query },
    });
  }

  /** 查询指定用户的操作历史 */
  @ApiOperation({ summary: '查询用户操作历史' })
  @Get(':id/history')
  @Permissions('System:User:List')
  async history(
    @Param('id') id: string,
    @Query() query: LogListQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    // 先校验目标用户是否在当前操作人的数据范围内，避免借历史接口越权
    await this.users.detail(id, user);
    return this.logs.list({ ...query, targetUserId: id }, user);
  }

  /** 导出指定用户的操作历史 CSV */
  @ApiOperation({ summary: '导出用户操作历史 CSV' })
  @Get(':id/history/export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="user-history.csv"')
  @Permissions('System:User:List')
  @SkipWrap()
  async historyExport(
    @Param('id') id: string,
    @Query() query: LogListQueryDto,
    @CurrentUser() user: AuthUser,
    @Req() request: { ip?: string },
  ) {
    await this.users.detail(id, user);
    return this.logs.exportCsv(
      { ...query, targetUserId: id },
      user,
      request.ip,
    );
  }

  /** 批量导入用户 */
  @ApiOperation({ summary: '批量导入用户' })
  @Permissions('System:User:Create')
  @Post('import')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async import(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file) throw new BadRequestException('请选择 CSV 文件');
    if (!/\.(csv|xlsx)$/i.test(file.originalname)) {
      throw new BadRequestException('仅支持 CSV 或 XLSX 文件，请先下载模板');
    }
    // 导入包含角色列，必须同时具备分配角色的权限，避免借导入提权
    const codes = await this.menus.codesForUser(user.roles ?? []);
    if (!codes.includes('System:Role:Edit')) {
      throw new ForbiddenException('没有分配角色的权限');
    }
    return this.transfers.enqueueImport({
      buffer: file.buffer,
      fileName: file.originalname,
      module: 'user',
      operator: user,
    });
  }

  /** 下载用户导入模板 */
  @ApiOperation({ summary: '下载用户导入模板' })
  @Get('import-template')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="user-import-template.csv"',
  )
  @Permissions('System:User:List')
  @SkipWrap()
  importTemplate() {
    return this.imports.importTemplate();
  }

  /** 下载 XLSX 用户导入模板 */
  @ApiOperation({ summary: '下载用户导入模板（XLSX）' })
  @Get('import-template/xlsx')
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @Header(
    'Content-Disposition',
    'attachment; filename="user-import-template.xlsx"',
  )
  @Permissions('System:User:List')
  @SkipWrap()
  importTemplateXlsx() {
    return this.imports.importTemplateXlsx();
  }

  /** 批量查询用户负责的部门，用于批量停用/删除前的影响提示 */
  @ApiOperation({ summary: '批量查询用户负责的部门' })
  @Permissions('System:User:List')
  @Post('leader-depts/batch')
  async leaderDeptImpacts(
    @Body() body: BatchUserLeaderDeptsDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.users.leaderDeptImpacts(body.ids, user);
  }

  /** 查询用户负责的部门，用于编辑前的影响提示 */
  @ApiOperation({ summary: '查询用户负责的部门' })
  @Get(':id/leader-depts')
  @Permissions('System:User:List')
  async leaderDepts(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.users.leaderDepts(id, user);
  }

  /** 分页查询用户列表 */
  @ApiOperation({ summary: '分页查询用户列表' })
  @Get('list')
  @Permissions('System:User:List')
  @ScopedList()
  async list(@Query() query: UserListQueryDto, @CurrentUser() user: AuthUser) {
    const { items, total } = await this.query.list(query, user);
    return {
      code: 0,
      data: { items, total },
      error: null,
      message: 'ok',
    };
  }

  /**
   * 用户下拉选项，供部门负责人选择器使用。
   *
   * 部门编辑也会用到，所以同时放行 `System:Dept:Edit`。
   */
  @ApiOperation({ summary: '用户下拉选项' })
  @Get('options')
  @Permissions('System:User:List', 'System:Dept:Edit')
  async options(
    @Query('keyword') keyword: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.query.options(keyword, user);
  }

  /**
   * 查询用户详情。
   *
   * 必须放在 `list`、`export`、`options` 等静态路由之后，
   * 否则 `:id` 会先匹配到 `/system/user/list`。
   */
  @ApiOperation({ summary: '查询用户详情' })
  @Get(':id')
  @Permissions('System:User:List')
  async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.users.detail(id, user);
  }

  /** 删除用户，不能删除自己 */
  @ApiOperation({ summary: '删除用户' })
  @Delete(':id')
  @Permissions('System:User:Delete')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.users.remove(id, user);
  }

  /**
   * 重置用户密码。
   *
   * 不传密码时按系统重置密码策略取固定值或随机生成；随机密码只在本次
   * 响应中返回一次。
   */
  @ApiOperation({ summary: '重置用户密码' })
  @Permissions('System:User:ResetPwd')
  @Post(':id/reset-password')
  async resetPassword(
    @Param('id') id: string,
    @Body() body: ResetPasswordDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.users.resetPassword(id, body?.password, user);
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
