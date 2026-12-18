import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Menu as MenuIcon, X } from 'lucide-react';
import { BottomSheet, SHEET_QUERY } from './Sheet';
import { ScrollArea } from './scroll/ScrollArea';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useI18n } from '../i18n';

/**
 * 液态玻璃控件。
 *
 * 光学效果由 src/index.css 的 .glass / .glass-switch 提供（背面模糊 + 过饱和、
 * 边缘折射亮线、镜面高光、内阴影收边），这里只负责结构与交互：
 *  - GlassSwitch  带拉开变形的玻璃开关
 *  - GlassMenu    顶栏的玻璃菜单，展开时按钮的玻璃长成面板
 *  - GlassPanel   一块玻璃面（海报、弹窗等复用）
 *
 * 不引第三方运行时：整站仍是 React 18 + Tailwind 3，不依赖 WebGL2。
 */

export function GlassSwitch({
  checked,
  onChange,
  label,
  id,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  id?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="glass-switch shrink-0"
      onClick={() => onChange(!checked)}
    >
      <span className="glass-switch-thumb" />
    </button>
  );
}

export function GlassPanel({
  children,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'section' | 'aside';
}) {
  return <Tag className={['glass rounded-inset', className].join(' ')}>{children}</Tag>;
}

export interface MenuItem {
  id: string;
  label: string;
  hint?: string;
  destructive?: boolean;
  icon?: ReactNode;
  onSelect: () => void;
}

/**
 * 玻璃菜单：点按钮，按钮的玻璃向下长成面板。
 * 支持点击外部关闭、Esc 关闭、方向键在项间移动。
 */
