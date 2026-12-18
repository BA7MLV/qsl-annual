import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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
  plugins: [react()],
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
