/**
 * 本地结果缓存（IndexedDB）。
 *
 * 说明与边界：
 *  - 只缓存「聚合后的统计结果」与呼号等摘要，**不缓存原始 ADIF 文本**，
 *    因此浏览器里不会留着一份完整的通联日志。
 *  - 缓存是为了刷新页面 / 误关标签页后不必重新导入；用户可在「数据与信任」
 *    弹窗里一键清除，那里会删掉本站所有 IndexedDB 与 Cache Storage。
 *  - 所有操作失败都静默降级（隐私模式、配额不足、被禁用），绝不影响主流程。
 */

import type { ParseResult } from './types';

const DB_NAME = 'qsl-annual';
const DB_VERSION = 1;
const STORE = 'session';
const KEY = 'last-result';
/** 缓存结构版本：每年多了 gridPoints，v1 的结果直接作废，不做假补 */
const PAYLOAD_VERSION = 3;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB 打开失败'));
    req.onblocked = () => reject(new Error('IndexedDB 被其他标签页占用'));
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB 操作失败'));
        t.oncomplete = () => db.close();
        t.onabort = () => db.close();
      }),
  );
}

/** 缓存最近一次分析结果（不含原始 ADIF） */
export async function saveResult(result: ParseResult): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const payload = {
    version: PAYLOAD_VERSION,
    savedAt: Date.now(),
    result,
  };
  await tx('readwrite', (store) => store.put(payload, KEY));
}

/** 读取缓存结果；没有或已损坏时返回 null */
export async function loadResult(): Promise<ParseResult | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const payload = await tx<{ version: number; result: ParseResult } | undefined>('readonly', (store) =>
      store.get(KEY) as IDBRequest<{ version: number; result: ParseResult } | undefined>,
    );
    if (!payload || payload.version !== PAYLOAD_VERSION) return null;
    const r = payload.result;
    if (!r || !Array.isArray(r.years) || !r.years.length) return null;
    // 结构版本已经挡住老缓存；这里再核一次字段，防止半写入的缓存漏进来
    if (r.years.some((y) => !Array.isArray(y.gridPoints))) return null;
    return r;
  } catch {
    return null;
  }
}

/** 清空本应用的结果缓存 */
export async function clearResult(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await tx('readwrite', (store) => store.delete(KEY));
  } catch {
    /* 忽略：清不掉也不影响使用 */
  }
}
