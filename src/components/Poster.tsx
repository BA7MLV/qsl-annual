import { wacCount } from '../lib/continents';
import { forwardRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useI18n, t, isChinese } from '../i18n';
import type { Lang } from '../i18n';
import { DICTS } from '../i18n';
import { dateCn, fmtKm, fmtNumber } from '../lib/format';
import { siteUrl } from '../lib/qrcode';
import { CountryLabel } from './CountryLabel';
import { continentName } from '../lib/stats';
import type { BadgeSet, BadgeRuleResult, YearStats } from '../lib/types';
import { QrCode } from './QrCode';

/** 设计稿宽度：预览靠等比缩放，导出靠 pixelRatio，卡内字号与内边距始终按这个宽度排 */
export const POSTER_SIZES = {
  landscape: { w: 800, h: 500 },
  portrait: { w: 500, h: 800 },
} as const;
export type PosterLayout = keyof typeof POSTER_SIZES;

const label = 'text-[10px] font-medium leading-[12px] opacity-65';

type Vars = Record<string, string | number>;
/** 与 useI18n().t 同签名，让各小格也能拿到它，不必层层透传 lang */
type Translate = (key: string, vars?: Vars) => string;

/**
 * 称号文字来自 `lib/badges.ts`（不属于海报模块，暂不在翻译范围内）。
 * 翻译字典里已经有这条称号（中文原文完全一致）时用译文，否则保持原样。
 */
function badgeText(tr: Translate, lang: Lang, text: string): string {
  for (const [key, value] of Object.entries(DICTS[lang])) {
    if (key.startsWith('badges.') && value === text) {
      const hit = tr(key);
      if (hit !== key) return hit;
    }
  }
  return text;
}

const badgeTitle = (tr: Translate, lang: Lang, b: BadgeRuleResult) => badgeText(tr, lang, b.title);

/**
 * 副称号的一行小字（"活跃 30 天，123 次通联" 这类）由 badges.ts 拼好，
 * 英文/日文下会撑出 9px 的格子：只收数字，丢掉「天 / 次通联」这类量词。
 * 中文（简体 / 繁體）的格子放得下，保持原样。
 */
function badgeShort(tr: Translate, lang: Lang, b: BadgeRuleResult): string {
  const text = badgeText(tr, lang, b.short);
  if (isChinese(lang)) return text;
  return text
    .replace(/(\d[\d,.]*)\s*(次通联|次|天|颗|个网格|个月|年)/g, '$1')
    .replace(/[\s,，、]*$/, '');
}

/** 月份日（11/28） */
function mmdd(yyyymmdd: string | null | undefined): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) return '—';
  return `${Number(yyyymmdd.slice(4, 6))}/${Number(yyyymmdd.slice(6, 8))}`;
}

function Tile({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={['share-tile rounded-tile px-3 py-2.5', className].join(' ')}>{children}</div>;
}

function Kpi({ label: text, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="share-tile min-w-0 rounded-tile px-3 py-2">
      <div className={label}>{text}</div>
      <div className={['tnum mt-1 truncate text-[20px] font-bold leading-tight tracking-tight', tone].join(' ')}>{value}</div>
    </div>
  );
}

/** 一条横条：名称 + 进度 + 数值 */
function BarRow({
  name,
  nameClass = 'w-9',
  nameMono = true,
  width,
  value,
  valueClass = 'w-9',
  tail,
}: {
  name: ReactNode;
  nameClass?: string;
  /** 频段 / 模式这类用等宽字体；国家名用正文字体 */
  nameMono?: boolean;
  width: string;
  value: ReactNode;
  valueClass?: string;
  tail?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1 text-[10px] leading-[11px]">
      <span
        className={[
          'min-w-0 truncate',
          nameMono ? 'font-mono font-semibold opacity-75' : 'opacity-80',
          nameClass,
        ].join(' ')}
      >
        {name}
      </span>
      <div className="share-track h-1.5 min-w-0 flex-1 overflow-hidden rounded-full">
        <div className="share-bar h-full rounded-full" style={{ width }} />
      </div>
      <span className={['tnum shrink-0 truncate text-right opacity-75', valueClass].join(' ')}>{value}</span>
      {tail}
    </div>
  );
}

/** 小格子：标签 / 数值 / 一行补充 */
function Fact({ label, value, sub, tone = '' }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="grid min-w-0 content-center gap-px">
      <div className="truncate text-[9px] font-medium leading-[12px] opacity-70">{label}</div>
      <div className={`tnum truncate font-bold leading-[17px] tracking-tight ${tone}`}
        style={{ fontSize: value.length > 9 ? 10 : 13 }}>{value}</div>
      <div className="truncate text-[9px] leading-[12px] opacity-60">{sub}</div>
    </div>
  );
}

