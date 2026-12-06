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
import { extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

import { Public, SkipWrap } from '../../common/decorators';

@Controller()
export class MiscController {
  constructor(private readonly config: ConfigService) {}

  @Public()
  @Get()
  index() {
    return `<h1>Vben Admin Backend</h1><p>NestJS + PostgreSQL + Redis is running.</p>`;
  }

  @Public()
  @Get('status')
  status(@Query('status') status: string, @Res({ passthrough: true }) res: Response) {
    const code = Number(status) || 400;
    res.status(code);
    return { code: -1, data: null, error: status, message: status };
  }

  @Public()
  @Get('test')
  testGet() {
    return 'Test get handler';
  }

  @Public()
  @Post('test')
  testPost() {
    return 'Test post handler';
  }

  @SkipWrap()
  @Get('demo/bigint')
  @Header('Content-Type', 'application/json; charset=utf-8')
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
