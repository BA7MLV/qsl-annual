import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { getScrollbarStyle, subscribeScrollbarStyle } from '../../lib/scrollStyle';
import type { ScrollbarStyle } from '../../lib/scrollStyle';
import { documentOwner, elementOwner } from './owner';
import type { ScrollOwner } from './owner';

/**
 * 细滚动条标尺（ScrollArea）。
 *
 * 滚动本身仍是浏览器自己的：滚轮、触控板惯性、键盘、触摸、滚动锚定、页内查找都不经过这里。
 * 这里只做两件事：
 *  1. 把浏览器那条滚动条藏起来（只藏，不占布局宽度）；
 *  2. 在滚动区右缘 16px 的感应区里画一条细滑块，标出「内容读到哪了」：
 *     可拖、点轨道翻一屏；需要时在轨道上再画刻度（地标）。
 *
 * 两种用法：
 *  - 页面：<PageScrollBar marks=…/>，属主是 document（<html> 在 index.css 里藏了滚动条），
 *    标尺固定在视口右缘；页面照旧滚，占满宽度的版式一个像素都不动。
 *  - 容器：<ScrollArea>…</ScrollArea>，自己就是一个 overflow-y-auto 的盒子。
 *
 * 外观与显隐都在 scroll-area.css：
 *   系统画传统滚动条（Windows、macOS「始终显示」）→ 滑块常显；
 *   系统画覆盖式滚动条（macOS「滚动时显示」）→ 静止时隐，滚动、悬停、拖动时现，停 800ms 淡出。
 * 顿号、箭头、圆角一律用站里的墨色与圆角令牌；深色随 .dark。
 */

export interface ScrollMark {
  id: string;
  /** 在滚动内容里的起点（页面坐标里就是文档 y），px */
  top: number;
  /** 悬浮卡标题；标题和正文都不给时只画刻度 */
  label?: string;
  /** 悬浮卡正文（最多两行） */
  detail?: string;
  /** 小标签，如「3 张表 · 17 行」 */
  tag?: string;
}

export interface ScrollAreaProps {
  /** 滚动属主；不给就是「自己滚自己」 */
  owner?: ScrollOwner;
  /** 页面标尺：固定定位在视口右缘 */
  viewport?: boolean;
  className?: string;
  /** 属主（自己滚自己的时候）的类名：尺寸、圆角、内边距 */
  scrollerClassName?: string;
  children?: ReactNode;
  /** 属主的 ARIA 标签；没有可见标题的滚动区要给 */
  label?: string;
  /** 内容右侧是否让出感应区的 16px（靠边放满的内容打开） */
  reserveGutter?: boolean;
  /** 轨道上的地标 */
  marks?: ScrollMark[];
  /** 地标换了就换 key：标尺会重新量它们的位置 */
  marksKey?: string | number;
  onMarkSelect?: (mark: ScrollMark) => void;
}

export const SCROLL_HIT = 16;

