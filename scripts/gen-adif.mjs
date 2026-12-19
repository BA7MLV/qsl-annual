#!/usr/bin/env node
/**
 * 生成演示用 ADIF（结构、字段、字节长度都与真实 LoTW 导出一致）。
 * 用途：
 *  1. 首次打开即可看到完整流程（走真实解析路径，不是假数据分支）
 *  2. 性能压测：npm run fixture:big 生成 2 万条
 *
 * 用法：node scripts/gen-adif.mjs [count] [out]
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const COUNT = Number(process.argv[2] || 2400);
const OUT = resolve(process.argv[3] || 'demo/demo.adi');

// xorshift32，保证每次生成的数据一致
let seed = 0x9e3779b9;
function rnd() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return ((seed >>> 0) % 1_000_000) / 1_000_000;
}
function pick(arr) {
  return arr[Math.floor(rnd() * arr.length)];
}
function pickWeighted(entries) {
  const total = entries.reduce((s, e) => s + e[1], 0);
  let r = rnd() * total;
  for (const [value, w] of entries) {
    r -= w;
    if (r <= 0) return value;
  }
  return entries[entries.length - 1][0];
}
function int(min, max) {
  return min + Math.floor(rnd() * (max - min + 1));
}

/** 呼号 → 国家 / 大洲 / 网格 / DXCC 编号 */
const ENTITIES = [
  ['JA', 'Japan', 'AS', 'PM95', 339],
  ['JA', 'Japan', 'AS', 'PM86', 339],
  ['JA', 'Japan', 'AS', 'QM06', 339],
  ['HL', 'Republic of Korea', 'AS', 'PM37', 137],
  ['BY', 'China', 'AS', 'OM92', 318],
  ['BV', 'Taiwan', 'AS', 'PL04', 386],
  ['VR2', 'Hong Kong', 'AS', 'OL72', 321],
  ['DU', 'Philippines', 'AS', 'PK07', 375],
  ['YB', 'Indonesia', 'AS', 'OI33', 327],
  ['9M2', 'West Malaysia', 'AS', 'OJ05', 299],
  ['9V', 'Singapore', 'AS', 'OJ11', 381],
  ['HS', 'Thailand', 'AS', 'OK03', 387],
  ['XV', 'Viet Nam', 'AS', 'OL20', 293],
  ['XU', 'Cambodia', 'AS', 'OK30', 312],
  ['VU', 'India', 'AS', 'MK82', 324],
  ['4S', 'Sri Lanka', 'AS', 'MJ96', 315],
  ['A9', 'Bahrain', 'AS', 'LL56', 304],
  ['EP', 'Iran', 'AS', 'LM52', 330],
  ['4X', 'Israel', 'AS', 'KM72', 336],
  ['TA', 'Turkey', 'AS', 'KM69', 390],
  ['K', 'United States', 'NA', 'FN31', 291],
  ['K', 'United States', 'NA', 'CM97', 291],
  ['K', 'United States', 'NA', 'EN52', 291],
  ['K', 'United States', 'NA', 'DM04', 291],
  ['KL7', 'Alaska', 'NA', 'BP64', 6],
  ['KH6', 'Hawaii', 'OC', 'BL11', 110],
  ['VE', 'Canada', 'NA', 'FN25', 1],
  ['XE', 'Mexico', 'NA', 'EK09', 50],
  ['TG', 'Guatemala', 'NA', 'EK44', 76],
  ['HP', 'Panama', 'NA', 'FJ09', 88],
  ['CO', 'Cuba', 'NA', 'FL11', 70],
  ['HI', 'Dominican Republic', 'NA', 'FK58', 72],
  ['PY', 'Brazil', 'SA', 'GG66', 108],
  ['PY', 'Brazil', 'SA', 'GH80', 108],
  ['LU', 'Argentina', 'SA', 'GF05', 100],
  ['CE', 'Chile', 'SA', 'FF46', 112],
  ['OA', 'Peru', 'SA', 'FH00', 136],
  ['HK', 'Colombia', 'SA', 'FJ24', 116],
  ['YV', 'Venezuela', 'SA', 'FJ69', 148],
  ['CX', 'Uruguay', 'SA', 'GF15', 144],
  ['DL', 'Germany', 'EU', 'JO31', 230],
  ['F', 'France', 'EU', 'JN18', 227],
  ['G', 'England', 'EU', 'IO91', 223],
  ['I', 'Italy', 'EU', 'JN61', 248],
  ['EA', 'Spain', 'EU', 'IN80', 281],
  ['EA8', 'Canary Islands', 'AF', 'IL18', 29],
  ['CT', 'Portugal', 'EU', 'IN51', 272],
  ['ON', 'Belgium', 'EU', 'JO20', 209],
  ['PA', 'Netherlands', 'EU', 'JO22', 263],
  ['LA', 'Norway', 'EU', 'JO59', 266],
  ['SM', 'Sweden', 'EU', 'JO89', 284],
  ['OH', 'Finland', 'EU', 'KP20', 224],
  ['OZ', 'Denmark', 'EU', 'JO45', 221],
  ['SP', 'Poland', 'EU', 'KO02', 269],
  ['OK', 'Czech Republic', 'EU', 'JN79', 503],
  ['HA', 'Hungary', 'EU', 'JN97', 239],
  ['YO', 'Romania', 'EU', 'KN34', 275],
  ['LZ', 'Bulgaria', 'EU', 'KN12', 212],
  ['SV', 'Greece', 'EU', 'KM17', 236],
  ['UA', 'European Russia', 'EU', 'KO85', 54],
  ['UA9', 'Asiatic Russia', 'AS', 'MO06', 15],
  ['ES', 'Estonia', 'EU', 'KO29', 52],
  ['LY', 'Lithuania', 'EU', 'KO24', 146],
  ['VK', 'Australia', 'OC', 'QF56', 150],
  ['VK', 'Australia', 'OC', 'PG66', 150],
  ['ZL', 'New Zealand', 'OC', 'RE78', 170],
  ['VK9', 'Lord Howe Island', 'OC', 'QF98', 147],
  ['3D2', 'Fiji', 'OC', 'RH82', 176],
  ['FO', 'French Polynesia', 'OC', 'BH52', 36],
  ['T30', 'Kiribati', 'OC', 'RI80', 31],
  ['FK', 'New Caledonia', 'OC', 'RG37', 162],
  ['ZS', 'South Africa', 'AF', 'KG33', 462],
  ['5Z', 'Kenya', 'AF', 'KI88', 430],
  ['5N', 'Nigeria', 'AF', 'JI55', 450],
  ['CN', 'Morocco', 'AF', 'IM63', 446],
  ['SU', 'Egypt', 'AF', 'KM50', 478],
  ['ET', 'Ethiopia', 'AF', 'KJ69', 395],
  ['9N', 'Nepal', 'AS', 'NL07', 369],
  ['AP', 'Pakistan', 'AS', 'ML37', 317],
  ['E2', 'Thailand', 'AS', 'OK03', 387],
];

