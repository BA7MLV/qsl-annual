import { afterEach, describe, expect, it, vi } from 'vitest';
import { afterSummaryPaint } from '../src/lib/halo';

afterEach(() => vi.unstubAllGlobals());

function setup() {
  const frames = new Map<number, FrameRequestCallback>();
  let next = 0;
  let notify = () => {};
  const viewport = { scrollY: 0, innerHeight: 720 };
  const fonts = { status: 'loaded', ready: Promise.resolve() };
  const pending: number[] = [];
  const root = {
    isConnected: true,
    querySelectorAll: () => pending.map(top => ({
      getBoundingClientRect: () => ({ top, bottom: top + 168, width: 300 }),
    })),
  };
  vi.stubGlobal('window', viewport);
  vi.stubGlobal('document', { hidden: false, fonts });
  vi.stubGlobal('MutationObserver', class {
    constructor(callback: () => void) { notify = callback; }
    observe() {}
    disconnect() { notify = () => {}; }
  });
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frames.set(++next, fn);
    return next;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const paint = () => {
    const batch = [...frames.values()];
    frames.clear();
    batch.forEach(fn => fn(0));
  };
  const start = vi.fn();
  const cancel = afterSummaryPaint(root as unknown as HTMLElement, start);
  return { start, cancel, paint, update: () => notify(), pending, viewport, fonts };
}

describe('年度总览光晕', () => {
  it('等待首屏图表绘制，不等待屏幕外的卡片，且只播放一次', () => {
    const { pending, paint, update, start } = setup();
    pending.push(200, 650, 1600);
    for (let i = 0; i < 200; i++) paint();
    pending.shift();
    update();
    paint();
    expect(start).not.toHaveBeenCalled();
    pending.shift();
    update();
    paint();
    paint();
    expect(start).not.toHaveBeenCalled();
    paint();
    update();
    paint();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('字体就绪后再等待浏览器绘制', async () => {
    const { fonts, start, paint } = setup();
    fonts.status = 'loading';
    paint();
    expect(start).not.toHaveBeenCalled();
    fonts.status = 'loaded';
    await fonts.ready;
    paint();
    paint();
    paint();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it.each(['scroll', 'leave'])('用户滚动或离开后不补播 %s', event => {
    const { start, cancel, viewport, paint, update } = setup();
    paint();
    if (event === 'scroll') viewport.scrollY = 100;
    else cancel();
    paint();
    update();
    paint();
    paint();
    expect(start).not.toHaveBeenCalled();
  });
});
