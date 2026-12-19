import { projectGrid, propPose } from '../src/lib/propPath';
import { describe, expect, it } from 'vitest';
import { StatsEngine } from '../src/lib/stats';
import { toQsoRecord, parseAdif } from '../src/lib/adif';
import { chapterMotion, journeyFrames, propRoute, propMotion, propShow, spaceSteps } from '../src/lib/journey';
import { reelDuration, stepAt } from '../src/lib/reel/story';
import { t } from '../src/i18n';
import type { PropCode } from '../src/lib/types';

function sample() {
  const engine = new StatsEngine();
  for (const raw of parseAdif('<CALL:5>K1ABC <QSO_DATE:8>20260101 <TIME_ON:6>120000 <BAND:3>20m <MODE:3>FT8 <GRIDSQUARE:4>FN31 <MY_GRIDSQUARE:4>OM89 <EOR>')) {
    const rec = toQsoRecord(raw);
    if (rec) engine.add(rec);
  }
  engine.finalizeGrids();
  // Exercise the original chapter sequence for cached logs without travel stats.
  const stats = engine.results()[0];
  delete stats.travel;
  return stats;
}

describe('滚动回顾', () => {
  it.each([
    [0, 0, 0, -1, -1, -1, -1, 5], [1, 0, 0, 5, -1, -1, -1, 6], [0, 1, 0, -1, 5, -1, -1, 6], [1, 1, 0, 5, 6, -1, -1, 7],
    [0, 0, 1, -1, -1, 5, 6, 7], [1, 1, 1, 5, 6, 7, 8, 9],
  ])('卫星 %s / EME %s / 特殊传播 %s 对应章节', (sat, eme, odd, satellite, moon, unusual, unusualEnd, last) => {
    const stats = sample();
    stats.satellites.count = sat;
    stats.emeCount = eme;
    stats.props = odd ? [{ code: 'MS', count: 2, firstDate: '20260101', firstCall: 'K1ABC' }] : [];
    expect(spaceSteps(stats)).toEqual({ satellite, moon, unusual, unusualCount: odd, unusualEnd, last });
    for (const dark of [true, false]) {
      const frame = journeyFrames(stats, dark);
      for (let p = 0; p <= last; p += .1) {
        const state = frame(p);
        expect(Number.isFinite(state.phi)).toBe(true);
        expect(Number.isFinite(state.theta)).toBe(true);
        expect(state.scale).toBeGreaterThan(.1);
        for (const arc of state.arcs) {
          expect(arc.progress).toBeGreaterThanOrEqual(0);
          expect(arc.progress).toBeLessThanOrEqual(1);
        }
      }
      const first = frame(2.75);
      frame(last);
      expect(frame(2.75)).toEqual(first);
    }
  });
  it('有重复通联时在称号前加入老朋友，卫星和月球章节位置不变', () => {
    const stats = sample();
    stats.buddy = { call: 'JA1AA', count: 5, days: 3 };
    expect(spaceSteps(stats)).toEqual({ satellite: -1, moon: -1, unusual: -1, unusualCount: 0, unusualEnd: -1, last: 6 });
    stats.satellites.count = 1;
    stats.emeCount = 1;
    expect(spaceSteps(stats)).toEqual({ satellite: 5, moon: 6, unusual: -1, unusualCount: 0, unusualEnd: -1, last: 8 });
  });
  it('每种特殊传播各占一个停留点：开场之后依次排列，最后一种之后才进入下一章', () => {
    const stats = sample();
    const prop = (code: string) => ({ code: code as never, count: 1, firstDate: '20260101', firstCall: 'K1ABC' });
    stats.props = [prop('MS'), prop('AS'), prop('ECH')];
    const steps = spaceSteps(stats);
    expect(steps).toMatchObject({ unusual: 5, unusualCount: 3, unusualEnd: 8, last: 9 });
    // 开场（5）不放插图；第 k 种方式停在 unusual + 1 + k
    expect(propShow(5, steps.unusual, 0)).toBe(0);
    expect(propShow(6, steps.unusual, 0)).toBe(1);
    expect(propShow(7, steps.unusual, 1)).toBe(1);
    expect(propShow(8, steps.unusual, 2)).toBe(1);
    // 两种方式的中点各占一半，交叉过渡而不是先消失再出现
    expect(propShow(6.5, steps.unusual, 0)).toBeCloseTo(.5, 5);
    expect(propShow(6.5, steps.unusual, 1)).toBeCloseTo(.5, 5);
    // 这一章内地球保持同一机位：开场到最后一种方式之间缩放不变
    const frame = journeyFrames(stats, false);
    const scales = [5, 6, 6.5, 7, 8].map(p => frame(p).scale);
    expect(Math.max(...scales)).toBeCloseTo(Math.min(...scales), 5);
    expect(frame(4.5).scale).toBeGreaterThan(scales[0]);
  });
  it('没有特殊传播时插图一律不可见', () => {
    expect(propShow(5, -1, 0)).toBe(0);
  });
  it('每种传播方式都有名称和一句话说明', () => {
    const codes: PropCode[] = ['MS', 'AS', 'ION', 'RS', 'AUR', 'AUE', 'ECH', 'IRL', 'INTERNET', 'BS', 'FAI', 'TEP', 'TR', 'RPT'];
    for (const code of codes) {
      const stats = sample();
      stats.props = [{ code, count: 1, firstDate: '20260101', firstCall: 'K1ABC' }];
      expect(spaceSteps(stats).unusualCount, code).toBe(1);
      for (const lang of ['zh', 'hk', 'en', 'ja'] as const) {
        expect(t(lang, 'journey.prop.' + code), lang + ' ' + code).not.toBe('journey.prop.' + code);
        expect(t(lang, 'journey.prop.' + code + '.line'), lang + ' ' + code).not.toBe('journey.prop.' + code + '.line');
      }
    }
  });
  it('旧缓存不显示月球章节', () => {
    const stats = sample();
    delete stats.emeCount;
    expect(spaceSteps(stats).moon).toBe(-1);
  });
  it('旧缓存不显示特殊传播章节', () => {
    const stats = sample();
    delete stats.props;
    expect(spaceSteps(stats).unusual).toBe(-1);
  });
  it('旧缓存里带着本版不再单独展示的代码时，直接滤掉而不是显示原始键名', () => {
    const stats = sample();
    stats.props = [{ code: 'MS' as never, count: 0, firstDate: '20260101', firstCall: 'K1ABC' }];
    expect(spaceSteps(stats).unusual).toBe(-1);
  });
  it('缺网格时不生成通联路线', () => {
    const stats = sample();
    stats.myGrid = '';
    stats.gridPoints = [];
    stats.odx = null;
    stats.odxList = [];
    expect(journeyFrames(stats, false)(4).arcs).toEqual([]);
  });
  it('最远通联使用当次发射网格，兼容漫游', () => {
    const stats = sample();
    stats.odx!.myGrid = 'PM95';
    const state = journeyFrames(stats, false)(4);
    expect(state.arcs.at(-1)?.from).toEqual([35.5, 139]);
  });
});

