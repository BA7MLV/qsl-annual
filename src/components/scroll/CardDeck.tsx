import { useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useI18n } from '../../i18n';
import {
  PIN_TOP_DESKTOP,
  SCENE,
  deckK,
  deckT,
  scrollScale,
  useSceneMode,
  useScrollProgress,
  useViewport,
} from '../../hooks/useScrollScene';

/**
 * 牌堆：3–6 件一次看一件的内容（这里是四张年度高光）。
 *
 * 牌叠在一起；每滚 420px 甩出一张，左右交替飞出：
 * x = side×t²×1000px，y = t(160t − 40)px，绕底边转 side×16°。
 * 甩完之后停留 240px，最后一张留在桌上。往回滚，甩出去的牌沿原路回来。
 *
 * 桌面：432×456、居中六列；手机：按视口收窄，图片先让高度。
 */

export interface DeckItem {
  id: string;
  label: string;
  value: string;
  sub: string;
  icon?: ReactNode;
  /** 牌面上的小图；给一个时辰，用同一套天色的图 */
  sky?: 'dawn' | 'noon' | 'dusk' | 'night';
  /** 或者直接给一张图 */
  picture?: ReactNode;
}

/** 设计稿牌宽 / 牌高 */
const CARD_MAX_W = 432;
const CARD_MAX_H = 456;

export function CardDeck({
  id,
  title,
  items,
  renderPlain,
}: {
  id?: string;
  title: string;
  items: DeckItem[];
  renderPlain: () => ReactNode;
}) {
  const mode = useSceneMode('pin');
  const { w, h } = useViewport();
  const { t } = useI18n();
  const sectionRef = useRef<HTMLElement | null>(null);
  const deckRef = useRef<HTMLDivElement | null>(null);
  const n = items.length;
  const pinned = mode === 'pinned';

  // 甩一张的距离；桌面上 1000px 的甩出幅度按牌宽缩放，手机上不飞出两倍屏宽
  const throwLen = pinned ? Math.round(SCENE.deck * scrollScale(h) * (h / 896)) : 0;
  const throwX = Math.round(Math.min(1000, Math.max(720, w * 0.9)));
  const travel = throwLen * Math.max(0, n - 1);

  useScrollProgress(sectionRef, pinned, pinned ? travel + SCENE.deckHold : undefined, (el, p) => {
    const cards = deckRef.current?.children;
    if (!cards) return;
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i] as HTMLElement;
      card.style.setProperty('--t', deckT(p, n, i).toFixed(4));
      card.style.setProperty('--k', deckK(p, n, i).toFixed(4));
      // 甩出去的牌不画、也不在 Tab 顺序里
      const gone = deckT(p, n, i) >= 1;
      if (card.dataset.gone !== String(+gone)) {
        card.dataset.gone = String(+gone);
        card.inert = gone;
      }
    }
  });

  const extra = pinned ? travel + SCENE.deckHold + SCENE.tail : 0;

  const style = {
    '--pin-top': `${PIN_TOP_DESKTOP}px`,
    '--throw': `${throwLen}px`,
    '--throw-x': `${throwX}px`,
    '--card-w': `min(${CARD_MAX_W}px, calc(100% - 32px))`,
    '--card-h-fit': `min(${CARD_MAX_H}px, calc(var(--svh-size) - var(--pin-top) - 140px))`,
  } as CSSProperties;

  return (
    <section id={id} ref={sectionRef} data-mode={mode} className="scene" style={style}>
      {pinned ? (
        <div style={{ height: `calc(var(--svh-size) + ${extra}px)` }}>
          <div className="scene-pin flex flex-col items-center justify-center gap-4 pb-4 pt-2">
            <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
            <div
              className="relative"
              style={{ width: 'var(--card-w)', height: 'calc(var(--card-h-fit) + 32px)', perspective: '1400px' }}
            >
              <div
                ref={deckRef}
                className="relative"
                style={{ height: 'var(--card-h-fit)' }}
                role="group"
                aria-label={t('a11y.deck.group')}
              >
                {items.map((item, i) => (
                  <div
                    key={item.id}
                    className="deck-card absolute inset-x-0 top-0"
                    style={{ '--i': i, height: 'var(--card-h-fit)' } as CSSProperties}
                  >
                    <DeckFace item={item} />
                  </div>
                ))}
              </div>
            </div>
            <div className="scene-rail w-24" aria-hidden="true">
              <span />
            </div>
          </div>
        </div>
      ) : (
        renderPlain()
      )}
    </section>
  );
}

function DeckFace({ item }: { item: DeckItem }) {
  const band = item.sky ? `${import.meta.env.BASE_URL}scene-band-${item.sky}.png` : null;
  return (
    // 引注放进牌面里：牌是叠着的，露在外面的引注会跟下一张的引注压在一起
    <div className="card flex h-full min-h-0 flex-col overflow-hidden !p-2">
      <div className="flex items-center gap-2 px-3 pb-1.5 pt-2 text-xs font-semibold tracking-[0.08em] text-[#6E6E73] dark:text-[#98989D]">
        <span className="h-px w-6 shrink-0 bg-black/20 dark:bg-white/25" aria-hidden="true" />
        <span className="truncate">{item.label}</span>
        {/* 副标题是补充，宁可挤掉自己的尾巴，也不换行压到图里 */}
        <span className="ml-auto shrink-0 whitespace-nowrap tabular-nums opacity-60">{item.sub}</span>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-inset bg-apple-bg dark:bg-white/[0.04]">
        {item.picture ?? (band ? <img src={band} alt="" className="h-full w-full object-cover" draggable={false} /> : null)}
      </div>
      <div className="flex items-end justify-between gap-3 px-3 pb-2 pt-4">
        <div className="min-w-0">
          <div className="text-xl font-bold tracking-tight" title={item.value}>
            {item.value}
          </div>
        </div>
        {item.icon ? <span className="mb-0.5 shrink-0 opacity-70">{item.icon}</span> : null}
      </div>
    </div>
  );
}
