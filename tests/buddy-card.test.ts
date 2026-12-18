import { describe, expect, it, vi } from 'vitest';
import { buddyFilename, drawBuddyCard } from '../src/lib/buddyCard';
import { t, LANGS } from '../src/i18n';

const stats = { year: 2026, callsign: 'BH1DEMO', buddy: { call: 'JA1DEMO/P', count: 84, days: 12 } };

describe('老朋友纪念卡', () => {
  it.each(LANGS)('渲染 %s 版的呼号、统计和 ASCII 图案', lang => {
    const fillText = vi.fn();
    const fillRect = vi.fn();
    const ctx = { fillText, fillRect, save: vi.fn(), restore: vi.fn() } as unknown as CanvasRenderingContext2D;
    drawBuddyCard(ctx, stats, lang, false, [[true, false], [false, true]]);
    const values = fillText.mock.calls.map(([value]) => value);
    expect(values).toEqual(expect.arrayContaining(['BH1DEMO', 'JA1DEMO/P', '84', '12', '((+))', '73, OM!']));
    // The central globe spans both hemispheres and contains land and ocean glyphs.
    const globe = fillText.mock.calls.filter(([, x, y]) => Math.hypot(x - 810, y - 566) < 205);
    expect(globe.map(([char]) => char)).toEqual(expect.arrayContaining(['@', '%', ':', '.']));
    expect(globe.some(([, , y]) => y < 380)).toBe(true);
    expect(globe.some(([, , y]) => y > 750)).toBe(true);
    expect([...values, ...['title', 'save'].map(key => t(lang, 'journey.chapter.buddy.' + key)),
      t(lang, 'poster.fact.buddy'), t(lang, 'video.note.buddy')].join(' ')).not.toMatch(/B4|·|•/);
    const [first, second] = fillRect.mock.calls.slice(-2);
    expect(second[0] - first[0]).toBe(first[2]);
    expect(second[1] - first[1]).toBe(first[3]);
  });

  it('文件名保留呼号，替换路径分隔符', () => {
    expect(buddyFilename(stats.year, stats.buddy.call)).toBe('QSL-Year-OM-2026-JA1DEMO_P.png');
  });
});