const SATELLITES = ['SO-50', 'RS-44', 'ISS', 'AO-91', 'FO-29', 'CAS-4A'];

/**
 * 特殊传播（PROP_MODE）固定插入的记录，让演示日志每次都能稳定出现「奇遇」章节。
 * 流星余迹用 2m 弱信号模式；飞机散射用 2m CW；极光用 6m CW；EchoLink / IRLP / 互联网辅助是经互联网中转的语音。
 * 字段：[PROP_MODE, 呼号, 国家, 大洲, 网格, DXCC, 频段, 模式, 模式组]
 */
const UNUSUAL_PROPS = [
  ['MS', 'W8WN', 'United States', 'NA', 'EN61', 291, '2m', 'FSK441', 'DATA'],
  ['MS', 'DL7JF', 'Germany', 'EU', 'JO42', 230, '2m', 'FSK441', 'DATA'],
  ['AS', 'DL2NB', 'Germany', 'EU', 'JO42', 230, '2m', 'CW', 'CW'],
  ['AS', 'DL2NB', 'Germany', 'EU', 'JO42', 230, '6m', 'CW', 'CW'],
  ['AUR', 'SM5BSZ', 'Sweden', 'EU', 'JO89', 284, '6m', 'CW', 'CW'],
  ['ECH', 'VK3AMA', 'Australia', 'OC', 'QF56', 150, '2m', 'FM', 'PHONE'],
  ['ECH', 'VK3AMA', 'Australia', 'OC', 'QF56', 150, '2m', 'FM', 'PHONE'],
  ['IRL', 'VK3AMA', 'Austria', 'EU', 'JN88', '206', '2m', 'FM', 'PHONE'],
  ['INTERNET', 'ZL1AIX', 'New Zealand', 'OC', 'RE78', 170, '2m', 'FM', 'PHONE'],
];

