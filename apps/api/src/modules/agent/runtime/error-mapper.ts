/** 对外错误语义：只有没查到、不可用、无权限三种 */
export type AgentErrorCode = 'NO_DATA' | 'PERMISSION_DENIED' | 'UNAVAILABLE';

/** 映射结果 */
export interface MappedError {
  /** 对外错误码 */
  code: AgentErrorCode;
  /** 对外文案 */
  message: string;
  /** 是否算降级 */
  degraded: boolean;
  /** 原始错误摘要，只进 trace */
  detail: string;
}

/** 对外文案，固定两句半，不拼接内部信息 */
const MESSAGES: Record<AgentErrorCode, string> = {
  NO_DATA: '没查到相关数据',
  PERMISSION_DENIED: '没有权限查看这部分数据',
  UNAVAILABLE: '当前不可用，请稍后再试',
};

/**
 * 把任意异常收敛成对外语义。
 *
 * SQL 报错、指标内部名、堆栈一律只留在 detail 里，由调用方写进 span；
 * 返回给用户的只有固定文案。
 *
 * @param error 原始异常
 */
export function mapError(error: unknown): MappedError {
  const detail = describe(error);
  const name = (error as { name?: string })?.name ?? '';
  const status = Number(
    (error as { statusCode?: number; status?: number })?.statusCode ??
      (error as { status?: number })?.status,
  );

  if (name === 'ForbiddenError' || status === 403) {
    return {
      code: 'PERMISSION_DENIED',
      degraded: false,
      detail,
      message: MESSAGES.PERMISSION_DENIED,
    };
  }
  if (name === 'QueryFailedError' || name === 'NoDataError' || status === 404) {
    return {
      code: 'NO_DATA',
      degraded: false,
      detail,
      message: MESSAGES.NO_DATA,
    };
  }
  if (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    name === 'APICallError' ||
    status === 408 ||
    status === 429 ||
    status >= 500
  ) {
    return {
      code: 'UNAVAILABLE',
      degraded: true,
      detail,
      message: MESSAGES.UNAVAILABLE,
    };
  }
  return {
    code: 'UNAVAILABLE',
    degraded: true,
    detail,
    message: MESSAGES.UNAVAILABLE,
  };
}

/**
 * 取对外文案。
 *
 * @param code 错误码
 */
export function messageOf(code: AgentErrorCode): string {
  return MESSAGES[code];
}

/**
 * 生成可读摘要，避免把堆栈写进 span。
 *
 * @param error 原始异常
 */
function describe(error: unknown): string {
  if (error instanceof Error) {
    const firstLine = error.message.split('\n')[0] ?? error.message;
    return `${error.name}: ${firstLine.slice(0, 300)}`;
  }
  return String(error).slice(0, 300);
}
