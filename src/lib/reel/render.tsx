import { drawCooBird } from '../cooBird';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { toCanvas } from 'html-to-image';
import { FlightStage, chapterMotion, flightGlobe } from '../../components/Journey';
import { ease, journeyFrames, propMotion, propRoute, unusualProps, spaceSteps } from '../journey';
import type { BadgeSet, YearStats } from '../types';
import { drawTravel } from '../travelArt';
import { drawPropPath, propPose } from '../propPath';
import { stepAt } from './story';
import { LANG_TAG, t } from '../../i18n';
import type { Lang } from '../../i18n';

const width = 1440,
  height = 810;
/** 每种传播方式在进入 / 离开时各预生成多少帧 */
const PROP_FRAMES = 17;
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
    const dotBoxes = Array.from(doc.querySelectorAll<HTMLElement>('.flight-links button'), (el) => ({
      box: el.querySelector('span')!.getBoundingClientRect(),
      // 这个导航点覆盖的停留点范围 [起, 止]；奇遇章的一个点覆盖开场到全部方式
      range: (el.dataset.steps ?? '0,0').split(',').map(Number) as [number, number],
    }));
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
    async function svg(selector: string, part?: string, vars?: Record<string, string>) {
      const clone = get(selector).cloneNode(true) as SVGSVGElement;
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.style.color = accent;
      clone.style.fontFamily = getComputedStyle(stage).fontFamily;
      // 插图的动作由这两个变量驱动；写在内联样式上，序列化后仍然成立
      for (const [key, value] of Object.entries(vars ?? {})) clone.style.setProperty(key, value);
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
    // 奇遇章里每种传播方式：动作由进度驱动，所以每种各预生成一组帧——
    // 进入（--in 0→1）与离开（--out 0→1）各 PROP_FRAMES 张，绘制时取最接近的一帧
    const framesOf = () =>
      Array.from({ length: PROP_FRAMES }, (_, i) => (i / (PROP_FRAMES - 1)).toFixed(3));
    const props: { enter: HTMLImageElement[]; leave: HTMLImageElement[]; box: DOMRect }[] = [];
    const slots = Array.from(doc.querySelectorAll<HTMLElement>('.flight-prop-slot'));
    for (const [k, slot] of slots.entries()) {
      slot.dataset.cap = String(k);
      const el = slot.querySelector('svg');
      if (!el) {
        // 纯球面特效无需缓存 SVG，仍保留对应的章节序号。
        props.push({ enter: [], leave: [], box: slot.getBoundingClientRect() });
        continue;
      }
      const pick = '[data-cap="' + k + '"] svg';
      const enter: HTMLImageElement[] = [], leave: HTMLImageElement[] = [];
      for (const v of framesOf()) {
        enter.push(await svg(pick, undefined, { '--in': String(ease(+v)), '--out': '0', '--phase': String(+v - 1) }));
        leave.push(await svg(pick, undefined, { '--in': '1', '--out': String(ease(+v)), '--phase': v }));
      }
      props.push({ enter, leave, box: el.getBoundingClientRect() });
    }
    get('.flight-visual').style.visibility = 'hidden';
    get('.flight-links').style.visibility = 'hidden';
    const backdrop = await toCanvas(stage, {
      pixelRatio: ratio,
      skipFonts: true,
      filter: (node) =>
        !node.classList?.contains('flight-chapter') &&
        !node.classList?.contains('flight-dial') &&
        !node.classList?.contains('sat-orbit') &&
        !node.classList?.contains('flight-moon') &&
        !node.classList?.contains('flight-prop-slot'),
    });
    return { box, ink, accent, layers, dotBoxes, hours, bands, satellite, moon, props, backdrop };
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
  const { box, ink, accent, layers, dotBoxes, hours, bands, satellite, moon, props, backdrop } = art;
  const hasBird = badges.all.some(b => b.id === 'coo');
  const modes = unusualProps(stats).list;
  const routes = modes.map(propRoute);
  const frames = journeyFrames(stats, dark);
  const { last, moon: moonStep, satellite: satStep, unusual: unusualStep } = spaceSteps(stats);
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
    const lunar = show(moonStep), sat = show(satStep);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.drawImage(backdrop, 0, 0, width, height);
    const { opacity, y } = chapterMotion(index - step);
    const { rect, image } = layers[index];
    c.globalAlpha = opacity;
    c.drawImage(image, rect.x, rect.y + y, rect.width, rect.height);
    c.fillStyle = ink;
    dotBoxes.forEach((dot, i) => {
      c.globalAlpha = index >= dot.range[0] && index <= dot.range[1] ? 1 : 0.2;
      c.beginPath();
      c.arc(dot.box.x + dot.box.width / 2, dot.box.y + dot.box.height / 2, dot.box.width / 2, 0, Math.PI * 2);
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
    const camera = frames(step);
    globe.update(camera);
    // 与 radio.css 里 .flight-earth 的平移量保持一致（相对视觉区宽度）
    c.drawImage(globeCanvas, -0.5 - 0.22 * lunar, -0.5 + 0.19 * lunar + camera.lift, 1, 1);
    drawTravel(c, stats, step, dark, box.width);
    if (hasBird && index === last) {
      c.save();
      c.globalAlpha = show(last);
      drawCooBird(c, seconds);
      c.restore();
    }
    c.save();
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
    // 每种传播方式的插图：与交互回顾同一条滚动曲线——进入时被画出来，离开时做完动作退场
    const frameAt = (frames: HTMLImageElement[], t: number) =>
      frames[Math.max(0, Math.min(frames.length - 1, Math.round(t * (frames.length - 1))))];
    props.forEach((prop, k) => {
      const { alpha } = propMotion(step, unusualStep, k);
      if (!alpha) return;
      const phase = step - unusualStep - 1 - k;
      const image = prop.enter.length ? (phase > 0 ? frameAt(prop.leave, phase) : frameAt(prop.enter, phase + 1)) : null;
      const route = routes[k];
      c.save();
      if (route) {
        c.translate(0, camera.lift);
        drawPropPath(c, modes[k].code, route, camera, phase, alpha, dark, box.width);
        if (!image) { c.restore(); return; }
        const pose = propPose(modes[k].code, route, camera, phase);
        c.globalAlpha = alpha * pose.visibility;
        c.translate(pose.x, pose.y);
        c.rotate(pose.rotation);
        c.scale(pose.scale, pose.scale);
        c.drawImage(image, -.3, -.0025 * pose.pivot, .6, .35);
      } else if (image) {
        c.globalAlpha = alpha;
        c.drawImage(image, (prop.box.x - box.x) / box.width - .5,
          (prop.box.y - box.y) / box.width - .5, prop.box.width / box.width, prop.box.height / box.width);
      }
      c.restore();
    });
    c.restore();
  };
  // The globe's embedded land texture is decoded after construction.
  await nextFrame();
  await nextFrame();
  signal.throwIfAborted();
  draw(0);
  return draw;
}
