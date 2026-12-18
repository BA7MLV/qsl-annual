/**
 * 趣味称号引擎。
 *
 * 规则来自真实 ADIF 字段，不做随机：
 *  - 打星小王子：PROP_MODE === 'SAT' 或 SAT_NAME 非空 → 卫星通联次数与卫星种类
 *  - 深夜守夜人：TIME_ON（UTC）换算本地时间，22:00–02:00 占比
 *  - 莫尔斯诗人 / 赛博电报员：APP_LoTW_MODEGROUP（CW / DATA / PHONE）与具体 MODE 占比
 *  - 秒确认之友：QSLRDATE − QSO_DATE 的最小值
 */
import type { BadgeRuleResult, BadgeSet, YearStats } from './types';
import { t, type Lang } from '../i18n';

export function fmtNumber(n: number): string {
  return n.toLocaleString('en-US');
}

function pct(n: number): string {
  return `${n.toFixed(n >= 10 ? 0 : 1)}%`;
}

function dateLabel(yyyymmdd: string): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) return yyyymmdd;
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;
}

/** 列表分隔符：中文 / 日文用顿号，英文用逗号 */
export function listSep(lang: Lang = 'zh'): string {
  return lang === 'en' ? ', ' : '、';
}

/** 把「天」渲染成人类可读 */
export function humanDuration(days: number, lang: Lang = 'zh'): string {
  if (days <= 0) return t(lang, 'badges.duration.sameDay');
  if (days < 30) return t(lang, 'badges.duration.days', { n: days });
  const months = days / 30;
  if (months < 12) return t(lang, 'badges.duration.months', { n: months.toFixed(1) });
  return t(lang, 'badges.duration.years', { n: (days / 365).toFixed(1) });
}

interface Rule {
  id: string;
  icon: string;
  evaluate: (s: YearStats, lang: Lang) => Omit<BadgeRuleResult, 'id' | 'icon' | 'title'> | null;
}

// ADIF 不记录开机时长，以有通联的天数近似上台频率。
export function isQuietYear(s: Pick<YearStats, 'qsoTotal' | 'activeDays'>) {
  return s.qsoTotal >= 1 && s.qsoTotal <= 30 && s.activeDays >= 1 && s.activeDays <= 7;
}

