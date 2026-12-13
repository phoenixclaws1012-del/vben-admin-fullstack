import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ConfigCacheService } from './config-cache.service';
import {
  decryptSecret,
  encryptSecret,
  usingDevFallbackKey,
} from './config-crypto.util';
import { isEncryptedValue } from './config-value';
import { BUILTIN_CONFIGS } from './config.constants';
import { ConfigEntity } from './entities/config.entity';

/**
 * 启动自检：补齐内置参数、校验加密密钥、迁移历史明文敏感值。
 *
 * 任一环节失败都拒绝启动，避免带病运行。
 */
@Injectable()
export class ConfigBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(ConfigBootstrapService.name);

  constructor(
    @InjectRepository(ConfigEntity)
    private readonly repo: Repository<ConfigEntity>,
    private readonly cache: ConfigCacheService,
  ) {}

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

  /** 把历史明文敏感值迁移为密文，失败时拒绝启动 */
  private async encryptExistingSecrets() {
    const rows = await this.repo.find({
      where: { isEncrypted: false, isSecret: true },
    });
    const pending = rows.filter(
      (row) => row.configValue && !isEncryptedValue(row),
    );
    if (pending.length === 0) return;
    for (const row of pending) {
      row.configValue = encryptSecret(row.configValue ?? '');
      row.isEncrypted = true;
    }
    await this.repo.save(pending);
    await this.cache.invalidate();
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

  /** 启动时校验密钥与已有密文匹配，避免运行中才暴露解密失败 */
  private async validateEncryptionKey() {
    const row = await this.repo.findOne({ where: { isEncrypted: true } });
    if (!row?.configValue) return;
    try {
      decryptSecret(row.configValue);
    } catch {
      throw new Error(
        'CONFIG_ENCRYPTION_KEY 与已有参数密文不匹配，请恢复原密钥后再启动',
      );
    }
  }
}
