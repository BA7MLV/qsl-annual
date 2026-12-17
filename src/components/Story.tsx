import type { ReactNode } from 'react';
import type { BadgeSet, BandStat, YearStats } from '../lib/types';
import { bandRank, dateCn, fmtKm, fmtNumber } from '../lib/format';
import { Flame, HeartHandshake, TrendingUp, Zap } from 'lucide-react';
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


export function buildHighlights(stats: YearStats, confirmedDxcc: number): HighlightItem[] {
  return [
    {
      id: 'peak',
      label: '最忙碌的一天',
      value: dateCn(stats.peak.date),
      sub: `单日 ${stats.peak.count} 次通联`,
      icon: <Flame size={16} />,
      tint: 'bg-orange-500/10 text-orange-500',
      sky: 'dawn',
    },
    {
      id: 'fast',
      label: '最快确认',
      value: stats.fastQsl ? (stats.fastQsl.days === 0 ? '当天' : `${stats.fastQsl.days} 天`) : '—',
      sub: stats.fastQsl ? `${stats.fastQsl.call} ${fmtDateShort(stats.fastQsl.qsoDate)}` : '没有确认记录',
      icon: <Zap size={16} />,
      tint: 'bg-emerald-500/10 text-emerald-500',
      sky: 'noon',
    },
    {
      id: 'buddy',
      label: '年度电波老友',
      value: stats.buddy?.call ?? '—',
      sub: stats.buddy ? `相遇 ${stats.buddy.count} 次 / ${stats.buddy.days} 天` : '还没有重复通联',
      icon: <HeartHandshake size={16} />,
      tint: 'bg-pink-500/10 text-apple-pink',
      sky: 'dusk',
    },
    {
      id: 'dxcc',
      label: '确认的 DXCC',
      value: fmtNumber(confirmedDxcc),
      sub: `电波抵达了 ${stats.dxccCount} 个实体`,
      icon: <TrendingUp size={16} />,
      tint: 'bg-blue-500/10 text-apple-blue',
      sky: 'night',
    },
  ];
}

export function buildCovers(stats: YearStats, badges: BadgeSet): CoverItem[] {
  const bandsSorted = sortedBands(stats);
  return [
    { id: 'dxcc', title: 'DXCC 实体', big: fmtNumber(stats.dxccCount), line: '个 DXCC 实体' },
    { id: 'qso', title: '总 QSO', big: fmtNumber(stats.qsoTotal), line: '次呼喊' },
    { id: 'qsl', title: '已确认 QSL', big: fmtNumber(stats.qslTotal), line: `确认率 ${stats.qslRate.toFixed(1)}%` },
    { id: 'bands', title: '主力频段', big: stats.bands[0]?.band ?? '—', line: `${bandsSorted.length} 个频段` },
    { id: 'odx', title: '最远通联', big: stats.odx ? fmtKm(stats.odx.distanceKm) : '—', line: stats.odx?.call ?? '缺少网格字段' },
    { id: 'hours', title: '最活跃时段', big: `${String(stats.night.peakHour).padStart(2, '0')}:00`, line: `深夜 ${stats.night.share.toFixed(0)}%` },
    { id: 'days', title: '活跃天数', big: String(stats.activeDays), line: '天有通联' },
    { id: 'grids', title: 'Maidenhead 网格', big: fmtNumber(stats.grids.count), line: '个网格' },
    { id: 'badge', title: '年度称号', big: badges.main.icon, line: badges.main.title },
  ];
}

