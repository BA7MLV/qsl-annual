import { CooBird } from './CooBird';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import createGlobe, { type Globe } from 'cobe';
import { Dial, SatelliteArt, MoonArt } from './SpaceArt';
import { useDark } from '../hooks/useDark';
import { useApp } from '../store';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { dateCn, fmtNumber } from '../lib/format';
import { ease, journeyFrames, spaceSteps } from '../lib/journey';
import { fireHalo } from '../lib/halo';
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
  const finish = () => {
    if (!plain) fireHalo();
    setView('summary');
  };
  return <FlightStage {...{ stats, badges, plain, root, host, current, go, finish, fallback }} />;
}

// 交互回顾与分享视频使用同一棵组件树。导出时在横屏视口中排版，隐藏交互控件。
export function FlightStage({ stats, badges, plain = false, root, host, current = 0, go, finish, fallback }: {
  stats: YearStats;
  badges: BadgeSet;
  plain?: boolean;
  root?: React.Ref<HTMLElement>;
  host?: React.Ref<HTMLDivElement>;
  current?: number;
  go?: (index: number) => void;
  finish?: () => void;
  fallback?: boolean;
}) {
  const { odx, grids, bands, peak, night, satellites, emeCount } = stats;
  const topSat = satellites.byName?.[0];
  const chapters = [
    {
      label: '通联', title: '这一年，你完成了', value: fmtNumber(stats.qsoTotal), unit: '次通联',
      text: <>{dateCn(peak.date)} 最忙碌。仅这一天，你就完成了 {fmtNumber(peak.count)} 次通联。</>,
      detail: <>{fmtNumber(stats.qslTotal)} QSL　/　确认率 {stats.qslRate.toFixed(1)}%</>,
    },
    {
      label: '节奏', title: '这一年，电台响了', value: fmtNumber(stats.activeDays), unit: '天',
      text: <>本地时间 {String(night.peakHour).padStart(2, '0')}:00 到 {String(night.peakHour).padStart(2, '0')}:59 最活跃，共 {fmtNumber(night.peakHourCount)} 次。</>,
      detail: <>深夜通联占 {night.share.toFixed(1)}%</>,
    },
    {
      label: '频段', title: '最常用的波段', value: bands[0]?.band ?? '—', unit: '',
      text: <>你在这个波段通联了 {fmtNumber(bands[0]?.qso)} 次，占全年的 {bands[0]?.share.toFixed(1) ?? 0}%。</>,
      detail: <div className="band-key">{bands.slice(0, 3).map(b => <span key={b.band}>{b.band}</span>)}</div>,
    },
    grids.count ? {
      label: '足迹', title: '你的电波抵达了', value: fmtNumber(grids.count), unit: '个网格',
      text: <>共联络了 {stats.dxccCount} 个 DXCC 实体{stats.continents.length > 0 && '，分布在 ' + stats.continents.length + ' 个大洲'}。</>,
      detail: stats.myGrid ? <>主网格 {stats.myGrid}</> : 'Maidenhead 网格',
    } : {
      label: '足迹', title: '你的电波抵达了', value: fmtNumber(stats.dxccCount), unit: '个 DXCC 实体',
      text: <>其中 {stats.dxccConfirmed} 个实体已有确认。</>, detail: '日志中没有对方网格。',
    },
    odx ? {
      label: '最远', title: '最远的一次通联', value: fmtNumber(odx.distanceKm), unit: 'km',
      text: <>{dateCn(odx.date)}，你在 {odx.band} 波段用 {odx.mode} 联络到了 {odx.call}。</>,
      detail: <>{odx.myGrid}　→　{odx.grid}</>,
    } : {
      label: '确认', title: '收到了来自远方的', value: fmtNumber(stats.qslTotal), unit: '次确认',
      text: <>全年确认率 {stats.qslRate.toFixed(1)}%。</>,
      detail: '缺少成对网格，无法计算最远距离。',
    },
    ...(satellites.count ? [{
      label: '卫星', title: '通过卫星完成了', value: fmtNumber(satellites.count), unit: '次通联',
      text: topSat ? <>其中 {fmtNumber(topSat.count)} 次通过 {topSat.name} 完成。</> : '你把电波送上了地球轨道。',
      detail: satellites.names.length ? <>日志中共出现 {satellites.names.length} 颗卫星</> : '日志未注明卫星名称',
    }] : []),
    ...(emeCount ? [{
      label: '月球', title: '借月球反射，完成了', value: fmtNumber(emeCount), unit: '次通联',
      text: <>占全年通联的 {(emeCount / Math.max(stats.qsoTotal, 1) * 100).toFixed(1)}%。电波要在月面打个来回，耗时约 2.5 秒。</>,
      detail: '月球反射通联 · EME · 又称“月面反射”',
    }] : []),
    {
      label: '称号', title: '你的年度称号', value: badges.main.title, unit: '',
      text: badges.main.detail, detail: null,
    },
  ];
  const last = chapters.length - 1;
  return (
    <section ref={root} style={{ height: plain ? 'auto' : (100 + last * 80) + 'svh' }} className={plain ? 'flight plain' : 'flight'} aria-label="年度电波回顾">
      <div className="flight-stage night-sky">
        <header>
          <StationMark label={<>
            <span>{stats.callsign && stats.callsign + ' '}{stats.year}</span>
            <span className="station-suffix"> 年度电波回顾</span>
          </>} />
          <button type="button" id="skip-story" onClick={finish}>直接看年度总览 <ArrowRight size={15} /></button>
        </header>
        <div className="flight-body">
          <div className="flight-visual" aria-hidden="true">
            {!plain && <Dial stats={stats} />}
            <div className="flight-earth" ref={host} />
            {!fallback && (plain || current === last) && badges.all.some(b => b.id === 'coo') && <CooBird />}
            {fallback && <div className="flight-fallback">
              <span>{stats.callsign || stats.year}</span>
            </div>}
            {fallback && <p className="globe-unavailable">地球视图不可用，通联统计仍可查看</p>}
            {!plain && satellites.count > 0 && <div className="sat-orbit"><SatelliteArt /></div>}
            {!plain && !!emeCount && <>
              <svg className="lunar-path" viewBox="0 0 400 400" fill="none">
                <path d="M117 253L267 146L147 290" pathLength="1" stroke="currentColor" strokeWidth="1.6" />
              </svg>
              <MoonArt />
            </>}
          </div>
          <div className="flight-copy">
            <h1 className="sr-only">{stats.callsign && <b>{stats.callsign}</b>} {stats.year} 年度电波回顾</h1>
            <div className="flight-stack">
              {chapters.map((chapter, i) => (
                <article className="flight-chapter" key={chapter.label} aria-hidden={!plain && i !== current}>
                  {plain && chapter.label === '卫星' && <div className="plain-space" aria-hidden="true"><SatelliteArt /></div>}
                  {plain && chapter.label === '月球' && <div className="plain-space" aria-hidden="true"><MoonArt /></div>}
                  <h2>{chapter.title}</h2>
                  <div className="flight-metric">
                    <strong className="flight-value">{chapter.value}</strong>
                    {chapter.unit && <span>{chapter.unit}</span>}
                  </div>
                  <p>{chapter.text}</p>
                  {chapter.detail && <div className="flight-detail">{chapter.detail}</div>}
                  {i === last && <button type="button" className="flight-finish" tabIndex={plain || current === last ? 0 : -1} onClick={finish}>
                    查看年度总览 <ArrowRight size={17} />
                  </button>}
                </article>
              ))}
            </div>
          </div>
        </div>
        {!plain && <nav aria-label="回顾章节">
          <div className="flight-links">
            {chapters.map((chapter, i) => (
              <button key={i} type="button" aria-label={chapter.label} title={chapter.label} aria-current={current === i ? 'step' : undefined} onClick={() => go?.(i)}>
                <span />
              </button>
            ))}
          </div>

          <button type="button" className="flight-next" onClick={() => current === last ? finish?.() : go?.(current + 1)}>
            {current === last ? <>年度总览 <ArrowRight size={16}/></> : <>向下滑动 <ArrowDown size={16}/></>}
          </button>
        </nav>}
      </div>
    </section>
  );
}
