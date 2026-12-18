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
import { t } from '../i18n';
import type { Lang } from '../i18n';

const DB_NAME = 'qsl-annual';
const DB_VERSION = 1;
const STORE = 'session';
const KEY = 'last-result';
/** 缓存结构版本：每年多了 gridPoints，v1 的结果直接作废，不做假补 */
const PAYLOAD_VERSION = 7;

function openDb(lang: Lang = 'zh'): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(t(lang, 'cache.error.open')));
    req.onblocked = () => reject(new Error(t(lang, 'cache.error.blocked')));
  });
}

function tx<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
  lang: Lang = 'zh',
): Promise<T> {
  return openDb(lang).then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t_ = db.transaction(STORE, mode);
        const req = fn(t_.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error(t(lang, 'cache.error.op')));
        t_.oncomplete = () => db.close();
        t_.onabort = () => db.close();
      }),
  );
}

/** 缓存最近一次分析结果（不含原始 ADIF） */
export async function saveResult(result: ParseResult, lang: Lang = 'zh'): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const payload = {
    version: PAYLOAD_VERSION,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    savedAt: Date.now(),
    result,
  };
  await tx('readwrite', (store) => store.put(payload, KEY), lang);
}

/** 读取缓存结果；没有或已损坏时返回 null */
export async function loadResult(lang: Lang = 'zh'): Promise<ParseResult | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const payload = await tx<{ version: number; timeZone: string; result: ParseResult } | undefined>('readonly', (store) =>
      store.get(KEY) as IDBRequest<{ version: number; timeZone: string; result: ParseResult } | undefined>,
      lang,
    );
    if (!payload || payload.version !== PAYLOAD_VERSION) return null;
    // Raw logs are never cached, so another time zone requires a fresh import.
    if (payload.timeZone !== Intl.DateTimeFormat().resolvedOptions().timeZone) return null;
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
export async function clearResult(lang: Lang = 'zh'): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await tx('readwrite', (store) => store.delete(KEY), lang);
  } catch {
    /* 忽略：清不掉也不影响使用 */
  }
}
