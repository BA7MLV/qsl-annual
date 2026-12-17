/**
 * 尺寸类动效的时长与曲线。
 *
 * 规范：桌面约为移动端时长的 2/3，键盘触发更短（约为指针的 2/3），
 * reduced-motion 一次到位（由调用方判断，直接落位、不播中间帧）。
 *
 * 时长只在 CSS 里定义一次（--dur-content），这里读同一份令牌，
 * 避免 JS 与样式各写一个数字后走偏。
 */

export const EASE_CONTINUOUS = 'cubic-bezier(.32,.72,0,1)';

/** 没有任何输入记录时的兜底（与 CSS 的移动端取值一致） */
const FALLBACK_DUR = 240;
/** 键盘触发按常规时长的这个比例 */
const KEYBOARD_RATIO = 2 / 3;

function readToken(): number {
  if (typeof window === 'undefined') return FALLBACK_DUR;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--dur-content').trim();
  const n = parseFloat(raw);
  if (!Number.isFinite(n)) return FALLBACK_DUR;
  return raw.endsWith('ms') ? n : n * 1000;
}

/*
 * 最近一次输入是键盘还是指针。keydown 与 pointerdown 都是冒泡前就能拿到的
 * 真实输入事件，只装两个捕获监听、只记一个布尔值，不做任何节流或状态广播。
 */
let byKeyboard: boolean | null = null;
let bound = false;

function bindInputProbe() {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  window.addEventListener('keydown', () => { byKeyboard = true; }, true);
  window.addEventListener('pointerdown', () => { byKeyboard = false; }, true);
}

export function sizeMotion(): { duration: number; easing: string } {
  bindInputProbe();
  const base = readToken();
  return {
    duration: byKeyboard === true ? Math.round(base * KEYBOARD_RATIO) : base,
    easing: EASE_CONTINUOUS,
  };
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
