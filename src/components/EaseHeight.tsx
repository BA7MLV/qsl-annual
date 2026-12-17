import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { prefersReducedMotion, sizeMotion } from '../lib/motion';

function prefersReduced(): boolean {
  return prefersReducedMotion();
}

/**
 * 尺寸缓动容器：内容高度变了，容器平滑地跟到新高度，下面的东西被连续推开，
 * 而不是瞬移。两种用法共用一个件：
 *
 *   换内容：<EaseHeight>{tab === 'lotw' ? <LotwForm /> : <AdifDrop />}</EaseHeight>
 *   收起：  <EaseHeight open={!!error}>{error && <ErrorBox />}</EaseHeight>
 *
 *  - 内层按内容自然高度排（外层高度不约束它），所以随时量得到「该多高」；
 *    外层只在过渡期写显式 height + 裁切，落位后两样都清掉 —— 静止外观与手写 DOM 一致。
 *  - 高度只在真的变了才动；动画途中又来新高度，从当前视觉高度接着走，不排队。
 *  - 收起时先按最后一帧缩到 0，再卸载子节点：内容不会先消失、盒子才缩。
 *  - 首帧不播动画（静止页不该因为「从 0 长出来」再动一次）。
 *  - 时长取自 CSS 的 --dur-content（移动 240ms / 桌面 160ms / 键盘更短）；
 *    减少动态效果时一次到位，不播中间帧。
 */
export function EaseHeight({
  open = true,
  children,
  className = '',
}: {
  open?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const outer = useRef<HTMLDivElement | null>(null);
  const inner = useRef<HTMLDivElement | null>(null);
  /** 上一次落位后的高度；null = 还没量过（首帧） */
  const last = useRef<number | null>(null);
  const anim = useRef<Animation | null>(null);
  // open 时持续更新，收起途中用它画最后一帧
  const frozen = useRef<ReactNode>(children);
  if (open) frozen.current = children;
  // 收起动画播完才卸载子节点
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);

  const sync = () => {
    const el = outer.current;
    const content = inner.current;
    if (!el || !content) return;

    const natural = Math.round(content.getBoundingClientRect().height);
    const next = open ? natural : 0;
    if (last.current === next) return;

    // 正在播：从当前视觉高度接着走；否则从上一段落位的高度开始
    const running = anim.current !== null;
    const from = running ? Math.round(el.getBoundingClientRect().height) : last.current ?? next;
    last.current = next;

    anim.current?.cancel();
    anim.current = null;

    const settle = () => {
      // 展开后交还给内容（不写 height），以后内容自己变高也不会被卡住
      el.style.overflow = '';
      el.style.height = open ? '' : '0px';
      if (!open) setShown(false);
    };

    if (from === next || prefersReduced()) {
      settle();
      return;
    }

    el.style.overflow = 'hidden';
    el.style.height = `${from}px`;
    const motion = sizeMotion();
    const a = el.animate([{ height: `${from}px` }, { height: `${next}px` }], {
      duration: motion.duration,
      easing: motion.easing,
    });
    anim.current = a;
    a.onfinish = () => {
      anim.current = null;
      settle();
    };
  };

  useLayoutEffect(() => {
    sync();
  });

  // 字体晚到、图表重排这类不是本组件触发的高度变化
  useLayoutEffect(() => {
    const content = inner.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => sync());
    ro.observe(content);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => () => anim.current?.cancel(), []);

  return (
    <div
      ref={outer}
      className={className}
      style={open ? undefined : { height: 0, overflow: 'hidden' }}
    >
      <div
        ref={inner}
        className="flow-root"
        style={open ? undefined : { pointerEvents: 'none' }}
        aria-hidden={open ? undefined : true}
      >
        {open ? children : shown ? frozen.current : null}
      </div>
    </div>
  );
}
