import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  countCsvRows,
  escapeCsvCell,
  parseCsvText,
  serializeCsv,
} from './csv-core';
import {
  closeCsvWorkers,
  countCsvRowsAsync,
  openCsvStream,
  parseCsvAsync,
  serializeCsvAsync,
} from './csv-engine';

describe('csv-core', () => {
  it('含逗号、引号、换行的单元格加引号并转义', () => {
    expect(escapeCsvCell('普通')).toBe('普通');
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('他说"好"')).toBe('"他说""好"""');
    expect(escapeCsvCell('第一行\n第二行')).toBe('"第一行\n第二行"');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(0)).toBe('0');
  });

  it('序列化输出 BOM、CRLF 与结尾换行', () => {
    const csv = serializeCsv([
      ['账号', '姓名'],
      ['zhangsan', '张三'],
    ]);
    expect(csv).toBe('\uFEFF账号,姓名\r\nzhangsan,张三\r\n');
    expect(serializeCsv([])).toBe('\uFEFF');
  });

  it('解析支持引号包裹、转义引号和单元格内换行', () => {
    const rows = parseCsvText(
      '\uFEFFa,b\r\n1,"第一行\n第二行"\r\n"x""y",2\r\n',
    );
    expect(rows).toEqual([
      ['\uFEFFa', 'b'],
      ['1', '第一行\n第二行'],
      ['x"y', '2'],
    ]);
  });

  it('解析丢弃全空行', () => {
    expect(parseCsvText('a,b\r\n,\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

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

describe('csv-engine', () => {
  afterAll(async () => {
    await closeCsvWorkers();
  });

  it('单测环境无编译线程时回退主线程，结果一致', async () => {
    const rows = [
      ['账号', '姓名'],
      ['zhangsan', '张三"]'],
    ];
    const csv = await serializeCsvAsync(rows);
    expect(csv).toBe(serializeCsv(rows));
    expect(await countCsvRowsAsync(csv)).toBe(1);
    expect(await parseCsvAsync('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('流式写入按批追加，关闭时返回含表头的总行数', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vben-csv-'));
    const path = join(dir, 'stream.csv');
    try {
      const stream = await openCsvStream(path);
      expect(await stream.write([['账号', '姓名']])).toBe(1);
      expect(await stream.write([['a', '张三']])).toBe(2);
      expect(await stream.write([['b', '李四']])).toBe(3);
      expect(await stream.close()).toBe(3);
      const content = await readFile(path, 'utf8');
      expect(content).toBe('\uFEFF账号,姓名\r\na,张三\r\nb,李四\r\n');
    } finally {
      await rm(dir, { force: true, recursive: true });
    }
  });

  it('大文本解析与统计结果正确', async () => {
    const lines = ['账号,姓名'];
    for (let index = 0; index < 2000; index += 1) {
      lines.push(`user${index},姓名${index}`);
    }
    const csv = `${lines.join('\r\n')}\r\n`;
    expect(await countCsvRowsAsync(csv)).toBe(2000);
    const rows = await parseCsvAsync(csv);
    expect(rows).toHaveLength(2001);
    expect(rows[2000]).toEqual(['user1999', '姓名1999']);
  });
});
