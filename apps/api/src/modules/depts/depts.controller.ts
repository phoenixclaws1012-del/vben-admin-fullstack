import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { DeptsService } from './depts.service';
import { CreateDeptDto } from './dto/create-dept.dto';
import { UpdateDeptDto } from './dto/update-dept.dto';

/**
 * 部门管理接口。
 */
@ApiBearerAuth()
@ApiTags('系统-部门')
@Controller('system/dept')
export class DeptsController {
  constructor(private readonly depts: DeptsService) {}

  /** 创建部门 */
  @ApiOperation({ summary: '创建部门' })
  @Post()
  async create(@Body() body: CreateDeptDto) {
    return this.depts.create(body);
  }

  /** 查询部门树 */
  @ApiOperation({ summary: '查询部门树' })
  @Get('list')
  async list() {
    return this.depts.tree();
  }

  /** 删除部门 */
  @ApiOperation({ summary: '删除部门' })
  @Delete(':id')
  async remove(@Param('id') id: string) {
    return this.depts.remove(id);
  }

  /** 更新部门 */
  @ApiOperation({ summary: '更新部门' })
  @Put(':id')
  async update(@Param('id') id: string, @Body() body: UpdateDeptDto) {
    return this.depts.update(id, body);
  }
}
