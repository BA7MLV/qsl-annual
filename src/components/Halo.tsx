import { useEffect, useRef } from 'react';
import { onHalo } from '../lib/halo';

/**
 * 「进入 Bento」那一帧的冲击波光晕。
 *
 * 怎么画的 —— 390 / 768 / 1280 / 1440 都实测过帧率：
 * - 颜色环：一块盖在内容区上的 canvas，径向渐变 56 个色标逐帧重算。
 *   分辨率取 0.5×：这是柔光，放大看不出来；取 2× 时 1280 只剩 21fps。
 * - 弯曲：不截屏。把一张位移图喂给 SVG feDisplacementMap、直接挂到活着的
 *   <main> 上，由浏览器自己采样。位移为零时整屏与原来逐像素一致
 *   （实测 mean 0.000 / max 0），所以不会让文字发虚。
 * - 色散：落在光自己身上（R/G/B 各按 1.08 / 1 / 0.92 读环的位置，一次填完），
 *   文字一个像素都不碰。页面级 R/B 分离要三次全页位移，1280 掉到 21fps，不做。
 * - 边缘折射：烘进同一张位移图，最后 60px 往里拉最多 22px。
 * - 静止时零残留：canvas、svg、filter 全部移除。
 *
 * 位移图按「半径」切片缓存：每片 4ms 左右，播放时只换 href、不再重算，
 * 1280 / 1440 也能满帧。视图切换本来就要等约 300–700ms 的平滑滚动，
 * 这些切片就在那段时间里提前做出来。
 */

const DURATION = 1000;
const RING_W = 110;
/** 环扫过整个视口用掉的比例：之后只剩尾部余晖淡出 */
const SWEEP = 0.72;
/**
 * 环的径向剖面（CSS px，全部按屏幕像素思考）。
 *
 * Aurora 的四条环并排，最外一条是前沿：蓝 → 紫 → 粉 → 橙。
 * - STRAND_GAP  四条环的间距：够看出分色，又不至于散成四条彩虹
 * - RIM_PX      单条环的 sigma（一条 ~10px 的亮线）
 * - STRAND_FALL 往里每条环暗多少
 * - OUT_PX      最外一条外侧的衰减
 *
 * 早先这里是一条 ~260px 的高斯，实测是一层雾、看不到环；收成一条
 * ~30px 的带、里面再分开四条，才读得出「一圈在扫」。
 */
const STRAND_GAP = 6;
const RIM_PX = 5;
const STRAND_FALL = 0.16;
const OUT_PX = 8;
const STRAND_IN_N = 3;
/**
 * 配色沿半径的模糊量。比 STRAND_GAP 宽一截：每条环的颜色会渗到邻居身上，
 * 四条合起来才读成一条蓝→紫→粉→橙的带；等于环距时又碎成四条彩虹。
 */
const HUE_SIGMA = STRAND_GAP * 2.2;
/** 色散：R / B 相对 G 读环的偏移（CSS px） */
const FRINGE_PX = 2.5;
/**
 * 浅色主题下把环的颜色往白里掺这么多。
 * 纸面上的光不是一道彩虹：颜色只负责「一丝」，亮度靠下面那层白芯。
 */
const WHITEN = 0.4;
/** 白芯：一条更窄的纯白高光，光感全在这里 */
const CORE_SIGMA = 3;
const CORE_ADD = 0.6;
const CORE_DARK = 0.45;
/** 峰值 alpha */
const GLOW_TINT = 0.3;
const GLOW_ADD = 0.14;
const GLOW_DARK = 0.5;
/** 顶栏占的高度（与 main 的 pt-16 一致）：光晕到这里收成一条直边 */
const TOOLBAR = 64;

/** 四环的位置：0 = 前沿，往内依次 -gap、-2gap、-3gap */
const STRAND_AT = [0, -STRAND_GAP, -STRAND_GAP * 2, -STRAND_GAP * 3];
/** 整条带的内边界：留出一段余量，让最内一条的颜色在渐变边界前落到 0 */
const BAND_IN_PX = -STRAND_GAP * STRAND_IN_N - STRAND_GAP * 2.4;

