/**
 * 解析 Worker 的前端封装：本地文件、LoTW 网络流、演示数据都走同一个任务接口。
 */
import type { ParseProgress, ParseResult } from './types';

type WorkerOut =
  | { type: 'progress'; payload: ParseProgress }
  | { type: 'done'; payload: ParseResult }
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
  cancel: () => void;
}

function startRunner(onProgress: (p: ParseProgress) => void): Runner {
  const worker = createWorker();
  let settled = false;
  let rejectFn: ((err: unknown) => void) | null = null;

  const promise = new Promise<ParseResult>((resolve, reject) => {
    rejectFn = reject;
    worker.onmessage = (e: MessageEvent<WorkerOut>) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        onProgress(msg.payload);
      } else if (msg.type === 'done') {
        settled = true;
        resolve(msg.payload);
        worker.terminate();
      } else if (msg.type === 'error') {
        settled = true;
        reject(new Error(msg.message));
        worker.terminate();
      } else if (msg.type === 'cancelled') {
        settled = true;
        reject(new DOMException('解析已取消', 'AbortError'));
        worker.terminate();
      }
    };
    worker.onerror = (e) => {
      if (settled) return;
      settled = true;
      reject(new Error(e.message || '解析 Worker 出错'));
      worker.terminate();
    };
  });

  return {
    worker,
    promise,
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
          rejectFn?.(new DOMException('解析已取消', 'AbortError'));
        }
      }, 800);
    },
  };
}

function tz(): number {
  return -new Date().getTimezoneOffset() / 60;
}

/** 解析本地 File：Worker 自己分片读取，主线程零拷贝 */
export function parseFile(file: File, onProgress: (p: ParseProgress) => void): ParseHandle {
  const runner = startRunner(onProgress);
  runner.worker.postMessage({ type: 'parse', file, tzOffsetHours: tz() });
  return runner;
}

/** 解析演示样例（同样走 ADIF 解析路径，不做假数据分支） */
export function parseDemo(url: string, onProgress: (p: ParseProgress) => void): ParseHandle {
  const runner = startRunner(onProgress);
  const task = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`演示数据加载失败（${res.status}）`);
    streamResponse(res, runner, onProgress);
  })();
  task.catch((err) => {
    runner.cancel();
    void err;
  });
  return { promise: runner.promise, cancel: runner.cancel };
}

/**
 * 解析一份网络响应（LoTW 拉取）。
 * 主线程读取字节流后转交 Worker，解析逻辑与本地文件完全一致。
 */
export function parseNetworkResponse(
  res: Response,
  onProgress: (p: ParseProgress) => void,
  abortSignal?: AbortSignal,
): ParseHandle {
  const runner = startRunner(onProgress);
  let aborted = false;

  const task = (async () => {
    const reader = res.body?.getReader();
    const total = Number(res.headers.get('Content-Length') || 0);
    runner.worker.postMessage({ type: 'parse-stream', name: 'lotw.adi', total, tzOffsetHours: tz() });

    if (!reader) {
      const buf = await res.arrayBuffer();
      runner.worker.postMessage({ type: 'chunk', buffer: buf });
      runner.worker.postMessage({ type: 'end' });
      return;
    }

    let loaded = 0;
    let lastEmit = 0;
    const startedAt = performance.now();
    while (true) {
      if (aborted || abortSignal?.aborted) throw new DOMException('aborted', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      loaded += value.byteLength;
      // 复制后 transfer，避免 Worker 持有同一块 ArrayBuffer 时的竞态
      const copy = value.slice();
      runner.worker.postMessage({ type: 'chunk', buffer: copy.buffer }, [copy.buffer]);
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
    runner.worker.postMessage({ type: 'end' });
  })();

  task.catch((err) => {
    if (!aborted) runner.cancel();
    void err;
  });

  return {
    promise: runner.promise,
    cancel: () => {
      aborted = true;
      runner.cancel();
    },
  };
}

function streamResponse(
  res: Response,
  runner: Runner,
  onProgress: (p: ParseProgress) => void,
): ParseHandle {
  const startedAt = performance.now();
  const task = (async () => {
    const reader = res.body?.getReader();
    const total = Number(res.headers.get('Content-Length') || 0);
    runner.worker.postMessage({ type: 'parse-stream', name: 'demo.adi', total, tzOffsetHours: tz() });
    if (!reader) {
      const buf = await res.arrayBuffer();
      runner.worker.postMessage({ type: 'chunk', buffer: buf });
      runner.worker.postMessage({ type: 'end' });
      return;
    }
    let loaded = 0;
    while (true) {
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
  task.catch((err) => {
    runner.cancel();
    void err;
  });
  return { promise: runner.promise, cancel: runner.cancel };
}
