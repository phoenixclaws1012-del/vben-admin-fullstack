import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 反馈评分 */
const FEEDBACK_RATING = ['down', 'up'] as const;
/** 负反馈原因 */
const FEEDBACK_REASON = [
  'bad_citation',
  'missing_data',
  'other',
  'too_slow',
  'wrong_answer',
  'wrong_tool',
] as const;
/** 处理状态 */
const FEEDBACK_STATUS = ['dismissed', 'open', 'resolved'] as const;

/** 提交或更新一条运行反馈 */
export class SubmitAgentFeedbackDto {
  /** 备注，最多 2000 字 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  comment?: string;

  /** 评分 */
  @ApiProperty({ enum: FEEDBACK_RATING })
  @IsIn(FEEDBACK_RATING)
  rating!: (typeof FEEDBACK_RATING)[number];

  /** 负反馈原因；正向反馈可不传 */
  @ApiPropertyOptional({ enum: FEEDBACK_REASON })
  @IsIn(FEEDBACK_REASON)
  @IsOptional()
  reasonCode?: (typeof FEEDBACK_REASON)[number];

  /** 所属 run，同时是 traceId */
  @ApiProperty()
  @IsUUID()
  runId!: string;
}

/** 反馈列表筛选 */
export class AgentFeedbackQueryDto extends PaginationQueryDto {
  /** 按 Agent key 精确筛选 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  agentKey?: string;

  /** 结束时间（ISO 字符串，含） */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endTime?: string;

  /** 按评分筛选 */
  @ApiPropertyOptional({ enum: FEEDBACK_RATING })
  @IsIn(FEEDBACK_RATING)
  @IsOptional()
  rating?: (typeof FEEDBACK_RATING)[number];

  /** 开始时间（ISO 字符串，含） */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  startTime?: string;

  /** 按处理状态筛选 */
  @ApiPropertyOptional({ enum: FEEDBACK_STATUS })
  @IsIn(FEEDBACK_STATUS)
  @IsOptional()
  status?: (typeof FEEDBACK_STATUS)[number];
}

/** 更新反馈处理状态 */
export class UpdateAgentFeedbackStatusDto {
  /** 目标状态；open 表示重新打开 */
  @ApiProperty({ enum: FEEDBACK_STATUS })
  @IsIn(FEEDBACK_STATUS)
  status!: (typeof FEEDBACK_STATUS)[number];
}
