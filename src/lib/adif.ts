/**
 * 轻量流式 ADIF 解析器。
 *
 * 关键点：
 *  - ADIF 的 `<TAG:LEN:TYPE>` 中 LEN 是 **字节数**，不能按 JS 字符切片，
 *    否则中文/表情 COMMENT 会把后续字段整体错位。因此这里全部在 Uint8Array 上工作。
 *  - 字段值里允许出现 `<` `>`，所以必须先读长度再跳过值，而不是用正则切分。
 *  - 只保留统计需要的字段，丢弃 COMMENT / NOTES 等大字段，万级 QSO 也不会爆内存。
 */
import type { ModeGroup, QsoRecord } from '../lib/types';

const LT = 0x3c; // '<'
const GT = 0x3e; // '>'
const utf8 = new TextDecoder('utf-8');

/** ADIF 里同一含义的不同字段名 */
const FIELD_ALIASES: Record<string, keyof RawFields> = {
  CALL: 'call',
  STATION_CALLSIGN: 'stationCall',
  OPERATOR: 'operator',
  QSO_DATE: 'date',
  TIME_ON: 'timeOn',
  TIME_OFF: 'timeOff',
  BAND: 'band',
  BAND_RX: 'bandRx',
  FREQ: 'freq',
  FREQ_RX: 'freqRx',
  MODE: 'mode',
  SUBMODE: 'submode',
  PROP_MODE: 'propMode',
  SAT_NAME: 'satName',
  GRIDSQUARE: 'grid',
  GRID: 'grid',
  VUCC_GRIDS: 'vucc',
  MY_VUCC_GRIDS: 'myVucc',
  MY_GRIDSQUARE: 'myGrid',
  MY_GRID: 'myGrid',
  COUNTRY: 'country',
  DXCC: 'dxcc',
  CONT: 'cont',
  QSL_RCVD: 'qslRcvd',
  QSLRDATE: 'qslDate',
  LOTW_QSL_RCVD: 'lotwQslRcvd',
  LOTW_QSLRDATE: 'lotwQslDate',
  APP_LOTW_RXQSL: 'rxQsl',
  APP_LOTW_MODEGROUP: 'lotwModeGroup',
  APP_LOTW_CREDIT_GRANTED: 'lotwCredit',
};

export interface RawFields {
  call?: string;
  stationCall?: string;
  operator?: string;
  date?: string;
  timeOn?: string;
  timeOff?: string;
  band?: string;
  bandRx?: string;
  freq?: number;
  freqRx?: number;
  mode?: string;
  submode?: string;
  propMode?: string;
  satName?: string;
  grid?: string;
  vucc?: string;
  myVucc?: string;
  myGrid?: string;
  country?: string;
  dxcc?: number;
  cont?: string;
  qslRcvd?: string;
  qslDate?: string;
  lotwQslRcvd?: string;
  lotwQslDate?: string;
  rxQsl?: string;
  lotwModeGroup?: string;
  lotwCredit?: string;
}

/** 频段表（MHz 下限），用于 FREQ → BAND 的兜底推导 */
const BAND_EDGES: Array<[number, string]> = [
  [1.8, '160m'],
  [2.5, '80m'],
  [3.5, '80m'],
  [5.3, '60m'],
  [7, '40m'],
  [10.1, '30m'],
  [14, '20m'],
  [18.068, '17m'],
  [21, '15m'],
  [24.89, '12m'],
  [28, '10m'],
  [50, '6m'],
  [144, '2m'],
  [430, '70cm'],
  [1240, '23cm'],
  [2300, '13cm'],
  [5650, '6cm'],
  [10000, '3cm'],
];

export function bandFromFreq(mhz: number): string {
  let band = 'other';
  for (const [min, name] of BAND_EDGES) {
    if (mhz >= min) band = name;
  }
  return band;
}

const KNOWN_BANDS = new Set([
  '160M', '80M', '60M', '40M', '30M', '20M', '17M', '15M', '12M', '10M',
  '6M', '4M', '2M', '1.25M', '70CM', '33CM', '23CM', '13CM', '9CM', '6CM', '3CM',
]);

export function normalizeBand(raw?: string, freq?: number): string {
  if (raw) {
    const b = raw.trim().toUpperCase().replace(/\s+/g, '');
    if (b) {
      // "20M" -> "20m", "70CM" -> "70cm"
      if (KNOWN_BANDS.has(b)) return b.toLowerCase();
      const m = b.match(/^(\d+(?:\.\d+)?)(CM|MM|M)$/);
      if (m) return `${m[1]}${m[2].toLowerCase()}`;
      return b.toLowerCase();
    }
  }
  if (freq && Number.isFinite(freq) && freq > 0) return bandFromFreq(freq);
  return 'other';
}

