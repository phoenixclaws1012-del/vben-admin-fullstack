import type { AgentModelTestResult } from '@vben/contracts';

import type { AuditContext } from '../../audit/audit-context';

import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AUDIT_ACTION, AUDIT_RESOURCE } from '../../audit/audit-actions';
import { EMPTY_AUDIT_CONTEXT } from '../../audit/audit-context';
import { AgentAuditService } from '../../audit/audit.service';
import { decryptSecret } from '../../config/config-crypto.util';
import { AgentModelProviderEntity } from '../entities/agent-model-provider.entity';
import { AgentModelEntity } from '../entities/agent-model.entity';

/** `/models` 探测固定超时 5 秒；供应商表里的 timeoutMs 是对话调用超时，这里不沿用 */
const MODELS_TIMEOUT_MS = 5000;
/** 降级的最小对话探测超时 8 秒；同样不复用供应商 timeoutMs */
const CHAT_PROBE_TIMEOUT_MS = 8000;
/** 对话探测只发 1 个 token，尽量压低计费与耗时 */
const CHAT_PROBE_MAX_TOKENS = 1;

/**
 * `/models` 返回 404 / 405 时视为模型列表协议不可用，降级发起最小对话探测。
 * 405 为方法不允许（如服务端只注册了其它方法），与 404 同样不可读。
 */
const DEGRADATION_STATUSES = new Set([404, 405]);

/** 供应商 baseUrl 可能误填到的完整接口路径段，规范化时统一剥掉 */
const INTERFACE_PATH_SUFFIXES = [
  '/chat/completions',
  '/completions',
  '/models',
];

/**
 * 规范化供应商 baseUrl 为根地址。
 *
 * 顺序：先剥离 query 串与 hash（query 里可能夹带密钥类参数，也不应把旧供应商的
 * 查询串带进新探测请求），再循环剥掉尾部接口路径段（/chat/completions、
 * /completions、/models），最后去掉尾部斜杠；探测层再统一拼 `/models` 或
 * `/chat/completions`。
 *
 * 例：
 * - `https://x.com/v1/chat/completions` → `https://x.com/v1`
 * - `https://x.com/v1/completions` → `https://x.com/v1`
 * - `https://x.com/v1/models` → `https://x.com/v1`
 * - `https://x.com/v1/` → `https://x.com/v1`
 * - `https://x.com/v1/models?api_key=abc` → `https://x.com/v1`（query 被丢弃）
 *
 * 纯函数，不读环境变量、不发请求，便于单测覆盖。
 */
export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // 先丢 query 与 hash：其中可能含密钥类参数，拼新请求时不能带过去
  const [withoutQuery] = trimmed.split('?');
  const [withoutHash] = withoutQuery.split('#');
  let url = withoutHash;
  let changed = true;
  while (changed) {
    changed = false;
    for (const suffix of INTERFACE_PATH_SUFFIXES) {
      if (url.endsWith(suffix)) {
        url = url.slice(0, -suffix.length);
        changed = true;
        break;
      }
    }
  }
  return url.replace(/\/+$/, '');
}

/**
 * 模型连通性测试服务。
 *
 * 探测顺序：先走供应商 OpenAI 兼容根路径下的 `GET /models`；若 `/models` 返回
 * 404 / 405（模型列表协议不可用），降级发一次最小对话探测 `POST
 * /chat/completions`。chat 探测拿不到模型总数，modelCount 如实记 0。
 *
 * 安全约束（验收红线）：密钥（明文 / 密文 / 前后缀）、Authorization 请求头、
 * 供应商响应体原文、异常堆栈与 SQL 一律不得进入返回值、错误文案与日志；
 * 日志只允许记录模型 key、供应商编码、探测方式、是否连通与耗时，任何情况下不得打印密钥。
 */
@Injectable()
export class AgentModelTestService {
  private readonly logger = new Logger(AgentModelTestService.name);

  constructor(
    @InjectRepository(AgentModelEntity)
    private readonly models: Repository<AgentModelEntity>,
    @InjectRepository(AgentModelProviderEntity)
    private readonly providers: Repository<AgentModelProviderEntity>,
    private readonly audit?: AgentAuditService,
  ) {}

  /**
   * 测试指定模型所属供应商的连通性。
   *
   * 前置校验失败（模型 / 供应商不存在、供应商停用、密钥未配置或无法解密）直接抛
   * HTTP 异常；真正发出探测请求之后，失败原因走 `AgentModelTestResult.error`
   * 的稳定文案。
   *
   * @param id 模型主键
   */
  async test(
    id: string,
    auditContext?: AuditContext,
  ): Promise<AgentModelTestResult> {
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

    // 未配置密钥直接拦截：不发空 Bearer，避免把空密钥打到供应商侧、也避免供应商
    // 用 401 掩盖「根本没填密钥」的前置问题。
    if (!apiKey.trim()) {
      throw new UnprocessableEntityException(
        '未配置 API Key，请先在供应商配置中填写',
      );
    }

    const result = await this.probeModels(provider, apiKey, model.modelId);

    // 只记录 key / code / mode / 是否连通 / 耗时；密钥与请求细节严禁入日志
    this.logger.log(
      `模型 ${model.key}（供应商 ${provider.code}）连通性测试：${
        result.ok ? '连通' : '未连通'
      }，方式 ${result.mode}，耗时 ${result.latencyMs}ms`,
    );
    await this.audit?.record({
      action: AUDIT_ACTION.ModelTest,
      after: {
        latencyMs: result.latencyMs,
        mode: result.mode,
        ok: result.ok,
      },
      context: auditContext ?? EMPTY_AUDIT_CONTEXT,
      resourceId: model.id,
      resourceKey: model.key,
      resourceType: AUDIT_RESOURCE.Model,
    });
    return result;
  }

