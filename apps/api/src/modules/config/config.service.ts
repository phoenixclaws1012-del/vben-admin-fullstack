import type {
  ConfigLogAction,
  ConfigLogItem,
  ConfigOptions,
  InitPasswordMode,
} from '@vben/contracts';

import type { AuthUser } from '../../common/current-user.decorator';

import { randomInt } from 'node:crypto';

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { formatDateTime } from '../../common/date.util';
import { firstInt, firstString } from '../../common/query.util';
import { RedisService } from '../../redis/redis.service';
import {
  decryptSecret,
  encryptSecret,
  usingDevFallbackKey,
} from './config-crypto.util';
import { ConfigListQueryDto } from './dto/config-list-query.dto';
import { CreateConfigDto } from './dto/create-config.dto';
import { UpdateConfigDto } from './dto/update-config.dto';
import { ConfigLogEntity } from './entities/config-log.entity';
import { ConfigEntity } from './entities/config.entity';

/** 演示/开发环境的固定初始密码；生产必须通过 INIT_PASSWORD 显式提供 */
const DEMO_INIT_PASSWORD =
  process.env.NODE_ENV === 'production'
    ? ''
    : (process.env.INIT_PASSWORD ?? 'Aa123456');

/** 全量参数缓存键 */
const CACHE_ALL = 'cache:config:all:enc';

/** 公开参数缓存键 */
const CACHE_PUBLIC = 'cache:config:public';

/** 初始密码值配置键，固定值与随机值共用同一份校验 */
const PASSWORD_VALUE_KEYS = new Set([
  'user.initPassword.value',
  'user.resetPassword.value',
]);

/** 内置参数默认值：只在缺失时补，不覆盖运营改过的值 */
const BUILTIN_CONFIGS: Array<
  Omit<Partial<ConfigEntity>, 'configKey'> & { configKey: string }
> = [
  {
    category: 'user',
    configKey: 'user.initPassword.mode',
    configValue: 'manual',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: { choices: ['manual', 'fixed', 'random'] },
    remark: '新增用户时的密码来源：手动填写 / 系统固定初始密码 / 随机生成',
    sort: 10,
    valueType: 'enum',
  },
  {
    category: 'user',
    configKey: 'user.initPassword.value',
    configValue: DEMO_INIT_PASSWORD,
    isBuiltin: true,
    isPublic: false,
    isSecret: true,
    options: null,
    remark: '固定初始密码，仅超管可查看；会被写入密码策略校验',
    sort: 11,
    valueType: 'secret',
  },
  {
    category: 'user',
    configKey: 'user.initPassword.forceChange',
    configValue: 'true',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: null,
    remark: '新增用户后是否要求首次登录修改密码',
    sort: 12,
    valueType: 'boolean',
  },
  {
    category: 'user',
    configKey: 'user.resetPassword.mode',
    configValue: 'manual',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: { choices: ['manual', 'fixed', 'random'] },
    remark: '管理员重置密码时的密码来源',
    sort: 13,
    valueType: 'enum',
  },
  {
    category: 'user',
    configKey: 'user.resetPassword.value',
    configValue: DEMO_INIT_PASSWORD,
    isBuiltin: true,
    isPublic: false,
    isSecret: true,
    options: null,
    remark: '重置密码使用的固定密码，仅超管可查看',
    sort: 14,
    valueType: 'secret',
  },
  {
    category: 'user',
    configKey: 'user.resetPassword.forceChange',
    configValue: 'true',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: null,
    remark: '重置密码后是否要求下次登录修改密码',
    sort: 15,
    valueType: 'boolean',
  },
  {
    category: 'security',
    configKey: 'security.login.ipWhitelist',
    configValue: '',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: null,
    remark: '登录 IP 白名单，逗号分隔；支持 IPv4、CIDR 与末段通配，留空不限制',
    sort: 19,
    valueType: 'string',
  },
  {
    category: 'security',
    configKey: 'security.password.minLength',
    configValue: '8',
    isBuiltin: true,
    isPublic: true,
    isSecret: false,
    options: { max: 64, min: 8 },
    remark: '密码最小长度，新增、重置、自行修改共用',
    sort: 20,
    valueType: 'number',
  },
  {
    category: 'security',
    configKey: 'security.password.requireMixed',
    configValue: 'true',
    isBuiltin: true,
    isPublic: true,
    isSecret: false,
    options: null,
    remark: '密码是否必须同时包含字母和数字',
    sort: 21,
    valueType: 'boolean',
  },
  {
    category: 'security',
    configKey: 'security.password.expireDays',
    configValue: '0',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: { max: 3650, min: 0 },
    remark: '密码有效期（天），0 表示不过期',
    sort: 22,
    valueType: 'number',
  },
  {
    category: 'security',
    configKey: 'security.login.failThreshold',
    configValue: '5',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: { max: 20, min: 1 },
    remark: '登录失败锁定阈值（次）',
    sort: 23,
    valueType: 'number',
  },
  {
    category: 'security',
    configKey: 'security.login.lockMinutes',
    configValue: '15',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: { max: 1440, min: 1 },
    remark: '登录失败锁定时长（分钟）',
    sort: 24,
    valueType: 'number',
  },
  {
    category: 'security',
    configKey: 'security.session.idleTimeout',
    configValue: '30',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: { max: 1440, min: 5 },
    remark: '会话空闲超时（分钟），配合在线用户生效',
    sort: 25,
    valueType: 'number',
  },
  {
    category: 'security',
    configKey: 'security.session.allowMultiDevice',
    configValue: 'true',
    isBuiltin: true,
    isPublic: false,
    isSecret: false,
    options: null,
    remark: '是否允许同一账号多端同时在线',
    sort: 26,
    valueType: 'boolean',
  },
  {
    category: 'ui',
    configKey: 'ui.table.pageSize',
    configValue: '20',
    isBuiltin: true,
    isPublic: true,
    isSecret: false,
    options: { max: 200, min: 5 },
    remark: '列表默认每页条数',
    sort: 30,
    valueType: 'number',
  },
  {
    category: 'ui',
    configKey: 'ui.watermark.enabled',
    configValue: 'false',
    isBuiltin: true,
    isPublic: true,
    isSecret: false,
    options: null,
    remark: '是否开启页面水印',
    sort: 31,
    valueType: 'boolean',
  },
  {
    category: 'upload',
    configKey: 'upload.maxSizeMb',
    configValue: '10',
    isBuiltin: true,
    isPublic: true,
    isSecret: false,
    options: { max: 100, min: 1 },
    remark: '单个上传文件大小上限（MB）',
    sort: 40,
    valueType: 'number',
  },
  {
    category: 'upload',
    configKey: 'upload.allowedTypes',
    configValue: 'jpg,jpeg,png,webp,pdf',
    isBuiltin: true,
    isPublic: true,
    isSecret: false,
    options: null,
    remark: '允许上传的文件扩展名，逗号分隔',
    sort: 41,
    valueType: 'string',
  },
];

