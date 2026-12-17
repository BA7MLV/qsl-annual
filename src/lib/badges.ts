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

/** 把「秒」渲染成人类可读 */
export function humanDuration(days: number): string {
  if (days <= 0) return '同一天确认';
  if (days === 1) return '1 天';
  if (days < 30) return `${days} 天`;
  const months = days / 30;
  if (months < 12) return `${months.toFixed(1)} 个月`;
  return `${(days / 365).toFixed(1)} 年`;
}

interface Rule {
  id: string;
  icon: string;
  title: string;
  evaluate: (s: YearStats) => Omit<BadgeRuleResult, 'id' | 'icon' | 'title'> | null;
}

// ADIF 不记录开机时长，以有通联的天数近似上台频率。
export function isQuietYear(s: Pick<YearStats, 'qsoTotal' | 'activeDays'>) {
  return s.qsoTotal >= 1 && s.qsoTotal <= 30 && s.activeDays >= 1 && s.activeDays <= 7;
}

const rules: Rule[] = [
  {
    id: 'coo',
    icon: '🐦',
    title: '咕咕咕',
    evaluate: (s) => isQuietYear(s) ? {
      short: `活跃 ${s.activeDays} 天 · ${s.qsoTotal} 次通联`,
      detail: `这一年，你有 ${s.activeDays} 天在波段上留下了 ${s.qsoTotal} 次通联。其余的日子，小鸟替你守听。下次见，73！`,
      // 优先于按占比评定的常规称号，同时保留高分卫星称号。
      score: 96,
    } : null,
  },
  {
    id: 'sat',
    icon: '🛰️',
    title: '打星小王子',
    evaluate: (s) => {
      if (s.satellites.count < 1) return null;
      const share = (s.satellites.count / Math.max(1, s.qsoTotal)) * 100;
      const names = s.satellites.names;
      return {
        short: `${s.satellites.count} 次卫星通联${names.length ? ` · ${names.length} 颗已知卫星` : ''}`,
        detail: names.length
          ? `${fmtNumber(s.satellites.count)} 次卫星通联，过境轨道上出现过 ${names.slice(0, 3).join(' / ')}${names.length > 3 ? ` 等 ${names.length} 颗卫星` : ''}。`
          : `${fmtNumber(s.satellites.count)} 次卫星通联，外太空的过境轨道里留下了你的信号。`,
        score: 40 + Math.min(55, share * 2.2) + Math.min(30, s.satellites.count / 4),
      };
    },
  },
  {
    id: 'night',
    icon: '🦉',
    title: '深夜守夜人',
    evaluate: (s) => {
      if (s.night.share < 20) return null;
      const peak = `${String(s.night.peakHour).padStart(2, '0')}:00`;
      return {
        short: `22:00–02:00 占比 ${pct(s.night.share)}`,
        detail: `你最常在本地时间 22:00–02:00 守听波段，安静的底噪里藏着你 ${pct(s.night.share)} 的通联记录，最活跃的时刻是 ${peak}。`,
        score: 35 + Math.min(60, (s.night.share - 20) * 1.6),
      };
    },
  },
  {
    id: 'cw',
    icon: '✍️',
    title: '莫尔斯诗人',
    evaluate: (s) => {
      const cw = s.modeGroups.CW;
      const share = (cw / Math.max(1, s.qsoTotal)) * 100;
      if (cw < 10 || share < 8) return null;
      return {
        short: `CW 通联 ${fmtNumber(cw)} 次 占比 ${pct(share)}`,
        detail: `${fmtNumber(cw)} 次通联用滴答声完成，CW 占全年 ${pct(share)}。手指记得的节奏，比任何日志都更可靠。`,
        score: 30 + Math.min(65, share * 1.4),
      };
    },
  },
  {
    id: 'data',
    icon: '🤖',
    title: '赛博电报员',
    evaluate: (s) => {
      const data = s.modeGroups.DATA;
      const share = (data / Math.max(1, s.qsoTotal)) * 100;
      if (data < 10 || share < 25) return null;
      const main = s.modes.filter((m) => m.group === 'DATA').slice(0, 2).map((m) => m.label);
      return {
        short: `${main.join(' / ') || '数字模式'} 占比 ${pct(share)}`,
        detail: `数字模式占全年 ${pct(share)}，${main.join('、') || '声卡与电离层'}是你的主力输出，全年 ${fmtNumber(data)} 次自动化的问候。`,
        score: 30 + Math.min(65, share * 1.2),
      };
    },
  },
  {
    id: 'fast',
    icon: '⚡',
    title: '秒确认之友',
    evaluate: (s) => {
      const f = s.fastQsl;
      if (!f || f.days > 7) return null;
      return {
 short: `最快 ${humanDuration(f.days)} ${f.call}`,
        detail: `与 ${f.call} 的通联在 ${dateLabel(f.qsoDate)} 发出，${humanDuration(f.days)}后就拿到了 LoTW 确认 —— 年度最快的一次双向 QSL。`,
        score: 25 + Math.max(0, 45 - f.days * 6),
      };
    },
  },
  {
    id: 'dxcc',
    icon: '🌍',
    title: 'DX 猎手',
    evaluate: (s) => {
      if (s.dxccConfirmed < 30) return null;
      return {
        short: `${s.dxccConfirmed} 个 DXCC 已确认`,
        detail: `全年电波抵达了 ${s.dxccCount} 个 DXCC 实体，其中 ${s.dxccConfirmed} 个已完成确认，跨过 ${s.continents.length} 个大洲。`,
        score: 20 + Math.min(60, (s.dxccConfirmed - 30) * 1.2),
      };
    },
  },
  {
    id: 'odx',
    icon: '🧭',
    title: '半地球守望者',
    evaluate: (s) => {
      if (!s.odx) return null;
      const half = 20015; // 半个大圆
      if (s.odx.distanceKm < half * 0.7) return null;
      return {
        short: `ODX ${fmtNumber(s.odx.distanceKm)} km`,
        detail: `最远一次电波落到 ${s.odx.call}（${s.odx.grid}），直线距离 ${fmtNumber(s.odx.distanceKm)} km，接近地球圆周的一半。`,
        score: 25 + Math.min(55, (s.odx.distanceKm / half) * 55),
      };
    },
  },
  {
    id: 'dawn',
    icon: '🌅',
    title: '清晨第一声',
    evaluate: (s) => {
      if (s.morning.share < 12) return null;
      return {
        short: `05:00–08:00 占比 ${pct(s.morning.share)}`,
        detail: `${pct(s.morning.share)} 的通联发生在清晨 05:00–08:00，你总比太阳更早达到波段。`,
        score: 18 + Math.min(35, s.morning.share),
      };
    },
  },
  {
    id: 'weekend',
    icon: '☕',
    title: '周末常驻',
    evaluate: (s) => {
      if (s.weekendShare < 45) return null;
      return {
        short: `周末占全年 ${pct(s.weekendShare)}`,
        detail: `超过 ${pct(s.weekendShare)} 的通联落在周末，电台和咖啡一起构成了你的休息日。`,
        score: 15 + Math.min(25, s.weekendShare - 45),
      };
    },
  },
  {
    id: 'grid',
    icon: '🗺️',
    title: '网格旅行家',
    evaluate: (s) => {
      if (s.grids.count < 40) return null;
      return {
        short: `收下 ${s.grids.count} 个不同网格`,
        detail: `你的日志里出现过 ${s.grids.count} 个不同的 Maidenhead 网格，从 ${s.grids.sample.slice(0, 3).join('、')} 出发。`,
        score: 15 + Math.min(30, (s.grids.count - 40) / 6),
      };
    },
  },
  {
    id: 'loyal',
    icon: '🤝',
    title: '电波老友',
    evaluate: (s) => {
      if (!s.buddy || s.buddy.count < 8) return null;
      return {
        short: `与 ${s.buddy.call} 相遇 ${s.buddy.count} 次`,
        detail: `今年在不同频段与 ${s.buddy.call} 反复重逢，共 ${s.buddy.count} 次、跨 ${s.buddy.days} 天——比很多线下朋友见得还勤。`,
        score: 15 + Math.min(30, s.buddy.count * 0.8),
      };
    },
  },
];

/** 按分数挑选主称号与 3 个副称号 */
export function computeBadges(s: YearStats): BadgeSet {
  const all: BadgeRuleResult[] = [];
  for (const r of rules) {
    const res = r.evaluate(s);
    if (res) all.push({ id: r.id, icon: r.icon, title: r.title, ...res });
  }
  all.sort((a, b) => b.score - a.score);

  const fallback: BadgeRuleResult = {
    id: 'plain',
    icon: '📻',
    title: '波段常客',
    short: `全年 ${fmtNumber(s.qsoTotal)} 次通联`,
    detail: `这一年你按自己的节奏上机，${fmtNumber(s.qsoTotal)} 次通联、${s.activeDays} 个活跃日，稳定本身就是一种风格。`,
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
export function badgeChipText(b: BadgeRuleResult): string {
 return `${b.title} ${b.short}`;
}

/** 把日期数字串转成「11月28日」 */
export function dateCn(yyyymmdd: string): string {
  if (!yyyymmdd || yyyymmdd.length !== 8) return yyyymmdd || '—';
  return `${Number(yyyymmdd.slice(4, 6))}月${Number(yyyymmdd.slice(6, 8))}日`;
}
