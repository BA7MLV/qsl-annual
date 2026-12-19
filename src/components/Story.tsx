import type { ReactNode } from 'react';
import type { BadgeSet, BandStat, YearStats } from '../lib/types';
import { bandRank, dateCn, fmtKm, fmtNumber } from '../lib/format';
import { t, useI18n, type Lang } from '../i18n';
import { Flame, Globe2, TrendingUp, Zap } from 'lucide-react';
import { CoverDither, type CoverArtId } from './CoverDither';

/**
 * 年度高光 / 九张封面 / 四个章节 / 全频段战绩，各自只有一份数据，
 * 总结页用 Bento 网格展示，滚动回顾由 Journey 独立呈现。
 * 数据放在这里而不是两个页面各写一遍，免得两边说法慢慢走散。
 */

export interface HighlightItem {
  id: string;
  label: string;
  value: string;
  sub: string;
  icon: ReactNode;
  /** Bento 网格里图标那块底色 */
  tint: string;
  /** 牌面上的小图：同一套天色 */
  sky: 'dawn' | 'noon' | 'dusk' | 'night';
}

export interface CoverItem {
  id: CoverArtId;
  title: string;
  big: string;
  line: string;
}

export interface ChapterItem {
  title: string;
  metric: string;
  line: string;
  tone: string;
  sky: 'dawn' | 'noon' | 'dusk' | 'night';
  pictureAlign: 'left' | 'right';
}


export function buildHighlights(stats: YearStats, confirmedDxcc: number, lang: Lang = 'zh'): HighlightItem[] {
  const tt = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  return [
    {
      id: 'peak',
      label: tt('story.fact.peak'),
      value: dateCn(stats.peak.date, lang),
      sub: tt('story.fact.peak.sub', { n: stats.peak.count }),
      icon: <Flame size={16} />,
      tint: 'bg-orange-500/10 text-orange-500',
      sky: 'dawn',
    },
    {
      id: 'fast',
      label: tt('story.fact.fastest'),
      value: stats.fastQsl ? (stats.fastQsl.days === 0 ? tt('story.fact.fastest.today') : tt('common.unit.days', { n: stats.fastQsl.days })) : '—',
      sub: stats.fastQsl ? `${stats.fastQsl.call} ${fmtDateShort(stats.fastQsl.qsoDate)}` : tt('story.fact.fastest.none'),
      icon: <Zap size={16} />,
      tint: 'bg-emerald-500/10 text-emerald-500',
      sky: 'noon',
    },
    {
      id: 'buddy',
      label: tt('story.fact.buddy'),
      value: stats.buddy?.call ?? '—',
      sub: stats.buddy ? tt('story.fact.buddy.meet', { n: stats.buddy.count, days: stats.buddy.days }) : tt('story.fact.buddy.none'),
      icon: <Globe2 size={16} />,
      tint: 'bg-blue-500/10 text-apple-blue',
      sky: 'dusk',
    },
    stats.dxccCount > 0 ? {
      id: 'dxcc',
      label: tt('story.fact.dxcc'),
      value: fmtNumber(confirmedDxcc),
      sub: tt('story.fact.dxcc.sub', { n: stats.dxccCount }),
      icon: <TrendingUp size={16} />,
      tint: 'bg-blue-500/10 text-apple-blue',
      sky: 'night',
    } : {
      id: 'bands',
      label: tt('story.card.bands.title'),
      value: stats.bands[0]?.band ?? '—',
      sub: tt('story.card.bands.line', { n: stats.bands.length }),
      icon: <TrendingUp size={16} />,
      tint: 'bg-blue-500/10 text-apple-blue',
      sky: 'night',
    },
  ];
}

export function buildCovers(stats: YearStats, badges: BadgeSet, lang: Lang = 'zh'): CoverItem[] {
  const tt = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  const bandsSorted = sortedBands(stats);
  const covers: CoverItem[] = [
    { id: 'dxcc', title: tt('story.card.dxcc.title'), big: fmtNumber(stats.dxccCount), line: tt('story.card.dxcc.line') },
    { id: 'qso', title: tt('story.card.qso.title'), big: fmtNumber(stats.qsoTotal), line: tt('story.card.qso.line') },
    { id: 'qsl', title: tt('story.card.qsl.title'), big: fmtNumber(stats.qslTotal), line: tt('story.card.qsl.line', { rate: stats.qslRate.toFixed(1) }) },
    { id: 'bands', title: tt('story.card.bands.title'), big: stats.bands[0]?.band ?? '—', line: tt('story.card.bands.line', { n: bandsSorted.length }) },
    { id: 'odx', title: tt('story.card.odx.title'), big: stats.odx ? fmtKm(stats.odx.distanceKm) : '—', line: stats.odx?.call ?? tt('story.card.odx.noGrid') },
    { id: 'hours', title: tt('story.card.hours.title'), big: `${String(stats.night.peakHour).padStart(2, '0')}:00`, line: tt('story.card.hours.line', { pct: stats.night.share.toFixed(0) }) },
    { id: 'days', title: tt('story.card.days.title'), big: String(stats.activeDays), line: tt('story.card.days.line', { n: stats.activeDays }) },
    { id: 'grids', title: tt('story.card.grids.title'), big: fmtNumber(stats.grids.count), line: tt('story.card.grids.line', { n: stats.grids.count }) },
    { id: 'badge', title: tt('story.card.badge.title'), big: badges.main.icon, line: badges.main.title },
  ];
  return stats.dxccCount > 0 ? covers : covers.filter(c => c.id !== 'dxcc');
}

