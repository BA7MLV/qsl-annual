import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { prefersReducedMotion, sizeMotion } from '../lib/motion';
import { useI18n } from '../i18n';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// 从菜单切到隐私面板时，两个 sheet 的动画会短暂重叠。
let scrollLocks = 0;
let restoreOverflow: (() => void) | undefined;

/**
 * 手机上的底部 sheet。
 *
 * 只在窄屏使用：宽屏仍用原有的右上角玻璃菜单与居中弹窗，桌面端一个像素都不变。
 * 行为对齐系统 sheet —— 点遮罩、按 Esc、点关闭、按住顶部横条下拉都能收起；
 * 打开时锁住背后滚动、把焦点送进面板，收起后焦点回到打开它的控件。
 * 减少动态效果时直接出现/消失，不播中间帧。
 */
export function BottomSheet({
  open,
  onClose,
  label,
  initialFocus,
  children,
  className = '',
  closeLabel,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  /** 打开后先落焦的元素（不传则第一个可聚焦元素） */
  initialFocus?: string;
  children: ReactNode;
  className?: string;
  closeLabel?: string;
}) {
  const { t } = useI18n();
  const closeText = closeLabel ?? t('sheet.close');
  const [present, setPresent] = useState(open);
  const [shown, setShown] = useState(false);
  const [dur, setDur] = useState(240);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const durRef = useRef(240);
  const openerRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{ id: number; y: number; t: number; dy: number; h: number } | null>(null);

  // 进场/退场：先挂上，下一帧再切「已展开」，transition 才有起点；退场等动画走完再卸载
  useEffect(() => {
    if (open) {
      if (document.activeElement instanceof HTMLElement) openerRef.current = document.activeElement;
      // 上一次可能是被拖下去的：手上留下的内联位移/遮罩透明度必须清掉，
      // 否则会盖住 [data-shown='true'] 的静止位置，再打开时停在屏幕外。
      if (panelRef.current) panelRef.current.style.transform = '';
      if (scrimRef.current) scrimRef.current.style.opacity = '';
      durRef.current = prefersReducedMotion() ? 0 : sizeMotion().duration;
      setDur(durRef.current);
      setPresent(true);
      let inner = 0;
      const outer = requestAnimationFrame(() => {
        inner = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(outer);
        cancelAnimationFrame(inner);
      };
    }
    setShown(false);
    if (prefersReducedMotion()) {
      setPresent(false);
      return;
    }
    const t = window.setTimeout(() => setPresent(false), durRef.current + 20);
    return () => window.clearTimeout(t);
  }, [open]);

  // 打开时锁住背后的滚动。传统滚动条平台上 main.tsx 已经给 <html> 预留了槽位
  // （scrollbar-gutter: stable），锁住 overflow 时那条槽位仍在，内容不会横移；
  // 覆盖式滚动条的平台本来就没有东西可让。
  // html 与 body 都锁：iOS 上只锁 body 仍然能滚动背后那层。
  useEffect(() => {
    if (!present) return;
    if (scrollLocks++ === 0) {
      const html = document.documentElement;
      const prevHtml = html.style.overflow;
      const prevBody = document.body.style.overflow;
      html.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      restoreOverflow = () => {
        html.style.overflow = prevHtml;
        document.body.style.overflow = prevBody;
      };
    }
    return () => {
      if (--scrollLocks === 0) {
        restoreOverflow?.();
        restoreOverflow = undefined;
      }
    };
  }, [present]);

  // 收起后把焦点还给打开它的控件；若用户已经去了别处就不抢。
  // 注意是「present 变回 false」而不是卸载——手机上弹窗组件一直挂着。
  const wasPresent = useRef(false);
  useEffect(() => {
    if (present) {
      wasPresent.current = true;
      return;
    }
    if (!wasPresent.current) return;
    wasPresent.current = false;
    const el = openerRef.current;
    if (!el || !el.isConnected) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    el.focus({ preventScroll: true });
  }, [present]);

  // Esc 收起 + Tab 在面板内循环（遮罩意味着这是模态层）
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (!nodes.length) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!active || !panel.contains(active)) {
        e.preventDefault();
        first.focus();
        return;
      }
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // 面板真正展开后再落焦（此时 sheet 的 DOM 才在）
  useEffect(() => {
    if (!shown) return;
    const panel = panelRef.current;
    if (!panel) return;
    const target = initialFocus
      ? panel.querySelector<HTMLElement>(initialFocus)
      : panel.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus({ preventScroll: true });
  }, [shown, initialFocus]);

  const onGrabDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    const panel = panelRef.current;
    if (!panel) return;
    dragRef.current = {
      id: e.pointerId,
      y: e.clientY,
      t: performance.now(),
      dy: 0,
      h: panel.getBoundingClientRect().height,
    };
    // 拖动期间关掉过渡，手指和面板 1:1；class 而非内联 transition，避免把时长一起清掉
    panel.dataset.drag = 'true';
    if (scrimRef.current) scrimRef.current.dataset.drag = 'true';
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onGrabMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    const panel = panelRef.current;
    if (!panel) return;
    d.dy = Math.max(0, e.clientY - d.y);
    panel.style.transform = `translateY(${d.dy}px)`;
    if (scrimRef.current) {
      scrimRef.current.style.opacity = String(Math.max(0.15, 1 - d.dy / Math.max(d.h, 1)));
    }
  };

  const onGrabUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    dragRef.current = null;
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (!panel) {
      if (d.dy > d.h * 0.25) onClose();
      return;
    }
    const v = d.dy / Math.max(1, performance.now() - d.t);
    const dismissed = d.dy > d.h * 0.25 || v > 0.5;

    // 先恢复过渡，下一帧再改目标位置，这样无论是滑出去还是弹回来都是连续的
    panel.dataset.drag = 'false';
    if (scrim) scrim.dataset.drag = 'false';
    requestAnimationFrame(() => {
      const p = panelRef.current;
      if (!p) return;
      if (dismissed) {
        // 从手上位置继续滑出，不先弹回原点
        p.style.transform = 'translateY(100%)';
        if (scrimRef.current) scrimRef.current.style.opacity = '0';
        onClose();
      } else {
        p.style.transform = '';
        if (scrimRef.current) scrimRef.current.style.opacity = '';
      }
    });
  };

  if (!present) return null;

  return createPortal(
    <>
      <div
        ref={scrimRef}
        data-shown={shown ? 'true' : 'false'}
        style={{ transitionDuration: `${dur}ms` }}
        className="sheet-scrim"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-shown={shown ? 'true' : 'false'}
        style={{ transitionDuration: `${dur}ms` }}
        className={['sheet-panel', className].join(' ')}
      >
        <div
          className="sheet-grab relative flex h-10 shrink-0 touch-none items-center justify-center"
          onPointerDown={onGrabDown}
          onPointerMove={onGrabMove}
          onPointerUp={onGrabUp}
          onPointerCancel={onGrabUp}
        >
          <span aria-hidden="true" className="h-1 w-9 rounded-full bg-black/15 dark:bg-white/25" />
          <button
            type="button"
            aria-label={closeText}
            onClick={onClose}
            className="absolute right-0 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-[#6E6E73] transition hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20 dark:text-[#98989D] dark:hover:bg-white/[0.08] dark:focus-visible:ring-white/25"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </>,
    document.body,
  );
}

/** 窄屏判定：两处浮层共用同一个断点 */
export const SHEET_QUERY = '(max-width: 767px)';