/**
 * 系统参数服务。
 *
 * 所有业务读取都走这里，避免散落的 `process.env` 与魔法数字；
 * 写入后精确失效缓存，列表接口对敏感值打码。
 */
@Injectable()
export class SystemConfigService implements OnModuleInit {
  private readonly logger = new Logger(SystemConfigService.name);

  constructor(
    @InjectRepository(ConfigEntity)
    private readonly repo: Repository<ConfigEntity>,
    @InjectRepository(ConfigLogEntity)
    private readonly logsRepo: Repository<ConfigLogEntity>,
    private readonly redis: RedisService,
  ) {}

  /**
   * 校验密码强度，失败抛出 400。
   *
   * @param password 明文密码
   * @param username 登录账号
   */
  async assertPasswordStrength(password: string, username?: string) {
    const { minLength, requireMixed } = await this.passwordPolicy();
    if (!password || password.length < minLength) {
      throw new BadRequestException(`密码至少 ${minLength} 位`);
    }
    if (password.length > 64) {
      throw new BadRequestException('密码不能超过 64 位');
    }
    if (requireMixed && !(/[A-Za-z]/.test(password) && /\d/.test(password))) {
      throw new BadRequestException('密码需同时包含字母和数字');
    }
    if (username && password.toLowerCase() === username.toLowerCase()) {
      throw new BadRequestException('密码不能与登录账号相同');
    }
  }

