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

export interface ResponseEnvelope<T = any> {
  code: number;
  data: T;
  error: any;
  message: string;
}

export function success<T = any>(data: T, message = 'ok'): ResponseEnvelope<T> {
  return { code: 0, data, error: null, message };
}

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

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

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
