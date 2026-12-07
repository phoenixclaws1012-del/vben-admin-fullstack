import { IpLocationService } from './ip-location.service';

describe('ipLocationService', () => {
  let get: jest.Mock;
  let set: jest.Mock;
  let enabled: boolean;

  /** 构造服务实例 */
  function build() {
    const config = {
      get: jest.fn((key: string, fallback?: string) =>
        key === 'IP_GEO_ENABLED' ? String(enabled) : fallback,
      ),
    } as any;
    return new IpLocationService(config, { get, set } as any);
  }

  beforeEach(() => {
    enabled = true;
    get = jest.fn().mockResolvedValue(null);
    set = jest.fn().mockResolvedValue('OK');
    globalThis.fetch = jest.fn();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('本机与内网地址不请求外部接口', async () => {
    const service = build();
    await expect(service.resolve('127.0.0.1')).resolves.toBe('本机');
    await expect(service.resolve('::1')).resolves.toBe('本机');
    await expect(service.resolve('192.168.1.8')).resolves.toBe('内网');
    await expect(service.resolve('10.0.0.2')).resolves.toBe('内网');
    await expect(service.resolve('172.20.1.2')).resolves.toBe('内网');
    await expect(service.resolve('::ffff:127.0.0.1')).resolves.toBe('本机');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('关闭时不解析公网地址', async () => {
    enabled = false;
    const service = build();
    await expect(service.resolve('8.8.8.8')).resolves.toBe('');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('公网地址解析并写入缓存', async () => {
    (globalThis.fetch as jest.Mock).mockResolvedValue({
      json: async () => ({
        city: '厦门市',
        country: '中国',
        regionName: '福建省',
        status: 'success',
      }),
      ok: true,
    });
    const service = build();
    await expect(service.resolve('1.1.1.1')).resolves.toBe(
      '中国 福建省 厦门市',
    );
    expect(set).toHaveBeenCalledWith(
      'ipgeo:1.1.1.1',
      '中国 福建省 厦门市',
      604_800,
    );
  });

  it('优先读取 Redis 缓存', async () => {
    get.mockResolvedValue('美国 加利福尼亚州 洛杉矶');
    const service = build();
    await expect(service.resolve('9.9.9.9')).resolves.toBe(
      '美国 加利福尼亚州 洛杉矶',
    );
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('接口失败返回空串并缓存未知', async () => {
    (globalThis.fetch as jest.Mock).mockRejectedValue(new Error('timeout'));
    const service = build();
    await expect(service.resolve('4.4.4.4')).resolves.toBe('');
    expect(set).toHaveBeenCalledWith('ipgeo:4.4.4.4', '-', 604_800);
  });

  it('批量解析返回 IP 映射', async () => {
    get.mockResolvedValue('中国 福建省 厦门市');
    const service = build();
    const map = await service.resolveMany(['127.0.0.1', '1.1.1.1', null]);
    expect(map.get('127.0.0.1')).toBe('本机');
    expect(map.get('1.1.1.1')).toBe('中国 福建省 厦门市');
  });
});