/** 24 小时通联分布：深夜两格用靛蓝，最活跃的一小时用实蓝 */
function HourBars({ byHour, peak }: { byHour: number[]; peak: number }) {
  const max = Math.max(1, ...byHour);
  return (
    <svg viewBox="0 0 24 14" preserveAspectRatio="none" className="block h-full w-full" aria-hidden="true">
      {byHour.map((v, i) => {
        const h = 1.2 + 11.3 * (v / max);
        const fill = i === peak ? '#007AFF' : i >= 22 || i < 2 ? '#5856D6' : 'rgb(0 122 255 / 0.35)';
        return <rect key={i} x={i + 0.14} y={13.2 - h} width={0.72} height={h} rx={0.36} fill={fill} />;
      })}
    </svg>
  );
}

/**
 * 分享海报卡本体。
 *
 * 横竖版共用数据和配色。预览和「分享」导出的就是同一棵 DOM，所见即所得。
 *
 * 颜色全部由内联变量给出：导出时 html-to-image 只克隆这一棵子树，
 * 祖先上的主题变量传不过来，深色页面下导出也会是一张干净的白卡。
 */
export const Poster = forwardRef<
  HTMLDivElement,
  {
    stats: YearStats;
    badges: BadgeSet;
    year: number;
    layout?: PosterLayout;
  }
