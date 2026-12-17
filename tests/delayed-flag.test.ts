/**
 * 加载态的两个基础规则，用假计时器直接验：
 *  1. 短于 delay 的操作完全不出现加载态（避免闪一下）。
 *  2. 一旦出现，至少停留最短时长（避免闪一下就走）。
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { DelayedFlag } from '../src/lib/delayedFlag';

function make(delay = 300, minDuration = 500) {
  const events: boolean[] = [];
  let clock = 0;
  const flag = new DelayedFlag((v) => events.push(v), delay, minDuration, () => clock);
  return {
    flag,
    events,
    advance(ms: number) {
      // 分小步走：先把时钟推到这一小步的末尾再触发定时器，和真实时间顺序一致
      const step = 10;
      let left = ms;
      while (left > 0) {
        const d = Math.min(step, left);
        clock += d;
        vi.advanceTimersByTime(d);
        left -= d;
      }
    },
  };
}

describe('DelayedFlag', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('短于延迟的忙碌状态完全不显示', () => {
    const t = make();
    t.flag.set(true);
    t.advance(200);
    expect(t.flag.visible).toBe(false);

    t.flag.set(false);
    t.advance(1000);
    expect(t.events).toEqual([]);
  });

  it('超过延迟后出现，并且至少停留最短时长', () => {
    const t = make();
    t.flag.set(true);

    t.advance(299);
    expect(t.flag.visible).toBe(false);
    t.advance(1);
    expect(t.flag.visible).toBe(true);

    // 刚显示就结束：仍要留满 500ms
    t.flag.set(false);
    t.advance(499);
    expect(t.flag.visible).toBe(true);
    t.advance(1);
    expect(t.flag.visible).toBe(false);
    expect(t.events).toEqual([true, false]);
  });

  it('停留已超过最短时长时立即收起', () => {
    const t = make();
    t.flag.set(true);
    t.advance(900);
    expect(t.flag.visible).toBe(true);

    t.flag.set(false);
    expect(t.flag.visible).toBe(false);
  });

  it('延迟内取消不会留下定时器', () => {
    const t = make();
    t.flag.set(true);
    t.advance(100);
    t.flag.set(false);
    t.advance(5000);
    expect(t.events).toEqual([]);
    expect(t.flag.visible).toBe(false);
  });
});