export function buildChapters(stats: YearStats, lang: Lang = 'zh'): ChapterItem[] {
  const tt = (key: string, vars?: Record<string, string | number>) => t(lang, key, vars);
  return [
    {
      title: tt('story.chapter.night.title'),
      metric: tt('story.chapter.night.metric', { n: fmtNumber(stats.qsoTotal) }),
      line: tt('story.summaryLine', {
        days: stats.activeDays,
        date: dateCn(stats.peak.date, lang),
        count: stats.peak.count,
        n: stats.peak.count,
        night: stats.night.share.toFixed(0),
      }),
      tone: 'bg-[#F4F4F5] dark:bg-[#1C1C1E]',
      sky: 'dawn',
      pictureAlign: 'left',
    },
    {
      title: tt('story.chapter.qsl.title'),
      metric: stats.dxccCount > 0
        ? tt('story.chapter.qsl.metric', { n: stats.dxccConfirmed })
        : fmtNumber(stats.qslTotal) + ' QSL',
      line: tt('story.chapter.qsl.line', {
        qsl: fmtNumber(stats.qslTotal),
        rate: stats.qslRate.toFixed(1),
        continents: stats.continents.length || '—',
        grids: stats.grids.count,
      }),
      tone: 'bg-[#ECFDF5] dark:bg-[#132A22]',
      sky: 'noon',
      pictureAlign: 'right',
    },
    {
      title: tt('story.chapter.odx.title'),
      metric: stats.odx ? `${stats.odx.call} ${fmtKm(stats.odx.distanceKm)}` : tt('story.chapter.odx.noGrid'),
      line: stats.odx
        ? tt('story.chapter.odx.line', {
            date: fmtDateShort(stats.odx.date),
            band: stats.odx.band,
            mode: stats.odx.mode,
            grid: stats.odx.grid,
            myGrid: stats.odx.myGrid,
          })
        : tt('story.chapter.odx.hint'),
      tone: 'bg-[#FFF7ED] dark:bg-[#2A1D13]',
      sky: 'dusk',
      pictureAlign: 'left',
    },
    {
      title: tt('story.chapter.buddy.title'),
      metric: stats.buddy ? tt('story.chapter.buddy.metric', { call: stats.buddy.call, n: stats.buddy.count }) : tt('story.chapter.buddy.waiting'),
      line: stats.buddy
        ? tt(stats.fastQsl ? (stats.fastQsl.days === 0 ? 'story.chapter.buddy.line.today' : 'story.chapter.buddy.line.days') : 'story.chapter.buddy.line.still', {
            days: stats.buddy.days,
            call: stats.buddy.call,
            fast: stats.fastQsl?.call ?? '',
            fastDays: stats.fastQsl?.days ?? 0,
          })
        : tt('story.chapter.buddy.more'),
      tone: 'bg-[#18181B] text-white dark:bg-[#27272A]',
      sky: 'night',
      pictureAlign: 'right',
    },
  ];
}

export function sortedBands(stats: YearStats): BandStat[] {
  return [...stats.bands].sort((a, b) => bandRank(a.band) - bandRank(b.band));
}

/* ---------------------------------- 总结页：Bento 网格 ---------------------------------- */

export function BentoHighlights({ stats, confirmedDxcc, heading = true }: { stats: YearStats; confirmedDxcc: number; heading?: boolean }) {
  const { lang, t: tt } = useI18n();
  const items = buildHighlights(stats, confirmedDxcc, lang);
  return (
    <section className="bento-section">
      {heading && <SectionTitle id="sec-highlights">{tt('story.section.highlights')}</SectionTitle>}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {items.map((h) => (
          <Highlight key={h.id} {...h} />
        ))}
      </div>
    </section>
  );
}

