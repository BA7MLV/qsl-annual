import { localCalendar } from './localTime';
/**
 * 年度统计聚合器：单 pass 收集，按年分组，最后一次性产出 YearStats。
 * 称号引擎与 UI 只读产出结果，不再二次扫描原始记录。
 */
import type { BandStat, ModeGroup, ModeStat, OdxRecord, PropCode, PropStat, QsoRecord, YearStats } from './types';
import { resolveContinent } from './continents';
import { canonicalMode } from './adif';
import { EARTH_RADIUS_KM, bearingDeg, haversineKm, gridToLatLon } from './maidenhead';
import { t, type Lang } from '../i18n';

const CONTINENT_CODES = ['AF', 'AS', 'EU', 'NA', 'SA', 'OC', 'AN'] as const;

const ISS_NAMES = new Set(['ISS', 'ARISS', 'INTERNATIONAL SPACE STATION']);

/**
 * ADIF 传播方式里值得在回顾中单独讲一句的代码（卫星与月面反射另有章节），
 * 按罕见程度排列。偶发 E 层、F2 层反射、地波、视距属于常规方式，不进这张表。
 */
const PROP_CODES: readonly PropCode[] = [
  'MS', 'AS', 'ION', 'RS', 'AUR', 'AUE', 'ECH', 'IRL', 'INTERNET', 'BS', 'FAI', 'TEP', 'TR', 'RPT',
];
const PROP_CODE_SET = new Set<string>(PROP_CODES);
export function isPropCode(value: string): value is PropCode {
  return PROP_CODE_SET.has(value);
}

/** 大洲名称（按语言取字典）；没有收录的代码原样返回 */
export function continentName(code: string, lang: Lang = 'zh'): string {
  const c = code.toUpperCase();
  return (CONTINENT_CODES as readonly string[]).includes(c) ? t(lang, `continent.${c}`) : c;
}

export function continentLabel(code: string, lang: Lang = 'zh'): string {
  const c = code.toUpperCase();
  return (CONTINENT_CODES as readonly string[]).includes(c) ? `${c} ${t(lang, `continent.${c}`)}` : c;
}

interface YearBucket {
  year: number;
  qso: number;
  qsl: number;
  stations: Map<string, number>;
  /** DXCC 实体 → 次数 */
  dxcc: Map<string, number>;
  dxccConfirmed: Set<string>;
  dxccMissing: number;
  continents: Set<string>;
  daily: Map<string, number>;
  bands: Map<string, { qso: number; qsl: number }>;
  modes: Map<string, { label: string; count: number; group: ModeGroup }>;
  groups: Record<ModeGroup, number>;
  byHour: number[];
  night: number;
  morning: number;
  weekend: number;
  emeCount: number;
  /** PROP_MODE → 次数 / 首次日期 / 首次对方呼号；不含 SAT 与 EME */
  props: Map<PropCode, Omit<PropStat, "code"> & { firstAt: string }>;
  satellites: { count: number; byName: Map<string, number> };
  grids: Set<string>;
  /** 网格 → 出现次数：地图上的点按通联次数分大小 */
  gridCounts: Map<string, number>;
  months: number[];
  buddies: Map<string, { count: number; days: Set<string> }>;
  fastQsl: { call: string; qsoDate: string; qslDate: string; days: number } | null;
  myGrids: Map<string, number>;
  fallbackGrid: string;
  /** 尚未确定本方网格时的延迟候选（受上限约束），finalize 后补算 */
  deferred: OdxCandidate[];
  odx: OdxRecord | null;
  odxByKind: YearStats['odxByKind'];
  odxList: OdxRecord[];
  travel: NonNullable<YearStats["travel"]>;
  routeSample: Map<string, string>;
  minDate: string;
  maxDate: string;
  countries: Map<string, number>;
}

interface OdxCandidate {
  kind: OdxRecord['kind'];
  satName?: string;
  call: string;
  grid: string;
  band: string;
  mode: string;
  date: string;
  country?: string;
}

