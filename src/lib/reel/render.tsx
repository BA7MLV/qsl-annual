import { drawCooBird } from '../cooBird';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { toCanvas } from 'html-to-image';
import { FlightStage, chapterMotion, flightGlobe } from '../../components/Journey';
import { ease, journeyFrames, spaceSteps } from '../journey';
import type { BadgeSet, YearStats } from '../types';
import { stepAt } from './story';
import { LANG_TAG, t } from '../../i18n';
import type { Lang } from '../../i18n';

const width = 1440,
  height = 810;
const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

// A real 16:9 viewport keeps the desktop vw/svh rules even on portrait phones.
async function layout(stats: YearStats, badges: BadgeSet, dark: boolean, ratio: number, signal: AbortSignal, lang: Lang) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.inert = true;
  frame.style.cssText =
    'position:fixed;left:-20000px;top:0;pointer-events:none;border:0;width:' +
    width +
    'px;height:' +
    height +
    'px';
  document.body.append(frame);
  const doc = frame.contentDocument!;
  const root = createRoot(doc.body.appendChild(doc.createElement('div')));
  try {
    doc.documentElement.classList.toggle('dark', dark);
    const style = doc.createElement('style');
    style.textContent =
      Array.from(document.styleSheets, (sheet) => {
        try {
          return Array.from(sheet.cssRules, (r) => r.cssText).join('\n');
        } catch {
          return '';
        }
      }).join('\n') +
      '\nhtml,body{overflow:hidden} #skip-story,.flight-next,.flight-finish {visibility:hidden}';
    doc.head.append(style);
    // 视频里的章节文字跟随当前语言；iframe 是独立文档，先把 <html lang> 设好
    doc.documentElement.lang = LANG_TAG[lang] ?? lang;
    flushSync(() => root.render(<FlightStage stats={stats} badges={badges} lang={lang} />));
    await doc.fonts.ready;
    await nextFrame();
    signal.throwIfAborted();
    const get = (selector: string) => doc.querySelector<HTMLElement>(selector)!;
    const stage = get('.flight-stage');
    const box = get('.flight-visual').getBoundingClientRect();
    const ink = getComputedStyle(stage).color;
    const accent = getComputedStyle(get('.flight-dial')).color;
    const articles = Array.from(doc.querySelectorAll<HTMLElement>('.flight-chapter'));
    const dotBoxes = Array.from(doc.querySelectorAll('.flight-links span'), (el) =>
      el.getBoundingClientRect(),
    );
    const capture = (el: HTMLElement) =>
      toCanvas(el, { pixelRatio: ratio, skipFonts: true, cacheBust: false });
    const layers = [];
    for (const article of articles) {
      signal.throwIfAborted();
      article.setAttribute('aria-hidden', 'false');
      const rect = article.getBoundingClientRect();
      const image = await capture(article);
      layers.push({ rect, image });
      article.setAttribute('aria-hidden', 'true');
    }
    const moon = doc.querySelector<HTMLCanvasElement>('.flight-moon');
    // Serialize our own SVG artwork separately so all rotations stay smooth.
    async function svg(selector: string, part?: string) {
      const clone = get(selector).cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.style.color = accent;
      clone.style.fontFamily = getComputedStyle(stage).fontFamily;
      if (part) clone.querySelector(part)?.remove();
      const image = new Image();
      image.src =
        'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(new XMLSerializer().serializeToString(clone));
      await image.decode();
      return image;
    }
    const hours = await svg('.flight-dial', '.flight-bands');
    const bands = await svg('.flight-dial', '.flight-hours');
    const satellite = stats.satellites.count ? await svg('.flight-satellite svg') : null;
    get('.flight-visual').style.visibility = 'hidden';
    get('.flight-links').style.visibility = 'hidden';
    const backdrop = await toCanvas(stage, {
      pixelRatio: ratio,
      skipFonts: true,
      filter: (node) =>
        !node.classList?.contains('flight-chapter') &&
        !node.classList?.contains('flight-dial') &&
        !node.classList?.contains('sat-orbit') &&
        !node.classList?.contains('flight-moon'),
    });
    return { box, ink, accent, layers, dotBoxes, hours, bands, satellite, moon, backdrop };
  } finally {
    root.unmount();
    frame.remove();
  }
}

