import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowDown, Radio } from 'lucide-react';
import { BAYER } from '../lib/dither';
import { useDark } from '../hooks/useDark';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useI18n } from '../i18n';

// 站名用在回顾页页头（呼号 + 年份）。引导页首屏不再挂它：整块只留标题与向下提示。
export function StationMark({ label }: { label?: ReactNode }) {
  return <div className="station-mark"><Radio size={23} strokeWidth={1.8} />{label ?? 'QSL Year'}</div>;
}

// 按汉字轮廓采样。最终画面只绘制 ASCII 字符，标题仍保留可访问的文本。
// lines 来自字典（窄屏两行、宽屏一行），这样英文/日文标题也能按同样的字符点阵绘制。
function titleCells(width: number, height: number, cell: number, lines: string[]) {
  const mask = document.createElement('canvas');
  mask.width = width;
  mask.height = height;
  const ctx = mask.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  const narrow = width < 700;
  const size = narrow ? Math.min(width * .204, height * .13) : Math.min(width * .092, height * .16);
  ctx.font = `900 ${size}px -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'white';
  if (narrow) {
    lines.slice(0, 2).forEach((line, i) => {
      ctx.fillText(line, width / 2, height * .32 + i * size * 1.27);
    });
  } else ctx.fillText(lines[0] ?? '', width / 2, height * .38);
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const cells: { x: number; y: number; density: number; seed: number }[] = [];
  for (let y = cell / 2; y < height; y += cell) {
    for (let x = cell / 2; x < width; x += cell) {
      const a = pixels[(Math.floor(y) * width + Math.floor(x)) * 4 + 3];
      if (a > 50) cells.push({ x, y, density: a / 255, seed: (x * 13 + y * 7) % 61 });
    }
  }
  return cells;
}

function smooth(value: number) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

// The ASCII beam and the dither share a centreline at the handoff.
// Sampling on a fixed screen grid keeps the dots aligned as the wave bends.
function paintSignal(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, dark: boolean) {
  const mix = smooth((p - .08) / .76);
  const pitch = Math.max(3, Math.round(w / 400));
  const spread = h * (.065 + mix * .22);
  const fade = smooth((p - .03) / .29);
  ctx.globalAlpha = fade * (dark ? .34 : .28);
  ctx.fillStyle = dark ? '#559dff' : '#2563db';
  for (let col = 0; col * pitch < w; col++) {
    const u = col * pitch / w;
    const a = u * 10;
    const start = .66 + .065 * Math.sin(a) * Math.cos(a * .43);
    const crest = .48 + .19 * Math.sin(a * .85 + 2.2 * p) + .055 * Math.cos(2 * a - p);
    const mid = h * (start + (crest - start) * mix);
    const edge = smooth((Math.abs(u - .5) - .06) * 3.8);
    const gain = 1 - mix * .88 * (1 - edge);
    const first = Math.max(0, Math.floor((mid - spread) / pitch));
    for (let row = first; row * pitch < Math.min(h, mid + spread); row++) {
      const v = (row * pitch - mid) / spread;
      const ripple = .5 + .5 * Math.cos(v * 15 + Math.sin(a + v * 3) * 2 - p * 5);
      const density = gain * (1 - v * v) ** 2 * (.13 + .82 * ripple ** 2);
      if (density * 16 > BAYER[row % 4][col % 4] + .5) {
        ctx.fillRect(col * pitch, row * pitch, pitch - 1, pitch - 1);
      }
    }
  }
  ctx.globalAlpha = 1;
}

export function RadioIntro() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dark = useDark();
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const { t } = useI18n();
  const titleNarrow = t('intro.canvas.narrow');
  const titleWide = t('intro.canvas.wide');
  useEffect(() => {
    const el = root.current!;
    const surface = canvas.current!;
    const stage = el.parentElement!;
    const ctx = surface.getContext('2d');
    if (!ctx) return;
    let frame = 0, last = -100, w = 0, h = 0, p = 0, cell = 5;
    let cells: ReturnType<typeof titleCells> = [];
    // 窄屏标题分行：中文按固定两行拆，其它语言由字典给（英文可能是多词一行）
    const titleLines = (() => {
      if (titleNarrow.includes('|')) return titleNarrow.split('|');
      const mid = Math.ceil(titleNarrow.length / 2);
      return [titleNarrow.slice(0, mid), titleNarrow.slice(mid)];
    })();
    const glyphs = '.:+*#%@';
    let dirty = true, phase = 0;
    const draw = (now: number) => {
      frame = 0;
      if (document.hidden || !w || !h) return;
      if (dirty || now - last >= 1000 / 24) {
        dirty = false;
        ctx.clearRect(0, 0, w, h);
        if (p > .03) paintSignal(ctx, w, h, p, dark);
        if (p >= .46) return;
        const dissolve = smooth(p / .42);
        ctx.font = `700 ${cell * 1.4}px ui-monospace, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (!reduced) phase += Math.min(50, now - last) / 1800;
        const t = phase;
        for (const point of cells) {
          const drift = dissolve * dissolve;
          const x = point.x + Math.sin(point.seed) * drift * w * .12;
          const y = point.y + (h * .66 - point.y + Math.cos(point.seed * 2) * h * .09) * drift;
          const sweep = Math.sin(point.x / w * 6 - t * .6);
          const index = Math.min(6, Math.max(2, Math.floor(point.density * 3 + sweep * .7 + 1.8 + (point.seed % 3) * .45)));
          const accent = w < 700 ? point.y > h * .39 && point.x < w * .5 : point.x > w * .5 && point.x < w * .73;
          ctx.fillStyle = accent ? (dark ? '#85b8ff' : '#235ce0') : (dark ? '#ededf0' : '#222227');
          ctx.globalAlpha = (1 - dissolve) * (.78 + .22 * point.density);
          ctx.fillText(glyphs[index], x, y);
        }
        // 稀疏的字符波束。无图片，也没有逐帧改变页面布局。
        const gap = w < 700 ? 9 : 11;
        ctx.font = `${gap * .88}px ui-monospace, Menlo, monospace`;
        for (let x = 0; x < w; x += gap) {
          const a = x / w * 10;
          for (let row = -5; row <= 5; row++) {
            const moving = Math.sin(a + t * .32 + row * .14) * Math.cos(a * .43 - t * .18);
            const wave = moving + (Math.sin(a) * Math.cos(a * .43) - moving) * smooth(p / .25);
            const y = h * .66 + wave * h * .065 + row * gap * .8;
            ctx.fillStyle = dark ? '#96a5c8' : '#556581';
            ctx.globalAlpha = (1 - smooth(p / .44)) * (.16 + .32 * (1 - Math.abs(row) / 6));
            ctx.fillText(glyphs[(Math.floor(x / gap) + Math.abs(row)) % 4], x, y);
          }
        }
        ctx.globalAlpha = 1;
        last = now;
      }
      if (!reduced) frame = requestAnimationFrame(draw);
    };
    const update = () => {
      const bounds = el.getBoundingClientRect();
      if (!bounds.height) return;
      const next = Math.max(0, Math.min(1, -bounds.top / bounds.height));
      if (next !== p) dirty = true;
      p = next;
      el.style.setProperty('--exit', String(p * 2));
      stage.style.setProperty('--arrival', String(reduced ? 1 : smooth((p - .08) / .62)));
      if (!frame && !reduced && (dirty || p < .46)) frame = requestAnimationFrame(draw);
    };
    const measure = () => {
      w = Math.round(surface.clientWidth);
      h = Math.round(surface.clientHeight);
      if (!w || !h) return;
      const dpr = Math.min(2, devicePixelRatio);
      surface.width = Math.round(w * dpr);
      surface.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cell = w < 700 ? 3.8 : 5;
      // 窄屏按字典给的两行画，宽屏用整句；混着传会让窄屏第一行变成整句而画出边界
      cells = titleCells(w, h, cell, w < 700 ? titleLines : [titleWide]);
      dirty = true;
      update();
      if (reduced) {
        p = 0;
        draw(0);
      }
    };
    const resize = new ResizeObserver(measure);
    resize.observe(surface);
    let alive = true;
    void document.fonts.ready.then(() => { if (alive) measure(); });
    window.addEventListener('scroll', update, { passive: true });
    document.addEventListener('visibilitychange', update);
    return () => {
      alive = false;
      resize.disconnect();
      window.removeEventListener('scroll', update);
      document.removeEventListener('visibilitychange', update);
      cancelAnimationFrame(frame);
    };
  }, [reduced, dark, titleNarrow, titleWide]);

  return (
    <>
    <div className={reduced ? 'signal-layer still' : 'signal-layer'} aria-hidden="true">
      <canvas ref={canvas} />
    </div>
    <section ref={root} className="radio-intro night-sky" aria-labelledby="intro-title">
      <h1 id="intro-title" className="sr-only">{t('intro.title')}</h1>

      <button type="button" className="radio-start" onClick={() => {
        const source = document.getElementById('sources');
        source?.focus({ preventScroll: true });
        source?.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
      }}>
        {t('intro.scroll')}
        <ArrowDown size={20} strokeWidth={1.5} />
      </button>
    </section>
    </>
  );
}
