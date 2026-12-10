import type { Request } from 'express';

import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';

import { createUploadAccessHandler } from './upload-access.handler';

/** 造一个只记结果的假响应 */
function createResponse() {
  const chunks: Buffer[] = [];
  const headers: Record<string, string> = {};
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      chunks.push(chunk);
      done();
    },
  }) as Record<string, unknown> & Writable;
  stream.statusCode = 0;
  stream.status = (code: number) => {
    stream.statusCode = code;
    return stream;
  };
  stream.json = (body: unknown) => {
    chunks.push(Buffer.from(JSON.stringify(body)));
    stream.end();
  };
  stream.setHeader = (key: string, value: string) => {
    headers[key] = value;
  };
  const finished = new Promise<void>((done) => {
    stream.on('finish', () => done());
    stream.on('close', () => done());
  });
  return {
    body: () => Buffer.concat(chunks).toString('utf8'),
    finished,
    headers,
    response: stream as unknown as Parameters<
      ReturnType<typeof createUploadAccessHandler>
    >[1],
  };
}

/** 造一个最小请求对象 */
function createRequest(
  path: string,
  init: { query?: any; header?: string } = {},
) {
  return {
    headers: init.header ? { authorization: init.header } : {},
    path,
    query: init.query ?? {},
  } as unknown as Request;
}

const file = {
  bizType: 'knowledge',
  id: 'f1',
  mime: 'text/markdown',
  name: '简历.md',
  size: 4,
  storageKey: '2026/12/a.md',
};

/** 最小的登录用户 */
function createUser() {
  return {
    deptId: null,
    id: 'u1',
    name: 'Tester',
    roles: [],
    username: 'tester',
  };
}

/** 不需要走下去，出错才算问题 */
const next = jest.fn();

describe('createUploadAccessHandler', () => {
  let dir = '';
  let handler: ReturnType<typeof createUploadAccessHandler>;
  const allowed = jest.fn(async () => undefined);
  const forbidden = jest.fn(async () => {
    throw new Error('无权访问该文件');
  });

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'upload-access-'));
    await writeFile(join(dir, 'a.md'), 'hello');
  });

  const build = (overrides: {
    assertKnowledgeReadable?: typeof allowed;
    bizType?: string;
    findByUrl?: (url: string) => Promise<any>;
    token?: Error | { user: { id: string } };
  }) => {
    handler = createUploadAccessHandler({
      assertKnowledgeReadable: overrides.assertKnowledgeReadable ?? allowed,
      authenticate: async () => {
        if (overrides.token instanceof Error) throw overrides.token;
        return { user: createUser() };
      },
      findByUrl:
        overrides.findByUrl ??
        (async () => ({ ...file, bizType: overrides.bizType ?? 'knowledge' })),
      resolvePath: (key: string) => join(dir, key.split('/').pop() ?? ''),
    });
  };

  it('头像匿名可读，且缓存放长', async () => {
    build({ bizType: 'avatar' });
    const { body, finished, headers, response } = createResponse();
    await handler(createRequest('/uploads/2026/12/a.md'), response, next);
    await finished;

    expect(body()).toBe('hello');
    expect(headers['Cache-Control']).toBe('public, max-age=86400');
  });

  it('知识库文件不带 token 一律 401', async () => {
    build({});
    const { finished, response } = createResponse();
    await handler(createRequest('/uploads/2026/12/a.md'), response, next);
    await finished;

    expect(response.statusCode).toBe(401);
  });

  it('token 无效时 401', async () => {
    build({ token: new Error('Unauthorized') });
    const { finished, response } = createResponse();
    await handler(
      createRequest('/uploads/2026/12/a.md', { header: 'Bearer bad' }),
      response,
      next,
    );
    await finished;

    expect(response.statusCode).toBe(401);
  });

  it('文档 ACL 不通过时按 404 处理，不暴露文件是否存在', async () => {
    build({
      assertKnowledgeReadable: forbidden,
      token: { user: { id: 'u1' } },
    });
    const { body, finished, response } = createResponse();
    await handler(
      createRequest('/uploads/2026/12/a.md', { header: 'Bearer ok' }),
      response,
      next,
    );
    await finished;

    expect(response.statusCode).toBe(404);
    expect(body()).toBe('');
  });

  it('文档可读时流式返回，非图片按附件下载', async () => {
    build({ token: { user: { id: 'u1' } } });
    const { body, finished, headers, response } = createResponse();
    await handler(
      createRequest('/uploads/2026/12/a.md', { header: 'Bearer ok' }),
      response,
      next,
    );
    await finished;

    expect(body()).toBe('hello');
    expect(headers['Content-Type']).toBe('text/markdown');
    expect(headers['Content-Disposition']).toContain('attachment');
    expect(headers['Cache-Control']).toBe('private, no-store');
  });

  it('支持 ?token= 供富文本里的 img 使用', async () => {
    build({ token: { user: { id: 'u1' } } });
    const { body, finished, response } = createResponse();
    await handler(
      createRequest('/uploads/2026/12/a.md', { query: { token: 'ok' } }),
      response,
      next,
    );
    await finished;

    expect(body()).toBe('hello');
  });

  it('越界与非法路径直接 404', async () => {
    build({});
    for (const path of [
      '/uploads/2026/12/../../etc/passwd',
      '/uploads/2026/12/%2e%2e%2fpasswd',
      '/uploads/a/b/c.md',
    ]) {
      const { finished, response } = createResponse();
      await handler(createRequest(path), response, next);
      await finished;
      expect(response.statusCode).toBe(404);
    }
  });

  it('文件记录不存在时 404', async () => {
    build({ findByUrl: async () => null });
    const { finished, response } = createResponse();
    await handler(createRequest('/uploads/2026/12/a.md'), response, next);
    await finished;

    expect(response.statusCode).toBe(404);
  });
});
