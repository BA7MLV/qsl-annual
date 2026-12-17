import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

/**
 * 生成「电波展开」那一块的背景图：一条山脊上的一支八木天线，远处一道日出。
 *
 * 只画一次，输出两张 PNG（同一张图，一处乘了 alpha）：
 *   public/scene-horizon.png      整张图：展开以后铺满全屏
 *   public/scene-horizon-mask.png 山脊以下不透明、以上透明：单独一层，用来做前后景深
 *
 * 不依赖任何图形库：SVG → 系统自带的 SVG 渲染（macOS 用 sips/qlmanage 都不可靠，
 * 这里直接用 Chrome/Chromium 无头截一张，找不到就保留占位不覆盖）。
 */

const W = 1800;
const H = 1200;

function svg(maskOnly) {
  const sky = maskOnly
    ? `<rect width="${W}" height="${H}" fill="none"/>`
    : `
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1b2a44"/>
        <stop offset="0.42" stop-color="#4a5f74"/>
        <stop offset="0.62" stop-color="#d9a07a"/>
        <stop offset="0.72" stop-color="#f3c69a"/>
        <stop offset="1" stop-color="#f6d8b6"/>
      </linearGradient>
      <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#fff6e6" stop-opacity="0.95"/>
        <stop offset="0.45" stop-color="#ffd9a8" stop-opacity="0.35"/>
        <stop offset="1" stop-color="#ffd9a8" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="far" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#7c8798"/>
        <stop offset="1" stop-color="#5d6879"/>
      </linearGradient>
      <linearGradient id="near" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2d3946"/>
        <stop offset="1" stop-color="#151d27"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    <ellipse cx="1180" cy="712" rx="520" ry="260" fill="url(#sun)" opacity="0.7"/>
    <circle cx="1180" cy="706" r="86" fill="#fff1dc"/>`;

  const hills = `
    <path d="M0 760 C 180 712, 330 736, 470 724 C 640 710, 760 676, 900 690 C 1050 704, 1160 726, 1300 716 C 1480 702, 1640 690, 1800 712 L1800 ${H} L0 ${H} Z" fill="${maskOnly ? '#1b1f26' : 'url(#far)'}"/>
    <path d="M0 828 C 160 800, 300 812, 430 806 C 600 798, 700 770, 830 780 C 980 792, 1100 812, 1240 804 C 1420 794, 1620 790, 1800 806 L1800 ${H} L0 ${H} Z" fill="${maskOnly ? '#1b1f26' : 'url(#near)'}"/>`;

  const mast = maskOnly
    ? ''
    : `
    <g stroke="#0f141b" stroke-linecap="round" fill="none">
      <line x1="392" y1="1160" x2="392" y2="560" stroke-width="7"/>
      <line x1="392" y1="640" x2="120" y2="652" stroke-width="4"/>
      <line x1="392" y1="600" x2="160" y2="612" stroke-width="3"/>
      <line x1="392" y1="700" x2="140" y2="712" stroke-width="5"/>
      ${[0, 1, 2, 3, 4, 5]
        .map((i) => {
          const x = 392 - i * 52;
          const y = 604 + i * 9;
          return `<line x1="${x}" y1="${y}" x2="${x - 24}" y2="${y + 62}" stroke-width="2.5"/><line x1="${x}" y1="${y}" x2="${x + 24}" y2="${y + 62}" stroke-width="2.5"/>`;
        })
        .join('')}
      <circle cx="392" cy="560" r="7" fill="#0f141b"/>
    </g>
    <g stroke="#ffd9a8" stroke-width="2" fill="none" opacity="0.32">
      <path d="M150 588 A 240 240 0 0 1 390 336"/>
      <path d="M196 596 A 200 200 0 0 1 392 392"/>
    </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${maskOnly ? '' : sky}<g>${hills}${mast}</g></svg>`;
}

/**
 * 牌面上的小图：同一套天色，四张各取一段时辰（黎明 / 正午 / 黄昏 / 夜）。
 * 480×280，与主图同一组渐变，一眼能看出是同一张图里切出来的。
 */
