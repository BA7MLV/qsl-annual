// 生成 Open Graph 封面源图 public/share-card@2x.png（2400×1260），以及兼容图
// public/share-card.png（1200×630，老卡片 / 没有图片渲染接口的环境会读到这里）。
// 站点上的 og:image 指向 Cloudflare 的实时渲染接口 /cdn-cgi/image/…，
// 真正发给平台的是这张 2× 源图按需要的尺寸现场缩放的 PNG，不是预先截好的成品。
//
// 用法（先起本地服务，与 scripts/readme-shots.mjs 相同）：
//   npx vite build && npx vite preview --port 5290
//   node scripts/gen-share-card.mjs [url]
//
// 左侧为标题，右侧截取演示日志的回顾第一章。
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = process.argv[2] || 'http://127.0.0.1:5290/';
const OUT = 'public/share-card@2x.png';
const FALLBACK = 'public/share-card.png';
const W = 1200;
const H = 630;
const S = 2; // 按 2× 渲染再缩回 1200×630：文字和网点边缘更干净

const CHROME =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SHOT_W = 1440;
const SHOT_H = 900;

async function capture() {
  const port = 9700 + Math.floor(Math.random() * 60);
  const profile = mkdtempSync(join(tmpdir(), 'og-profile-'));
  const chrome = spawn(CHROME, [
    '--headless=new',
    '--enable-unsafe-swiftshader',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    'about:blank',
  ]);

  let ws;
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    }
    return r.result.value;
  };
  const waitFor = async (expr, timeout = 30000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (await evaluate(expr)) return true;
      await sleep(150);
    }
    throw new Error(`timeout: ${expr}`);
  };

  try {
    for (let i = 0; i < 120; i++) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        const page = list.find((t) => t.type === 'page');
        if (page) {
          ws = new WebSocket(page.webSocketDebuggerUrl);
          break;
        }
      } catch {}
      await sleep(100);
    }
    if (!ws) throw new Error('没有拿到 DevTools 目标');
    await new Promise((r) => (ws.onopen = r));
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      }
    };

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: SHOT_W,
      height: SHOT_H,
      deviceScaleFactor: 2,
      screenWidth: SHOT_W,
      screenHeight: SHOT_H,
      mobile: false,
    });
    // 封面不跟着访问者的主题和语言走
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { try { localStorage.setItem('qsl-theme', 'light'); localStorage.setItem('qsl-lang', 'zh'); } catch {} })();`,
    });
    await send('Page.navigate', { url: URL });
    await waitFor(`!!document.querySelector('#root > *')`);
    await sleep(1200);

    // 载入演示日志
    await evaluate(`(() => {
      const b = [...document.querySelectorAll('button, a')]
        .find((x) => (x.textContent || '').includes('载入演示日志'));
      if (!b) return false;
      b.click();
      return true;
    })()`);
    await waitFor(`!!document.querySelector('#skip-story')`, 45000);
    await sleep(2500);

    // 停在回顾的第一章（通联），不跳到总览：封面右侧展示的就是回顾本身。
    // 地球是 WebGL，等它画完再截；用 scrollBy 是先把粘性舞台钉住——
    // CDP 有时会让舞台落回视口下沿，钉一下才能拿到居中的那一条。
    await sleep(1500);
    {
      const scroll = await send('Runtime.evaluate', {
        expression: `(() => {
          const s = document.querySelector('.flight-stage');
          if (!s) return { held: false, top: 0, h: 0 };
          s.style.position = 'relative';
          const r = s.getBoundingClientRect();
          return { held: true, top: r.top, h: r.height };
        })()`,
        returnByValue: true,
      });
      const info = scroll.result.value;
      if (info.held) {
        // 舞台停止跟随滚动后，把视口滚到它的正中
        await evaluate(`window.scrollBy(0, ${(info.top + (info.h - SHOT_H) / 2).toFixed(2)})`);
        await sleep(600);
      }
    }
    // 截布口：地球和第一章在 body 里垂直居中，滚动也被锁住，
    // 所以内容在视口中间那一条；视口高度就按要展示的这条来。
    const shot = await send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: 0, width: SHOT_W, height: SHOT_H, scale: 1 },
    });
    return `data:image/png;base64,${shot.data}`;
  } finally {
    chrome.kill();
    // Chrome 退出时还在写 profile，等它落盘再删；删不掉也不影响封面
    await sleep(600);
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 });
    } catch {}
  }
}

const appShot = await capture();

// 与 CoverDither 一致的 Bayer 阈值，电波从左下角向外扩散。
const bayer = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const dots = [];
for (let y = 0; y < H; y += 5) {
  for (let x = 0; x < W; x += 5) {
    const radius = Math.hypot(x + 80, (y - 730) * 1.65);
    const wave = (0.5 + 0.5 * Math.cos(radius / 23)) ** 1.6;
    const fade = Math.max(0, (y - 480) / 150, (125 - y) / 220, (x - 505) / 250);
    const density = Math.min(1, fade) * (0.14 + 0.72 * wave);
    if (density * 16 > bayer[((y / 5) % 4) * 4 + (x / 5) % 4] + 0.5)
      dots.push(`M${x} ${y}h3v3h-3z`);
  }
}

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  body { margin:0; background:#fff; color:#1d1d1f; font-family:-apple-system,"PingFang SC",sans-serif; }
  main { position:relative; width:1200px; height:630px; zoom:${S}; overflow:hidden; display:flex; align-items:center;
    background:linear-gradient(115deg,#fff 55%,#f0f5ff); }
  svg { position:absolute; inset:0; fill:#247fcd; opacity:.25; }
  header { position:relative; flex:0 0 540px; padding-left:74px; }
  h1 { margin:0; font-size:108px; line-height:1.12; letter-spacing:-3px; }
  p { margin:28px 0 0; font-size:29px; font-weight:500; color:#0566cb; }
  figure { position:relative; margin:0; flex:0 0 720px; padding-bottom:18px; transform:scale(1.24); transform-origin:left center; }
  img { display:block; margin:auto; width:622px; height:389px; border:10px solid #191a1d;
    border-bottom-width:16px; border-radius:19px 19px 5px 5px;
    box-shadow:0 0 0 2px #979ba3,0 16px 38px #24365726; }
  figure::before { content:""; position:absolute; top:3px; left:358px;
    width:4px; height:4px; border-radius:50%; background:#414854; }
  figure::after { content:""; position:absolute; inset:auto 0 0; height:19px;
    background:linear-gradient(90deg,#858992,#e8ebee 2%,#b4b8c0 6%,#d1d4da 50%,#b4b8c0 94%,#e8ebee 98%,#858992) top/100% 9px no-repeat,
      linear-gradient(#bbbfc6 45%,#666a73);
    border-radius:2px 2px 36px 36px / 2px 2px 12px 12px;
    box-shadow:0 9px 13px -5px #17243355; }
  i { position:absolute; z-index:1; bottom:11px; left:305px; width:110px; height:8px;
    border-radius:0 0 10px 10px; background:linear-gradient(90deg,#777c85,#a8adb6 12% 88%,#777c85); }
</style>
</head>
<body>
<main>
  <svg viewBox="0 0 1200 630" aria-hidden="true"><path d="${dots.join('')}" /></svg>
  <header><h1>我的年度<br>电波回顾</h1><p>annual.qsl.fan</p></header>
  <figure><img src="${appShot}" alt="年度通联回顾" /><i></i></figure>
</main>
</body>
</html>`;

const dir = mkdtempSync(join(tmpdir(), 'share-card-'));
const src = join(dir, 'card.html');
writeFileSync(src, html, 'utf8');
try {
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${W * S},${H * S}`,
      '--virtual-time-budget=3000',
      `--screenshot=${OUT}`,
      `file://${src}`,
    ],
    { stdio: 'ignore' },
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// Chrome 按窗口出图（2400×1260）= 2× 源图；再缩一份 1200×630 给老卡片 / 无渲染接口的环境。
execFileSync('cp', [OUT, FALLBACK], { stdio: 'ignore' });
execFileSync('sips', ['-z', String(H), String(W), FALLBACK], { stdio: 'ignore' });
console.log(`wrote ${OUT} (${W * S}×${H * S})`);
console.log(`wrote ${FALLBACK} (${W}×${H})`);