/** 位移图里 1 个单位代表多少像素位移 */
const MAP_MAX = 30;
/** feDisplacementMap：offset = scale × (m/255 − 0.5) */
const MAP_SCALE = 2.008 * MAP_MAX;
/** 位移图的采样格（CSS px）。实测 8px 与 1px 编出来的边完全一样。 */
const GRID = 8;
/**
 * 位移峰值的像素数。
 *
 * 原方案想给到 7px，但 8 位位移图每级只有 0.066px，相邻格的位移差到
 * 0.3px 以上时，卡片的直边会被啃成一段段梯级（实测很清楚）。把幅度降到
 * 3.2px、分布拉宽，格间落差落到亚像素级，边就重新直了 —— 弯得并不比
 * 原来少，因为宽分布推的是更大一片。
 */
const BEND_PX = 3.2;
/** 位移随半径的分布宽度（环宽倍数） */
const BEND_SPREAD = 2.4;
/** 相邻两片位移图的半径差：环在 20px 内移动看不出来 */
const MAP_STEP = 20;
/** 预热时每帧最多占主线程多久 */
const PREFILL_BUDGET = 5;
/** 玻璃斜面：最后 60px 内往里读，最多 22px */
const EDGE = 60;
const EDGE_PULL = 22;
/** 框边：最后这一圈淡到 0，边保持平直 */
const EDGE_FADE = 56;
/** 圆心在可见区底边下方多少。0 = 就是内容区底边中点（选定方案）。 */
const BELOW = 0;
/** 起始半径：从底边中点一个小圆点开始长开 */
const START_R = 48;

/** Aurora：由外（前沿）到内 = 蓝 → 紫 → 粉 → 橙 */
const AURORA_LIGHT = [
  [110, 150, 255],
  [180, 130, 255],
  [255, 130, 190],
  [255, 180, 120],
];
const AURORA_DARK = [
  [80, 140, 255],
  [160, 110, 255],
  [255, 110, 180],
  [255, 190, 140],
];

const NS = 'http://www.w3.org/2000/svg';
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * 弯曲要不要做。
 *
 * filter 引用的 SVG 滤镜在 Chromium 上实测满帧；别的引擎上没法在这里验证，
 * 而一次错误的滤镜有可能把整块内容滤没（实测：滤镜区域一收窄，区域外的
 * 页面会直接消失）。所以只在能确认的引擎上弯，其余只放光。
 */
function canBend() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } };
  const brands = ua.userAgentData?.brands;
  if (brands) return brands.some((b) => /Chromium|Google Chrome|Microsoft Edge/i.test(b.brand));
  // 没有 UA-CH 的老 Chromium / 内嵌 WebView：退回 UA 判断
  return /Chrome\/\d+/.test(navigator.userAgent) && !/Firefox|FxiOS|Safari\/(?!.*Chrome)/i.test(navigator.userAgent);
}

/**
 * 半径随进度。
 *
 * 原方案用的是 2^-9 那条曲线，实测在 1000ms 里前 190ms 就把整屏淹掉了
 * （半径已经到视口顶部），看起来不是「一圈扫过」而是一次闪光。改成
 * 匀速偏 ease-out：起手不慢，但整段都能看见环在走。到 SWEEP 时环已经
 * 扫出视口，剩下的时间是尾部余晖在淡。
 */
function radiusAt(p: number, r0: number, r1: number) {
  const q = Math.min(1, p / SWEEP);
  // 0.35 的加速段，其余匀速
  const k = 0.35 * q + 0.65 * (1 - Math.pow(1 - q, 1.6));
  return r0 + (r1 - r0) * k;
}

/** 上式的反函数：某个半径对应走到第几成 */
function progressAt(radius: number, r0: number, r1: number) {
  const t = (radius - r0) / Math.max(1e-6, r1 - r0);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  // 二分：这式子不解析，但一张图上做几十次足够
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    const k = 0.35 * m + 0.65 * (1 - Math.pow(1 - m, 1.6));
    if (k < t) lo = m;
    else hi = m;
  }
  return ((lo + hi) / 2) * SWEEP;
}

/**
 * 强度随进度：3% 内起满，扫过期间保持，尾部 35% 淡出。
 * 环走完视口时还看得见，最后只剩余晖散掉。
 */
