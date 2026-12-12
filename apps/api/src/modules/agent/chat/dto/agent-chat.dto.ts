import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

/**
 * 对话请求。
 *
 * `messages` 原样接收 AI SDK 的 UIMessage 数组，结构由前端决定，
 * 后端只取最后一条用户消息的文本，其余交给上下文组装。
 */
export class AgentChatDto {
  /** 重新生成的消息 ID */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  messageId?: string;

  /** UIMessage 数组 */
  @ApiProperty({ description: 'AI SDK UIMessage 数组', type: [Object] })
  @IsArray()
  messages!: Record<string, unknown>[];

  /** 会话 ID，省略则新建 */
  @ApiPropertyOptional({ description: '会话 ID' })
  @IsOptional()
  @IsString()
  sessionId?: string;

  /** 触发方式 */
  @ApiPropertyOptional({ enum: ['submit-message', 'regenerate-message'] })
  @IsEnum(['submit-message', 'regenerate-message'])
  @IsOptional()
  trigger?: string;
}

/** 停止请求 */
export class AgentStopDto {
  /** 指定 run，省略停当前会话 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  runId?: string;
}

/** 会话列表查询 */
export class AgentSessionListQueryDto {
  /** 标题关键词 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  keyword?: string;

  /** 页码 */
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsInt()
  @IsOptional()
  @Min(1)
  @Type(() => Number)
  page?: number;

  /** 每页条数 */
  @ApiPropertyOptional({ default: 20, maximum: 200, minimum: 1 })
  @IsInt()
  @IsOptional()
  @Max(200)
  @Min(1)
  @Type(() => Number)
  pageSize?: number;
}
