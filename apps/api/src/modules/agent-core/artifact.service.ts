import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AgentArtifactEntity } from './entities/agent-artifact.entity';
import { AgentSessionEntity } from './entities/agent-session.entity';

/** 超过这个行数就落文件，消息里只留句柄 */
const INLINE_ROW_LIMIT = 100;

/** artifact 保留天数 */
const EXPIRE_DAYS = 7;

/**
 * artifact 服务。
 *
 * 小结果直接进 `payload`，大结果落 `storage/agent-artifacts/{id}.json`，
 * 表里只留路径与行数；这样消息历史不会因为一张大表而膨胀。
 */
@Injectable()
export class AgentArtifactService {
  private readonly dir: string;

  private readonly logger = new Logger(AgentArtifactService.name);

  constructor(
    @InjectRepository(AgentArtifactEntity)
    private readonly repo: Repository<AgentArtifactEntity>,
    @InjectRepository(AgentSessionEntity)
    private readonly sessions: Repository<AgentSessionEntity>,
    config: ConfigService,
  ) {
    this.dir = resolve(
      config.get('AGENT_ARTIFACT_DIR', 'storage/agent-artifacts'),
    );
  }

  /**
   * 读回 artifact 数据，校验会话归属。
   *
   * @param id artifact ID
   * @param userId 当前用户
   */
  async load(
    id: string,
    userId: string,
  ): Promise<null | {
    columns: string[];
    payload: Record<string, unknown>;
    rows: Record<string, unknown>[];
  }> {
    const record = await this.repo.findOne({ where: { id } });
    if (!record) return null;
    const session = await this.sessions.findOne({
      where: { id: record.sessionId, userId },
    });
    if (!session) return null;

    let payload = record.payload;
    if (!payload && record.storagePath) {
      try {
        payload = JSON.parse(
          await readFile(record.storagePath, 'utf8'),
        ) as Record<string, unknown>;
      } catch (error) {
        this.logger.warn(`artifact 文件读取失败：${String(error)}`);
        return null;
      }
    }
    if (!payload) return null;
    const rows = Array.isArray(payload.rows)
      ? (payload.rows as Record<string, unknown>[])
      : [];
    const columns = Array.isArray(payload.columns)
      ? (payload.columns as string[])
      : Object.keys(rows[0] ?? {});
    return { columns, payload, rows };
  }

  /**
   * 供工具读取同一会话内的 artifact，不做归属校验（已在运行上下文内）。
   *
   * @param id artifact ID
   */
  async loadRaw(
    id: string,
  ): Promise<null | { columns: string[]; rows: Record<string, unknown>[] }> {
    const record = await this.repo.findOne({ where: { id } });
    if (!record) return null;
    let payload = record.payload;
    if (!payload && record.storagePath) {
      try {
        payload = JSON.parse(
          await readFile(record.storagePath, 'utf8'),
        ) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    if (!payload) return null;
    const rows = Array.isArray(payload.rows)
      ? (payload.rows as Record<string, unknown>[])
      : [];
    const columns = Array.isArray(payload.columns)
      ? (payload.columns as string[])
      : Object.keys(rows[0] ?? {});
    return { columns, rows };
  }

  /**
   * 保存 artifact。
   *
   * @param input 会话、消息与数据
   */
  async save(input: {
    messageId: null | string;
    payload: Record<string, unknown>;
    rowCount?: number;
    sessionId: string;
    type: 'chart' | 'citation' | 'file' | 'table';
  }): Promise<AgentArtifactEntity> {
    const rowCount = input.rowCount ?? 0;
    const expiresAt = new Date(Date.now() + EXPIRE_DAYS * 24 * 3600 * 1000);
    const record = this.repo.create({
      expiresAt,
      messageId: input.messageId,
      rowCount,
      sessionId: input.sessionId,
      type: input.type,
    });

    if (input.type === 'table' && rowCount > INLINE_ROW_LIMIT) {
      const saved = await this.repo.save(record);
      await mkdir(this.dir, { recursive: true });
      const path = join(this.dir, `${saved.id}.json`);
      await writeFile(path, JSON.stringify(input.payload), 'utf8');
      saved.storagePath = path;
      saved.payload = null;
      return this.repo.save(saved);
    }

    record.payload = input.payload;
    return this.repo.save(record);
  }

  /**
   * 转列表 DTO。
   *
   * @param row 实体
   */
  toDto(row: AgentArtifactEntity) {
    return {
      createTime: row.createdAt.toISOString(),
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      id: row.id,
      payload: row.payload,
      rowCount: row.rowCount,
      type: row.type,
    };
  }
}
