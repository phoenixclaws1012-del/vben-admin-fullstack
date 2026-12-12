import type { Response } from 'express';

import type { AuthUser } from '../../common/current-user.decorator';

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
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
import { GlobalList, Permissions, SkipWrap } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { FileListQueryDto } from './dto/file-list-query.dto';
import {
  CleanupFilesDto,
  ReferenceFileDto,
  UploadFileDto,
} from './dto/upload-file.dto';
import { FilesService } from './files.service';

/**
 * 文件管理接口。
 *
 * 上传与删除是全局操作，要求全部数据范围；下载沿用列表权限。
 * 文件 URL 走 `/uploads/**` 静态前缀，需登录后才能管理元信息。
 */
@ApiBearerAuth()
@ApiTags('系统-文件')
@Controller('system/file')
@UseGuards(DataScopeGuard)
export class FilesController {
  constructor(private readonly files: FilesService) {}

  /** 清理长期未引用的临时文件 */
  @ApiOperation({ summary: '清理临时文件' })
  @Permissions('System:File:Delete')
  @Post('cleanup')
  @RequireGlobalScope()
  async cleanup(@Body() body: CleanupFilesDto) {
    return this.files.cleanup(body?.days, body?.limit);
  }

  /** 下载文件 */
  @ApiOperation({ summary: '下载文件' })
  @Get(':id/download')
  @Permissions('System:File:List')
  @SkipWrap()
  async download(@Param('id') id: string, @Res() res: Response) {
    const file = await this.files.downloadInfo(id);
    res.download(file.path, file.fileName);
  }

  /** 分页查询文件 */
  @ApiOperation({ summary: '分页查询文件' })
  @Get('list')
  @GlobalList()
  @Permissions('System:File:List')
  @RequireGlobalScope()
  async list(@Query() query: FileListQueryDto) {
    const { items, total } = await this.files.list(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  /** 调整引用计数，供业务模块绑定/解绑文件 */
  @ApiOperation({ summary: '调整文件引用计数' })
  @Permissions('System:File:Upload')
  @Post(':id/reference')
  @RequireGlobalScope()
  async reference(@Param('id') id: string, @Body() body: ReferenceFileDto) {
    return this.files.adjustReference(id, body.delta);
  }

  /** 删除文件 */
  @ApiOperation({ summary: '删除文件' })
  @Delete(':id')
  @Permissions('System:File:Delete')
  @RequireGlobalScope()
  async remove(@Param('id') id: string) {
    return this.files.remove(id);
  }

  /** 上传文件 */
  @ApiBody({
    schema: {
      properties: {
        bizType: { default: 'common', type: 'string' },
        file: { format: 'binary', type: 'string' },
      },
      type: 'object',
    },
  })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: '上传文件' })
  @Permissions('System:File:Upload')
  @Post('upload')
  @RequireGlobalScope()
  @UseInterceptors(
    FileInterceptor('file', {
      // 具体大小限制由参数配置在服务层校验，这里只挡住异常大包
      limits: { fileSize: 100 * 1024 * 1024 },
      storage: memoryStorage(),
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: UploadFileDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.files.upload(file, user, body?.bizType);
  }
}