  /**
   * 创建参数。
   *
   * @param body 参数信息
   * @param operator 操作人
   * @param ip 操作 IP
   */
  async create(body: CreateConfigDto, operator?: AuthUser, ip?: string) {
    const configKey = String(body.configKey).trim();
    if (await this.repo.findOne({ where: { configKey } })) {
      throw new BadRequestException('配置键已存在');
    }
    const valueType = body.valueType;
    const isSecret = valueType === 'secret';
    const rawValue = body.configValue ?? '';
    const plainValue = await this.normalizeValue(
      configKey,
      valueType,
      rawValue,
      body.options,
      { allowEmpty: !isSecret },
    );

    const entity = this.repo.create({
      category: body.category ?? 'basic',
      configKey,
      configValue: isSecret ? encryptSecret(plainValue) : plainValue,
      isBuiltin: false,
      isEncrypted: isSecret,
      isPublic: body.isPublic ?? false,
      isSecret,
      options: body.options ?? null,
      remark: body.remark ?? null,
      sort: body.sort ?? 0,
      updatedBy: operator?.name ?? operator?.username ?? null,
      valueType,
    });
    const saved = await this.repo.save(entity);
    await this.writeLog(saved, 'create', null, plainValue, operator, ip);
    await this.invalidate();
    return this.toItem(saved);
  }

  /** 读取布尔参数 */
  async getBoolean(key: string, fallback: boolean): Promise<boolean> {
    const raw = await this.getString(key, String(fallback));
    const value = raw.toLowerCase();
    if (['1', 'on', 'true', 'yes'].includes(value)) return true;
    if (['0', 'false', 'no', 'off'].includes(value)) return false;
    return fallback;
  }

  /** 读取数值参数 */
  async getNumber(key: string, fallback: number): Promise<number> {
    const value = Number(await this.getString(key, String(fallback)));
    return Number.isFinite(value) ? value : fallback;
  }

  /** 读取参数原始字符串，敏感值也返回明文，仅供服务端使用 */
  async getRawValue(key: string): Promise<null | string> {
    const map = await this.getMap();
    const value = map[key];
    return value === undefined ? null : value;
  }

  /** 读取字符串参数 */
  async getString(key: string, fallback = ''): Promise<string> {
    const map = await this.getMap();
    const value = map[key];
    return value === undefined || value === null ? fallback : String(value);
  }

  /**
   * 初始密码策略。
   *
   * @param kind init 新增用户、reset 重置密码
   */
  async initPasswordPolicy(kind: 'init' | 'reset') {
    const prefix = kind === 'init' ? 'user.initPassword' : 'user.resetPassword';
    const rawMode = await this.getString(`${prefix}.mode`, 'manual');
    const mode: InitPasswordMode = ['fixed', 'manual', 'random'].includes(
      rawMode,
    )
      ? (rawMode as InitPasswordMode)
      : 'manual';
    return {
      forceChange: await this.getBoolean(`${prefix}.forceChange`, true),
      mode,
    };
  }

