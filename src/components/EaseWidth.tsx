import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { prefersReducedMotion, sizeMotion } from '../lib/motion';

function prefersReduced(): boolean {
  return prefersReducedMotion();
}

/**
 * 宽度缓动：控件换了内容、宽度确实变了（按钮 ↔ 输入框，短标签 ↔ 长标签），
 * 就让宽度平滑地跟到新值，旁边的东西被连续推开，而不是被弹一下。
 * 时长取自 CSS 的 --dur-content（移动 240ms / 桌面 160ms / 键盘更短）。
 *
 *   <EaseWidth><EditableCallsign /></EaseWidth>
 *
 *  - 不去预留最长标签的宽度：短的那一版就窄，只有真的切换时才增长。
 *  - 内层 width:max-content，永远报得出「新内容想要多宽」；
 *    过渡期间外层裁切，落位后清掉，静止外观与手写 DOM 一致。
 *  - 变化可能是子组件内部的（点击后按钮换成输入框），所以用 ResizeObserver
 *    盯内层尺寸，而不是只靠父组件重渲染。
 *  - 减少动态效果时一次到位。
 */
export function EaseWidth({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const outer = useRef<HTMLSpanElement | null>(null);
  const inner = useRef<HTMLSpanElement | null>(null);
  const last = useRef<number | null>(null);
  const anim = useRef<Animation | null>(null);

  const sync = () => {
    const el = outer.current;
    const box = inner.current;
    if (!el || !box) return;

    const next = Math.ceil(box.getBoundingClientRect().width);
    if (last.current === next) return;

    // 正在播就从当前视觉宽度接着走；否则从上一段落位的宽度开始
    const running = anim.current !== null;
    const from = running ? el.getBoundingClientRect().width : last.current ?? next;
    last.current = next;

    anim.current?.cancel();
    anim.current = null;

    if (Math.abs(from - next) < 1 || prefersReduced()) {
      el.style.clipPath = '';
      el.style.width = '';
      return;
    }

    // 用 clip-path 而不是 overflow:hidden：后者会把 inline-block 的基线改成底边，
    // 标题因此被撑高 8px —— 那就换成了另一种跳动。clip-path 只裁切，不碰基线。
    el.style.clipPath = 'inset(0)';
    el.style.width = `${from}px`;
    const motion = sizeMotion();
    const a = el.animate([{ width: `${from}px` }, { width: `${next}px` }], {
      duration: motion.duration,
      easing: motion.easing,
    });
    anim.current = a;
    a.onfinish = () => {
      anim.current = null;
      el.style.clipPath = '';
      el.style.width = '';
    };
  };

  useLayoutEffect(() => {
    sync();
  });

  useLayoutEffect(() => {
    const box = inner.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => sync());
    ro.observe(box);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => () => anim.current?.cancel(), []);

  return (
    <span ref={outer} className={['inline-block align-baseline', className].join(' ')}>
      <span ref={inner} className="block w-max">
        {children}
      </span>
    </span>
  );
}
