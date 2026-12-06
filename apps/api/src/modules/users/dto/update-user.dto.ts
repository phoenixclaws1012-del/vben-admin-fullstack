import type { UpdateUserInput } from '@vben/contracts';

import { PartialType } from '@nestjs/swagger';

import { CreateUserDto } from './create-user.dto';

/**
 * 更新用户参数，所有字段可选。
 */
export class UpdateUserDto
  extends PartialType(CreateUserDto)
  implements UpdateUserInput {}
