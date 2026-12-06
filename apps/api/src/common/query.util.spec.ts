import { firstBool, firstInt, firstString, parsePaging } from './query.util';

describe('query.util', () => {
  it('reads the first string value', () => {
    expect(firstString(['a', 'b'])).toBe('a');
    expect(firstString(1)).toBe('');
  });

  it('parses integers with fallback', () => {
    expect(firstInt('12', 1)).toBe(12);
    expect(firstInt('abc', 7)).toBe(7);
  });

  it('parses booleans', () => {
    expect(firstBool('true')).toBe(true);
    expect(firstBool('1')).toBe(true);
    expect(firstBool('false')).toBe(false);
  });

  it('clamps paging values', () => {
    expect(parsePaging('0', '999', 20, 100)).toEqual({
      page: 1,
      pageSize: 100,
    });
  });
});
