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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Permissions } from '../../common/decorators';
import { DictService } from './dict.service';
import { CreateDictDataDto } from './dto/create-dict-data.dto';
import { CreateDictTypeDto } from './dto/create-dict-type.dto';
import { DictDataListQueryDto } from './dto/dict-data-list-query.dto';
import { DictTypeListQueryDto } from './dto/dict-type-list-query.dto';
import { UpdateDictDataDto } from './dto/update-dict-data.dto';
import { UpdateDictTypeDto } from './dto/update-dict-type.dto';

/**
 * 字典管理接口：字典类型与字典数据的 CRUD。
 */
@ApiBearerAuth()
@ApiTags('系统-字典')
@Controller('system/dict')
export class SystemDictController {
  constructor(private readonly dict: DictService) {}

  /** 校验字典编码是否已存在 */
  @ApiOperation({ summary: '校验字典编码是否存在' })
  @Get('type/code-exists')
  @Permissions('System:Dict:List')
  async codeExists(@Query('code') code: string, @Query('id') id?: string) {
    return this.dict.codeExists(code, id);
  }

  /** 创建字典数据 */
  @ApiOperation({ summary: '创建字典数据' })
  @Permissions('System:Dict:Create')
  @Post('data')
  async createData(@Body() body: CreateDictDataDto) {
    return this.dict.createData(body);
  }

  /** 创建字典类型 */
  @ApiOperation({ summary: '创建字典类型' })
  @Permissions('System:Dict:Create')
  @Post('type')
  async createType(@Body() body: CreateDictTypeDto) {
    return this.dict.createType(body);
  }

  /* 字典数据 */
  @ApiOperation({ summary: '分页查询字典数据' })
  /** 分页查询字典数据 */
  @Get('data/list')
  @Permissions('System:Dict:List')
  async dataList(@Query() query: DictDataListQueryDto) {
    const { items, total } = await this.dict.dataList(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  /** 删除字典数据 */
  @ApiOperation({ summary: '删除字典数据' })
  @Delete('data/:id')
  @Permissions('System:Dict:Delete')
  async deleteData(@Param('id') id: string) {
    return this.dict.deleteData(id);
  }

  /** 删除字典类型 */
  @ApiOperation({ summary: '删除字典类型' })
  @Delete('type/:id')
  @Permissions('System:Dict:Delete')
  async deleteType(@Param('id') id: string) {
    return this.dict.deleteType(id);
  }

  /* 字典类型 */
  @ApiOperation({ summary: '分页查询字典类型' })
  /** 分页查询字典类型 */
  @Get('type/list')
  @Permissions('System:Dict:List')
  async typeList(@Query() query: DictTypeListQueryDto) {
    const { items, total } = await this.dict.typeList(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  /** 更新字典数据 */
  @ApiOperation({ summary: '更新字典数据' })
  @Permissions('System:Dict:Edit')
  @Put('data/:id')
  async updateData(@Param('id') id: string, @Body() body: UpdateDictDataDto) {
    return this.dict.updateData(id, body);
  }

  /** 更新字典类型 */
  @ApiOperation({ summary: '更新字典类型' })
  @Permissions('System:Dict:Edit')
  @Put('type/:id')
  async updateType(@Param('id') id: string, @Body() body: UpdateDictTypeDto) {
    return this.dict.updateType(id, body);
  }
}

/**
 * 前台字典接口，供业务页面读取启用字典。
 */
@ApiTags('字典')
@Controller('dict')
export class DictController {
  constructor(private readonly dict: DictService) {}

  /** 查询全部启用字典，按编码分组 */
  @ApiOperation({ summary: '查询全部启用字典' })
  @Get('all')
  async all() {
    return this.dict.allEnabled();
  }

  /** 按编码查询启用的字典项 */
  @ApiOperation({ summary: '按编码查询启用的字典项' })
  @Get('data')
  async data(@Query('code') code: string) {
    if (!code) return [];
    return this.dict.enabledData(code);
  }

  /** 查询字典版本号 */
  @ApiOperation({ summary: '查询字典版本号' })
  @Get('version')
  async version() {
    return this.dict.version();
  }
}
