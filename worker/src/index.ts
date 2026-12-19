/**
 * 无状态 LoTW CORS 透传代理（Cloudflare Worker）。
 *
 * 设计约束（与前端声明保持一致）：
 *  - 零存储、零日志：不落任何持久化，不调用 console.log；凭据只存在于本次请求内存。
 *  - Origin 白名单：只允许同仓库部署的前端域名与本地开发地址。
 *  - 流式透传：ARRL 的响应体直接 pipe 回浏览器，不在 Worker 里缓冲整份 ADIF。
 *  - 凭据不进 URL / 不走 query：前端 POST JSON，Worker 内部拼 ARRL 请求，
 *    避免账号密码出现在任何访问日志的 URL 里。
 *
 * 部署：wrangler deploy --config worker/wrangler.toml
 */

export interface Env {
  /** 逗号分隔的允许来源，例如 "https://qsl.fan,https://demo.github.io" */
  ALLOWED_ORIGINS: string;
  /** 可选：允许的前缀（GitHub Pages 项目页），例如 "https://your-name.github.io" */
  ALLOWED_ORIGIN_SUFFIXES?: string;
  /** 上游地址，测试时可覆盖 */
  LOTW_UPSTREAM?: string;
}

const UPSTREAM = 'https://lotw.arrl.org/lotwuser/lotwreport.adi';

interface LotwRequest {
  login?: string;
  password?: string;
  /** YYYY-MM-DD，UTC 通联起始日 */
  since?: string;
  /** 是否只要已确认（qso_qsl=yes） */
  confirmedOnly?: boolean;
  /** 手机/网页版 LoTW 的额外参数，透传即可 */
  extra?: Record<string, string>;
}

function parseAllowed(env: Env): { exact: string[]; suffixes: string[] } {
  const exact = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const suffixes = (env.ALLOWED_ORIGIN_SUFFIXES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return { exact, suffixes };
}

export function isAllowedOrigin(origin: string | null, env: Env): boolean {
  if (!origin) return false;
  // 本地开发
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  const { exact, suffixes } = parseAllowed(env);
  if (exact.includes(origin)) return true;
  return suffixes.some((s) => origin === s || origin.startsWith(s.endsWith('/') ? s : `${s}/`));
}

function corsHeaders(origin: string, allowed: boolean): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': allowed ? origin : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

function buildUpstreamUrl(input: LotwRequest, base: string): URL {
  const url = new URL(base);
  url.searchParams.set('login', input.login ?? '');
  url.searchParams.set('password', input.password ?? '');
  url.searchParams.set('qso_query', '1');
  url.searchParams.set('qso_qsl', input.confirmedOnly ? 'yes' : 'no');
  url.searchParams.set(input.confirmedOnly ? 'qso_qslsince' : 'qso_qsorxsince', '1900-01-01');
  url.searchParams.set('qso_withown', 'yes');
  url.searchParams.set('qso_qsldetail', 'yes');
  url.searchParams.set('qso_mydetail', 'yes');
  if (input.since) url.searchParams.set('qso_startdate', input.since);
  for (const [k, v] of Object.entries(input.extra ?? {})) {
    if (/^[a-z0-9_]+$/i.test(k)) url.searchParams.set(k, v);
  }
  return url;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    const allowed = isAllowedOrigin(origin, env);
    const cors = corsHeaders(origin ?? 'null', allowed);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    }
    if (!allowed) {
      return json({ error: 'origin_not_allowed' }, 403, cors);
    }
    if (request.method !== 'POST') {
      return json({ error: 'method_not_allowed' }, 405, cors);
    }

    let payload: LotwRequest;
    try {
      payload = (await request.json()) as LotwRequest;
    } catch {
      return json({ error: 'invalid_json' }, 400, cors);
    }
    if (!payload.login || !payload.password) {
      return json({ error: 'missing_credentials' }, 400, cors);
    }
    // 简单防滥用：不转发异常长的字段
    if (payload.login.length > 32 || payload.password.length > 128) {
      return json({ error: 'invalid_credentials' }, 400, cors);
    }

    const upstreamUrl = buildUpstreamUrl(payload, env.LOTW_UPSTREAM || UPSTREAM);

    let upstream: Response;
    try {
      upstream = await fetch(upstreamUrl.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/x-www-form-urlencoded, text/plain, */*',
          'User-Agent': 'QSL-Year/1.0 (+https://github.com/) stateless-proxy',
        },
        redirect: 'follow',
        cf: { cacheEverything: false },
      });
    } catch {
      return json({ error: 'upstream_unreachable' }, 502, cors);
    }

    if (!upstream.ok) {
      return json({ error: 'upstream_error', status: upstream.status }, 502, cors);
    }

    // ARRL 在凭据错误时也可能返回 200 + HTML 页面，前端用「缺少 <EOH>」识别。
    const headers = new Headers(cors);
    headers.set('Content-Type', upstream.headers.get('Content-Type') || 'text/plain; charset=utf-8');
    headers.set('Cache-Control', 'no-store');
    headers.set('X-Content-Type-Options', 'nosniff');
    // 转发 Content-Length：前端据此判断「收够了没有」，并在字节数不足时报中断。
    // 上游用 chunked 编码时没有该头，那就只能靠 ADIF 自己的结尾标记校验。
    const len = upstream.headers.get('Content-Length');
    if (len) headers.set('Content-Length', len);

    return new Response(upstream.body, { status: 200, headers });
  },
};
