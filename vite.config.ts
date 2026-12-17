import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// 部署到 GitHub Pages 时由工作流注入 VITE_BASE=/<repo>/，本地与自定义域名默认 /
const base = process.env.VITE_BASE || '/';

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
    __BUILD_COMMIT__: JSON.stringify(process.env.GITHUB_SHA ?? 'local'),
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
