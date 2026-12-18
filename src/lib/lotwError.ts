/**
 * 解析相关的错误类型。
 *
 * 单独成文件是为了让 parseCore（产生错误）与 parserClient（消费错误）
 * 都能引用，而不至于形成循环依赖。
 */
import { t } from '../i18n';
import type { Lang } from '../i18n';

/** 网络中断（不是用户取消）：上层据此提示「下载不完整」，而不是「已取消」 */
export class StreamBrokenError extends Error {
  constructor(message?: string, lang: Lang = 'zh') {
    super(message ?? t(lang, 'parse.streamBroken'));
    this.name = 'StreamBrokenError';
  }
}

/** 完整性校验失败 */
export class LotwIntegrityError extends Error {
  constructor(
    message: string,
    public readonly kind: 'not-adif' | 'incomplete' | 'truncated',
  ) {
    super(message);
    this.name = 'LotwIntegrityError';
  }
}
