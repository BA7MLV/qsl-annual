import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

/**
 * 滚动驱动的五块卡片：共用的一条测量与驱动。
 *
 * 规则：每块只有一个进度 p = clamp((scrollY - start) / distance, 0, 1)，
 * 所有属性都是 p 的函数，没有「滚一下就开始播」的时限动画：
 * 停在半路就停在半路，往回滚就原路返回。
 *
 * - 钉住用 position: sticky 放在比一屏高的 section 里，多出来的高度就是效果播完的距离；
 * - 运行时用 100svh 量，不用 100vh（手机上那是有工具栏时的高），也不用 dvh（工具栏一动就跳）；
 * - 只在滚动那一帧读一次 scrollY，把结果写成只属于这块的 CSS 变量，不触发 React 重渲染；
 * - 高度只变了不到 120px 的 resize（手机工具栏收起）不重算，否则卡片会在滚动中途跳一下。
 */

/** 这块在桌面上的样子；手机与矮窗口会自动退回普通版式 */
export type SceneKind =
  /** 钉住 + 纵向变形（堆叠、牌堆、图片展开） */
  | 'pin'
  /** 钉住 + 横向移动（画廊、封面流）；手机上改成原生横向滚动行 */
  | 'rail'
  /** 普通版式 */
  | 'plain';

export type SceneMode = 'pinned' | 'row' | 'plain';

/** 效果的长度设定（Standard） */
export const SCENE = {
  /** 堆叠：每张卡被下一张推进来所经过的滚动距离 */
  stack: 752,
  /** 堆叠：最后一张卡落位后停留 */
  stackHold: 320,
  /** 牌堆：甩出每一张牌的滚动距离，最后再停留 240px */
  deck: 420,
  deckHold: 240,
  /** 封面流：每一格停留的滚动距离 */
  flow: 320,
  /** 图片展开：先长到全屏，再停住 */
  expand: 900,
  expandHold: 300,
  /** 这块在离开视口前、下一块从下面盖上来所用的距离 */
  tail: 160,
} as const;

/** 设计基准视口高：所有滚动距离按 视口高 / 896 缩放 */
const BASE_HEIGHT = 896;
/** 矮于此高（横屏手机、矮窗口）一律不钉 */
export const SHORT_HEIGHT = 560;
/** 手机宽度上限：Tailwind 的 sm 断点 640 */
export const PHONE_MAX_WIDTH = 640;
/** 只变了高度、幅度小于此值的 resize 视为工具栏进出，不重算 */
const TOOLBAR_TOLERANCE = 120;

export const MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** 滚动距离统一按视口高缩放：0.7–1.2 */
export function scrollScale(viewportHeight?: number): number {
  const h = viewportHeight ?? (typeof window === 'undefined' ? BASE_HEIGHT : window.innerHeight);
  return Math.min(1.2, Math.max(0.7, h / BASE_HEIGHT));
}

/**
 * 这块该用哪种模式，完全由宽度、高度和偏好决定：
 * 矮窗口 → 普通；偏好减少动态 → 普通（整块退回可以扫读的版式）；
 * 手机上钉住横向的那两块（画廊、封面流）→ 原生横向滚动行。
 */
export function resolveMode(kind: SceneKind, w: number, h: number, reduced: boolean): SceneMode {
  if (kind === 'plain') return 'plain';
  if (h < SHORT_HEIGHT) return 'plain';
  if (reduced) return 'plain';
  if (kind === 'rail' && w <= PHONE_MAX_WIDTH) return 'row';
  return 'pinned';
}

/** 订阅视口宽高；高度变化不足 120px 且宽度没变时忽略（工具栏进出） */
export function useViewport(): { w: number; h: number } {
  const [v, setV] = useState(() => ({
    w: typeof window === 'undefined' ? 1000 : window.innerWidth,
    h: typeof window === 'undefined' ? 896 : window.innerHeight,
  }));
  useEffect(() => {
    const sync = () => {
      const next = { w: window.innerWidth, h: window.innerHeight };
      setV((prev) => (next.w === prev.w && Math.abs(next.h - prev.h) < TOOLBAR_TOLERANCE ? prev : next));
    };
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
    };
  }, []);
  return v;
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(MOTION_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(MOTION_QUERY);
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return reduced;
}

/** 当前这块的模式，并订阅断点与偏好变化 */
export function useSceneMode(kind: SceneKind): SceneMode {
  const { w, h } = useViewport();
  const reduced = useReducedMotion();
  return resolveMode(kind, w, h, reduced);
}

/**
 * 滚动进度：一块 section 在视口里走到哪了。
 *
 *   p ∈ [0,1]  从 section 顶碰到钉住线，到这一块自己的动画走完
 *   q ∈ [0,1]  p 走到 1 以后最后 --tail 的那一段（下一块从下面盖上来用）
 *
 * write(el, p, q) 每帧最多调一次，只写自定义属性；组件决定写哪些。
 * play：钉住动画的总长（像素）。给了它，最后多出来的 --tail 就留给「这一块离开」，
 * 让下一块盖上来时这一块已经停稳。
 */
