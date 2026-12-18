// README 示例图：电脑端、手机端和分享结果图。
// 用法：先 `npx vite build && npx vite preview --port 5290`，再
//   node scripts/readme-shots.mjs [url] [outDir]
//
// 只驱动公开界面：
//  1. 第一次打开：截引导页；
//  2. 点「载入演示日志」走真实解析，截「电波回顾」首屏，再进总览、分享面板；
//  3. 点下载截住导出的 PNG，就是分享结果图；
//  4. 同一棵页面切成手机视口，截手机总览与手机分享面板。
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const URL = process.argv[2] || 'http://localhost:5290/';
const OUT = process.argv[3] || 'docs/images';
mkdirSync(OUT, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9950 + Math.floor(Math.random() * 40);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new',
  '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${OUT}/.profile`,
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
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const viewport = (width, height, mobile = false) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, screenWidth: width, screenHeight: height, mobile });
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.data, 'base64'));
  console.log('wrote', `${OUT}/${name}.png`);
};
const waitFor = async (expr, timeout = 20000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(expr)) return true;
    await sleep(150);
  }
  throw new Error('timeout: ' + expr);
};
const clickText = (text) =>
  evaluate(`(() => {
    const el = [...document.querySelectorAll('button, a')].find((b) => (b.textContent || '').trim().includes(${JSON.stringify(text)}));
    if (!el) return false;
    el.click();
    return true;
  })()`);
const scrollTo = (y) => evaluate(`window.scrollTo({ top: ${y}, behavior: 'instant' })`);
const scrollToId = (id, offset = 80) =>
  evaluate(`(() => {
    const el = document.getElementById(${JSON.stringify(id)});
    if (!el) return false;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - ${offset}, behavior: 'instant' });
    return true;
  })()`);
const hasDemoButton = () =>
  evaluate(`[...document.querySelectorAll('button')].some((b) => (b.textContent || '').includes('载入演示日志'))`);
const openShare = async () => {
  await scrollTo(0);
  await sleep(600);
  await clickText('生成分享海报');
  await waitFor(`!!document.querySelector('[aria-label="下载海报图片"]')`);
  await sleep(1800);
};
const closeSheet = async () => {
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await sleep(800);
};

try {
  for (let i = 0; i < 100; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        break;
      }
    } catch {}
    await sleep(100);
  }
  if (!ws) throw new Error('no devtools target');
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
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { try { localStorage.setItem('qsl-theme', 'light'); } catch {} })();`,
  });

  const ready = `!!document.querySelector('#root > *') || !!document.querySelector('.flight-chapter') || !!document.querySelector('#summary-title')`;

  // ---------- 电脑端引导页 ----------
  await viewport(1440, 900);
  await send('Emulation.setLocaleOverride', { locale: 'zh-CN' }).catch(() => {});
  await send('Page.navigate', { url: URL });
  await waitFor(ready, 30000);
  await sleep(1500);
  if (await hasDemoButton()) {
    await shot('desktop-onboarding');
    // ---------- 载入演示日志：回顾首屏 ----------
    await clickText('载入演示日志');
  }
  await waitFor(`!!document.querySelector('.flight-chapter') || !!document.querySelector('#summary-title')`, 30000);
  await sleep(3200);
  if (await evaluate(`!!document.querySelector('.flight-chapter')`)) await shot('desktop-journey');

  // ---------- 电脑端总览 ----------
  if (await evaluate(`!!document.querySelector('#skip-story')`)) {
    await evaluate(`(() => { document.querySelector('#skip-story').click(); return true; })()`);
  }
  await waitFor(`!!document.querySelector('#summary-title')`);
  await sleep(2500);
  await shot('desktop-summary');

  await scrollToId('sec-heatmap', 96);
  await sleep(2000);
  await shot('desktop-summary-charts');

  // 分享面板：宽屏是居中弹层
  await openShare();
  await shot('desktop-share');

  // ---------- 分享结果图：点下载，截住导出的 PNG ----------
  const png = await evaluate(`(() => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('poster timeout')), 30000);
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      clearTimeout(timer);
      HTMLAnchorElement.prototype.click = orig;
      fetch(this.href).then((r) => r.blob()).then((b) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.readAsDataURL(b);
      }).catch(reject);
    };
    document.querySelector('[aria-label="下载海报图片"]').click();
  }))()`);
  writeFileSync(`${OUT}/share-poster.png`, Buffer.from(String(png).split(',')[1], 'base64'));
  console.log('wrote', `${OUT}/share-poster.png`);
  await closeSheet();

  // ---------- 手机端（同一棵树，只换视口） ----------
  await viewport(390, 844, true);
  await sleep(2000);
  await scrollTo(0);
  await sleep(800);
  await shot('mobile-summary');

  const detailAt = await evaluate(`(() => {
    const el = document.getElementById('sec-heatmap') || document.querySelector('[aria-label="活跃天数"]');
    return el ? Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - 72)) : null;
  })()`);
  if (detailAt !== null) {
    await scrollTo(detailAt);
    await sleep(2000);
    await shot('mobile-summary-detail');
  }

  await openShare();
  // 面板里的预览缩放由 ResizeObserver 触发，等它稳定下来再截
  await sleep(1500);
  console.log('scale:', await evaluate(`(() => {
    const card = document.querySelector('[aria-label="下载海报图片"]')?.closest('.flex')?.parentElement?.parentElement?.querySelector('.relative.shrink-0');
    const inner = card?.firstElementChild;
    return JSON.stringify({ stage: [...document.querySelectorAll('div')].filter((d) => d.style.transform).map((d) => d.style.transform + ' ' + d.offsetWidth + 'x' + d.offsetHeight) });
  })()`));
  await shot('mobile-share');

} finally {
  chrome.kill();
}