/** 上表每种方式对应的发射频率（MHz），频段随之确定 */
const PROP_FREQ = { '2m': 144.2, '6m': 50.2 };

/**
 * 月球反射（EME）专用呼号：真实的月面反射网关 / 大天线台站。
 * 这些呼号只出现在 EME 记录里，任何一条都足够首次或当年第一次导入时命中。
 */
const EME_CALLS = [
  ['DL1MGB', 'Germany', 'EU', 'JO60', 230],
  ['ON4AOI', 'Belgium', 'EU', 'JO20', 209],
  ['W5LUA', 'United States', 'NA', 'EM13', 291],
  ['K5GW', 'United States', 'NA', 'EM13', 291],
  ['OK1DFC', 'Czech Republic', 'EU', 'JN69', 503],
  ['PA3DXA', 'Netherlands', 'EU', 'JO22', 263],
  ['JA6ZTC', 'Japan', 'AS', 'PM86', 339],
  ['VK3PY', 'Australia', 'OC', 'QE37', 150],
];

/** EME 只用弱信号模式：Q65 / JT65 / CW。天气不影响，月出到月落窗口才可通联。 */
const EME_MODES = [
  ['Q65', 'DATA', 'Q65', 45],
  ['JT65', 'DATA', 'JT65', 35],
  ['CW', 'CW', 'CW', 20],
];

/** 频率与「对方是 EME」之间的常识搭配：144 MHz / 432 MHz / 1296 MHz */
const EME_BANDS = [
  ['2m', 144.12, 40],
  ['70cm', 432.06, 38],
  ['23cm', 1296.05, 22],
];

const BANDS = [
  ['20m', 14.02, 38],
  ['40m', 7.05, 24],
  ['15m', 21.02, 15],
  ['10m', 28.4, 9],
  ['17m', 18.1, 5],
  ['80m', 3.55, 4],
  ['2m', 145.9, 5],
];

const MODES = [
  ['FT8', 'DATA', 'FT8', 42],
  ['FT4', 'DATA', 'FT4', 9],
  ['CW', 'CW', 'CW', 24],
  ['SSB', 'PHONE', 'SSB', 13],
  ['RTTY', 'DATA', 'RTTY', 3],
  ['FM', 'PHONE', 'FM', 4],
  ['PSK31', 'DATA', 'PSK31', 2],
];

/** 短暂先白天、深夜大量活跃；本地时区 = UTC+8 */
function pickUtcHour() {
  // 目标：本地 22:00–02:00 约占 40%，其余在白天的传播窗口
  const roll = rnd();
  let localHour;
  if (roll < 0.42) {
    // 深夜
    localHour = rnd() < 0.55 ? int(22, 23) : int(0, 1);
  } else if (roll < 0.62) {
    localHour = int(2, 6); // 凌晨到清晨
  } else if (roll < 0.9) {
    localHour = int(7, 17); // 白天
  } else {
    localHour = int(18, 21); // 傍晚
  }
  const utcHour = (localHour - 8 + 24) % 24;
  return utcHour;
}

