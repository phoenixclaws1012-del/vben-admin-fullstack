import type { UpdateDeptInput } from '@vben/contracts';

import { PartialType } from '@nestjs/swagger';

import { CreateDeptDto } from './create-dept.dto';

/**
 * 更新部门参数，所有字段可选。
 */
export class UpdateDeptDto
  extends PartialType(CreateDeptDto)
  implements UpdateDeptInput {}
