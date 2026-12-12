import type { Response } from 'express';

import { randomUUID } from 'node:crypto';

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

/** PostgreSQL 错误码到业务提示的映射。 */
const DB_ERROR_MESSAGES: Record<string, string> = {
  '23502': '必填字段不能为空',
  '23503': '存在关联数据，无法完成操作',
  '23505': '数据已存在，请检查唯一字段',
  '23514': '数据不满足约束条件',
  '22007': '时间格式不正确',
  '22008': '时间超出范围',
  '22P02': '参数格式不正确',
};

/** HTTP 状态码到稳定错误码的映射，供前端做文案本地化。 */
const STATUS_ERROR_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
};

/**
 * 全局异常过滤器。
 *
 * 把任意异常转换为统一的 { code, data, error, message, details, requestId } 响应：
 * - 4xx 保留业务提示，校验错误放进 details 数组；
 * - 数据库约束错误转换为可读中文，并附带错误码与约束名；
 * - 5xx 记录完整堆栈，响应带 requestId 便于对照日志。
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  /**
   * 捕获异常并写出统一错误响应。
   *
   * @param exception 抛出的异常对象
   * @param host 当前请求上下文
   */
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest();
    const requestId = String(
      request?.headers?.['x-request-id'] || randomUUID(),
    );

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = '服务器内部错误';
    let details: unknown;
    let cause = '';
    let body: any;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      body = exception.getResponse() as any;
      if (typeof body === 'string') {
        message = body;
      } else if (body?.message) {
        if (Array.isArray(body.message)) {
          details = body.message;
          message = body.message.join('；');
        } else {
          message = body.message;
        }
      } else {
        message = exception.message;
      }
      if (body?.details !== undefined) {
        details = body.details;
      }
      cause = exception.message;
    } else if (exception instanceof QueryFailedError) {
      const driverError = (exception as any).driverError ?? {};
      const dbCode = String(driverError.code ?? '');
      status = dbCode === '23505' || dbCode === '23503' ? 409 : 400;
      message = DB_ERROR_MESSAGES[dbCode] ?? '数据库操作失败';
      details = {
        dbCode: dbCode || undefined,
        constraint: driverError.constraint || undefined,
        detail: driverError.detail || undefined,
      };
      cause = driverError.message || exception.message;
    } else if (exception instanceof Error) {
      cause = exception.message || message;
      // 开发环境直接暴露原始原因，生产环境只返回通用提示，靠 requestId 查日志
      if (process.env.NODE_ENV !== 'production') {
        message = cause;
      }
    }

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR && !details && cause) {
      // 顶层只给通用提示，原始原因放在 details 里，避免前端完全拿不到排查线索
      details = { reason: cause };
    }

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `[${requestId}] ${request?.method} ${request?.url} -> ${status}: ${cause || message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this.logger.warn(
        `[${requestId}] ${request?.method} ${request?.url} -> ${status}: ${cause || message}`,
      );
    }

    const dbCode = String((details as any)?.dbCode ?? '');
    const bodyErrorCode =
      typeof body === 'object' && body?.errorCode ? body.errorCode : undefined;
    const errorCode =
      bodyErrorCode ??
      (dbCode
        ? `DB_${dbCode}`
        : (STATUS_ERROR_CODES[status] ?? 'INTERNAL_ERROR'));

    const retryAfter = (exception as any)?.retryAfter;
    if (retryAfter !== null && retryAfter !== undefined) {
      response.setHeader('Retry-After', String(retryAfter));
    }

    response.setHeader('x-request-id', requestId);
    response.status(status).json({
      code: -1,
      data: null,
      error: message,
      errorCode,
      message,
      details,
      requestId,
    });
  }
}
