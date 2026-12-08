import type { AuthUser } from '../../common/current-user.decorator';

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser } from '../../common/current-user.decorator';
import { Permissions, SkipWrap } from '../../common/decorators';
import { DataScopeGuard } from '../data-scope/data-scope.guard';
import { RequireGlobalScope } from '../data-scope/require-global-scope.decorator';
import { TransferService } from '../transfer/transfer.service';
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
@UseGuards(DataScopeGuard)
export class SystemDictController {
  constructor(
    private readonly dict: DictService,
    private readonly transfers: TransferService,
  ) {}

  /** 校验字典编码是否已存在 */
  @ApiOperation({ summary: '校验字典编码是否存在' })
  @Get('type/code-exists')
  @Permissions('System:Dict:List')
  @RequireGlobalScope()
  async codeExists(@Query('code') code: string, @Query('id') id?: string) {
    return this.dict.codeExists(code, id);
  }

  /** 创建字典数据 */
  @ApiOperation({ summary: '创建字典数据' })
  @Permissions('System:Dict:Create')
  @Post('data')
  @RequireGlobalScope()
  async createData(@Body() body: CreateDictDataDto) {
    return this.dict.createData(body);
  }

  /** 创建字典类型 */
  @ApiOperation({ summary: '创建字典类型' })
  @Permissions('System:Dict:Create')
  @Post('type')
  @RequireGlobalScope()
  async createType(@Body() body: CreateDictTypeDto) {
    return this.dict.createType(body);
  }

  /* 字典数据 */
  @ApiOperation({ summary: '分页查询字典数据' })
  @Get('data/list')
  @Permissions('System:Dict:List')
  /** 分页查询字典数据 */
  @RequireGlobalScope()
  async dataList(@Query() query: DictDataListQueryDto) {
    const { items, total } = await this.dict.dataList(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  /** 删除字典数据 */
  @ApiOperation({ summary: '删除字典数据' })
  @Delete('data/:id')
  @Permissions('System:Dict:Delete')
  @RequireGlobalScope()
  async deleteData(@Param('id') id: string) {
    return this.dict.deleteData(id);
  }

  /** 删除字典类型 */
  @ApiOperation({ summary: '删除字典类型' })
  @Delete('type/:id')
  @Permissions('System:Dict:Delete')
  @RequireGlobalScope()
  async deleteType(@Param('id') id: string) {
    return this.dict.deleteType(id);
  }

  /** 导出全部字典 CSV */
  @ApiOperation({ summary: '导出全部字典 CSV' })
  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="dict-export.csv"')
  @Permissions('System:Dict:List')
  @RequireGlobalScope()
  @SkipWrap()
  async export(@CurrentUser() user: AuthUser) {
    const content = await this.dict.exportCsv();
    await this.transfers.recordExport({
      content,
      fileName: 'dict-export.csv',
      module: 'dict',
      operator: user,
    });
    return content;
  }

  /** 批量导入字典数据 */
  @ApiOperation({ summary: '批量导入字典数据' })
  @Permissions('System:Dict:Create')
  @Post('import')
  @RequireGlobalScope()
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  async import(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file) throw new BadRequestException('请选择 CSV 或 XLSX 文件');
    if (!/\.(csv|xlsx)$/i.test(file.originalname)) {
      throw new BadRequestException('仅支持 CSV 或 XLSX 文件，请先下载模板');
    }
    try {
      const result = await this.dict.importFile(file.buffer, file.originalname);
      const taskId = await this.transfers.recordImport({
        fileName: file.originalname,
        module: 'dict',
        operator: user,
        result,
      });
      return { ...result, taskId };
    } catch (error) {
      await this.transfers.recordImportFailure({
        fileName: file.originalname,
        message: error instanceof Error ? error.message : String(error),
        module: 'dict',
        operator: user,
      });
      throw error;
    }
  }

  /** 下载字典导入模板 */
  @ApiOperation({ summary: '下载字典导入模板' })
  @Get('import-template')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header(
    'Content-Disposition',
    'attachment; filename="dict-import-template.csv"',
  )
  @Permissions('System:Dict:List')
  @SkipWrap()
  importTemplate() {
    return this.dict.importTemplate();
  }

  /** 手动刷新字典缓存 */
  @ApiOperation({ summary: '手动刷新字典缓存' })
  @Permissions('System:Dict:Edit')
  @Post('refresh-cache')
  @RequireGlobalScope()
  async refreshCache() {
    return this.dict.refreshCache();
  }

  /* 字典类型 */
  @ApiOperation({ summary: '分页查询字典类型' })
  @Get('type/list')
  @Permissions('System:Dict:List')
  /** 分页查询字典类型 */
  @RequireGlobalScope()
  async typeList(@Query() query: DictTypeListQueryDto) {
    const { items, total } = await this.dict.typeList(query);
    return { code: 0, data: { items, total }, error: null, message: 'ok' };
  }

  /** 更新字典数据 */
  @ApiOperation({ summary: '更新字典数据' })
  @Permissions('System:Dict:Edit')
  @Put('data/:id')
  @RequireGlobalScope()
  async updateData(@Param('id') id: string, @Body() body: UpdateDictDataDto) {
    return this.dict.updateData(id, body);
  }

  /** 更新字典类型 */
  @ApiOperation({ summary: '更新字典类型' })
  @Permissions('System:Dict:Edit')
  @Put('type/:id')
  @RequireGlobalScope()
  async updateType(@Param('id') id: string, @Body() body: UpdateDictTypeDto) {
    return this.dict.updateType(id, body);
  }
}

/**
 * 前台字典接口，供业务页面读取启用字典。
 */
@ApiTags('字典')
@Controller('dict')
@UseGuards(DataScopeGuard)
export class DictController {
  constructor(
    private readonly dict: DictService,
    private readonly transfers: TransferService,
  ) {}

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