export async function createRenderer(
  canvas: HTMLCanvasElement,
  stats: YearStats,
  badges: BadgeSet,
  dark: boolean,
  signal: AbortSignal,
  lang: Lang = 'zh',
) {
  const c = canvas.getContext('2d', { alpha: false });
  if (!c) throw new Error(t(lang, 'reel.error.canvas'));
  const ratio = canvas.width / width;
  await nextFrame();
  signal.throwIfAborted();
  const art = await layout(stats, badges, dark, ratio, signal, lang);
  signal.throwIfAborted();
  const { box, ink, accent, layers, dotBoxes, hours, bands, satellite, moon, backdrop } = art;
  const hasBird = badges.all.some(b => b.id === 'coo');
  const frames = journeyFrames(stats, dark);
  const { last, moon: moonStep, satellite: satStep } = spaceSteps(stats);
  const globeCanvas = document.createElement('canvas');
  document.createElement('div').append(globeCanvas);
  const opts = { alpha: true, antialias: true, depth: false };
  const context = globeCanvas.getContext('webgl2', opts) || globeCanvas.getContext('webgl', opts);
  if (!context || !('isContextLost' in context))
    throw new Error(t(lang, 'reel.error.webgl'));
  const globe = flightGlobe(globeCanvas, frames(0), dark, Math.round(box.width), ratio);
  signal.addEventListener('abort', () => globe.destroy(), { once: true });
  const draw = (seconds: number) => {
    if (context.isContextLost()) throw new Error(t(lang, 'reel.error.cutoff'));
    const step = stepAt(seconds, last);
    const index = Math.round(step);
    const show = (i: number) => ease(1 - Math.abs(step - i));
    const lunar = show(moonStep),
      sat = show(satStep);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.drawImage(backdrop, 0, 0, width, height);
    const { opacity, y } = chapterMotion(index - step);
    const { rect, image } = layers[index];
    c.globalAlpha = opacity;
    c.drawImage(image, rect.x, rect.y + y, rect.width, rect.height);
    c.fillStyle = ink;
    dotBoxes.forEach((dot, i) => {
      c.globalAlpha = index === i ? 1 : 0.2;
      c.beginPath();
      c.arc(dot.x + dot.width / 2, dot.y + dot.height / 2, dot.width / 2, 0, Math.PI * 2);
      c.fill();
    });
    c.globalAlpha = 1;
    c.save();
    c.translate(box.x + box.width / 2, box.y + box.height / 2);
    c.scale(box.width, box.width);
    function dial(img: HTMLImageElement, alpha: number, angle: number, scale: number) {
      if (!alpha) return;
      c!.save();
      c!.globalAlpha = alpha;
      c!.rotate(angle);
      c!.scale(scale, scale);
      c!.drawImage(img, -0.5, -0.5, 1, 1);
      c!.restore();
    }
    dial(hours, show(1), 0, 0.74 + 0.26 * show(1));
    dial(bands, show(2), ((show(2) - 1) * 65 * Math.PI) / 180, 1);
    globe.update(frames(step));
    c.drawImage(globeCanvas, -0.5 - 0.22 * lunar, -0.5 + 0.19 * lunar, 1, 1);
    if (hasBird && index === last) {
      c.save();
      c.globalAlpha = show(last);
      drawCooBird(c, seconds);
      c.restore();
    }
    if (satellite && sat) {
      c.globalAlpha = sat;
      c.rotate((((step - satStep) * 110 + 34) * Math.PI) / 180);
      c.lineWidth = 1 / box.width;
      c.strokeStyle = accent;
      c.globalAlpha = sat * 0.38;
      c.beginPath();
      c.arc(0, 0, 0.4, 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = sat;
      const w = 0.8 * 0.38,
        h = (w * 140) / 240;
      c.drawImage(satellite, -w / 2, -0.4 - h / 2, w, h);
    }
    if (moon && lunar) {
      c.globalAlpha = lunar;
      c.strokeStyle = accent;
      c.lineWidth = 0.004;
      const length = (Math.hypot(150, 107) + Math.hypot(120, 144)) / 400;
      c.setLineDash([length]);
      c.lineDashOffset = length * (1 - ease((step - moonStep + 0.55) * 1.55));
      c.beginPath();
      c.moveTo(-83 / 400, 53 / 400);
      c.lineTo(67 / 400, -54 / 400);
      c.lineTo(-53 / 400, 90 / 400);
      c.stroke();
      c.translate(0.24 + 0.38 * 0.65 * (1 - lunar), -0.23 - 0.38 * 0.38 * (1 - lunar));
      c.rotate(((1 - lunar) * 35 * Math.PI) / 180);
      c.drawImage(moon, -0.19, -0.19, 0.38, 0.38);
    }
    c.restore();
  };
  // The globe's embedded land texture is decoded after construction.
  await nextFrame();
  await nextFrame();
  signal.throwIfAborted();
  draw(0);
  return draw;
}