export function buildChapters(stats: YearStats): ChapterItem[] {
  return [
    {
      title: '电波节奏与守夜',
      metric: `${fmtNumber(stats.qsoTotal)} 次呼喊`,
      line: `全年活跃 ${stats.activeDays} 天，最忙碌的 ${dateCn(stats.peak.date)} 单日完成 ${stats.peak.count} 次通联；本地时间 22:00–02:00 贡献了 ${stats.night.share.toFixed(0)}% 的记录。`,
      tone: 'bg-[#F4F4F5] dark:bg-[#1C1C1E]',
      sky: 'dawn',
      pictureAlign: 'left',
    },
    {
      title: '跨越山海的确认',
      metric: `${stats.dxccConfirmed} 个实体已确认`,
      line: `收到 ${fmtNumber(stats.qslTotal)} 条 LoTW 确认，整体确认率 ${stats.qslRate.toFixed(1)}%，信号覆盖 ${stats.continents.length} 个大洲、${stats.grids.count} 个 Maidenhead 网格。`,
      tone: 'bg-[#ECFDF5] dark:bg-[#132A22]',
      sky: 'noon',
      pictureAlign: 'right',
    },
    {
      title: '年度最远轨迹 ODX',
      metric: stats.odx ? `${stats.odx.call} ${fmtKm(stats.odx.distanceKm)}` : '暂无网格数据',
      line: stats.odx
        ? `${fmtDateShort(stats.odx.date)} 用 ${stats.odx.band} ${stats.odx.mode} 与 ${stats.odx.grid} 网格完成最远通联，从 ${stats.odx.myGrid} 出发几乎绕了半个地球。`
        : '在日志软件里打开 GRIDSQUARE 字段，就能看到最远的那一条电波。',
      tone: 'bg-[#FFF7ED] dark:bg-[#2A1D13]',
      sky: 'dusk',
      pictureAlign: 'left',
    },
    {
      title: '电波里的老友记',
      metric: stats.buddy ? `${stats.buddy.call} 相遇 ${stats.buddy.count} 次` : '等待下一次重逢',
      line: stats.buddy
        ? `今年你在 ${stats.buddy.days} 个不同的日子与 ${stats.buddy.call} 重逢；最快的一次双向 QSL 确认${
            stats.fastQsl
              ? stats.fastQsl.days === 0
                ? `来自 ${stats.fastQsl.call}，当天就完成了`
                : `来自 ${stats.fastQsl.call}，只用了 ${stats.fastQsl.days} 天`
              : '还在路上'
          }。`
        : '继续上机，明年的老友榜就会有人。',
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
  const items = buildHighlights(stats, confirmedDxcc);
  return (
    <section>
      {heading && <SectionTitle id="sec-highlights">你的年度专属高光</SectionTitle>}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {items.map((h) => (
          <Highlight key={h.id} {...h} />
        ))}
      </div>
    </section>
  );
}

export function BentoCovers({ stats, badges, heading = true }: { stats: YearStats; badges: BadgeSet; heading?: boolean }) {
  const covers = buildCovers(stats, badges);
  return (
    <section>
      {heading && <SectionTitle id="sec-covers">九张卡片，一次看清一年</SectionTitle>}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:auto-rows-[minmax(170px,auto)] lg:grid-cols-4">
        {covers.map((c) => (
          <article
            key={c.id}
            className={[
              'card flex min-h-[170px] min-w-0 flex-col gap-3 overflow-hidden p-4 sm:p-5',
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
  const bands = sortedBands(stats);
  return (
    <section>
      {heading && <SectionTitle id="sec-bands">全频段战绩</SectionTitle>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {bands.map((b) => (
          <BandCard key={b.band} band={b} />
        ))}
      </div>
    </section>
  );
}

export function BentoChapters({ stats, heading = true }: { stats: YearStats; heading?: boolean }) {
  const chapters = buildChapters(stats);
  return (
    <section>
      {heading && <SectionTitle id="sec-chapters">这一年的电波叙事</SectionTitle>}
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
  return (
    <div className="card h-full p-5">
      <div className="inset-panel mb-4 p-4">
        <div className="text-xs text-[#6E6E73] dark:text-[#98989D]">频段</div>
        <div className="mt-1 font-mono text-3xl font-bold tracking-tight">{band.band}</div>
        <div className="mt-4 flex items-baseline justify-between text-xs">
          <span className="tnum">{fmtNumber(band.qso)} QSO</span>
          <span className="tnum font-semibold text-emerald-500">
            {fmtNumber(band.qsl)} 确认 ({band.rate.toFixed(0)}%)
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.1]">
          <div className="h-full rounded-full bg-apple-blue" style={{ width: `${band.rate}%` }} />
        </div>
      </div>
      <div className="text-base font-bold">{band.band} 波段</div>
      <div className="mt-1 text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
        占全年 {band.share.toFixed(1)}% 的通联，确认率 {band.rate.toFixed(1)}%。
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
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] ${tint}`}>{icon}</span>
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
    <article className={`${tone} r-continuous rounded-[32px] border border-black/[0.06] p-5 sm:p-7 dark:border-white/[0.08]`}>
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
