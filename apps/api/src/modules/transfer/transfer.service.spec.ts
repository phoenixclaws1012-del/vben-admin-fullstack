import { countCsvRows } from './transfer.service';

describe('transfer.service', () => {
  it('统计普通 CSV 数据行，不含表头', () => {
    expect(countCsvRows('\uFEFFa,b\r\n1,2\r\n3,4\r\n')).toBe(2);
  });

  it('引号内的换行不拆行', () => {
    expect(countCsvRows('a,b\r\n1,"第一行\n第二行"\r\n3,4\r\n')).toBe(2);
  });

  it('只有表头或空内容时返回 0', () => {
    expect(countCsvRows('\uFEFFa,b\r\n')).toBe(0);
    expect(countCsvRows('')).toBe(0);
  });
});
