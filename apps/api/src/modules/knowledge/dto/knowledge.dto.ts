import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/** 上传知识库文档 */
export class UploadKnowledgeDto {
  /** 可见范围；留空按上传人部门生成 */
  @ApiPropertyOptional({
    description: 'all / role:xxx / dept:xxx，多个逗号分隔',
    example: 'dept:11111111-1111-4111-8111-111111111102',
  })
  @IsOptional()
  @IsString()
  @Matches(/^(?:all|(?:role|dept):[^,]+(?:,(?:role|dept):[^,]+)*)$/, {
    message: '可见范围格式不正确',
  })
  aclScope?: string;

  /** 标题；留空取文件名 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;
}

/** 知识库列表查询 */
export class KnowledgeListQueryDto extends PaginationQueryDto {
  /** 标题关键字 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  keyword?: string;

  /** 状态：pending/parsing/ready/failed */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  status?: string;
}

/** 检索测试入参 */
export class SearchKnowledgeDto {
  /** 检索问题 */
  @ApiProperty({ description: '检索问题', maxLength: 200 })
  @IsString()
  @Length(1, 200)
  query!: string;

  /** 返回条数，3–5 */
  @ApiPropertyOptional({ default: 4, description: '返回条数，3–5' })
  @IsInt()
  @IsOptional()
  @Max(5)
  @Min(3)
  topK?: number;
}
