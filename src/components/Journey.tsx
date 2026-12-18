import { CooBird } from './CooBird';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import createGlobe, { type Globe } from 'cobe';
import { Dial, SatelliteArt, MoonArt } from './SpaceArt';
import { useDark } from '../hooks/useDark';
import { useApp } from '../store';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { dateCn, fmtNumber } from '../lib/format';
import { asciiEarth } from '../lib/asciiEarth';
import { BuddyCard } from './BuddyCard';
import { useI18n, t, type Vars } from '../i18n';
import type { Lang } from '../i18n';
import { ease, journeyFrames, spaceSteps } from '../lib/journey';
import type { BadgeSet, YearStats } from '../lib/types';
import { StationMark } from './RadioIntro';

export function flightGlobe(canvas: HTMLCanvasElement, initial: ReturnType<ReturnType<typeof journeyFrames>>,
  dark: boolean, width: number, ratio: number) {
  return createGlobe(canvas, {
    ...initial,
    width: width, height: width, devicePixelRatio: ratio,
    mapSamples: width < 420 ? 18000 : 34000, diffuse: 1.22,
    dark: dark ? 1 : .08, mapBrightness: dark ? 5 : 1.36,
    baseColor: dark ? [.16, .25, .42] : [.94, .96, 1],
    glowColor: dark ? [.05, .14, .34] : [.78, .84, .94],
    markerColor: dark ? [.29, .98, 1] : [.02, .31, .88], markerElevation: .012,
    arcColor: dark ? [.42, .88, 1] : [.06, .36, .94], arcWidth: .74, arcHeight: .32,
  });
}

export function chapterMotion(distance: number) {
  const d = Math.max(-.55, Math.min(.55, distance));
  return { opacity: 1 - ease((Math.abs(d) - .28) / .26), y: d * 76 };
}

function useFlight(stats: YearStats | null, plain: boolean) {
  const dark = useDark();
  const root = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const section = root.current, box = host.current;
    if (!section || !box || !stats) return;
    const canvas = document.createElement('canvas');
    box.appendChild(canvas);
    const frames = journeyFrames(stats, dark);
    const chapters = section.querySelectorAll<HTMLElement>('.flight-chapter');
    let globe: Globe | undefined;
    const fail = () => setFallback(true);
    canvas.addEventListener('webglcontextlost', fail);
    try {
      if (canvas.getContext('webgl2', { alpha: true, antialias: true, depth: false }) ||
          canvas.getContext('webgl', { alpha: true, antialias: true, depth: false })) {
        globe = flightGlobe(canvas, frames(plain ? 3 : 0), dark, box.clientWidth, Math.min(1.6, devicePixelRatio));
        setFallback(false);
      } else fail();
    } catch { fail(); }

    const { satellite, moon: moonIndex, last: end } = spaceSteps(stats);
    let frame = 0, last = -1, size = 0;
    const render = () => {
      frame = 0;
      const width = box.clientWidth;
      const travel = Math.max(1, section.offsetHeight - window.innerHeight);
      const step = plain ? 3 : Math.max(0, Math.min(end, -section.getBoundingClientRect().top / travel * end));
      if (last === step && width === size) return;
      const index = Math.round(step);
      if (!plain) {
        if (index !== Math.round(last)) setCurrent(index);
        chapters.forEach((chapter, i) => {
          const { opacity, y } = chapterMotion(i - step);
          chapter.style.opacity = String(opacity);
          chapter.style.transform = 'translateY(' + y + 'px)';
        });
        const show = (i: number) => ease(1 - Math.abs(step - i));
        const orbit = step - satellite;
        const moon = show(moonIndex);
        const vars = {
          '--hours': show(1), '--bands': show(2), '--sat': show(satellite),
          '--orbit': orbit * 110 + 34 + 'deg', '--moon': moon,
          '--signal': ease((step - moonIndex + .55) * 1.55),
        };
        for (const [key, value] of Object.entries(vars)) section.style.setProperty(key, String(value));
      } else {
        for (const key of ['--moon', '--hours', '--bands', '--sat']) section.style.setProperty(key, '0');
        chapters.forEach(chapter => {
          chapter.style.removeProperty('opacity');
          chapter.style.removeProperty('transform');
        });
      }
      globe?.update({ ...frames(step), ...(size === width ? {} : { width, height: width }) });
      last = step;
      size = width;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(render); };
    const resize = new ResizeObserver(schedule);
    resize.observe(box);
    resize.observe(section);
    if (!plain) window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    render();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost', fail);
      globe?.destroy();
      box.replaceChildren();
    };
  }, [stats, plain, dark]);

  const go = (index: number) => {
    const el = root.current!;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + (el.offsetHeight - window.innerHeight) * index / (el.querySelectorAll('.flight-chapter').length - 1) });
  };
  return { root, host, current, go, fallback };
}

