import type { ResponseEnvelope } from '@vben/contracts';

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { formatDatesDeep } from './date.util';
import { SKIP_WRAP_KEY } from './decorators';

export type { ResponseEnvelope } from '@vben/contracts';

/**
 * 构造成功响应。
 *
 * @param data 业务数据
 * @param message 提示信息
 */
export function success<T = any>(data: T, message = 'ok'): ResponseEnvelope<T> {
  return { code: 0, data, error: null, message };
}

/**
 * 构造分页成功响应，对完整列表做内存分页。
 *
 * @param page 当前页
 * @param pageSize 每页条数
 * @param list 完整数据列表
 * @param message 提示信息
 */
export function pageSuccess<T = any>(
  page: number,
  pageSize: number,
  list: T[],
  message = 'ok',
): ResponseEnvelope<{ items: T[]; total: number }> {
  const offset = (page - 1) * pageSize;
  const items = list.slice(offset, offset + pageSize);
  return success({ items, total: list.length }, message);
}

/**
 * 统一响应拦截器。
 *
 * 默认把控制器返回值包装为 { code: 0, data, error: null, message: ok }；
 * 标注 @SkipWrap() 的接口原样返回（例如刷新 token）。
 */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  /**
   * 拦截响应并完成统一包装。
   *
   * @param context 执行上下文
   * @param next 后续处理器
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_WRAP_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    return next.handle().pipe(
      map((data) => {
        // 统一把 Date 转成 YYYY-MM-DD HH:mm:ss，避免前端显示 ISO 字符串
        const formatted = formatDatesDeep(data);
        if (skip) {
          return formatted;
        }
        if (
          formatted &&
          typeof formatted === 'object' &&
          'code' in formatted &&
          'data' in formatted
        ) {
          return formatted;
        }
        return success(formatted === undefined ? null : formatted);
      }),
    );
  }
}
