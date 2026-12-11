import { normalizeUploadName, restoreMojibakeName } from './name-encoding.util';

/** 模拟 busboy 把 UTF-8 文件名按 latin1 解析后得到的乱码串 */
function toMojibake(input: string): string {
  return Buffer.from(input, 'utf8').toString('latin1');
}

describe('restoreMojibakeName / normalizeUploadName', () => {
  it('还原 latin1→utf8 中文乱码文件名', () => {
    const mojibake = toMojibake('报销制度.txt');
    expect(restoreMojibakeName(mojibake)).toBe('报销制度.txt');
  });

  it('英文文件名保持不变', () => {
    expect(restoreMojibakeName('avatar.png')).toBe('avatar.png');
  });

  it('保留文件名中的空格', () => {
    expect(normalizeUploadName('report 2026.pdf')).toBe('report 2026.pdf');
  });

  it('剥离路径段后还原中文文件名', () => {
    const mojibake = toMojibake('/home/user/附件/清单.docx');
    expect(normalizeUploadName(mojibake)).toBe('清单.docx');
  });

  it('已经正确的中文不二次解码，避免解坏', () => {
    expect(restoreMojibakeName('报销制度.txt')).toBe('报销制度.txt');
    expect(restoreMojibakeName('简历-Bead-Studio.pdf')).toBe(
      '简历-Bead-Studio.pdf',
    );
  });

  it('恶意 ../ 路径段被剥离，不保留路径', () => {
    expect(normalizeUploadName('../../etc/passwd')).toBe('passwd');
    expect(normalizeUploadName(String.raw`..\..\secret\key.txt`)).toBe(
      'key.txt',
    );
  });

  it('无扩展名文件名保留原样', () => {
    expect(normalizeUploadName('readme')).toBe('readme');
  });

  it('超长文件名截断到 255 字符', () => {
    const long = `${'一'.repeat(260)}.txt`;
    const normalized = normalizeUploadName(long);
    expect(normalized.length).toBeLessThanOrEqual(255);
  });

  it('纯 ASCII 带重音字符不误判为乱码', () => {
    // café 是合法 latin1 重音，不应被二次解码成替换符
    expect(restoreMojibakeName('café au lait.pdf')).toBe('café au lait.pdf');
  });

  it('还原后扩展名仍可识别（PDF/DOCX/TXT/MD）', () => {
    expect(normalizeUploadName(toMojibake('资料归档.pdf'))).toBe(
      '资料归档.pdf',
    );
    expect(normalizeUploadName(toMojibake('会议纪要.docx'))).toBe(
      '会议纪要.docx',
    );
    expect(normalizeUploadName(toMojibake('说明.txt'))).toBe('说明.txt');
    expect(normalizeUploadName(toMojibake('笔记.md'))).toBe('笔记.md');
  });
});