export function BentoCovers({ stats, badges, heading = true }: { stats: YearStats; badges: BadgeSet; heading?: boolean }) {
  const { lang, t: tt } = useI18n();
  const covers = buildCovers(stats, badges, lang);
  return (
    <section className="bento-section">
      {heading && <SectionTitle id="sec-covers">{tt('story.section.covers')}</SectionTitle>}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:auto-rows-[minmax(170px,auto)] lg:grid-cols-4">
        {covers.map((c) => (
          <article
            key={c.id}
            className={[
              'card flex min-h-[170px] min-w-0 flex-col gap-3 overflow-hidden p-5',
              // Bento 的第一格占两格两行：最重要的那个数先被看见
              c.id === 'dxcc' ? 'lg:col-span-2 lg:row-span-2' : '',
            ].join(' ')}
          >
            <CoverDither id={c.id} />
            <div>
              <div className="text-[11px] font-medium text-[#6E6E73] dark:text-[#98989D]">{c.title}</div>
              <div className="tnum mt-1 text-2xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{c.big}</div>
              <div className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#98989D]">{c.line}</div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function BentoBands({ stats, heading = true }: { stats: YearStats; heading?: boolean }) {
  const { t: tt } = useI18n();
  const bands = sortedBands(stats);
  return (
    <section className="bento-section">
      {heading && <SectionTitle id="sec-bands">{tt('story.section.bands')}</SectionTitle>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {bands.map((b) => (
          <BandCard key={b.band} band={b} />
        ))}
      </div>
    </section>
  );
}

export function BentoChapters({ stats, heading = true }: { stats: YearStats; heading?: boolean }) {
  const { lang, t: tt } = useI18n();
  const chapters = buildChapters(stats, lang);
  return (
    <section className="bento-section">
      {heading && <SectionTitle id="sec-chapters">{tt('story.section.chapters')}</SectionTitle>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {chapters.map((c) => (
          <Chapter key={c.title} {...c} />
        ))}
      </div>
    </section>
  );
}

/* -------------------------------------- 零件 -------------------------------------- */

function SectionTitle({ children, id }: { children: ReactNode; id?: string }) {
  // scroll-mt：滚动标尺的刻度把这一节带到顶时，标题不钻进固定顶栏下面
  return (
    <h2 id={id} className="mb-4 scroll-mt-20 text-2xl font-bold tracking-tight">
      {children}
    </h2>
  );
}

/** 单张频段卡：画廊的每一张、Bento 网格的每一格都是这一个 */
function BandCard({ band }: { band: BandStat }) {
  const { t: tt } = useI18n();
  return (
    <div className="card h-full p-5">
      <div className="inset-panel mb-4 p-4">
        <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">{tt('story.label.band')}</div>
        <div className="mt-1 font-mono text-3xl font-bold tracking-tight">{band.band}</div>
        <div className="mt-4 flex items-baseline justify-between text-xs">
          <span className="tnum">{fmtNumber(band.qso)} QSO</span>
          <span className="tnum font-semibold text-emerald-500">
            {tt('story.band.confirmed', { n: fmtNumber(band.qsl), pct: band.rate.toFixed(0) })}
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.1]">
          <div className="h-full rounded-full bg-apple-blue" style={{ width: `${band.rate}%` }} />
        </div>
      </div>
      <div className="text-base font-bold">{tt('story.bandTitle', { band: band.band })}</div>
      <div className="mt-1 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
        {tt('story.band.line', { share: band.share.toFixed(1), rate: band.rate.toFixed(1) })}
      </div>
    </div>
  );
}

function Highlight({
  icon,
  tint,
  label,
  value,
  sub,
}: {
  icon: ReactNode;
  tint: string;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div className="card flex flex-col justify-between p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#6E6E73] dark:text-[#98989D]">{label}</span>
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-panel ${tint}`}>{icon}</span>
      </div>
      <div>
        <div className="truncate text-xl font-bold tracking-tight">{value}</div>
        <div className="mt-1 text-xs text-[#6E6E73] dark:text-[#98989D]">{sub}</div>
      </div>
    </div>
  );
}

function Chapter({ title, metric, line, tone }: ChapterItem) {
  return (
    <article className={`${tone} rounded-card border border-black/[0.06] p-5 dark:border-white/[0.08]`}>
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-12">
        <div className="md:col-span-7">
          <div className="text-xl font-bold tracking-tight sm:text-2xl">{title}</div>
          <p className="mt-3 text-sm leading-relaxed opacity-75">{line}</p>
        </div>
        <div className="md:col-span-5 md:text-right">
          <div className="tnum font-mono text-xl font-bold tracking-tight sm:text-2xl">{metric}</div>
        </div>
      </div>
    </article>
  );
}

function fmtDateShort(yyyymmdd: string | null | undefined): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) return '—';
  return `${Number(yyyymmdd.slice(4, 6))}/${Number(yyyymmdd.slice(6, 8))}`;
}
