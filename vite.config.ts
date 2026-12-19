import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// 给 index.html 的 og:image 补各平台读的别名标签。
// index.html 里的 og:image 是写死的正式域名占位（annual.qsl.fan），因为纯 meta 没法在构建时
// 知道将来部署在哪个域名。微信、QQ 等静态抓取器不执行脚本，只认这些标签，所以构建时补上；
// 浏览器内分享时再由 index.html 的脚本拼出当前站点的地址。
const escapeAttr = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function injectOgAliases(html: string): string {
  const pick = (re: RegExp) => html.match(re)?.[1] ?? '';
  const ogImage = pick(/<meta property="og:image" content="([^"]+)"/);
  const description = pick(/<meta\s+name="description"\s+content="([^"]+)"/);
  const title = pick(/<meta property="og:title" content="([^"]+)"/);
  const share = escapeAttr(JSON.stringify({ title, desc: description, img: ogImage }));
  const aliases = [
    `<meta itemprop="image" content="${ogImage}" />`,
    `<meta name="image" property="og:image" content="${ogImage}" />`,
    '<meta itemprop="name" content="QSL Year" />',
    `<meta itemprop="description" content="${description}" />`,
    `<meta name="commonjsapi" content="${share}" />`,
  ]
    .map((tag) => `    ${tag}`)
    .join('\n');

  // 插在 og:image 之后、其余 og:* 之前，保持不变标签顺序。
  const anchor = '    <meta property="og:image:type"';
  if (!html.includes(anchor)) return html;
  return html.replace(anchor, `${aliases}\n${anchor}`);
}

// 部署到 GitHub Pages 时由工作流注入 VITE_BASE=/<repo>/，本地与自定义域名默认 /
const base = process.env.VITE_BASE || '/';
const { GITHUB_SHA, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT, GITHUB_SERVER_URL, GITHUB_REPOSITORY } = process.env;
// Actions 重跑时 run id 不变，附上 attempt 才能区分不同构建。
const buildId = GITHUB_RUN_ID ? `${GITHUB_RUN_ID}.${GITHUB_RUN_ATTEMPT || '1'}` : null;
const buildRunUrl = GITHUB_RUN_ID && GITHUB_SERVER_URL && GITHUB_REPOSITORY
  ? `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`
  : null;

function localCommit(): string | null {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    // 源码压缩包或未安装 Git 的环境也能构建。
    return null;
  }
}

export default defineConfig({
  base,
  plugins: [
    react(),
    {
      // 本地 `vite preview` 没有 Cloudflare 的 /cdn-cgi/image/<params>/<path> 实时渲染接口，
      // 这里把请求重写到 <path>，保证本地能验证、预览也不裂（尺寸参数会被忽略）。
      name: 'og-image-cdn-fallback',
      configurePreviewServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url?.startsWith('/cdn-cgi/image/')) {
            req.url = req.url.replace(/^\/cdn-cgi\/image\/[^/]+\//, '/');
          }
          next();
        });
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0'),
    __BUILD_ID__: JSON.stringify(buildId),
    __BUILD_RUN_URL__: JSON.stringify(buildRunUrl),
    __BUILD_COMMIT__: JSON.stringify(GITHUB_SHA || localCommit()),
  },
  worker: {
    format: 'es',
  },
  server: {
    port: 5173,
    proxy: {
      // 本地开发时把 /lotw 代理到 `wrangler dev`，无需配置 CORS
      '/lotw': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2020',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ['chart.js'],
          export: ['html-to-image'],
          qr: ['qrcode'],
        },
      },
    },
  },
});
