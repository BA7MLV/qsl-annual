/**
 * 浏览器侧的数据加载器：
 *  - 本地 .adi 文件 → File 直接交给 Worker（流式切片读取）
 *  - LoTW → 经无状态 Worker 代理，响应体按块喂给解析 Worker（不整份进内存）
 *  - 演示数据 → 内置样例文件，走完全相同的解析路径
 */

export interface LotwCredentials {
  login: string;
  password: string;
  since?: string;
  confirmedOnly?: boolean;
}

export interface ProgressInfo {
  loaded: number;
  total: number;
  records: number;
  message: string;
}

export class LotwError extends Error {
  constructor(
    message: string,
    public kind: 'origin' | 'credentials' | 'network' | 'empty' | 'unknown' = 'unknown',
  ) {
    super(message);
  }
}

/** 代理地址：优先环境变量，其次同源 /lotw，最后本地 wrangler */
export function lotwEndpoint(): string {
  const fromEnv = import.meta.env.VITE_LOTW_PROXY as string | undefined;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  // GitHub Pages / 自定义域名下同源一般没有 Worker，需要显式配置 VITE_LOTW_PROXY
  if (import.meta.env.PROD) return 'https://qsl-annual-lotw-proxy.letjsproxy.workers.dev';
  return '/lotw';
}

/**
 * 拉取 LoTW ADIF。返回流式 Response，交给解析 Worker 逐块消费。
 * 不做整份文本累积，万级 QSO 也只占一个 chunk 的内存。
 */
export async function fetchLotwAdif(
  cred: LotwCredentials,
  signal?: AbortSignal,
): Promise<Response> {
  const endpoint = lotwEndpoint();
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      login: cred.login.trim().toUpperCase(),
      password: cred.password,
      since: cred.since,
      confirmedOnly: cred.confirmedOnly,
    }),
    signal,
  });

  if (!res.ok) {
    let kind: LotwError['kind'] = 'unknown';
    let detail = '';
    try {
      const body = (await res.json()) as { error?: string; status?: number };
      detail = body.error || '';
      if (body.error === 'origin_not_allowed') kind = 'origin';
      else if (body.error === 'upstream_error') kind = 'network';
      else if (body.error === 'upstream_unreachable') kind = 'network';
    } catch {
      /* 非 JSON 响应 */
    }
    const hint =
      kind === 'origin'
        ? '代理拒绝了当前来源，请把本站域名加入 Worker 的 ALLOWED_ORIGINS。'
        : kind === 'network'
          ? '无法连接 lotw.arrl.org，请稍后重试，或改用本地 .adi 导入。'
          : '拉取失败，请检查账号密码，或改用本地 .adi 导入。';
    throw new LotwError(`${hint}${detail ? `（${detail}）` : ''}`, kind);
  }

  return res;
}

/**
 * 把响应体按块推给回调；带总长度时给出百分比。
 * 注意：LoTW 的 Content-Length 有时缺失，这里用 0 表示未知。
 */
export async function pumpStream(
  res: Response,
  onChunk: (chunk: Uint8Array) => void,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<number> {
  const total = Number(res.headers.get('Content-Length') || 0);
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onChunk(buf);
    onProgress?.(buf.byteLength, total || buf.byteLength);
    return buf.byteLength;
  }
  const reader = res.body.getReader();
  let loaded = 0;
  let lastTick = 0;
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        loaded += value.byteLength;
        onChunk(value);
        const now = performance.now();
        if (now - lastTick > 120) {
          lastTick = now;
          onProgress?.(loaded, total);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
  onProgress?.(loaded, total || loaded);
  return loaded;
}
