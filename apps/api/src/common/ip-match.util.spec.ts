import { ipMatchesRule, isIpAllowed, normalizeIp } from './ip-match.util';

describe('ipMatch', () => {
  it('归一化 IPv4-mapped IPv6', () => {
    expect(normalizeIp('::ffff:127.0.0.1')).toBe('127.0.0.1');
    expect(normalizeIp(' 10.0.0.1 ')).toBe('10.0.0.1');
  });

  it('支持精确地址、CIDR 与末段通配', () => {
    expect(ipMatchesRule('127.0.0.1', '127.0.0.1')).toBe(true);
    expect(ipMatchesRule('10.1.2.3', '10.0.0.0/8')).toBe(true);
    expect(ipMatchesRule('11.1.2.3', '10.0.0.0/8')).toBe(false);
    expect(ipMatchesRule('192.168.1.9', '192.168.1.*')).toBe(true);
    expect(ipMatchesRule('192.168.2.9', '192.168.1.*')).toBe(false);
  });

  it('规则为空时不限制，命中任意一条即放行', () => {
    expect(isIpAllowed('8.8.8.8', '')).toBe(true);
    expect(isIpAllowed('8.8.8.8', undefined)).toBe(true);
    expect(isIpAllowed('10.0.0.8', '192.168.0.0/16, 10.0.0.0/8')).toBe(true);
    expect(isIpAllowed('8.8.8.8', '192.168.0.0/16')).toBe(false);
  });
});