function fmtDateTimeUtc(year, dayIndex) {
  const date = new Date(Date.UTC(year, 0, 1));
  date.setUTCDate(dayIndex + 1);
  const hour = pickUtcHour();
  const minute = int(0, 59);
  const second = int(0, 59);
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return {
    yyyymmdd: `${yyyy}${mm}${dd}`,
    hhmmss: `${String(hour).padStart(2, '0')}${String(minute).padStart(2, '0')}${String(second).padStart(2, '0')}`,
    iso: `${yyyy}-${mm}-${dd}`,
    dayIndex,
    hour,
  };
}

let callSeq = 0;
const usedCalls = new Set();
const buddyMonths = new Set();

/**
 * 前缀可能已带数字（UA9 / VK9 / 9M2），此时不再追加数字，否则会拼出 UA99NM 这种不存在的呼号。
 * 纯字母前缀（K / DL / JA）才补一位数字。
 *
 * 呼号在整份日志里唯一：重复的通联代表「同一个台站再来一次」，
 * 演示数据里只由 EME 台站按年份重复，所以这里要排掉随机生成的撞名。
 */
function makeCall(prefix) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const hasDigit = /\d/.test(prefix);
  const suffixLen = prefix.replace(/\d/g, '').length <= 2 ? 3 : 2;
  for (let attempt = 0; attempt < 200; attempt++) {
    callSeq++;
    let suffix = '';
    for (let i = 0; i < suffixLen; i++) suffix += letters[int(0, 25)];
    const digit = !hasDigit && rnd() < 0.55 ? String(int(0, 9)) : '';
    const call = `${prefix}${digit}${suffix}`;
    if (!usedCalls.has(call)) {
      usedCalls.add(call);
      return call;
    }
  }
  // 实在排不出来才退化成带序号的写法（保证不撞名）
  const fallback = `${prefix}${callSeq}`;
  usedCalls.add(fallback);
  return fallback;
}

function adifField(name, value) {
  const bytes = Buffer.byteLength(String(value), 'utf8');
  return `<${name}:${bytes}>${value}`;
}

const records = [];
const qslDaysPool = [];

