import type { AuthUser } from '../../common/current-user.decorator';

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions, ScopedList } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { KnowledgeListQueryDto, UploadKnowledgeDto } from './dto/knowledge.dto';
import { KnowledgeService } from './knowledge.service';

/**
 * 知识库接口。
 *
 * P2.2 先提供上传、列表、重建和软删；菜单与页面在 P2.4 接入。
 * 权限走 `Agent:Knowledge:*`，页面入口与按钮在 P2.4 接入。
 */
@ApiBearerAuth()
@ApiTags('Agent-知识库')
@Controller('agent/knowledge')
@UseGuards(DataScopeGuard)
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  /**
   * 分页查询可见文档。
   */
  @ApiOperation({ summary: '知识库文档列表' })
  /* eslint-disable perfectionist/sort-decorators */
  @ScopedList()
  @Get('list')
  @Permissions('Agent:Knowledge:List')
  /* eslint-enable perfectionist/sort-decorators */
  async list(
    @Query() query: KnowledgeListQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.knowledge.list(query, user);
  }

  /* eslint-disable perfectionist/sort-classes */
  /**
   * 文档详情。
   */
  @ApiOperation({ summary: '知识库文档详情' })
  @Get(':id')
  @Permissions('Agent:Knowledge:List')
  async detail(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.knowledge.detail(id, user);
  }
  /* eslint-enable perfectionist/sort-classes */

  /**
   * 重建文档切片与向量。
   */
  @ApiOperation({ summary: '重建知识库文档' })
  @Permissions('Agent:Knowledge:Reindex')
  @Post(':id/reindex')
  async reindex(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.knowledge.reindex(id, user);
  }

  /**
   * 软删文档。
   */
  @ApiOperation({ summary: '删除知识库文档' })
  @Delete(':id')
  @Permissions('Agent:Knowledge:Delete')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.knowledge.remove(id, user);
  }

  /**
   * 上传 Markdown/TXT/PDF/DOCX，落 pending 后异步摄取。
   */
  @ApiBody({
    schema: {
      properties: {
        aclScope: { type: 'string' },
        file: { format: 'binary', type: 'string' },
        title: { type: 'string' },
      },
      type: 'object',
    },
  })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: '上传知识库文档' })
  @Permissions('Agent:Knowledge:Upload')
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
      storage: memoryStorage(),
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: UploadKnowledgeDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.knowledge.upload(file, user, body);
  }
}
