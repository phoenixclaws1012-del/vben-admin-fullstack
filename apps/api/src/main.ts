import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory, Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { ResponseInterceptor } from './common/response';
import { JwtAuthGuard } from './modules/auth/auth.guard';
import { DataScopeService } from './modules/data-scope/data-scope.service';
import { ScopedListInterceptor } from './modules/data-scope/scoped-list.interceptor';
import { FileStorageService } from './modules/files/file-storage.service';
import { FilesService } from './modules/files/files.service';
import {
  createUploadAccessHandler,
  uploadAccessDeps,
} from './modules/files/upload-access.handler';
import { KnowledgeService } from './modules/knowledge/knowledge.service';

import 'reflect-metadata';

/**
 * 启动 NestJS 应用：配置全局前缀、安全头、Cookie、CORS、静态资源、
 * 参数校验、统一响应、Swagger 文档与异常过滤器，然后监听端口。
 */
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);
  const isProduction = config.get('NODE_ENV') === 'production';
  const swaggerSetting = config.get<boolean | string>('SWAGGER_ENABLED');
  const swaggerEnabled =
    swaggerSetting === undefined
      ? !isProduction
      : String(swaggerSetting).toLowerCase() !== 'false';
  const corsOrigins = String(config.get('CORS_ORIGIN', ''))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (isProduction && corsOrigins.length === 0) {
    throw new Error('生产环境必须配置 CORS_ORIGIN');
  }
  if (corsOrigins.includes('*')) {
    throw new Error('CORS_ORIGIN 不允许使用 *，请配置明确的域名');
  }
  if (isProduction) {
    const secretKeys = [
      'DB_PASSWORD',
      'REDIS_PASSWORD',
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'CONFIG_ENCRYPTION_KEY',
    ];
    const placeholders = secretKeys.filter((key) =>
      String(config.get(key, '')).includes('CHANGE_ME'),
    );
    if (placeholders.length > 0) {
      throw new Error(`生产环境仍在使用模板占位值：${placeholders.join(', ')}`);
    }
    if (
      String(config.get('JWT_ACCESS_SECRET')) ===
      String(config.get('JWT_REFRESH_SECRET'))
    ) {
      throw new Error('JWT_ACCESS_SECRET 与 JWT_REFRESH_SECRET 不能相同');
    }
    if (String(config.get('CONFIG_ENCRYPTION_KEY')).length < 32) {
      throw new Error('CONFIG_ENCRYPTION_KEY 至少需要 32 位');
    }
  }

  app.setGlobalPrefix('api');
  if (String(config.get('TRUST_PROXY', 'false')).toLowerCase() === 'true') {
    // 部署在 Nginx / 网关后时，使用 X-Forwarded-For 记录真实客户端 IP
    app.set('trust proxy', 1);
  }
  app.use(
    helmet({
      // Swagger UI 依赖内联脚本；仅在开启文档时关闭 CSP
      contentSecurityPolicy: swaggerEnabled ? false : undefined,
    }),
  );
  app.use(cookieParser());
  app.enableCors({
    // 开发环境未配置白名单时放开；生产环境已在启动阶段强制校验
    origin: corsOrigins.length > 0 ? corsOrigins : true,
    credentials: true,
    exposedHeaders: ['*'],
  });
  app.useBodyParser('json', { limit: '10mb' });
  // 上传目录不再裸挂静态目录：文件 URL 只是标识，下载要走鉴权出口。
  // 头像保持匿名可读（<img> 带不了请求头），知识库文件再过一遍文档 ACL。
  const guard = app.get(JwtAuthGuard);
  app
    .getHttpAdapter()
    .getInstance()
    .get(
      '/uploads/*splat',
      createUploadAccessHandler(
        uploadAccessDeps({
          authenticate: (token) => guard.resolveUser(token),
          files: app.get(FilesService),
          knowledge: app.get(KnowledgeService),
          storage: app.get(FileStorageService),
        }),
      ),
    );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalInterceptors(
    new ResponseInterceptor(app.get(Reflector)),
    new ScopedListInterceptor(app.get(Reflector), app.get(DataScopeService)),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Vben Admin API')
      .setDescription('Vben Admin 管理后台后端接口')
      .setVersion('1.0.0')
      .addBearerAuth()
      .addCookieAuth('jwt')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(config.get('PORT', 5320));
  // 默认只监听本机，生产由 Nginx 反代；容器内需显式设置 HOST=0.0.0.0
  const host = config.get<string>('HOST', '127.0.0.1');
  await app.listen(port, host);
  Logger.log(
    `Backend is running on http://${host}:${port}/api${swaggerEnabled ? `, docs at /api/docs` : ', swagger disabled'}`,
    'Bootstrap',
  );
}

void bootstrap();