function buildRecord({ year, dayIndex, band, freq, mode, group, station, eme }) {
  const dt = fmtDateTimeUtc(year, dayIndex);

  // 卫星通联：PROP_MODE=SAT + SAT_NAME（仅 2m 的普通记录才可能判为卫星）
  const isSat = !eme && band === '2m' && rnd() < 0.55;
  const satName = isSat ? pick(SATELLITES) : undefined;
  // 月球反射：PROP_MODE=EME，没有 SAT_NAME，并与卫星互斥
  const isEme = !!eme;
  if (isEme) {
    mode = eme.mode;
    group = eme.group;
    freq = eme.freq;
  }

  let entity = pickWeighted(ENTITIES.map((e) => [e, 1]));
  // 20m/15m 偏 DX，40m/80m 偏周边
  if (band === '40m' || band === '80m') {
    entity = pickWeighted([
      [ENTITIES[0], 30],
      [ENTITIES[3], 12],
      [ENTITIES[4], 16],
      [ENTITIES[9], 10],
      [ENTITIES[20], 6],
      [ENTITIES[23], 6],
      [ENTITIES[70], 4],
      [ENTITIES[74], 3],
      [ENTITIES[62], 6],
      [ENTITIES[61], 5],
    ]);
  }
  if (band === '2m') {
    entity = pickWeighted([
      [ENTITIES[0], 34],
      [ENTITIES[3], 18],
      [ENTITIES[4], 14],
      [ENTITIES[9], 8],
      [ENTITIES[19], 24],
    ]);
  }

  const [prefix, country, cont, grid, dxcc] = isEme ? eme.entity : entity;
  let call = isEme ? eme.entity[0] : makeCall(prefix);
  // 演示日志里不出现演示呼号风格的「*DEMO」台站；演示用呼号只留给台站自己。
  if (call.includes('DEMO')) call = makeCall(prefix);
  // 每月第一次与 PM95 的地面通联留给同一位演示老友，保留原随机序列。
  const month = dt.yyyymmdd.slice(0, 6);
  if (!isEme && !isSat && grid === 'PM95' && country === 'Japan' && !buddyMonths.has(month)) {
    buddyMonths.add(month);
    call = 'JA1QRF';
    usedCalls.add(call);
  }
  usedCalls.add(call);
  if (isEme) band = eme.band;

  const bandMhz = freq + (rnd() - 0.5) * 0.06;
  const freqStr = bandMhz.toFixed(4);

  // 确认概率：数字模式与 CW 更高，FM/卫星更低；EME 台站几乎都会回确认
  const base = isEme
    ? 0.94
    : mode === 'FT8' ? 0.83 : mode === 'FT4' ? 0.78 : mode === 'CW' ? 0.79 : mode === 'SSB' ? 0.68 : mode === 'RTTY' ? 0.72 : 0.5;
  const bandAdjust = isEme ? 0 : band === '2m' ? -0.15 : band === '10m' ? -0.06 : 0.02;
  const qslRoll = rnd();
  const confirmed = qslRoll < base + bandAdjust;

  let qslDate = null;
  let qslMinutes = null;
  if (confirmed) {
    const MAX_QSL_DATE = year === 2026 ? '20261215' : `${year}1231`;
    // 极少数「几分钟内确认」，多数 1–40 天
    if (qslDaysPool.length < 3 && rnd() < 0.06) {
      qslMinutes = int(4, 22);
      qslDate = dt.yyyymmdd;
      qslDaysPool.push(1);
    } else {
      const maxDays = Math.max(
        0,
        Math.round(
          (Date.UTC(Number(MAX_QSL_DATE.slice(0, 4)), Number(MAX_QSL_DATE.slice(4, 6)) - 1, Number(MAX_QSL_DATE.slice(6, 8))) -
            Date.UTC(Number(dt.yyyymmdd.slice(0, 4)), Number(dt.yyyymmdd.slice(4, 6)) - 1, Number(dt.yyyymmdd.slice(6, 8)))) /
            86400000,
        ),
      );
      const days = Math.min(maxDays, int(1, 45));
      const d = new Date(Date.UTC(year, 0, 1));
      d.setUTCDate(dayIndex + 1 + days);
      qslDate = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
    }
  }

  const fields = [
    adifField('STATION_CALLSIGN', station),
    adifField('CALL', call),
    adifField('QSO_DATE', dt.yyyymmdd),
    adifField('TIME_ON', dt.hhmmss),
    adifField('BAND', band),
    adifField('FREQ', freqStr),
    adifField('MODE', mode),
    adifField('APP_LOTW_MODEGROUP', group),
    adifField('GRIDSQUARE', grid),
    adifField('MY_GRIDSQUARE', 'OM89'),
    adifField('COUNTRY', country),
    adifField('DXCC', String(dxcc)),
    adifField('CONT', cont),
  ];

  if (isEme) {
    fields.push(adifField('PROP_MODE', 'EME'));
  } else if (satName) {
    fields.push(adifField('PROP_MODE', 'SAT'));
    fields.push(adifField('SAT_NAME', satName));
  } else if (rnd() < 0.04) {
    fields.push(adifField('PROP_MODE', 'ES'));
  }

  if (confirmed) {
    fields.push(adifField('LOTW_QSL_RCVD', 'Y'));
    fields.push(adifField('LOTW_QSLRDATE', qslDate));
  } else if (rnd() < 0.5) {
    fields.push(adifField('LOTW_QSL_RCVD', 'N'));
  }

  // 偶发中文备注：验证按字节长度切片的能力
  if (rnd() < 0.03) {
    fields.push(adifField('COMMENT', pick(['信号很棒，73！', '第一次通联巴西 🛰️', '深夜波段安静，QRM 较少'])));
  }

  return fields.join(' ') + ' <EOR>\r\n';
}

