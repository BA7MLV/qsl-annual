import { useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  PIN_TOP_DESKTOP,
  SCENE,
  smoothstep,
  scrollScale,
  useSceneMode,
  useScrollProgress,
  useViewport,
} from '../../hooks/useScrollScene';
import { useI18n } from '../../i18n';

/**
 * 图片展开：一张强图，把下一章打开（放在年度总览的最上面）。
 *
 * 开头：标题和一框 3:2 的画在中间一起出现，画只有一小框大。
 * 滚 900px：画框用 clip-path 从那块开到全屏、圆角收到 0，同时画从 1.2 收到 1，
 * 像在长大；标题以两倍速度淡出、上移 60px。之后停 300px。
 *
 * 景深三层：山脊（图里切出来的一层）在后，标题的脚被它挡住；一行小字在前。
 * 各自从自己的 scale 收进来（图与山脊 1.2，标题 1.25，小字 1.4）。
 * 到了全屏，图与山脊不动，标题以 0.25、小字以 0.5 的速度继续升。
 * 最后下一块从下面盖上来，圆角在最后 120px 里拉平，图压暗到 35% 黑。
 *
 * 写入的两个量：--e（0→1，画框长到全屏）与 --after（全屏之后又走了多远，单位 px）。
 * 矮窗口 / 减少动态：标题 + 通栏图，不钉、不展开。
 */

const ART = `${import.meta.env.BASE_URL}scene-horizon.png`;
const ART_MASK = `${import.meta.env.BASE_URL}scene-horizon-mask.png`;
/**
 * 画框：宽 584（2–9 列），高 292（2:1）。设计稿是 5:3 的 584×352，
 * 但这一页的标题要三行才放得下，2:1 的框能把标题、画框和一行小字一起装进一屏；
 * 长宽比更容易收进「像一扇窗」的样子。
 */
const FRAME_MAX_W = 584;
const FRAME_RATIO = 2;

export function ImageExpand({
  id,
  kicker,
  title,
  frontLine,
  children,
}: {
  id?: string;
  kicker: string;
  title: string;
  frontLine: string;
  /** 展开以后盖上来的一章 */
  children?: ReactNode;
}) {
  const mode = useSceneMode('pin');
  const { h } = useViewport();
  const { t } = useI18n();
  const sectionRef = useRef<HTMLElement | null>(null);
  const pinned = mode === 'pinned';

  const grow = pinned ? Math.round(SCENE.expand * scrollScale(h) * (h / 896)) : 0;
  const play = grow + SCENE.expandHold;

  useScrollProgress(sectionRef, pinned, pinned ? play : undefined, (el, p, _q, tailFrac) => {
    // 前 grow 像素：画长到全屏；之后：停住
    const e = smoothstep(Math.min(1, (p * play) / Math.max(1, grow)));
    el.style.setProperty('--e', e.toFixed(4));
    el.style.setProperty('--after', `${Math.round(Math.max(0, p * play - grow))}px`);
    // 最后 160px（离开前）：下一块从下面盖上来，圆角拉平、画压暗到 35% 黑
    const fold = Math.min(1, Math.max(0, (p - (1 - tailFrac)) / Math.max(1e-6, tailFrac)));
    el.style.setProperty('--q', fold.toFixed(4));
  });

  const style = {
    '--pin-top': `${PIN_TOP_DESKTOP}px`,
    '--grow': `${grow}px`,
    '--frame-w': `min(${FRAME_MAX_W}px, calc(100vw - 48px))`,
    '--frame-h': `min(${(FRAME_MAX_W / FRAME_RATIO).toFixed(1)}px, calc((100vw - 48px) / ${FRAME_RATIO.toFixed(4)}))`,
  } as CSSProperties;

  return (
    <section id={id} ref={sectionRef} data-mode={mode} className="scene expand-scene" style={style}>
      {pinned ? (
        <div style={{ height: `calc(var(--svh-size) + var(--grow) + ${SCENE.expandHold}px)` }}>
          <div className="scene-pin expand-stage">
            {/* 画：永远 cover 视口，由 clip-path 从画框开出去 */}
            <div className="expand-media">
              <img src={ART} alt="" className="expand-photo" draggable={false} />
              <img src={ART_MASK} alt="" className="expand-hills" draggable={false} />
            </div>
            {/* 在画后面的标题：脚被山脊挡住 */}
            {/* 画框里的一层浅暗：只在画还没长满时出现，让小字落在画框上也能读 */}
            <div className="expand-scrim" aria-hidden="true" />
            <h2 className="expand-title">
              <span className="expand-kicker">{kicker}</span>
              {title}
            </h2>
            {/* 在画前面的小字 */}
            <p className="expand-front">{frontLine}</p>
            <div
              className="absolute bottom-4 left-0 right-0 px-6"
              aria-hidden="true"
              style={{ opacity: 'calc(1 - var(--e, 0))' }}
            >
              <div className="scene-rail w-full">
                <span />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div>
          <div className="text-xs font-medium text-[#6E6E73] dark:text-[#98989D]">{kicker}</div>
          <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
          <p className="mt-3 text-sm leading-relaxed text-[#6E6E73] dark:text-[#98989D]">{frontLine}</p>
          {/* 普通版式：一张通栏图，不做景深 */}
          <img
            src={ART}
            alt={t('a11y.art.ridge')}
            className="-mx-4 mt-6 block w-[calc(100%+2rem)] max-w-none object-cover sm:-mx-6 sm:w-[calc(100%+3rem)]"
            style={{ aspectRatio: '3 / 2' }}
          />
          <div className="mt-6">{children}</div>
        </div>
      )}
    </section>
  );
}
