import { describe, expect, it } from 'vitest';
import { StatsEngine } from '../src/lib/stats';
import { toQsoRecord, parseAdif } from '../src/lib/adif';
import { journeyFrames, spaceSteps } from '../src/lib/journey';

function sample() {
  const engine = new StatsEngine();
  for (const raw of parseAdif('<CALL:5>K1ABC <QSO_DATE:8>20260101 <TIME_ON:6>120000 <BAND:3>20m <MODE:3>FT8 <GRIDSQUARE:4>FN31 <MY_GRIDSQUARE:4>OM89 <EOR>')) {
    const rec = toQsoRecord(raw);
    if (rec) engine.add(rec);
  }
  engine.finalizeGrids();
  return engine.results()[0];
}

describe('滚动回顾', () => {
  it.each([
    [0, 0, -1, -1, 5], [1, 0, 5, -1, 6], [0, 1, -1, 5, 6], [1, 1, 5, 6, 7],
  ])('卫星 %s / EME %s 对应章节', (sat, eme, satellite, moon, last) => {
    const stats = sample();
    stats.satellites.count = sat;
    stats.emeCount = eme;
    expect(spaceSteps(stats)).toEqual({ satellite, moon, last });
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
    expect(spaceSteps(stats)).toEqual({ satellite: -1, moon: -1, last: 6 });
    stats.satellites.count = 1;
    stats.emeCount = 1;
    expect(spaceSteps(stats)).toEqual({ satellite: 5, moon: 6, last: 8 });
  });
  it('旧缓存不显示月球章节', () => {
    const stats = sample();
    delete stats.emeCount;
    expect(spaceSteps(stats).moon).toBe(-1);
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
    ['', 0, 0, 6],
    ['SAT', 1, 0, 7],
    ['EME', 0, 1, 7],
    ['SAT EME', 1, 1, 9],
  ] as const)('从日志解析 %s', (modes, sat, eme, count) => {
    const engine = new StatsEngine();
    const rows = modes.split(' ').map(mode =>
      '<CALL:5>K1ABC <QSO_DATE:8>20260101 <TIME_ON:6>120000 <BAND:2>2m <MODE:2>CW ' +
      '<GRIDSQUARE:4>FN31 <MY_GRIDSQUARE:4>OM89 ' +
      (mode ? '<PROP_MODE:3>' + mode : '') + ' <EOR>\n');
    for (const raw of parseAdif(rows.join(''))) {
      const rec = toQsoRecord(raw);
      if (rec) engine.add(rec);
    }
    engine.finalizeGrids();
    const stats = engine.results()[0];
    expect(stats.satellites.count).toBe(sat);
    expect(stats.emeCount).toBe(eme);
    expect(spaceSteps(stats).last + 1).toBe(count);
    expect(stats.routeSample).toEqual(modes ? [] : [{ myGrid: 'OM89', grid: 'FN31' }]);
  });
});
