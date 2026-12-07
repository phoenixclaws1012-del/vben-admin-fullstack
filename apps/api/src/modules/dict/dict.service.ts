import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as XLSX from 'xlsx';

import { firstInt, firstString } from '../../common/query.util';
import { RedisService } from '../../redis/redis.service';
import { DictDataEntity } from './dict-data.entity';
import { DictTypeEntity } from './dict-type.entity';
import { CreateDictDataDto } from './dto/create-dict-data.dto';
import { CreateDictTypeDto } from './dto/create-dict-type.dto';
import { DictDataListQueryDto } from './dto/dict-data-list-query.dto';
import { DictTypeListQueryDto } from './dto/dict-type-list-query.dto';
import { UpdateDictDataDto } from './dto/update-dict-data.dto';
import { UpdateDictTypeDto } from './dto/update-dict-type.dto';

/**
 * 把纯数字字符串还原为 number，其余保持字符串。
 *
 * 用于字典值在 JSON 中保持原始类型。
 */
function asValue(value: string) {
  if (value === null || value === undefined) return value;
  const num = Number(value);
  return Number.isFinite(num) && String(num) === value ? num : value;
}

/**
 * 字典服务：字典类型与字典数据的维护，以及前台字典缓存。
 */
@Injectable()
export class DictService {
  constructor(
    @InjectRepository(DictTypeEntity)
    private readonly typeRepo: Repository<DictTypeEntity>,
    @InjectRepository(DictDataEntity)
    private readonly dataRepo: Repository<DictDataEntity>,
    private readonly redis: RedisService,
  ) {}

  /* ------------------------------ 字典类型 ------------------------------ */

  /** 查询全部启用字典，结果缓存 60 秒 */
  async allEnabled() {
    const cached =
      await this.redis.getJson<Record<string, any[]>>('cache:dict:all');
    if (cached) return cached;
    const types = await this.typeRepo.find({ where: { status: 1 } });
    const result: Record<string, any[]> = {};
    for (const type of types) {
      result[type.code] = await this.enabledData(type.code);
    }
    await this.redis.setJson('cache:dict:all', result, 60);
    return result;
  }

  /**
   * 判断字典编码是否已被其他记录占用。
   *
   * @param code 字典编码
   * @param id 编辑时排除的记录 ID
   */
  async codeExists(code: string, id?: string) {
    if (!code) return false;
    const found = await this.typeRepo.findOne({ where: { code } });
    return !!found && found.id !== id;
  }

  /**
   * 创建字典数据项。
   *
   * @param body 字典数据信息
   */
  async createData(body: CreateDictDataDto) {
    const dictCode = String(body?.dictCode ?? '').trim();
    const label = String(body?.label ?? '').trim();
    if (!dictCode) throw new BadRequestException('字典编码不能为空');
    if (!label) throw new BadRequestException('字典标签不能为空');
    const saved = await this.dataRepo.save(
      this.dataRepo.create({
        dictCode,
        label,
        value: String(body?.value ?? ''),
        color: body?.color ?? null,
        sort: Number(body?.sort ?? 0),
        status: Number(body?.status ?? 1),
        remark: body?.remark ?? null,
      }),
    );
    await this.bumpVersion();
    return { ...saved, value: asValue(saved.value) };
  }

  /**
   * 创建字典类型。
   *
   * @param body 字典类型信息
   */
  async createType(body: CreateDictTypeDto) {
    const name = String(body?.name ?? '').trim();
    const code = String(body?.code ?? '').trim();
    if (!name) throw new BadRequestException('字典名称不能为空');
    if (!code) throw new BadRequestException('字典编码不能为空');
    if (await this.typeRepo.findOne({ where: { code } })) {
      throw new BadRequestException('字典编码已存在');
    }
    const saved = await this.typeRepo.save(
      this.typeRepo.create({
        name,
        code,
        status: Number(body?.status ?? 1),
        remark: body?.remark ?? null,
      }),
    );
    await this.bumpVersion();
    return saved;
  }

  /**
   * 分页查询某个字典下的数据项。
   *
   * @param query 必须包含 dictCode
   */
  async dataList(query: DictDataListQueryDto) {
    const dictCode = firstString(query.dictCode);
    if (!dictCode) throw new BadRequestException('dictCode is required');
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = this.dataRepo
      .createQueryBuilder('data')
      .where('data.dict_code = :dictCode', { dictCode });
    const label = firstString(query.label);
    if (label) qb.andWhere('data.label ILIKE :label', { label: `%${label}%` });
    const status = firstString(query.status);
    if (['0', '1'].includes(status))
      qb.andWhere('data.status = :status', { status: Number(status) });
    qb.orderBy('data.sort', 'ASC').addOrderBy('data.id', 'ASC');
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return {
      items: items.map((item) => ({ ...item, value: asValue(item.value) })),
      total,
    };
  }

