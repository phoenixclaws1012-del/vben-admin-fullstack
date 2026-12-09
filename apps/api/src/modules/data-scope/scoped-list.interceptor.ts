import type {
  CallHandler,
  ExecutionContext,
  NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';

import type { AuthUser } from '../../common/current-user.decorator';
import type { ResolvedDataScope } from './data-scope.service';

import {
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map } from 'rxjs/operators';

import { LIST_SCOPE_KEY } from '../../common/decorators';
import { DataScopeService } from './data-scope.service';

/** 列表行里可能承载部门与用户 ID 的字段 */
interface ScopedRow {
  deptId?: null | string;
  dept_id?: null | string;
  id?: null | string;
  userId?: null | string;
  user_id?: null | string;
}

/**
 * 列表接口数据范围兜底校验。
 *
 * `@ScopedList()` 标记的列表接口在返回前逐行核对数据范围：只要有一行
 * 落在当前用户可见范围之外，就说明服务层漏了过滤，直接阻断响应并记录
 * 错误日志，避免“忘记调用 applyUserQuery”静默变成越权读取。
 *
 * 无法判断归属的行（既没有 deptId 也没有 id）会被放过，由服务层自行保证；
 * 例如部门树、在线会话等结构不在本拦截器的校验范围内。
 */
@Injectable()
export class ScopedListInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ScopedListInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly dataScope: DataScopeService,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const scopeType = this.reflector.getAllAndOverride<string>(LIST_SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (scopeType !== 'user') return next.handle();

    const request = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!request.user) return next.handle();

    const scope = await this.dataScope.resolve(request.user);
    if (scope.all) return next.handle();

    return next.handle().pipe(
      map((payload) => {
        const rows = this.extractRows(payload);
        if (!rows) return payload;
        const blocked = rows.filter((row) => !this.isRowVisible(row, scope));
        if (blocked.length === 0) return payload;

        const route = `${context.getClass().name}.${context.getHandler().name}`;
        this.logger.error(
          `数据权限过滤缺失：${route} 返回 ${blocked.length}/${rows.length} 行超出范围，已阻断响应`,
        );
        throw new InternalServerErrorException(
          '数据权限过滤缺失，已阻断响应，请联系管理员',
        );
      }),
    );
  }

  /**
   * 从响应体中取出列表行。
   *
   * 支持 `T[]`、`{ items: T[] }`、`{ list: T[] }` 三种常见形状。
   *
   * @param payload 控制器返回值
   */
  private extractRows(payload: unknown): null | ScopedRow[] {
    if (Array.isArray(payload)) return payload as ScopedRow[];
    if (!payload || typeof payload !== 'object') return null;
    const record = payload as Record<string, unknown>;
    for (const key of ['items', 'list', 'rows']) {
      const value = record[key];
      if (Array.isArray(value)) return value as ScopedRow[];
    }
    return null;
  }

  /**
   * 判断单行是否在数据范围内；无法判断归属时按可见处理。
   *
   * @param row 列表行
   * @param scope 当前用户数据范围
   */
  private isRowVisible(row: ScopedRow, scope: ResolvedDataScope): boolean {
    const id = row?.id ?? row?.userId ?? row?.user_id;
    const deptId = row?.deptId ?? row?.dept_id;
    if (!id) return true;
    if (deptId === undefined && !('deptId' in (row ?? {}))) {
      // 行上没有部门字段，无法判断归属，交给服务层
      return true;
    }
    return this.dataScope.canAccessUser(scope, {
      deptId: deptId ?? null,
      id: String(id),
    });
  }
}
