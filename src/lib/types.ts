/** ADIF 记录里我们关心的字段（其余字段在解析时丢弃，保持内存紧凑）。 */
export interface QsoRecord {
  call: string;
  /** 本台呼号（STATION_CALLSIGN / OPERATOR） */
  station?: string;
  /** YYYYMMDD */
  date: string;
  /** HHMMSS（UTC） */
  timeOn: string;
  band: string;
  freq?: number;
  mode: string;
  submode?: string;
  propMode?: string;
  satName?: string;
  /** 对方网格 */
  grid?: string;
  vuccGrids?: string[];
  myVuccGrids?: string[];
  /** 我的网格 */
  myGrid?: string;
  country?: string;
  dxcc?: number;
  cont?: string;
  /** Y / N / 空 */
  qslRcvd?: string;
  /** YYYYMMDD */
  qslDate?: string;
  qslTime?: string;
  modeGroup: ModeGroup;
}

export type ModeGroup = 'CW' | 'DATA' | 'PHONE' | 'OTHER';

export interface BandStat {
  band: string;
  qso: number;
  qsl: number;
  rate: number;
  /** 该频段占比 */
  share: number;
}

export interface ModeStat {
  label: string;
  count: number;
  share: number;
  group: ModeGroup;
}

export type OdxKind = 'ground' | 'satellite' | 'eme';

export interface OdxRecord {
  kind: OdxKind;
  inferredHome: boolean;
  satName?: string;
  call: string;
  distanceKm: number;
  grid: string;
  myGrid: string;
  band: string;
  mode: string;
  date: string;
  country?: string;
}

export interface YearStats {
  year: number;
  callsign: string;
  qsoTotal: number;
  qslTotal: number;
  qslRate: number;
  /** 日志明确提供的不同 DXCC 编号数，包含未确认通联 */
  dxccCount: number;
  dxccConfirmed: number;
  dxccMissing: number;
  dxccList: string[];
  continents: string[];
  activeDays: number;
  dailyCounts: Record<string, number>;
  peak: { date: string; count: number };
  bands: BandStat[];
  modes: ModeStat[];
  modeGroups: Record<ModeGroup, number>;
  odx: OdxRecord | null;
  odxByKind: Partial<Record<OdxKind, OdxRecord>>;
  odxList: OdxRecord[];
  /** 供滚动地球使用的网格对，不含呼号、日期等原始记录信息。 */
  routeSample?: { myGrid: string; grid: string }[];
  buddy: { call: string; count: number; days: number } | null;
  fastQsl: { call: string; qsoDate: string; qslDate: string; days: number } | null;
  night: { count: number; share: number; peakHour: number; peakHourCount: number };
  morning: { count: number; share: number };
  weekendShare: number;
  /** 月球反射通联次数；旧缓存不含该字段。 */
  emeCount?: number;
  satellites: {
    count: number;
    names: string[];
    /** 仅统计有 SAT_NAME 的通联，按次数降序；旧缓存不含该字段。 */
    byName?: { name: string; count: number }[];
  };
  grids: { count: number; sample: string[] };
  /** 地图用的网格点（有经纬度、按通联次数降序，受上限约束） */
  gridPoints: { grid: string; lat: number; lon: number; count: number }[];
  months: number[];
  byHour: number[];
  topCountries: { country: string; count: number }[];
  /** 我的主网格（出现最多的 MY_GRIDSQUARE） */
  myGrid: string;
  firstDate: string | null;
  lastDate: string | null;
}

export interface ParseProgress {
  demo?: boolean;
  phase: 'reading' | 'parsing' | 'aggregating' | 'done';
  parsed: number;
  totalBytes: number;
  loadedBytes: number;
  records: number;
  message: string;
  /** 本次任务已用时（ms）；用于估算剩余时间，缺省时只显示阶段名 */
  elapsedMs?: number;
}

export interface ParseResult {
  years: YearStats[];
  primaryYear: number;
  records: number;
  bytes: number;
  elapsedMs: number;
  skipped: number;
  stations: string[];
}

export interface BadgeRuleResult {
  id: string;
  icon: string;
  title: string;
  short: string;
  detail: string;
  score: number;
}

export interface BadgeSet {
  main: BadgeRuleResult;
  subs: BadgeRuleResult[];
  all: BadgeRuleResult[];
}