  /* ------------------------------ 字典数据 ------------------------------ */

  /**
   * 删除字典数据项。
   *
   * @param id 字典数据 ID
   */
  async deleteData(id: string) {
    const data = await this.dataRepo.findOne({ where: { id } });
    if (!data) throw new NotFoundException('字典数据不存在');
    await this.dataRepo.delete(id);
    await this.bumpVersion();
    return null;
  }

  /**
   * 删除字典类型及其下所有字典数据。
   *
   * @param id 字典类型 ID
   */
  async deleteType(id: string) {
    const type = await this.typeRepo.findOne({ where: { id } });
    if (!type) throw new NotFoundException('字典类型不存在');
    await this.typeRepo.delete(id);
    await this.dataRepo.delete({ dictCode: type.code });
    await this.bumpVersion();
    return null;
  }

  /**
   * 查询指定编码下启用的字典项。
   *
   * @param code 字典编码
   */
  async enabledData(code: string) {
    const rows = await this.dataRepo.find({
      where: { dictCode: code, status: 1 },
      order: { sort: 'ASC' },
    });
    return rows.map(({ color, label, value }) => ({
      ...(color ? { color } : {}),
      label,
      value: asValue(value),
    }));
  }

  /**
   * 导出全部字典（类型 + 数据）为 CSV。
   *
   * 没有数据项的类型也会输出一行，保证编码和名称可追溯。
   */
  async exportCsv() {
    const types = await this.typeRepo.find({ order: { code: 'ASC' } });
    const items = await this.dataRepo.find({
      order: { dictCode: 'ASC', sort: 'ASC' },
    });
    const byCode = new Map<string, DictDataEntity[]>();
    for (const item of items) {
      const list = byCode.get(item.dictCode) ?? [];
      list.push(item);
      byCode.set(item.dictCode, list);
    }

    const header = [
      '字典编码',
      '字典名称',
      '字典标签',
      '字典键值',
      '颜色',
      '排序',
      '状态',
      '类型备注',
      '数据备注',
    ];
    const lines = [header.join(',')];
    for (const type of types) {
      const rows = byCode.get(type.code) ?? [];
      if (rows.length === 0) {
        lines.push(
          [
            type.code,
            type.name,
            '',
            '',
            '',
            '',
            type.status,
            type.remark ?? '',
            '',
          ]
            .map((value) => this.csvCell(value))
            .join(','),
        );
        continue;
      }
      for (const item of rows) {
        lines.push(
          [
            type.code,
            type.name,
            item.label,
            item.value,
            item.color ?? '',
            item.sort,
            item.status,
            type.remark ?? '',
            item.remark ?? '',
          ]
            .map((value) => this.csvCell(value))
            .join(','),
        );
      }
    }
    return `\uFEFF${lines.join('\r\n')}\r\n`;
  }

  /* ------------------------------ 前台字典 ------------------------------ */

