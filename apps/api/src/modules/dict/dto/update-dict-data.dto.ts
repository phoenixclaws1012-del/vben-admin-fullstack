import type { UpdateDictDataInput } from '@vben/contracts';

import { PartialType } from '@nestjs/swagger';

import { CreateDictDataDto } from './create-dict-data.dto';

/**
 * 更新字典数据项参数，所有字段可选。
 */
export class UpdateDictDataDto
  extends PartialType(CreateDictDataDto)
  implements UpdateDictDataInput {}
