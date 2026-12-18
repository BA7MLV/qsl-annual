import { useRef } from 'react';
import type { ReactNode } from 'react';
import {
  PIN_TOP_DESKTOP,
  SCENE,
  scrollScale,
  useSceneMode,
  useScrollProgress,
  useViewport,
} from '../../hooks/useScrollScene';

/**
 * 钉住的画廊：5–12 件比屏幕宽、值得横着浏览的内容（这里是全频段战绩）。
 *
 * section 比一屏高出「一排宽 − 视口宽」，内容钉在顶上不动，
 * 滚动被原样译成横向位移 translateX(−p×溢出)：滚多少，走多少，没有缓动。
 * 走过最后一张就放手。钉住的距离控制在三屏以内；更多内容应该用网格。
 *
 * 手机上改成原生横向滚动行（snap 到每张卡），不钉、不接管手势。
 */

export interface GalleryItem {
  id: string;
}

const CARD_W = 280;
const GAP = 24;
const CARD_MAX_H = 520;
/** 主栏宽度（max-w-6xl）左右留边：sm 起是 px-6 */
const COLUMN = 1152;

export function PinnedGallery({
  id,
  title,
  items,
  renderCard,
}: {
  id?: string;
  title: string;
  items: GalleryItem[];
  renderCard: (item: GalleryItem, i: number) => ReactNode;
}) {
  const mode = useSceneMode('rail');
  const { w, h } = useViewport();
  const sectionRef = useRef<HTMLElement | null>(null);
  const pinned = mode === 'pinned';

  const cardW = Math.min(CARD_W, Math.max(220, w - 160));
  const rowW = items.length * cardW + Math.max(0, items.length - 1) * GAP;
  // 一排从主栏左缘出发；走完时最后一列落到主栏右缘（再往左让出一点，读起来是「放手」）
  const pad = w < 640 ? 16 : 24;
  const visible = Math.min(w, COLUMN) - pad * 2;
  const overflow = pinned ? Math.max(0, rowW - visible + 8) : 0;
  const play = Math.round(overflow * scrollScale(h) * (h / 896));

  useScrollProgress(sectionRef, pinned, pinned ? play : undefined);

  const extra = pinned ? play + SCENE.tail : 0;

  return (
    <section
      id={id}
      ref={sectionRef}
      data-mode={mode}
      className="scene"
      style={{
        '--pin-top': `${PIN_TOP_DESKTOP}px`,
        '--card-w': `${cardW}px`,
        '--gap': `${GAP}px`,
        '--row-w': `${rowW}px`,
        '--overflow': `${play}px`,
        '--card-h': `min(${CARD_MAX_H}px, calc(var(--svh-size) - var(--pin-top) - 220px))`,
      } as React.CSSProperties}
    >
      {pinned ? (
        <div style={{ height: `calc(var(--svh-size) + ${extra}px)` }}>
          <div className="scene-pin flex flex-col justify-center">
            <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
            <div
              className="mt-12 flex items-start"
              style={{
                gap: 'var(--gap)',
                width: 'var(--row-w)',
                transform: 'translate3d(calc(var(--p, 0) * var(--overflow) * -1), 0, 0)',
                willChange: 'transform',
              }}
            >
              {items.map((item, i) => (
                <div key={item.id} className="shrink-0" style={{ width: 'var(--card-w)' }}>
                  {renderCard(item, i)}
                </div>
              ))}
            </div>
            <div className="mt-6" aria-hidden="true">
              <div className="scene-rail w-full">
                <span />
              </div>
            </div>
          </div>
        </div>
      ) : mode === 'row' ? (
        // 手机：原生横向滚动；两边的留白用负外边距抵消，卡片仍从栏的左缘出发
        <div className="-mx-4 sm:-mx-6">
          <h2 className="mb-4 px-4 text-2xl font-bold tracking-tight sm:px-6">{title}</h2>
          <div className="scene-row flex snap-x snap-mandatory items-start gap-4 overflow-x-auto px-4 pb-2 sm:px-6">
            {items.map((item, i) => (
              <div key={item.id} className="w-[min(78vw,280px)] shrink-0 snap-start">
                {renderCard(item, i)}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div>
          <h2 className="mb-4 text-2xl font-bold tracking-tight">{title}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {items.map((item, i) => (
              <div key={item.id}>{renderCard(item, i)}</div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
