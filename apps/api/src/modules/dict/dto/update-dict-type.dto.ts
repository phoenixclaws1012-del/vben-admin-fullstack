import type { UpdateDictTypeInput } from '@vben/contracts';

import { PartialType } from '@nestjs/swagger';

import { CreateDictTypeDto } from './create-dict-type.dto';

/**
 * 更新字典类型参数，所有字段可选。
 */
export class UpdateDictTypeDto
  extends PartialType(CreateDictTypeDto)
  implements UpdateDictTypeInput {}
