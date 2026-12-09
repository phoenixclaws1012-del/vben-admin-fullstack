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

import { GlobalList, Permissions } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { CreatePostDto } from './dto/create-post.dto';
import { PostListQueryDto } from './dto/post-list-query.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { PostsService } from './posts.service';

/**
 * 岗位管理接口。
 *
 * 岗位是全局配置，写操作要求全部数据范围；
 * 下拉选项同时放行用户新增/编辑权限，供用户表单选择岗位。
 */
@ApiBearerAuth()
@ApiTags('系统-岗位')
@Controller('system/post')
@UseGuards(DataScopeGuard)
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  /** 校验岗位编码是否存在 */
  @ApiOperation({ summary: '校验岗位编码是否存在' })
  @Get('code-exists')
  @Permissions('System:Post:List')
  @RequireGlobalScope()
  async codeExists(@Query('code') code: string, @Query('id') id?: string) {
    return this.posts.codeExists(code, id);
  }

  /** 创建岗位 */
  @ApiOperation({ summary: '创建岗位' })
  @Permissions('System:Post:Create')
  @Post()
  @RequireGlobalScope()
  async create(@Body() body: CreatePostDto) {
    return this.posts.create(body);
  }

  /** 分页查询岗位 */
  @ApiOperation({ summary: '分页查询岗位' })
  @GlobalList()
  @Get('list')
  @Permissions('System:Post:List')
  @RequireGlobalScope()
  async list(@Query() query: PostListQueryDto) {
    const { items, total } = await this.posts.list(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  /** 分页查询岗位成员 */
  @ApiOperation({ summary: '查询岗位成员' })
  @Get(':id/members')
  @Permissions('System:Post:List')
  @RequireGlobalScope()
  async members(
    @Param('id') id: string,
    @Query('name') name?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.posts.members(
      id,
      Number(page) || 1,
      Number(pageSize) || 20,
      name,
    );
  }

  /** 查询启用岗位，供用户表单下拉使用 */
  @ApiOperation({ summary: '查询启用岗位选项' })
  @Get('options')
  @Permissions('System:Post:List', 'System:User:Create', 'System:User:Edit')
  async options() {
    return this.posts.options();
  }

  /** 删除岗位 */
  @ApiOperation({ summary: '删除岗位' })
  @Delete(':id')
  @Permissions('System:Post:Delete')
  @RequireGlobalScope()
  async remove(@Param('id') id: string) {
    return this.posts.remove(id);
  }

  /** 更新岗位 */
  @ApiOperation({ summary: '更新岗位' })
  @Permissions('System:Post:Edit')
  @Put(':id')
  @RequireGlobalScope()
  async update(@Param('id') id: string, @Body() body: UpdatePostDto) {
    return this.posts.update(id, body);
  }
}
