import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';

import { DeptsService } from './depts.service';

/**
 * 部门管理接口。
 */
@Controller('system/dept')
export class DeptsController {
  constructor(private readonly depts: DeptsService) {}

  /** 查询部门树 */
  @Get('list')
  async list() {
    return this.depts.tree();
  }

  /** 创建部门 */
  @Post()
  async create(@Body() body: Record<string, any>) {
    return this.depts.create(body);
  }

  /** 更新部门 */
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.depts.update(id, body);
  }

  /** 删除部门 */
  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.depts.remove(id);
  }
}