  /**
   * 分页查询参数。
   *
   * @param query 查询条件
   */
  async list(query: ConfigListQueryDto) {
    const page = Math.max(1, firstInt(query?.page, 1));
    const pageSize = Math.min(200, Math.max(1, firstInt(query?.pageSize, 20)));
    const category = firstString(query?.category);
    const keyword = firstString(query?.keyword);

    const qb = this.repo.createQueryBuilder('config');
    if (category) {
      qb.andWhere('config.category = :category', { category });
    }
    if (keyword) {
      qb.andWhere(
        '(config.config_key ILIKE :keyword OR config.remark ILIKE :keyword)',
        { keyword: `%${keyword}%` },
      );
    }
    qb.orderBy('config.category', 'ASC')
      .addOrderBy('config.sort', 'ASC')
      .addOrderBy('config.config_key', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [rows, total] = await qb.getManyAndCount();
    return { items: rows.map((row) => this.toItem(row)), total };
  }

  /**
   * 分页查询参数变更记录。
   *
   * @param configId 参数 ID
   * @param page 页码
   * @param pageSize 每页条数
   */
  async logList(configId: string, page = 1, pageSize = 20) {
    const exists = await this.repo.findOne({ where: { id: configId } });
    if (!exists) throw new NotFoundException('参数不存在');
    const current = Math.max(1, firstInt(page, 1));
    const size = Math.min(100, Math.max(1, firstInt(pageSize, 20)));
    const [rows, total] = await this.logsRepo.findAndCount({
      order: { createTime: 'DESC' },
      skip: (current - 1) * size,
      take: size,
      where: { configId },
    });
    return { items: rows.map((row) => this.toLogItem(row)), total };
  }

  /** 启动时补齐内置参数，并把历史明文敏感值加密 */
  async onModuleInit() {
    if (usingDevFallbackKey()) {
      this.logger.warn(
        'CONFIG_ENCRYPTION_KEY 未配置，开发环境使用内置兜底密钥；生产必须显式配置',
      );
    }
    await this.ensureBuiltins();
    await this.validateEncryptionKey();
    await this.encryptExistingSecrets();
  }

  /** 密码策略，新增/重置/改密共用 */
  async passwordPolicy() {
    return {
      expireDays: await this.getNumber('security.password.expireDays', 0),
      minLength: await this.getNumber('security.password.minLength', 8),
      requireMixed: await this.getBoolean(
        'security.password.requireMixed',
        true,
      ),
    };
  }

  /** 公开参数，供前端启动时拉取分页、上传限制与水印开关 */
  async publicConfigs() {
    const cached = await this.redis.getJson<Record<string, any>>(CACHE_PUBLIC);
    if (cached) return cached;
    const rows = await this.repo.find({
      order: { configKey: 'ASC' },
      where: { isPublic: true },
    });
    const result: Record<string, any> = {};
    for (const row of rows) {
      if (!row.isSecret) result[row.configKey] = this.castValue(row);
    }
    await this.redis.setJson(CACHE_PUBLIC, result, 60);
    return result;
  }

  /**
   * 删除参数；内置项禁止删除。
   *
   * @param id 参数 ID
   * @param operator 操作人
   * @param ip 操作 IP
   */
  async remove(id: string, operator?: AuthUser, ip?: string) {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('参数不存在');
    if (entity.isBuiltin) throw new BadRequestException('内置参数不允许删除');
    await this.writeLog(
      entity,
      'delete',
      this.decryptValue(entity),
      null,
      operator,
      ip,
    );
    await this.repo.remove(entity);
    await this.invalidate();
    return { id };
  }

  /**
   * 解析本次操作实际使用的密码。
   *
   * 请求显式传密码时以传入值为准，配置只作为默认值。
   *
   * @param kind init 新增用户、reset 重置密码
   * @param provided 调用方传入的明文密码
   * @param username 登录账号，用于禁止密码与账号相同
   */
  async resolvePassword(
    kind: 'init' | 'reset',
    provided?: string,
    username?: string,
  ) {
    if (provided) {
      await this.assertPasswordStrength(provided, username);
      return { generated: false, password: provided };
    }
    const { mode } = await this.initPasswordPolicy(kind);
    if (mode === 'manual') {
      throw new BadRequestException('请设置密码');
    }
    if (mode === 'fixed') {
      const prefix =
        kind === 'init' ? 'user.initPassword' : 'user.resetPassword';
      const fixed = await this.getString(`${prefix}.value`, '');
      if (!fixed) throw new BadRequestException('系统初始密码未配置');
      await this.assertPasswordStrength(fixed, username);
      return { generated: false, password: fixed };
    }
    const policy = await this.passwordPolicy();
    return {
      generated: true,
      password: this.generatePassword(policy.minLength, policy.requireMixed),
    };
  }

  /**
   * 查看敏感值明文，仅超管接口调用。
   *
   * @param id 参数 ID
   */
  async revealSecret(id: string) {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('参数不存在');
    if (!entity.isSecret) throw new BadRequestException('该参数不是敏感值');
    return { configValue: this.decryptValue(entity) };
  }

  /**
   * 更新参数；内置项只允许改值、备注、排序与公开性。
   *
   * @param id 参数 ID
   * @param body 更新内容
   * @param operator 操作人
   * @param ip 操作 IP
   */
  async update(
    id: string,
    body: UpdateConfigDto,
    operator?: AuthUser,
    ip?: string,
  ) {
    const entity = await this.repo.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('参数不存在');
    const oldValue = this.decryptValue(entity);

    if (body.category !== undefined) entity.category = body.category;
    if (body.isPublic !== undefined) entity.isPublic = body.isPublic;
    if (body.options !== undefined) entity.options = body.options;
    if (body.remark !== undefined) entity.remark = body.remark || null;
    if (body.sort !== undefined) entity.sort = body.sort;

    if (body.configValue !== undefined) {
      // 敏感值留空表示不修改，避免前端拿不到明文时把值清空
      const keepSecret = entity.isSecret && body.configValue === '';
      if (!keepSecret) {
        const plain = await this.normalizeValue(
          entity.configKey,
          entity.valueType,
          body.configValue,
          entity.options,
          { allowEmpty: !entity.isSecret },
        );
        entity.configValue = entity.isSecret ? encryptSecret(plain) : plain;
        entity.isEncrypted = entity.isSecret;
      }
    }

    entity.updatedBy = operator?.name ?? operator?.username ?? null;
    const saved = await this.repo.save(entity);
    await this.writeLog(
      saved,
      'update',
      oldValue,
      this.decryptValue(saved),
      operator,
      ip,
    );
    await this.invalidate();
    return this.toItem(saved);
  }

  /** 密码明文校验：禁止与账号相同、长度与字符类型符合策略 */
  private async assertPasswordValue(configKey: string, value: string) {
    if (!PASSWORD_VALUE_KEYS.has(configKey) || !value) return;
    await this.assertPasswordStrength(value);
  }

  /** 把存储的字符串转成前端需要的类型 */
  private castValue(row: ConfigEntity) {
    const value = this.decryptValue(row);
    switch (row.valueType) {
      case 'boolean': {
        return value === 'true' || value === '1';
      }
      case 'json': {
        try {
          return JSON.parse(value);
        } catch {
          return value;
        }
      }
      case 'number': {
        const num = Number(value);
        return Number.isFinite(num) ? num : value;
      }
      default: {
        return value;
      }
    }
  }

  /**
   * 解密参数值，兼容历史明文。
   *
   * @param row 参数实体
   */
  private decryptValue(row: ConfigEntity): string {
    if (!row.configValue) return '';
    return row.isEncrypted || row.configValue.startsWith('enc:v1:')
      ? decryptSecret(row.configValue)
      : row.configValue;
  }

  /** 把历史明文敏感值迁移为密文，失败时拒绝启动，避免带病运行 */
  private async encryptExistingSecrets() {
    const rows = await this.repo.find({
      where: { isEncrypted: false, isSecret: true },
    });
    const pending = rows.filter(
      (row) => row.configValue && !row.configValue.startsWith('enc:v1:'),
    );
    if (pending.length === 0) return;
    for (const row of pending) {
      row.configValue = encryptSecret(row.configValue ?? '');
      row.isEncrypted = true;
    }
    await this.repo.save(pending);
    await this.invalidate();
    this.logger.log(`Encrypted ${pending.length} secret configs`);
  }

  /** 补齐缺失的内置参数 */
  private async ensureBuiltins() {
    const rows = await this.repo.find({ select: ['configKey'] });
    const existing = new Set(rows.map((row) => row.configKey));
    const missing = BUILTIN_CONFIGS.filter(
      (item) => !existing.has(item.configKey),
    );
    if (missing.length === 0) return;
    await this.repo.save(this.repo.create(missing as ConfigEntity[]));
    this.logger.log(`Seeded ${missing.length} builtin configs`);
  }

  /** 生成满足当前策略的随机密码 */
  private generatePassword(minLength: number, requireMixed: boolean) {
    const length = Math.max(12, minLength);
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
    const digits = '23456789';
    const pool = `${letters}${digits}`;
    const chars: string[] = [];
    if (requireMixed) {
      chars.push(
        letters[randomInt(0, letters.length)] ?? '',
        digits[randomInt(0, digits.length)] ?? '',
      );
    }
    while (chars.length < length) {
      chars.push(pool[randomInt(0, pool.length)]);
    }
    // Fisher-Yates 打乱，避免固定前两位是字母/数字
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = randomInt(0, i + 1);
      const current = chars[i] ?? '';
      chars[i] = chars[j] ?? '';
      chars[j] = current;
    }
    return chars.join('');
  }