// 演示台站就是这个项目的呼号：截图、README 和分享封面都用它，不另起假呼号。
const STATION = 'BA7MLV';

/**
 * 选出「活跃日」：一年 365 天里只有一部分天开台（否则热力图全亮，不像真实爱好者）。
 * 权重让冬夏传播季更活跃，比赛月（11 月）稍高。
 */
function pickActiveDays(maxDayIndex, targetActive) {
  const weights = [];
  for (let d = 0; d <= maxDayIndex; d++) {
    const month = new Date(Date.UTC(2001, 0, 1 + d)).getUTCMonth();
    let w = 1;
    if (month <= 1 || month >= 10) w = 1.35; // 12–2 月低波段季
    else if (month >= 4 && month <= 6) w = 1.2; // 5–7 月 Es / 6m
    else if (month === 8) w = 0.8;
    if (d % 7 === 0 || d % 7 === 6) w *= 1.1; // 周末略多
    weights.push({ day: d, w });
  }
  const picked = [];
  while (picked.length < targetActive && weights.length) {
    const total = weights.reduce((s, e) => s + e.w, 0);
    let r = rnd() * total;
    let idx = 0;
    for (; idx < weights.length; idx++) {
      r -= weights[idx].w;
      if (r <= 0) break;
    }
    const [entry] = weights.splice(Math.min(idx, weights.length - 1), 1);
    picked.push(entry.day);
  }
  return picked.sort((a, b) => a - b);
}

function generateYear(year, count, opts = {}) {
  const out = [];
  // 2026 只到「今天」（12/15）之前，避免演示数据出现未来日期
  const maxDayIndex = opts.maxDayIndex ?? 364;
  const activeRatio = opts.activeRatio ?? 0.42;
  const activeDays = pickActiveDays(maxDayIndex, Math.max(20, Math.round((maxDayIndex + 1) * activeRatio)));
  const peakDay = opts.peakDay;

  for (let i = 0; i < count; i++) {
    // 大部分记录落在活跃日里；比赛周的某一天额外塞一批，形成「年度最忙一天」
    let day;
    const inPeakWindow = peakDay !== undefined && i > count * 0.62 && i < count * 0.62 + 46;
    if (inPeakWindow) {
      day = peakDay;
    } else if (peakDay !== undefined && rnd() < 0.06) {
      day = peakDay;
    } else {
      // 越靠后的记录越可能落在后半年，但仍是随机抽取
      day = activeDays[Math.min(activeDays.length - 1, Math.floor(rnd() * activeDays.length))];
    }
    day = Math.min(maxDayIndex, day);

    const band = pickWeighted(BANDS.map(([b, f, w]) => [{ band: b, freq: f }, w]));
    const [mode, group] = pickWeighted(MODES.map(([m, g, _l, w]) => [[m, g], w]));

    out.push(
      buildRecord({
        year,
        dayIndex: day,
        band: band.band,
        freq: band.freq,
        mode,
        group,
        station: STATION,
      }),
    );
  }
  // 固定插入月球反射记录（每年 9 次：8 个 EME 台站各一次 + 一个台站多一次），
  // 让演示数据每次都能稳定出现「月球」章节，并且每个 EME 呼号 / 模式 / 频段都出现。
  // 第 9 次换一个台站，避免同一呼号重复到把「年度老友」挤成 EME 台站
  const emeStationPool = [
    ...EME_CALLS,
    ['PY2BS', 'Brazil', 'SA', 'GG66', 108],
    ['ZS6BTE', 'South Africa', 'AF', 'KG33', 462],
  ];
  const emePlan = emeStationPool.map((entity, i) => ({
    entity,
    mode: EME_MODES[i % EME_MODES.length],
    band: EME_BANDS[i % EME_BANDS.length],
  }));
  const emeDays = [18, 47, 79, 112, 158, 196, 241, 287, 332, 356]
    .map((d) => Math.min(maxDayIndex, d));
  emePlan.forEach((plan, i) => {
    out.push(
      buildRecord({
        year,
        dayIndex: emeDays[i],
        band: plan.band[0],
        freq: plan.band[1],
        mode: plan.mode[0],
        group: plan.mode[1],
        station: STATION,
        eme: { entity: plan.entity, mode: plan.mode[0], group: plan.mode[1], band: plan.band[0], freq: plan.band[1] },
      }),
    );
  });

  // 特殊传播：不消耗随机数（否则会扰动演示预览的三个数），每年固定插入、日期错开
  const propDays = [64, 128, 172, 205, 233, 268, 301, 335, 358];
  UNUSUAL_PROPS.forEach((entry, i) => {
    out.push(buildPropRecord(year, Math.min(maxDayIndex, Math.min(359, propDays[i])), entry));
  });

  // 按时间排序，更接近真实导出的顺序（LoTW 也是按时间）
  return out.sort((a, b) => {
    const da = a.match(/<QSO_DATE:\d+>(\d{8})/)?.[1] ?? '';
    const db = b.match(/<QSO_DATE:\d+>(\d{8})/)?.[1] ?? '';
    return da < db ? -1 : da > db ? 1 : 0;
  });
}

