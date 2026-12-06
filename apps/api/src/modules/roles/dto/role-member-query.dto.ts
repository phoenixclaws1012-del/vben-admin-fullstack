import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * 角色成员查询参数。
 */
export class RoleMemberQueryDto extends PaginationQueryDto {
  /** 用户姓名，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  /** 状态：0 禁用、1 启用 */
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
