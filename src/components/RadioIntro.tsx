import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ChevronDown, Radio } from 'lucide-react';
import { BAYER } from '../lib/dither';
import { useDark } from '../hooks/useDark';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useI18n } from '../i18n';

// 站名用在回顾页页头（呼号 + 年份）。引导页首屏不再挂它：整块只留标题与向下提示。
export function StationMark({ label }: { label?: ReactNode }) {
  return <div className="station-mark"><Radio size={23} strokeWidth={1.8} />{label ?? 'QSL Year'}</div>;
}

function smooth(value: number) {
  const x = Math.max(0, Math.min(1, value));
  return x * x * (3 - 2 * x);
}

// Sampling on a fixed screen grid keeps the dots aligned as the wave bends.
function paintSignal(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, dark: boolean) {
  const mix = smooth((p - .08) / .76);
  const pitch = Math.max(3, Math.round(w / 400));
  const spread = h * (.20 + mix * .085);
  const fade = smooth((p - .03) / .29);
  ctx.globalAlpha = (.58 + .42 * fade) * (dark ? .34 : .28);
  ctx.fillStyle = dark ? '#559dff' : '#2563db';
  for (let col = 0; col * pitch < w; col++) {
    const u = col * pitch / w;
    const a = u * 10;
    const start = .52 + .16 * Math.sin(a + .6) + .04 * Math.cos(a * 1.8);
    const crest = .48 + .19 * Math.sin(a * .85 + 2.2 * p) + .055 * Math.cos(2 * a - p);
    const mid = h * (start + (crest - start) * mix);
    const edge = smooth((Math.abs(u - .5) - .06) * 3.8);
    const gain = 1 - (1 - .12 * mix) * (1 - edge);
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
  const title = t('intro.canvas.narrow');

  useLayoutEffect(() => {
    const el = root.current!;
    const stage = el.parentElement!;
    const card = stage.querySelector<HTMLElement>('.source-card')!;
    const line = el.querySelector<HTMLElement>('.intro-line')!;
    const stickers = stage.querySelectorAll<HTMLElement>('.travel-sticker');
    const surface = canvas.current!;
    const ctx = surface.getContext('2d');
    let frame = 0;
    let last = -1;
    const draw = () => {
      frame = 0;
      const bounds = el.getBoundingClientRect();
      if (!bounds.height) return;
      const p = Math.max(0, Math.min(1, -bounds.top / bounds.height));
      const progress = reduced ? 0 : smooth(p);
      const start = line.getBoundingClientRect();
      const end = card.getBoundingClientRect();
      const arc = Math.sin(progress * Math.PI);
      const size = stickers[0].offsetWidth;
      stickers.forEach((sticker, index) => {
        const side = index ? 1 : -1;
        const x0 = (index ? start.right : start.left) + side * size * .72;
        const x1 = (index ? end.right : end.left) - side * 26;
        const x = x0 + (x1 - x0) * progress + side * arc * Math.min(100, bounds.width * .035);
        const y0 = start.top + start.height / 2;
        const y = y0 + (end.top - y0) * progress + side * arc * 24;
        const angle = side * (11 + arc * 25 + progress * 5);
        const scale = 1 + (Math.min(46 / size, .84) - 1) * progress;
        sticker.style.transform = `translate3d(${x - bounds.left}px,${y - bounds.top}px,0) translate(-50%,-50%) rotate(${angle}deg) scale(${scale})`;
      });
      if (p === last) return;
      last = p;
      el.style.setProperty('--exit', String(reduced ? 0 : smooth(p / .48)));
      stage.style.setProperty('--arrival', String(reduced ? 1 : smooth((p - .08) / .62)));
      if (ctx) {
        ctx.clearRect(0, 0, surface.width, surface.height);
        paintSignal(ctx, surface.clientWidth, surface.clientHeight, reduced ? 0 : p, dark);
      }
    };
    const update = () => { if (!frame) frame = requestAnimationFrame(draw); };
    const resize = new ResizeObserver(() => {
      const dpr = Math.min(2, devicePixelRatio);
      surface.width = Math.round(surface.clientWidth * dpr);
      surface.height = Math.round(surface.clientHeight * dpr);
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
      last = -1;
      update();
    });
    [surface, card, line, el].forEach(node => resize.observe(node));
    draw();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      resize.disconnect();
      window.removeEventListener('scroll', update);
      cancelAnimationFrame(frame);
    };
  }, [reduced, dark, title]);

  function begin() {
    const source = document.getElementById('sources');
    source?.focus({ preventScroll: true });
    source?.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
  }

  return (
    <>
      <div className="signal-layer" aria-hidden="true"><canvas ref={canvas} /></div>
      <section ref={root} className="radio-intro night-sky" aria-labelledby="intro-title">
        <div className="intro-copy">
          <h1 id="intro-title">
            <button type="button" onClick={begin} aria-label={t('intro.canvas.wide')}>
              {title.split('|').map(line => <span className="intro-line" key={line}>{line}</span>)}
            </button>
          </h1>
          <p>{t('intro.subtitle')}</p>
          <button type="button" className="intro-cta" onClick={begin}>{t('intro.start')}</button>
        </div>
        <button type="button" className="radio-start" aria-label={t('intro.scroll')} onClick={begin}>
          <ChevronDown size={24} strokeWidth={1.6} />
        </button>
      </section>
      <div className="sticker-track" aria-hidden="true">
        <span className="emoji-sticker travel-sticker">🗺️</span>
        <span className="emoji-sticker travel-sticker">📻</span>
      </div>
    </>
  );
}
