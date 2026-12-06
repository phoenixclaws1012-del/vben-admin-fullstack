import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

import {
  PASSWORD_PATTERN,
  PASSWORD_POLICY_MESSAGE,
} from '../../../common/password-policy';

/**
 * 修改当前用户密码参数。
 */
export class ChangePasswordDto {
  /** 新密码：至少 8 位，需同时包含字母和数字 */
  @ApiProperty({ example: 'newPass123' })
  @IsString()
  @Matches(PASSWORD_PATTERN, { message: PASSWORD_POLICY_MESSAGE })
  @MaxLength(64)
  newPassword!: string;

  /** 原密码 */
  @ApiProperty({ example: '123456' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(128)
  oldPassword!: string;
}
