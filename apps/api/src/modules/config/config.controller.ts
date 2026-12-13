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
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { GlobalList, Permissions, Public } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { ConfigAdminService } from './config-admin.service';
import { ConfigLogService } from './config-log.service';
import { SystemConfigService } from './config.service';
import { ConfigListQueryDto } from './dto/config-list-query.dto';
import { CreateConfigDto } from './dto/create-config.dto';
import { UpdateConfigDto } from './dto/update-config.dto';

/**
 * 系统参数接口。
 */
@ApiBearerAuth()
@ApiTags('系统-参数')
@Controller('system/config')
export class SystemConfigController {
  constructor(
    private readonly configs: SystemConfigService,
    private readonly admin: ConfigAdminService,
    private readonly logService: ConfigLogService,
  ) {}

  /** 创建参数 */
  @ApiOperation({ summary: '创建参数' })
  @Permissions('System:Config:Create')
  @Post()
  @RequireGlobalScope()
  @UseGuards(DataScopeGuard)
  async create(
    @Body() body: CreateConfigDto,
    @CurrentUser() user: AuthUser,
    @Req() request: { ip?: string },
  ) {
    return this.admin.create(body, user, request.ip);
  }

  /** 分页查询参数 */
  @ApiOperation({ summary: '分页查询参数' })
  @Get('list')
  @GlobalList()
  @Permissions('System:Config:List')
  @RequireGlobalScope()
  @UseGuards(DataScopeGuard)
  async list(@Query() query: ConfigListQueryDto) {
    return this.admin.list(query);
  }

  /** 参数变更记录 */
  @ApiOperation({ summary: '参数变更记录' })
  @Get(':id/logs')
  @Permissions('System:Config:List')
  @RequireGlobalScope()
  @UseGuards(DataScopeGuard)
  async logs(
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.logService.list(id, Number(page), Number(pageSize));
  }

  /** 密码策略与初始密码模式，供用户表单使用；不返回任何密码明文 */
  @ApiOperation({ summary: '查询密码策略' })
  @Get('password-policy')
  async passwordPolicy() {
    const [policy, init, reset] = await Promise.all([
      this.configs.passwordPolicy(),
      this.configs.initPasswordPolicy('init'),
      this.configs.initPasswordPolicy('reset'),
    ]);
    return { ...policy, init, reset };
  }

  /** 公开参数：分页、上传限制、水印开关等，无需登录即可读取 */
  @ApiOperation({ summary: '公开参数' })
  @Get('public')
  @Public()
  async publicConfigs() {
    return this.configs.publicConfigs();
  }

  /** 删除参数 */
  @ApiOperation({ summary: '删除参数' })
  @Delete(':id')
  @Permissions('System:Config:Delete')
  @RequireGlobalScope()
  @UseGuards(DataScopeGuard)
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() request: { ip?: string },
  ) {
    return this.admin.remove(id, user, request.ip);
  }

  /** 查看敏感参数明文，仅超管可用 */
  @ApiOperation({ summary: '查看敏感参数' })
  @Get(':id/secret')
  @Permissions('System:Config:Secret')
  @RequireGlobalScope()
  @UseGuards(DataScopeGuard)
  async secret(@Param('id') id: string) {
    return this.admin.revealSecret(id);
  }

  /** 更新参数 */
  @ApiOperation({ summary: '更新参数' })
  @Permissions('System:Config:Edit')
  @Put(':id')
  @RequireGlobalScope()
  @UseGuards(DataScopeGuard)
  async update(
    @Param('id') id: string,
    @Body() body: UpdateConfigDto,
    @CurrentUser() user: AuthUser,
    @Req() request: { ip?: string },
  ) {
    return this.admin.update(id, body, user, request.ip);
  }
}
