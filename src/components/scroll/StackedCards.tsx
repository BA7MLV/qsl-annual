import { useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  PIN_TOP_DESKTOP,
  SCENE,
  scrollScale,
  stackK,
  useScrollProgress,
  useSceneMode,
  useViewport,
} from '../../hooks/useScrollScene';

/**
 * 堆叠卡片：3–5 件值得各占一屏的并列内容（这里是一年的四个章节）。
 *
 * 每张卡都钉住，比上一张低 16px，后一张盖住前一张，只露出 16px 的边。
 * 一张卡被后来的推进去时按 k 缩小、压暗；最后一张落位后停 320px，整叠一起离开。
 * 卡高 = min(720px, 视口高 − 钉住的顶 − (张数−1)·16px − 32px)，
 * 每张卡推进的距离跟着卡高走，所以任何屏幕上都装得进一屏。
 */

export interface StackItem {
  title: string;
  metric: string;
  line: string;
  /** 每张卡自己的低饱和底色 */
  tone: string;
  /** 卡面上的小图 */
  sky: 'dawn' | 'noon' | 'dusk' | 'night';
  /** 图里那支天线的位置，让图跟在文字后面对齐 */
  pictureAlign?: 'left' | 'right';
}

const STRIP = 16;
/** 设计稿的卡高上限 */
const MAX_CARD_H = 720;

export function StackedCards({
  id,
  title,
  items,
  renderPlain,
}: {
  id?: string;
  title: string;
  items: StackItem[];
  /** 普通版式：沿用页面原本的章节卡，内容一个字不改 */
  renderPlain: () => ReactNode;
}) {
  const mode = useSceneMode('pin');
  const { h } = useViewport();
  const sectionRef = useRef<HTMLElement | null>(null);
  const n = items.length;
  const pinned = mode === 'pinned';

  // 每张卡推进的距离：以 752px 为基准，按视口高缩放
  const play = pinned ? Math.round(SCENE.stack * scrollScale(h) * (h / 896)) : 0;
  const cardsRef = useRef<HTMLDivElement | null>(null);

  useScrollProgress(sectionRef, pinned, pinned ? play * (n - 1) : undefined, (el, p) => {
    const cards = cardsRef.current?.children;
    if (!cards) return;
    for (let i = 0; i < cards.length; i++) {
      (cards[i] as HTMLElement).style.setProperty('--k', stackK(p, n, i).toFixed(3));
    }
  });

  const extra = pinned ? play * Math.max(0, n - 1) + SCENE.stackHold + SCENE.tail : 0;

  const style = {
    '--pin-top': `${PIN_TOP_DESKTOP}px`,
    '--strip': `${STRIP}px`,
    '--card-h': `min(${MAX_CARD_H}px, calc(var(--svh-size) - var(--pin-top) - ${(n - 1) * STRIP}px - 32px))`,
  } as CSSProperties;

  if (!pinned) return <section id={id} data-mode={mode} className="scene">{renderPlain()}</section>;

  return (
    <section id={id} ref={sectionRef} data-mode={mode} className="scene" style={style}>
      <div style={{ height: `calc(var(--svh-size) + ${extra}px)` }}>
        <div className="scene-pin flex flex-col justify-center pb-4 pt-2">
          <h2 className="mb-3 px-1 text-2xl font-bold tracking-tight sm:mb-4">{title}</h2>
          <div ref={cardsRef} className="relative" style={{ height: `calc(var(--card-h) + ${(n - 1) * STRIP}px)` }}>
            {items.map((item, i) => (
              <article
                key={item.title}
                className={`stack-item r-continuous overflow-hidden rounded-[32px] border border-black/[0.06] ${item.tone} dark:border-white/[0.08]`}
                style={{ '--i': i } as CSSProperties}
              >
                <StackFace item={item} />
              </article>
            ))}
          </div>
          <div className="mt-3 px-1" aria-hidden="true">
            <div className="scene-rail w-full">
              <span />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function StackFace({ item }: { item: StackItem }) {
  const band = `${import.meta.env.BASE_URL}scene-band-${item.sky}.png`;
  return (
    <div className="grid h-full grid-rows-[auto_1fr_auto] gap-5 p-5 sm:p-7">
      <span className="sr-only">{item.metric}</span>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
        <div className="md:col-span-7">
          <div className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{item.title}</div>
          <p className="mt-4 max-w-[40ch] text-base leading-relaxed opacity-75">{item.line}</p>
        </div>
        <div className="md:col-span-5 md:self-end md:text-right">
          <div className="tnum font-mono text-xl font-bold tracking-tight sm:text-2xl">{item.metric}</div>
        </div>
      </div>
      <div
        className={[
          'relative overflow-hidden rounded-[18px]',
          'h-[clamp(96px,18vh,150px)] w-full',
          item.pictureAlign === 'right' ? 'md:ml-auto md:w-[58%]' : 'md:w-[58%]',
        ].join(' ')}
      >
        <img
          src={band}
          alt=""
          className="h-full w-full object-cover"
          draggable={false}
          style={{ objectPosition: item.pictureAlign === 'right' ? '70% 60%' : '30% 60%' }}
        />
      </div>
    </div>
  );
}