/** 延迟候补上限：只用于「本方网格尚不可知」的前若干条记录 */
const MAX_DEFERRED = 20000;

export interface AggregateOptions {
  /** 本地时区偏移（小时，东八区 = 8）；默认读取运行环境 */
  tzOffsetHours?: number;
}

/** 把 UTC 的 TIME_ON 换算成本地小时（0–24 的浮点，保留分钟） */
export function localHour(timeOn: string, offsetHours?: number): number {
  const hh = Number.parseInt(timeOn.slice(0, 2) || '0', 10) || 0;
  const mm = Number.parseInt(timeOn.slice(2, 4) || '0', 10) || 0;
  let offset = offsetHours;
  if (offset === undefined) offset = -new Date().getTimezoneOffset() / 60;
  const total = hh * 60 + mm + offset * 60;
  return ((((total % 1440) + 1440) % 1440) / 60) % 24;
}

function dayDiff(a: string, b: string): number {
  const pa = Date.UTC(Number(a.slice(0, 4)), Number(a.slice(4, 6)) - 1, Number(a.slice(6, 8)));
  const pb = Date.UTC(Number(b.slice(0, 4)), Number(b.slice(4, 6)) - 1, Number(b.slice(6, 8)));
  return Math.round((pb - pa) / 86400000);
}

/** 地图上最多画多少个网格点：再多也看不出差别，只会拖慢每一帧 */
const MAX_MAP_POINTS = 400;

/**
 * 网格 → 地图点位。丢掉没有经纬度或落在极区的网格，按通联次数降序截断。
 * 极区（|lat| > 80）在球面上挤成一团，画出来是一坨点，不如不画。
 */
function gridPoints(counts: Map<string, number>): YearStats['gridPoints'] {
  const out: YearStats['gridPoints'] = [];
  for (const [grid, count] of counts) {
    const ll = gridToLatLon(grid);
    if (!ll) continue;
    if (Math.abs(ll.lat) > 80) continue;
    out.push({ grid, lat: ll.lat, lon: ll.lon, count });
  }
  out.sort((x, y) => y.count - x.count);
  return out.slice(0, MAX_MAP_POINTS);
}

export class StatsEngine {
  private buckets = new Map<number, YearBucket>();
  totalRecords = 0;
  skipped = 0;

  constructor(private opts: AggregateOptions = {}) {}

