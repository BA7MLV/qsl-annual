/**
 * 解析 Worker 的前端封装：本地文件、LoTW 网络流、演示数据都走同一个任务接口。
 *
 * 两条路径：
 *  - 小日志（<= SMALL_LOG_MAX_RECORDS 条且 <= SMALL_LOG_MAX_BYTES）：主线程内联解析，
 *    省掉建 Worker 与消息往返的固定开销。实测 500 条约 2 ms，不会卡界面。
 *  - 其余：Web Worker 里流式解析，界面保持响应。
 * 两条路径共用 parseCore，结果与完整性判定完全一致。
 */
import { SMALL_LOG_MAX_BYTES, parseBufferInline } from './parseCore';
import { checkLength, checkLotwIntegrity } from './lotwIntegrity';
import { LotwIntegrityError, StreamBrokenError } from './lotwError';
import type { LotwMarkers } from './lotwIntegrity';
import type { ParseProgress, ParseResult } from './types';
import { t } from '../i18n';
import type { Lang } from '../i18n';

export { LotwIntegrityError, StreamBrokenError };

type WorkerOut =
  | { type: 'progress'; payload: ParseProgress }
  | { type: 'done'; payload: ParseResult; markers?: LotwMarkers }
  | { type: 'error'; message: string }
  | { type: 'cancelled' };

export interface ParseHandle {
  promise: Promise<ParseResult>;
  cancel: () => void;
}

function createWorker(): Worker {
  return new Worker(new URL('../workers/adif.worker.ts', import.meta.url), { type: 'module' });
}

interface Runner {
  worker: Worker;
  promise: Promise<ParseResult>;
  markers: Promise<LotwMarkers | null>;
  cancel: () => void;
}

function startRunner(onProgress: (p: ParseProgress) => void, lang: Lang = 'zh'): Runner {
  const worker = createWorker();
  let settled = false;
  let rejectFn: ((err: unknown) => void) | null = null;
  let resolveMarkers: (m: LotwMarkers | null) => void = () => {};
  const markers = new Promise<LotwMarkers | null>((r) => {
    resolveMarkers = r;
  });

  const promise = new Promise<ParseResult>((resolve, reject) => {
    rejectFn = reject;
    worker.onmessage = (e: MessageEvent<WorkerOut>) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        onProgress(msg.payload);
      } else if (msg.type === 'done') {
        settled = true;
        resolveMarkers(msg.markers ?? null);
        resolve(msg.payload);
        worker.terminate();
      } else if (msg.type === 'error') {
        settled = true;
        resolveMarkers(null);
        reject(new Error(msg.message));
        worker.terminate();
      } else if (msg.type === 'cancelled') {
        settled = true;
        resolveMarkers(null);
        reject(new DOMException(t(lang, 'parse.cancelled'), 'AbortError'));
        worker.terminate();
      }
    };
    worker.onerror = (e) => {
      if (settled) return;
      settled = true;
      resolveMarkers(null);
      reject(new Error(e.message || t(lang, 'parse.workerError')));
      worker.terminate();
    };
  });

  return {
    worker,
    promise,
    markers,
    cancel: () => {
      if (settled) return;
      try {
        worker.postMessage({ type: 'cancel' });
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        if (!settled) {
          settled = true;
          worker.terminate();
          resolveMarkers(null);
          rejectFn?.(new DOMException(t(lang, 'parse.cancelled'), 'AbortError'));
        }
      }, 800);
    },
  };
}

/** 把完整性判定变成异常，交给调用方决定提示语 */
function assertComplete(verdict: ReturnType<typeof checkLotwIntegrity>): void {
  if (!verdict.ok) throw new LotwIntegrityError(verdict.message, verdict.kind);
}

function doneProgress(
  loaded: number,
  total: number,
  records: number,
  startedAt: number,
  lang: Lang = 'zh',
): ParseProgress {
  return {
    phase: 'done',
    parsed: loaded,
    totalBytes: total || loaded,
    loadedBytes: loaded,
    records,
    message: t(lang, 'parse.done', { n: records.toLocaleString() }),
    elapsedMs: Math.round(performance.now() - startedAt),
  };
}

/** 解析本地 File：Worker 自己分片读取，主线程零拷贝 */
export function parseFile(
  file: File,
  onProgress: (p: ParseProgress) => void,
  lang: Lang = 'zh',
): ParseHandle {
  const runner = startRunner(onProgress, lang);
  runner.worker.postMessage({ type: 'parse', file, lang });
  return { promise: runner.promise, cancel: runner.cancel };
}

/** 解析演示样例（同样走 ADIF 解析路径，不做假数据分支） */
export function parseDemo(
  url: string,
  onProgress: (p: ParseProgress) => void,
  lang: Lang = 'zh',
): ParseHandle {
  // Pace only the bundled demo. A cached response may arrive in a single chunk.
  const controller = new AbortController();
  let timer: ReturnType<typeof setInterval> | undefined;
  let runner: Runner | undefined;
  const promise = (async () => {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(t(lang, 'parse.demoFailed', { status: res.status }));
    const bytes = await res.arrayBuffer();
    controller.signal.throwIfAborted();
    const total = bytes.byteLength;
    const steps = 90;
    let step = 0;
    let loaded = 0;
    // Worker progress is interleaved with chunk messages. Keep one progress source.
    runner = startRunner(() => {}, lang);
    const worker = runner.worker;
    worker.postMessage({ type: 'parse-stream', name: 'demo.adi', total, tzOffsetHours: 8, lang });
    const started = performance.now();
    timer = setInterval(() => {
      const end = Math.ceil(total * ++step / steps);
      if (end > loaded) {
        const buffer = bytes.slice(loaded, end);
        worker.postMessage({ type: 'chunk', buffer }, [buffer]);
        loaded = end;
      }
      onProgress({
        phase: 'reading', parsed: loaded, totalBytes: total, loadedBytes: loaded, records: 0,
        message: t(lang, 'parse.demoLoading'), elapsedMs: Math.round(performance.now() - started),
        demo: true,
      });
      if (step === steps) {
        clearInterval(timer);
        worker.postMessage({ type: 'end' });
      }
    }, 100);
    const result = await runner.promise;
    controller.signal.throwIfAborted();
    return result;
  })().finally(() => clearInterval(timer));

  return {
    promise,
    cancel: () => {
      clearInterval(timer);
      controller.abort();
      runner?.cancel();
    },
  };
}

