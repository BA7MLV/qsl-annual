// 检查独立开场、导入、各章节和进入年度总览。
// 用法：node scripts/scroll-check.mjs [width] [height] [outDir]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const W = Number(process.argv[2] || 1440);
const H = Number(process.argv[3] || 900);
const OUT = process.argv[4] || '/private/tmp/scrollcheck';
mkdirSync(OUT, { recursive: true });

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333 + Math.floor(Math.random() * 200);
const URL = 'http://127.0.0.1:5199/';

const chrome = spawn(CHROME, [
  '--headless=new',
  '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${PORT}`,
  `--window-size=${W},${H}`,
  '--hide-scrollbars',
  '--force-device-scale-factor=1',
  '--user-data-dir=/private/tmp/scroll-profile-' + PORT,
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(150);
  }
  throw new Error('no chrome');
}

let ws;
let id = 0;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
}

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 94 });
  writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(r.data, 'base64'));
}

async function main() {
  const wsUrl = await target();
  ws = new WebSocket(wsUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await send('Page.navigate', { url: URL });
  const snap = async (name) => {
    await sleep(450);
    const info = await evaluate(`({
      y: scrollY, width: document.documentElement.scrollWidth,
      chapter: document.querySelector('[aria-current=step]')?.getAttribute('aria-label'),
      fallback: !!document.querySelector('.flight-fallback'),
      plain: !!document.querySelector('.flight.plain'),
      overflow: document.querySelector('.flight-stage')?.scrollHeight - innerHeight,
    })`);
    console.log(name, info);
    if (info.width > W) throw new Error('horizontal overflow');
    await shot(name + '-' + W);
  };
  for (let i = 0; i < 60; i++) {
    if (await evaluate("!!document.querySelector('.radio-start')")) break;
    await sleep(150);
  }
  await snap('intro');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await snap('intro-dark');
  if (!await evaluate("document.documentElement.classList.contains('dark')")) throw new Error('system dark theme failed');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await sleep(250);

  await evaluate("document.querySelector('.radio-start').click()");
  await sleep(900);
  await snap('source');
  await evaluate(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('载入演示日志')).click()`);
  for (let i = 0; i < 50; i++) {
    if (await evaluate("!!document.querySelector('.flight')")) break;
    await sleep(150);
  }
  await snap('start');
  if (await evaluate("!!document.querySelector('.flight-links')")) {
    const n = await evaluate("document.querySelectorAll('.flight-links button').length");
    for (const i of [...Array.from({length:n}, (_,i) => i),0,n-1]) {
      await evaluate(`document.querySelectorAll('.flight-links button')[${i}].click()`);
      await sleep(950);
      if (i === 4 || i === n-1) {
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: i === 4 ? 'dark' : 'light' }] });
      }
      await snap('chapter' + i);
      if (!await evaluate(`document.querySelectorAll('.flight-links button')[${i}].hasAttribute('aria-current')`))
        throw new Error('wrong chapter');
    }
  }
  await evaluate("document.querySelector('.flight-finish').click()");
  await sleep(1300);
  if (!await evaluate("!!document.querySelector('#summary-title') && scrollY === 0")) throw new Error('missing summary');
  await snap('summary');
  ws.close();
  chrome.kill();
}

main().catch((e) => {
  console.error(e);
  chrome.kill();
  process.exit(1);
});
