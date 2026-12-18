import { asciiEarth } from './asciiEarth';
import { t, type Lang } from '../i18n';
import { fmtNumber } from './format';
import type { QrMatrix } from './qrcode';
import type { YearStats } from './types';

export const CARD_WIDTH = 1620;
export const CARD_HEIGHT = 1080;
const mono = 'ui-monospace, Menlo, Consolas, monospace';
const sans = '"Avenir Next", system-ui, "PingFang SC", sans-serif';

export function buddyFilename(year: number, call: string) {
  return `QSL-Year-OM-${year}-${call.replace(/[^a-z0-9-]/gi, '_')}.png`;
}

// Both the preview and the PNG use the same canvas. Only the site URL is encoded.
export function drawBuddyCard(
  ctx: CanvasRenderingContext2D, stats: Pick<YearStats, 'year' | 'callsign' | 'buddy'>,
  lang: Lang, dark: boolean, qr: QrMatrix | null,
) {
  const { buddy, callsign, year } = stats;
  if (!buddy) return;
  const ink = dark ? '#f5f5f7' : '#1d1d1f';
  const blue = dark ? '#85b8ff' : '#235ce0';
  const muted = dark ? '#aebcd6' : '#556581';
  ctx.fillStyle = dark ? '#0c111d' : '#fff';
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.textBaseline = 'middle';
  const text = (value: string, x: number, y: number, size: number, width: number,
    color: string, align: CanvasTextAlign = 'left', family = mono) => {
    ctx.font = `700 ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y, width);
  };

  text('((+))', 78, 94, 41, 145, blue);
  text('QSL Year', 230, 94, 46, 260, ink, 'left', sans);
  text(year.toString(), 518, 94, 40, 140, muted);
  text(t(lang, 'journey.chapter.buddy.label'), 1542, 94, 50, 560, blue, 'right', sans);
  for (const y of [166, 790]) {
    ctx.fillStyle = dark ? '#33405a' : '#d6dfef';
    for (let x = 80; x < 1540; x += 22) ctx.fillRect(x, y, 12, 3);
  }

  text(callsign.trim() || 'HAM', 405, 292, 101, 685, ink, 'center');
  text(buddy.call, 1215, 292, 101, 685, ink, 'center');

  // The radio waves stop at the edge of the globe.
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '700 19px ' + mono;
  const ramp = ':-=+*#%@';
  for (let row = -12; row <= 12; row++) {
    for (let col = -61; col <= 61; col++) {
      const x = col * 12, y = row * 15;
      const distance = Math.hypot(Math.abs(x) - 405, y + 35);
      if (Math.hypot(x, y) < 216 || Math.abs(Math.abs(x) - 405) < 99) continue;
      const wave = (1 + Math.cos(distance / 15)) / 2;
      const fade = (1 - Math.abs(row / 13) ** 2) * (1 - Math.abs(col / 62) ** 6);
      const density = wave * fade;
      if (density < .08) continue;
      ctx.globalAlpha = .17 + density * .74;
      ctx.fillStyle = blue;
      ctx.fillText(ramp[Math.floor(density * 7.99)], 810 + x, 566 + y);
    }
  }
  ctx.font = '700 11px ' + mono;
  ctx.fillStyle = blue;
  asciiEarth.forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      const char = line[col];
      if (char === ' ') continue;
      ctx.globalAlpha = char === '.' || char === ':' ? .48 : 1;
      ctx.fillText(char, 810 + (col - 28) * 7, 566 + (row - 19) * 10);
    }
  });
  ctx.restore();
  const tower = ['((+))', '  |  ', ' /|\\ ', ' /X\\ ', '/ X \\', '/---\\'];
  for (const x of [405, 1215]) {
    tower.forEach((line, i) => text(line, x, 462 + 42 * i, 48, 180, i ? ink : blue, 'center'));
  }

  text(fmtNumber(buddy.count), 80, 900, 77, 410, blue);
  text(t(lang, 'journey.chapter.buddy.qsos'), 84, 990, 38, 410, muted, 'left', sans);
  text(fmtNumber(buddy.days), 562, 900, 77, 320, blue);
  text(t(lang, 'journey.chapter.buddy.days', { n: buddy.days }), 566, 990, 38, 365, muted, 'left', sans);
  text('73, OM!', 1010, 936, 58, 310, ink);
  if (qr) {
    const modules = qr.length + 8;
    const step = Math.floor(200 / modules);
    const side = step * modules;
    const left = 1450 - Math.floor(side / 2), top = 935 - Math.floor(side / 2);
    ctx.fillStyle = '#fff';
    ctx.fillRect(left, top, side, side);
    ctx.fillStyle = '#111';
    qr.forEach((line, y) => line.forEach((on, x) => {
      if (on) ctx.fillRect(left + (x + 4) * step, top + (y + 4) * step, step, step);
    }));
  }
}
