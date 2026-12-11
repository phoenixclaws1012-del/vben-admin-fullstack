import { HttpException, HttpStatus } from '@nestjs/common';

/** 配额维度：用户请求数 / 用户 token / Agent 成本 */
export type QuotaDimension = 'cost' | 'requests' | 'tokens';

/** 429 响应体里的限额明细 */
export interface QuotaExceededDetails {
  dimension: QuotaDimension;
  limit: number;
  used: number;
}

/**
 * 配额超限异常。
 *
 * 统一错误码 `AGENT_QUOTA_EXCEEDED`，状态码 429；
 * `Retry-After` 指向次日零点的剩余秒数，明细放在 `details` 供前端展示。
 */
export class AgentQuotaException extends HttpException {
  readonly retryAfter: number;

  constructor(details: QuotaExceededDetails, retryAfter: number) {
    super(
      {
        errorCode: 'AGENT_QUOTA_EXCEEDED',
        message: '当日配额已用尽，请明天再试',
        details,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
    this.retryAfter = retryAfter;
  }
}