  /**
   * 批量导入字典数据（CSV 或 XLSX）。
   *
   * 字典类型必须已存在；同一字典编码下键值相同则更新，否则新增。
   *
   * @param buffer 文件内容
   * @param filename 原始文件名
   */
  async importFile(buffer: Buffer, filename: string) {
    const lower = filename.toLowerCase();
    if (lower.endsWith('.xlsx')) {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      if (!sheetName) throw new BadRequestException('Excel 文件没有工作表');
      const raw = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        defval: '',
        header: 1,
      }) as unknown[][];
      const rows = raw
        .map((row) => row.map((cell) => this.cellText(cell).trim()))
        .filter((row) => row.some((cell) => cell !== ''));
      return this.importRows(rows);
    }
    if (lower.endsWith('.csv')) {
      const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
      return this.importRows(this.parseCsv(text));
    }
    throw new BadRequestException('仅支持 CSV 或 XLSX 文件，请先下载模板');
  }

  /** 字典导入模板 CSV，含一行示例 */
  importTemplate() {
    const header = [
      '字典编码',
      '字典名称',
      '字典标签',
      '字典键值',
      '颜色',
      '排序',
      '状态',
      '类型备注',
      '数据备注',
    ];
    const sample = [
      'user_gender',
      '用户性别',
      '男',
      '1',
      '',
      '0',
      '1',
      '',
      '示例行，导入前请删除',
    ];
    return `\uFEFF${[header.join(','), sample.map((value) => this.csvCell(value)).join(',')].join('\r\n')}\r\n`;
  }

  /**
   * 手动刷新字典缓存。
   *
   * 清理全量字典缓存并递增版本号，前端据此重新拉取。
   */
  async refreshCache() {
    await this.bumpVersion();
    return { version: await this.version() };
  }

  /**
   * 分页查询字典类型。
   *
   * @param query 查询参数
   */
  async typeList(query: DictTypeListQueryDto) {
    const page = Math.max(1, firstInt(query.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query.pageSize, 20)));
    const qb = this.typeRepo.createQueryBuilder('type');
    const name = firstString(query.name);
    if (name) qb.andWhere('type.name ILIKE :name', { name: `%${name}%` });
    const code = firstString(query.code);
    if (code) qb.andWhere('type.code ILIKE :code', { code: `%${code}%` });
    const status = firstString(query.status);
    if (['0', '1'].includes(status))
      qb.andWhere('type.status = :status', { status: Number(status) });
    qb.orderBy('type.create_time', 'ASC').addOrderBy('type.id', 'ASC');
    const [items, total] = await qb
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { items, total };
  }

  /**
   * 更新字典数据项。
   *
   * @param id 字典数据 ID
   * @param body 待更新字段
   */
  async updateData(id: string, body: UpdateDictDataDto) {
    const data = await this.dataRepo.findOne({ where: { id } });
    if (!data) throw new NotFoundException('字典数据不存在');
    if (body?.label !== undefined) data.label = String(body.label).trim();
    if (body?.value !== undefined) data.value = String(body.value);
    if (body?.color !== undefined) data.color = body.color || null;
    if (body?.sort !== undefined) data.sort = Number(body.sort);
    if (body?.status !== undefined) data.status = Number(body.status);
    if (body?.remark !== undefined) data.remark = body.remark || null;
    const saved = await this.dataRepo.save(data);
    await this.bumpVersion();
    return { ...saved, value: asValue(saved.value) };
  }

  /**
   * 更新字典类型；修改编码时会同步更新字典数据。
   *
   * @param id 字典类型 ID
   * @param body 待更新字段
   */
  async updateType(id: string, body: UpdateDictTypeDto) {
    const type = await this.typeRepo.findOne({ where: { id } });
    if (!type) throw new NotFoundException('字典类型不存在');
    if (body?.code && body.code !== type.code) {
      if (await this.typeRepo.findOne({ where: { code: body.code } })) {
        throw new BadRequestException('字典编码已存在');
      }
      const oldCode = type.code;
      type.code = String(body.code);
      await this.dataRepo.update(
        { dictCode: oldCode },
        { dictCode: type.code },
      );
    }
    if (body?.name !== undefined) type.name = String(body.name).trim();
    if (body?.status !== undefined) type.status = Number(body.status);
    if (body?.remark !== undefined) type.remark = body.remark || null;
    const saved = await this.typeRepo.save(type);
    await this.bumpVersion();
    return saved;
  }

  /** 获取字典版本号，用于前端判断是否需要刷新缓存 */
  async version() {
    const value = await this.redis.get('dict:version');
    return value ? Number(value) : 1;
  }

  /** 字典变更后递增版本号并清理缓存 */
  private async bumpVersion() {
    await this.redis.incr('dict:version');
    await this.redis.del('cache:dict:all');
  }

  /**
   * 把 XLSX/CSV 单元格安全转成字符串。
   *
   * @param cell 单元格原始值
   */
  private cellText(cell: unknown) {
    if (cell === null || cell === undefined) return '';
    return typeof cell === 'string' ? cell : (JSON.stringify(cell) ?? '');
  }

  /**
   * CSV 单元格转义，避免逗号、引号和换行破坏列结构。
   *
   * @param value 原始值
   */
  private csvCell(value: boolean | null | number | string | undefined) {
    const text = value === null || value === undefined ? '' : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  }

  /**
   * 提取异常信息，非 Error 统一转成字符串。
   *
   * @param error 捕获的异常
   */
  private errorMessage(error: unknown) {
    if (error instanceof Error) return error.message;
    return String(error);
  }

  /**
   * 校验并逐行写入字典数据。
   *
   * @param rows 二维表格数据，第一行为表头
   */
  private async importRows(rows: string[][]) {
    if (rows.length === 0) {
      throw new BadRequestException('文件为空，请使用导入模板填写');
    }
    const header = rows[0].map((cell) => cell.trim());
    const required = ['字典编码', '字典标签', '字典键值'];
    const missing = required.filter((name) => !header.includes(name));
    if (missing.length > 0) {
      throw new BadRequestException(
        `模板表头不正确，缺少：${missing.join('、')}；请下载最新模板`,
      );
    }
    if (rows.length > 501) {
      throw new BadRequestException('单次最多导入 500 条字典数据');
    }

    const columns = new Map(header.map((name, index) => [name, index]));
    const types = await this.typeRepo.find();
    const typeByCode = new Map(types.map((type) => [type.code, type]));
    const existingItems = await this.dataRepo.find();
    const itemByKey = new Map(
      existingItems.map((item) => [`${item.dictCode}::${item.value}`, item]),
    );

    const errors: Array<{
      data: Record<string, string>;
      message: string;
      row: number;
    }> = [];
    let success = 0;
    const statusMap: Record<string, 0 | 1> = {
      '': 1,
      '0': 0,
      '1': 1,
      启用: 1,
      正常: 1,
      禁用: 0,
      停用: 0,
    };

    for (const [index, row] of rows.slice(1).entries()) {
      const rowNumber = index + 2;
      const value = (name: string) => {
        const col = columns.get(name);
        return col === undefined ? '' : String(row[col] ?? '').trim();
      };
      const raw = Object.fromEntries(header.map((name) => [name, value(name)]));
      const dictCode = value('字典编码');
      const label = value('字典标签');
      const key = value('字典键值');
      const color = value('颜色');
      const sortText = value('排序');
      const statusText = value('状态');
      const remark = value('数据备注');

      try {
        if (!dictCode) throw new BadRequestException('字典编码不能为空');
        if (!label) throw new BadRequestException('字典标签不能为空');
        if (!key) throw new BadRequestException('字典键值不能为空');
        if (label.length > 128) {
          throw new BadRequestException('字典标签不能超过 128 个字符');
        }
        if (key.length > 128) {
          throw new BadRequestException('字典键值不能超过 128 个字符');
        }
        if (color.length > 32) {
          throw new BadRequestException('颜色不能超过 32 个字符');
        }
        if (remark.length > 255) {
          throw new BadRequestException('数据备注不能超过 255 个字符');
        }
        const type = typeByCode.get(dictCode);
        if (!type) {
          throw new BadRequestException(`字典编码不存在：${dictCode}`);
        }
        const status = statusMap[statusText];
        if (status === undefined) {
          throw new BadRequestException('状态只能是 启用/禁用 或 1/0');
        }
        const sort = sortText === '' ? 0 : Number(sortText);
        if (!Number.isInteger(sort)) {
          throw new BadRequestException('排序必须是整数');
        }

        const mapKey = `${dictCode}::${key}`;
        let item = itemByKey.get(mapKey);
        if (item) {
          item.label = label;
          item.color = color || null;
          item.sort = sort;
          item.status = status;
          item.remark = remark || null;
        } else {
          item = this.dataRepo.create({
            dictCode,
            label,
            value: key,
            color: color || null,
            sort,
            status,
            remark: remark || null,
          });
        }
        const saved = await this.dataRepo.save(item);
        itemByKey.set(mapKey, saved);
        success += 1;
      } catch (error) {
        errors.push({
          row: rowNumber,
          message: this.errorMessage(error),
          data: raw,
        });
      }
    }

    if (success > 0) await this.bumpVersion();

    return {
      total: rows.length - 1,
      success,
      failed: errors.length,
      errors: errors.slice(0, 100),
    };
  }

  /**
   * 解析 CSV 文本，支持双引号包裹、转义双引号和单元格内换行。
   *
   * @param text CSV 文本
   */
  private parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i += 1) {
      const char = text[i];
      if (quoted) {
        if (char === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i += 1;
          } else {
            quoted = false;
          }
        } else {
          cell += char;
        }
        continue;
      }
      if (char === '"') {
        quoted = true;
      } else if (char === ',') {
        row.push(cell);
        cell = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && text[i + 1] === '\n') i += 1;
        row.push(cell);
        if (row.some((value) => value.trim() !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += char;
      }
    }
    row.push(cell);
    if (row.some((value) => value.trim() !== '')) rows.push(row);
    return rows;
  }
}