function strengthAt(p: number) {
  const rise = Math.min(1, p / 0.03);
  const fade = p <= 0.5 ? 1 : 1 - Math.pow((p - 0.5) / 0.5, 2.4);
  return rise * Math.max(0, fade);
}

type Run = {
  /** 页面停稳了：开始播 */
  start: () => void;
  cancel: () => void;
};

export function Halo() {
  const current = useRef<Run | null>(null);

  useEffect(() => {
    const off = onHalo(() => {
      // 上一轮没跑完就再来一次：从头开始
      current.current?.cancel();
      current.current = null;

      let cancelled = false;
      let settleRaf = 0;
      let run: Run | null = null;
      let pending = false;

      /*
       * 视图切换会把页面平滑滚回顶部（1280 上实测约 680ms）。光晕等它停稳
       * 再播，那一帧才真的是「报告落定」。位移图不依赖滚动位置，趁这段
       * 时间先做出来。
       */
      let moved = false;
      let lastScroll = 0;
      function onScroll() {
        moved = true;
        lastScroll = performance.now();
      }
      window.addEventListener('scroll', onScroll, { passive: true });

      const t0 = performance.now();
      const settle = () => {
        const now = performance.now();
        const still = moved ? now - lastScroll > 90 : now - t0 > 160;
        if (still || now - t0 > 1400) {
          window.removeEventListener('scroll', onScroll);
          if (run) run.start();
          else pending = true;
          return;
        }
        settleRaf = requestAnimationFrame(settle);
      };
      settleRaf = requestAnimationFrame(settle);

      const cancel = () => {
        cancelled = true;
        window.removeEventListener('scroll', onScroll);
        cancelAnimationFrame(settleRaf);
        run?.cancel();
        run = null;
      };
      current.current = { start: () => {}, cancel };

      // 等新页面落到 DOM 里再量（点击那一帧 main 装的还是引导页）
      requestAnimationFrame(() => {
        if (cancelled) return;
        requestAnimationFrame(() => {
          if (cancelled) return;
          run = createRun();
          current.current = { start: () => run?.start(), cancel };
          if (pending) run?.start();
        });
      });
    });

    return () => {
      off();
      current.current?.cancel();
      current.current = null;
    };
  }, []);

  return null;
}

