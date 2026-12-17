import { useEffect, useRef } from 'react';

const TURN_MS = 640;

/**
 * 让一个「本身已经说明动作」的图标（下载、刷新、同步）从按下的那一刻开始转。
 *
 * 规则：
 *  - 即使结果瞬间返回，也至少转满一整圈（TURN_MS），否则读作没反应。
 *  - 应答回来时停在整圈上，不会停在半路。
 *  - 减少动态效果时不转，控件仍照常显示忙碌与禁用状态。
 *
 * 返回挂在图标外层元素上的 ref。
 */
export function useTurningIcon(active: boolean) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const startedAt = useRef<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof el.animate !== 'function') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    if (active) {
      startedAt.current = performance.now();
      const anim = el.animate(
        [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
        { duration: TURN_MS, iterations: Infinity, easing: 'linear' },
      );

      return () => {
        const elapsed = performance.now() - (startedAt.current ?? performance.now());
        const angle = ((elapsed % TURN_MS) / TURN_MS) * 360;
        const remaining = ((360 - angle) / 360) * TURN_MS;
        // 先起新动画再取消旧的：角度接得上，不会跳回 0°
        const tail = el.animate(
          [{ transform: `rotate(${angle}deg)` }, { transform: 'rotate(360deg)' }],
          { duration: Math.max(16, remaining), easing: 'linear', fill: 'forwards' },
        );
        anim.cancel();
        void tail.finished.then(() => tail.cancel()).catch(() => {});
        startedAt.current = null;
      };
    }
  }, [active]);

  return ref;
}
