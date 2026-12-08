import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Permissions } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { CacheService } from './cache.service';
import { ClearCacheDto } from './dto/clear-cache.dto';

/**
 * 缓存管理接口。
 */
@ApiBearerAuth()
@ApiTags('系统-缓存')
@Controller('system/cache')
@UseGuards(DataScopeGuard)
export class CacheController {
  constructor(private readonly cache: CacheService) {}

  /** 按分组清理缓存；操作日志由全局拦截器记录 */
  @ApiOperation({ summary: '按分组清理缓存' })
  @Permissions('System:Cache:Clear')
  @Post('clear')
  @RequireGlobalScope()
  async clear(@Body() body: ClearCacheDto) {
    return this.cache.clear(body.group);
  }

  /** 查询缓存分组与键数量 */
  @ApiOperation({ summary: '查询缓存分组' })
  @Get('groups')
  @Permissions('System:Cache:List')
  @RequireGlobalScope()
  async groups() {
    return this.cache.groups();
  }
}
