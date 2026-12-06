import 'reflect-metadata';

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory, Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { join } from 'node:path';

import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { ResponseInterceptor } from './common/response';

/**
 * 启动 NestJS 应用：配置全局前缀、Cookie、CORS、静态资源、
 * 统一响应拦截器与异常过滤器，然后监听端口。
 */
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.enableCors({
    origin: true,
    credentials: true,
    exposedHeaders: ['*'],
  });
  app.useBodyParser('json', { limit: '10mb' });
  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads/' });

  app.useGlobalInterceptors(new ResponseInterceptor(app.get(Reflector)));
  app.useGlobalFilters(new AllExceptionsFilter());

  const port = Number(config.get('PORT', 5320));
  await app.listen(port, '0.0.0.0');
  Logger.log(`Backend is running on http://localhost:${port}/api`, 'Bootstrap');
}

bootstrap();