>(function Poster({ stats, badges, year, layout = 'landscape' }, ref) {
  const portrait = layout === 'portrait';
  const { w, h } = POSTER_SIZES[layout];
  const { lang } = useI18n();
  const tr: Translate = (key, vars) => t(lang, key, vars);
  const shareUrl = siteUrl();

  // 英文 / 日文的标题、大洲名、国家名都比中文长；按语言微调字号与列宽，中文（简繁）版式保持原样
  const wide = lang === 'en' || lang === 'ja';
  /** 标签 / 大洲名的字号 */
  const tagSize = lang === 'ja' ? 'text-[9px]' : lang === 'en' ? 'text-[9.5px]' : 'text-[10px]';
  const modeNameClass = wide ? 'w-[44px]' : 'w-[34px]';
  const modeValueClass = 'w-[70px]';
  const countryNameClass = wide ? 'w-[102px] text-[9px]' : 'w-[92px]';
  const peakSub = tr(wide ? 'poster.fact.peak.sub.short' : 'poster.fact.peak.sub', { n: fmtNumber(stats.peak.count) });
  const buddySub = !stats.buddy
    ? tr('poster.fact.buddy.none')
    : tr(wide ? 'poster.fact.buddy.sub.short' : 'poster.fact.buddy.sub', { n: stats.buddy.count, days: stats.buddy.days });
  const dxccSub = tr('poster.fact.dxcc.sub.short', { n: fmtNumber(stats.dxccCount) });
  const weekendSub = tr(wide ? 'poster.fact.weekend.sub.short' : 'poster.fact.weekend.sub');
  const morningSub = tr(wide ? 'poster.fact.morning.sub.short' : 'poster.fact.morning.sub');

  const palette = {
    '--share-bg': '#FFFFFF',
    '--share-fg': '#1D1D1F',
    '--share-border': 'rgb(0 0 0 / 0.06)',
    '--share-tile': '#F5F5F7',
    '--share-track': 'rgb(0 0 0 / 0.08)',
    '--share-rule': 'rgb(0 0 0 / 0.06)',
    '--share-chip-bg': 'rgb(0 122 255 / 0.1)',
    '--share-chip-fg': '#007AFF',
    '--share-bar': '#007AFF',
    '--sticker-edge': '#FFFFFF',
  } as CSSProperties;

  const bands = stats.bands.slice(0, 8);
  const maxBand = Math.max(1, ...stats.bands.map((b) => b.qso));
  const countries = stats.topCountries.slice(0, 7);
  const maxCountry = Math.max(1, ...stats.topCountries.map((c) => c.count));
  const topGrids = stats.gridPoints.slice(0, 4);
  const maxGrid = Math.max(1, ...stats.gridPoints.map((g) => g.count));
  const groupTotal = Math.max(1, ...Object.values(stats.modeGroups));
  // 日文的「デジタル」超出条名宽度，条名统一用短标签；中文与英文的短标签与正式名一致
  const modeGroups: { label: string; value: number }[] = [
    { label: tr('poster.mode.data.short'), value: stats.modeGroups.DATA },
    { label: 'CW', value: stats.modeGroups.CW },
    { label: tr('poster.mode.phone.short'), value: stats.modeGroups.PHONE },
    { label: tr('poster.mode.other.short'), value: stats.modeGroups.OTHER },
  ];
  // 仅展示实际解锁的副称号
  const subs = badges.all.slice(1, 4);
  const topModes = stats.modes.slice(0, 2).map((m) => `${m.label} ${Math.round(m.share)}%`).join(', ');
  const peakHour = String(stats.night.peakHour).padStart(2, '0');
  const wac = wacCount(stats.continents);
  const continents = stats.continents.map((c) => continentName(c, lang));
  const call = stats.callsign || 'HAM';

  // 足迹：网格一定有；卫星 / 月球反射只在本年真的通过时出现
  const footprint: { label: string; value: string; mono?: boolean }[] = [
    { label: tr('poster.footprint.grids'), value: fmtNumber(stats.grids.count) },
    { label: tr('poster.footprint.myGrid'), value: stats.myGrid || '—', mono: true },
    { label: tr('poster.footprint.coverage'), value: `${Math.round((stats.activeDays / 365) * 100)}%` },
  ];
  if (stats.satellites.count > 0) {
    footprint.push({
      label: tr('poster.footprint.sat'),
      value: wide ? fmtNumber(stats.satellites.count) : tr('poster.footprint.sat.value', { n: fmtNumber(stats.satellites.count) }),
    });
  }

  return (
    <div
      ref={ref}
      className={[
        'share-poster overflow-hidden rounded-card border p-4',
        'border-[var(--share-border)] bg-[var(--share-bg)] text-[var(--share-fg)]',
      ].join(' ')}
      data-layout={layout}
      style={{ width: w, height: h, ...palette }}
    >
      <div className="flex h-full flex-col">
        {/* 卡头：年份 + 通联区间 + 一句话总览，右侧呼号和二维码 */}
        <div className="flex h-[52px] shrink-0 items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2 text-[11px] leading-tight">
              <span className="font-semibold tracking-tight opacity-70">{tr('poster.title', { year })}</span>
              {stats.firstDate && (
                <span className="font-mono opacity-55">
                  {mmdd(stats.firstDate)} — {mmdd(stats.lastDate)}
                </span>
              )}
            </div>
            <h2 className="poster-headline mt-1 truncate text-[21px] font-bold leading-tight tracking-tight">
              {stats.dxccCount > 0 ? (
                <>
                  {tr('poster.headline.pre')}
                  {stats.continents.length > 0 && <>
                    <span className="tnum text-[#0A84FF]">{stats.continents.length}</span>
                    {tr('poster.headline.mid')}
                  </>}
                  <span className="tnum text-[#0A84FF]">{stats.dxccCount}</span>
                  {tr('poster.headline.post')}
                </>
              ) : tr('summary.aria.overview')}
            </h2>
          </div>
          {!portrait && (
          <span className="share-call max-w-[190px] truncate" style={{ fontSize: Math.max(12, Math.min(30, 300 / call.length)) }}>
            {call}
          </span>
          )}
          <div className="shrink-0 bg-white">
            <QrCode size={52} />
          </div>
        </div>

        <div className={portrait
          ? 'mt-2 grid min-h-0 flex-1 grid-cols-6 grid-rows-[100px_164px_202px_minmax(0,1fr)] gap-2'
          : 'mt-2 grid min-h-0 flex-1 grid-cols-12 grid-rows-[164px_minmax(0,1fr)] gap-2'}>
          {/* 年度称号 + 覆盖的大洲 */}
          <div className="poster-badge col-span-3 flex flex-col rounded-tile bg-gradient-to-br from-[#0A84FF] to-[#2E5BFF] px-3.5 py-3 text-white">
            <div className="flex items-center gap-2">
              <span className="emoji-sticker shrink-0 text-[26px]">{badges.main.icon}</span>
              <div className="min-w-0">
                <div className={['font-medium leading-none text-white/75', tagSize].join(' ')}>{tr('poster.badge.label')}</div>
                <div className="mt-0.5 line-clamp-2 text-[15px] font-bold leading-tight tracking-tight">
                  {badgeTitle(tr, lang, badges.main)}
                </div>
              </div>
            </div>
            <div className={['mt-1.5 truncate leading-none text-white/80', tagSize].join(' ')}>
              {badgeShort(tr, lang, badges.main)}
            </div>
            {portrait && <span className="share-call absolute right-4 top-3 max-w-[48%] truncate"
              style={{ fontSize: Math.max(13, Math.min(29, 320 / call.length)) }}>{call}</span>}
            {continents.length ? (
              <div className="mt-auto flex flex-wrap gap-1">
                {continents.map((c) => (
                  <span
                    key={c}
                    className={['rounded-full bg-white/20 px-1.5 py-[4px] font-medium leading-none', tagSize].join(' ')}
                  >
                    {c}
                  </span>
                ))}
                {wac > 0 && (<span
                  className={[
                    'tnum whitespace-nowrap rounded-full px-1.5 py-[4px] font-semibold leading-none',
                    tagSize,
                    wac >= 6 ? 'bg-white text-[#0A84FF]' : 'bg-white/15 text-white',
                  ].join(' ')}
                >
                  {wac >= 6 ? tr('poster.wac.done') : tr('poster.wac.partial', { n: wac })}
                </span>)}
              </div>
            ) : (
              <div className={['mt-auto leading-[1.15] text-white/75', tagSize].join(' ')}>{tr('poster.noCont')}</div>
            )}
          </div>

          <div className="poster-metrics col-span-9 flex min-h-0 flex-col gap-2">
            {/* 五个核心数字 */}
            <div className={stats.dxccCount ? 'grid grid-cols-5 gap-2' : 'grid grid-cols-4 gap-2'}>
              <Kpi label={tr('poster.kpi.qso')} value={fmtNumber(stats.qsoTotal)} />
              <Kpi label={tr('poster.kpi.qsl')} value={fmtNumber(stats.qslTotal)} tone="text-emerald-500" />
              <Kpi label={tr('poster.kpi.rate')} value={`${stats.qslRate.toFixed(1)}%`} />
              {stats.dxccCount > 0 && <Kpi label={tr('poster.kpi.dxcc')} value={fmtNumber(stats.dxccConfirmed)} />}
              <Kpi label={tr('poster.kpi.days')} value={String(stats.activeDays)} />
            </div>

            {/* 各频段：条长按 QSO，右侧绿色是确认率；右下角补上 24 小时分布 */}
            <Tile className="flex min-h-0 flex-1 items-center gap-4 px-3">
              <div className="min-w-0 flex-1 self-center">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={[label, wide ? 'truncate' : ''].filter(Boolean).join(' ')}>{tr('poster.bands.title')}</span>
                  <span className="shrink-0 whitespace-nowrap text-[10px] leading-[12px] opacity-55">
                    {tr('poster.bands.count', { n: stats.bands.length })}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                  {bands.map((b) => (
                    <BarRow
                      key={b.band}
                      name={b.band}
                      width={`${Math.round((b.qso / maxBand) * 100)}%`}
                      value={fmtNumber(b.qso)}
                      tail={<span className="tnum w-8 shrink-0 text-right font-semibold text-emerald-600">{b.rate.toFixed(0)}%</span>}
                    />
                  ))}
                </div>
              </div>
              <div className="poster-hours flex w-[218px] shrink-0 flex-col self-stretch justify-center">
                <div className="flex items-baseline justify-between gap-2 whitespace-nowrap text-[10px] leading-[12px]">
                  <span className={label}>{tr('poster.hours.title')}</span>
                  <span className="shrink-0 whitespace-nowrap opacity-70">
                    {tr('poster.hours.pre')}
                    <span className="tnum font-semibold">{peakHour}:00</span>
                    {tr('poster.hours.mid')}
                    <span className="tnum font-semibold">{stats.night.share.toFixed(0)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-12">
                  <HourBars byHour={stats.byHour} peak={stats.night.peakHour} />
                </div>
              </div>
            </Tile>
          </div>

          {/* 模式分布 + 常用模式 + 网格榜单 */}
          <Tile className="col-span-3 flex min-h-0 flex-col">
            <div>
              <div className={label}>{tr('poster.modes.title')}</div>
              <div className="mt-1.5 space-y-1">
                {modeGroups.map((g) => (
                  <BarRow
                    key={g.label}
                    name={g.label}
                    nameClass={modeNameClass}
                    width={`${Math.round((g.value / groupTotal) * 100)}%`}
                    value={`${fmtNumber(g.value)} ${Math.round((g.value / Math.max(1, stats.qsoTotal)) * 100)}%`}
                    valueClass={modeValueClass}
                  />
                ))}
              </div>
            </div>
            <div className="share-rule mt-1.5 flex items-baseline gap-1 border-t pt-1.5 text-[10px] leading-[12px]">
              <span className="shrink-0 opacity-55">{tr('poster.topModes')}</span>
              <span className="min-w-0 truncate font-semibold">{topModes || '—'}</span>
            </div>
            <div className="mt-2 min-h-0 flex-1">
              {topGrids.length ? (
                <>
                  <div className={label}>{tr('poster.grids.title')}</div>
                  <div className="mt-1.5 space-y-1">
                    {topGrids.map((g) => (
                      <BarRow
                        key={g.grid}
                        name={g.grid}
                        nameClass="w-9"
                        width={`${Math.round((g.count / maxGrid) * 100)}%`}
                        value={fmtNumber(g.count)}
                        valueClass="w-8"
                      />
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className={label}>{tr('poster.footprint.grids')}</div>
                  <div className="mt-1.5 text-[10px] leading-[1.25] opacity-55">{tr(wide ? 'poster.grids.empty.short' : 'poster.grids.empty')}</div>
                </>
              )}
            </div>
          </Tile>

          {/* 国家 / 地区榜单 + 网格榜单 + 太空足迹 */}
          <Tile className="col-span-3 flex min-h-0 flex-col">
            <div>
              <div className={label}>{tr('poster.countries.title')}</div>
              {countries.length ? (
                <div className="mt-1.5 space-y-1">
                  {countries.map((c) => (
                    <BarRow
                      key={c.country}
                      name={<CountryLabel country={c.country} lang={lang} />}
                      nameClass={countryNameClass}
                      nameMono={false}
                      width={`${Math.round((c.count / maxCountry) * 100)}%`}
                      value={fmtNumber(c.count)}
                      valueClass="w-8"
                    />
                  ))}
                </div>
              ) : (
                <div className="mt-2 text-[10px] leading-[1.25] opacity-55">{tr(wide ? 'poster.countries.empty.short' : 'poster.countries.empty')}</div>
              )}
            </div>
            <div className="share-rule mt-auto border-t pt-1.5 text-[10px] leading-[12px]">
              {stats.satellites.count > 0 ? (
                <div className="flex flex-col gap-1">
                  <span className="opacity-65">{tr('poster.sat.label')}</span>
                  <span className="tnum truncate font-semibold">
                    {tr('poster.sat.value', { qso: fmtNumber(stats.satellites.count), names: stats.satellites.names.length })}
                    {(stats.emeCount ?? 0) > 0 && tr('poster.sat.eme', { n: fmtNumber(stats.emeCount ?? 0) })}
                  </span>
                </div>
              ) : (
                <div className="truncate opacity-55">{tr(wide ? 'poster.sat.none.short' : 'poster.sat.none')}</div>
              )}
            </div>
          </Tile>

          {/* 年度高光：六格事实 */}
          <Tile className="col-span-3 flex min-h-0 flex-col justify-center">
            <div className={label}>{tr('poster.highlights')}</div>
            <div className="mt-1 grid min-h-0 flex-1 grid-cols-2 grid-rows-3 gap-x-2 gap-y-1">
              <Fact label={tr('poster.fact.peak')} value={dateCn(stats.peak.date, lang)} sub={peakSub} />
              <Fact label={tr('poster.fact.buddy')} value={stats.buddy?.call ?? '—'} sub={buddySub} />
              <Fact
                label={tr('poster.fact.fastest')}
                value={
                  stats.fastQsl
                    ? stats.fastQsl.days === 0
                      ? tr('poster.fact.fastest.today')
                      : tr('poster.fact.fastest.days', { n: stats.fastQsl.days })
                    : '—'
                }
                sub={stats.fastQsl ? stats.fastQsl.call : tr('poster.fact.fastest.none')}
                tone="text-emerald-600"
              />
              {stats.dxccCount > 0
                ? <Fact label={tr('poster.fact.dxcc')} value={fmtNumber(stats.dxccConfirmed)} sub={dxccSub} />
                : <Fact label={tr('story.card.bands.title')} value={stats.bands[0]?.band ?? '—'} sub={tr('poster.bands.count', { n: stats.bands.length })} />}
              <Fact label={tr('poster.fact.weekend')} value={`${stats.weekendShare.toFixed(0)}%`} sub={weekendSub} />
              <Fact label={tr('poster.fact.morning')} value={`${stats.morning.share.toFixed(0)}%`} sub={morningSub} />
            </div>
          </Tile>

          {/* ODX + 足迹 */}
          <div className="col-span-3 flex min-h-0 flex-col gap-2">
            <Tile className="flex min-h-0 flex-1 flex-col justify-center">
              <div className={label}>{stats.odx
                ? tr('poster.odx.titleWithKind', { title: tr('poster.odx.title'), kind: tr('odx.' + stats.odx.kind) })
                : tr('poster.odx.title')}</div>
              {stats.odx ? (
                <>
                  <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
                    <span className="truncate font-mono text-[16px] font-bold leading-tight tracking-tight">{stats.odx.call}</span>
                    <span className="tnum shrink-0 text-[15px] font-bold leading-tight tracking-tight text-[#0A84FF]">
                      {stats.odx.inferredHome && '≈'}{fmtKm(stats.odx.distanceKm)}
                    </span>
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] leading-tight opacity-60">
                    <span>
                      {stats.odx.band} {stats.odx.mode}
                    </span>
                    <span className="opacity-50"> / </span>
                    <span className="tnum">{mmdd(stats.odx.date)}</span>
                    <span className="opacity-50"> / </span>
                    <span>{stats.odx.grid}</span>
                  </div>
                </>
              ) : (
                <div className="mt-1 text-[11px] leading-tight opacity-60">{tr('poster.odx.empty')}</div>
              )}
            </Tile>
            <Tile className="flex min-h-0 flex-1 items-center gap-2.5 px-2.5 py-2">
              <dl className="min-w-0 flex-1 space-y-1">
                {footprint.map((f) => (
                  <div key={f.label} className="flex items-baseline justify-between gap-2 text-[11px] leading-tight">
                    <dt className="shrink-0 opacity-55">{f.label}</dt>
                    <dd className={['tnum truncate font-bold', f.mono ? 'font-mono' : ''].join(' ')}>{f.value}</dd>
                  </div>
                ))}
              </dl>
            </Tile>
          </div>
        </div>

        {/* 卡脚：呼号 + 站点 + 副称号 */}
        <div className="share-rule mt-2 flex shrink-0 items-center justify-between gap-3 border-t pt-2">
          <span className="flex min-w-0 max-w-[42%] items-baseline gap-1.5">
            <span className="share-call max-w-[65%] truncate text-[14px]">{call}</span>
            <span className="truncate text-[10px] opacity-60">{shareUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
          </span>
          <span className="flex min-w-0 items-center gap-2 overflow-hidden text-[10px] font-medium opacity-80">
            {subs.map((b) => (
              <span key={b.id} className="flex min-w-0 items-center gap-1">
                <span className="emoji-sticker text-[11px]">{b.icon}</span>
                <span className="truncate">{badgeTitle(tr, lang, b)}</span>
              </span>
            ))}
          </span>
        </div>
      </div>
    </div>
  );
});
