import type { ScrollRect } from '../model';

import { describe, expect, it } from 'vitest';

import {
  bottomScrollTop,
  isNearBottom,
  resetStick,
  shouldStick,
} from '../model';

function rect(
  scrollTop: number,
  scrollHeight: number,
  clientHeight = 400,
): ScrollRect {
  return { clientHeight, scrollHeight, scrollTop };
}

describe('isNearBottom', () => {
  it('贴近底部（距离 0 或阈值内）判定为 true', () => {
    expect(isNearBottom(rect(400, 800))).toBe(true);
    expect(isNearBottom(rect(360, 800))).toBe(true);
  });

  it('离开底部超过阈值判定为 false', () => {
    expect(isNearBottom(rect(100, 800))).toBe(false);
  });

  it('阈值边界：距离恰好等于阈值仍视为贴底', () => {
    expect(isNearBottom(rect(800 - 400 - 80, 800, 400), 80)).toBe(true);
  });
});

describe('shouldStick 跟随状态', () => {
  it('贴近底部时恢复跟随', () => {
    expect(shouldStick(false, true)).toBe(true);
    expect(shouldStick(true, true)).toBe(true);
  });

  it('主动上滚离开底部则打断跟随', () => {
    expect(shouldStick(true, false)).toBe(false);
    expect(shouldStick(false, false)).toBe(false);
  });
});

describe('滚动目标', () => {
  it('bottomScrollTop 回到内容底部', () => {
    expect(bottomScrollTop(rect(0, 800, 400))).toBe(400);
    expect(bottomScrollTop(rect(0, 300, 400))).toBe(0);
  });

  it('resetStick 切换会话后重置为跟随', () => {
    expect(resetStick()).toBe(true);
  });
});
