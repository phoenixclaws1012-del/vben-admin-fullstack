import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * 重置用户密码入参；不传时按系统重置密码策略执行。
 */
export class ResetPasswordDto {
  /** 新密码；不传时按系统初始密码策略取固定值或随机生成 */
  @ApiPropertyOptional({ example: 'InitPass123' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  password?: string;
}
