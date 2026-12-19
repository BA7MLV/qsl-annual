import { wacCount } from '../lib/continents';
import { useNearViewport } from '../hooks/useNearViewport';
import { Component, Suspense, lazy, memo, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useApp } from '../store';
import { Button, Segmented } from './Button';
import { EaseWidth } from './EaseWidth';
import { EaseHeight } from './EaseHeight';
import { SpaceContacts } from './SpaceContacts';
import { BentoBands, BentoChapters, BentoCovers, BentoHighlights } from './Story';
import { continentLabel } from '../lib/stats';
import type { YearStats } from '../lib/types';
import { fmtKm, fmtNumber } from '../lib/format';
import { useI18n, isChinese } from '../i18n';
import { CountryLabel } from './CountryLabel';
import { I18nContext } from '../i18n/context';
import type { Lang } from '../i18n';
import {
  Film,
  Award,
  CalendarDays,
  Compass,
  Globe2,
  Radio,
  Satellite,
} from 'lucide-react';

// Chart.js 约 190 kB：只在真的进入总结页时才拉，引导页首屏不必为它买单
const VideoShare = lazy(() => import('./VideoShare'));
const BandBars = lazy(() => import('./Charts').then((m) => ({ default: m.BandBars })));
const ModeDonut = lazy(() => import('./Charts').then((m) => ({ default: m.ModeDonut })));
const Heatmap = memo(lazy(() => import('./Charts').then((m) => ({ default: m.Heatmap }))));
const HourLine = lazy(() => import('./Charts').then((m) => ({ default: m.HourLine })));
// cobe（WebGL 地球）约 16 kB：和图表一样只在总结页才拉
const GridGlobe = lazy(() => import('./GridGlobe').then((m) => ({ default: m.GridGlobe })));

function ProgressiveChart({ height, children }: { height: number; children: ReactNode }) {
  const { ref, ready } = useNearViewport();
  const placeholder = <div data-summary-pending="" className="skeleton-block w-full rounded-panel" style={{ height }} aria-hidden="true" />;
  return (
    <div ref={ref} style={{ minHeight: height }}>
      <ChartBoundary height={height}>
        {ready ? <Suspense fallback={placeholder}>{children}</Suspense> : placeholder}
      </ChartBoundary>
    </div>
  );
}

/**
 * 图表分块是懒加载的：部署换了文件名后，还停在旧页面的标签页会拉不到新 chunk。
 * 那种情况只该少一张图，不该让整页变白，所以这一层兜住错误。
 */
class ChartBoundary extends Component<
  { height: number; children: ReactNode },
  { failed: boolean }
