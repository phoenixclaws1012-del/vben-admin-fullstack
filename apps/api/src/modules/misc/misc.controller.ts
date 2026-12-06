import { randomUUID } from 'node:crypto';
import { extname, join } from 'node:path';

import {
  Controller,
  Get,
  Header,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { diskStorage } from 'multer';

import { Public, SkipWrap } from '../../common/decorators';

/**
 * 杂项接口：健康检查、状态码调试、测试接口、大整数演示与文件上传。
 */
@Controller()
export class MiscController {
  constructor(private readonly config: ConfigService) {}

  /** 返回包含超大整数的原始 JSON 文本，用于演示精度处理 */
  @Get('demo/bigint')
  @Header('Content-Type', 'application/json; charset=utf-8')
  @SkipWrap()
  bigint() {
    return `{
  "code": 0,
  "message": "success",
  "data": [
    {
      "id": 123456789012345678901234567890123456789012345678901234567890,
      "name": "John Doe",
      "age": 30,
      "email": "john-doe@demo.com"
    },
    {
      "id": 987654321098765432109876543210987654321098765432109876543210,
      "name": "Jane Smith",
      "age": 25,
      "email": "jane@demo.com"
    }
  ]
}`;
  }

  /** 根路径，返回后端运行状态页 */
  @Get()
  @Public()
  index() {
    return `<h1>Vben Admin Backend</h1><p>NestJS + PostgreSQL + Redis is running.</p>`;
  }

  /** 按查询参数返回指定 HTTP 状态码，用于调试 */
  @Get('status')
  @Public()
  status(
    @Query('status') status: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const code = Number(status) || 400;
    res.status(code);
    return { code: -1, data: null, error: status, message: status };
  }

  /** GET 测试接口 */
  @Get('test')
  @Public()
  testGet() {
    return 'Test get handler';
  }

  /** POST 测试接口 */
  @Post('test')
  @Public()
  testPost() {
    return 'Test post handler';
  }

  /**
   * 上传文件到本地 uploads 目录，返回可访问 URL。
   */
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: join(process.cwd(), 'uploads'),
        filename: (_req, file, callback) => {
          const ext = extname(file.originalname || '');
          callback(null, `${randomUUID()}${ext}`);
        },
      }),
      limits: { fileSize: 20 * 1024 * 1024 },
    }),
  )
  upload(@UploadedFile() file: Express.Multer.File) {
    const base = this.config.get('PUBLIC_BASE_URL', 'http://localhost:5320');
    return {
      url: file ? `${base}/uploads/${file.filename}` : '',
      name: file?.originalname,
      size: file?.size,
    };
  }
}
