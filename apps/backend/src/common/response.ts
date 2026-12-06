import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { SKIP_WRAP_KEY } from './decorators';

/** 统一响应结构 */
export interface ResponseEnvelope<T = any> {
  /** 业务状态码，0 表示成功 */
  code: number;
  /** 业务数据 */
  data: T;
  /** 错误信息，成功时为 null */
  error: any;
  /** 提示信息 */
  message: string;
}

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
        if (skip) {
          return data;
        }
        if (
          data &&
          typeof data === 'object' &&
          'code' in data &&
          'data' in data
        ) {
          return data;
        }
        return success(data === undefined ? null : data);
      }),
    );
  }
}