function bandSvg(mode) {
  const skies = {
    dawn: ['#22304a', '#6d7f93', '#e0b48f', '#f6d9be'],
    noon: ['#28527a', '#5c93bf', '#a9cbe0', '#dceef6'],
    dusk: ['#3a2b4a', '#8c5a6a', '#e08d68', '#f4bf93'],
    night: ['#0b1220', '#16233a', '#233354', '#3e5279'],
  };
  const [a, b, c, d] = skies[mode];
  const hillTop = mode === 'night' ? 128 : 120;
  const moon = mode === 'night' ? 1 : 0;
  const stars = moon
    ? ['96,32', '180,58', '128,84', '270,28', '62,104', '226,84', '318,52']
        .map((p, i) => `<circle cx="${p.split(',')[0]}" cy="${p.split(',')[1]}" r="${i % 2 ? 1.2 : 1.6}" fill="#fff" opacity="${0.85 - (i % 3) * 0.18}"/>`)
        .join('')
    : '';
  const disc =
    mode === 'noon'
      ? '<circle cx="150" cy="42" r="17" fill="#fffaf0" opacity="0.92"/>'
      : mode === 'dusk'
        ? '<circle cx="318" cy="100" r="24" fill="#ffe4c2" opacity="0.9"/>'
        : mode === 'dawn'
          ? '<circle cx="318" cy="104" r="18" fill="#fff1dc" opacity="0.85"/>'
          : `<circle cx="330" cy="40" r="13" fill="#eef3ff" opacity="0.9"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="210" viewBox="0 0 360 210">
    <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${a}"/><stop offset="0.48" stop-color="${b}"/><stop offset="0.76" stop-color="${c}"/><stop offset="1" stop-color="${d}"/>
    </linearGradient></defs>
    <rect width="360" height="210" fill="url(#s)"/>
    ${stars}${disc}
    <path d="M0 ${hillTop} C 70 ${hillTop - 10}, 130 ${hillTop + 4}, 196 ${hillTop - 2} C 262 ${hillTop - 8}, 312 ${hillTop - 6}, 360 ${hillTop + 6} L360 210 L0 210 Z" fill="${moon ? '#0b1424' : '#55637a'}" opacity="${moon ? 0.85 : 0.55}"/>
    <path d="M0 ${hillTop + 34} C 90 ${hillTop + 24}, 170 ${hillTop + 32}, 250 ${hillTop + 28} C 305 ${hillTop + 25}, 335 ${hillTop + 27}, 360 ${hillTop + 30} L360 210 L0 210 Z" fill="${moon ? '#060b14' : '#283241'}"/>
    <g stroke="${moon ? '#02050a' : '#161d27'}" stroke-width="1.8" stroke-linecap="round">
      <line x1="290" y1="204" x2="290" y2="96"/>
      <line x1="290" y1="112" x2="226" y2="115"/>
      <line x1="290" y1="128" x2="238" y2="130"/>
      ${[0, 1, 2]
        .map((i) => {
          const x = 290 - i * 22;
          const y = 113 + i * 4;
          return `<line x1="${x}" y1="${y}" x2="${x - 9}" y2="${y + 20}"/><line x1="${x}" y1="${y}" x2="${x + 9}" y2="${y + 20}"/>`;
        })
        .join('')}
    </g>
  </svg>`;
}

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}public`;
mkdirSync(out, { recursive: true });

const chrome = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'].find(
  (p) => {
    try {
      execFileSync('test', ['-x', p]);
      return true;
    } catch {
      return false;
    }
  },
);

if (!chrome) {
  console.log('没有找到 Chrome/Chromium，跳过重绘（保留仓库里已有的 PNG）');
  process.exit(0);
}

for (const [name, content, w, h] of [
  ['scene-horizon', svg(false), W, H],
  ['scene-horizon-mask', svg(true), W, H],
  ['scene-band-dawn', bandSvg('dawn'), 360, 210],
  ['scene-band-noon', bandSvg('noon'), 360, 210],
  ['scene-band-dusk', bandSvg('dusk'), 360, 210],
  ['scene-band-night', bandSvg('night'), 360, 210],
]) {
  const tmp = `/private/tmp/${name}.html`;
  writeFileSync(tmp, `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}</style>${content}`);
  execFileSync(chrome, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--default-background-color=00000000',
    `--window-size=${w},${h}`,
    `--screenshot=${out}/${name}.png`,
    `file://${tmp}`,
  ]);
  console.log(`写出 public/${name}.png`);
}
