// 细滚动条的实测：在浏览器里逐步走一遍，把每一步的读数写成文件。
// 用法：node scripts/scrollbar-check.mjs [url] [outDir] [overlay|classic]
//
// 「传统 / 覆盖式」是浏览器对系统设置的实现，网页只能量、不能设。这里为了让两种都能走一遍：
//   classic  → 用 CSS 给 <html> 预留 15px 传统滚动条槽（"Always" / 鼠标插着的 macOS、多数 Windows）
//             并把 ScrollArea 的探测元素替换成「会报告占宽度」的版本；
//   overlay  → 照常（macOS「滚动时显示」、触控板）。
// 每一步记：布局宽度有没有被滚动条拿走、滑块宽度/长度/位置/显隐、刻度数、悬浮卡文字。
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const URL = process.argv[2] || 'http://localhost:5271/';
const OUT = process.argv[3] || '/private/tmp/scrollbar-check';
const ARG = process.argv[4] || 'overlay';
const MODE = ARG === 'classic' ? 'classic' : 'overlay';
// register：把「传统 / 覆盖式」直接写进 <html>（headless 里量不到真实平台差异时用）
const REGISTER = ARG === 'register-classic' ? 'classic' : ARG === 'register-overlay' ? 'overlay' : null;
mkdirSync(OUT, { recursive: true });
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9800 + Math.floor(Math.random() * 150);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new',
  '--enable-unsafe-swiftshader',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${OUT}/profile-${MODE}`,
  '--window-size=1440,900',
  '--force-device-scale-factor=1',
  '--no-first-run',
  '--no-default-browser-check',
  ...(MODE === 'classic' ? ['--hide-scrollbars=never'] : []),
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
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${MODE}-${name}.png`, Buffer.from(r.data, 'base64'));
};
const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, ...extra });

const state = `(() => {
  const area = document.querySelector('.scroll-area--viewport');
  const bar = area?.querySelector('.scroll-bar');
  const thumb = area?.querySelector('.scroll-bar__thumb');
  const rail = area?.querySelector('.scroll-bar__rail');
  const marks = area?.querySelector('.scroll-bar__marks');
  const card = area?.querySelector('.scroll-bar__card');
  const t = thumb?.getBoundingClientRect();
  const cs = thumb && getComputedStyle(thumb);
  return {
    at: document.querySelector('#summary-title') ? 'summary' : document.querySelector('.flight-chapter') ? 'journey' : 'other',
    scrollY: Math.round(scrollY),
    measured: document.documentElement.dataset.scrollbars,
    nativeBar: document.documentElement.dataset.scrollbarNative,
    layoutGutter: document.documentElement.offsetWidth - document.documentElement.clientWidth,
    areaStyle: area?.dataset.scrollstyle,
    barRight: bar ? Math.round(bar.getBoundingClientRect().right) : null,
    railH: Math.round(rail?.getBoundingClientRect().height || 0),
    thumb: t && cs ? {
      w: Math.round(t.width * 10) / 10,
      h: Math.round(t.height * 10) / 10,
      top: Math.round(t.top),
      fromWindowRight: Math.round(innerWidth - t.right),
      color: cs.backgroundColor,
      opacity: cs.opacity,
    } : null,
    marks: marks?.children.length ?? 0,
    marksOpacity: marks ? getComputedStyle(marks).opacity : null,
    card: card?.dataset.open === 'true' ? card.innerText.replace(/\\n+/g, ' / ') : null,
    ariaHidden: bar?.getAttribute('aria-hidden'),
  };
})()`;

const report = [];
const step = async (name, fn) => {
  const value = fn ? await fn() : undefined;
  report.push({ name, value, state: await evaluate(state) });
  await shot(name);
};

const tickCenter = (i) =>
  evaluate(`(() => {
    const ticks = document.querySelectorAll('.scroll-bar__tick');
    const t = ticks[${i} < 0 ? ticks.length + ${i} : ${i}];
    if (!t) return null;
    const r = t.getBoundingClientRect();
    return { x: Math.round(r.right - 3), y: Math.round(r.top + r.height / 2) };
  })()`);

