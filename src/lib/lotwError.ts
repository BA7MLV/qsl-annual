/**
 * 解析相关的错误类型。
 *
 * 单独成文件是为了让 parseCore（产生错误）与 parserClient（消费错误）
 * 都能引用，而不至于形成循环依赖。
 */

/** 网络中断（不是用户取消）：上层据此提示「下载不完整」，而不是「已取消」 */
export class StreamBrokenError extends Error {
  constructor(message = '网络中途断开，日志没有下载完整。请重试，或改用本地 .adi 导入。') {
    super(message);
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