export function modeGroupOf(mode: string, submode?: string, lotwGroup?: string): ModeGroup {
  const g = (lotwGroup || '').trim().toUpperCase();
  if (g === 'CW') return 'CW';
  if (g === 'DATA' || g === 'DATA/DIGI') return 'DATA';
  if (g === 'PHONE' || g === 'VOICE') return 'PHONE';

  const m = (mode || '').trim().toUpperCase();
  const sub = (submode || '').trim().toUpperCase();
  if (/^(CW|PCW)$/.test(m)) return 'CW';
  if (['SSB', 'USB', 'LSB', 'AM', 'FM', 'PHONE', 'NFM', 'WFM'].includes(m)) return 'PHONE';
  if (
    [
      'FT8', 'FT4', 'JT65', 'JT9', 'JT4', 'MFSK', 'MFSK16', 'MFSK32', 'PSK', 'PSK31', 'PSK63',
      'RTTY', 'RTTYM', 'OLIVIA', 'DOMINO', 'CONTESTIA', 'HELL', 'FSK441', 'ISCAT', 'MSK144',
      'Q65', 'JS8', 'DIGITALVOICE', 'DMR', 'DSTAR', 'FUSION', 'DIGI', 'DATA', 'VARAHF',
      'VARAC', 'WSPR', 'PACKET', 'PACTOR', 'AMTOR', 'CLOVER', 'THOR', 'ROS',
    ].includes(m)
  ) {
    return 'DATA';
  }
  if (m === 'SSB' || sub === 'USB' || sub === 'LSB') return 'PHONE';
  return 'OTHER';
}

/** 展示用模式名归一：把 FT8/FT4 合并成一条，FM/SAT 等保持可辨识 */
export function canonicalMode(mode: string, submode?: string): { key: string; label: string; group: ModeGroup } {
  const m = (mode || 'UNKNOWN').trim().toUpperCase();
  const group = modeGroupOf(m, submode);
  if (m === 'FT8' || m === 'FT4') return { key: 'FT8/FT4', label: 'FT8 / FT4', group: 'DATA' };
  if (group === 'CW') return { key: 'CW', label: 'CW', group: 'CW' };
  if (m === 'SSB' || m === 'USB' || m === 'LSB') return { key: 'SSB', label: 'SSB', group: 'PHONE' };
  if (m === 'FM') return { key: 'FM', label: 'FM', group: 'PHONE' };
  if (m === 'AM') return { key: 'AM', label: 'AM', group: 'PHONE' };
  if (group === 'DATA') return { key: m, label: m, group: 'DATA' };
  return { key: m, label: m, group };
}

const asciiTag = (bytes: Uint8Array, start: number, end: number): string => {
  let s = '';
  for (let i = start; i < end; i++) s += String.fromCharCode(bytes[i]);
  return s.toUpperCase();
};

export interface AdifParserOptions {
  onRecord?: (rec: RawFields) => void;
  /** 每解析多少条回调一次进度（默认 500） */
  progressEvery?: number;
  onProgress?: (records: number, bytes: number) => void;
}

/** 文件结束时仍残留的半截内容，用于判断是否被截断 */
export interface ParserResidue {
  /** 缓冲区里还留着一个没收完的 <TAG:LEN>（值还没到齐） */
  unterminatedValue: boolean;
  /** 缓冲区里还有 '<' 但没等到 '>' */
  unterminatedTag: boolean;
  /** 最后一条记录有字段但没有 <EOR>（已被 finish() 提交） */
  unterminatedRecord: boolean;
}

export type ParseEvent =
  | { kind: 'record'; record: RawFields }
  | { kind: 'end' };

export class AdifStreamParser {
  private buf: Uint8Array = new Uint8Array(0);
  private pos = 0;
  private pending: RawFields = {};
  private hasHeader = false;
  records = 0;
  bytes = 0;
  skipped = 0;

  /** 完整性信号：是否见过 <EOH> / <APP_LoTW_EOF>、头部声明的记录数 */
  sawEoh = false;
  sawEof = false;
  /** APP_LoTW_NUMREC 的值；缺失或非法时为 null */
  declaredRecords: number | null = null;
  /** finish() 之后仍残留的半截内容 */
  residue: ParserResidue = {
    unterminatedValue: false,
    unterminatedTag: false,
    unterminatedRecord: false,
  };

