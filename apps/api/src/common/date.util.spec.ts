import { formatDatesDeep, formatDateTime } from './date.util';

describe('date.util', () => {
  it('按 Asia/Shanghai 输出到秒', () => {
    expect(
      formatDateTime(new Date('2026-12-06T09:47:04.660Z'), 'Asia/Shanghai'),
    ).toBe('2026-12-06 17:47:04');
  });

  it('递归转换数组和普通对象中的 Date', () => {
    const result = formatDatesDeep(
      {
        createTime: new Date('2026-12-06T09:47:04.000Z'),
        items: [{ updateTime: new Date('2026-12-06T10:00:00.000Z') }],
        name: '张三',
      },
      'Asia/Shanghai',
    );

    expect(result).toEqual({
      createTime: '2026-12-06 17:47:04',
      items: [{ updateTime: '2026-12-06 18:00:00' }],
      name: '张三',
    });
  });

  it('保留非日期字段', () => {
    expect(formatDatesDeep({ id: 1, ok: true, value: null })).toEqual({
      id: 1,
      ok: true,
      value: null,
    });
  });
});
