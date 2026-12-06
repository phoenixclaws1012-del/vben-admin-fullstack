import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

import { LogEntity } from './log.entity';
import { LogService } from './log.service';

/** 需要写入操作日志的模块路径 → 模块编码 */
const MODULE_BY_PATH: Record<string, string> = {
  dept: 'dept',
  dict: 'dict',
  log: 'log',
  menu: 'menu',
  role: 'role',
  user: 'user',
};

/** 请求体中需要脱敏的字段 */
const SENSITIVE_KEYS = new Set([
  'accessToken',
  'confirmPassword',
  'newPassword',
  'oldPassword',
  'password',
  'refreshToken',
  'token',
]);

/** 单条日志参数的最大字符数 */
const MAX_PARAMS_LENGTH = 4000;

/**
 * 递归脱敏请求参数。
 *
 * 密码、令牌等字段统一替换为 `***`；超长字符串与过深对象做截断，
 * 避免日志表被大字段撑爆。
 *
 * @param value 原始值
 * @param depth 当前递归深度
 */
function sanitize(value: any, depth = 0): any {
  if (depth > 5) return '[deep]';
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitize(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const result: Record<string, any> = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = SENSITIVE_KEYS.has(key) ? '***' : sanitize(item, depth + 1);
    }
    return result;
  }
  if (typeof value === 'string' && value.length > 500) {
    return `${value.slice(0, 500)}...`;
  }
  return value;
}

/**
 * 把请求体压缩成可入库的 JSON 对象。
 *
 * @param body 原始请求体
 */
function buildParams(body: any): null | Record<string, any> {
  if (!body || typeof body !== 'object' || Object.keys(body).length === 0) {
    return null;
  }
  const safe = sanitize(body);
  const text = JSON.stringify(safe);
  if (text.length > MAX_PARAMS_LENGTH) {
    return { _truncated: true, raw: text.slice(0, MAX_PARAMS_LENGTH) };
  }
  return safe;
}

/**
 * 操作日志拦截器。
 *
 * 只记录系统管理模块中的写请求（POST/PUT/PATCH/DELETE）。
 * 日志写入是异步的，不阻塞也不影响业务响应。
 */
@Injectable()
export class LogInterceptor implements NestInterceptor {
  constructor(private readonly logs: LogService) {}

  /**
   * 拦截请求并在响应结束或异常时写入日志。
   *
   * @param context 执行上下文
   * @param next 后续处理器
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (context.getType() !== 'http') return next.handle();

    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const method = String(request.method ?? '').toUpperCase();
    if (!['DELETE', 'PATCH', 'POST', 'PUT'].includes(method)) {
      return next.handle();
    }

    const path = String(request.originalUrl ?? request.url ?? '').split('?')[0];
    const cleanPath = path.replace(/^\/api/, '');
    const systemMatch = /^\/system\/([^/]+)/.exec(cleanPath);
    let module = systemMatch ? MODULE_BY_PATH[systemMatch[1]] : undefined;
    if (!module && cleanPath === '/user/profile') module = 'profile';
    if (!module && cleanPath === '/auth/password') module = 'auth';
    if (!module) return next.handle();

    const action = this.resolveAction(method, cleanPath);
    const startedAt = Date.now();
    const user = request.user ?? {};

    const write = (
      status: number,
      httpStatus: number,
      errorMessage?: string,
    ) => {
      const data: Partial<LogEntity> = {
        action,
        durationMs: Date.now() - startedAt,
        errorMessage: errorMessage ? errorMessage.slice(0, 500) : null,
        httpStatus,
        ip: request.ip ?? request.socket?.remoteAddress ?? null,
        method,
        module,
        name: user.name ?? null,
        params: buildParams(request.body),
        path: cleanPath,
        status,
        userId: user.id ?? null,
        username: user.username ?? null,
      };
      void this.logs.record(data);
    };

    return next.handle().pipe(
      tap({
        next: () => write(1, response.statusCode ?? 200),
        error: (error) => {
          const httpStatus = Number(
            error?.getStatus?.() ?? error?.status ?? 500,
          );
          write(0, httpStatus, error?.message ?? '未知错误');
        },
      }),
    );
  }

  /**
   * 根据方法与路径判断操作动作。
   *
   * @param method HTTP 方法
   * @param path 去掉 /api 前缀的路径
   */
  private resolveAction(method: string, path: string): string {
    if (method === 'DELETE') {
      return path.endsWith('/clear') ? 'clear' : 'delete';
    }
    if (method === 'POST') return 'create';
    return 'update';
  }
}
