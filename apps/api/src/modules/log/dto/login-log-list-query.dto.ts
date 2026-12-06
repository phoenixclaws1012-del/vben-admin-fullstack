import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * 登录日志列表查询参数。
 */
export class LoginLogListQueryDto extends PaginationQueryDto {
  /** 登录时间上界 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endTime?: string;

  /** 客户端 IP，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ip?: string;

  /** 登录时间下界 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  startTime?: string;

  /** 状态：1 成功、0 失败 */
  @ApiPropertyOptional({ enum: ['0', '1'] })
  @IsIn(['0', '1'])
  @IsOptional()
  @IsString()
  status?: string;

  /** 登录账号，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  username?: string;
}
