/**
 * 把分享海报渲染成 PNG，供系统分享面板使用。
 *
 * 预览与分享图是同一张卡：这里克隆的就是屏幕上那张卡的 DOM，
 * 所以图里看到什么，屏幕上就是什么（二维码是已经烘进 DOM 的 <svg>）。
 *
 * 与预览共用同一套 html-to-image；同一张卡短时间内重复分享直接复用上一次的结果。
 */
import { POSTER_ASPECT, POSTER_WIDTH } from '../components/Poster';
import { qrMatrix } from './qrcode';

/** 导出像素密度：800 宽 → 1600 宽，1600×1000 */
const SCALE = 2;

const EXPORT_WIDTH = POSTER_WIDTH;
const EXPORT_HEIGHT = Math.round(POSTER_WIDTH * POSTER_ASPECT);

const cache = new Map<string, Promise<string>>();

/** 与卡片内联的配色保持一致 */
const lightVars: Record<string, string> = {
  '--share-bg': '#FFFFFF',
  '--share-fg': '#1D1D1F',
  '--share-border': 'rgb(0 0 0 / 0.06)',
  '--share-tile': '#F5F5F7',
  '--share-track': 'rgb(0 0 0 / 0.08)',
  '--share-rule': 'rgb(0 0 0 / 0.06)',
  '--share-chip-bg': 'rgb(0 122 255 / 0.1)',
  '--share-chip-fg': '#007AFF',
  '--share-bar': '#007AFF',
  '--sticker-edge': '#FFFFFF',
};

/** 这些类只是卡片内部的材质，导出前统一摊成内联颜色 */
const MATERIAL_CLASSES: Record<string, string> = {
  'share-tile': 'backgroundColor',
  'share-track': 'backgroundColor',
  'share-chip': 'backgroundColor',
  'share-bar': 'backgroundColor',
};

/**
 * 把卡片里每个元素「当前生效」的字色、关键底色与描边写成内联样式，并摘掉材质类名。
 *
 * 直接改屏幕上的卡片会让页面闪一下。所以这里对一份离屏克隆做同样的处理：
 * 原节点只读，克隆节点随便改，导出完连容器一起扔掉。
 */
function flatten(source: HTMLElement): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  const from = [source, ...source.querySelectorAll<HTMLElement>('*')];
  const to = [clone, ...clone.querySelectorAll<HTMLElement>('*')];
  for (let i = 0; i < from.length && i < to.length; i++) {
    const computed = getComputedStyle(from[i]);
    const el = to[i];
    el.style.color = computed.color;
    if ([...el.classList].some((c) => c in MATERIAL_CLASSES)) {
      el.style.backgroundColor = computed.backgroundColor;
    }
    if (el.classList.contains('share-rule')) el.style.borderColor = computed.borderColor;
    for (const cls of Object.keys(MATERIAL_CLASSES)) el.classList.remove(cls);
  }
  return clone;
}

/** 等页面字体就绪，避免第一张图里的呼号用上还没替换掉的字体 */
function fontsReady(): Promise<unknown> {
  if (typeof document === 'undefined' || !document.fonts) return Promise.resolve();
  return document.fonts.ready.catch(() => undefined);
}

/**
 * 等二维码真的出现在卡片里。
 *
 * 只 await 矩阵还不够：矩阵到达后还要经过一次 React 重渲染才会变成 <svg>，
 * 提前克隆就会把占位的白块画进图里。这里按帧等，最多 1 秒，超时就放弃。
 */
function qrReady(node: HTMLElement): Promise<void> {
  const has = () => Boolean(node.querySelector('svg[aria-label^="扫码打开"]'));
  if (has()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const started = performance.now();
    const tick = () => {
      if (has() || performance.now() - started > 1000) resolve();
      else requestAnimationFrame(tick);
    };
    void qrMatrix().then(() => requestAnimationFrame(tick));
  });
}

async function render(node: HTMLElement): Promise<string> {
  await Promise.all([fontsReady(), qrReady(node)]);
  const { toPng } = await import('html-to-image');

  // 离屏克隆：把当前生效的颜色摊成内联样式，再补一份配色变量。
  // 变量在内联样式里不继承，所以子节点里残留的 var() 要靠根上这份值兜住。
  const clone = flatten(node);
  clone.style.width = `${EXPORT_WIDTH}px`;
  clone.style.height = `${EXPORT_HEIGHT}px`;
  clone.style.maxWidth = 'none';
  for (const [name, value] of Object.entries(lightVars)) clone.style.setProperty(name, value);

  // 克隆必须真的排过版才能量尺寸，所以放进一个不可见的容器里
  const holder = document.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${EXPORT_WIDTH}px;pointer-events:none;`;
  holder.appendChild(clone);
  document.body.appendChild(holder);

  try {
    return await toPng(clone, {
      pixelRatio: SCALE,
      backgroundColor: lightVars['--share-bg'],
      width: EXPORT_WIDTH,
      height: EXPORT_HEIGHT,
      style: { transform: 'none', transition: 'none' } as Partial<CSSStyleDeclaration>,
    });
  } finally {
    holder.remove();
  }
}

function renderPoster(node: HTMLElement, key: string): Promise<string> {
  const hit = cache.get(key);
  if (hit) return hit;
  const job = render(node).then((src) => {
    cache.set(key, Promise.resolve(src));
    return src;
  });
  // 失败不缓存，允许重试
  job.catch(() => cache.delete(key));
  cache.set(key, job);
  return job;
}

/** 渲染成可直接交给 navigator.share 的文件；文件名即相册里看到的图片名 */
export async function renderShareFile(node: HTMLElement, filename: string): Promise<File> {
  // 文件名里带着呼号与年份，再加上卡片当前标记的长度，足以区分不同的卡
  const dataUrl = await renderPoster(node, `${filename}:${node.innerHTML.length}`);
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], filename, { type: 'image/png' });
}