  constructor(private opts: AdifParserOptions = {}) {}

  /** 送入一段字节；内部可能多次切片，调用方可以放心按任意大小喂 */
  push(chunk: Uint8Array): void {
    this.bytes += chunk.length;
    const rest = this.pos > 0 || this.buf.length > 0 ? this.buf.subarray(this.pos) : null;
    if (!rest || rest.length === 0) {
      this.buf = chunk;
      this.pos = 0;
      return;
    }
    const merged = new Uint8Array(rest.length + chunk.length);
    merged.set(rest, 0);
    merged.set(chunk, rest.length);
    this.buf = merged;
    this.pos = 0;
  }

  /** 解析已缓冲的全部完整字段，返回是否有进展 */
  drain(): boolean {
    let progressed = false;
    const buf = this.buf;
    while (true) {
      // 找到下一个 '<'
      let lt = -1;
      for (let i = this.pos; i < buf.length; i++) {
        if (buf[i] === LT) {
          lt = i;
          break;
        }
      }
      if (lt === -1) {
        // 丢弃已确认的纯文本（ADIF 头之前可能有多余内容）
        this.pos = buf.length;
        break;
      }

      let gt = -1;
      for (let i = lt + 1; i < buf.length; i++) {
        if (buf[i] === GT) {
          gt = i;
          break;
        }
      }
      if (gt === -1) {
        // 标签未收完
        this.pos = lt;
        break;
      }

      const spec = asciiTag(buf, lt + 1, gt);
      if (spec.length === 0) {
        this.pos = gt + 1;
        continue;
      }

      const parts = spec.split(':');
      const name = parts[0].trim();
      const len = parts.length > 1 ? Number.parseInt(parts[1], 10) : 0;

      if (name === 'EOH') {
        this.hasHeader = true;
        this.sawEoh = true;
        this.pos = gt + 1;
        progressed = true;
        continue;
      }

      // APP_LoTW_EOF 是「文件结束」标记，后面没有 <EOR>，不能当普通字段读。
      // 实时记录它，用来判断这份下载是否收完。
      if (name === 'APP_LOTW_EOF') {
        this.sawEof = true;
        this.pos = gt + 1;
        progressed = true;
        continue;
      }

      if (name === 'EOR') {
        this.commit();
        this.pos = gt + 1;
        progressed = true;
        continue;
      }

      if (!Number.isFinite(len) || len < 0) {
        this.pos = gt + 1;
        this.skipped++;
        continue;
      }

      const valueStart = gt + 1;
      const valueEnd = valueStart + len;
      if (valueEnd > buf.length) {
        // 值还没到齐，等下一个 chunk
        this.pos = lt;
        break;
      }

      const alias = FIELD_ALIASES[name];
      if (alias) {
        const value = utf8.decode(buf.subarray(valueStart, valueEnd)).trim();
        if (value) this.assign(alias, value);
      } else if (name === 'APP_LOTW_NUMREC' && !this.hasHeader) {
        // 头部字段：本次下载声明的 QSO 记录数，用于和实际条数比对
        const n = Number.parseInt(utf8.decode(buf.subarray(valueStart, valueEnd)).trim(), 10);
        this.declaredRecords = Number.isFinite(n) && n >= 0 ? n : null;
      }
      this.pos = valueEnd;
      progressed = true;
    }

    // 压缩已消费的缓冲，避免大文件时反复拷贝
    if (this.pos > 1 << 20) {
      this.buf = this.buf.subarray(this.pos);
      this.pos = 0;
    }
    return progressed;
  }

  private assign(key: keyof RawFields, value: string): void {
    switch (key) {
      case 'freq':
      case 'freqRx':
      case 'dxcc': {
        if (key === 'dxcc' && !/^\d{1,3}$/.test(value)) break;
        const n = Number.parseFloat(value);
        if (Number.isFinite(n)) (this.pending[key] as number) = n;
        break;
      }
      default:
        (this.pending[key] as string) = value;
    }
  }

  private commit(): void {
    const f = this.pending;
    this.pending = {};
    if (!f.call && !f.date) {
      this.skipped++;
      return;
    }
    this.records++;
    this.opts.onRecord?.(f);
    if (this.opts.progressEvery && this.records % this.opts.progressEvery === 0) {
      this.opts.onProgress?.(this.records, this.bytes);
    }
  }