  /**
   * 读取全量参数并缓存 60 秒。
   *
   * 缓存里只放密文，读取时再解密，避免敏感值以明文进入 Redis。
   */
  private async getMap(): Promise<Record<string, null | string>> {
    type CachedValue = { encrypted: boolean; value: null | string };
    let stored =
      await this.redis.getJson<Record<string, CachedValue>>(CACHE_ALL);
    if (!stored) {
      const rows = await this.repo.find({
        select: ['configKey', 'configValue', 'isEncrypted'],
      });
      stored = {};
      for (const row of rows) {
        stored[row.configKey] = {
          encrypted:
            row.isEncrypted || Boolean(row.configValue?.startsWith('enc:v1:')),
          value: row.configValue,
        };
      }
      await this.redis.setJson(CACHE_ALL, stored, 60);
    }
    const map: Record<string, null | string> = {};
    for (const [key, item] of Object.entries(stored)) {
      map[key] = item.encrypted ? decryptSecret(item.value) : item.value;
    }
    return map;
  }

  /** 写入后失效缓存 */
  private async invalidate() {
    await this.redis.del(CACHE_ALL, CACHE_PUBLIC);
  }

  /** 按类型转换并校验参数值 */
  private async normalizeValue(
    configKey: string,
    valueType: string,
    raw: string,
    options: ConfigOptions | null | undefined,
    extra: { allowEmpty: boolean },
  ) {
    const value = String(raw ?? '').trim();
    if (!value && !extra.allowEmpty) {
      throw new BadRequestException('配置值不能为空');
    }
    switch (valueType) {
      case 'boolean': {
        const lower = value.toLowerCase();
        if (!['0', '1', 'false', 'true'].includes(lower)) {
          throw new BadRequestException('布尔参数只能是 true 或 false');
        }
        return lower === 'true' || lower === '1' ? 'true' : 'false';
      }
      case 'enum': {
        const choices = options?.choices ?? [];
        if (choices.length > 0 && !choices.includes(value)) {
          throw new BadRequestException(`参数值只能是 ${choices.join(' / ')}`);
        }
        return value;
      }
      case 'json': {
        try {
          JSON.parse(value);
        } catch {
          throw new BadRequestException('JSON 参数格式不正确');
        }
        return value;
      }
      case 'number': {
        const num = Number(value);
        if (!Number.isFinite(num)) {
          throw new BadRequestException('数值参数格式不正确');
        }
        if (options?.min !== undefined && num < options.min) {
          throw new BadRequestException(`数值不能小于 ${options.min}`);
        }
        if (options?.max !== undefined && num > options.max) {
          throw new BadRequestException(`数值不能大于 ${options.max}`);
        }
        return String(num);
      }
      default: {
        if (valueType === 'secret') {
          await this.assertPasswordValue(configKey, value);
        }
        return value;
      }
    }
  }

