import type { UpdatePostInput } from '@vben/contracts';

import { PartialType } from '@nestjs/swagger';

import { CreatePostDto } from './create-post.dto';

/**
 * 更新岗位参数。
 *
 * 编码创建后不可修改，服务层会显式校验。
 */
export class UpdatePostDto
  extends PartialType(CreatePostDto)
  implements UpdatePostInput {}
