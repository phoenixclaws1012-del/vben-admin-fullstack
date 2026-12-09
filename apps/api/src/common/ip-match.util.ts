/**
 * 去掉 IPv4-mapped IPv6 前缀并清理空白。
 *
 * @param ip 原始 IP
 */
export function normalizeIp(ip: string): string {
  return String(ip ?? '')
    .trim()
    .replace(/^::ffff:/i, '');
}

/**
 * 判断 IP 是否命中单条白名单规则。
 *
 * 支持 IPv4 精确地址、CIDR 网段与末段通配（如 `192.168.1.*`）；
 * IPv6 仅支持精确匹配，避免手写位运算出错。
 *
 * @param ip 客户端 IP
 * @param rule 白名单规则
 */
export function ipMatchesRule(ip: string, rule: string): boolean {
  const address = normalizeIp(ip);
  const value = rule.trim();
  if (!address || !value) return false;
  if (value.includes('/')) return matchCidr(address, value);
  if (value.endsWith('*')) {
    return address.startsWith(value.slice(0, -1));
  }
  return address === normalizeIp(value);
}

/**
 * 判断 IP 是否命中任意一条白名单规则；规则为空表示不限制。
 *
 * @param ip 客户端 IP
 * @param rawRules 逗号/分号/换行分隔的规则串
 */
export function isIpAllowed(ip: string, rawRules: null | string | undefined) {
  const rules = String(rawRules ?? '')
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (rules.length === 0) return true;
  return rules.some((rule) => ipMatchesRule(ip, rule));
}

/** IPv4 点分地址转 32 位无符号整数 */
function ipv4ToNumber(ip: string): null | number {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value >>> 0;
}

/** 匹配 IPv4 CIDR；非 IPv4 或前缀非法时返回 false */
function matchCidr(ip: string, rule: string): boolean {
  const [network, prefixText] = rule.split('/');
  const address = ipv4ToNumber(ip);
  const base = ipv4ToNumber(String(network));
  const prefix = Number(prefixText);
  if (
    address === null ||
    base === null ||
    !Number.isInteger(prefix) ||
    prefix < 0 ||
    prefix > 32
  ) {
    return false;
  }
  if (prefix === 0) return true;
  const mask = (0xff_ff_ff_ff << (32 - prefix)) >>> 0;
  return (address & mask) === (base & mask);
}