describe('ADIF 记录驱动太空章节', () => {
  it.each([
    ['', 0, 0, 0, 6],
    ['SAT', 1, 0, 0, 7],
    ['EME', 0, 1, 0, 7],
    ['SAT EME', 1, 1, 0, 9],
    // 一种特殊传播占两个停留点：开场 + 这种方式
    ['MS', 0, 0, 1, 8],
    ['SAT EME MS', 1, 1, 1, 11],
  ] as const)('从日志解析 %s', (modes, sat, eme, odd, count) => {
    const engine = new StatsEngine();
    const rows = modes.split(' ').map(mode =>
      '<CALL:5>K1ABC <QSO_DATE:8>20260101 <TIME_ON:6>120000 <BAND:2>2m <MODE:2>CW ' +
      '<GRIDSQUARE:4>FN31 <MY_GRIDSQUARE:4>OM89 ' +
      (mode ? '<PROP_MODE:' + mode.length + '>' + mode : '') + ' <EOR>\n');
    for (const raw of parseAdif(rows.join(''))) {
      const rec = toQsoRecord(raw);
      if (rec) engine.add(rec);
    }
    engine.finalizeGrids();
    const stats = engine.results()[0];
    expect(stats.satellites.count).toBe(sat);
    expect(stats.emeCount).toBe(eme);
    expect((stats.props ?? []).length).toBe(odd);
    expect(spaceSteps(stats).last + 1).toBe(count + 2);
    expect(stats.routeSample).toEqual([{ myGrid: 'OM89', grid: 'FN31' }]);
  });
});

describe('分享视频的时间轴', () => {
  it('十步时仍是 36 秒，每多一个停留点多 3.6 秒', () => {
    expect(reelDuration(9)).toBe(36);
    expect(reelDuration(15)).toBe(57.6);
  });
  it('每个停留点都有完整的阅读时间，并在自己的时间片里停稳', () => {
    const last = 15;
    for (let k = 0; k <= last; k++) {
      // 每个时间片的前 2/3 停在整数点上
      expect(stepAt(k * 3.6 + 1, last)).toBe(k);
    }
    // 最后一种方式（第 15 步）之后不再前进
    expect(stepAt(reelDuration(last) - 0.01, last)).toBe(last);
    expect(stepAt(reelDuration(last) + 5, last)).toBe(last);
  });
});

it('相邻章节的文字不重叠，停留时位置稳定，回滚时位移反向', () => {
  for (let i = 0; i <= 100; i++) {
    const d = i / 100;
    expect(chapterMotion(d).opacity * chapterMotion(d - 1).opacity).toBeCloseTo(0);
    expect(chapterMotion(d).y).toBeCloseTo(-chapterMotion(-d).y);
  }
  expect(chapterMotion(.1)).toEqual({ opacity: 1, y: 0 });
});

