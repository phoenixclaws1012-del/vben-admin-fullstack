import type { FileStorageService } from '../files/file-storage.service';

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BadRequestException } from '@nestjs/common';

import { KnowledgeParserService } from './knowledge-parser.service';

describe('knowledge parser service', () => {
  let dir: string;
  let parser: KnowledgeParserService;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'kb-parser-'));
    parser = new KnowledgeParserService({
      resolve: (key: string) => join(dir, key),
    } as unknown as FileStorageService);
  });

  afterEach(async () => {
    await rm(dir, { force: true, recursive: true });
  });

  it('读取文本并去掉 BOM、CRLF、行尾空白和多余空行', async () => {
    await writeFile(
      join(dir, 'policy.md'),
      '\uFEFF# 制度  \r\n\r\n\r\n正文\t \r\n',
    );

    await expect(parser.parse('policy.md')).resolves.toBe('# 制度\n\n正文');
  });

  it('拒绝不支持的扩展名', async () => {
    await expect(parser.parse('policy.doc')).rejects.toThrow(
      /暂不支持 \.doc 文件解析/,
    );
  });

  it('拒绝含 NUL 的伪文本文件', async () => {
    await writeFile(join(dir, 'fake.txt'), Buffer.from([0x61, 0x00, 0x62]));

    await expect(parser.parse('fake.txt')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('空文本返回可读错误', async () => {
    await writeFile(join(dir, 'empty.txt'), '   \n\n');

    await expect(parser.parse('empty.txt')).rejects.toThrow('文本文件内容为空');
  });
});