> {
  static contextType = I18nContext;
  declare context: ReturnType<typeof useI18n>;
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div
          className="flex items-center justify-center rounded-panel text-[11px] text-[#6E6E73] dark:text-[#98989D]"
          style={{ height: this.props.height }}
        >
          {this.context.t('summary.chart.failed')}
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * 年度总览：从头到尾的 Bento 网格。
 *
 * 开场的大图、牌堆、封面流、钉住画廊、堆叠章节这些「一屏讲一件」的样式
 * 只属于引导页（见 Story.tsx）；到了这里，每块内容都老老实实落进格子里，
 * 一眼能扫完，也方便截图与海报对齐。
 */
export function Summary() {
  const { stats, badges, result, year, setYear, openShare, callsignOverride, setCallsignOverride } = useApp();
  const { t, lang } = useI18n();
  const [videoOpen, setVideoOpen] = useState(false);


  const years = useMemo(() => (result ? result.years.map((y) => y.year) : []), [result]);
  if (!stats || !badges || !result) return null;

  const shareActions = (
    <div className="flex flex-wrap items-center gap-2">
      <Button onClick={openShare}>{t('summary.share')}</Button>
      <Button variant="primary" icon={<Film size={15} />} onClick={() => setVideoOpen(true)}>
        {t('summary.share.video')}
      </Button>
    </div>
  );
  const wac = wacCount(stats.continents);
  const otherDistances = Object.values(stats.odxByKind).filter(row => row.kind !== stats.odx?.kind);
  const confirmedDxcc = stats.dxccConfirmed;
  const modeGroups = [
    { label: t('summary.modeGroup.DATA'), value: stats.modeGroups.DATA, color: 'bg-apple-blue' },
    { label: 'CW', value: stats.modeGroups.CW, color: 'bg-apple-indigo' },
    { label: t('summary.modeGroup.PHONE'), value: stats.modeGroups.PHONE, color: 'bg-apple-green' },
    { label: t('summary.modeGroup.OTHER'), value: stats.modeGroups.OTHER, color: 'bg-[#8E8E93]' },
  ];
  const groupTotal = Math.max(1, modeGroups.reduce((s, g) => s + g.value, 0));

  return (
    <div id="annual-summary" className="space-y-8">
      {videoOpen && (
        <Suspense fallback={<div role="status">{t('summary.video.preparing')}</div>}>
          <VideoShare stats={stats} badges={badges} close={() => setVideoOpen(false)} />
        </Suspense>
      )}
      {/* 标题栏 */}
      <header
        id="sec-overview"
        className="flex scroll-mt-20 flex-col justify-between gap-4 sm:flex-row sm:items-end"
      >
        {/* 移动端右上角有固定的玻璃菜单按钮，标题让出位置，避免被压住 */}
        <div className="pr-14 sm:pr-0">
          <div className="mb-1 flex items-center gap-2 text-xs text-[#6E6E73] dark:text-[#98989D]">
            <Radio size={13} />
            {stats.firstDate ? `${fmtDateShort(stats.firstDate)} — ${fmtDateShort(stats.lastDate)}` : ''}
          </div>
          {/* 移动端呼号太宽，拆成两行，避免「览」单独掉行 */}
          <h1 id="summary-title" className="scroll-mt-20 text-2xl font-bold tracking-tight sm:text-4xl">
            {/* 编辑态比静止态宽（输入框 + 确定）：宽度确实要变，但旁边这句是被连续推开，不是被弹开 */}
            <EaseWidth>
              <EditableCallsign
                value={stats.callsign}
                onChange={setCallsignOverride}
                overridden={Boolean(callsignOverride)}
              />
            </EaseWidth>
            {isChinese(lang) ? (
              <span className="hidden sm:inline">{t('summary.title.of')}</span>
            ) : (
              <span aria-hidden="true" className="hidden sm:inline"> </span>
            )}
            <span className="block sm:inline">
              <span className="tnum">{year}</span>
              {isChinese(lang) ? '' : ' '}
              {t('summary.title.suffix')}
            </span>
          </h1>
          <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">
            {t('summary.records', { records: fmtNumber(result.records), ms: result.elapsedMs })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {years.length > 1 && (
            <Segmented
              rounded="pill"
              options={years.slice(0, 4).map((y) => ({ value: String(y), label: String(y) }))}
              value={String(year)}
              onChange={(v) => setYear(Number(v))}
            />
          )}
          {shareActions}
        </div>
      </header>

      {/* Bento 主网格 */}
      <section
        aria-label={t('summary.aria.overview')}
        className="grid scroll-mt-20 grid-cols-1 gap-4 md:grid-cols-6 lg:grid-cols-12"
      >
        {/* 核心战绩 */}
        <div className="card flex flex-col justify-between p-5 md:col-span-6 lg:col-span-6">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div className="text-xl font-bold tracking-tight">
              {stats.dxccCount > 0 ? (
                <>
                  {t('summary.dxcc.reached')} <span className="text-apple-blue tnum">{stats.dxccCount}</span>{' '}
                  {t('summary.dxcc.entities', { n: stats.dxccCount })}
                  {stats.dxccMissing > 0 && (
                    <p className="mt-1 text-xs font-normal leading-relaxed tracking-normal text-[#6E6E73] dark:text-[#98989D]">
                      {t('summary.dxcc.note', { confirmed: confirmedDxcc, missing: stats.dxccMissing })}
                    </p>
                  )}
                </>
              ) : t('summary.aria.overview')}
            </div>
            {wac > 0 && (
            <span
              className={[
                'pill shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold',
                wac >= 6
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-black/[0.05] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#98989D]',
              ].join(' ')}
            >
              {wac >= 6
                ? t('summary.wac.done')
                : t('summary.wac.partial', { n: wac })}
            </span>
            )}
          </div>

          <div className="mb-5 grid grid-cols-3 gap-3">
            <Metric label={t('summary.metric.qso')} value={fmtNumber(stats.qsoTotal)} />
            <Metric label={t('summary.metric.qsl')} value={fmtNumber(stats.qslTotal)} tone="text-emerald-500" />
            <Metric label={t('summary.metric.rate')} value={`${stats.qslRate.toFixed(1)}%`} tone="text-apple-blue" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {stats.continents.length ? (
              stats.continents.map((c) => (
                <span
                  key={c}
                  className="pill rounded-full bg-apple-bg px-2.5 py-1 text-xs font-medium dark:bg-white/[0.06]"
                >
                  {continentLabel(c, lang)}
                </span>
              ))
            ) : (
              <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">{t('summary.noCont')}</span>
            )}
          </div>
        </div>

        {/* 频段 */}
        <div className="card p-5 md:col-span-6 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-lg font-bold tracking-tight">{t('summary.bands.title')}</div>
            <span className="text-xs text-[#6E6E73] dark:text-[#98989D]">
              {t('summary.bands.count', { n: stats.bands.length })}
            </span>
          </div>
          <ProgressiveChart height={208}>
            <BandBars bands={stats.bands} />
          </ProgressiveChart>
        </div>

        {/* 模式分布 */}
        <div className="card p-5 md:col-span-3 lg:col-span-4">
          <div className="mb-3 text-lg font-bold tracking-tight">{t('summary.modes.title')}</div>
          <ProgressiveChart height={188}>
            <ModeDonut modes={stats.modes} height={188} />
          </ProgressiveChart>
        </div>

        {/* ODX */}
        <div className="flex flex-col justify-between rounded-card bg-gradient-to-br from-[#007AFF] to-[#5856D6] p-5 text-white md:col-span-3 lg:col-span-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-white/80">{t('summary.odx.title')}</span>
            <Compass size={16} className="text-white/70" />
          </div>
          {stats.odx ? (
            <>
              <div className="my-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="break-all font-mono text-3xl font-bold tracking-tight">{stats.odx.call}</span>
                  <span className="rounded-full bg-white/20 px-2 py-1 text-xs">
                    {stats.odx.satName ? t('odx.kindWithSat', { kind: t(`odx.${stats.odx.kind}`), sat: stats.odx.satName }) : t(`odx.${stats.odx.kind}`)}
                  </span>
                </div>
                <div className="tnum mt-1 text-2xl font-semibold text-white/95">{fmtKm(stats.odx.distanceKm)}</div>
                <p className="mt-1 text-xs leading-relaxed text-white/90">
                  {stats.odx.inferredHome ? t('odx.note.estimated') : t('odx.note')}
                </p>
              </div>
              {otherDistances.map(row => (
                <div key={row.kind} className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
                  <span>{`${t(`odx.${row.kind}`)} ${row.call}${row.satName ? ` ${row.satName}` : ''}`}</span>
                  <span className="tnum font-semibold">{fmtKm(row.distanceKm)}</span>
                  {row.inferredHome && <span>{t('odx.estimated')}</span>}
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-white/15 pt-3 text-xs text-white/85">
                <span>
                  {t('odx.link', { band: stats.odx.band, mode: stats.odx.mode, from: stats.odx.myGrid, to: stats.odx.grid })}
                </span>
                <span>{fmtDateShort(stats.odx.date)}</span>
              </div>
            </>
          ) : (
            <div className="my-4 text-sm text-white/90">{t('summary.odx.missing')}</div>
          )}
        </div>

        {/* 称号 */}
        <div className="card flex flex-col justify-between p-5 md:col-span-6 lg:col-span-4">
          <div>
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-panel bg-amber-500/10">
                <span className="emoji-sticker text-3xl">{badges.main.icon}</span>
              </div>
              <div>
                <div className="inline-block text-lg font-bold leading-tight">{badges.main.title}</div>
                <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">{badges.main.short}</div>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {badges.all.slice(1, 4).map((b, i) => (
              <span
                key={`${b.id}-${i}`}
                className="pill inline-flex items-center gap-1.5 rounded-full border border-black/[0.05] bg-apple-bg px-2.5 py-1 text-xs dark:border-white/[0.08] dark:bg-white/[0.06]"
              >
                <span className="emoji-sticker text-sm">{b.icon}</span>
                <span className="font-medium">{b.title}</span>
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 电波抵达的地图：先从「电波落到哪儿」看起 */}
      <GridMapSection stats={stats} />
      <SpaceContacts stats={stats} />

      {/* 九格关键卡片 */}
      <BentoCovers stats={stats} badges={badges} />

      {stats.satellites.count > 0 ? <SatelliteSection stats={stats} /> : null}

      {/* 年度节奏 */}
      <section
        aria-label={t('summary.rhythm.aria')}
        className="grid scroll-mt-20 grid-cols-1 gap-4 md:grid-cols-6 lg:grid-cols-12"
      >
        <div className="card p-5 md:col-span-6 lg:col-span-8">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-lg font-bold tracking-tight">
              {t('summary.rhythm.peak.pre')}{' '}
              <span className="text-apple-blue">{String(stats.night.peakHour).padStart(2, '0')}:00</span>
              <span className="ml-1.5 text-xs font-normal text-[#6E6E73] dark:text-[#98989D]">
                {t('summary.rhythm.localAt', { zone: Intl.DateTimeFormat().resolvedOptions().timeZone })}
              </span>
            </div>
            <span className="pill rounded-full bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-apple-indigo">
              {t('summary.rhythm.night', { pct: stats.night.share.toFixed(0) })}
            </span>
          </div>
          <ProgressiveChart height={168}>
            <HourLine byHour={stats.byHour} height={168} />
          </ProgressiveChart>
        </div>

        <div className="card flex flex-col justify-between p-5 md:col-span-6 lg:col-span-4">
          <div className="mb-4 text-lg font-bold tracking-tight">{t('summary.rhythm.title')}</div>
          <div className="space-y-3">
            {modeGroups.map((g) => (
              <div key={g.label}>
                <div className="mb-1 flex justify-between text-xs">
                  <span className="font-medium">{g.label}</span>
                  <span className="tnum text-[#6E6E73] dark:text-[#98989D]">
                    {fmtNumber(g.value)} {((g.value / groupTotal) * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                  <div className={`h-full rounded-full ${g.color}`} style={{ width: `${(g.value / groupTotal) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-black/[0.06] pt-4 text-xs dark:border-white/[0.08]">
            <div>
              <div className="text-[#6E6E73] dark:text-[#98989D]">{t('summary.activeDays')}</div>
              <div className="tnum text-lg font-bold">{stats.activeDays}</div>
            </div>
            <div>
              <div className="text-[#6E6E73] dark:text-[#98989D]">{t('summary.weekendShare')}</div>
              <div className="tnum text-lg font-bold">{stats.weekendShare.toFixed(0)}%</div>
            </div>
          </div>
        </div>
      </section>

      <ActivityHeatmap stats={stats} />

      {/* 年度高光：Bento 网格 */}
      <BentoHighlights stats={stats} confirmedDxcc={confirmedDxcc} />

      {/* 全频段战绩：Bento 网格 */}
      <BentoBands stats={stats} />

      {/* 章节：Bento 网格 */}
      <BentoChapters stats={stats} />

      {/* 榜单 */}
      <section aria-label={t('summary.rank.aria')} className="grid scroll-mt-20 grid-cols-1 gap-4 lg:grid-cols-2">
        <div id="sec-rank" className="card scroll-mt-20 p-5">
          <div className="mb-3 flex items-center gap-2">
            <Globe2 size={15} className="text-apple-blue" />
            <div className="text-sm font-bold">{t('summary.countries.title')}</div>
          </div>
          {/* 榜单条数随年份变：高度连续跟过去，不把下面的章节扯着跳。空态外观不动（只一行提示） */}
          <EaseHeight>
            {stats.topCountries.length ? (
              <div className="space-y-2">
                {stats.topCountries.map((c) => (
                  <div key={c.country} className="flex items-center gap-3">
                    <div className="w-36 shrink-0 truncate text-xs"><CountryLabel country={c.country} lang={lang} /></div>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-apple-blue"
                        style={{ width: `${(c.count / stats.topCountries[0].count) * 100}%` }}
                      />
                    </div>
                    <div className="tnum w-10 text-right text-xs text-[#6E6E73] dark:text-[#98989D]">{c.count}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">{t('summary.countries.missing')}</div>
            )}
          </EaseHeight>
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center gap-2">
            <Award size={15} className="text-apple-orange" />
            <div className="text-sm font-bold">{t('summary.badges.title')}</div>
          </div>
          {/* 称号数随年份增减：卡片高度连续跟过去，不带着下面的章节一起跳 */}
          <EaseHeight>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {badges.all.map((b) => (
                <div key={b.id} className="inset-panel flex items-start gap-2 p-3">
                  <span className="emoji-sticker text-xl">{b.icon}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold">{b.title}</div>
                    <div className="truncate text-[11px] text-[#6E6E73] dark:text-[#98989D]">{b.short}</div>
                  </div>
                </div>
              ))}
            </div>
          </EaseHeight>
        </div>
      </section>

      <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
        <div className="flex items-center gap-2 text-xs text-[#6E6E73] dark:text-[#98989D]">
          <CalendarDays size={13} />
          {t('summary.footer', { year: stats.year, qso: fmtNumber(stats.qsoTotal), qsl: fmtNumber(stats.qslTotal) })}
        </div>
        {shareActions}
      </div>
    </div>
  );
}

function ActivityHeatmap({ stats }: { stats: YearStats }) {
  const { t } = useI18n();
  const [heatTip, setHeatTip] = useState<string>();
  return (
    <section id="sec-heatmap" aria-label={t('summary.heatmap.aria', { year: stats.year })} className="card scroll-mt-20 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-lg font-bold tracking-tight">
            {t('summary.heatmap.days.pre')}{' '}
            <span className="text-apple-blue tnum">{stats.activeDays}</span>{' '}
            {t('summary.heatmap.days.post')}
            <span className="ml-2 text-xs font-normal text-[#6E6E73] dark:text-[#98989D]">
              {t('summary.heatmap.coverage', { pct: ((stats.activeDays / 365) * 100).toFixed(0) })}
            </span>
          </div>
        </div>
        <div className="font-mono text-xs text-[#6E6E73] dark:text-[#98989D]">{heatTip ?? t('summary.heat.tip')}</div>
      </div>
      <ProgressiveChart height={160}>
        <Heatmap year={stats.year} daily={stats.dailyCounts} onHover={setHeatTip} />
      </ProgressiveChart>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#6E6E73] dark:text-[#98989D]">
        <span className="flex items-center gap-2">
          <span className="font-mono">{stats.firstDate ? `${fmtDateShort(stats.firstDate)}` : ''}</span>
          <span>→</span>
          <span className="font-mono">{stats.lastDate ? `${fmtDateShort(stats.lastDate)}` : ''}</span>
          <span className="ml-1">{t('summary.heatmap.peak', { n: fmtNumber(stats.peak.count) })}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="mr-1">{t('summary.heatmap.less')}</span>
          {[0, 1, 2, 3, 4].map((l) => (
            <span
              key={l}
              className="h-3 w-3 rounded-chip"
              style={{
                background:
                  l === 0
                    ? 'rgba(120,120,128,0.12)'
                    : ['rgba(0,122,255,0.22)', 'rgba(0,122,255,0.44)', 'rgba(0,122,255,0.68)', '#007AFF'][l - 1],
              }}
            />
          ))}
          <span className="ml-1">{t('summary.heatmap.more')}</span>
        </span>
      </div>
    </section>
  );
}

function SatelliteSection({ stats }: { stats: YearStats }) {
  const { t } = useI18n();
  const { count, names, byName } = stats.satellites;
  const top = byName?.slice(0, 6);
  const unnamed = byName ? count - byName.reduce((sum, satellite) => sum + satellite.count, 0) : 0;

  return (
    <section aria-labelledby="satellite-heading" className="card grid grid-cols-1 gap-5 p-5 lg:grid-cols-12 lg:gap-8">
      <div className="lg:col-span-4">
        <div className="mb-3 flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-panel bg-indigo-500/10 text-apple-indigo dark:text-indigo-300">
            <Satellite size={18} aria-hidden="true" />
          </span>
          <h2 id="satellite-heading" className="text-lg font-bold tracking-tight">{t('summary.sat.title')}</h2>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Metric label={t('summary.sat.qso')} value={fmtNumber(count)} />
          <Metric label={t('summary.sat.known')} value={fmtNumber(names.length)} />
        </div>
      </div>

      <div className="min-w-0 lg:col-span-8">
        {top?.length ? (
          <>
            <p className="mb-3 text-xs text-[#6E6E73] dark:text-[#98989D]">
              {t('summary.sat.rank')}
              {names.length > top.length ? t('summary.sat.rankTop', { n: top.length }) : ''}
              {t('summary.sat.ratio')}
            </p>
            <ol role="list" className="space-y-2.5">
              {top.map((sat, i) => {
                const share = (sat.count / count) * 100;
                return (
                  <li key={sat.name} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-baseline gap-x-2 gap-y-1 text-xs">
                    <span className="tnum text-[#6E6E73] dark:text-[#98989D]" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                    <span className="break-all font-mono font-semibold">{sat.name}</span>
                    <span className="tnum text-right">
                      {t('summary.sat.item', { n: fmtNumber(sat.count) })} <span className="ml-1 text-[#6E6E73] dark:text-[#98989D]">{share.toFixed(1)}%</span>
                    </span>
                    <div className="col-span-2 col-start-2 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]" aria-hidden="true">
                      <div className="h-full rounded-full bg-apple-indigo dark:bg-indigo-400" style={{ width: `${share}%` }} />
                    </div>
                  </li>
                );
              })}
            </ol>
          </>
        ) : !byName ? (
          <p className="text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
            {t('summary.sat.noBreakdown')}
          </p>
        ) : null}
        {unnamed > 0 ? (
          <p className={`${top?.length ? 'mt-3 ' : ''}text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]`}>
            {t('summary.sat.unnamed', { n: fmtNumber(unnamed) })}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/**
 * 地图这一块：左边是地图卡（文字 + 地球），右边是「通得最多的网格」榜单。
 * 日志里没有对方网格时整块换成一条说明：只画我一颗白点的球、和一列空榜单，
 * 都不该出现在这里。
 */
function GridMapSection({ stats }: { stats: YearStats }) {
  const { t } = useI18n();
  if (stats.gridPoints.length === 0) {
    // 三种「画不出来」不一样：没写字段、只写了我的网格、或者网格全在极区
    const polar = stats.grids.count > 0;
    const title = polar
      ? t('summary.grid.polar')
      : stats.myGrid
        ? t('summary.grid.noPartner')
        : t('summary.grid.empty');
    return (
      <section className="card p-5">
        <div className="mb-1 flex items-center gap-2 text-xs text-[#6E6E73] dark:text-[#98989D]">
          <Globe2 size={13} />
          {t('summary.grid.title')}
        </div>
        <div className="text-lg font-bold tracking-tight">{title}</div>
        <p className="mt-1.5 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
          {polar ? t('summary.grid.polarWhy') : t('summary.grid.whyNot')}
        </p>
      </section>
    );
  }

  const top = stats.gridPoints.slice(0, 6);
  const max = top.length ? top[0].count : 1;

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="card overflow-hidden lg:col-span-8">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-stretch sm:gap-6">
          <div className="flex min-w-0 flex-1 flex-col justify-center">
            <div className="mb-1 flex items-center gap-2 text-xs text-[#6E6E73] dark:text-[#98989D]">
              <Globe2 size={13} />
              {t('summary.grid.title')}
            </div>
            <div className="text-lg font-bold tracking-tight">
              {t('summary.grid.lead.pre')}{' '}
              <span className="text-apple-blue tnum">{stats.grids.count}</span>{' '}
              {t('summary.grid.lead.post', { n: stats.grids.count })}
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-3 text-xs">
              <div>
                <dt className="text-[#6E6E73] dark:text-[#98989D]">{t('summary.grid.myGrid')}</dt>
                <dd className="mt-0.5 font-mono text-base font-bold">{stats.myGrid || '—'}</dd>
              </div>
              <div>
                <dt className="text-[#6E6E73] dark:text-[#98989D]">{t('summary.grid.continents')}</dt>
                <dd className="tnum mt-0.5 text-base font-bold">{stats.continents.length || '—'}</dd>
              </div>
              <div>
                <dt className="text-[#6E6E73] dark:text-[#98989D]">{t('summary.grid.farthest')}</dt>
                <dd className="mt-0.5 font-mono text-base font-bold">{stats.odx?.grid ?? '—'}</dd>
              </div>
            </dl>
          </div>
          <div className="shrink-0 self-center sm:self-stretch" style={{ width: 'min(260px, 100%)' }}>
            <ProgressiveChart height={260}>
              <GridGlobe stats={stats} height={260} />
            </ProgressiveChart>
          </div>
        </div>
      </div>

      <div className="card flex flex-col justify-between p-5 lg:col-span-4">
        <div>
          <div className="mb-3 flex items-center gap-2">
            <Compass size={15} className="text-apple-blue" />
            <div className="text-sm font-bold">{t('summary.grid.topTitle')}</div>
          </div>
          <div className="space-y-2">
            {top.map((g) => (
              <div key={g.grid} className="flex items-center gap-3">
                <div className="w-12 shrink-0 font-mono text-xs font-semibold">{g.grid}</div>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-apple-blue"
                    style={{ width: `${(g.count / max) * 100}%` }}
                  />
                </div>
                <div className="tnum w-10 text-right text-xs text-[#6E6E73] dark:text-[#98989D]">{g.count}</div>
              </div>
            ))}
          </div>
        </div>
        {stats.odx && (
          <div className="mt-4 border-t border-black/[0.06] pt-3 text-xs dark:border-white/[0.08]">
            <span className="text-[#6E6E73] dark:text-[#98989D]">{t('summary.grid.farthestOne')}</span>
            <span className="font-semibold">{stats.odx.grid}</span>
            <span className="tnum ml-1 text-[#6E6E73] dark:text-[#98989D]">{fmtKm(stats.odx.distanceKm)}</span>
          </div>
        )}
      </div>
    </section>
  );
}

function Metric({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="inset-panel p-4">
      <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">{label}</div>
      <div className={`tnum mt-1 text-2xl font-bold tracking-tight ${tone}`}>{value}</div>
    </div>
  );
}

function EditableCallsign({
  value,
  onChange,
  overridden,
}: {
  value: string;
  onChange: (v: string) => void;
  overridden: boolean;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const startEdit = () => {
    setDraft(value);
    setEditing(true);
  };
  const stopEdit = () => setEditing(false);

  if (!editing) {
    return (
      <button
        type="button"
        title={t('summary.callsign.edit')}
        onClick={startEdit}
        className="rounded-panel font-mono underline decoration-dotted decoration-black/20 underline-offset-4 transition hover:text-apple-blue dark:decoration-white/20"
      >
        {value || t('summary.callsign.placeholder')}
        {!overridden && !value && <span className="ml-1 text-xs font-normal">{t('summary.callsign.noStation')}</span>}
      </button>
    );
  }

  // 两种状态都占满标题这一行（1lh = 标题自己的行高），并且按 top 对齐：
  // inline-flex 的默认基线会比标题基线低 1px，把整块标题撑高 1–2px；
  // 用 top 让这一行的高度与静止态完全一致，标题下面的内容不会跟着下移。
  // 宽度由外面的 EaseWidth 连续跟过去，旁边那句是被平滑推开，不是弹开。
  return (
    <span className="inline-flex h-[1lh] items-center gap-1 align-top">
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value.toUpperCase())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            onChange(draft.trim());
            stopEdit();
          }
          if (e.key === 'Escape') stopEdit();
        }}
        className="h-full w-40 rounded-panel border border-black/10 bg-transparent px-2 font-mono text-2xl leading-[inherit] outline-none focus:ring-2 focus:ring-apple-blue dark:border-white/15"
      />
      <Button
        variant="tertiary"
        className="!h-full !px-2 !text-xs"
        onClick={() => {
          onChange(draft.trim());
          stopEdit();
        }}
      >
        {t('common.confirm')}
      </Button>
    </span>
  );
}

function fmtDateShort(yyyymmdd: string | null | undefined): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) return '—';
  return `${Number(yyyymmdd.slice(4, 6))}/${Number(yyyymmdd.slice(6, 8))}`;
}