it('传播插画在停留点完整显示，两种方式切换时亮度平稳', () => {
  expect(propMotion(6, 5, 0)).toEqual({ alpha: 1, enter: 1, leave: 0 });
  for (let i = 0; i <= 100; i++) {
    const step = 6 + i / 100;
    expect(propMotion(step, 5, 0).alpha + propMotion(step, 5, 1).alpha).toBeCloseTo(1);
  }
});

it('网格方位从真北起算，跨日期变更线走短弧，缺失或同网格不伪造方位', () => {
  const base = { code: 'AS' as const, count: 1, firstDate: '20260101', firstCall: 'JA1AA' };
  const route = (myGrid: string, grid: string) => propRoute({ ...base, route: { myGrid, grid } });
  expect(route('OM89', 'OM99')?.bearing).toBeCloseTo(89.6, 0);
  expect(route('OM89', 'ON80')?.bearing).toBeCloseTo(0);
  expect(route('RJ90', 'AJ00')?.bearing).toBeCloseTo(90, 0);
  expect(route('OM89', 'JO42')?.bearing).toBeCloseTo(322, 0);
  expect(route('OM89', 'OM89')).toBeNull();
  expect(propRoute(base)).toBeNull();
  const stats = sample();
  stats.props = [{ ...base, route: { myGrid: 'OM89', grid: 'JO42' } }];
  const camera = journeyFrames(stats, false)(spaceSteps(stats).unusual + 1);
  const pair = propRoute(stats.props[0])!;
  const a = projectGrid(pair.a, camera), b = projectGrid(pair.b, camera);
  expect(Math.min(a.z, b.z)).toBeGreaterThan(0);
  expect(a.x).toBeGreaterThan(b.x);
  expect(propPose('AS', pair, camera, -.4).x).toBeGreaterThan(propPose('AS', pair, camera, .4).x);
});

it('反向滚过特殊传播章节后原先的电台标记大小保持一致', () => {
  const stats = sample();
  stats.props = [{ code: 'AS', count: 1, firstDate: '20260101', firstCall: 'JA1AA', route: { myGrid: 'OM89', grid: 'PM95' } }];
  const frame = journeyFrames(stats, false);
  const sizes = frame(3).markers.map(m => m.size);
  frame(6);
  frame(5.3);
  expect(frame(3).markers.map(m => m.size)).toEqual(sizes);
});

it('特殊传播转场拉远再推近，未定位章节单独为示意图留白', () => {
  const stats = sample();
  const prop = { count: 1, firstDate: '20260101', firstCall: 'TEST' };
  stats.props = [
    { ...prop, code: 'AS', route: { myGrid: 'OM89', grid: 'JO42' } },
    { ...prop, code: 'ECH', route: { myGrid: 'OM89', grid: 'QF56' } },
    { ...prop, code: 'IRL' },
  ];
  const f = journeyFrames(stats, true);
  const start = spaceSteps(stats).unusual + 1;
  expect(f(start + .5).scale).toBeLessThan(Math.min(f(start).scale, f(start + 1).scale));
  expect(f(start + 1).lift).toBe(0);
  expect(f(start + 1.5).lift).toBeCloseTo(.065);
  expect(f(start + 2).lift).toBeCloseTo(.13);
  const first = f(start + .32);
  f(start + 2);
  expect(f(start + .32)).toEqual(first);
});

it('飞机在地平线外的弧顶通过，两台留在可见球面上', () => {
  const stats = sample();
  stats.props = [{ code: 'AS', count: 1, firstDate: '20260101', firstCall: 'TEST', route: { myGrid: 'OM89', grid: 'JO42' } }];
  const camera = journeyFrames(stats, true)(spaceSteps(stats).unusual + 1);
  const pair = propRoute(stats.props[0])!;
  for (const point of [pair.a, pair.b]) expect(projectGrid(point, camera).z).toBeGreaterThan(0);
  const { x, y } = propPose('AS', pair, camera, 0);
  expect(Math.hypot(x, y)).toBeGreaterThan(.4 * camera.scale);
});

it('总里程、玫瑰图及后续章节按可用数据顺序排列，回滚复原', () => {
  const stats = sample();
  stats.satellites.count = 1;
  stats.travel = { km: 0, count: 1, bearings: Array(16).fill(0) };
  expect(spaceSteps(stats).satellite).toBe(5);
  stats.travel.km = 1234;
  expect(spaceSteps(stats).satellite).toBe(6);
  stats.travel.bearings[14] = 1;
  expect(spaceSteps(stats).satellite).toBe(7);
  const frame = journeyFrames(stats, true);
  const mileage = frame(5);
  expect(frame(6).scale).toBeLessThan(mileage.scale);
  frame(7);
  expect(frame(5)).toEqual(mileage);
});
