import { CooBird } from './CooBird';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import createGlobe, { type Globe } from 'cobe';
import { Dial, SatelliteArt, MoonArt, PropArt } from './SpaceArt';
import { useDark } from '../hooks/useDark';
import { useApp } from '../store';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { dateCn, fmtNumber } from '../lib/format';
import { asciiEarth } from '../lib/asciiEarth';
import { BuddyCard } from './BuddyCard';
import { useI18n, t, type Vars } from '../i18n';
import type { Lang } from '../i18n';
import { ease, journeyFrames, chapterMotion, propRoute, propMotion, spaceSteps, travelSteps, unusualProps } from '../lib/journey';
import type { BadgeSet, PropCode, YearStats } from '../lib/types';
import { drawTravel, compassPoints } from '../lib/travelArt';
import { drawPropPath, propPose, usesGlobeEffect } from '../lib/propPath';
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

export { chapterMotion } from '../lib/journey';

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

    const { satellite, moon: moonIndex, unusual: unusualIndex, unusualEnd, last: end } = spaceSteps(stats);
    const props = section.querySelectorAll<HTMLElement>('.flight-prop-slot');
    const modes = unusualProps(stats).list;
    const routes = modes.map(propRoute);
    const overlay = document.createElement('canvas');
    const needsOverlay = globe && !plain && (routes.some(Boolean) || travelSteps(stats).mileage > 0);
    const ctx = needsOverlay ? overlay.getContext('2d') : null;
    if (needsOverlay && !ctx) fail();
    if (ctx) {
      overlay.style.position = 'absolute';
      overlay.style.inset = '0';
      box.appendChild(overlay);
    }
    let frame = 0, last = -1, size = 0;
    const render = () => {
      frame = 0;
      const width = box.clientWidth;
      const travel = Math.max(1, section.offsetHeight - window.innerHeight);
      const step = plain ? 3 : Math.max(0, Math.min(end, -section.getBoundingClientRect().top / travel * end));
      if (last === step && width === size) return;
      const index = Math.round(step);
      const camera = frames(step);
      if (ctx) {
        if (size !== width) overlay.width = overlay.height = Math.round(width * Math.min(2, devicePixelRatio));
        const n = overlay.width;
        ctx.setTransform(n, 0, 0, n, n/2, n/2);
        ctx.clearRect(-.5, -.5, 1, 1);
        drawTravel(ctx, stats, step, dark, width);
      }
      if (!plain) {
        if (index !== Math.round(last)) setCurrent(index);
        chapters.forEach((chapter, i) => {
          const d = i - step;
          const { opacity, y } = chapterMotion(d);
          if (!opacity && chapter.style.opacity === '0') return;
          chapter.style.opacity = String(opacity);
          chapter.style.transform = 'translate3d(0,' + y + 'px,0)';
          chapter.style.setProperty('--seen', opacity ? 'visible' : 'hidden');
        });
        const show = (i: number) => ease(1 - Math.abs(step - i));
        const orbit = step - satellite;
        const moon = show(moonIndex);
        // 缺少定位信息时，给独立示意图留出空间。
        const odd = unusualIndex < 0 ? 0 : ease(1 - Math.max(0, unusualIndex - step, step - unusualEnd));
        const vars = {
          '--hours': show(1), '--bands': show(2), '--sat': show(satellite),
          '--orbit': orbit * 110 + 34 + 'deg', '--moon': moon,
          '--signal': ease((step - moonIndex + .55) * 1.55),
          '--unusual': ctx ? camera.lift / .13 : odd,
        };
        for (const [key, value] of Object.entries(vars)) section.style.setProperty(key, String(value));
        props.forEach((slot, k) => {
          const { enter, leave, alpha } = propMotion(step, unusualIndex, k);
          if (!alpha && slot.style.getPropertyValue('--live') === 'hidden') return;
          const phase = step - unusualIndex - 1 - k;
          const route = routes[k];
          let visibility = 1;
          if (ctx && route && alpha) {
            drawPropPath(ctx, modes[k].code, route, camera, phase, alpha, dark, width);
            if (usesGlobeEffect(modes[k].code)) {
              slot.style.setProperty('--live', 'hidden');
              return;
            }
            const pose = propPose(modes[k].code, route, camera, phase);
            const x = pose.x * width;
            const y = (pose.y + camera.lift - .0025 * pose.pivot + .377) * width;
            slot.style.transformOrigin = '50% ' + pose.pivot / 140 * 100 + '%';
            slot.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + pose.rotation + 'rad) scale(' + pose.scale + ')';
            visibility = pose.visibility;
          } else slot.style.removeProperty('transform');
          slot.style.setProperty('--phase', String(phase));
          slot.style.setProperty('--in', String(enter));
          slot.style.setProperty('--out', String(leave));
          slot.style.setProperty('--show', String(alpha * visibility));
          slot.style.setProperty('--live', alpha * visibility ? 'visible' : 'hidden');
        });
      } else {
        for (const key of ['--moon', '--hours', '--bands', '--sat', '--unusual']) section.style.setProperty(key, '0');
        chapters.forEach(chapter => {
          chapter.style.removeProperty('opacity');
          chapter.style.removeProperty('transform');
          chapter.style.removeProperty('--seen');
        });
      }
      globe?.update({ ...camera, ...(size === width ? {} : { width, height: width }) });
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
    window.scrollTo({ behavior: 'smooth', top: el.getBoundingClientRect().top + window.scrollY + (el.offsetHeight - window.innerHeight) * index / (el.querySelectorAll('.flight-chapter').length - 1) });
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
  const unusual = unusualProps(stats).list;
  const { mileage, rose } = travelSteps(stats);
  const travel = stats.travel;
  const bins = travel?.bearings ?? [];
  const total = bins.reduce((sum, n) => sum + n, 0);
  const maximum = Math.max(0, ...bins);
  const leaders = compassPoints.filter((_, i) => bins[i] === maximum);
  const laps = (travel?.km ?? 0) / 40075;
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
    /** 静态排版时特殊传播章节的插图；开场步没有插图 */
    prop?: PropCode | null;
  }> = [
    {
      id: 'qso', label: tr('journey.chapter.qso.label'), title: tr('journey.chapter.qso.title'), value: fmtNumber(stats.qsoTotal), unit: tr('journey.chapter.qso.unit'),
      text: <>{tr('journey.chapter.qso.text.pre', { date: dateCn(peak.date, lang) })}{fmtNumber(peak.count)}{tr('journey.chapter.qso.text.post')}</>,
      detail: <>{tr('journey.chapter.qso.qsl', { qsl: fmtNumber(stats.qslTotal), rate: stats.qslRate.toFixed(1) })}</>,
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
      text: !stats.dxccCount ? null : stats.continents.length > 0
        ? <>{tr('journey.chapter.grid.text', { dxcc: stats.dxccCount, continents: stats.continents.length })}</>
        : <>{tr('journey.chapter.grid.textNoCont', { dxcc: stats.dxccCount })}</>,
      detail: stats.myGrid ? <>{tr('journey.chapter.grid.detail', { grid: stats.myGrid })}</> : tr('journey.chapter.grid.noGrid'),
    } : stats.dxccCount > 0 ? {
      id: 'grid', label: tr('journey.chapter.grid.label'), title: tr('journey.chapter.dxcc.title'), value: fmtNumber(stats.dxccCount), unit: tr('journey.chapter.dxcc.unit'),
      text: <>{tr('journey.chapter.dxcc.text', { n: stats.dxccConfirmed })}</>, detail: tr('journey.chapter.dxcc.detail'),
    } : {
      id: 'peak', label: tr('story.fact.peak'), title: dateCn(peak.date, lang),
      value: fmtNumber(peak.count), unit: 'QSO',
      text: null, detail: null,
    },
    odx ? {
      id: 'odx', label: tr('journey.chapter.odx.label'), title: tr('journey.chapter.odx.title'), value: fmtNumber(odx.distanceKm), unit: tr('journey.chapter.odx.unit'),
      text: <>{tr('journey.chapter.odx.text', { date: dateCn(odx.date, lang), band: odx.band, mode: odx.mode, call: odx.call })}</>,
      detail: <>{tr(odx.inferredHome ? 'journey.chapter.odx.detailEstimated' : 'journey.chapter.odx.detail', {
        kind: tr(`odx.${odx.kind}`),
        sat: odx.satName ? tr('journey.chapter.odx.sat', { sat: odx.satName }) : '',
        surface: tr('odx.surface'), from: odx.myGrid, to: odx.grid,
      })}</>,
    } : {
      id: 'qsl', label: tr('journey.chapter.qsl.label'), title: tr('journey.chapter.qsl.title'), value: fmtNumber(stats.qslTotal), unit: tr('journey.chapter.qsl.unit'),
      text: <>{tr('journey.chapter.qsl.text', { rate: stats.qslRate.toFixed(1) })}</>,
      detail: tr('journey.chapter.odx.missing'),
    },
    ...(travel && mileage > 0 ? [{
      id: 'mileage', label: tr('journey.mileage.title'), title: tr('journey.mileage.title'),
      value: travel.km < 1 ? '< 1' : fmtNumber(Math.round(travel.km)), unit: 'km',
      text: laps >= .1 ? tr('journey.mileage.laps', { laps: fmtNumber(Number(laps.toFixed(1))) })
        : tr('journey.mileage.average', { km: fmtNumber(Number((travel.km / travel.count).toPrecision(3))) }),
      detail: tr('journey.mileage.coverage', { count: fmtNumber(travel.count), total: fmtNumber(stats.qsoTotal) }),
    }] : []),
    ...(rose > 0 ? [{
      id: 'rose', label: tr('journey.rose.label'), title: tr('journey.rose.title'),
      value: leaders.length === 1 ? leaders[0] : String(leaders.length),
      unit: leaders.length === 1 ? (bins.indexOf(maximum) * 22.5) + '°' : tr('journey.rose.tied'),
      text: tr(leaders.length === 1 ? 'journey.rose.share' : 'journey.rose.each', {
        count: fmtNumber(maximum), pct: (maximum / total * 100).toFixed(1),
      }),
      detail: tr('journey.rose.note', { total: fmtNumber(total) }),
    }] : []),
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
    // 特殊传播：先有一步开场（总数与方式名单），随后每种方式各占一步。
    // 文字与插图共用同一节奏，方式之间交叉淡入淡出
    ...(unusual.length ? [{
      id: 'unusual', prop: null, label: tr('journey.chapter.unusual.label'), title: tr('journey.chapter.unusual.title'),
      value: fmtNumber(unusual.reduce((sum, p) => sum + p.count, 0)), unit: tr('journey.chapter.unusual.unit'),
      text: (
        <span className="flight-prop-list">
          {unusual.map((p, i) => (
            <span key={p.code}>
              {tr(`journey.prop.${p.code}`)}{i < unusual.length - 1 && tr('common.list.sep')}
            </span>
          ))}
        </span>
      ),
      detail: tr('journey.prop.intro'),
    }] : []),
    ...unusual.map(p => {
      const route = propRoute(p);
      return {
        id: 'unusual-' + p.code, prop: p.code,
        label: tr(`journey.prop.${p.code}`), title: tr(`journey.prop.${p.code}`),
        value: fmtNumber(p.count), unit: tr('journey.chapter.unusual.unit'),
        text: <>{tr(`journey.prop.${p.code}.line`)}</>,
        detail: <>
          {tr('journey.prop.first', { name: tr('journey.prop.' + p.code), n: fmtNumber(p.count), date: dateCn(p.firstDate, lang), call: p.firstCall })}
          <div className="flight-bearing">{route
            ? tr('journey.prop.direction', { from: route.myGrid, to: route.grid, deg: Math.round(route.bearing) % 360 })
            : tr('journey.prop.diagram')}</div>
        </>,
      };
    }),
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
            {fallback && !plain && chapters[current]?.id === 'rose' && <StaticRose stats={stats} />}
            {fallback && chapters[current]?.id !== 'rose' && (chapters[current]?.id === 'buddy'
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
            {/* 奇遇章里出现过的每一种方式各有一张图，叠在同一位置。
                可见度由 useFlight 逐帧写入 --show，与章节文字共用同一节奏交叉过渡 */}
            {!plain && unusual.map(p => (
              <div className="flight-prop-slot" key={p.code} data-code={p.code}>
                {(fallback || !propRoute(p) || !usesGlobeEffect(p.code)) &&
                  <PropArt code={p.code} mapped={!fallback && !!propRoute(p)} />}
              </div>
            ))}
          </div>
          <div className="flight-copy">
            <h1 className="sr-only">{stats.callsign && <b>{stats.callsign}</b>} {stats.year} {tr('journey.suffix')}</h1>
            <div className="flight-stack">
              {chapters.map((chapter, i) => {
                return (
                <article className="flight-chapter" data-chapter={chapter.id} key={chapter.id} aria-hidden={!plain && i !== current}>
                  {plain && chapter.space === 'sat' && <div className="plain-space" aria-hidden="true"><SatelliteArt /></div>}
                  {plain && chapter.space === 'eme' && <div className="plain-space" aria-hidden="true"><MoonArt /></div>}
                  {plain && chapter.prop && <div className="plain-space" aria-hidden="true"><PropArt code={chapter.prop} /></div>}
                  {chapter.id === 'rose' && plain && <StaticRose stats={stats} />}
                  <h2>{chapter.title}</h2>
                  {chapter.id === 'rose' && <span className="sr-only">{bins.map((n, j) => compassPoints[j] + ' ' + n).join(', ')}</span>}
                  <div className="flight-metric">
                    <strong className="flight-value" style={chapter.id === 'mileage' && chapter.value.length > 10
                      ? { fontSize: 'min(' + (52 / chapter.value.length) + 'vw, 9svh, 80px)' }
                      : chapter.id === 'buddy' ? { fontSize: `min(${Math.min(7, 54 / chapter.value.length)}vw, 11svh, 112px)` } : undefined}>{chapter.value}</strong>
                    {chapter.unit && <span>{chapter.unit}</span>}
                  </div>
                  {chapter.text && <p>{chapter.text}</p>}
                  {chapter.detail && <div className="flight-detail">{chapter.detail}</div>}
                  {finish && chapter.id === 'buddy' && (plain || current === i) && (
                    <BuddyCard stats={stats} lang={lang} />
                  )}
                  {i === last && <button type="button" className="flight-finish" tabIndex={plain || current === last ? 0 : -1} onClick={finish}>
                    {tr('journey.next.summary')} <ArrowRight size={17} />
                  </button>}
                </article>
                );
              })}
            </div>
          </div>
        </div>
        {!plain && <nav aria-label={tr('journey.nav')}>
          <div className="flight-links">
            {/* 导航点：奇遇章的每一步合并成一个点，停在其中任何一步时都点亮 */}
            {chapters.map((chapter, i) => {
              const inOdd = chapter.id === 'unusual' || chapter.id.startsWith('unusual-');
              // 同一章的后续步不重复画点
              if (inOdd && chapter.id !== 'unusual') return null;
              // 奇遇章的这一个点覆盖从开场到最后一种方式的全部停留点
              let oddEnd = i;
              while (chapters[oddEnd + 1]?.id.startsWith('unusual-')) oddEnd++;
              const isOdd = inOdd && current >= i && current <= oddEnd;
              return (
                <button key={i} type="button" data-steps={inOdd ? i + ',' + oddEnd : i + ',' + i} aria-label={chapter.label} title={chapter.label} aria-current={isOdd || current === i ? 'step' : undefined} onClick={() => go?.(i)}>
                  <span />
                </button>
              );
            })}
          </div>

          <button type="button" className="flight-next" onClick={() => current === last ? finish?.() : go?.(current + 1)}>
            {current === last ? <>{tr('journey.next.summary')} <ArrowRight size={16}/></> : <>{tr('journey.next.scroll')} <ArrowDown size={16}/></>}
          </button>
        </nav>}
      </div>
    </section>
  );
}


function StaticRose({ stats }: { stats: YearStats }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dark = useDark();
  useEffect(() => {
    const c = ref.current?.getContext('2d');
    if (!c) return;
    c.setTransform(640, 0, 0, 640, 320, 320);
    c.clearRect(-.5, -.5, 1, 1);
    drawTravel(c, stats, travelSteps(stats).rose, dark, 280);
  }, [stats, dark]);
  return <canvas ref={ref} className="flight-static-rose" width={640} height={640} aria-hidden="true" />;
}
