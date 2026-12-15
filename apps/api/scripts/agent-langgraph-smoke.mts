/**
 * 冒烟：用本地假 OpenAI 兼容服务验证 LangGraph 运行时（不连库、不连真模型）。
 */
/* oxlint-disable no-console */
import { createServer } from 'node:http';

import { tool } from '@langchain/core/tools';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';

import { AgentRuntimeService } from '../src/modules/agent/runtime/agent-runtime.service';

const sse = (data: unknown) => `data: ${JSON.stringify(data)}\n\n`;

function chunk(
  delta: Record<string, unknown>,
  finishReason: null | string = null,
) {
  return {
    choices: [{ delta, finish_reason: finishReason, index: 0 }],
    created: Date.now(),
    id: 'chatcmpl-smoke',
    model: 'smoke-model',
    object: 'chat.completion.chunk',
  };
}

const server = createServer((req, res) => {
  let body = '';
  req.on('data', (part) => {
    body += part;
  });
  req.on('end', () => {
    const payload = JSON.parse(body || '{}');
    const hasToolResult = (payload.messages ?? []).some(
      (message: { role: string }) => message.role === 'tool',
    );
    console.log(
      `[fake-llm] 第 ${hasToolResult ? '2' : '1'} 次调用，messages=${payload.messages?.length}，tools=${payload.tools?.length ?? 0}`,
    );

    res.writeHead(200, {
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Content-Type': 'text/event-stream',
    });

    if (hasToolResult) {
      res.write(sse(chunk({ role: 'assistant' })));
      res.write(sse(chunk({ content: '本月登录 ' })));
      res.write(sse(chunk({ content: '3 次。' })));
      res.write(sse(chunk({}, 'stop')));
    } else {
      res.write(
        sse(
          chunk({
            tool_calls: [
              {
                function: { arguments: '{"q":"登录"}', name: 'search_metrics' },
                id: 'call_1',
                index: 0,
                type: 'function',
              },
            ],
          }),
        ),
      );
      res.write(sse(chunk({}, 'tool_calls')));
    }
    res.write(
      sse({
        choices: [],
        model: 'smoke-model',
        object: 'chat.completion.chunk',
        usage: { completion_tokens: 12, prompt_tokens: 34, total_tokens: 46 },
      }),
    );
    res.write('data: [DONE]\n\n');
    res.end();
  });
});

await new Promise<void>((resolve) => server.listen(4399, resolve));

const model = new ChatOpenAI({
  apiKey: 'smoke',
  configuration: { baseURL: 'http://127.0.0.1:4399/v1' },
  maxRetries: 0,
  model: 'smoke-model',
});

const searchMetrics = tool(async () => ({ candidates: [{ key: 'logins' }] }), {
  description: '搜索指标',
  name: 'search_metrics',
  schema: z.object({ q: z.string() }),
});

const chunks: any[] = [];
const trace = {
  recordLlm: async (input: any) => {
    console.log('[trace.llm]', JSON.stringify(input.usage), 'step', input.step);
  },
  recordSpan: async (input: any) => {
    console.log(
      `[trace.span] ${input.type}:${input.name} ${input.status ?? ''}`,
    );
  },
};

const runtime = new AgentRuntimeService(
  {
    resolve: async () => ({
      hasFallback: false,
      info: { key: 'smoke-model', priceCachedIn: 0, priceIn: 0, priceOut: 0 },
      model,
    }),
  } as never,
  { build: async () => ({ search_metrics: searchMetrics }) } as never,
  { loadRaw: async () => null, save: async () => ({ id: 'a1' }) } as never,
  trace as never,
  { publish: async () => undefined } as never,
);

const result = await runtime.run({
  definition: {
    fallbackModel: null,
    key: 'statistics',
    maxSteps: 4,
    model: 'smoke-model',
    name: '业务助手',
    systemPrompt: '你是业务助手',
    timeoutMs: 30_000,
    tokenBudget: 8000,
    toolKeys: ['search_metrics'],
    version: 1,
  } as never,
  history: [{ role: 'user', text: '本月登录次数' }],
  memories: [],
  messageId: 'm-smoke',
  metricCatalog: 'logins（登录次数）',
  originalMessages: [],
  runId: 'run-smoke',
  scope: { all: true, deptIds: [], selfOnly: false, userId: 'u1' },
  sessionId: 's-smoke',
  signal: new AbortController().signal,
  state: { facts: {}, lastConclusion: null } as never,
  summary: null,
  toolCatalog: '- search_metrics：搜索指标',
  user: { id: 'u1', roles: ['admin'] } as never,
  writer: {
    write: (part: any) => chunks.push(part),
  } as never,
});

console.log('chunks:', chunks.map((part) => part.type).join(' → '));
console.log('status:', result.status, 'usage:', JSON.stringify(result.usage));
console.log('text:', result.text);
console.log('parts:', JSON.stringify(result.message?.parts));

const ok =
  result.status === 'succeeded' &&
  result.text.includes('3 次') &&
  chunks.some((part) => part.type === 'tool-output-available') &&
  chunks.some((part) => part.type === 'finish');

server.close();
console.log(ok ? 'SMOKE OK' : 'SMOKE FAILED');
process.exitCode = ok ? 0 : 1;
