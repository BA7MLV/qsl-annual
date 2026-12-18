/**
 * LoTW 导出完整性校验。
 *
 * ARRL 的开发者文档给出两个可用来判断「这份下载是否完整」的标记：
 *  - `APP_LoTW_NUMREC`（头部字段）：本次下载里 QSO 记录的数量。
 *  - `APP_LoTW_EOF`（文件末尾）：表示文件结束，「can be used to verify that
 *    the file was completely received」。它后面**没有** `<EOR>`，所以不能当作
 *    普通字段读，必须识别成独立的结尾标记。
 *
 * 另外，凭据错误时 ARRL 返回 200 + HTML 页面，靠「缺少 <EOH>」区分。
 *
 * 这套判据与下列开源实现一致：
 *  - iu8lmc/DecoDXLog  src/core/Lotw.cpp        （EOH + EOF + NUMREC 比对）
 *  - wifi75/Aurora      lotw_download.rs        （EOH + EOF）
 *  - sparrowhe/radio-log pages/api/sync-lotw.ts （EOF）
 */
import { t } from '../i18n';
import type { Lang } from '../i18n';

/** 解析过程中采集到的完整性信号 */
export interface LotwMarkers {
  /** 见过 <EOH>（ADIF 头结束）。缺它说明拿到的不是 ADIF，多半是登录错误页。 */
  sawEoh: boolean;
  /** 见过 <APP_LoTW_EOF>。缺它说明文件没有收完。 */
  sawEof: boolean;
  /** 头部声明的记录数（APP_LOTW_NUMREC）；缺失或非法时为 null。 */
  declaredRecords: number | null;
  /** 实际提交的 QSO 记录数 */
  records: number;
  /** 解析结束时仍有未收完的标签或字段（说明最后一条被截断） */
  truncated: boolean;
}

export type LotwVerdict =
  | { ok: true }
  | {
      ok: false;
      kind: 'not-adif' | 'incomplete' | 'truncated';
      message: string;
      expected?: number;
      actual?: number;
    };

export interface LotwCheckOptions {
  /**
   * 是否要求出现 APP_LoTW_EOF / 比对 NUMREC。
   * 本地导入的 ADIF 由别的软件导出，不一定带这些 LoTW 专有标记，因此只在
   * 「确实从 LoTW 拉取」时启用。
   */
  requireLotwMarkers: boolean;
  /** 提示语语言；默认中文，调用方按当前界面语言传入 */
  lang?: Lang;
}

/**
 * 判定一份解析结果的完整性。
 *
 * 顺序有意为之：先判「是不是 ADIF」（登录错误页会得到 records=0），
 * 再判「有没有收完」，最后判「条数对不对」。这样给出的提示最贴合原因。
 */
export function checkLotwIntegrity(m: LotwMarkers, opts: LotwCheckOptions): LotwVerdict {
  const lang = opts.lang ?? 'zh';
  if (!m.sawEoh) {
    return {
      ok: false,
      kind: 'not-adif',
      message: t(lang, 'lotw.error.notAdif'),
    };
  }

  if (opts.requireLotwMarkers) {
    if (!m.sawEof) {
      return {
        ok: false,
        kind: 'incomplete',
        message: t(lang, 'lotw.error.noEof', { n: m.records.toLocaleString() }),
        actual: m.records,
      };
    }
    if (m.declaredRecords !== null && m.declaredRecords !== m.records) {
      return {
        ok: false,
        kind: 'incomplete',
        message: t(lang, 'lotw.error.countMismatch', {
          expected: m.declaredRecords.toLocaleString(),
          actual: m.records.toLocaleString(),
        }),
        expected: m.declaredRecords,
        actual: m.records,
      };
    }
  }

  if (m.truncated) {
    return {
      ok: false,
      kind: 'truncated',
      message: t(lang, 'lotw.error.truncated'),
    };
  }

  return { ok: true };
}

/** 传输层错误：字节数少于 Content-Length。 */
export function checkLength(expected: number, actual: number, lang: Lang = 'zh'): LotwVerdict {
  if (!expected || expected <= 0) return { ok: true };
  if (actual >= expected) return { ok: true };
  return {
    ok: false,
    kind: 'incomplete',
    message: t(lang, 'lotw.error.lengthMismatch', {
      expected: expected.toLocaleString(),
      actual: actual.toLocaleString(),
    }),
    expected,
    actual,
  };
}
