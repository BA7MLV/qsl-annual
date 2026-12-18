import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useDelayedFlag } from '../hooks/useDelayedFlag';
import { useTurningIcon } from '../hooks/useTurningIcon';
import { Spinner } from './Spinner';
import { useI18n } from '../i18n';

type Variant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'text';
type Size = 'md' | 'lg';

/**
 * 变体名 → 类名，全部写成字面量。
 *
 * Tailwind 只保留它在源码里读到过的类名：以前这里是 `btn-${variant}`，
 * 于是 `btn-primary` 一次都没出现在源码里，那条规则被当成无用样式删干净，
 * 主按钮在线上一直渲染成白底次级按钮。以后加变体请加在这个表里。
 */
const VARIANT_CLASS: Record<Variant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  tertiary: 'btn-tertiary',
  ghost: 'btn-ghost',
  text: 'btn-text',
};

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  iconRight?: ReactNode;
  block?: boolean;
  /** text 变体是否显示下划线（默认跟随原型） */
  underline?: boolean;
  /**
   * 忙碌态：标签与宽度都不变，只让图标转起来。
   * 不用 disabled，因为 disabled 会把焦点从按钮上摘掉；这里用 aria-disabled + 拦掉点击。
   */
  busy?: boolean;
  /** 忙碌时图标的处理：turn = 让本身表意的图标（下载/同步）转圈；spinner = 换成圆环 */
  busyIcon?: 'turn' | 'spinner';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  block,
  underline = true,
  className = '',
  busy = false,
  busyIcon = 'spinner',
  children,
  onClick,
  ...rest
}: Props) {
  const turnRef = useTurningIcon(busy && busyIcon === 'turn');
  // 换圆环要等 300ms：更短的等待用按钮自身的按压反馈就够了，闪一下只会更糟
  const showSpinner = useDelayedFlag(busy && busyIcon !== 'turn', 300, 500);
  const visualBusy = busy && (busyIcon === 'turn' || showSpinner);

  const classes = [
    'btn',
    VARIANT_CLASS[variant],
    size === 'lg' ? 'btn-lg' : 'btn-md',
    block ? 'w-full' : '',
    variant === 'text' && !underline ? 'no-underline' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const iconNode =
    busy && icon ? (
      busyIcon === 'turn' ? (
        <span ref={turnRef} className="inline-flex shrink-0">
          {icon}
        </span>
      ) : visualBusy ? (
        // 圆环叠在原图标的位置上：外框尺寸跟随图标本身，换指示器也不会挪动标签
        <span className="relative inline-flex shrink-0 items-center justify-center">
          <span className="invisible">{icon}</span>
          <Spinner size={14} className="absolute" />
        </span>
      ) : (
        icon
      )
    ) : (
      icon
    );

  const label = children == null ? null : (
    <span className={variant === 'text' ? 'btn-label' : undefined}>{children}</span>
  );

  return (
    <button
      type="button"
      className={classes}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={(e) => {
        if (busy) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      {...rest}
    >
      {iconNode}
      {label}
      {iconRight}
    </button>
  );
}

interface ToggleProps {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  id?: string;
}

export function AppleSwitch({ checked, onChange, label, id }: ToggleProps) {
  const { t } = useI18n();
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label ?? t('switch.label')}
      className="apple-switch"
      onClick={() => onChange(!checked)}
    >
      <span className="apple-switch-thumb" />
    </button>
  );
}

export interface SegOption<T extends string> {
  value: T;
  label: string;
}

/**
 * 分段控件：滑块位置用 ref 测量，避免布局后跳动。
 * 选中项宽度变化时会用超调（overshoot）过渡，贴近 Apple 的手感。
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  rounded = 'panel',
  className = '',
  size = 'sm',
}: {
  options: SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
  rounded?: 'panel' | 'pill';
  className?: string;
  size?: 'sm' | 'md';
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement | null>(null);
  const placedRef = useRef(false);

  /**
   * 量每个标签「常规体」和「加粗」两种宽度。标签里的文字长度不同，加粗后增量也不同。
   * 用一份不可见的粗体影子来量：影子始终按选中态的粗细排版。
   */
  const measure = (wrap: HTMLDivElement) => {
    const btns = [...wrap.querySelectorAll<HTMLButtonElement>('.seg-btn')];
    if (!btns.length) return null;
    const idle = wrap.querySelector<HTMLElement>('.seg-btn[aria-pressed="false"]');
    const idleWeight = idle ? getComputedStyle(idle).fontWeight : '500';
    const bold: number[] = [];
    const reg: number[] = [];
    for (const b of btns) {
      const shadow = b.querySelector<HTMLElement>('.seg-shadow');
      if (!shadow) return null;
      bold.push(shadow.getBoundingClientRect().width);
      shadow.style.fontWeight = idleWeight;
      reg.push(shadow.getBoundingClientRect().width);
      shadow.style.fontWeight = '';
    }
    return { btns, bold, reg };
  };

  // 决定这条分段控件要不要预留粗体宽度，以及窄屏下是否要收一档内边距。
  // 内边距只在第一次量时记下来，收紧后不会来回摆。
  const fixRef = useRef(false);
  const padRef = useRef<{ wrap: number; btn: number[] } | null>(null);
  const tightRef = useRef(false);
  const fit = () => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const m = measure(wrap);
    if (!m) return;

    /*
     * 关键判据是「整条控件的宽度会不会随选中项改变」，而不是「某个标签粗了点」。
     * 选中第 k 项时总宽 = Σ（i===k ? 加粗 : 常规）。如果每种选法的总宽都一样
     * （例如 2026 / 2025 都是四位数，加粗一个、常规一个，总数恒定），
     * 那这条控件本来就不会变宽，预留粗体只会白白把它撑宽几像素 —— 不预留。
     * 只有真的会变宽的（LoTW 账号拉取 / 本地 .adi 文件导入），才用影子撑住。
     */
    const totals = m.bold.map((boldW, k) =>
      m.reg.reduce((sum, regW, i) => sum + (i === k ? boldW : regW), 0),
    );
    const reserve = Math.max(...totals) - Math.min(...totals) > 0.5;
    if (reserve !== fixRef.current) {
      fixRef.current = reserve;
      wrap.classList.toggle('seg-fix', reserve);
    }

    if (!reserve) {
      if (tightRef.current) {
        tightRef.current = false;
        wrap.classList.remove('seg-tight');
      }
      return;
    }

    if (!padRef.current) {
      padRef.current = {
        wrap:
          parseFloat(getComputedStyle(wrap).paddingLeft) +
          parseFloat(getComputedStyle(wrap).paddingRight),
        btn: m.btns.map((b) => {
          const cs = getComputedStyle(b);
          return parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
        }),
      };
    }
    const pad = padRef.current;
    let need = pad.wrap;
    m.bold.forEach((w, i) => {
      need += w + (pad.btn[i] ?? 0);
    });
    const tight = need > wrap.clientWidth + 1;
    if (tight !== tightRef.current) {
      tightRef.current = tight;
      wrap.classList.toggle('seg-tight', tight);
    }
  };

  const place = () => {
    const wrap = wrapRef.current;
    const ind = indicatorRef.current;
    if (!wrap || !ind) return null;
    fit();
    const active = wrap.querySelector<HTMLButtonElement>(`[data-val="${value}"]`);
    if (!active) return null;
    const left = active.offsetLeft;
    const width = active.offsetWidth;
    ind.style.transform = `translateX(${left}px)`;
    ind.style.width = `${width}px`;
    ind.style.borderRadius = rounded === 'pill' ? 'var(--r-pill)' : 'var(--r-control)';
    return { left, width, wrapLeft: wrap.getBoundingClientRect().left };
  };

  // 首次布局与字体就绪后定位
  useEffect(() => {
    if (placedRef.current) return;
    const raf = requestAnimationFrame(() => {
      place();
      placedRef.current = true;
    });
    // 字体加载完成后宽度会变，需要重新落位
    let cancelled = false;
    void document.fonts?.ready.then(() => {
      if (!cancelled) place();
    });
    const ro = new ResizeObserver(() => place());
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [value, rounded, options.length]);

  // 选中项变化：从旧位置滑到新位置，宽度不同时轻微超调
  const prevRef = useRef<{ left: number; width: number } | null>(null);
  useEffect(() => {
    const ind = indicatorRef.current;
    const wrap = wrapRef.current;
    if (!ind || !wrap) return;
    const prev = prevRef.current;
    const next = place();
    if (!next) return;
    prevRef.current = { left: next.left, width: next.width };
    if (!prev) return;

    const dx = prev.left !== next.left;
    const dw = Math.abs(prev.width - next.width) > 0.5;
    if (!dx && !dw) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    ind.getAnimations().forEach((a) => a.cancel());
    ind.animate(
      [
        { transform: `translateX(${prev.left}px) scaleX(${prev.width / Math.max(1, next.width)})` },
        {
          transform: `translateX(${prev.left + (next.left - prev.left) * 0.6}px) scaleX(${Math.max(1, prev.width / Math.max(1, next.width)) * 1.08})`,
          offset: 0.45,
        },
        { transform: `translateX(${next.left}px) scaleX(1)` },
      ],
      { duration: 270, easing: 'cubic-bezier(.32,.72,0,1)' },
    );
  }, [value, rounded]);

  return (
    <div
      ref={wrapRef}
      className={`seg-control p-1 ${rounded === 'pill' ? 'rounded-full' : 'rounded-panel'} bg-black/[0.05] dark:bg-white/[0.08] text-xs font-medium ${className}`}
    >
      <span ref={indicatorRef} className="seg-indicator" aria-hidden="true" />
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            data-val={opt.value}
            data-label={opt.label}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={[
              'seg-btn flex-1 whitespace-nowrap',
              rounded === 'pill' ? 'pill rounded-full' : 'rounded-control',
              size === 'md' ? 'px-4 py-2' : 'px-3 py-1.5',
              active ? 'font-semibold text-[#1D1D1F] dark:text-white' : 'text-[#6E6E73] dark:text-[#98989D]',
            ].join(' ')}
          >
            {/* 标签文字单独一层，旁边再叠一份不可见的粗体副本：
                格子取两者较宽的那个，选中时加粗就不会把旁边那一项挤走 */}
            <span className="seg-label">{opt.label}</span>
            <span className="seg-shadow" aria-hidden="true">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Toasts({ toasts }: { toasts: { id: number; message: string; tone?: 'info' | 'error' }[] }) {
  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[60] flex w-[calc(100%-32px)] max-w-md -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={[
            'pill animate-[toastIn_240ms_cubic-bezier(.32,.72,0,1)] rounded-full px-4 py-2.5 text-xs font-medium shadow-lg backdrop-blur-md',
            t.tone === 'error'
              ? 'bg-[#FF375F] text-white'
              : 'bg-[#1D1D1F]/95 text-white dark:bg-white/95 dark:text-[#1D1D1F]',
          ].join(' ')}
        >
          {t.message}
        </div>
      ))}
      <style>{`@keyframes toastIn{from{opacity:0;transform:translateY(10px) scale(.96)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}
