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

function startRunner(onProgress: (p: ParseProgress) => void): Runner {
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
        reject(new DOMException('解析已取消', 'AbortError'));
        worker.terminate();
      }
    };
    worker.onerror = (e) => {
      if (settled) return;
      settled = true;
      resolveMarkers(null);
      reject(new Error(e.message || '解析 Worker 出错'));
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
          rejectFn?.(new DOMException('解析已取消', 'AbortError'));
        }
      }, 800);
    },
  };
}

function tz(): number {
  return -new Date().getTimezoneOffset() / 60;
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
): ParseProgress {
  return {
    phase: 'done',
    parsed: loaded,
    totalBytes: total || loaded,
    loadedBytes: loaded,
    records,
    message: `解析完成：${records.toLocaleString()} 条记录`,
    elapsedMs: Math.round(performance.now() - startedAt),
  };
}

/** 解析本地 File：Worker 自己分片读取，主线程零拷贝 */
export function parseFile(file: File, onProgress: (p: ParseProgress) => void): ParseHandle {
  const runner = startRunner(onProgress);
  runner.worker.postMessage({ type: 'parse', file, tzOffsetHours: tz() });
  return { promise: runner.promise, cancel: runner.cancel };
}

/** 解析演示样例（同样走 ADIF 解析路径，不做假数据分支） */
export function parseDemo(url: string, onProgress: (p: ParseProgress) => void): ParseHandle {
  const runner = startRunner(onProgress);
  let aborted = false;

  const task = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`演示数据加载失败（${res.status}）`);
    const reader = res.body?.getReader();
    const total = Number(res.headers.get('Content-Length') || 0);
    runner.worker.postMessage({ type: 'parse-stream', name: 'demo.adi', total, tzOffsetHours: tz() });
    if (!reader) {
      const buf = await res.arrayBuffer();
      runner.worker.postMessage({ type: 'chunk', buffer: buf });
      runner.worker.postMessage({ type: 'end' });
      return;
    }
    const startedAt = performance.now();
    let loaded = 0;
    while (true) {
      if (aborted) throw new DOMException('aborted', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      loaded += value.byteLength;
      const copy = value.slice();
      runner.worker.postMessage({ type: 'chunk', buffer: copy.buffer }, [copy.buffer]);
      onProgress({
        phase: 'reading',
        parsed: loaded,
        totalBytes: total,
        loadedBytes: loaded,
        records: 0,
        message: '正在载入演示日志…',
        elapsedMs: Math.round(performance.now() - startedAt),
      });
    }
    runner.worker.postMessage({ type: 'end' });
  })();

  task.catch(() => {
    if (!aborted) runner.cancel();
  });

  return {
    promise: runner.promise,
    cancel: () => {
      aborted = true;
      runner.cancel();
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
      assertComplete(checkLength(total, bytes.byteLength));
      const parsed = parseBufferInline(bytes, {
        tzOffsetHours: tz(),
        requireLotwMarkers: true,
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
      onProgress(doneProgress(bytes.byteLength, total, parsed.result.records, startedAt));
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
          runner = startRunner(onProgress);
          runner.worker.postMessage({ type: 'parse-stream', name: 'lotw.adi', total, tzOffsetHours: tz() });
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
          message: `已下载 ${(loaded / 1048576).toFixed(1)} MB`,
          elapsedMs: Math.round(performance.now() - startedAt),
        });
      }
    }

    // 传输层先查一次：字节数不够就是断了，不必再解析
    assertComplete(checkLength(total, loaded));

    if (!streaming) {
      // 小日志：主线程内联解析
      const merged = new Uint8Array(loaded);
      let off = 0;
      for (const c of buffered) {
        merged.set(c, off);
        off += c.byteLength;
      }
      const parsed = parseBufferInline(merged, {
        tzOffsetHours: tz(),
        requireLotwMarkers: true,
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
      onProgress(doneProgress(loaded, total, parsed.result.records, startedAt));
      return parsed.result;
    }

    // 大日志：交给 Worker 收尾
    runner!.worker.postMessage({ type: 'end' });
    const result = await runner!.promise;
    const markers = await runner!.markers;
    if (markers) {
      assertComplete(checkLotwIntegrity(markers, { requireLotwMarkers: true }));
    }
    return result;
  })();

  // 读流过程中的异常：用户取消 → AbortError；其余都是真失败
  const wrapped = promise.catch((err: unknown) => {
    if (aborted) throw new DOMException('解析已取消', 'AbortError');
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof LotwIntegrityError) throw err;
    throw new StreamBrokenError(err instanceof Error ? err.message : undefined);
  });

  return {
    promise: wrapped,
    cancel: () => {
      aborted = true;
      runner?.cancel();
    },
  };
}