export function GlassMenu({
  items,
  footer,
  label,
}: {
  items: MenuItem[];
  footer?: ReactNode;
  label?: string;
}) {
  const { t } = useI18n();
  const menuLabel = label ?? t('glass.menu');
  const closeMenuLabel = t('glass.closeMenu');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();
  // 窄屏把菜单放到页面底部的 sheet 里：右上角那块浮层在手机上会压住标题，
  // 而且手指够不到。宽屏保持原来的玻璃菜单，外观与位置不变。
  const narrow = useMediaQuery(SHEET_QUERY);

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) btnRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open || narrow) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    // 打开后把焦点送进面板，键盘用户可以直接操作
    const first = panelRef.current?.querySelector<HTMLElement>('[data-menu-item]');
    first?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, narrow, close]);

  // 断点切换时收起，避免浮层和 sheet 同时存在
  useEffect(() => {
    setOpen(false);
  }, [narrow]);

  const moveFocus = (dir: 1 | -1) => {
    const nodes = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[data-menu-item]') ?? []);
    if (!nodes.length) return;
    const i = nodes.indexOf(document.activeElement as HTMLElement);
    const next = (i + dir + nodes.length) % nodes.length;
    nodes[next]?.focus();
  };

  /** 菜单项本体：宽屏浮层与手机 sheet 共用同一份，只是容器不同 */
  const body = (
    <>
      {items.length > 0 && (
        // 窄屏时面板本身是 dialog，菜单项需要自己的 menu 容器；
        // 深色开关在 footer，不在这块里，因此不会成为 menu 的非法子项。
        <div
          role={narrow ? 'menu' : undefined}
          aria-label={narrow ? menuLabel : undefined}
          className="relative z-[3] flex flex-col"
        >
          {items.map((it) => (
            <Fragment key={it.id}>
              {it.destructive && (
                <div role="separator" className="mx-1 my-1 border-t border-black/[0.07] dark:border-white/[0.1]" />
              )}
              <button
                type="button"
                role="menuitem"
                data-menu-item=""
                onClick={() => {
                  close(true);
                  it.onSelect();
                }}
                className={[
                  // 菜单项的圆角跟着所在面板走：手机 sheet 24 − 12 = 12，宽屏浮层 24 − 8 = 16
                  'flex w-full items-start gap-2.5 text-left transition hover:bg-black/[0.055] focus-visible:bg-black/[0.055] focus-visible:outline-none dark:hover:bg-white/[0.09] dark:focus-visible:bg-white/[0.09]',
                  narrow ? 'rounded-panel px-3 py-3' : 'rounded-tile px-2.5 py-2',
                  it.destructive ? 'text-red-700 dark:text-red-400' : 'text-[#1D1D1F] dark:text-[#F5F5F7]',
                ].join(' ')}
              >
                <span className={it.destructive ? 'mt-0.5 shrink-0' : 'mt-0.5 shrink-0 text-[#6E6E73] dark:text-[#98989D]'}>
                  {it.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold leading-tight">
                    {it.label}
                  </span>
                  {it.hint && (
                    <span className="mt-0.5 block text-[11px] leading-tight text-[#6E6E73] dark:text-[#98989D]">
                      {it.hint}
                    </span>
                  )}
                </span>
              </button>
            </Fragment>
          ))}
        </div>
      )}

      {footer && (
        <div
          className={[
            'relative z-[3]',
            narrow ? 'mt-1 border-t border-black/[0.07] px-1 py-3 dark:border-white/[0.1]' : 'px-1.5 py-1.5',
            !narrow && items.length ? 'mt-1 border-t border-black/[0.07] pt-2.5 dark:border-white/[0.1]' : '',
          ].join(' ')}
        >
          {footer}
        </div>
      )}
    </>
  );

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={btnRef}
        type="button"
        // 宽屏时这个按钮就是浮层的开关；窄屏时浮层变成 sheet（role=dialog），
        // 开关的展开语义交给 sheet，按钮只保留「打开菜单」的含义。
        aria-label={narrow ? menuLabel : open ? closeMenuLabel : menuLabel}
        aria-expanded={open}
        aria-haspopup={narrow ? 'dialog' : 'menu'}
        aria-controls={!narrow && open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="glass glass-interactive flex h-10 w-10 items-center justify-center rounded-full text-[#1D1D1F] dark:text-[#F5F5F7]"
      >
        <span className="relative z-[3] flex items-center justify-center">
          {/*
           * 手机上菜单在底部 sheet 里，这个按钮落在遮罩之下、已经点不到；
           * 让它的图标保持原样，避免屏幕右上角同时出现两个 ✕。
           */}
          {open && !narrow ? <X size={17} /> : <MenuIcon size={17} />}
        </span>
      </button>

      {narrow ? (
        <BottomSheet
          open={open}
          onClose={() => close(true)}
          label={menuLabel}
          closeLabel={closeMenuLabel}
          initialFocus="[data-menu-item]"
        >
          {body}
        </BottomSheet>
      ) : (
        <div
          id={panelId}
          ref={panelRef}
          role={open ? 'menu' : undefined}
          aria-hidden={!open}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              moveFocus(1);
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              moveFocus(-1);
            }
          }}
          className={[
            'glass absolute right-0 top-[calc(100%+8px)] max-h-[calc(100dvh-5rem)] w-[244px] origin-top-right rounded-inset',
            'transition-[opacity,transform,visibility] duration-200',
            open
              ? 'pointer-events-auto scale-100 opacity-100'
              : 'invisible pointer-events-none scale-[0.92] opacity-0',
          ].join(' ')}
          style={{ transformOrigin: 'top right' }}
        >
          {/*
           * 菜单项多到一屏放不下时，列表自己滚。滚动条在右缘 10px 的车道里：
           * 离每行的高亮 6px、离面板边缘 6px，滑块不会压在行的底色上。
           */}
          <ScrollArea
            className="max-h-[calc(100dvh-5rem)]"
            scrollerClassName="max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-inset py-2 pl-2 pr-[10px]"
            label={menuLabel}
          >
            {body}
          </ScrollArea>
        </div>
      )}
    </div>
  );
}