  add(rec: QsoRecord): void {
    this.totalRecords++;
    const utcDate = rec.date;
    const local = localCalendar(utcDate, rec.timeOn, this.opts.tzOffsetHours);
    if (!local) { this.skipped++; return; }
    rec = { ...rec, date: local.date };
    const year = local.year;
    if (!Number.isFinite(year) || year < 1945 || year > 2100) {
      this.skipped++;
      return;
    }
    const b = this.bucket(year);
    const confirmed = rec.qslRcvd === 'Y';

    b.qso++;
    if (confirmed) b.qsl++;
    if (rec.station) b.stations.set(rec.station, (b.stations.get(rec.station) ?? 0) + 1);

    // Neither a callsign prefix nor a country label uniquely identifies an entity.
    if (rec.dxcc && rec.dxcc > 0 && Number.isInteger(rec.dxcc)) {
      const key = '#' + rec.dxcc;
      b.dxcc.set(key, (b.dxcc.get(key) ?? 0) + 1);
      if (confirmed) b.dxccConfirmed.add(key);
    } else {
      b.dxccMissing++;
    }
    const continent = resolveContinent(rec.cont, rec.dxcc);
    if (continent) b.continents.add(continent);
    if (rec.country) b.countries.set(rec.country, (b.countries.get(rec.country) ?? 0) + 1);

    b.daily.set(rec.date, (b.daily.get(rec.date) ?? 0) + 1);

    const band = b.bands.get(rec.band) ?? { qso: 0, qsl: 0 };
    band.qso++;
    if (confirmed) band.qsl++;
    b.bands.set(rec.band, band);

    const cm = canonicalMode(rec.mode, rec.submode);
    const mode = b.modes.get(cm.key) ?? { label: cm.label, count: 0, group: cm.group };
    mode.count++;
    b.modes.set(cm.key, mode);
    b.groups[rec.modeGroup]++;

    if (rec.timeOn) {
      const hour = local.hour;
      b.byHour[hour]++;
      if (hour >= 22 || hour < 2) b.night++;
      if (hour >= 5 && hour < 8) b.morning++;
    }
    const dow = local.weekday;
    if (dow === 0 || dow === 6) b.weekend++;

    // A VUCC boundary contact can cover multiple squares but is still one QSO.
    const grids = rec.grid && gridToLatLon(rec.grid) ? [rec.grid] : rec.vuccGrids ?? [];
    const homes = rec.myGrid && gridToLatLon(rec.myGrid) ? [rec.myGrid] : rec.myVuccGrids ?? [];
    const kind = rec.propMode === 'EME' ? 'eme'
      : rec.propMode === 'SAT' || rec.satName ? 'satellite' : 'ground';
    if (kind === 'eme') {
      b.emeCount++;
    } else if (kind === 'satellite') {
      b.satellites.count++;
      if (rec.satName) {
        const name = ISS_NAMES.has(rec.satName) ? 'ISS' : rec.satName;
        const counts = b.satellites.byName;
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    } else if (rec.propMode && isPropCode(rec.propMode)) {
      const prop = b.props.get(rec.propMode);
      const firstAt = utcDate + rec.timeOn;
      if (!prop || rec.date < prop.firstDate || (rec.date === prop.firstDate && firstAt < prop.firstAt)) {
        const route = homes.length === 1 && grids.length === 1 ? { myGrid: homes[0], grid: grids[0] } : undefined;
        b.props.set(rec.propMode, {
          count: (prop?.count ?? 0) + 1, firstDate: rec.date, firstCall: rec.call, firstAt,
          ...(route && { route }),
        });
      } else prop.count++;
    }
    for (const grid of grids) {
      b.grids.add(grid);
      b.gridCounts.set(grid, (b.gridCounts.get(grid) ?? 0) + 1);
    }
    for (const home of homes) b.myGrids.set(home, (b.myGrids.get(home) ?? 0) + 1);

    b.months[Number(rec.date.slice(4, 6)) - 1]++;

    const buddy = b.buddies.get(rec.call) ?? { count: 0, days: new Set<string>() };
    buddy.count++;
    buddy.days.add(rec.date);
    b.buddies.set(rec.call, buddy);

    if (confirmed && rec.qslDate) {
      // Only compare local dates if both instants are known. Date-only ADIF
      // confirmations have no offset information, so compare both in UTC.
      const received = rec.timeOn && rec.qslTime
        ? localCalendar(rec.qslDate, rec.qslTime, this.opts.tzOffsetHours) : null;
      const qsoDate = received ? local.date : utcDate;
      const qslDate = received?.date ?? rec.qslDate;
      const d = dayDiff(qsoDate, qslDate);
      if (d >= 0 && (!b.fastQsl || d < b.fastQsl.days)) {
        b.fastQsl = { call: rec.call, qsoDate, qslDate, days: d };
      }
    }

    // Compare the two station locations for every propagation type. A multi-grid
    // contact contributes one representative pair, never multiple ranked QSOs.
    if (grids.length) {
      const candidate: OdxCandidate = {
        kind, grid: grids[0], call: rec.call, band: rec.band, mode: rec.mode,
        date: rec.date, country: rec.country,
        satName: kind === 'satellite' ? rec.satName : undefined,
      };
      if (homes.length) this.considerOdx(b, candidate, homes[0], false);
      else if (b.deferred.length < MAX_DEFERRED) b.deferred.push(candidate);
    }

    if (!b.minDate || rec.date < b.minDate) b.minDate = rec.date;
    if (!b.maxDate || rec.date > b.maxDate) b.maxDate = rec.date;
  }

  private considerOdx(b: YearBucket, rec: OdxCandidate, myGrid: string, inferredHome: boolean): void {
    const from = gridToLatLon(myGrid), to = gridToLatLon(rec.grid);
    if (!from || !to) return;
    const km = haversineKm(from, to);
    if (!inferredHome) {
      b.travel.km += km;
      b.travel.count++;
      // 重合点与对跖点没有唯一的初始方位。
      if (km > .001 && km < Math.PI * EARTH_RADIUS_KM - .001) {
        b.travel.bearings[Math.round(bearingDeg(from, to) / 22.5) % 16]++;
      }
    }
    const odx: OdxRecord = { ...rec, myGrid, inferredHome, distanceKm: Math.round(km) };
    const best = b.odxByKind[rec.kind];
    if (!best || odx.distanceKm > best.distanceKm) b.odxByKind[rec.kind] = odx;
    if (!b.odx || odx.distanceKm > b.odx.distanceKm) b.odx = odx;

    // Only observed pairs are sampled for the background arcs.
    if (!inferredHome && km >= 1000 && km <= 13890 && b.routeSample.size < 48) {
      b.routeSample.set(rec.grid, myGrid);
    }
    const index = b.odxList.findIndex(item => item.distanceKm < odx.distanceKm);
    if (index >= 0) b.odxList.splice(index, 0, odx);
    else if (b.odxList.length < 12) b.odxList.push(odx);
    if (b.odxList.length > 12) b.odxList.pop();
  }

  private bucket(year: number): YearBucket {
    let b = this.buckets.get(year);
    if (!b) {
      b = {
        year,
        qso: 0,
        qsl: 0,
        stations: new Map(),
        dxcc: new Map(),
        dxccConfirmed: new Set(),
        dxccMissing: 0,
        continents: new Set(),
        daily: new Map(),
        bands: new Map(),
        modes: new Map(),
        groups: { CW: 0, DATA: 0, PHONE: 0, OTHER: 0 },
        byHour: new Array(24).fill(0),
        night: 0,
        morning: 0,
        weekend: 0,
        emeCount: 0,
        props: new Map(),
        satellites: { count: 0, byName: new Map() },
        grids: new Set(),
        gridCounts: new Map(),
        months: new Array(12).fill(0),
        buddies: new Map(),
        fastQsl: null,
        myGrids: new Map(),
        fallbackGrid: '',
        deferred: [],
        odx: null,
        odxByKind: {},
        odxList: [],
        travel: { km: 0, count: 0, bearings: Array(16).fill(0) },
        routeSample: new Map(),
        minDate: '',
        maxDate: '',
        countries: new Map(),
      };
      this.buckets.set(year, b);
    }
    return b;
  }

  /** 记录本方网格候选：优先使用出现最多的 MY_GRIDSQUARE */
  finalizeGrids(): void {
    for (const b of this.buckets.values()) {
      let best = '';
      let bestCount = 0;
      for (const [grid, count] of b.myGrids) {
        if (count > bestCount) {
          best = grid;
          bestCount = count;
        }
      }
      b.fallbackGrid = best;
      if (best && b.deferred.length) {
        for (const c of b.deferred) {
          this.considerOdx(b, c, best, true);
        }
        b.deferred = [];
      }
    }
  }

  get years(): number[] {
    return [...this.buckets.keys()].sort((a, b) => b - a);
  }

  /** 主呼号：各年中出现最多的 STATION_CALLSIGN */
  get callsign(): string {
    const counts = new Map<string, number>();
    for (const b of this.buckets.values()) {
      for (const [station, n] of b.stations) counts.set(station, (counts.get(station) ?? 0) + n);
    }
    let best = '';
    let n = 0;
    for (const [call, count] of counts) {
      if (count > n) {
        best = call;
        n = count;
      }
    }
    return best;
  }

  result(year: number): YearStats {
    const b = this.buckets.get(year);
    if (!b) throw new Error(`没有 ${year} 年的通联记录`);

    const qslRate = b.qso ? (b.qsl / b.qso) * 100 : 0;
    const bands: BandStat[] = [...b.bands.entries()]
      .map(([band, v]) => ({
        band,
        qso: v.qso,
        qsl: v.qsl,
        rate: v.qso ? (v.qsl / v.qso) * 100 : 0,
        share: b.qso ? (v.qso / b.qso) * 100 : 0,
      }))
      .sort((x, y) => y.qso - x.qso);

    const modes: ModeStat[] = [...b.modes.values()]
      .map((m) => ({
        label: m.label,
        count: m.count,
        share: b.qso ? (m.count / b.qso) * 100 : 0,
        group: m.group,
      }))
      .sort((x, y) => y.count - x.count);

    let peakDate = '';
    let peakCount = 0;
    for (const [date, count] of b.daily) {
      if (count > peakCount) {
        peakDate = date;
        peakCount = count;
      }
    }

    // 「年度电波老友」必须是重复通联：只见过一次的人不算老友，
    // 此时保持 null，让界面落到「还没有重复通联」的说明。
    let buddy: YearStats['buddy'] = null;
    for (const [call, v] of b.buddies) {
      if (v.count < 2) continue;
      if (!buddy || v.count > buddy.count) buddy = { call, count: v.count, days: v.days.size };
    }

    const hourTotal = b.byHour.reduce((a, c) => a + c, 0) || 1;
    let peakHour = 0;
    for (let i = 1; i < 24; i++) if (b.byHour[i] > b.byHour[peakHour]) peakHour = i;

    const topCountries = [...b.countries.entries()]
      .map(([country, count]) => ({ country, count }))
      .sort((x, y) => y.count - x.count)
      .slice(0, 8);

    const odxList = b.odxList.slice();
    const satellitesByName = [...b.satellites.byName]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en'));

    return {
      year: b.year,
      callsign: this.callsign,
      qsoTotal: b.qso,
      qslTotal: b.qsl,
      qslRate,
      dxccCount: b.dxcc.size,
      dxccMissing: b.dxccMissing,
      dxccConfirmed: b.dxccConfirmed.size,
      dxccList: [...b.dxcc.keys()].slice(0, 120),
      continents: [...b.continents].sort(),
      activeDays: b.daily.size,
      dailyCounts: Object.fromEntries(b.daily),
      peak: { date: peakDate, count: peakCount },
      bands,
      modes,
      modeGroups: b.groups,
      odx: b.odx,
      odxByKind: b.odxByKind,
      odxList,
      travel: { ...b.travel, bearings: [...b.travel.bearings] },
      routeSample: Array.from(b.routeSample, ([grid, myGrid]) => ({ grid, myGrid })),
      buddy,
      fastQsl: b.fastQsl,
      night: {
        count: b.night,
        share: (b.night / hourTotal) * 100,
        peakHour,
        peakHourCount: b.byHour[peakHour],
      },
      morning: { count: b.morning, share: (b.morning / hourTotal) * 100 },
      weekendShare: (b.weekend / b.qso) * 100,
      emeCount: b.emeCount,
      props: [...b.props]
        .map(([code, { firstAt, ...v }]) => ({ code, ...v }))
        .sort((x, y) => y.count - x.count || PROP_CODES.indexOf(x.code) - PROP_CODES.indexOf(y.code)),
      satellites: {
        count: b.satellites.count,
        names: [...b.satellites.byName.keys()].sort(),
        byName: satellitesByName,
      },
      grids: { count: b.grids.size, sample: [...b.grids].slice(0, 12) },
      gridPoints: gridPoints(b.gridCounts),
      months: b.months,
      byHour: b.byHour,
      topCountries,
      myGrid: b.fallbackGrid,
      firstDate: b.minDate || null,
      lastDate: b.maxDate || null,
    };
  }

  results(): YearStats[] {
    return this.years.map((y) => this.result(y));
  }
}