/**
 * 解析一份 LoTW 网络响应。
 *
 * 先按阈值判断：收得下就在主线程内联解析（省掉建 Worker 的开销），
 * 超过阈值才起 Worker 并把已收到的分片重放进去，继续流式解析。
 *
 * 完整性：比对 <EOH>、<APP_LoTW_EOF> 与 APP_LOTW_NUMREC，判据与
 * DecoDXLog / Aurora / radio-log 一致。不完整时抛 LotwIntegrityError。
 */
export function parseNetworkResponse(
  res: Response,
  onProgress: (p: ParseProgress) => void,
  abortSignal?: AbortSignal,
  lang: Lang = 'zh',
): ParseHandle {
  let aborted = false;
  let runner: Runner | null = null;
  const startedAt = performance.now();
  const total = Number(res.headers.get('Content-Length') || 0);

  const promise = (async (): Promise<ParseResult> => {
    const reader = res.body?.getReader();

    // 没有流：整份读进来再解析
    if (!reader) {
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      assertComplete(checkLength(total, bytes.byteLength, lang));
      const parsed = parseBufferInline(bytes, {
        requireLotwMarkers: true,
        lang,
        onProgress: (phase, loaded, records, message) =>
          onProgress({
            phase,
            parsed: loaded,
            totalBytes: total || bytes.byteLength,
            loadedBytes: loaded,
            records,
            message,
            elapsedMs: Math.round(performance.now() - startedAt),
          }),
      });
      onProgress(doneProgress(bytes.byteLength, total, parsed.result.records, startedAt, lang));
      return parsed.result;
    }

    // 边收边攒；超过阈值就转 Worker
    const buffered: Uint8Array[] = [];
    let loaded = 0;
    let lastEmit = 0;
    let streaming = false;

    for (;;) {
      if (aborted || abortSignal?.aborted) throw new DOMException('aborted', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      loaded += value.byteLength;

      if (!streaming) {
        buffered.push(value.slice());
        if (loaded > SMALL_LOG_MAX_BYTES) {
          // 超过「小日志」上限：起 Worker，把已收的分片重放进去
          streaming = true;
          runner = startRunner(onProgress, lang);
          runner.worker.postMessage({ type: 'parse-stream', name: 'lotw.adi', total, lang });
          for (const c of buffered) {
            const copy = c.slice();
            runner.worker.postMessage({ type: 'chunk', buffer: copy.buffer }, [copy.buffer]);
          }
          buffered.length = 0;
        }
      } else {
        const copy = value.slice();
        runner!.worker.postMessage({ type: 'chunk', buffer: copy.buffer }, [copy.buffer]);
      }

      const now = performance.now();
      if (now - lastEmit > 140) {
        lastEmit = now;
        onProgress({
          phase: 'reading',
          parsed: loaded,
          totalBytes: total,
          loadedBytes: loaded,
          records: 0,
          message: t(lang, 'parse.downloaded', { mb: (loaded / 1048576).toFixed(1) }),
          elapsedMs: Math.round(performance.now() - startedAt),
        });
      }
    }

    // 传输层先查一次：字节数不够就是断了，不必再解析
    assertComplete(checkLength(total, loaded, lang));

    if (!streaming) {
      // 小日志：主线程内联解析
      const merged = new Uint8Array(loaded);
      let off = 0;
      for (const c of buffered) {
        merged.set(c, off);
        off += c.byteLength;
      }
      const parsed = parseBufferInline(merged, {
        requireLotwMarkers: true,
        lang,
        onProgress: (phase, bytes, records, message) =>
          onProgress({
            phase,
            parsed: bytes,
            totalBytes: total || loaded,
            loadedBytes: bytes,
            records,
            message,
            elapsedMs: Math.round(performance.now() - startedAt),
          }),
      });
      onProgress(doneProgress(loaded, total, parsed.result.records, startedAt, lang));
      return parsed.result;
    }

    // 大日志：交给 Worker 收尾
    runner!.worker.postMessage({ type: 'end' });
    const result = await runner!.promise;
    const markers = await runner!.markers;
    if (markers) {
      assertComplete(checkLotwIntegrity(markers, { requireLotwMarkers: true, lang }));
    }
    return result;
  })();

  // 读流过程中的异常：用户取消 → AbortError；其余都是真失败
  const wrapped = promise.catch((err: unknown) => {
    if (aborted) throw new DOMException(t(lang, 'parse.cancelled'), 'AbortError');
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof LotwIntegrityError) throw err;
    throw new StreamBrokenError(err instanceof Error ? err.message : undefined, lang);
  });

  return {
    promise: wrapped,
    cancel: () => {
      aborted = true;
      runner?.cancel();
    },
  };
}