  /** 构造失败结果；文案固定，不拼接响应体或错误对象原文 */
  private failure(
    latencyMs: number,
    mode: AgentModelTestResult['mode'],
    error: string,
  ): AgentModelTestResult {
    return { error, latencyMs, modelCount: 0, mode, ok: false };
  }

  /**
   * 第二步（降级）：`POST /chat/completions` 最小对话探测。
   *
   * body 仅含 `model`、`messages:[{role:'user',content:'ping'}]`、`max_tokens:1`、
   * `stream:false`；只判断 2xx，不解析对话响应体，避免把响应体原文带进错误。
   * 成功时 modelCount 如实记 0（chat 探测拿不到模型总数）。
   */
  private async probeChat(
    apiKey: string,
    modelId: string,
    baseUrl: string,
  ): Promise<AgentModelTestResult> {
    const url = `${baseUrl}/chat/completions`;
    const modelsUnavailable = '供应商未提供 /models 接口';

    const probe = await this.request(
      url,
      {
        body: JSON.stringify({
          max_tokens: CHAT_PROBE_MAX_TOKENS,
          messages: [{ content: 'ping', role: 'user' }],
          model: modelId,
          stream: false,
        }),
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        method: 'POST',
      },
      CHAT_PROBE_TIMEOUT_MS,
    );

    if (probe.networkError) {
      return this.failure(
        probe.latencyMs,
        'chat',
        `${modelsUnavailable}，降级对话探测无法连接，请检查 baseUrl`,
      );
    }
    if (probe.aborted || !probe.response) {
      return this.failure(
        probe.latencyMs,
        'chat',
        `${modelsUnavailable}，降级对话探测请求超时（8 秒）`,
      );
    }

    const { response } = probe;
    if (response.status === 401 || response.status === 403) {
      return this.failure(
        probe.latencyMs,
        'chat',
        `${modelsUnavailable}，降级对话探测鉴权失败（密钥无效或无权访问）`,
      );
    }
    if (!response.ok) {
      return this.failure(
        probe.latencyMs,
        'chat',
        `${modelsUnavailable}，降级对话探测返回 HTTP ${response.status}`,
      );
    }

    return {
      error: null,
      latencyMs: probe.latencyMs,
      modelCount: 0,
      mode: 'chat',
      ok: true,
    };
  }

  /**
   * 第一步：`GET /models` 模型列表探测。
   *
   * 404 / 405 不直接判失败，转 `probeChat` 做降级最小对话探测；其余失败原因
   * 归一成不含敏感信息的稳定文案。
   */
  private async probeModels(
    provider: AgentModelProviderEntity,
    apiKey: string,
    modelId: string,
  ): Promise<AgentModelTestResult> {
    const baseUrl = normalizeBaseUrl(provider.baseUrl);
    const url = `${baseUrl}/models`;

    const probe = await this.request(
      url,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        method: 'GET',
      },
      MODELS_TIMEOUT_MS,
    );

    if (probe.networkError) {
      return this.failure(
        probe.latencyMs,
        'models',
        '无法连接供应商地址，请检查 baseUrl',
      );
    }
    if (probe.aborted || !probe.response) {
      return this.failure(probe.latencyMs, 'models', '请求超时（5 秒）');
    }

    const { response } = probe;
    if (response.status === 401 || response.status === 403) {
      return this.failure(
        probe.latencyMs,
        'models',
        '密钥无效或无权访问该供应商',
      );
    }
    if (DEGRADATION_STATUSES.has(response.status)) {
      return this.probeChat(apiKey, modelId, baseUrl);
    }
    if (!response.ok) {
      return this.failure(
        probe.latencyMs,
        'models',
        `供应商返回 HTTP ${response.status}`,
      );
    }

    let body: { data?: unknown };
    try {
      body = (await response.json()) as { data?: unknown };
    } catch {
      return this.failure(
        probe.latencyMs,
        'models',
        '供应商返回内容无法解析为 JSON',
      );
    }
    const modelCount = Array.isArray(body.data) ? body.data.length : 0;
    return {
      error: null,
      latencyMs: probe.latencyMs,
      modelCount,
      mode: 'models',
      ok: true,
    };
  }

  /** 探测请求归一化结果：区分中止超时 / 网络失败 / 拿到响应 */
  private async request(
    url: string,
    init: RequestInit,
    timeoutMs: number,
  ): Promise<ProbeOutcome> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);
    const started = Date.now();

    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      return {
        aborted: false,
        latencyMs: Date.now() - started,
        networkError: false,
        response,
      };
    } catch (error) {
      const aborted = isAbortError(error);
      return {
        aborted,
        latencyMs: Date.now() - started,
        networkError: !aborted,
        response: null,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

/** 探测请求归一化结果：response 为 null 时看 aborted / networkError 归类 */
interface ProbeOutcome {
  aborted: boolean;
  latencyMs: number;
  networkError: boolean;
  response: null | Response;
}

/** 超时中止（AbortController）或运行时超时信号都识别为超时 */
function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.name === 'TimeoutError')
  );
}