  /** 列表项：敏感值打码，但保留 hasValue 供前端显示「已设置」 */
  private toItem(row: ConfigEntity) {
    return {
      category: row.category,
      configKey: row.configKey,
      configValue: row.isSecret ? '' : (row.configValue ?? ''),
      hasValue: !!row.configValue,
      id: row.id,
      isBuiltin: row.isBuiltin,
      isPublic: row.isPublic,
      isSecret: row.isSecret,
      options: row.options,
      remark: row.remark,
      sort: row.sort,
      updateTime: formatDateTime(row.updateTime),
      updatedBy: row.updatedBy,
      valueType: row.valueType,
    };
  }

  /**
   * 变更记录列表项。
   *
   * @param row 记录实体
   */
  private toLogItem(row: ConfigLogEntity): ConfigLogItem {
    return {
      action: row.action as ConfigLogAction,
      configId: row.configId,
      configKey: row.configKey,
      createTime: formatDateTime(row.createTime),
      id: row.id,
      ip: row.ip,
      newValue: row.newValue,
      oldValue: row.oldValue,
      operatorName: row.operatorName,
    };
  }

  /** 启动时校验密钥与已有密文匹配，避免运行中才暴露解密失败 */
  private async validateEncryptionKey() {
    const row = await this.repo.findOne({
      where: { isEncrypted: true },
    });
    if (!row?.configValue) return;
    try {
      decryptSecret(row.configValue);
    } catch {
      throw new Error(
        'CONFIG_ENCRYPTION_KEY 与已有参数密文不匹配，请恢复原密钥后再启动',
      );
    }
  }

  /**
   * 写变更记录；敏感值打码，不落明文。
   *
   * @param config 参数实体
   * @param action 动作
   * @param oldValue 变更前明文
   * @param newValue 变更后明文
   * @param operator 操作人
   * @param ip 操作 IP
   */
  private async writeLog(
    config: ConfigEntity,
    action: ConfigLogAction,
    oldValue: null | string,
    newValue: null | string,
    operator?: AuthUser,
    ip?: string,
  ) {
    const mask = (value: null | string) => {
      if (value === null || value === undefined) return null;
      if (config.isSecret) return value ? '******' : '';
      return value.slice(0, 2000);
    };
    await this.logsRepo.save(
      this.logsRepo.create({
        action,
        configId: config.id,
        configKey: config.configKey,
        ip: ip ?? null,
        newValue: mask(newValue),
        oldValue: mask(oldValue),
        operatorId: operator?.id ?? null,
        operatorName: operator?.name ?? operator?.username ?? null,
      }),
    );
  }
}
