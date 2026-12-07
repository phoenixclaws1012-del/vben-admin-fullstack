import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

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
   * 手动刷新字典缓存。
   *
   * 清理全量字典缓存并递增版本号，前端据此重新拉取。
   */
  async refreshCache() {
    await this.bumpVersion();
    return { version: await this.version() };
  }

  /* ------------------------------ 前台字典 ------------------------------ */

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
}
