import { useRef } from 'react';
import type { CSSProperties } from 'react';
import {
  PIN_TOP_DESKTOP,
  SCENE,
  flowA,
  scrollScale,
  useSceneMode,
  useScrollProgress,
  useViewport,
} from '../../hooks/useScrollScene';

/**
 * 封面流：5–9 件同形状、一次只看一件的内容。
 *
 * a = clamp(滚动/每格停留, 0, n−1)，每两格之间 smoothstep，所以每一格都在中间停一小会儿。
 * 第 i 张：d = i − a → translateX = d×260px，rotateY = ±30°，scale = max(0.6, 1 − |d|×0.2)，
 * 遮罩 0.15×min(|d|,3)；透视 1400px；3.5 格以外不画。下面一排圆点按 1 − |i − a| 点亮。
 *
 * 手机：改成原生横向滚动行（一张一个大纲卡）。矮屏 / 减少动态：普通网格。
 */

/** 设计稿：封面 432、间距 260 */
const SIDE = 260;
const COVER = 432;

export interface FlowItem {
  id: string;
  title: string;
  /** 封面上的内容（只有名字，不放正文） */
  cover: React.ReactNode;
}

export function CoverFlow({
  id,
  title,
  items,
  renderCard,
  renderGrid,
}: {
  id?: string;
  title: string;
  items: FlowItem[];
  renderCard: (item: FlowItem, i: number) => React.ReactNode;
  /** 普通版式：沿用页面原来的网格 */
  renderGrid: () => React.ReactNode;
}) {
  const mode = useSceneMode('rail');
  const { w, h } = useViewport();
  const sectionRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dotsRef = useRef<HTMLDivElement | null>(null);
  const n = items.length;
  const pinned = mode === 'pinned';

  // 设计稿 432 的封面、260 的间距；张数多时把间距收拢，让左右各露出三张多一点
  const step = Math.round(SCENE.flow * scrollScale(h) * (h / 896));
  const travel = step * Math.max(0, n - 1);
  const sideRatio = SIDE / COVER; // 0.602
  // 最边上一张最多离中心 1.35 个封面宽（左右各露三张多一点）
  const span = Math.min(sideRatio, 2.05 / Math.max(1, n - 1));

  useScrollProgress(sectionRef, pinned, pinned ? travel : undefined, (el, p) => {
    const a = flowA(p, n);
    const stage = stageRef.current;
    if (stage) {
      for (let i = 0; i < stage.children.length; i++) {
        const card = stage.children[i] as HTMLElement;
        const d = i - a;
        card.style.setProperty('--d', d.toFixed(4));
        // 最靠中间的那张在最上面；3.5 格以外不画
        card.style.zIndex = String(Math.round(100 - Math.abs(d) * 10));
        card.dataset.hidden = String(+Math.abs(d) > 3.5);
      }
    }
    const dots = dotsRef.current;
    if (dots) {
      for (let i = 0; i < dots.children.length; i++) {
        (dots.children[i] as HTMLElement).style.setProperty('--r', Math.max(0, 1 - Math.abs(i - a)).toFixed(3));
      }
    }
  });

  const extra = pinned ? travel + SCENE.tail : 0;

  const style = {
    '--pin-top': `${PIN_TOP_DESKTOP}px`,
    '--cover': `min(${COVER}px, 48svh, 70vw)`,
    '--side': `calc(var(--cover) * ${span.toFixed(4)})`,
  } as CSSProperties;

  return (
    <section id={id} ref={sectionRef} data-mode={mode} className="scene" style={style}>
      {pinned ? (
        <div style={{ height: `calc(var(--svh-size) + ${extra}px)` }}>
          <div className="scene-pin flex flex-col items-center justify-center gap-5">
            <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
            <div
              ref={stageRef}
              className="relative mx-auto"
              style={{
                width: 'min(calc(100% - 32px), calc(var(--cover) * 4.2))',
                height: 'calc(var(--cover) + 24px)',
                perspective: '1400px',
              }}
            >
              {items.map((item) => (
                <div key={item.id} className="cover">
                  {renderCard(item, 0)}
                  <span className="cover-shade" aria-hidden="true" />
                </div>
              ))}
            </div>
            <div ref={dotsRef} className="flex items-center gap-2" aria-hidden="true">
              {items.map((item) => (
                <span key={item.id} className="flow-dot h-1.5 w-1.5 rounded-full bg-[#1D1D1F] dark:bg-white" />
              ))}
            </div>
          </div>
        </div>
      ) : mode === 'row' ? (
        <div className="-mx-4 sm:-mx-6">
          <h2 className="mb-4 px-4 text-2xl font-bold tracking-tight sm:px-6">{title}</h2>
          <div className="scene-row flex snap-x snap-mandatory items-start gap-4 overflow-x-auto px-4 pb-2 sm:px-6">
            {items.map((item) => (
              <div key={item.id} className="aspect-square w-[min(84vw,380px)] shrink-0 snap-start">
                {renderCard(item, 0)}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div>
          <h2 className="mb-4 text-2xl font-bold tracking-tight">{title}</h2>
          {renderGrid()}
        </div>
      )}
    </section>
  );
}
