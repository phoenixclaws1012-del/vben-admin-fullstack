import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';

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