export function Journey() {
  const { stats, badges, setView } = useApp();
  const plain = useMediaQuery('(prefers-reduced-motion: reduce), (max-height: 559px), (max-width: 350px)');
  const { root, host, current, go, fallback } = useFlight(stats, plain);
  if (!stats || !badges) return null;
  const finish = () => setView('summary');
  return <FlightStage {...{ stats, badges, plain, root, host, current, go, finish, fallback }} />;
}

// 交互回顾与分享视频使用同一棵组件树。导出时在横屏视口中排版，隐藏交互控件。
export function FlightStage({ stats, badges, plain = false, lang: forcedLang, root, host, current = 0, go, finish, fallback }: {
  stats: YearStats;
  badges: BadgeSet;
  plain?: boolean;
  /** 分享视频由 lib/reel/render 传入当前语言；交互回顾不传，跟随 store */
  lang?: Lang;
  root?: React.Ref<HTMLElement>;
  host?: React.Ref<HTMLDivElement>;
  current?: number;
  go?: (index: number) => void;
  finish?: () => void;
  fallback?: boolean;
}) {
  // 分享视频在 store 之外渲染 FlightStage，此时用传入的语言；交互回顾不传时跟随 store / useI18n
  const { lang: hookLang } = useI18n();
  const lang = forcedLang ?? hookLang;
  const tr = (key: string, vars?: Vars) => t(lang, key, vars);
  const { buddy } = stats;
  const { odx, grids, bands, peak, night, satellites, emeCount } = stats;
  const topSat = satellites.byName?.[0];
  const chapters: Array<{
    id: string;
    label: string;
    title: string;
    value: string;
    unit: string;
    text: React.ReactNode;
    detail: React.ReactNode;
    /** 静态排版（减少动态效果）时卫星 / 月球的插图位置；与 label 的界面语言无关 */
    space?: 'sat' | 'eme';
  }> = [
    {
      id: 'qso', label: tr('journey.chapter.qso.label'), title: tr('journey.chapter.qso.title'), value: fmtNumber(stats.qsoTotal), unit: tr('journey.chapter.qso.unit'),
      text: <>{tr('journey.chapter.qso.text.pre', { date: dateCn(peak.date, lang) })}{fmtNumber(peak.count)}{tr('journey.chapter.qso.text.post')}</>,
      detail: <>{fmtNumber(stats.qslTotal)} QSL　/　{tr('journey.chapter.qso.rate', { rate: stats.qslRate.toFixed(1) })}</>,
    },
    {
      id: 'rhythm', label: tr('journey.chapter.rhythm.label'), title: tr('journey.chapter.rhythm.title'), value: fmtNumber(stats.activeDays), unit: tr('journey.chapter.rhythm.unit'),
      text: <>{tr('journey.chapter.rhythm.text', { hour: String(night.peakHour).padStart(2, '0'), count: fmtNumber(night.peakHourCount) })}</>,
      detail: <>{tr('journey.chapter.rhythm.detail', { pct: night.share.toFixed(1) })}</>,
    },
    {
      id: 'band', label: tr('journey.chapter.band.label'), title: tr('journey.chapter.band.title'), value: bands[0]?.band ?? '—', unit: '',
      text: <>{tr('journey.chapter.band.text', { n: fmtNumber(bands[0]?.qso), pct: bands[0]?.share.toFixed(1) ?? 0 })}</>,
      detail: <div className="band-key">{bands.slice(0, 3).map(b => <span key={b.band}>{b.band}</span>)}</div>,
    },
    grids.count ? {
      id: 'grid', label: tr('journey.chapter.grid.label'), title: tr('journey.chapter.grid.title'), value: fmtNumber(grids.count), unit: tr('journey.chapter.grid.unit'),
      text: stats.continents.length > 0
        ? <>{tr('journey.chapter.grid.text', { dxcc: stats.dxccCount, continents: stats.continents.length })}</>
        : <>{tr('journey.chapter.grid.textNoCont', { dxcc: stats.dxccCount })}</>,
      detail: stats.myGrid ? <>{tr('journey.chapter.grid.detail', { grid: stats.myGrid })}</> : tr('journey.chapter.grid.noGrid'),
    } : {
      id: 'grid', label: tr('journey.chapter.grid.label'), title: tr('journey.chapter.dxcc.title'), value: fmtNumber(stats.dxccCount), unit: tr('journey.chapter.dxcc.unit'),
      text: <>{tr('journey.chapter.dxcc.text', { n: stats.dxccConfirmed })}</>, detail: tr('journey.chapter.dxcc.detail'),
    },
    odx ? {
      id: 'odx', label: tr('journey.chapter.odx.label'), title: tr('journey.chapter.odx.title'), value: fmtNumber(odx.distanceKm), unit: tr('journey.chapter.odx.unit'),
      text: <>{tr('journey.chapter.odx.text', { date: dateCn(odx.date, lang), band: odx.band, mode: odx.mode, call: odx.call })}</>,
      detail: <>{tr(`odx.${odx.kind}`)} {odx.satName} · {tr('odx.surface')} · {odx.myGrid} → {odx.grid}
        {odx.inferredHome && ` · ${tr('odx.estimated')}`}</>,
    } : {
      id: 'qsl', label: tr('journey.chapter.qsl.label'), title: tr('journey.chapter.qsl.title'), value: fmtNumber(stats.qslTotal), unit: tr('journey.chapter.qsl.unit'),
      text: <>{tr('journey.chapter.qsl.text', { rate: stats.qslRate.toFixed(1) })}</>,
      detail: tr('journey.chapter.odx.missing'),
    },
    ...(satellites.count ? [{
      id: 'sat', space: 'sat' as const, label: tr('journey.chapter.sat.label'), title: tr('journey.chapter.sat.title'), value: fmtNumber(satellites.count), unit: tr('journey.chapter.sat.unit'),
      text: topSat ? <>{tr('journey.chapter.sat.text', { n: fmtNumber(topSat.count), sat: topSat.name })}</> : tr('journey.chapter.sat.textGeneric'),
      detail: satellites.names.length ? <>{tr('journey.chapter.sat.detail', { n: satellites.names.length })}</> : tr('journey.chapter.sat.noDetail'),
    }] : []),
    ...(emeCount ? [{
      id: 'eme', space: 'eme' as const, label: tr('journey.chapter.eme.label'), title: tr('journey.chapter.eme.title'), value: fmtNumber(emeCount), unit: tr('journey.chapter.eme.unit'),
      text: <>{tr('journey.chapter.eme.text', { pct: (emeCount / Math.max(stats.qsoTotal, 1) * 100).toFixed(1) })}</>,
      detail: tr('journey.chapter.eme.detail'),
    }] : []),
    ...(buddy ? [{
      id: 'buddy', label: tr('journey.chapter.buddy.label'), title: tr('journey.chapter.buddy.title'),
      value: buddy.call, unit: '',
      text: tr('journey.chapter.buddy.text', { days: buddy.days, n: fmtNumber(buddy.count) }),
      detail: null,
    }] : []),
    {
      id: 'badge', label: tr('journey.chapter.badge.label'), title: tr('journey.chapter.badge.title'), value: badges.main.title, unit: '',
      text: badges.main.detail, detail: null,
    },
  ];
  const last = chapters.length - 1;
  return (
    <section ref={root} style={{ height: plain ? 'auto' : (100 + last * 80) + 'svh' }} className={plain ? 'flight plain' : 'flight'} aria-label={tr('journey.aria')}>
      <div className="flight-stage night-sky">
        <header>
          <StationMark label={<>
            <span>{stats.callsign && stats.callsign + ' '}{stats.year}</span>
            <span className="station-suffix"> {tr('journey.suffix')}</span>
          </>} />
          <button type="button" id="skip-story" onClick={finish}>{tr('journey.skip')} <ArrowRight size={15} /></button>
        </header>
        <div className="flight-body">
          <div className="flight-visual" aria-hidden="true">
            {!plain && <Dial stats={stats} />}
            <div className="flight-earth" ref={host} />
            {!fallback && (plain || current === last) && badges.all.some(b => b.id === 'coo') && <CooBird />}
            {fallback && (chapters[current]?.id === 'buddy'
              ? <pre className="buddy-earth">{asciiEarth.join('\n')}</pre>
              : <div className="flight-fallback"><span>{stats.callsign || stats.year}</span></div>)}
            {fallback && <p className="globe-unavailable">{tr('journey.globeUnavailable')}</p>}
            {!plain && satellites.count > 0 && <div className="sat-orbit"><SatelliteArt /></div>}
            {!plain && !!emeCount && <>
              <svg className="lunar-path" viewBox="0 0 400 400" fill="none">
                <path d="M117 253L267 146L147 290" pathLength="1" stroke="currentColor" strokeWidth="1.6" />
              </svg>
              <MoonArt />
            </>}
          </div>
          <div className="flight-copy">
            <h1 className="sr-only">{stats.callsign && <b>{stats.callsign}</b>} {stats.year} {tr('journey.suffix')}</h1>
            <div className="flight-stack">
              {chapters.map((chapter, i) => (
                <article className="flight-chapter" key={chapter.id} aria-hidden={!plain && i !== current}>
                  {plain && chapter.space === 'sat' && <div className="plain-space" aria-hidden="true"><SatelliteArt /></div>}
                  {plain && chapter.space === 'eme' && <div className="plain-space" aria-hidden="true"><MoonArt /></div>}
                  <h2>{chapter.title}</h2>
                  <div className="flight-metric">
                    <strong className="flight-value" style={chapter.id === 'buddy' ? { fontSize: `min(${Math.min(7, 54 / chapter.value.length)}vw, 11svh, 112px)` } : undefined}>{chapter.value}</strong>
                    {chapter.unit && <span>{chapter.unit}</span>}
                  </div>
                  <p>{chapter.text}</p>
                  {chapter.detail && <div className="flight-detail">{chapter.detail}</div>}
                  {finish && chapter.id === 'buddy' && (plain || current === i) && (
                    <BuddyCard stats={stats} lang={lang} />
                  )}
                  {i === last && <button type="button" className="flight-finish" tabIndex={plain || current === last ? 0 : -1} onClick={finish}>
                    {tr('journey.next.summary')} <ArrowRight size={17} />
                  </button>}
                </article>
              ))}
            </div>
          </div>
        </div>
        {!plain && <nav aria-label={tr('journey.nav')}>
          <div className="flight-links">
            {chapters.map((chapter, i) => (
              <button key={i} type="button" aria-label={chapter.label} title={chapter.label} aria-current={current === i ? 'step' : undefined} onClick={() => go?.(i)}>
                <span />
              </button>
            ))}
          </div>

          <button type="button" className="flight-next" onClick={() => current === last ? finish?.() : go?.(current + 1)}>
            {current === last ? <>{tr('journey.next.summary')} <ArrowRight size={16}/></> : <>{tr('journey.next.scroll')} <ArrowDown size={16}/></>}
          </button>
        </nav>}
      </div>
    </section>
  );
}
