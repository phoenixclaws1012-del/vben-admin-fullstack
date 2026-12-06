import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';

import { DictService } from './dict.service';

/**
 * 字典管理接口：字典类型与字典数据的 CRUD。
 */
@Controller('system/dict')
export class SystemDictController {
  constructor(private readonly dict: DictService) {}

  /* 字典类型 */
  /** 分页查询字典类型 */
  @Get('type/list')
  async typeList(@Query() query: Record<string, any>) {
    const { items, total } = await this.dict.typeList(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  /** 校验字典编码是否已存在 */
  @Get('type/code-exists')
  async codeExists(@Query('code') code: string, @Query('id') id?: string) {
    return this.dict.codeExists(code, id);
  }

  /** 创建字典类型 */
  @Post('type')
  async createType(@Body() body: Record<string, any>) {
    return this.dict.createType(body);
  }

  /** 更新字典类型 */
  @Put('type/:id')
  async updateType(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.dict.updateType(id, body);
  }

  /** 删除字典类型 */
  @Delete('type/:id')
  async deleteType(@Param('id') id: string) {
    return this.dict.deleteType(id);
  }

  /* 字典数据 */
  /** 分页查询字典数据 */
  @Get('data/list')
  async dataList(@Query() query: Record<string, any>) {
    const { items, total } = await this.dict.dataList(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  /** 创建字典数据 */
  @Post('data')
  async createData(@Body() body: Record<string, any>) {
    return this.dict.createData(body);
  }

  /** 更新字典数据 */
  @Put('data/:id')
  async updateData(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.dict.updateData(id, body);
  }

  /** 删除字典数据 */
  @Delete('data/:id')
  async deleteData(@Param('id') id: string) {
    return this.dict.deleteData(id);
  }
}

/**
 * 前台字典接口，供业务页面读取启用字典。
 */
@Controller('dict')
export class DictController {
  constructor(private readonly dict: DictService) {}

  /** 查询全部启用字典，按编码分组 */
  @Get('all')
  async all() {
    return this.dict.allEnabled();
  }

  /** 按编码查询启用的字典项 */
  @Get('data')
  async data(@Query('code') code: string) {
    if (!code) return [];
    return this.dict.enabledData(code);
  }

  /** 查询字典版本号 */
  @Get('version')
  async version() {
    return this.dict.version();
  }
}
