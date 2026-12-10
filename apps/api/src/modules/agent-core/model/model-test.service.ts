import type { AgentModelTestResult } from '@vben/contracts';

import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { decryptSecret } from '../../config/config-crypto.util';
import { AgentModelProviderEntity } from '../entities/agent-model-provider.entity';
import { AgentModelEntity } from '../entities/agent-model.entity';

/** 连通性测试固定超时 5 秒；供应商表里的 timeoutMs 是对话调用超时，这里不沿用 */
const TEST_TIMEOUT_MS = 5000;

/**
 * 模型连通性测试服务。
 *
 * 只探测供应商 OpenAI 兼容根路径下的 `GET /models`，不发起任何对话请求。
 *
 * 安全约束（验收红线）：密钥（明文 / 密文 / 前后缀）、Authorization 请求头、
 * 供应商响应体原文、异常堆栈与 SQL 一律不得进入返回值、错误文案与日志；
 * 日志只允许记录模型 key、供应商编码、是否连通与耗时，任何情况下不得打印密钥。
 */
@Injectable()
export class AgentModelTestService {
  private readonly logger = new Logger(AgentModelTestService.name);

  constructor(
    @InjectRepository(AgentModelEntity)
    private readonly models: Repository<AgentModelEntity>,
    @InjectRepository(AgentModelProviderEntity)
    private readonly providers: Repository<AgentModelProviderEntity>,
  ) {}

  /**
   * 测试指定模型所属供应商的连通性。
   *
   * 前置校验失败（模型 / 供应商不存在、供应商停用、密钥无法解密）直接抛 HTTP 异常；
   * 真正发出探测请求之后，失败原因走 `AgentModelTestResult.error` 的稳定文案。
   *
   * @param id 模型主键
   */
  async test(id: string): Promise<AgentModelTestResult> {
    const model = await this.models.findOne({ where: { id } });
    if (!model) throw new NotFoundException('模型不存在');

    // apiKeyCipher 是 select: false 的加密列，必须显式 addSelect 才能取出来
    const provider = await this.providers
      .createQueryBuilder('p')
      .addSelect('p.apiKeyCipher')
      .where('p.id = :id', { id: model.providerId })
      .getOne();
    if (!provider) throw new NotFoundException('模型供应商不存在');

    // 停用供应商走 422：与「密文损坏」同属可前置修正的业务状态；
    // 不用 400，避免和请求参数校验混淆。
    if (!provider.enabled) {
      throw new UnprocessableEntityException('供应商已停用，请先启用');
    }

    let apiKey: string;
    try {
      apiKey = decryptSecret(provider.apiKeyCipher);
    } catch {
      throw new UnprocessableEntityException('密钥无法解密，请重新保存');
    }

    const result = await this.probe(provider, apiKey);

    // 只记录 key / code / 是否连通 / 耗时；密钥与请求细节严禁入日志
    this.logger.log(
      `模型 ${model.key}（供应商 ${provider.code}）连通性测试：${
        result.ok ? '连通' : '未连通'
      }，耗时 ${result.latencyMs}ms`,
    );
    return result;
  }

  /** 构造失败结果；文案固定，不拼接响应体或错误对象原文 */
  private failure(latencyMs: number, error: string): AgentModelTestResult {
    return { error, latencyMs, modelCount: 0, ok: false };
  }

  /**
   * 请求供应商 `/models`，把失败原因归一成不含敏感信息的稳定文案。
   *
   * @param provider 供应商
   * @param apiKey 已解密的明文密钥，仅用于本次请求头，不外泄
   */
  private async probe(
    provider: AgentModelProviderEntity,
    apiKey: string,
  ): Promise<AgentModelTestResult> {
    // 去掉 baseUrl 尾部斜杠；若 baseUrl 已以 /v1 结尾，直接拼 /models 即可
    const baseUrl = provider.baseUrl.trim().replace(/\/+$/, '');
    const url = `${baseUrl}/models`;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, TEST_TIMEOUT_MS);
    const started = Date.now();

    try {
      const response = await fetch(url, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        method: 'GET',
        signal: controller.signal,
      });
      const latencyMs = Date.now() - started;

      if (response.status === 401 || response.status === 403) {
        return this.failure(latencyMs, '密钥无效或无权访问该供应商');
      }
      if (response.status === 404) {
        return this.failure(latencyMs, '供应商未提供 /models 接口');
      }
      if (!response.ok) {
        return this.failure(latencyMs, `供应商返回 HTTP ${response.status}`);
      }

      let body: { data?: unknown };
      try {
        body = (await response.json()) as { data?: unknown };
      } catch {
        return this.failure(latencyMs, '供应商返回内容无法解析为 JSON');
      }
      const modelCount = Array.isArray(body.data) ? body.data.length : 0;
      return { error: null, latencyMs, modelCount, ok: true };
    } catch (error) {
      const latencyMs = Date.now() - started;
      if (isAbortError(error)) {
        return this.failure(latencyMs, '请求超时（5 秒）');
      }
      return this.failure(latencyMs, '无法连接供应商地址，请检查 baseUrl');
    } finally {
      clearTimeout(timer);
    }
  }
}

/** 超时中止（AbortController）或运行时超时信号都识别为超时 */
function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.name === 'TimeoutError')
  );
}