const rules: Rule[] = [
  {
    id: 'coo',
    icon: '🐦',
    evaluate: (s, lang) => isQuietYear(s) ? {
      short: t(lang, 'badges.coo.short', { days: s.activeDays, qso: s.qsoTotal }),
      detail: t(lang, 'badges.coo.detail', { days: s.activeDays, qso: s.qsoTotal }),
      // 优先于按占比评定的常规称号，同时保留高分卫星称号。
      score: 96,
    } : null,
  },
  {
    id: 'sat',
    icon: '🛰️',
    evaluate: (s, lang) => {
      if (s.satellites.count < 1) return null;
      const share = (s.satellites.count / Math.max(1, s.qsoTotal)) * 100;
      const names = s.satellites.names;
      const count = fmtNumber(s.satellites.count);
      const sep = listSep(lang);
      return {
        short: names.length
          ? t(lang, 'badges.sat.shortKnown', { count: s.satellites.count, names: names.length })
          : t(lang, 'badges.sat.short', { count: s.satellites.count }),
        detail: names.length
          ? t(lang, 'badges.sat.detail', { count, names: names.slice(0, 3).join(sep) })
            + (names.length > 3 ? t(lang, 'badges.sat.detailMore', { n: names.length }) : '')
          : t(lang, 'badges.sat.detailNone', { count }),
        score: 40 + Math.min(55, share * 2.2) + Math.min(30, s.satellites.count / 4),
      };
    },
  },
  {
    id: 'night',
    icon: '🦉',
    evaluate: (s, lang) => {
      if (s.night.share < 20) return null;
      const peak = `${String(s.night.peakHour).padStart(2, '0')}:00`;
      return {
        short: t(lang, 'badges.night.short', { pct: pct(s.night.share) }),
        detail: t(lang, 'badges.night.detail', { pct: pct(s.night.share), peak }),
        score: 35 + Math.min(60, (s.night.share - 20) * 1.6),
      };
    },
  },
  {
    id: 'cw',
    icon: '✍️',
    evaluate: (s, lang) => {
      const cw = s.modeGroups.CW;
      const share = (cw / Math.max(1, s.qsoTotal)) * 100;
      if (cw < 10 || share < 8) return null;
      return {
        short: t(lang, 'badges.cw.short', { count: fmtNumber(cw), pct: pct(share) }),
        detail: t(lang, 'badges.cw.detail', { count: fmtNumber(cw), pct: pct(share) }),
        score: 30 + Math.min(65, share * 1.4),
      };
    },
  },
  {
    id: 'data',
    icon: '🤖',
    evaluate: (s, lang) => {
      const data = s.modeGroups.DATA;
      const share = (data / Math.max(1, s.qsoTotal)) * 100;
      if (data < 10 || share < 25) return null;
      const main = s.modes.filter((m) => m.group === 'DATA').slice(0, 2).map((m) => m.label);
      return {
        short: main.length
          ? t(lang, 'badges.data.short', { modes: main.join(' / '), pct: pct(share) })
          : t(lang, 'badges.data.shortDefault', { pct: pct(share) }),
        detail: main.length
          ? t(lang, 'badges.data.detail', { pct: pct(share), modes: main.join(listSep(lang)), count: fmtNumber(data) })
          : t(lang, 'badges.data.detailDefault', { pct: pct(share), count: fmtNumber(data) }),
        score: 30 + Math.min(65, share * 1.2),
      };
    },
  },
  {
    id: 'fast',
    icon: '⚡',
    evaluate: (s, lang) => {
      const f = s.fastQsl;
      if (!f || f.days > 7) return null;
      return {
        short: t(lang, 'badges.fast.short', { duration: humanDuration(f.days, lang), call: f.call }),
        detail: f.days <= 0
          ? t(lang, 'badges.fast.detail.today', { call: f.call, date: dateCn(f.qsoDate, lang) })
          : t(lang, 'badges.fast.detail', {
              call: f.call,
              date: dateCn(f.qsoDate, lang),
              duration: humanDuration(f.days, lang),
            }),
        score: 25 + Math.max(0, 45 - f.days * 6),
      };
    },
  },
  {
    id: 'dxcc',
    icon: '🌍',
    evaluate: (s, lang) => {
      if (s.dxccConfirmed < 30) return null;
      return {
        short: t(lang, 'badges.dxcc.short', { n: s.dxccConfirmed }),
        detail: t(lang, 'badges.dxcc.detail', {
          dxcc: s.dxccCount,
          confirmed: s.dxccConfirmed,
          continents: s.continents.length || '—',
        }),
        score: 20 + Math.min(60, (s.dxccConfirmed - 30) * 1.2),
      };
    },
  },
  {
    id: 'odx',
    icon: '🧭',
    evaluate: (s, lang) => {
      if (!s.odx) return null;
      const half = 20015; // 半个大圆
      if (s.odx.distanceKm < half * 0.7) return null;
      return {
        short: t(lang, 'badges.odx.short', { km: fmtNumber(s.odx.distanceKm) }),
        detail: t(lang, 'badges.odx.detail', {
          call: s.odx.call,
          grid: s.odx.grid,
          km: fmtNumber(s.odx.distanceKm),
        }),
        score: 25 + Math.min(55, (s.odx.distanceKm / half) * 55),
      };
    },
  },
  {
    id: 'dawn',
    icon: '🌅',
    evaluate: (s, lang) => {
      if (s.morning.share < 12) return null;
      return {
        short: t(lang, 'badges.dawn.short', { pct: pct(s.morning.share) }),
        detail: t(lang, 'badges.dawn.detail', { pct: pct(s.morning.share) }),
        score: 18 + Math.min(35, s.morning.share),
      };
    },
  },
  {
    id: 'weekend',
    icon: '☕',
    evaluate: (s, lang) => {
      if (s.weekendShare < 45) return null;
      return {
        short: t(lang, 'badges.weekend.short', { pct: pct(s.weekendShare) }),
        detail: t(lang, 'badges.weekend.detail', { pct: pct(s.weekendShare) }),
        score: 15 + Math.min(25, s.weekendShare - 45),
      };
    },
  },
  {
    id: 'grid',
    icon: '🗺️',
    evaluate: (s, lang) => {
      if (s.grids.count < 40) return null;
      return {
        short: t(lang, 'badges.grid.short', { n: s.grids.count }),
        detail: t(lang, 'badges.grid.detail', {
          n: s.grids.count,
          sample: s.grids.sample.slice(0, 3).join(listSep(lang)),
        }),
        score: 15 + Math.min(30, (s.grids.count - 40) / 6),
      };
    },
  },
  {
    id: 'loyal',
    icon: '🤝',
    evaluate: (s, lang) => {
      if (!s.buddy || s.buddy.count < 8) return null;
      return {
        short: t(lang, 'badges.loyal.short', { call: s.buddy.call, n: s.buddy.count }),
        detail: t(lang, 'badges.loyal.detail', {
          call: s.buddy.call,
          n: s.buddy.count,
          days: s.buddy.days,
        }),
        score: 15 + Math.min(30, s.buddy.count * 0.8),
      };
    },
  },
];

/** 按分数挑选主称号与 3 个副称号 */
export function computeBadges(s: YearStats, lang: Lang = 'zh'): BadgeSet {
  const all: BadgeRuleResult[] = [];
  for (const r of rules) {
    const res = r.evaluate(s, lang);
    if (res) all.push({ id: r.id, icon: r.icon, title: t(lang, `badges.${r.id}.title`), ...res });
  }
  all.sort((a, b) => b.score - a.score);

  const fallback: BadgeRuleResult = {
    id: 'plain',
    icon: '📻',
    title: t(lang, 'badges.plain.title'),
    short: t(lang, 'badges.plain.short', { n: fmtNumber(s.qsoTotal) }),
    detail: t(lang, 'badges.plain.detail', {
      qso: fmtNumber(s.qsoTotal),
      days: s.activeDays,
    }),
    score: 0,
  };

  const main = all[0] ?? fallback;
  const subs = all.slice(1, 4);
  while (subs.length < 3) {
    subs.push(fallback);
  }
  return { main, subs, all: all.length ? all : [fallback] };
}

/** 生成副称号的一行小标签 */
export function badgeChipText(b: BadgeRuleResult, lang: Lang = 'zh'): string {
  return t(lang, 'badges.chip', { title: b.title, short: b.short });
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 把日期数字串转成「11月28日」/「Nov 28」 */
export function dateCn(yyyymmdd: string, lang: Lang = 'zh'): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) return yyyymmdd || '—';
  const month = Number(yyyymmdd.slice(4, 6));
  const day = Number(yyyymmdd.slice(6, 8));
  if (lang === 'en') return `${EN_MONTHS[month - 1] ?? month} ${day}`;
  return `${month}月${day}日`;
}
