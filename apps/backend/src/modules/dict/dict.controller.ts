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

@Controller('system/dict')
export class SystemDictController {
  constructor(private readonly dict: DictService) {}

  /* 字典类型 */
  @Get('type/list')
  async typeList(@Query() query: Record<string, any>) {
    const { items, total } = await this.dict.typeList(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  @Get('type/code-exists')
  async codeExists(@Query('code') code: string, @Query('id') id?: string) {
    return this.dict.codeExists(code, id);
  }

  @Post('type')
  async createType(@Body() body: Record<string, any>) {
    return this.dict.createType(body);
  }

  @Put('type/:id')
  async updateType(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.dict.updateType(id, body);
  }

  @Delete('type/:id')
  async deleteType(@Param('id') id: string) {
    return this.dict.deleteType(id);
  }

  /* 字典数据 */
  @Get('data/list')
  async dataList(@Query() query: Record<string, any>) {
    const { items, total } = await this.dict.dataList(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  @Post('data')
  async createData(@Body() body: Record<string, any>) {
    return this.dict.createData(body);
  }

  @Put('data/:id')
  async updateData(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.dict.updateData(id, body);
  }

  @Delete('data/:id')
  async deleteData(@Param('id') id: string) {
    return this.dict.deleteData(id);
  }
}

@Controller('dict')
export class DictController {
  constructor(private readonly dict: DictService) {}

  @Get('all')
  async all() {
    return this.dict.allEnabled();
  }

  @Get('data')
  async data(@Query('code') code: string) {
    if (!code) return [];
    return this.dict.enabledData(code);
  }

  @Get('version')
  async version() {
    return this.dict.version();
  }
}