export function useScrollProgress(
  ref: RefObject<HTMLElement>,
  enabled: boolean,
  play: number | undefined,
  write?: (el: HTMLElement, p: number, q: number, tailFrac: number) => void,
) {
  const writeRef = useRef(write);
  writeRef.current = write;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!enabled) {
      el.style.removeProperty('--p');
      el.style.removeProperty('--q');
      return;
    }

    let start = 0;
    let total = 1;
    let playLen = 1;
    const playing = play;
    let tail = SCENE.tail;
    let frame = 0;

    const apply = (y: number) => {
      const p = Math.min(1, Math.max(0, (y - start) / playLen));
      const q = Math.min(1, Math.max(0, (y - (start + total - tail)) / tail));
      el.style.setProperty('--p', p.toFixed(4));
      el.style.setProperty('--q', q.toFixed(4));
      writeRef.current?.(el, p, q, tail / playLen);
    };

    const measure = () => {
      const h = window.innerHeight;
      el.style.setProperty('--svh', `${h}px`);
      el.style.setProperty('--tail', `${SCENE.tail * scrollScale(h)}px`);
      start = el.getBoundingClientRect().top + window.scrollY;
      total = Math.max(1, el.offsetHeight - h);
      tail = SCENE.tail * scrollScale(h);
      playLen = Math.max(1, play ? Math.min(play, total - tail) : total);
      apply(window.scrollY);
    };

    const onScroll = () => {
      if (frame) return;
      // passive 监听里只读一次 scrollY，下一帧再写
      frame = requestAnimationFrame(() => {
        frame = 0;
        apply(window.scrollY);
      });
    };

    // 页面里自己的平滑滚动（开始生成、解析完成）不保证逐帧发 scroll 事件，
    // 所以每帧再对一次 scrollY：值变了才写。
    let lastY = -1;
    let raf = 0;
    const tick = () => {
      if (window.scrollY !== lastY) {
        lastY = window.scrollY;
        apply(lastY);
      }
      raf = requestAnimationFrame(tick);
    };

    apply(window.scrollY);
    measure();
    lastY = window.scrollY;
    raf = requestAnimationFrame(tick);

    // 高度没变而宽度变了（换断点）要重算；高度只变一点（工具栏）不重算
    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w === lastW && Math.abs(h - lastH) < TOOLBAR_TOLERANCE) {
        lastH = h;
        return;
      }
      lastW = w;
      lastH = h;
      measure();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    // 字体、懒加载的图表到位以后高度会变
    const ro = new ResizeObserver(measure);
    ro.observe(el);

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
      cancelAnimationFrame(raf);
    };
  }, [ref, enabled, play]);
}

/* ------------------------------------------------------------
   下面的纯函数算每一张卡在这一帧的位置，组件把它们写成自定义属性。
   都只依赖 p，所以停在半路就是半路的形状，往回滚原路返回。
   ------------------------------------------------------------ */

/**
 * 堆叠：第 i 张卡被推进来多少格。
 * 第一张落位时 k = 0，第 i 张卡被下一张压过来时（p 走过第 i 段）k 从 0 到 1，
 * 之后每来一张 +1，最多到 n−1−i；样式里只取前三格。
 */
export function stackK(p: number, n: number, i: number): number {
  return Math.max(0, Math.min(Math.max(0, n - 1 - i), p * (n - 1) - i));
}

/** 牌堆：t = clamp(p·(n−1) − i, 0, 1)，第 i 张被甩出的进度 */
export function deckT(p: number, n: number, i: number): number {
  return Math.min(1, Math.max(0, p * (n - 1) - i));
}

/** 牌堆：k = clamp(p·(n−1) − i, 0, 3)，这张牌在桌上往下排第几格 */
export function deckK(p: number, n: number, i: number): number {
  return Math.min(3, Math.max(0, p * (n - 1) - i));
}

/** 封面流：a = clamp(p·(n−1), 0, n−1)，相邻两格之间 smoothstep */
export function flowA(p: number, n: number): number {
  const r = Math.min(n - 1, Math.max(0, p * (n - 1)));
  const base = Math.floor(r);
  const frac = r - base;
  return Math.min(n - 1, base + frac * frac * (3 - 2 * frac));
}

/** 圆滑步进：smoothstep(0,1,x) */
export function smoothstep(x: number): number {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

/** 图片展开用同一条曲线：cubic-bezier(0.45, 0, 0.25, 1) 的近似 */
export function easeExpand(p: number): number {
  const t = Math.min(1, Math.max(0, p));
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * 钉住的块在视口顶部要停在哪里。右上角有一个固定的玻璃菜单按钮
 * （距顶 12/16px、高约 40px），钉住的内容从它下面开始。
 */
export const PIN_TOP_DESKTOP = 72;
export const PIN_TOP_PHONE = 64;

/**
 * 键盘：被钉住的卡片照常可以用 Tab 到达；滚到它时窗口滚动照常由浏览器处理，
 * 这里不做任何 scrollIntoView（那会打断读者自己的节奏）。
 * 只保证钉子不会吃掉焦点：拿不到焦点的卡一律不进 tab 顺序。
 */
export const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
