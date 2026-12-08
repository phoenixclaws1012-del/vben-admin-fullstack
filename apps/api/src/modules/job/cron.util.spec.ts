import { cronMatches, validateCron } from './cron.util';

/** 构造本地时间，避免时区差异 */
function at(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
) {
  return new Date(year, month - 1, day, hour, minute, 0, 0);
}

describe('cron.util', () => {
  it('接受常见 5 段式表达式', () => {
    expect(validateCron('*/30 * * * *')).toBeNull();
    expect(validateCron('0 3 * * *')).toBeNull();
    expect(validateCron('0 9-18 * * 1-5')).toBeNull();
    expect(validateCron('5,15,25 * * * *')).toBeNull();
  });

  it('拒绝段数不足与越界取值', () => {
    expect(validateCron('* * * *')).toContain('5 段');
    expect(validateCron('60 * * * *')).toContain('分钟');
    expect(validateCron('* 24 * * *')).toContain('小时');
    expect(validateCron('* * * * 8')).toContain('星期');
    expect(validateCron('*/0 * * * *')).toContain('步长');
  });

  it('分钟步长按整除命中', () => {
    expect(cronMatches('*/30 * * * *', at(2026, 12, 8, 10, 0))).toBe(true);
    expect(cronMatches('*/30 * * * *', at(2026, 12, 8, 10, 30))).toBe(true);
    expect(cronMatches('*/30 * * * *', at(2026, 12, 8, 10, 31))).toBe(false);
  });

  it('固定时刻只在该分钟命中', () => {
    expect(cronMatches('0 3 * * *', at(2026, 12, 8, 3, 0))).toBe(true);
    expect(cronMatches('0 3 * * *', at(2026, 12, 8, 3, 1))).toBe(false);
  });

  it('工作日范围命中周一到周五', () => {
    // 2026-12-08 是周二；2026-12-13 是周日
    expect(cronMatches('0 9 * * 1-5', at(2026, 12, 8, 9, 0))).toBe(true);
    expect(cronMatches('0 9 * * 1-5', at(2026, 12, 13, 9, 0))).toBe(false);
  });

  it('日期与星期都限定时取或关系', () => {
    // 每月 1 号或每周一
    const expression = '0 8 1 * 1';
    expect(cronMatches(expression, at(2026, 12, 1, 8, 0))).toBe(true);
    expect(cronMatches(expression, at(2026, 12, 7, 8, 0))).toBe(true);
    expect(cronMatches(expression, at(2026, 12, 8, 8, 0))).toBe(false);
  });
});