try {
  for (let i = 0; i < 100; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page' && t.url === 'about:blank') || list.find((t) => t.type === 'page');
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      const mode = ${JSON.stringify(MODE)};
      // 不抢先写 dataset：让 main.tsx 真的量一遍（classic 靠 CSS 槽位让探测元素少了宽度）；
      // 量完再确认结果，不靠脚本注入。
      document.addEventListener('DOMContentLoaded', () => {
        const f = document.createElement('style');
        f.textContent = mode === 'classic'
          ? 'html{scrollbar-gutter:stable!important}html::-webkit-scrollbar{width:15px!important;background:#e8e8e8!important}html::-webkit-scrollbar-thumb{background:#a8a8ad!important}'
          : '';
        document.head.append(f);
      });
    })();`,
  });

  await send('Page.navigate', { url: URL });
  await sleep(2600);
  if (MODE === 'classic') {
    // 模拟「传统滚动条」：给 <html> 预留 15px 槽，然后像窗口重新获得焦点那样重量一次
    await evaluate(`(() => { document.documentElement.style.scrollbarGutter = 'stable'; window.dispatchEvent(new Event('focus')); return true; })()`);
    await sleep(200);
  }
  if (REGISTER) {
    // 先让 main.tsx 与组件照常量完、挂好，再换上另一套画法（组件据此更新，就像拔插了鼠标）
    await sleep(300);
    // 直接登记画法：验证 ScrollArea 在两套规则下的行为（不是验证探测本身）
    await evaluate(`(() => {
      const r = document.documentElement;
      const style = ${JSON.stringify(REGISTER)};
      r.dataset.scrollbarNative = style === 'classic' ? 'hidden' : 'shown';
      r.dataset.scrollbars = style;
      if (style === 'classic') r.style.scrollbarGutter = 'stable';
      window.dispatchEvent(new CustomEvent('qsl:scrollbar-style'));
      return true;
    })()`);
    await sleep(400);
  }
  console.log('mode', MODE, 'url', await evaluate('location.href'), 'measured', await evaluate('document.documentElement.dataset.scrollbars'), 'native', await evaluate('document.documentElement.dataset.scrollbarNative'), 'gutter', await evaluate('document.documentElement.offsetWidth - document.documentElement.clientWidth'));

  const load = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.includes('载入演示日志')); b?.click(); return !!b; })()`);
  if (!load) {
    // 上一次跑过、缓存里已经有结果：清掉再载入
    await evaluate(`new Promise((res) => { localStorage.clear(); const d = indexedDB.databases ? indexedDB.databases() : Promise.resolve([]); d.then(list => Promise.all(list.map(x => new Promise(r => { const q = indexedDB.deleteDatabase(x.name); q.onsuccess = q.onerror = q.onblocked = r; })))).then(() => res(true)); })`);
    await send('Page.reload');
    await sleep(2600);
    await evaluate(`(() => { const f = document.createElement('style'); f.textContent = 'html{scrollbar-gutter:stable!important}html::-webkit-scrollbar{width:15px!important}'; document.head.append(f); window.dispatchEvent(new Event('focus')); return true; })()`);
    await sleep(200);
    await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent.includes('载入演示日志')); b?.click(); return !!b; })()`);
  }
  await sleep(2600);

  await step('1-journey-rest');
  await step('2-journey-scrolling', async () => {
    await mouse('mouseWheel', 700, 450, { deltaX: 0, deltaY: 700 });
    await sleep(150);
  });
  await sleep(1700);
  await step('3-journey-after-800ms');

  const tick1 = await tickCenter(1);
  await step('4-journey-tick-hover', async () => {
    await mouse('mouseMoved', tick1.x, tick1.y);
    await sleep(450);
  });
  await step('5-journey-tick-click', async () => {
    const before = await evaluate('Math.round(scrollY)');
    await mouse('mousePressed', tick1.x, tick1.y, { button: 'left', clickCount: 1 });
    await mouse('mouseReleased', tick1.x, tick1.y, { button: 'left', clickCount: 1 });
    await sleep(1200);
    return { before, after: await evaluate('Math.round(scrollY)') };
  });

  await step('6-track-click', async () => {
    await mouse('mouseMoved', 720, 450);
    await mouse('mouseMoved', 1432, 200);
    await sleep(200);
    const before = await evaluate('Math.round(scrollY)');
    await mouse('mousePressed', 1432, 200, { button: 'left', clickCount: 1 });
    await mouse('mouseReleased', 1432, 200, { button: 'left', clickCount: 1 });
    await sleep(700);
    return { before, after: await evaluate('Math.round(scrollY)') };
  });

  await step('7-drag', async () => {
    const r = await evaluate(`(() => { const r = document.querySelector('.scroll-area--viewport .scroll-bar__thumb').getBoundingClientRect(); return { y: Math.round(r.top + r.height / 2) }; })()`);
    const before = await evaluate('Math.round(scrollY)');
    await mouse('mouseMoved', 1432, r.y);
    await mouse('mousePressed', 1432, r.y, { button: 'left', clickCount: 1 });
    for (let k = 1; k <= 8; k++) {
      await mouse('mouseMoved', 1432, r.y + k * 15, { button: 'left', buttons: 1 });
      await sleep(16);
    }
    const during = await evaluate(state);
    await mouse('mouseReleased', 1432, r.y + 120, { button: 'left', clickCount: 1 });
    await sleep(250);
    return { before, duringY: during.scrollY, after: await evaluate('Math.round(scrollY)') };
  });

  await step('8-summary-top', async () => {
    await evaluate(`document.getElementById('skip-story')?.click()`);
    await sleep(2600);
    await evaluate('window.scrollTo(0, 0)');
    await sleep(400);
  });
  const tickLast = await tickCenter(-2);
  await step('9-summary-mark-hover', async () => {
    await mouse('mouseMoved', tickLast.x, tickLast.y);
    await sleep(450);
  });
  await step('10-summary-mark-click', async () => {
    await mouse('mousePressed', tickLast.x, tickLast.y, { button: 'left', clickCount: 1 });
    await mouse('mouseReleased', tickLast.x, tickLast.y, { button: 'left', clickCount: 1 });
    await sleep(1300);
    const active = await evaluate(`(() => { const el = document.getElementById('sec-chapters') || document.getElementById('sec-rank'); return el ? Math.round(el.getBoundingClientRect().top) : null; })()`);
    return { activeSectionTopInView: active };
  });

  // 中文输入法下键盘滚动：PageDown 仍由浏览器自己完成
  await step('11-keyboard', async () => {
    await mouse('mouseMoved', 720, 450);
    const before = await evaluate('Math.round(scrollY)');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'PageDown', code: 'PageDown', windowsVirtualKeyCode: 34 });
    await sleep(500);
    return { before, after: await evaluate('Math.round(scrollY)') };
  });

  writeFileSync(`${OUT}/${MODE}-report.json`, JSON.stringify(report, null, 2));
  for (const s of report) console.log(`\n# ${s.name}`, s.value ? JSON.stringify(s.value) : '', '\n ', JSON.stringify(s.state));
} catch (e) {
  console.error('FAILED', e.message);
  for (const s of report) console.log(`\n# ${s.name}`, s.value ? JSON.stringify(s.value) : '', '\n ', JSON.stringify(s.state));
  process.exitCode = 1;
} finally {
  ws?.close();
  chrome.kill();
}
