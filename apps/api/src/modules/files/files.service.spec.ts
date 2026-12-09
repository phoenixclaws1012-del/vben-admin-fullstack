import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  BadRequestException,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';

import { FileStorageService } from './file-storage.service';
import { FilesService } from './files.service';

function createService() {
  const repo = {
    create: jest.fn((value) => value),
    createQueryBuilder: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(async (value) => value),
    save: jest.fn(async (value) => value),
  };
  const storage = {
    buildKey: jest.fn(() => '2026/12/demo.png'),
    publicUrl: jest.fn(() => '/uploads/2026/12/demo.png'),
    remove: jest.fn(async () => {}),
    resolve: jest.fn(),
    save: jest.fn(async () => '/tmp/demo.png'),
  };
  const config = {
    getNumber: jest.fn(async () => 10),
    getString: jest.fn(async () => 'jpg,png,pdf'),
  };
  const service = new FilesService(repo as any, storage as any, config as any);
  return { config, repo, service, storage };
}

/** 构造 multer 文件对象 */
function mockFile(overrides: Partial<Express.Multer.File> = {}) {
  const buffer = Buffer.from('hello');
  return {
    buffer,
    mimetype: 'image/png',
    originalname: 'avatar.png',
    size: buffer.length,
    ...overrides,
  } as Express.Multer.File;
}

describe('filesService', () => {
  it('上传成功后写入元信息与哈希', async () => {
    const { repo, service, storage } = createService();

    const result = await service.upload(mockFile(), {
      id: 'u1',
      name: '张三',
      username: 'zhangsan',
    } as any);

    expect(storage.save).toHaveBeenCalledWith(
      '2026/12/demo.png',
      expect.any(Buffer),
    );
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        bizType: 'common',
        hash: createHash('sha256').update('hello').digest('hex'),
        mime: 'image/png',
        name: 'avatar.png',
        refCount: 0,
        size: 5,
        storageKey: '2026/12/demo.png',
        uploaderName: '张三',
        url: '/uploads/2026/12/demo.png',
      }),
    );
    expect(result).toMatchObject({ name: 'avatar.png' });
  });

  it('按 URL 释放单引用头像时删除元信息与磁盘文件', async () => {
    const { repo, service, storage } = createService();
    const file = { id: 'f1', refCount: 1, storageKey: '2026/12/a.png' };
    repo.findOne.mockResolvedValue(file);

    const released = await service.releaseByUrl('/uploads/2026/12/a.png');

    expect(released).toBe(true);
    expect(repo.remove).toHaveBeenCalledWith(file);
    expect(storage.remove).toHaveBeenCalledWith('2026/12/a.png');
  });

  it('按 URL 释放共享文件时只减引用，不删本体', async () => {
    const { repo, service, storage } = createService();
    const file = { id: 'f1', refCount: 2, storageKey: '2026/12/a.png' };
    repo.findOne.mockResolvedValue(file);

    await service.releaseByUrl('/uploads/2026/12/a.png');

    expect(file.refCount).toBe(1);
    expect(repo.save).toHaveBeenCalledWith(file);
    expect(repo.remove).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('同步正文图片时只对新增/移除的地址增减引用', async () => {
    const { repo, service } = createService();
    const execute = jest.fn(async () => ({}));
    const where = jest.fn(() => ({ execute }));
    const set = jest.fn(() => ({ where }));
    const update = jest.fn(() => ({ set }));
    repo.createQueryBuilder.mockReturnValue({ update });

    await service.syncContentReferences(
      '<img src="/uploads/old.png"><img src="/uploads/same.png">',
      '<img src="/uploads/same.png"><img src="/uploads/new.png">',
    );

    expect(update).toHaveBeenCalledTimes(2);
    expect(where).toHaveBeenNthCalledWith(1, 'url IN (:...urls)', {
      urls: ['/uploads/old.png'],
    });
    expect(where).toHaveBeenNthCalledWith(2, 'url IN (:...urls)', {
      urls: ['/uploads/new.png'],
    });
    expect(set).toHaveBeenCalledTimes(2);
  });

  it('没有文件时拒绝上传', async () => {
    const { service } = createService();
    await expect(service.upload(undefined, {} as any)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('超过参数配置的大小时拒绝上传', async () => {
    const { config, service } = createService();
    config.getNumber.mockResolvedValueOnce(1);
    await expect(
      service.upload(mockFile({ size: 2 * 1024 * 1024 }), {} as any),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
  });

  it('扩展名不在白名单时拒绝上传', async () => {
    const { service } = createService();
    await expect(
      service.upload(mockFile({ originalname: 'run.exe' }), {} as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('写库失败时回滚已落盘文件', async () => {
    const { repo, service, storage } = createService();
    repo.save.mockRejectedValueOnce(new Error('db down'));

    await expect(service.upload(mockFile(), {} as any)).rejects.toThrow(
      'db down',
    );
    expect(storage.remove).toHaveBeenCalledWith('2026/12/demo.png');
  });

  it('删除被引用的文件时拒绝', async () => {
    const { repo, service, storage } = createService();
    repo.findOne.mockResolvedValue({ id: 'f1', refCount: 2 });

    await expect(service.remove('f1')).rejects.toThrow('仍被 2 处引用');
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('删除未被引用的文件时同时清理磁盘', async () => {
    const { repo, service, storage } = createService();
    repo.findOne.mockResolvedValue({
      id: 'f1',
      refCount: 0,
      storageKey: '2026/12/demo.png',
    });

    await service.remove('f1');

    expect(repo.remove).toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalledWith('2026/12/demo.png');
  });

  it('引用计数不会降到 0 以下', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue({ id: 'f1', refCount: 0 });

    const result = await service.adjustReference('f1', -1);

    expect(result.refCount).toBe(0);
  });

  it('文件不存在时返回 404', async () => {
    const { repo, service } = createService();
    repo.findOne.mockResolvedValue(null);
    await expect(service.detail('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('清理只删除未引用且超过保留期的文件', async () => {
    const { repo, service, storage } = createService();
    const qb: any = {
      andWhere: jest.fn(() => qb),
      getMany: jest.fn().mockResolvedValue([
        { id: 'f1', refCount: 0, storageKey: 'a.png' },
        { id: 'f2', refCount: 0, storageKey: 'b.png' },
      ]),
      orderBy: jest.fn(() => qb),
      take: jest.fn(() => qb),
      where: jest.fn(() => qb),
    };
    repo.createQueryBuilder.mockReturnValue(qb);

    const result = await service.cleanup(3, 10);

    expect(result.count).toBe(2);
    expect(repo.remove).toHaveBeenCalledTimes(2);
    expect(storage.remove).toHaveBeenCalledWith('a.png');
    expect(qb.andWhere).toHaveBeenCalledWith(
      'file.create_time < :deadline',
      expect.objectContaining({ deadline: expect.any(Date) }),
    );
  });

  it('存储键越界时拒绝访问', () => {
    const storage = new FileStorageService({
      get: () => '/tmp/uploads',
    } as any);
    expect(() => storage.resolve('../../etc/passwd')).toThrow('非法的存储路径');
    expect(storage.resolve('2026/12/a.png')).toBe('/tmp/uploads/2026/12/a.png');
  });

  it('真实落盘后可读回并删除', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vben-file-'));
    try {
      const storage = new FileStorageService({
        get: () => dir,
      } as any);
      await storage.save('2026/12/a.txt', Buffer.from('ok'));
      expect(await readFile(join(dir, '2026/12/a.txt'), 'utf8')).toBe('ok');
      await storage.remove('2026/12/a.txt');
      await storage.remove('2026/12/not-exist.txt');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