const INSET = 3; // 滑块离右缘
const TRACK_INSET = 3; // 轨道离可滚区上下两端
const THUMB_W = 4;
const MIN_THUMB = 32;
const MAX_SHARE = 0.4; // 滑块最长占轨道的比例
const LEN_K = 14;
const DOCK = 100;
const MARK_ROOM = 12;
const CARD_GAP = 44;
const OVERLAY_FADE = 200;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function ScrollArea({
  owner,
  viewport = false,
  className,
  scrollerClassName,
  children,
  label,
  reserveGutter = false,
  marks,
  marksKey,
  onMarkSelect,
}: ScrollAreaProps) {
  const areaRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const marksRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onMarkSelect);
  onSelectRef.current = onMarkSelect;

  useEffect(() => {
    // 挂载时这几层一定在（返回值里总是渲染它们），取成非空引用，闭包里就不必到处判空
    const area = areaRef.current as HTMLDivElement;
    const bar = barRef.current as HTMLDivElement;
    const rail = railRef.current as HTMLDivElement;
    const thumb = thumbRef.current as HTMLDivElement;
    const marksEl = marksRef.current as HTMLDivElement;
    const card = cardRef.current as HTMLDivElement;

    const scroller = owner ? null : (scrollerRef.current as HTMLDivElement);
    const scroll = owner ?? elementOwner(scroller as HTMLDivElement);

    const list = (marks ?? []).filter((m) => Number.isFinite(m.top));
    const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const themeMq = window.matchMedia('(prefers-color-scheme: dark)');
    let style: ScrollbarStyle = getScrollbarStyle();

    if (scroller) {
      scroller.tabIndex = 0;
      if (label) scroller.setAttribute('aria-label', label);
      if (reserveGutter) area.dataset.gutter = 'true';
    }

    // —— 读数：只在尺寸变化、停稳或有事件时量，不在每帧量 ——
    let top = 0;
    let span = 0;
    let view = 0;
    let content = 0;
    let trackLen = 0;
    let len = 0; // 当前滑块长度
    let next = 0; // 目标长度（内容或规则变了才变）
    let settled = false;

    // —— 显隐 ——
    let over = false;
    let dragging = false;
    let awake = false;
    let hideTimer = 0;
    let fadeTimer = 0;
    let settleTimer = 0;
    let measureTimer = 0;
    let raf = 0;
    let pageRaf = 0;
    let idleAt = 0;

    // —— 地标 ——
    type Tick = { el: HTMLSpanElement; top: number; y: number; mark: ScrollMark };
    let ticks: Tick[] = [];
    let reveal: number[] = [];
    let revealT0 = -Infinity;
    let strength = 0;
    let pointerY: number | null = null;
    let hoverIndex = -1;
    let cardIndex = -1;

    // —— 拖动 ——
    let drag: { id: number; y: number; start: number; range: number } | null = null;
    let draggedAt = -Infinity; // 刚拖完：浏览器常在松手处补一个 click，那个不算点击

    const reduced = () => reduceMq.matches;
    const ink = () => (style === 'overlay' ? 0.3 : 0.4);

    // ---------------------------------------------------------------- 量
    function measure() {
      const r = scroll.read();
      top = r.top;
      span = r.span;
      view = r.view;
      content = r.content;
      // 项目的可视右缘：有布局滚动条时 clientWidth 不含它，标尺就贴在内容边而不是窗口边
      const rect = area.getBoundingClientRect();
      area.style.setProperty('--scroll-right', `${Math.max(0, rect.width - scroll.read().width)}px`);
      trackLen = Math.max(0, view - TRACK_INSET * 2);
      next = span ? clamp((view / content) * trackLen, MIN_THUMB, trackLen * MAX_SHARE) : 0;
      if (!settled || reduced()) len = next;
      rail.style.height = `${trackLen}px`;
      thumb.style.transitionDuration = '0ms';
      if (!span && style !== 'overlay') {
        // 传统滚动条平台上系统本身不画滑块；我们的也不该冒出来
        thumb.style.opacity = '0';
        thumb.dataset.hidden = 'true';
      }
      thumb.style.visibility = span ? '' : 'hidden';
      bar.dataset.scrollable = span ? 'true' : 'false';
      if (!span) {
        awake = false;
        strength = 0;
        marksEl.style.opacity = '0';
        marksEl.style.visibility = 'hidden';
        hideHover();
      }
      for (const t of ticks) t.y = markY(t.top);
      for (const t of ticks) t.el.style.transform = `translateY(${t.y.toFixed(2)}px)`;
    }

    /** 内容里的点 → 轨道上的 y（两头各留 12px 给刻度，不让它贴边） */
    const markY = (t: number) => (span ? MARK_ROOM + clamp(t / span, 0, 1) * (trackLen - MARK_ROOM * 2) : 0);

    function buildTicks() {
      marksEl.replaceChildren();
      ticks = [];
      for (const m of list) {
        const el = document.createElement('span');
        el.className = 'scroll-bar__tick';
        el.dataset.index = String(ticks.length);
        marksEl.append(el);
        ticks.push({ el, top: m.top, y: 0, mark: m });
      }
      reveal = ticks.map(() => 0);
    }

    // ---------------------------------------------------------------- 写
    // 位置：每一帧按 scrollTop 写 transform。窗口很小（滚动事件）也在写，所以拖动与键盘都跟得上。
    let paintedTop = -1;
    function paint() {
      if (!span) return;
      const range = Math.max(1, trackLen - len);
      const y = (top / span) * range;
      thumb.style.height = `${len.toFixed(2)}px`;
      thumb.style.transform = `translate3d(0, ${clamp(y, 0, range).toFixed(2)}px, 0)`;
      paintedTop = top;
    }

    /** 视图 30% 处，已经过去的地标里最后一条 */
    function activeTick() {
      const probe = top + view * 0.3;
      let hit = -1;
      for (let i = 0; i < ticks.length; i++) if (ticks[i].top <= probe) hit = i;
      return hit;
    }

    function kick() {
      idleAt = performance.now() + 300;
      if (!raf) raf = requestAnimationFrame(frame);
    }

    let last = 0;
    function frame(t: number) {
      raf = 0;
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 1 / 60;
      last = t;
      if (top !== paintedTop) paint();
      if (Math.abs(len - next) > 0.05) {
        len = reduced() ? next : lerp(len, next, 1 - Math.exp(-LEN_K * dt));
        if (Math.abs(len - next) <= 0.05) len = next;
        paint();
        kick();
      }

      // 地标：整组 180ms 淡入，刻度 30ms 一条；码头式放大只随指针
      const want = over || dragging ? 1 : 0;
      if (strength !== want) {
        strength = reduced() ? want : lerp(strength, want, 1 - Math.exp(-13 * dt));
        if (Math.abs(strength - want) < 0.004) strength = want;
        marksEl.style.opacity = strength.toFixed(3);
        marksEl.style.visibility = strength === 0 ? 'hidden' : 'visible';
        kick();
      }
      if (strength > 0) {
        const active = activeTick();
        for (let i = 0; i < ticks.length; i++) {
          const tk = ticks[i];
          const local = reduced() ? 1 : clamp((t - revealT0 - i * 30) / 180, 0, 1);
          if (local !== reveal[i]) {
            reveal[i] = local;
            tk.el.style.opacity = (local * strength).toFixed(3);
            if (local < 1) kick();
          }
          let w = 8;
          if (pointerY !== null && !reduced()) {
            const k = Math.max(0, 1 - Math.abs(pointerY - tk.y) / DOCK);
            w = 6 + 20 * Math.pow(k, 1.6);
          }
          tk.el.style.width = `${w.toFixed(2)}px`;
          tk.el.dataset.current = i === active ? 'true' : 'false';
        }
      }

      // 拖到轨道外：继续往那边滚，越远越快
      if (dragging && pointerY !== null) {
        const out = pointerY < 0 ? pointerY : pointerY > trackLen ? pointerY - trackLen : 0;
        if (out) {
          const speed = Math.sign(out) * Math.min(2.4, Math.abs(out) * 0.09) * span;
          scroll.write(clamp(top + speed * dt, 0, span));
        }
      }

      const busy = strength !== want || Math.abs(len - next) > 0.05 || dragging || (style === 'overlay' && awake);
      if (busy || t < idleAt) kick();
      else last = 0;
    }

    // ---------------------------------------------------------------- 显隐
    function show() {
      if (!span) return;
      window.clearTimeout(hideTimer);
      awake = true;
      thumb.dataset.awake = 'true';
      thumb.dataset.hidden = 'false';
      thumb.style.transitionDuration = '0ms';
      thumb.style.opacity = '';
      kick();
    }

    function scheduleHide() {
      if (style !== 'overlay') return;
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => {
        if (over || dragging) return;
        awake = false;
        thumb.dataset.awake = 'false';
        thumb.style.transitionDuration = reduced() ? '0ms' : `${OVERLAY_FADE}ms`;
        thumb.style.opacity = '0';
        fadeTimer = window.setTimeout(() => {
          if (!awake) thumb.dataset.hidden = 'true';
        }, reduced() ? 0 : OVERLAY_FADE);
        kick();
      }, 800);
    }

    /** 系统的滚动条画法换了（拔插鼠标、窗口重新获得焦点后重量）：立刻按新画法显/隐 */
    function syncStyle() {
      const nextStyle = getScrollbarStyle();
      if (nextStyle !== style) {
        style = nextStyle;
        thumb.dataset.ink = String(ink());
      }
      if (!span) {
        thumb.dataset.hidden = 'true';
        thumb.style.opacity = '0';
        area.dataset.scrollstyle = style;
        return;
      }
      area.dataset.scrollstyle = style;
      thumb.style.transitionDuration = '0ms';
      thumb.style.opacity = '';
      thumb.dataset.hidden = 'false';
      if (style !== 'overlay') {
        // 传统滚动条（含 Windows 11 占布局的细条）：滑块常显，和系统一致
        window.clearTimeout(hideTimer);
        window.clearTimeout(fadeTimer);
        fadeTimer = 0;
        show();
      } else if (over || dragging) {
        show();
      } else {
        show();
        scheduleHide();
      }
      kick();
    }

    // ---------------------------------------------------------------- 滚动
    // 一次滚动是「起步 → 一段段 → 停」。起步时让滑块出现；停 200ms 后，
    // 覆盖式平台再等 800ms 淡出。拖动中不重开倒计时。
    function onScroll() {
      const r = scroll.read();
      top = r.top;
      if (style !== getScrollbarStyle()) syncStyle();
      paint();
      if (dragging) {
        kick();
        return;
      }
      if (style === 'overlay' && !awake) show();
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        if (dragging || over) return;
        scheduleHide();
      }, 200);
      // 内容可能随滚动变高（图片、懒加载）：先按旧尺寸画，停稳后量一次
      window.clearTimeout(measureTimer);
      measureTimer = window.setTimeout(() => {
        measure();
        paint();
        kick();
      }, 90);
      kick();
    }

    // ---------------------------------------------------------------- 指针
    const localY = (e: PointerEvent) => e.clientY - bar.getBoundingClientRect().top;

    function onEnter(e: PointerEvent) {
      over = true;
      pointerY = localY(e);
      revealT0 = performance.now();
      pickTick(pointerY);
      show();
      kick();
    }

    function onLeave() {
      over = false;
      pointerY = null;
      hideHover();
      for (const t of ticks) t.el.dataset.near = 'false';
      thumb.dataset.hot = 'false';
      if (style === 'overlay' && !dragging) scheduleHide();
      kick();
    }

    function onMove(e: PointerEvent) {
      pointerY = localY(e);
      if (drag && e.pointerId === drag.id) {
        const dy = e.clientY - drag.y;
        scroll.write(clamp(drag.start + (dy / drag.range) * span, 0, span));
        kick();
        return;
      }
      thumb.dataset.hot = 'true';
      // 指针停在滑块附近时不弹卡：正对着滑块的人是在拖它，不是在看某一条
      if (overThumb()) {
        if (hoverIndex >= 0) {
          hoverIndex = -1;
          for (const t of ticks) t.el.dataset.near = 'false';
        }
        hideHover();
      } else {
        pickTick(pointerY);
      }
      kick();
    }

    function onDown(e: PointerEvent) {
      if (e.button !== 0 || !span) return;
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      pointerY = localY(e);
      const r = thumb.getBoundingClientRect();
      const onThumb = e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4;
      if (onThumb) {
        drag = { id: e.pointerId, y: e.clientY, start: top, range: Math.max(1, trackLen - len) };
        dragging = true;
        thumb.dataset.drag = 'true';
        show();
      } else {
        pageBy(e.clientY > r.bottom ? 0.9 : -0.9);
      }
      kick();
    }

    function onUp(e: PointerEvent) {
      if (drag) {
        draggedAt = performance.now();
        drag = null;
        dragging = false;
        thumb.dataset.drag = 'false';
        if (style === 'overlay') scheduleHide();
      }
      if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
      kick();
    }

    // ---------------------------------------------------------------- 点轨道翻页
    let page: { from: number; to: number; t0: number } | null = null;

    function pageBy(fraction: number) {
      const to = clamp(top + view * fraction, 0, span);
      if (reduced()) {
        scroll.write(to);
        return;
      }
      page = { from: top, to, t0: performance.now() };
      if (!pageRaf) pageRaf = requestAnimationFrame(pageFrame);
    }

    function pageFrame(t: number) {
      pageRaf = 0;
      if (!page) return;
      const k = clamp((t - page.t0) / 260, 0, 1);
      scroll.write(lerp(page.from, page.to, 1 - Math.pow(1 - k, 3)));
      if (k < 1) pageRaf = requestAnimationFrame(pageFrame);
      else page = null;
    }

    // ---------------------------------------------------------------- 地标
    function pickTick(y: number) {
      let best = -1;
      let bestD = 13;
      for (let i = 0; i < ticks.length; i++) {
        const d = Math.abs(y - ticks[i].y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      for (let i = 0; i < ticks.length; i++) ticks[i].el.dataset.near = i === best ? 'true' : 'false';
      if (best === hoverIndex) {
        if (best >= 0) placeCard(ticks[best].el);
        return;
      }
      hoverIndex = best;
      if (best >= 0) openCard(best);
      else hideHover();
    }

    function openCard(i: number) {
      const tk = ticks[i];
      if (!tk || (!tk.mark.label && !tk.mark.detail)) {
        hideHover();
        return;
      }
      if (cardIndex !== i) {
        cardIndex = i;
        card.replaceChildren(cardBody(tk.mark));
        card.dataset.open = 'true';
      }
      placeCard(tk.el);
    }

    function cardBody(m: ScrollMark) {
      const box = document.createElement('div');
      box.className = 'scroll-bar__card-body';
      if (m.label) {
        const h = document.createElement('div');
        h.className = 'scroll-bar__card-title';
        h.textContent = m.label;
        box.append(h);
      }
      if (m.detail) {
        const p = document.createElement('p');
        p.className = 'scroll-bar__card-detail';
        p.textContent = m.detail;
        box.append(p);
      }
      if (m.tag) {
        const tag = document.createElement('span');
        tag.className = 'scroll-bar__card-tag';
        tag.textContent = m.tag;
        box.append(tag);
      }
      return box;
    }

    /** 指针是否正压在滑块上（上下各留 6px） */
    function overThumb() {
      if (!span) return false;
      const y = (top / span) * Math.max(1, trackLen - len);
      return pointerY !== null && pointerY >= y - 6 && pointerY <= y + len + 6;
    }

    /** 卡：离右缘 44px，垂直对齐刻度；越界时夹回视图里 */
    function placeCard(anchor: HTMLElement) {
      const a = anchor.getBoundingClientRect();
      const b = area.getBoundingClientRect();
      const w = card.offsetWidth;
      const h = card.offsetHeight;
      const left = clamp(b.width - CARD_GAP - w, 8, Math.max(8, b.width - w - 8));
      const y = clamp(a.top + a.height / 2 - b.top - h / 2, 8, Math.max(8, b.height - h - 8));
      card.style.transform = `translate3d(${left.toFixed(0)}px, ${y.toFixed(0)}px, 0)`;
    }

    function hideHover() {
      hoverIndex = -1;
      cardIndex = -1;
      card.dataset.open = 'false';
    }

    function onClick() {
      if (performance.now() - draggedAt < 350 || dragging || !span) return;
      // 点在滑块与轨道之间：不翻页，也不跳刻度
      if (hoverIndex < 0 && overThumb()) return;
      if (hoverIndex >= 0 && ticks[hoverIndex]) {
        const mark = ticks[hoverIndex].mark;
        const to = clamp(mark.top - 24, 0, span);
        scroll.to(to, !reduced());
        onSelectRef.current?.(mark);
      }
    }

    // ---------------------------------------------------------------- 监听
    const ro = new ResizeObserver(() => {
      measure();
      paint();
      kick();
    });
    ro.observe(area);
    if (scroller) {
      ro.observe(scroller);
      if (scroller.firstElementChild) ro.observe(scroller.firstElementChild);
    }
    const unsubStyle = subscribeScrollbarStyle(() => {
      measure();
      paint();
      syncStyle();
    });
    const onMotion = () => {
      len = next;
      strength = over || dragging ? 1 : 0;
      reveal = ticks.map(() => strength);
      if (!strength) hideHover();
      kick();
    };
    const onTheme = () => {
      thumb.dataset.ink = String(ink());
    };
    const onPageResize = () => {
      if (!viewport) return;
      measure();
      paint();
      kick();
    };
    const unlisten = scroll.listen(onScroll);

    bar.addEventListener('pointerenter', onEnter);
    bar.addEventListener('pointerleave', onLeave);
    bar.addEventListener('pointermove', onMove);
    bar.addEventListener('pointerdown', onDown);
    bar.addEventListener('pointerup', onUp);
    bar.addEventListener('pointercancel', onUp);
    bar.addEventListener('click', onClick);
    reduceMq.addEventListener('change', onMotion);
    themeMq.addEventListener('change', onTheme);
    if (viewport) window.addEventListener('resize', onPageResize);

    buildTicks();
    measure();
    settled = true;
    syncStyle();
    paint();
    if (!span) thumb.style.visibility = 'hidden';

    return () => {
      ro.disconnect();
      unsubStyle();
      unlisten();
      bar.removeEventListener('pointerenter', onEnter);
      bar.removeEventListener('pointerleave', onLeave);
      bar.removeEventListener('pointermove', onMove);
      bar.removeEventListener('pointerdown', onDown);
      bar.removeEventListener('pointerup', onUp);
      bar.removeEventListener('pointercancel', onUp);
      reduceMq.removeEventListener('change', onMotion);
      themeMq.removeEventListener('change', onTheme);
      window.removeEventListener('resize', onPageResize);
      cancelAnimationFrame(raf);
      cancelAnimationFrame(pageRaf);
      window.clearTimeout(hideTimer);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(settleTimer);
      window.clearTimeout(measureTimer);
    };
    // marks 以 marksKey 为准：内容变了由使用处换 key 重挂
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, viewport, label, reserveGutter, marksKey]);

  const rail = (
    <div
      ref={barRef}
      className="scroll-bar"
      aria-hidden="true"
      style={
        {
          '--scroll-inset': `${INSET}px`,
          '--scroll-thumb-w': `${THUMB_W}px`,
        } as CSSProperties
      }
    >
      <div className="scroll-bar__marks" ref={marksRef} />
      <div className="scroll-bar__rail" ref={railRef}>
        <div
          className="scroll-bar__thumb"
          ref={thumbRef}
          data-awake="false"
          data-hidden="false"
          data-drag="false"
          data-hot="false"
        />
      </div>
    </div>
  );

  const card = <div className="scroll-bar__card" ref={cardRef} aria-hidden="true" data-open="false" />;

  // 页面标尺：不包住任何内容，只是视口右缘的一层
  if (viewport) {
    return (
      <div
        ref={areaRef}
        className={['scroll-area', 'scroll-area--viewport', className].filter(Boolean).join(' ')}
        data-scrollstyle={getScrollbarStyle()}
      >
        {rail}
        {card}
      </div>
    );
  }

  return (
    <div ref={areaRef} className={['scroll-area', className].filter(Boolean).join(' ')} data-scrollstyle={getScrollbarStyle()}>
      {owner ? (
        children
      ) : (
        <div
          ref={scrollerRef}
          className={['scroll-scroller', scrollerClassName].filter(Boolean).join(' ')}
          data-scroll-owner=""
        >
          {children}
        </div>
      )}
      {/* 标尺 aria-hidden、不可聚焦；读屏与键盘只认属主本身，地标内容另在使用处的导航里 */}
      {rail}
      {card}
    </div>
  );
}

/** 整页的细滚动条：挂在 <html> 之外的最后一层，固定不动 */
export function PageScrollBar({
  marks,
  marksKey,
}: {
  marks?: ScrollMark[];
  marksKey?: string | number;
}) {
  const owner = useRef<ScrollOwner>();
  if (!owner.current) owner.current = documentOwner();
  return <ScrollArea owner={owner.current} viewport marks={marks} marksKey={marksKey} />;
}