function createRun(): Run | null {
  const main = document.querySelector('main');
  if (!main) return null;

  const rect = main.getBoundingClientRect();
  const W = Math.round(rect.width);
  const H = main.offsetHeight;
  if (W < 1 || H < 1) return null;

  /*
   * 几何按「已经滚到顶部」来算：视图切换的收尾就是滚到 0，而滚动途中量
   * rect 会拿到一半的位置。用文档坐标换算，量的时候滚到哪儿都不影响。
   */
  const boxLeft = Math.round(rect.left);
  const boxTop = Math.round(rect.top + window.scrollY);
  const areaTop = Math.max(0, TOOLBAR - boxTop);
  const areaBottom = Math.min(H, window.innerHeight - boxTop);
  const areaH = areaBottom - areaTop;
  if (areaH < 80) return null;

  const cx = W / 2;
  const cy = areaBottom + BELOW;
  const R0 = START_R;
  // 终点越过最远的角。写死 650+800 在更高的内容区上会停在半途。
  const R1 = Math.hypot(cx, cy - areaTop) + 60;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bend = !reduced && canBend();

  /* ---------------- 光晕 canvas ---------------- */

  const scale = 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(W * scale));
  canvas.height = Math.max(1, Math.round(areaH * scale));
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = [
    'position:fixed',
    `left:${boxLeft}px`,
    `top:${boxTop + areaTop}px`,
    `width:${W}px`,
    `height:${areaH}px`,
    'pointer-events:none',
    'z-index:30', // 顶栏 40、sheet 50：光晕永远压在它们下面
    'border-radius:12px',
    'opacity:0',
    /*
     * 内容区的边就是光能到的边：上边是顶栏下沿，左右是 max-w-6xl 的边界。
     * 不淡出去的话，光会在这些地方切出一条直线，看起来像贴了一个矩形灯片。
     * 四处都留一段渐隐，光就变成「从内容背后透出来」。
     */
    'mask-image:linear-gradient(to bottom, transparent 0, #000 88px), linear-gradient(to right, transparent 0, #000 56px, #000 calc(100% - 56px), transparent)',
    '-webkit-mask-image:linear-gradient(to bottom, transparent 0, #000 88px), linear-gradient(to right, transparent 0, #000 56px, #000 calc(100% - 56px), transparent)',
    'mask-composite:intersect',
    '-webkit-mask-composite:source-in',
  ].join(';');
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return null;
  }

  /* ---------------- 弯曲（活 DOM，不截图） ---------------- */

  const fid = `halo-bend-${Math.random().toString(36).slice(2, 8)}`;
  const prevFilter = main.style.filter;
  let svg: SVGSVGElement | null = null;
  let feImage: SVGFEImageElement | null = null;
  let mapCanvas: HTMLCanvasElement | null = null;
  let mapCtx: CanvasRenderingContext2D | null = null;
  let mapData: ImageData | null = null;
  /** 切片：半径 → 位移图的 dataURL */
  const slices = new Map<number, string>();
  const sliceCount = Math.max(8, Math.ceil((R1 - R0) / MAP_STEP));
  const sliceRadius = (i: number) => R0 + ((R1 - R0) * i) / sliceCount;

  if (bend) {
    const mc = document.createElement('canvas');
    mc.width = Math.max(1, Math.ceil(W / GRID));
    mc.height = Math.max(1, Math.ceil(H / GRID));
    const c2 = mc.getContext('2d');
    if (c2) {
      mapCanvas = mc;
      mapCtx = c2;
      mapData = c2.createImageData(mc.width, mc.height);
      const d = mapData.data;
      // 整张先填成「不位移」：逐帧只改可见那几行，其余永远是平的
      for (let i = 0; i < d.length; i += 4) {
        d[i] = 128;
        d[i + 1] = 128;
        d[i + 2] = 128;
        d[i + 3] = 255;
      }
      c2.putImageData(mapData, 0, 0);

      svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden';

      const filter = document.createElementNS(NS, 'filter');
      filter.setAttribute('id', fid);
      filter.setAttribute('filterUnits', 'userSpaceOnUse');
      filter.setAttribute('color-interpolation-filters', 'sRGB');
      // 区域必须罩住整个 main：一收窄，区域外的页面会整块消失
      filter.setAttribute('x', '-4');
      filter.setAttribute('y', '-4');
      filter.setAttribute('width', String(W + 8));
      filter.setAttribute('height', String(H + 8));

      feImage = document.createElementNS(NS, 'feImage');
      feImage.setAttribute('x', '0');
      feImage.setAttribute('y', '0');
      feImage.setAttribute('width', String(W));
      feImage.setAttribute('height', String(H));
      feImage.setAttribute('preserveAspectRatio', 'none');
      feImage.setAttribute('result', 'map');

      const disp = document.createElementNS(NS, 'feDisplacementMap');
      disp.setAttribute('in', 'SourceGraphic');
      disp.setAttribute('in2', 'map');
      disp.setAttribute('scale', String(MAP_SCALE));
      disp.setAttribute('xChannelSelector', 'R');
      disp.setAttribute('yChannelSelector', 'G');

      filter.append(feImage, disp);
      const defs = document.createElementNS(NS, 'defs');
      defs.appendChild(filter);
      svg.appendChild(defs);
      document.body.appendChild(svg);
    }
  }

  /**
   * 第 i 片位移图：径向推 + 玻璃斜面，框边淡掉。
   * 做好就留在表里，播放时同一片可以反复引用。
   */
  function mapFor(i: number): string {
    const hit = slices.get(i);
    if (hit) return hit;
    if (!mapCtx || !mapData || !mapCanvas) return '';

    const radius = sliceRadius(i);
    const strength = strengthAt(progressAt(radius, R0, R1));
    const mw = mapCanvas.width;
    const mh = mapCanvas.height;
    const d = mapData.data;
    const j0 = Math.max(0, Math.floor(areaTop / GRID));
    const j1 = Math.min(mh, Math.ceil(areaBottom / GRID));
    const cellH = H / mh;
    const cellW = W / mw;

    for (let j = j0; j < j1; j++) {
      const y = (j + 0.5) * cellH;
      const dSide = Math.min(y - areaTop, areaBottom - y);
      for (let k = 0; k < mw; k++) {
        const x = (k + 0.5) * cellW;
        const dEdge = Math.min(x, W - x, dSide);
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy) || 1e-6;
        const z = (dist - radius) / (RING_W * BEND_SPREAD);
        const push = BEND_PX * 2.33 * z * Math.exp(-z * z) * strength;
        let ox = (dx / dist) * push;
        let oy = (dy / dist) * push;

        // 玻璃斜面：左右两边，以及（内容比视口短时的）真页面底边
        if (dEdge > 0 && dEdge < EDGE) {
          const amt = EDGE_PULL * Math.pow(1 - dEdge / EDGE, 2) * strength;
          let ix = 0;
          let iy = 0;
          if (x < EDGE) ix = 1;
          else if (W - x < EDGE) ix = -1;
          if (areaBottom - y < EDGE && H - areaBottom < 1) iy = -1;
          const il = Math.hypot(ix, iy) || 1;
          ox += (ix / il) * amt;
          oy += (iy / il) * amt;
        }

        // 框边淡到 0：上边压在顶栏下、下边是屏幕边，都是一条直线
        const fade = clamp01(dEdge / EDGE_FADE);
        const o = (j * mw + k) * 4;
        d[o] = 128 + 126 * (ox / MAP_MAX) * fade;
        d[o + 1] = 128 + 126 * (oy / MAP_MAX) * fade;
      }
    }
    mapCtx.putImageData(mapData, 0, 0);
    const url = mapCanvas.toDataURL('image/png');
    slices.set(i, url);
    return url;
  }

  /** 趁等滚动把切片按顺序做出来，每帧最多占 PREFILL_BUDGET 毫秒 */
  let prefillRaf = 0;
  let prefillNext = 0;
  function prefill() {
    prefillRaf = 0;
    const t0 = performance.now();
    while (prefillNext < sliceCount) {
      const i = prefillNext;
      // 强度已经淡到看不见的尾巴不必再算
      if (strengthAt(progressAt(sliceRadius(i), R0, R1)) < 0.02 && i > 1) {
        prefillNext = sliceCount;
        return;
      }
      mapFor(i);
      prefillNext++;
      if (performance.now() - t0 > PREFILL_BUDGET) break;
    }
    if (prefillNext < sliceCount) prefillRaf = requestAnimationFrame(prefill);
  }
  if (bend && mapCanvas) prefillRaf = requestAnimationFrame(prefill);

  /* ---------------- 着色 ---------------- */

  const stops: { r: number; g: number; b: number; a: number; pos: number }[] = [];

  /**
   * 环的径向剖面：四条 Aurora 环并排（最外一条是前沿），往里依次暗一点。
   * x 的单位是 CSS px，负数是已经扫过的地方。
   *
   * 早先这里是一条 ~260px 的高斯，实测是一层雾；收成 ~30px 的带、里面
   * 再分开四条，才读得出「一圈在扫」。
   */
  function shape(x: number) {
    let band = 0;
    for (let i = 0; i < 4; i++) {
      const w = Math.exp(-Math.pow((x - STRAND_AT[i]) / RIM_PX, 2)) * (1 - i * STRAND_FALL);
      if (w > band) band = w;
    }
    if (x > 0) band *= Math.exp(-Math.pow(x / OUT_PX, 2));
    // 最内一条再往里平滑收口，避免渐变内边界切出一道硬弧
    const inner = x - STRAND_AT[3];
    if (inner < 0) band *= Math.exp(-Math.pow(inner / (STRAND_GAP * 0.7), 2));
    return clamp01(band);
  }

  /**
   * 四条环各拿一个 Aurora 色：前沿偏冷、往里走到橙。
   * 色散落在这里 —— R/G/B 各自读偏一点点环位置，边界就差出一丝彩边。
   * 浅色纸面上光不是一道彩虹，所以颜色往白里掺一部分。
   */
  function ringColor(x: number, dark: number) {
    let wsum = 0;
    let cr = 0;
    let cg = 0;
    let cb = 0;
    for (let i = 0; i < 4; i++) {
      const w = Math.exp(-Math.pow((x - STRAND_AT[i]) / HUE_SIGMA, 2));
      if (w < 1e-6) continue;
      const a = AURORA_LIGHT[i];
      const b = AURORA_DARK[i];
      const mix = WHITEN * (1 - dark);
      wsum += w;
      cr += (a[0] + (b[0] - a[0]) * dark + (255 - a[0]) * mix) * w;
      cg += (a[1] + (b[1] - a[1]) * dark + (255 - a[1]) * mix) * w;
      cb += (a[2] + (b[2] - a[2]) * dark + (255 - a[2]) * mix) * w;
    }
    const inv = wsum > 1e-6 ? 1 / wsum : 0;
    return [cr * inv, cg * inv, cb * inv] as const;
  }

  /**
   * 一次填充完成：一个径向渐变，alpha 走 shape()，颜色走 ringColor()。
   * 色散不额外加 pass：R 读外侧一点、B 读内侧一点，彩边只有两三个像素。
   */
  function buildStops(radius: number, alpha: number, dark: number, split: boolean) {
    const x0 = BAND_IN_PX;
    const x1 = OUT_PX * 3;
    const r0 = Math.max(0, radius + x0);
    const r1 = radius + x1;
    const range = Math.max(1, r1 - r0);
    const N = 128;
    stops.length = 0;

    for (let s = 0; s <= N; s++) {
      const x = x0 + ((x1 - x0) * s) / N;
      const cR = ringColor(split ? x + FRINGE_PX : x, dark);
      const cG = ringColor(x, dark);
      const cB = ringColor(split ? x - FRINGE_PX : x, dark);
      stops.push({
        r: cR[0],
        g: cG[1],
        b: cB[2],
        a: clamp01(alpha * shape(x)),
        pos: clamp01((radius + x - r0) / range),
      });
    }
    return { r0, r1 };
  }

  /**
   * 白芯：一条比彩带更窄的纯白高光。光感全在这条线 —— 只有颜色没有
   * 亮度的带子看上去是彩虹，不像「光」。
   */
  function whiteStops(radius: number, alpha: number) {
    const x0 = -CORE_SIGMA * 3;
    const x1 = CORE_SIGMA * 2.4;
    const r0 = Math.max(0, radius + x0);
    const r1 = radius + x1;
    const range = Math.max(1, r1 - r0);
    const N = 48;
    stops.length = 0;
    for (let s = 0; s <= N; s++) {
      const x = x0 + ((x1 - x0) * s) / N;
      const fall = Math.exp(-Math.pow(x / CORE_SIGMA, 2));
      stops.push({ r: 255, g: 255, b: 255, a: clamp01(alpha * fall), pos: clamp01((radius + x - r0) / range) });
    }
    return { r0, r1 };
  }

  function layer(radius: number, alpha: number, dark: number, split: boolean, mode: 'tint' | 'add') {
    if (alpha <= 0.0004) return;
    const { r0, r1 } = buildStops(radius, alpha, dark, split);
    const cyc = (cy - areaTop) * scale;
    const grad = ctx!.createRadialGradient(
      cx * scale,
      cyc,
      r0 * scale,
      cx * scale,
      cyc,
      Math.max(r0 + 1, r1) * scale,
    );
    for (const s of stops) {
      grad.addColorStop(s.pos, `rgba(${s.r | 0},${s.g | 0},${s.b | 0},${s.a.toFixed(4)})`);
    }
    ctx!.globalCompositeOperation = mode === 'add' ? 'lighter' : 'source-over';
    ctx!.fillStyle = grad;
    ctx!.fillRect(0, 0, canvas.width, canvas.height);
    ctx!.globalCompositeOperation = 'source-over';
  }

  /** 白芯这一层：永远是加光，深浅色都是 */
  function coreLayer(radius: number, alpha: number) {
    if (alpha <= 0.0004) return;
    const { r0, r1 } = whiteStops(radius, alpha);
    const cyc = (cy - areaTop) * scale;
    const grad = ctx!.createRadialGradient(
      cx * scale,
      cyc,
      r0 * scale,
      cx * scale,
      cyc,
      Math.max(r0 + 1, r1) * scale,
    );
    for (const s of stops) {
      grad.addColorStop(s.pos, `rgba(${s.r},${s.g},${s.b},${s.a.toFixed(4)})`);
    }
    ctx!.globalCompositeOperation = 'lighter';
    ctx!.fillStyle = grad;
    ctx!.fillRect(0, 0, canvas.width, canvas.height);
    ctx!.globalCompositeOperation = 'source-over';
  }

  /**
   * 一帧的光。
   *
   * 三层：色带（浅色先染色再补光 / 深色只加光）+ 一条纯白芯。
   * 白芯是「光」的来源；只有色带的话在浅色纸面上会读成一道彩虹。
   * 深色整块 canvas 再用 screen 叠上去 —— 白字只会被照亮，不会泛紫。
   * dark ∈ [0,1]：切主题时按比例交叉淡，不切一刀。
   */
  function paintGlow(radius: number, strength: number, dark: number, split: boolean) {
    ctx!.clearRect(0, 0, canvas.width, canvas.height);
    canvas.style.mixBlendMode = dark > 0.5 ? 'screen' : 'normal';
    const tint = GLOW_TINT * strength * (1 - dark);
    const add = GLOW_ADD * strength * (1 - dark) + GLOW_DARK * strength * dark;
    layer(radius, tint, dark, split, 'tint');
    layer(radius, add, dark, split, 'add');
    coreLayer(radius, (CORE_ADD * (1 - dark) + CORE_DARK * dark) * strength);
  }

  /** 换到离当前半径最近的那片位移图 */
  function showMap(radius: number) {
    if (!feImage) return;
    const i = Math.min(sliceCount, Math.max(0, Math.round(((radius - R0) / Math.max(1e-6, R1 - R0)) * sliceCount)));
    const url = mapFor(i);
    if (url && feImage.getAttribute('href') !== url) feImage.setAttribute('href', url);
  }

  /* ---------------- 跑 ---------------- */

  let raf = 0;
  let cancelled = false;
  let started = false;
  let dark = document.documentElement.classList.contains('dark') ? 1 : 0;
  let start = 0;
  let last = 0;

  const cleanup = () => {
    if (cancelled) return;
    cancelled = true;
    if (raf) cancelAnimationFrame(raf);
    if (prefillRaf) cancelAnimationFrame(prefillRaf);
    canvas.remove();
    if (svg) svg.remove();
    main.style.filter = prevFilter;
  };

  const tick = (now: number) => {
    if (cancelled) return;
    const dt = last ? now - last : 16;
    last = now;

    // 深浅切换跟着页面一起交叉淡（300ms，与 body 的过渡同长）
    const want = document.documentElement.classList.contains('dark') ? 1 : 0;
    if (dark !== want) {
      const step = dt / 300;
      dark = want > dark ? Math.min(want, dark + step) : Math.max(want, dark - step);
    }

    if (reduced) {
      // 原地淡入淡出、半强度、600ms：不弯、不散、不折射
      const p = Math.min(1, (now - start) / 600);
      canvas.style.opacity = String(Math.sin(Math.PI * p) * 0.5);
      paintGlow(radiusAt(0.55, R0, R1), 1, dark, false);
      if (p < 1) raf = requestAnimationFrame(tick);
      else cleanup();
      return;
    }

    const p = Math.min(1, (now - start) / DURATION);
    const radius = radiusAt(p, R0, R1);
    canvas.style.opacity = '1';
    showMap(radius);
    paintGlow(radius, strengthAt(p), dark, true);

    if (p < 1) raf = requestAnimationFrame(tick);
    else cleanup();
  };

  return {
    start() {
      if (cancelled || started) return;
      started = true;
      // 预热到此为止：后面的切片按需做，不再和播放抢帧
      if (prefillRaf) cancelAnimationFrame(prefillRaf);

      if (svg && feImage) main.style.filter = `url(#${fid})`;

      // 几何是按「已滚到顶部」算的；若真停在别处，就把画布挪到对应位置
      canvas.style.top = `${boxTop + areaTop - window.scrollY}px`;

      start = performance.now();
      last = start;

      // 先落位一帧，避免开头闪一下
      if (reduced) {
        canvas.style.opacity = '0';
        paintGlow(radiusAt(0.55, R0, R1), 1, dark, false);
      } else {
        canvas.style.opacity = '1';
        showMap(R0);
        paintGlow(R0, 0.0005, dark, false);
      }
      raf = requestAnimationFrame(tick);
    },
    cancel: cleanup,
  };
}
