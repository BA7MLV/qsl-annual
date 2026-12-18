import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  ArcElement,
} from 'chart.js';
import type { BandStat, ModeStat } from '../lib/types';
import { sortBands } from '../lib/format';
import { useI18n } from '../i18n';
import type { Lang } from '../i18n';

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  DoughnutController,
  ArcElement,
  LineController,
  LineElement,
  PointElement,
  Legend,
  Tooltip,
);

const PALETTE = ['#007AFF', '#5856D6', '#34C759', '#FF9500', '#FF375F', '#30B0C7', '#FFCC00', '#8E8E93'];

function useThemeColors() {
  const [dark, setDark] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );
  useEffect(() => {
    const root = document.documentElement;
    const obs = new MutationObserver(() => setDark(root.classList.contains('dark')));
    obs.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  // 对象每次渲染重建，作为 chart effect 的依赖即可在主题切换时重建图表
  return {
    grid: dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
    text: dark ? '#98989D' : '#6E6E73',
    dark,
  };
}

/** 各频段 QSO / QSL 对比柱状图 */
export function BandBars({ bands, height = 208 }: { bands: BandStat[]; height?: number }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const chart = useRef<Chart | null>(null);
  const colors = useThemeColors();
  const { t } = useI18n();
  const ordered = useMemo(() => sortBands(bands).filter((b) => b.qso > 0), [bands]);

  useEffect(() => {
    if (!canvas.current) return;
    chart.current?.destroy();
    chart.current = new Chart(canvas.current, {
      type: 'bar',
      data: {
        labels: ordered.map((b) => b.band),
        datasets: [
          {
            label: t('charts.total'),
            data: ordered.map((b) => b.qso),
            backgroundColor: colors.dark ? '#0A84FF' : '#007AFF',
            // 与 --r-chip 对齐（canvas 读不到 CSS 变量）
            borderRadius: 4,
            barPercentage: 0.72,
            categoryPercentage: 0.68,
          },
          {
            label: t('charts.confirmed'),
            data: ordered.map((b) => b.qsl),
            backgroundColor: colors.dark ? '#30D158' : '#34C759',
            borderRadius: 4,
            barPercentage: 0.72,
            categoryPercentage: 0.68,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: { boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: 'circle', color: colors.text, font: { size: 11 } },
          },
          tooltip: {
            callbacks: {
              label: (c) => ` ${c.dataset.label}: ${(c.parsed.y ?? 0).toLocaleString()}`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: colors.text, font: { size: 11 } }, border: { display: false } },
          y: {
            beginAtZero: true,
            grid: { color: colors.grid },
            ticks: { color: colors.text, font: { size: 11 }, maxTicksLimit: 5 },
            border: { display: false },
          },
        },
      },
    });
    return () => chart.current?.destroy();
  }, [ordered, colors.dark, colors.grid, colors.text, t]);

  return (
    <div style={{ height }} className="relative">
      <canvas ref={canvas} role="img" aria-label={t('charts.bands.aria')} />
    </div>
  );
}

/** 模式分布环形图 */
export function ModeDonut({ modes, height = 176 }: { modes: ModeStat[]; height?: number }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const chart = useRef<Chart | null>(null);
  const colors = useThemeColors();
  const { t } = useI18n();
  const top = useMemo(() => {
    const sorted = [...modes].filter((m) => m.count > 0).sort((a, b) => b.count - a.count);
    if (sorted.length <= 5) return sorted;
    const head = sorted.slice(0, 4);
    const rest = sorted.slice(4).reduce((s, m) => s + m.count, 0);
    return [...head, { label: t('charts.other'), count: rest, share: 0, group: 'OTHER' as const }];
  }, [modes, t]);

  useEffect(() => {
    if (!canvas.current) return;
    chart.current?.destroy();
    chart.current = new Chart(canvas.current, {
      type: 'doughnut',
      data: {
        labels: top.map((m) => m.label),
        datasets: [
          {
            data: top.map((m) => m.count),
            backgroundColor: top.map((_, i) => PALETTE[i % PALETTE.length]),
            borderWidth: 0,
            hoverOffset: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        animation: false,
        plugins: {
          legend: {
            position: 'right',
            labels: {
              boxWidth: 8,
              boxHeight: 8,
              usePointStyle: true,
              pointStyle: 'circle',
              color: colors.text,
              font: { size: 11 },
              padding: 10,
            },
          },
          tooltip: {
            callbacks: {
              label: (c) => {
                const value = Number(c.raw) || 0;
                const pct = (value / top.reduce((s, m) => s + m.count, 0)) * 100;
                return ` ${c.label}: ${value.toLocaleString()} (${pct.toFixed(1)}%)`;
              },
            },
          },
        },
      },
    });
    return () => chart.current?.destroy();
  }, [top, colors.dark, colors.text, t]);

  return (
    <div style={{ height }} className="relative">
      <canvas ref={canvas} role="img" aria-label={t('charts.modes.aria')} />
    </div>
  );
}

/** 一年 365 天热力图（周为列，7 天为行） */
export function Heatmap({
  year,
  daily,
  onHover,
}: {
  year: number;
  daily: Record<string, number>;
  onHover?: (label: string | undefined) => void;
}) {
  const { t, lang } = useI18n();
  const { cells, months, weeks } = useMemo(() => buildHeatmap(year, daily), [year, daily]);
  useEffect(() => {
    onHover?.(undefined);
  }, [year, onHover]);

  const max = Math.max(1, ...cells.map((c) => c.count));
  // 列宽自适应：宽屏铺满卡片；窄屏保底 11px 并横向滚动（总宽按周数算）
  const colWidth = 'minmax(11px, 1fr)';
  const left = (week: number) => `calc(${week} * (100% - ${(weeks - 1) * 3}px) / ${weeks} + ${week * 3}px)`;

  return (
    <div className="w-full">
      <div className="overflow-x-auto pb-1">
        <div style={{ minWidth: weeks * 14 }}>
          {/* 月份标签按「该月第一天的周列」绝对定位，与格子天然对齐 */}
          <div className="relative mb-1 h-3.5 text-[10px] font-medium text-[#6E6E73] dark:text-[#98989D]">
            {months.map((m) => (
              <span key={m.label} className="absolute top-0 whitespace-nowrap" style={{ left: left(m.week) }}>
                {monthLabel(lang, m.month)}
              </span>
            ))}
          </div>

          <div
            className="grid gap-[3px]"
            style={{ gridAutoFlow: 'column', gridAutoColumns: colWidth, gridTemplateRows: 'repeat(7, auto)' }}
            role="grid"
            aria-label={t('summary.heatmap.aria', { year })}
          >
            {cells.map((c, i) => {
              if (c.count < 0) return <div key={i} role="presentation" className="aspect-square" />;
              const level = c.count === 0 ? 0 : Math.min(4, Math.ceil((c.count / max) * 4));
              return (
                <div
                  key={i}
                  role="gridcell"
                  tabIndex={c.count > 0 ? 0 : -1}
                  className="heatmap-cell aspect-square"
                  data-level={level}
                  title={c.count ? t('summary.heatmap.cell', { date: c.date, n: c.count }) : t('summary.heatmap.cellEmpty', { date: c.date })}
                  onMouseEnter={() => onHover?.(c.count ? t('summary.heatmap.cellBare', { date: c.date, n: c.count }) : t('summary.heatmap.cellEmptyBare', { date: c.date }))}
                  onClick={() => onHover?.(c.count ? t('summary.heatmap.cellBare', { date: c.date, n: c.count }) : t('summary.heatmap.cellEmptyBare', { date: c.date }))}
                  style={{ background: level === 0 ? undefined : heatColor(level) }}
                  data-empty={level === 0 ? 'true' : undefined}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function heatColor(level: number): string {
  switch (level) {
    case 1:
      return 'rgba(0,122,255,0.22)';
    case 2:
      return 'rgba(0,122,255,0.44)';
    case 3:
      return 'rgba(0,122,255,0.68)';
    case 4:
      return '#007AFF';
    default:
      return 'rgba(120,120,128,0.12)';
  }
}

function isoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${dd}`;
}

function buildHeatmap(year: number, daily: Record<string, number>) {
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year, 11, 31));
  const totalDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  // 周日为一周起点；首周前面留空，保证 1 月 1 日落在正确的星期行
  const padStart = start.getUTCDay();
  const cells: { date: string; count: number }[] = [];
  for (let i = 0; i < padStart; i++) cells.push({ date: '', count: -1 });
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + i);
    const key = isoDate(d);
    cells.push({ date: `${year}-${key.slice(4, 6)}-${key.slice(6, 8)}`, count: daily[key] ?? 0 });
  }
  const weeks = Math.ceil(cells.length / 7);

  // 月份标签：该月 1 日所在的列（周）
  const months: { month: number; label: string; week: number }[] = [];
  for (let m = 0; m < 12; m++) {
    const dayOfYear = Math.round((Date.UTC(year, m, 1) - start.getTime()) / 86400000);
    const week = Math.floor((padStart + dayOfYear) / 7);
    months.push({ month: m + 1, label: `${m + 1}月`, week });
  }
  return { cells, months, weeks };
}

/** 热力图顶部的月份标签：中文/日文「3月」，英文「Mar」 */
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthLabel(lang: Lang, month: number): string {
  return lang === 'en' ? EN_MONTHS[month - 1] : `${month}月`;
}

/** 24 小时活跃度折线（本地时间） */
export function HourLine({ byHour, height = 140 }: { byHour: number[]; height?: number }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const chart = useRef<Chart | null>(null);
  const colors = useThemeColors();
  const { t } = useI18n();

  useEffect(() => {
    if (!canvas.current) return;
    chart.current?.destroy();
    const max = Math.max(1, ...byHour);
    chart.current = new Chart(canvas.current, {
      type: 'line',
      data: {
        labels: Array.from({ length: 24 }, (_, i) => `${i}`),
        datasets: [
          {
            data: byHour,
            borderColor: colors.dark ? '#0A84FF' : '#007AFF',
            backgroundColor: (ctx) => {
              const { chart: c } = ctx;
              const g = c.ctx.createLinearGradient(0, 0, 0, c.height);
              g.addColorStop(0, 'rgba(0,122,255,0.28)');
              g.addColorStop(1, 'rgba(0,122,255,0)');
              return g;
            },
            fill: true,
            tension: 0.35,
            pointRadius: 0,
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { intersect: false, mode: 'index' },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => t('charts.hours.tooltipTitle', { hour: items[0].label }),
              label: (c) => t('charts.hours.tooltipLabel', { n: (c.parsed.y ?? 0).toLocaleString() }),
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: colors.text, font: { size: 10 }, maxTicksLimit: 8, callback: (v) => `${v}:00` },
            border: { display: false },
          },
          y: { display: false, beginAtZero: true, suggestedMax: max },
        },
      },
    });
    return () => chart.current?.destroy();
  }, [byHour, colors.dark, colors.text, t]);

  return (
    <div style={{ height }} className="relative">
      <canvas ref={canvas} role="img" aria-label={t('charts.hours.aria')} />
    </div>
  );
}
