/**
 * 解析与聚合的核心，两条执行路径共用：
 *  - 小日志（<= 500 条且 <= 1 MB）：在主线程直接跑，省掉建 Worker 的固定开销。
 *  - 大日志：在 Web Worker 里跑，避免阻塞界面。
 *
 * 两条路径必须给出完全一致的结果，所以逻辑集中在这里，不做两份实现。
 */
import { AdifStreamParser, toQsoRecord } from './adif';
import { StatsEngine } from './stats';
import { checkLotwIntegrity } from './lotwIntegrity';
import { LotwIntegrityError } from './lotwError';
import type { LotwMarkers } from './lotwIntegrity';
import type { ParseProgress, ParseResult } from './types';
import { t } from '../i18n';
import type { Lang } from '../i18n';

/** 判定「小日志」的两条线，二者都满足才走主线程 */
export const SMALL_LOG_MAX_RECORDS = 500;
export const SMALL_LOG_MAX_BYTES = 1 << 20; // 1 MiB

export interface CollectorOptions {
  tzOffsetHours?: number;
  /** 解析过程中回调进度；不给则静默 */
  onProgress?: (phase: ParseProgress['phase'], loaded: number, records: number, message: string) => void;
  /** 进度与错误文案的语言；默认中文（Worker 旧消息不带 lang 时也能用） */
  lang?: Lang;
}

export class QsoCollector {
  readonly parser: AdifStreamParser;
  readonly engine: StatsEngine;
  readonly stations = new Set<string>();
  loaded = 0;
  /** 传给 toQsoRecord 之前就丢掉（缺呼号或日期）的条数 */
  private dropped = 0;

  constructor(private opts: CollectorOptions = {}) {
    this.engine = new StatsEngine({ tzOffsetHours: opts.tzOffsetHours });
    this.parser = new AdifStreamParser({
      progressEvery: 400,
      onRecord: (raw) => {
        const rec = toQsoRecord(raw);
        if (!rec) {
          this.dropped++;
          return;
        }
        if (rec.station) this.stations.add(rec.station);
        this.engine.add(rec);
      },
      onProgress: (count, bytes) =>
        this.opts.onProgress?.(
          'parsing',
          bytes,
          count,
          t(this.opts.lang ?? 'zh', 'parse.parsed', { n: count.toLocaleString() }),
        ),
    });
  }

  push(chunk: Uint8Array): void {
    this.loaded += chunk.byteLength;
    this.parser.push(chunk);
    this.parser.drain();
    this.opts.onProgress?.(
      'parsing',
      this.loaded,
      this.parser.records,
      t(this.opts.lang ?? 'zh', 'parse.reading', {
        mb: (this.loaded / 1048576).toFixed(1),
        n: this.parser.records.toLocaleString(),
      }),
    );
  }

  /**
   * 结束解析并产出结果。
   * 不做「有没有解析到记录」之外的判断：完整性由 checkLotwIntegrity 决定，
   * 这样调用方可以先把两种失败区分开再决定提示语。
   */
  finish(totalBytes: number, elapsedMs: number): ParseResult {
    this.parser.finish();
    this.opts.onProgress?.(
      'aggregating',
      totalBytes,
      this.parser.records,
      t(this.opts.lang ?? 'zh', 'parse.aggregating'),
    );
    this.engine.finalizeGrids();
    const years = this.engine.results();
    if (years.length === 0) {
      throw new Error(t(this.opts.lang ?? 'zh', 'parse.noRecords'));
    }
    return {
      years,
      primaryYear: years[0].year,
      records: this.parser.records,
      bytes: this.parser.bytes,
      elapsedMs: Math.round(elapsedMs),
      skipped: this.parser.skipped + this.engine.skipped + this.dropped,
      stations: [...this.stations].slice(0, 8),
    };
  }

  /**
   * 结束解析，先判完整性再产出结果。
   *
   * 顺序很重要：零记录有两种原因——登录错误页（不是 ADIF）或真的没记录。
   * 先做完整性判定，才能给出「账号密码错误」这类准确提示，而不是笼统的
   * 「没有解析到有效的 ADIF 记录」。
   */
  finishChecked(
    totalBytes: number,
    elapsedMs: number,
    opts: { requireLotwMarkers: boolean },
  ): { result: ParseResult; markers: LotwMarkers } {
    const lang = this.opts.lang ?? 'zh';
    this.parser.finish();
    this.opts.onProgress?.('aggregating', totalBytes, this.parser.records, t(lang, 'parse.aggregating'));
    const markers = this.markers();
    const verdict = checkLotwIntegrity(markers, { requireLotwMarkers: opts.requireLotwMarkers, lang });
    if (!verdict.ok) throw new LotwIntegrityError(verdict.message, verdict.kind);

    this.engine.finalizeGrids();
    const years = this.engine.results();
    if (years.length === 0) {
      throw new Error(t(lang, 'parse.noRecords'));
    }
    return {
      result: {
        years,
        primaryYear: years[0].year,
        records: this.parser.records,
        bytes: this.parser.bytes,
        elapsedMs: Math.round(elapsedMs),
        skipped: this.parser.skipped + this.engine.skipped + this.dropped,
        stations: [...this.stations].slice(0, 8),
      },
      markers,
    };
  }

  /** 完整性信号，交给 checkLotwIntegrity 判定 */
  markers(): LotwMarkers {
    const r = this.parser.residue;
    return {
      sawEoh: this.parser.sawEoh,
      sawEof: this.parser.sawEof,
      declaredRecords: this.parser.declaredRecords,
      records: this.parser.records,
      truncated: r.unterminatedTag || r.unterminatedValue || r.unterminatedRecord,
    };
  }
}

/**
 * 一次性解析一段已经完整读入内存的字节。
 * 主线程小日志路径用这个；Worker 的 parse-buffer 也走它。
 */
export function parseBufferInline(
  bytes: Uint8Array,
  opts: {
    tzOffsetHours?: number;
    onProgress?: CollectorOptions['onProgress'];
    /** 是否要求 LoTW 专有标记（<APP_LoTW_EOF>、APP_LOTW_NUMREC）。默认不要求。 */
    requireLotwMarkers?: boolean;
    /** 进度与错误文案的语言；默认中文 */
    lang?: Lang;
  } = {},
): { result: ParseResult; markers: LotwMarkers } {
  const started = performance.now();
  const collector = new QsoCollector(opts);
  collector.push(bytes);
  return collector.finishChecked(bytes.byteLength, performance.now() - started, {
    requireLotwMarkers: opts.requireLotwMarkers ?? false,
  });
}
