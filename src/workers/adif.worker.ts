/**
 * ADIF 解析 Worker：主线程只负责把文件流/字节缓冲递进来，这里完成解析与聚合。
 *
 * 消息协议（主线程 → Worker）：
 *   { type: 'parse', file: File, tzOffsetHours?: number }         // 本地文件，Worker 自己切片读
 *   { type: 'parse-stream', name, total, tzOffsetHours }          // 开始一个流
 *   { type: 'chunk', buffer: ArrayBuffer }                        // 流的下一段字节
 *   { type: 'end' }                                               // 流结束
 *   { type: 'parse-buffer', buffer, name?, tzOffsetHours? }       // 一次性缓冲
 *   { type: 'cancel' }
 * Worker → 主线程：
 *   { type: 'progress', payload: ParseProgress }
 *   { type: 'done', payload: ParseResult }
 *   { type: 'error', message }
 *   { type: 'cancelled' }
 */
import { AdifStreamParser, toQsoRecord } from '../lib/adif';
import { StatsEngine } from '../lib/stats';
import type { ParseProgress, ParseResult } from '../lib/types';

let cancelled = false;
let active: ParseContext | null = null;

type InMsg =
  | { type: 'parse'; file: File; tzOffsetHours?: number }
  | { type: 'parse-stream'; name: string; total: number; tzOffsetHours?: number }
  | { type: 'chunk'; buffer: ArrayBuffer }
  | { type: 'end' }
  | { type: 'parse-buffer'; buffer: ArrayBuffer; name?: string; tzOffsetHours?: number }
  | { type: 'cancel' };

function post(msg: unknown) {
  (self as unknown as Worker).postMessage(msg);
}

interface StreamMeta {
  name: string;
  total: number;
}

class ParseContext {
  readonly started = performance.now();
  readonly engine: StatsEngine;
  readonly parser: AdifStreamParser;
  readonly stations = new Set<string>();
  size: number;
  loaded = 0;
  lastEmit = 0;

  constructor(tzOffsetHours: number | undefined, size: number) {
    this.engine = new StatsEngine({ tzOffsetHours });
    this.size = size;
    this.parser = new AdifStreamParser({
      progressEvery: 400,
      onRecord: (raw) => {
        const rec = toQsoRecord(raw);
        if (!rec) return;
        if (rec.station) this.stations.add(rec.station);
        this.engine.add(rec);
      },
      onProgress: (count, bytes) => this.emit('parsing', bytes, count, `已解析 ${count.toLocaleString()} 条 QSO`),
    });
  }

  emit(phase: ParseProgress['phase'], bytes: number, records: number, message: string) {
    const now = performance.now();
    if (now - this.lastEmit < 90 && phase !== 'done' && phase !== 'aggregating') return;
    this.lastEmit = now;
    post({
      type: 'progress',
      payload: {
        phase,
        parsed: bytes,
        totalBytes: this.size,
        loadedBytes: bytes,
        records,
        message,
        elapsedMs: Math.round(now - this.started),
      } satisfies ParseProgress,
    });
  }

  push(chunk: Uint8Array) {
    this.loaded += chunk.byteLength;
    this.parser.push(chunk);
    this.parser.drain();
    this.emit(
      'parsing',
      this.loaded,
      this.parser.records,
      `已读取 ${(this.loaded / 1048576).toFixed(1)} MB ${this.parser.records.toLocaleString()} 条`,
    );
  }

  finish(): ParseResult {
    this.parser.finish();
    this.emit('aggregating', this.size, this.parser.records, '正在计算网格距离与年度统计…');
    this.engine.finalizeGrids();
    const years = this.engine.results();
    if (years.length === 0) {
      throw new Error('没有解析到有效的 ADIF 记录，请确认文件来自 LoTW / WSJT-X / Log4OM 等标准导出。');
    }
    const result: ParseResult = {
      years,
      primaryYear: years[0].year,
      records: this.parser.records,
      bytes: this.parser.bytes,
      elapsedMs: Math.round(performance.now() - this.started),
      skipped: this.parser.skipped + this.engine.skipped,
      stations: [...this.stations].slice(0, 8),
    };
    this.emit(
      'done',
      this.size,
      this.parser.records,
      `解析完成：${this.parser.records.toLocaleString()} 条记录`,
    );
    post({ type: 'done', payload: result });
    return result;
  }
}

async function parseFileMessage(file: File, tzOffsetHours?: number) {
  const ctx = new ParseContext(tzOffsetHours, file.size);
  active = ctx;
  const chunkSize = 1 << 20;
  let offset = 0;
  while (offset < file.size) {
    if (cancelled) throw new Error('cancelled');
    const end = Math.min(file.size, offset + chunkSize);
    const buf = await file.slice(offset, end).arrayBuffer();
    offset = end;
    ctx.push(new Uint8Array(buf));
  }
  ctx.finish();
  active = null;
}

self.addEventListener('message', async (e: MessageEvent<InMsg>) => {
  const msg = e.data;
  try {
    if (msg.type === 'cancel') {
      cancelled = true;
      post({ type: 'cancelled' });
      return;
    }

    if (msg.type === 'parse') {
      cancelled = false;
      await parseFileMessage(msg.file, msg.tzOffsetHours);
      return;
    }

    if (msg.type === 'parse-stream') {
      cancelled = false;
      const meta: StreamMeta = { name: msg.name, total: msg.total };
      active = new ParseContext(msg.tzOffsetHours, meta.total);
      return;
    }

    if (msg.type === 'chunk') {
      if (!active) return;
      active.push(new Uint8Array(msg.buffer));
      return;
    }

    if (msg.type === 'end') {
      if (!active) return;
      const ctx = active;
      active = null;
      ctx.finish();
      return;
    }

    if (msg.type === 'parse-buffer') {
      cancelled = false;
      const bytes = new Uint8Array(msg.buffer);
      const ctx = new ParseContext(msg.tzOffsetHours, bytes.byteLength);
      active = ctx;
      ctx.push(bytes);
      ctx.finish();
      active = null;
      return;
    }
  } catch (err) {
    active = null;
    const message = err instanceof Error ? err.message : String(err);
    if (message === 'cancelled') {
      post({ type: 'cancelled' });
      return;
    }
    post({ type: 'error', message });
  }
});
