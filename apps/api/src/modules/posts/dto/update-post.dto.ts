import type { UpdatePostInput } from '@vben/contracts';

import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

import { CreatePostDto } from './create-post.dto';

/**
 * 更新岗位参数。
 *
 * 编码创建后不可修改，服务层会显式校验。
 */
export class UpdatePostDto
  extends PartialType(CreatePostDto)
  implements UpdatePostInput
{
  /** 停用仍有在岗用户的岗位时，需显式确认 */
  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  force?: boolean;
}