  /** 文件结束：处理最后一条没有 <eor> 的记录，并记录残留的半截内容 */
  finish(): void {
    this.drain();
    const hadPending = Boolean(this.pending.call || this.pending.date || Object.keys(this.pending).length);
    if (this.pending.call || this.pending.date) this.commit();
    this.pending = {};
    // drain() 之后仍留在缓冲区里的，就是没来得及收完的部分。
    // 注意 APP_LoTW_EOF 之前可能存在的空白不算截断。
    const rest = this.buf.subarray(this.pos);
    let unterminatedTag = false;
    let unterminatedValue = false;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === LT) {
        let gt = -1;
        for (let j = i + 1; j < rest.length; j++) {
          if (rest[j] === GT) { gt = j; break; }
        }
        if (gt === -1) unterminatedTag = true;
        else unterminatedValue = true;
        break;
      }
      // 非空白文本也算残渣：正常 ADIF 在记录之间不应有可见内容
      if (rest[i] !== 0x0a && rest[i] !== 0x0d && rest[i] !== 0x20 && rest[i] !== 0x09) {
        unterminatedTag = true;
        break;
      }
    }
    this.residue = {
      unterminatedTag,
      unterminatedValue,
      // 最后一条有字段但没等到 <EOR>：已被上面的 commit() 顺手提交，
      // 若文件也缺 EOF，这条记录的内容可能不完整。
      unterminatedRecord: hadPending && !this.sawEof,
    };
    this.opts.onProgress?.(this.records, this.bytes);
  }
}

/** 一次性解析（测试用） */
export function parseAdif(text: string): RawFields[] {
  const out: RawFields[] = [];
  const enc = new TextEncoder();
  const p = new AdifStreamParser({ onRecord: (r) => out.push(r) });
  p.push(enc.encode(text));
  p.finish();
  return out;
}

function vuccList(raw?: string) {
  if (!raw) return undefined;
  const grids = raw.toUpperCase().split(',').map(g => g.trim()).filter(g => /^[A-R]{2}\d{2}(?:[A-X]{2}(?:\d{2})?)?$/.test(g));
  return grids.length ? [...new Set(grids)] : undefined;
}

/** RawFields → QsoRecord（统计引擎使用的紧凑结构） */
export function toQsoRecord(f: RawFields): QsoRecord | null {
  const date = (f.date || '').replace(/[^0-9]/g, '').slice(0, 8);
  if (date.length !== 8) return null;
  const stamp = new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6)));
  if (stamp.toISOString().slice(0, 10).replace(/-/g, '') !== date) return null;
  const time = (f.timeOn ?? '').replace(/:/g, '');
  if (time && !/^(?:[01]\d|2[0-3])[0-5]\d(?:[0-5]\d)?$/.test(time)) return null;
  const call = (f.call || '').trim().toUpperCase();
  if (!call) return null;

  const mode = (f.mode || 'UNKNOWN').trim().toUpperCase();
  const submode = f.submode?.trim().toUpperCase();
  const band = normalizeBand(f.band, f.freq);
  const group = modeGroupOf(mode, submode, f.lotwModeGroup);

  // LoTW 导出里确认状态在 LOTW_QSL_RCVD，也有用 QSL_RCVD 的
  const qslRcvd = (f.lotwQslRcvd || f.qslRcvd || '').trim().toUpperCase();
  const rx = (f.rxQsl ?? '').replace(/[^0-9]/g, '');
  const qslDate = (f.lotwQslDate || f.qslDate || rx.slice(0, 8) || '').replace(/[^0-9]/g, '').slice(0, 8);

  return {
    call,
    station: (f.stationCall || f.operator || '').trim().toUpperCase() || undefined,
    date,
    timeOn: time ? time.padEnd(6, '0') : '',
    band,
    freq: f.freq,
    mode,
    submode,
    propMode: f.propMode?.toUpperCase(),
    satName: f.satName?.toUpperCase(),
    vuccGrids: vuccList(f.vucc),
    myVuccGrids: vuccList(f.myVucc),
    grid: (f.grid || '').toUpperCase().replace(/\s/g, '') || undefined,
    myGrid: (f.myGrid || '').toUpperCase().replace(/\s/g, '') || undefined,
    country: f.country?.trim() || undefined,
    dxcc: Number.isFinite(f.dxcc) ? f.dxcc : undefined,
    cont: f.cont?.trim().toUpperCase() || undefined,
    qslRcvd: qslRcvd === 'Y' ? 'Y' : qslRcvd === 'N' ? 'N' : undefined,
    qslTime: rx.startsWith(qslDate) && /^\d{8}(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(rx)
      ? rx.slice(8) : undefined,
    qslDate: qslDate.length === 8 ? qslDate : undefined,
    modeGroup: group,
  };
}
