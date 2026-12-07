import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';

import { Injectable } from '@nestjs/common';
import { defer } from 'rxjs';

import { DataScopeService } from './data-scope.service';

/**
 * 数据范围请求级缓存拦截器。
 *
 * 每个请求建立独立的 `AsyncLocalStorage` 作用域，使同一请求内多次
 * `DataScopeService.resolve` 只查询一次角色与部门，避免列表、批量操作
 * 等场景重复查库。
 */
@Injectable()
export class DataScopeContextInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return defer(() => DataScopeService.runWithCache(() => next.handle()));
  }
}
