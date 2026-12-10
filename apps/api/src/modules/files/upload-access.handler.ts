import type { Request, RequestHandler, Response } from 'express';

import type { AuthUser } from '../../common/current-user.decorator';
import type { FileStorageService } from './file-storage.service';
import type { FilesService } from './files.service';

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

/** 受控出口依赖的能力，便于单测替换 */
export interface UploadAccessDeps {
  /** 按 token 还原用户，签名/会话/状态都由登录守卫负责 */
  authenticate: (token: string) => Promise<{ user: AuthUser }>;
  /** 校验文件所属知识文档是否对该用户可见 */
  assertKnowledgeReadable: (fileId: string, user: AuthUser) => Promise<void>;
  /** 按 `/uploads/...` 地址取元信息 */
  findByUrl: (url: string) => Promise<
    | null
    | undefined
    | {
        bizType: string;
        id: string;
        mime: string;
        name: string;
        size: number;
        storageKey: string;
      }
  >;
  /** 存储键转绝对路径 */
  resolvePath: (key: string) => string;
}

/**
 * `/uploads/**` 的受控出口。
 *
 * 头像本来就要在 `<img>` 里匿名展示（浏览器发不了 Authorization 头），
 * 保持公开；其余文件的 URL 只是「对象标识」，不再等同于「可直接下载」：
 *
 * - 必须带有效 token（`Authorization: Bearer` 或 `?token=`，后者是给富文本
 *   里的 `<img>` 用的）；
 * - 知识库文件再过一遍文档 ACL，和 `GET /agent/knowledge/:id/source` 同源同权。
 *
 * 不存在的文件一律 404，不区分「没这个文件」和「无权访问」，避免探测。
 *
 * @param deps 依赖
 */
export function createUploadAccessHandler(
  deps: UploadAccessDeps,
): RequestHandler {
  return async (request: Request, response: Response) => {
    const url = normalizeUrl(request.path);
    if (!url) {
      response.status(404).end();
      return;
    }
    const file = await deps.findByUrl(url).catch(() => null);
    if (!file) {
      response.status(404).end();
      return;
    }

    if (file.bizType === 'avatar') {
      await send(deps, file, response, 'public, max-age=86400');
      return;
    }

    const token = readToken(request);
    if (!token) {
      response
        .status(401)
        .json({ code: 401, message: 'Unauthorized Exception' });
      return;
    }
    let user: AuthUser;
    try {
      ({ user } = await deps.authenticate(token));
    } catch {
      response
        .status(401)
        .json({ code: 401, message: 'Unauthorized Exception' });
      return;
    }

    if (file.bizType === 'knowledge') {
      const allowed = await deps
        .assertKnowledgeReadable(file.id, user)
        .then(() => true)
        .catch(() => false);
      if (!allowed) {
        response.status(404).end();
        return;
      }
    }
    await send(deps, file, response, 'private, no-store');
  };
}

/**
 * 归一化请求路径，只接受 `/uploads/<year>/<month>/<file>`。
 *
 * 显式校验层级与字符集，避免 `..`、编码绕过和符号链接探测。
 *
 * @param raw 原始路径
 */
function normalizeUrl(raw: string): string {
  let path: string;
  try {
    path = decodeURIComponent(raw);
  } catch {
    return '';
  }
  const match = /^\/uploads\/(\d{4})\/(\d{2})\/([\w.-]+)$/.exec(path);
  if (!match) return '';
  const [, year, month, name] = match;
  if (!name || name.includes('..')) return '';
  return `/uploads/${year}/${month}/${name}`;
}

/**
 * 取请求里的 token。
 *
 * @param request 请求
 */
function readToken(request: Request) {
  const header = request.headers.authorization ?? '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  const query = request.query?.token;
  const value = Array.isArray(query) ? query[0] : query;
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 流式返回文件内容。
 *
 * @param deps 依赖
 * @param file 文件元信息
 * @param response 响应
 * @param cacheControl 缓存策略
 */
async function send(
  deps: UploadAccessDeps,
  file: { mime: string; name: string; size: number; storageKey: string },
  response: Response,
  cacheControl: string,
) {
  let path: string;
  try {
    path = deps.resolvePath(file.storageKey);
  } catch {
    response.status(404).end();
    return;
  }
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) {
    response.status(404).end();
    return;
  }

  response.setHeader('Content-Type', file.mime || 'application/octet-stream');
  response.setHeader('Content-Length', String(info.size));
  response.setHeader('Cache-Control', cacheControl);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  // 图片类内联展示，其余一律按附件下载，避免上传的 HTML/SVG 在同源下执行
  const inline =
    file.mime.startsWith('image/') || file.mime === 'application/pdf';
  const encoded = encodeURIComponent(file.name);
  response.setHeader(
    'Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encoded}`,
  );
  createReadStream(path).pipe(response);
}

/**
 * 把服务实例适配成 handler 依赖。
 *
 * @param input 服务实例
 */
export function uploadAccessDeps(input: {
  authenticate: UploadAccessDeps['authenticate'];
  files: Pick<FilesService, 'findByUrl'>;
  knowledge: {
    assertFileReadable: UploadAccessDeps['assertKnowledgeReadable'];
  };
  storage: Pick<FileStorageService, 'resolve'>;
}): UploadAccessDeps {
  return {
    assertKnowledgeReadable: (fileId, user) =>
      input.knowledge.assertFileReadable(fileId, user),
    authenticate: input.authenticate,
    findByUrl: (url) => input.files.findByUrl(url),
    resolvePath: (key) => input.storage.resolve(key),
  };
}
