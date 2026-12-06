import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';

import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * 用户列表查询参数。
 */
export class UserListQueryDto extends PaginationQueryDto {
  /** 部门 ID */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deptId?: string;

  /** 创建时间上界，ISO 字符串 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endTime?: string;

  /** 性别：0 未知、1 男、2 女 */
  @ApiPropertyOptional({ enum: ['0', '1', '2'] })
  @IsIn(['0', '1', '2'])
  @IsOptional()
  @IsString()
  gender?: string;

  /** 用户 ID，精确匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  id?: string;

  /** 是否包含下级部门：1 包含、0 仅当前部门 */
  @ApiPropertyOptional({ enum: ['0', '1'], default: '1' })
  @IsIn(['0', '1'])
  @IsOptional()
  @IsString()
  includeChildDept?: string;

  /** 用户姓名，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  /** 备注，模糊匹配 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  remark?: string;

  /** 创建时间下界，ISO 字符串 */
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  startTime?: string;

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
