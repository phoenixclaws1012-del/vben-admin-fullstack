import type { Request, Response } from 'express';

import type { AuthUser } from '../../common/current-user.decorator';

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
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
import { Permissions, ScopedList, SkipWrap } from '../../common/decorators';
import { buildAuditContext } from '../audit/audit-context';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import {
  KnowledgeListQueryDto,
  SearchKnowledgeDto,
  UploadKnowledgeDto,
} from './dto/knowledge.dto';
import { KnowledgeSearchService } from './knowledge-search.service';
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
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly search: KnowledgeSearchService,
  ) {}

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

  /**
   * 文档切片列表，用于页面内预览原文。
   */
  @ApiOperation({ summary: '知识库文档切片' })
  @Get(':id/chunks')
  @Permissions('Agent:Knowledge:List')
  async chunks(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.knowledge.chunks(id, user);
  }
  /* eslint-enable perfectionist/sort-classes */

  /**
   * 重建文档切片与向量。
   */
  @ApiOperation({ summary: '重建知识库文档' })
  @Permissions('Agent:Knowledge:Reindex')
  @Post(':id/reindex')
  async reindex(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
  ) {
    return this.knowledge.reindex(id, user, buildAuditContext(request));
  }

  /**
   * 软删文档。
   */
  @ApiOperation({ summary: '删除知识库文档' })
  @Delete(':id')
  @Permissions('Agent:Knowledge:Delete')
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
  ) {
    return this.knowledge.remove(id, user, buildAuditContext(request));
  }

  /**
   * 检索测试：用真实检索服务跑一条问题，便于验收召回效果。
   */
  @ApiOperation({ summary: '知识库检索测试' })
  @Permissions('Agent:Knowledge:Search')
  @Post('search')
  async searchTest(
    @Body() body: SearchKnowledgeDto,
    @CurrentUser() user: AuthUser,
  ) {
    const items = await this.search.search(
      { query: body.query, topK: body.topK },
      user,
    );
    return { items, total: items.length };
  }

  /**
   * 文档原件信息：文件名、类型、大小，文本类直接带正文。
   */
  @ApiOperation({ summary: '知识库文档原件信息' })
  @Get(':id/source')
  @Permissions('Agent:Knowledge:List')
  async source(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.knowledge.source(id, user);
  }

  /**
   * 文档原件内容，供前端内嵌预览或下载。
   */
  @ApiOperation({ summary: '知识库文档原件内容' })
  @Get(':id/source/raw')
  @Permissions('Agent:Knowledge:List')
  @SkipWrap()
  async sourceRaw(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Res() res: Response,
  ) {
    const { buffer, fileName, mime } = await this.knowledge.sourceBuffer(
      id,
      user,
    );
    res.setHeader('Content-Type', mime || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    res.setHeader('Content-Length', String(buffer.byteLength));
    res.send(buffer);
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
    @Req() request: Request,
  ) {
    return this.knowledge.upload(file, user, body, buildAuditContext(request));
  }
}
