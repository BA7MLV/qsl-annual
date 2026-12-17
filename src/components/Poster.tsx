import { forwardRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { dateCn, fmtKm, fmtNumber } from '../lib/format';
import { siteUrl } from '../lib/qrcode';
import { continentName } from '../lib/stats';
import type { BadgeSet, YearStats } from '../lib/types';
import { QrCode } from './QrCode';

/** 设计稿宽度：预览靠等比缩放，导出靠 pixelRatio，卡内字号与内边距始终按这个宽度排 */
export const POSTER_WIDTH = 800;

/** 卡片高宽比（高 / 宽）：8:5 横版，横向铺开能一次放下整年的内容 */
export const POSTER_ASPECT = 5 / 8;

const label = 'text-[10px] leading-none opacity-55';

/** 月份日（11/28） */
function mmdd(yyyymmdd: string | null | undefined): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) return '—';
  return `${Number(yyyymmdd.slice(4, 6))}/${Number(yyyymmdd.slice(6, 8))}`;
}

function Tile({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={['share-tile rounded-[12px] px-3 py-2.5', className].join(' ')}>{children}</div>;
}

function Kpi({ label: text, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="share-tile min-w-0 rounded-[12px] px-3 py-2">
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
  valueClass = 'w-11',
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
    <div className="flex items-center gap-2 text-[10px] leading-none">
      <span
        className={[
          'shrink-0 truncate',
          nameMono ? 'font-mono font-semibold opacity-75' : 'font-sans opacity-80',
          nameClass,
        ].join(' ')}
      >
        {name}
      </span>
      <div className="share-track h-1.5 min-w-0 flex-1 overflow-hidden rounded-full">
        <div className="share-bar h-full rounded-full" style={{ width }} />
      </div>
      <span className={['tnum shrink-0 text-right font-mono opacity-75', valueClass].join(' ')}>{value}</span>
      {tail}
    </div>
  );
}

/** 小格子：标签 / 数值 / 一行补充 */
function Fact({ label: text, value, sub, tone = '' }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className={['truncate text-[9px] leading-none opacity-55', ''].join(' ')}>{text}</div>
      <div className={['tnum mt-1 truncate text-[13px] font-bold leading-tight tracking-tight', tone].join(' ')}>{value}</div>
      <div className="mt-0.5 truncate text-[9px] leading-none opacity-55">{sub}</div>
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
 * 只有一张：白色 8:5 横版。预览和「分享」导出的就是同一棵 DOM，所见即所得。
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
  }
>(function Poster({ stats, badges, year }, ref) {
  const shareUrl = siteUrl();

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
  const modeGroups: { label: string; value: number }[] = [
    { label: '数字', value: stats.modeGroups.DATA },
    { label: 'CW', value: stats.modeGroups.CW },
    { label: '话务', value: stats.modeGroups.PHONE },
    { label: '其他', value: stats.modeGroups.OTHER },
  ];
  // 仅展示实际解锁的副称号
  const subs = badges.all.slice(1, 4);
  const topModes = stats.modes.slice(0, 2).map((m) => `${m.label} ${Math.round(m.share)}%`).join(' · ');  const peakHour = String(stats.night.peakHour).padStart(2, '0');
  const continents = stats.continents.map(continentName);

  // 足迹：网格一定有；卫星 / 月球反射只在本年真的通过时出现
  const footprint: { label: string; value: string; mono?: boolean }[] = [
    { label: '通联网格', value: fmtNumber(stats.grids.count) },
    { label: '我的网格', value: stats.myGrid || '—', mono: true },
    { label: '年度覆盖', value: `${Math.round((stats.activeDays / 365) * 100)}%` },
  ];
  if (stats.satellites.count > 0) {
    footprint.push({ label: '卫星通联', value: `${fmtNumber(stats.satellites.count)} 次` });
  }

  return (
    <div
      ref={ref}
      className={[
        'share-poster aspect-[8/5] overflow-hidden rounded-[24px] border p-4',
        'border-[var(--share-border)] bg-[var(--share-bg)] text-[var(--share-fg)]',
      ].join(' ')}
      // 版式固定按 800 宽排；预览由外层 transform 缩放，卡片自身永远不跟着变窄，
      // 否则格子会被挤得换行（列数与字号都是按 800 宽定的）。
      style={{ width: POSTER_WIDTH, fontFamily: 'inherit', ...palette }}
    >
      <div className="flex h-full flex-col">
        {/* 卡头：年份 + 通联区间 + 一句话总览，右侧呼号（Times New Roman 斜体） */}
        <div className="flex shrink-0 items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 text-[11px] leading-none">
              <span className="font-semibold tracking-tight opacity-70">{year} 年度电波总结</span>
              {stats.firstDate && (
                <span className="font-mono opacity-55">
                  {mmdd(stats.firstDate)} — {mmdd(stats.lastDate)}
                </span>
              )}
            </div>
            <h2 className="mt-1 truncate text-[22px] font-bold leading-tight tracking-tight">
              电波覆盖了 <span className="tnum text-[#0A84FF]">{stats.continents.length}</span> 个大洲，抵达{' '}
              <span className="tnum text-[#0A84FF]">{stats.dxccCount}</span> 个 DXCC 实体
            </h2>
          </div>
          <span className="share-call shrink-0 text-[30px]" style={{ paddingLeft: 2, paddingRight: 2 }}>
            {stats.callsign || 'HAM'}
          </span>
        </div>

        <div className="mt-2 grid min-h-0 flex-1 grid-cols-12 grid-rows-[164px_minmax(0,1fr)] gap-2">
          {/* 年度称号 + 覆盖的大洲 */}
          <div className="col-span-3 flex flex-col rounded-[16px] bg-gradient-to-br from-[#0A84FF] to-[#2E5BFF] px-3.5 py-3 text-white">
            <div className="flex items-center gap-2">
              <span className="emoji-sticker shrink-0 text-[26px]">{badges.main.icon}</span>
              <div className="min-w-0">
                <div className="text-[10px] font-medium leading-none text-white/75">年度称号</div>
                <div className="mt-0.5 truncate text-[17px] font-bold leading-tight tracking-tight">{badges.main.title}</div>
              </div>
            </div>
            <div className="mt-1.5 truncate text-[10px] leading-none text-white/80">{badges.main.short}</div>
            {continents.length ? (
              <div className="mt-auto flex flex-wrap gap-1">
                {continents.map((c) => (
                  <span key={c} className="rounded-full bg-white/20 px-1.5 py-[4px] text-[10px] font-medium leading-none">
                    {c}
                  </span>
                ))}
                <span
                  className={[
                    'tnum rounded-full px-1.5 py-[4px] text-[10px] font-semibold leading-none',
                    continents.length >= 6 ? 'bg-white text-[#0A84FF]' : 'bg-white/15 text-white',
                  ].join(' ')}
                >
                  {continents.length >= 6 ? 'WAC 全洲达成' : `${continents.length} / 6 大洲`}
                </span>
              </div>
            ) : (
              <div className="mt-auto text-[10px] leading-none text-white/75">日志里没有 CONT 字段</div>
            )}
          </div>

          <div className="col-span-9 flex min-h-0 flex-col gap-2">
            {/* 五个核心数字 */}
            <div className="grid grid-cols-5 gap-2">
              <Kpi label="总通联 QSO" value={fmtNumber(stats.qsoTotal)} />
              <Kpi label="已确认 QSL" value={fmtNumber(stats.qslTotal)} tone="text-emerald-500" />
              <Kpi label="确认率" value={`${stats.qslRate.toFixed(1)}%`} />
              <Kpi label="已确认 DXCC" value={fmtNumber(stats.dxccConfirmed)} />
              <Kpi label="活跃天数" value={String(stats.activeDays)} />
            </div>

            {/* 各频段：条长按 QSO，右侧绿色是确认率；右下角补上 24 小时分布 */}
            <Tile className="flex min-h-0 flex-1 items-center gap-4 px-3">
              <div className="min-w-0 flex-1 self-stretch py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className={label}>各频段 QSO 与确认率</span>
                  <span className="shrink-0 text-[10px] leading-none opacity-55">{stats.bands.length} 个频段</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5">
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
              <div className="flex w-[236px] shrink-0 flex-col self-stretch justify-center">
                <div className="flex items-baseline justify-between gap-2 whitespace-nowrap text-[10px] leading-none">
                  <span className={label}>24 小时分布</span>
                  <span className="shrink-0 whitespace-nowrap opacity-70">
                    最活跃 <span className="tnum font-semibold">{peakHour}:00</span> · 深夜{' '}
                    <span className="tnum font-semibold">{stats.night.share.toFixed(0)}%</span>
                  </span>
                </div>
                <div className="mt-1.5 h-12">
                  <HourBars byHour={stats.byHour} peak={stats.night.peakHour} />
                </div>
              </div>
            </Tile>
          </div>

          {/* 模式 + 常用模式 + 24 小时分布 */}
          {/* 模式分布 + 常用模式 + 网格榜单 */}
          <Tile className="col-span-3 flex min-h-0 flex-col">
            <div>
              <div className={label}>模式分布</div>
              <div className="mt-2 space-y-1.5">
                {modeGroups.map((g) => (
                  <BarRow
                    key={g.label}
                    name={g.label}
                    nameClass="w-7"
                    width={`${Math.round((g.value / groupTotal) * 100)}%`}
                    value={`${fmtNumber(g.value)} ${Math.round((g.value / Math.max(1, stats.qsoTotal)) * 100)}%`}
                    valueClass="w-[74px]"
                  />
                ))}
              </div>
            </div>
            <div className="share-rule mt-auto flex items-baseline gap-1 border-t pt-1.5 text-[10px] leading-none">
              <span className="shrink-0 opacity-55">常用模式</span>
              <span className="min-w-0 truncate font-mono font-semibold">{topModes || '—'}</span>
            </div>
            <div className="mt-2.5 min-h-0 flex-1">
              {topGrids.length ? (
                <>
                  <div className={label}>通得最多的网格</div>
                  <div className="mt-1.5 space-y-1.5">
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
                  <div className={label}>通联网格</div>
                  <div className="mt-1.5 text-[10px] leading-none opacity-55">日志里没有对方的网格字段</div>
                </>
              )}
            </div>
          </Tile>

          {/* 国家 / 地区榜单 + 网格榜单 + 太空足迹 */}
          <Tile className="col-span-3 flex min-h-0 flex-col">
            <div>
              <div className={label}>通联最多的国家 / 地区</div>
              {countries.length ? (
                <div className="mt-2 space-y-1.5">
                  {countries.map((c) => (
                    <BarRow
                      key={c.country}
                      name={c.country}
                      nameClass="w-[96px] font-sans font-normal opacity-80"
                      nameMono={false}
                      width={`${Math.round((c.count / maxCountry) * 100)}%`}
                      value={fmtNumber(c.count)}
                      valueClass="w-8"
                    />
                  ))}
                </div>
              ) : (
                <div className="mt-2 text-[10px] leading-none opacity-55">日志缺少 COUNTRY 字段</div>
              )}
            </div>
            <div className="share-rule mt-auto border-t pt-1.5 text-[10px] leading-none">
              {stats.satellites.count > 0 ? (
                <div className="flex items-baseline justify-between gap-2">
                  <span className="opacity-55">卫星通联</span>
                  <span className="tnum truncate font-semibold">
                    {fmtNumber(stats.satellites.count)} 次 · {stats.satellites.names.length} 颗
                    {(stats.emeCount ?? 0) > 0 ? ` · EME ${fmtNumber(stats.emeCount ?? 0)} 次` : ''}
                  </span>
                </div>
              ) : (
                <div className="opacity-55">本年没有卫星与月球反射通联</div>
              )}
            </div>
          </Tile>

          {/* 年度高光：六格事实 */}
          <Tile className="col-span-3 flex min-h-0 flex-col justify-center">
            <div className={label}>年度高光</div>
            <div className="mt-2.5 grid flex-1 grid-cols-2 content-center gap-x-3 gap-y-2.5">
              <Fact label="最忙碌的一天" value={dateCn(stats.peak.date)} sub={`单日 ${fmtNumber(stats.peak.count)} 次`} />
              <Fact
                label="年度电波老友"
                value={stats.buddy?.call ?? '—'}
                sub={stats.buddy ? `${stats.buddy.count} 次 · ${stats.buddy.days} 天` : '没有重复通联'}
              />
              <Fact
                label="最快一次确认"
                value={stats.fastQsl ? (stats.fastQsl.days === 0 ? '当天' : `${stats.fastQsl.days} 天`) : '—'}
                sub={stats.fastQsl ? stats.fastQsl.call : '没有确认记录'}
                tone="text-emerald-600"
              />
              <Fact
                label="确认的 DXCC"
                value={fmtNumber(stats.dxccConfirmed)}
                sub={`共点亮 ${fmtNumber(stats.dxccCount)} 个实体`}              />
              <Fact label="周末占比" value={`${stats.weekendShare.toFixed(0)}%`} sub="周末完成的通联" />
              <Fact label="清晨 05–08" value={`${stats.morning.share.toFixed(0)}%`} sub="清晨完成的通联" />
            </div>
          </Tile>

          {/* ODX + 足迹 + 二维码 */}
          <div className="col-span-3 flex min-h-0 flex-col gap-2">
            <Tile className="flex min-h-0 flex-1 flex-col justify-center">
              <div className={label}>最远通联 ODX</div>
              {stats.odx ? (
                <>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="truncate font-mono text-[17px] font-bold leading-tight tracking-tight">{stats.odx.call}</span>
                    <span className="tnum shrink-0 text-[15px] font-bold leading-tight tracking-tight text-[#0A84FF]">
                      {fmtKm(stats.odx.distanceKm)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline gap-1.5 whitespace-nowrap font-mono text-[10px] leading-none opacity-60">
                    <span>
                      {stats.odx.band} {stats.odx.mode}
                    </span>
                    <span className="opacity-50">·</span>
                    <span className="tnum">{mmdd(stats.odx.date)}</span>
                    <span className="opacity-50">·</span>
                    <span>{stats.odx.grid}</span>
                  </div>
                </>
              ) : (
                <div className="mt-1 text-[11px] leading-tight opacity-60">日志缺少网格字段，算不出距离</div>
              )}
            </Tile>
            <Tile className="flex min-h-0 flex-1 items-center gap-2.5 px-2.5 py-2">
              <dl className="min-w-0 flex-1 space-y-1">
                {footprint.map((f) => (
                  <div key={f.label} className="flex items-baseline justify-between gap-2 text-[11px] leading-none">
                    <dt className="shrink-0 opacity-55">{f.label}</dt>
                    <dd className={['tnum truncate font-bold', f.mono ? 'font-mono' : ''].join(' ')}>{f.value}</dd>
                  </div>
                ))}
              </dl>
              <div className="shrink-0 self-start overflow-hidden rounded-[6px] bg-white p-0.5">
                <QrCode size={52} />
              </div>
            </Tile>
          </div>
        </div>

        {/* 卡脚：呼号 + 站点 + 副称号 */}
        <div className="share-rule mt-2 flex shrink-0 items-center justify-between gap-3 border-t pt-2">
          <span className="flex shrink-0 items-baseline gap-1.5">
            <span className="share-call text-[14px]">{stats.callsign || 'HAM'}</span>
            <span className="truncate font-mono text-[10px] opacity-55">{shareUrl.replace(/^https?:\/\//, '')}</span>
          </span>
          <span className="flex min-w-0 items-center gap-2 overflow-hidden text-[10px] font-medium opacity-80">
            {subs.map((b) => (
              <span key={b.id} className="flex shrink-0 items-center gap-1">
                <span className="emoji-sticker text-[11px]">{b.icon}</span>
                {b.title}
              </span>
            ))}
          </span>
        </div>
      </div>
    </div>
  );
});
