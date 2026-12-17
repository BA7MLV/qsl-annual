/**
 * 滚动属主：一个自己的滚动元素，或者「整页」（document）。
 *
 * 整页滚动时（html/body 滚，浏览器负责），ScrollArea 不再藏一条自己的滚动条——
 * main.tsx 已经给 <html> 藏好了；它只负责在视口右缘画标尺。
 * 读到的是同一组数：scrollTop、可滚长度、可视高度。
 */

export interface ScrollOwner {
  el: HTMLElement | Window | Document;
  /** 读数：滚动位置 / 可滚长度 / 可视高度 / 内容总高 / 可视宽（不含占宽度的滚动条） */
  read(): { top: number; span: number; view: number; content: number; width: number };
  /** 写到某个滚动位置（native 一切照旧，只是换个 scrollTop） */
  write(top: number): void;
  /** 平滑滚动到某个位置（减少动态效果时由调用方退化为 write） */
  to(top: number, smooth: boolean): void;
  /** 监听滚动与尺寸变化 */
  listen(onChange: () => void): () => void;
}

export function elementOwner(el: HTMLElement): ScrollOwner {
  return {
    el,
    read: () => ({
      top: el.scrollTop,
      span: Math.max(0, el.scrollHeight - el.clientHeight),
      view: el.clientHeight,
      content: el.scrollHeight,
      width: el.clientWidth,
    }),
    write: (top) => {
      el.scrollTop = top;
    },
    to: (top, smooth) => {
      if (smooth) el.scrollTo({ top, behavior: 'smooth' });
      else el.scrollTop = top;
    },
    listen: (onChange) => {
      el.addEventListener('scroll', onChange, { passive: true });
      return () => el.removeEventListener('scroll', onChange);
    },
  };
}

export function documentOwner(): ScrollOwner {
  const html = () => document.documentElement;
  return {
    el: document,
    read: () => ({
      top: window.scrollY,
      span: Math.max(0, html().scrollHeight - window.innerHeight),
      view: window.innerHeight,
      content: html().scrollHeight,
      width: html().clientWidth,
    }),
    write: (top) => {
      window.scrollTo(0, top);
    },
    to: (top, smooth) => {
      if (smooth) window.scrollTo({ top, behavior: 'smooth' });
      else window.scrollTo(0, top);
    },
    listen: (onChange) => {
      window.addEventListener('scroll', onChange, { passive: true });
      window.addEventListener('resize', onChange);
      return () => {
        window.removeEventListener('scroll', onChange);
        window.removeEventListener('resize', onChange);
      };
    },
  };
}
