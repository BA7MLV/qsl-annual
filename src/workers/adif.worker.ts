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
 *   { type: 'done', payload: ParseResult, markers: LotwMarkers }
 *   { type: 'error', message }
 *   { type: 'cancelled' }
 */
import { QsoCollector } from '../lib/parseCore';
import type { LotwMarkers } from '../lib/lotwIntegrity';
import { t } from '../i18n';
import type { Lang } from '../i18n';
import type { ParseProgress, ParseResult } from '../lib/types';

let cancelled = false;
let active: ParseContext | null = null;

type InMsg =
  | { type: 'parse'; file: File; tzOffsetHours?: number; lang?: Lang }
  | { type: 'parse-stream'; name: string; total: number; tzOffsetHours?: number; lang?: Lang }
  | { type: 'chunk'; buffer: ArrayBuffer }
  | { type: 'end' }
  | { type: 'parse-buffer'; buffer: ArrayBuffer; name?: string; tzOffsetHours?: number; lang?: Lang }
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
  readonly collector: QsoCollector;
  size: number;
  lastEmit = 0;

  constructor(tzOffsetHours: number | undefined, size: number, readonly lang: Lang = 'zh') {
    this.size = size;
    this.collector = new QsoCollector({
      tzOffsetHours,
      lang,
      onProgress: (phase, bytes, records, message) => this.emit(phase, bytes, records, message),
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
    this.collector.push(chunk);
  }

  finish(): ParseResult {
    const result = this.collector.finish(this.size, performance.now() - this.started);
    this.emit('done', this.size, result.records, t(this.lang, 'parse.done', { n: result.records.toLocaleString() }));
    post({ type: 'done', payload: result, markers: this.collector.markers() });
    return result;
  }
}

async function parseFileMessage(file: File, tzOffsetHours?: number, lang: Lang = 'zh') {
  const ctx = new ParseContext(tzOffsetHours, file.size, lang);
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
      await parseFileMessage(msg.file, msg.tzOffsetHours, msg.lang);
      return;
    }

    if (msg.type === 'parse-stream') {
      cancelled = false;
      const meta: StreamMeta = { name: msg.name, total: msg.total };
      active = new ParseContext(msg.tzOffsetHours, meta.total, msg.lang);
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
      const ctx = new ParseContext(msg.tzOffsetHours, bytes.byteLength, msg.lang);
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
