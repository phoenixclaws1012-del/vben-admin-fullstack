import {
  castValue,
  decryptValue,
  generatePassword,
  maskLogValue,
  normalizeValue,
} from './config-value';

describe('config-value', () => {
  describe('decryptValue', () => {
    it('历史明文原样返回，空值返回空串', () => {
      expect(decryptValue({ configValue: 'plain', isEncrypted: false })).toBe(
        'plain',
      );
      expect(decryptValue({ configValue: null, isEncrypted: false })).toBe('');
    });
  });

  describe('castValue', () => {
    it('按类型转换存储值', () => {
      expect(castValue('true', 'boolean')).toBe(true);
      expect(castValue('0', 'boolean')).toBe(false);
      expect(castValue('20', 'number')).toBe(20);
      expect(castValue('abc', 'number')).toBe('abc');
      expect(castValue('{"a":1}', 'json')).toEqual({ a: 1 });
      expect(castValue('{bad', 'json')).toBe('{bad');
      expect(castValue('text', 'string')).toBe('text');
    });
  });

  describe('normalizeValue', () => {
    it('布尔值归一化为 true/false，非法值报错', async () => {
      await expect(
        normalizeValue('boolean', ' 1 ', null, { allowEmpty: false }),
      ).resolves.toBe('true');
      await expect(
        normalizeValue('boolean', 'yes', null, { allowEmpty: false }),
      ).rejects.toThrow('布尔参数只能是 true 或 false');
    });

    it('枚举只允许选项内的值', async () => {
      const options = { choices: ['manual', 'fixed'] };
      await expect(
        normalizeValue('enum', 'fixed', options, { allowEmpty: false }),
      ).resolves.toBe('fixed');
      await expect(
        normalizeValue('enum', 'random', options, { allowEmpty: false }),
      ).rejects.toThrow('参数值只能是 manual / fixed');
    });

    it('数值遵守 min/max 约束', async () => {
      const options = { max: 64, min: 8 };
      await expect(
        normalizeValue('number', '8', options, { allowEmpty: false }),
      ).resolves.toBe('8');
      await expect(
        normalizeValue('number', '7', options, { allowEmpty: false }),
      ).rejects.toThrow('数值不能小于 8');
      await expect(
        normalizeValue('number', '65', options, { allowEmpty: false }),
      ).rejects.toThrow('数值不能大于 64');
    });

    it('空值在禁止时抛错，允许时通过', async () => {
      await expect(
        normalizeValue('string', '  ', null, { allowEmpty: false }),
      ).rejects.toThrow('配置值不能为空');
      await expect(
        normalizeValue('string', '  ', null, { allowEmpty: true }),
      ).resolves.toBe('');
    });

    it('敏感值走注入的校验回调', async () => {
      const validateSecret = jest.fn().mockResolvedValue(undefined);
      await normalizeValue('secret', 'Aa123456', null, {
        allowEmpty: false,
        validateSecret,
      });
      expect(validateSecret).toHaveBeenCalledWith('Aa123456');
    });

    it('jSON 非法时抛错', async () => {
      await expect(
        normalizeValue('json', '{oops', null, { allowEmpty: false }),
      ).rejects.toThrow('JSON 参数格式不正确');
    });
  });

  describe('generatePassword', () => {
    it('长度不少于 12 且满足字母数字混合', () => {
      const password = generatePassword(8, true);
      expect(password.length).toBeGreaterThanOrEqual(12);
      expect(/[A-Za-z]/.test(password)).toBe(true);
      expect(/\d/.test(password)).toBe(true);
      expect(generatePassword(20, false).length).toBe(20);
    });
  });

  describe('maskLogValue', () => {
    it('敏感值打码，普通值截断，空值保持 null', () => {
      expect(maskLogValue('secret', true)).toBe('******');
      expect(maskLogValue('', true)).toBe('');
      expect(maskLogValue('x'.repeat(2500), false)).toHaveLength(2000);
      expect(maskLogValue(null, false)).toBeNull();
    });
  });
});