/**
 * 一条确定性的特殊传播记录。不走 buildRecord：那条路径会消耗随机数，
 * 会把演示预览（DEMO_PREVIEW）里的三个数带偏。
 */
function buildPropRecord(year, dayIndex, [propMode, call, country, cont, grid, dxcc, band, mode, group]) {
  const date = new Date(Date.UTC(year, 0, 1));
  date.setUTCDate(dayIndex + 1);
  const pad = (n) => String(n).padStart(2, '0');
  const dateStr = `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}`;
  const fields = [
    adifField('STATION_CALLSIGN', STATION),
    adifField('CALL', call),
    adifField('QSO_DATE', dateStr),
    adifField('TIME_ON', '201530'),
    adifField('BAND', band),
    adifField('FREQ', (PROP_FREQ[band] ?? 144.2).toFixed(4)),
    adifField('MODE', mode),
    adifField('APP_LOTW_MODEGROUP', group),
    adifField('PROP_MODE', propMode),
    adifField('GRIDSQUARE', grid),
    adifField('MY_GRIDSQUARE', 'OM89'),
    adifField('COUNTRY', country),
    adifField('CONT', cont),
    adifField('DXCC', String(dxcc)),
  ];
  return fields.join(' ') + ' <EOR>\r\n';
}

const total2026 = Math.round(COUNT * 0.6);
const total2025 = COUNT - total2026;

/** 2026 只生成到 12/15，避免演示日志出现未来日期 */
const TODAY_2026 = Math.round(
  (Date.UTC(2026, 11, 15) - Date.UTC(2026, 0, 1)) / 86400000,
);

const header = [
  'ADIF export from ARRL Logbook of The World <https://www.arrl.org/lotw>',
  'Copyright 2026 ARRL. Generated for QSL-Annual demo.',
  adifField('ADIF_VER', '3.1.4'),
  adifField('CREATED_TIMESTAMP', '20261216 031500'),
  adifField('PROGRAMID', 'LoTW'),
  adifField('PROGRAMVERSION', '9.9.3'),
  '<EOH>',
  '',
].join('\r\n');

const body = [
  ...generateYear(2026, total2026, { peakDay: 300, maxDayIndex: TODAY_2026, activeRatio: 0.46 }),
  ...generateYear(2025, total2025, { peakDay: 120, activeRatio: 0.38 }),
];

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, header + body.join(''));

console.log(
  `wrote ${OUT}\n  records: ${body.length} (2026: ${total2026}, 2025: ${total2025})\n  bytes: ${(Buffer.byteLength(header + body.join(''), 'utf8') / 1024).toFixed(1)} KB`,
);
