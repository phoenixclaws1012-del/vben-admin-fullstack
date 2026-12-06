import type { UpdateMenuInput } from '@vben/contracts';

import { PartialType } from '@nestjs/swagger';

import { CreateMenuDto } from './create-menu.dto';

/**
 * 更新菜单参数，所有字段可选。
 */
export class UpdateMenuDto
  extends PartialType(CreateMenuDto)
  implements UpdateMenuInput {}
