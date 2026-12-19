import { describe, expect, it } from 'vitest';
import { parseAdif, toQsoRecord } from '../src/lib/adif';
import { StatsEngine, localHour } from '../src/lib/stats';
import { computeBadges } from '../src/lib/badges';
import type { ParseResult } from '../src/lib/types';

/** 造一条最简 ADIF 记录 */
function rec(fields: Record<string, string | number>): string {
  return (
    Object.entries(fields)
      .map(([k, v]) => `<${k}:${String(v).length}>${v}`)
      .join(' ') + ' <EOR>\r\n'
  );
}

function build(...lines: string[]): ParseResult {
  const engine = new StatsEngine({ tzOffsetHours: 8 });
  for (const raw of parseAdif(lines.join(''))) {
    const r = toQsoRecord(raw);
    if (r) engine.add(r);
  }
  engine.finalizeGrids();
  const years = engine.results();
  return {
    years,
    primaryYear: years[0].year,
    records: years.reduce((s, y) => s + y.qsoTotal, 0),
    bytes: 0,
    elapsedMs: 1,
    skipped: 0,
    stations: [],
  };
}

describe('年度聚合', () => {
  it('统计 QSO / QSL / 确认率 / DXCC / 大洲', () => {
    const result = build(
      rec({ CALL: 'PY2AA', QSO_DATE: '20260914', TIME_ON: '235959', BAND: '20m', MODE: 'CW', GRIDSQUARE: 'GG66', MY_GRIDSQUARE: 'OM89', DXCC: 108, CONT: 'SA', COUNTRY: 'Brazil', LOTW_QSL_RCVD: 'Y', LOTW_QSLRDATE: '20260920' }),
      rec({ CALL: 'K1ABC', QSO_DATE: '20260101', TIME_ON: '000500', BAND: '40m', MODE: 'FT8', GRIDSQUARE: 'FN31', MY_GRIDSQUARE: 'OM89', DXCC: 291, CONT: 'NA', COUNTRY: 'United States' }),
      rec({ CALL: 'DL1AA', QSO_DATE: '20260201', TIME_ON: '120000', BAND: '15m', MODE: 'SSB', GRIDSQUARE: 'JO31', MY_GRIDSQUARE: 'OM89', DXCC: 230, CONT: 'EU', COUNTRY: 'Germany', LOTW_QSL_RCVD: 'Y', LOTW_QSLRDATE: '20260211' }),
    );

    const y = result.years[0];
    expect(y.year).toBe(2026);
    expect(y.qsoTotal).toBe(3);
    expect(y.qslTotal).toBe(2);
    expect(y.qslRate).toBeCloseTo(66.67, 1);
    expect(y.dxccCount).toBe(3);
    expect(y.dxccConfirmed).toBe(2);
    expect(y.continents.sort()).toEqual(['EU', 'NA', 'SA']);
    expect(y.activeDays).toBe(3);
    expect(y.bands[0].band).toBe('20m');
    expect(y.modes.map((m) => m.label)).toContain('FT8 / FT4');
    expect(y.fastQsl?.call).toBe('PY2AA');
    expect(y.fastQsl?.days).toBe(6);
  });

  it('同一实体不同记录只算一个 DXCC', () => {
    const base = { QSO_DATE: '20260301', BAND: '20m', MODE: 'FT8', MY_GRIDSQUARE: 'OM89' };
    const result = build(
      rec({ ...base, CALL: 'JA1AA', DXCC: 339, COUNTRY: 'Japan' }),
      rec({ ...base, CALL: 'JA2BB', DXCC: 339, COUNTRY: 'Japan' }),
      rec({ ...base, CALL: 'JA3CC', DXCC: 339, COUNTRY: 'Japan' }),
    );
    expect(result.years[0].dxccCount).toBe(1);
    expect(result.years[0].qsoTotal).toBe(3);
  });

  it('ODX 取最大大圆距离', () => {
    const result = build(
      rec({ CALL: 'PY2AA', QSO_DATE: '20260501', TIME_ON: '120000', BAND: '20m', MODE: 'CW', GRIDSQUARE: 'GG66', MY_GRIDSQUARE: 'OM89' }),
      rec({ CALL: 'JA1AA', QSO_DATE: '20260502', TIME_ON: '120000', BAND: '20m', MODE: 'CW', GRIDSQUARE: 'PM95', MY_GRIDSQUARE: 'OM89' }),
    );
    expect(result.years[0].odx?.call).toBe('PY2AA');
    expect(result.years[0].odx!.distanceKm).toBeGreaterThan(16000);
  });

  it('MY_GRIDSQUARE 只出现在文件尾部时也能补算 ODX', () => {
    const result = build(
      rec({ CALL: 'PY2AA', QSO_DATE: '20260501', TIME_ON: '120000', BAND: '20m', MODE: 'CW', GRIDSQUARE: 'GG66' }),
      rec({ CALL: 'JA1AA', QSO_DATE: '20260502', TIME_ON: '120000', BAND: '20m', MODE: 'CW', GRIDSQUARE: 'PM95', MY_GRIDSQUARE: 'OM89' }),
    );
    expect(result.years[0].odx?.call).toBe('PY2AA');
    expect(result.years[0].odx?.myGrid).toBe('OM89');
  });

  it('地图点位：按次数降序、有经纬度、并丢掉极区', () => {
    // OM89 北京附近出现两次，GG66 巴西一次；AA00 落在极区，不该出现在地图上
    const result = build(
      rec({ CALL: 'JA1AA', QSO_DATE: '20260501', TIME_ON: '120000', BAND: '20m', MODE: 'CW', GRIDSQUARE: 'OM89', MY_GRIDSQUARE: 'OM89' }),
      rec({ CALL: 'JA2BB', QSO_DATE: '20260502', TIME_ON: '120000', BAND: '20m', MODE: 'CW', GRIDSQUARE: 'OM89', MY_GRIDSQUARE: 'OM89' }),
      rec({ CALL: 'PY2AA', QSO_DATE: '20260503', TIME_ON: '120000', BAND: '20m', MODE: 'CW', GRIDSQUARE: 'GG66', MY_GRIDSQUARE: 'OM89' }),
      rec({ CALL: 'JW1AA', QSO_DATE: '20260504', TIME_ON: '120000', BAND: '20m', MODE: 'CW', GRIDSQUARE: 'AA00', MY_GRIDSQUARE: 'OM89' }),
    );
    const pts = result.years[0].gridPoints;
    expect(pts.map((p) => p.grid)).toEqual(['OM89', 'GG66']);
    expect(pts[0].count).toBe(2);
    expect(pts[0].lat).toBeGreaterThan(35);
    expect(pts[1].lon).toBeLessThan(-40);
    // 输出的纬度都该在可画的范围内
    for (const p of pts) expect(Math.abs(p.lat)).toBeLessThanOrEqual(80);
  });

  it('深夜时段按本地时区换算', () => {
    // UTC 14:30 → UTC+8 = 22:30 本地 → 深夜
    expect(localHour('143000', 8)).toBeCloseTo(22.5, 2);
    // UTC 20:00 → 本地 04:00
    expect(localHour('200000', 8)).toBeCloseTo(4, 2);
    // UTC 02:00 → 本地 10:00
    expect(localHour('020000', 8)).toBeCloseTo(10, 2);

    const result = build(
      rec({ CALL: 'JA1AA', QSO_DATE: '20260401', TIME_ON: '143000', BAND: '20m', MODE: 'CW' }),
      rec({ CALL: 'JA2BB', QSO_DATE: '20260402', TIME_ON: '020000', BAND: '20m', MODE: 'CW' }),
    );
    expect(result.years[0].night.count).toBe(1);
    expect(result.years[0].night.share).toBeCloseTo(50, 0);
  });

  it('年度老友必须是重复通联：只见过一次时留空', () => {
    const base = { QSO_DATE: '20260401', BAND: '20m', MODE: 'CW', MY_GRIDSQUARE: 'OM89' };
    const once = build(
      rec({ ...base, CALL: 'JA1AA' }),
      rec({ ...base, CALL: 'JA2BB' }),
    ).years[0];
    expect(once.buddy).toBeNull();

    const twice = build(
      rec({ ...base, CALL: 'JA1AA' }),
      rec({ ...base, CALL: 'JA1AA', QSO_DATE: '20260601' }),
      rec({ ...base, CALL: 'JA2BB' }),
    ).years[0];
    expect(twice.buddy).toEqual({ call: 'JA1AA', count: 2, days: 2 });
  });

  it('常用卫星按年计数，按次数降序，同次数按名称排序', () => {
    const base = { CALL: 'JA1AA', QSO_DATE: '20260601', BAND: '2m', MODE: 'FM' };
    const result = build(
      rec({ ...base, PROP_MODE: 'SAT', SAT_NAME: 'RS-44' }),
      rec({ ...base, PROP_MODE: 'SAT', SAT_NAME: 'SO-50' }),
      rec({ ...base, SAT_NAME: ' so-50 ' }),
      rec({ ...base, SAT_NAME: 'AO-91' }),
      rec({ ...base, PROP_MODE: 'sat', SAT_NAME: '  ' }),
      rec({ ...base, PROP_MODE: 'TR' }),
      rec({ ...base, QSO_DATE: '20250601', SAT_NAME: 'RS-44' }),
      rec({ ...base, QSO_DATE: '20240601' }),
    );
    expect(result.years[0].satellites).toEqual({
      count: 5,
      names: ['AO-91', 'RS-44', 'SO-50'],
      byName: [
        { name: 'SO-50', count: 2 },
        { name: 'AO-91', count: 1 },
        { name: 'RS-44', count: 1 },
      ],
    });
    expect(result.years[1].satellites).toEqual({
      count: 1,
      names: ['RS-44'],
      byName: [{ name: 'RS-44', count: 1 }],
    });
    expect(result.years[2].satellites).toEqual({ count: 0, names: [], byName: [] });
  });

  it('按年区分月球反射和卫星通联，并把空间站的不同写法合并为 ISS', () => {
    const base = { CALL: 'JA1AA', QSO_DATE: '20260601', BAND: '2m', MODE: 'FM' };
    const { years: [current, moonOnly, terrestrial] } = build(
      rec({ ...base, PROP_MODE: ' eme ', SAT_NAME: 'SO-50' }), // 传播方式明确时，不把同一条记录算成卫星
      rec({ ...base, PROP_MODE: 'SAT', SAT_NAME: ' iss ' }),
      rec({ ...base, SAT_NAME: 'ARISS' }),
      rec({ ...base, SAT_NAME: 'International Space Station' }),
      rec({ ...base, SAT_NAME: 'RS-44' }),
      rec({ ...base, PROP_MODE: 'SAT' }),
      rec({ ...base, QSO_DATE: '20250601', PROP_MODE: 'EME' }),
      rec({ ...base, QSO_DATE: '20240601', CALL: 'RS0ISS', COMMENT: 'ISS EME' }),
    );

    expect(current.emeCount).toBe(1);
    expect(current.satellites).toEqual({
      count: 5,
      names: ['ISS', 'RS-44'],
      byName: [{ name: 'ISS', count: 3 }, { name: 'RS-44', count: 1 }],
    });
    expect(moonOnly.emeCount).toBe(1);
    expect(moonOnly.satellites.count).toBe(0);
    expect(terrestrial.emeCount).toBe(0);
    expect(terrestrial.satellites.count).toBe(0);
  });

  it('特殊传播按年计数，记录次数与当年度第一次的日期和对方呼号', () => {
    const base = { QSO_DATE: '20260601', TIME_ON: '120000', BAND: '2m', MODE: 'CW', MY_GRIDSQUARE: 'OM89' };
    const { years: [y] } = build(
      rec({ ...base, CALL: 'JA1AA', PROP_MODE: 'MS' }),
      rec({ ...base, CALL: 'JA2BB', PROP_MODE: ' ms ', QSO_DATE: '20260301' }),
      rec({ ...base, CALL: 'JA3CC', PROP_MODE: 'AS', QSO_DATE: '20260105' }),
      rec({ ...base, CALL: 'JA4DD', PROP_MODE: 'ECH' }),
      rec({ ...base, CALL: 'JA5EE', PROP_MODE: 'ECH', QSO_DATE: '20260105' }),
      rec({ ...base, CALL: 'JA6FF', PROP_MODE: 'AS' }),
      rec({ ...base, CALL: 'JA7GG', PROP_MODE: 'SAT' }),
      rec({ ...base, CALL: 'JA8HH', PROP_MODE: 'XYZ' }),
      rec({ ...base, CALL: 'JA9II', PROP_MODE: 'ES' }),
    );
    // 排序：次数相同按「罕见程度」固定顺序（流星余迹排在最前），与出现顺序无关
    expect(y.props).toEqual([
      { code: 'MS', count: 2, firstDate: '20260301', firstCall: 'JA2BB' },
      { code: 'AS', count: 2, firstDate: '20260105', firstCall: 'JA3CC' },
      { code: 'ECH', count: 2, firstDate: '20260105', firstCall: 'JA5EE' },
    ]);
    // 不认识的代码与常规方式（偶发 E 层）忽略；卫星与月面反射不进入这张表
    expect(y.satellites.count).toBe(1);
    expect(y.qsoTotal).toBe(9);
    expect(y.props?.some(p => p.code === 'XYZ' as never)).toBe(false);
    // 跨年：各年各自保留「第一次」
    const { years: [cur, prev] } = build(
      rec({ ...base, CALL: 'JA1AA', PROP_MODE: 'MS', QSO_DATE: '20260201' }),
      rec({ ...base, CALL: 'JA2BB', PROP_MODE: 'MS', QSO_DATE: '20250701' }),
    );
    expect(cur.props).toEqual([{ code: 'MS', count: 1, firstDate: '20260201', firstCall: 'JA1AA' }]);
    expect(prev.props).toEqual([{ code: 'MS', count: 1, firstDate: '20250701', firstCall: 'JA2BB' }]);
  });
});

describe('称号引擎', () => {
  it('卫星通联优先成为主称号', () => {
    const result = build(
      ...Array.from({ length: 12 }, (_, i) =>
        rec({
          CALL: `JA${i}XAA`,
          QSO_DATE: `2026060${(i % 9) + 1}`,
          TIME_ON: '120000',
          BAND: '2m',
          MODE: 'FM',
          PROP_MODE: 'SAT',
          SAT_NAME: i % 2 ? 'SO-50' : 'RS-44',
          DXCC: 339,
        }),
      ),
    );
    const badges = computeBadges(result.years[0]);
    expect(badges.main.id).toBe('sat');
    expect(badges.subs.length).toBe(3);
  });

  it('无卫星但有 CW 时不会错报卫星', () => {
    const result = build(
      ...Array.from({ length: 40 }, (_, i) =>
        rec({
          CALL: `DL${i}AA`,
          QSO_DATE: `2026060${(i % 9) + 1}`,
          TIME_ON: '120000',
          BAND: '20m',
          MODE: 'CW',
          APP_LOTW_MODEGROUP: 'CW',
          DXCC: 230,
        }),
      ),
    );
    const badges = computeBadges(result.years[0]);
    expect(badges.main.id).not.toBe('sat');
    expect(badges.all.map((b) => b.id)).toContain('cw');
  });

  it('只有传播模式而没有卫星名称时不猜测卫星数量', () => {
    const result = build(rec({ CALL: 'JA1AA', QSO_DATE: '20260601', BAND: '2m', MODE: 'FM', PROP_MODE: 'SAT' }));
    expect(result.years[0].satellites).toEqual({ count: 1, names: [], byName: [] });
    expect(computeBadges(result.years[0]).all.find((b) => b.id === 'sat')?.short).toBe('1 次卫星通联');
  });

  it('全部称号数量有上限且 subs 恰好 3 个', () => {
    const result = build(
      rec({ CALL: 'JA1AA', QSO_DATE: '20260401', TIME_ON: '143000', BAND: '20m', MODE: 'CW' }),
    );
    const badges = computeBadges(result.years[0]);
    expect(badges.subs).toHaveLength(3);
    expect(badges.all.length).toBeGreaterThanOrEqual(1);
  });

  it('换过 QTH：只取出现最多的网格，不再列出全部出发点', () => {
    const base = { QSO_DATE: '20260501', TIME_ON: '120000', BAND: '20m', MODE: 'CW' };
    const result = build(
      rec({ ...base, CALL: 'JA1AA', GRIDSQUARE: 'PM95', MY_GRIDSQUARE: 'OM89' }),
      rec({ ...base, QSO_DATE: '20260502', CALL: 'JA2BB', GRIDSQUARE: 'PM95', MY_GRIDSQUARE: 'OM89' }),
      rec({ ...base, QSO_DATE: '20260601', CALL: 'JA3CC', GRIDSQUARE: 'PM95', MY_GRIDSQUARE: 'PM95' }),
      rec({ ...base, QSO_DATE: '20260701', CALL: 'JA4DD', GRIDSQUARE: 'PM95', MY_GRIDSQUARE: 'QM07' }),
    );
    const y = result.years[0];
    expect(y.myGrid).toBe('OM89');
    expect(y).not.toHaveProperty('myGrids');
    expect(y).not.toHaveProperty('myGridTotal');
  });
});

describe('咕咕咕', () => {
  const year = build(rec({ CALL: 'JA1AA', QSO_DATE: '20260401', TIME_ON: '143000', BAND: '20m', MODE: 'CW' })).years[0];
  it.each([[1, 1], [30, 7], [10, 3]])('%i 次通联、%i 天活跃时成为主称号', (qsoTotal, activeDays) => {
    const result = computeBadges({ ...year, qsoTotal, activeDays });
    expect(result.main).toMatchObject({ id: 'coo', title: '咕咕咕', icon: '🐦' });
    expect(result.main.short).toBe(`活跃 ${activeDays} 天，${qsoTotal} 次通联`);
  });
  it.each([[31, 1], [8, 8], [0, 0], [100, 20]])('%i 次通联、%i 天时不出现', (qsoTotal, activeDays) => {
    expect(computeBadges({ ...year, qsoTotal, activeDays }).all.some(b => b.id === 'coo')).toBe(false);
  });
});

describe('详细报表与通联日期', () => {
  const base = { CALL: 'N0TEST', QSO_DATE: '20260102', TIME_ON: '163000', MODE: 'CW', BAND: '20m' };
  it('只按有效编号去重，缺失、零值、格式错误都不按前缀或国家猜测', () => {
    const [y] = build(
      rec({ ...base, DXCC: '029', QSL_RCVD: 'Y' }),
      rec({ ...base, CALL: 'W1TEST', DXCC: 29 }),
      rec({ ...base, COUNTRY: 'Test' }),
      rec({ ...base, DXCC: 0, QSL_RCVD: 'Y' }),
      rec({ ...base, DXCC: '29x' }),
    ).years;
    expect(y).toMatchObject({ dxccCount: 1, dxccConfirmed: 1, dxccMissing: 3, qslTotal: 2 });
  });
  it('周五跨到周六，跨年和月份使用同一时区', () => {
    const [y] = build(rec(base), rec({ ...base, QSO_DATE: '20251231' })).years;
    expect(y.year).toBe(2026);
    expect(y.dailyCounts).toEqual({ 20260103: 1, 20260101: 1 });
    expect(y.weekendShare).toBe(50);
    expect(y.night.peakHour).toBe(0);
  });
  it('VUCC 多网格不会重复计算 QSO，太空通联不参与地面 ODX', () => {
    const [y] = build(
      rec({ ...base, MY_VUCC_GRIDS: 'OM89,OM88', VUCC_GRIDS: 'PM95,PM96,PM96' }),
      rec({ ...base, PROP_MODE: 'EME', MY_GRIDSQUARE: 'OM89', GRIDSQUARE: 'GG66' }),
      rec({ ...base, SAT_NAME: 'TEST', MY_GRIDSQUARE: 'OM89', GRIDSQUARE: 'FN31' }),
    ).years;
    expect(y.grids.count).toBe(4);
    expect(y.qsoTotal).toBe(3);
    expect(y.odxList).toHaveLength(3);
    expect(y.odx).toMatchObject({ kind: 'eme', grid: 'GG66' });
    expect(y.odxByKind.satellite).toMatchObject({ grid: 'FN31', satName: 'TEST' });
    expect(y.odxByKind.eme).toEqual(y.odx);
    expect(y.odxByKind.ground).toMatchObject({ grid: 'PM95', myGrid: 'OM89' });
  });
  it('不把缺失时间算成午夜，拒绝不合法的日期和时间', () => {
    expect(toQsoRecord({ call: 'K1TEST', date: '20260229' })).toBeNull();
    expect(toQsoRecord({ call: 'K1TEST', date: '20260301', timeOn: '2560' })).toBeNull();
    expect(build(rec({ ...base, TIME_ON: '' })).years[0].night.peakHourCount).toBe(0);
  });
});

describe('大洲归属', () => {
  const base = { CALL: 'N0TEST', QSO_DATE: '20260102', TIME_ON: '123000' };
  it('LoTW 缺少 CONT 时，对方 DXCC 映射到大洲并去重', () => {
    const [y] = build(...[318, 339, 291, 230, 108, 474, 150].map(DXCC => rec({ ...base, DXCC }))).years;
    expect(y.continents).toEqual(['AF', 'AS', 'EU', 'NA', 'OC', 'SA']);
  });
  it('优先使用有效的对方 CONT，忽略本站字段、未知编号和无效大洲代码', () => {
    const [y] = build(rec({ ...base, CONT: 'eu', DXCC: 318 }), rec({ ...base, MY_DXCC: 291, CONT: 'XX', DXCC: 999 })).years;
    expect(y.continents).toEqual(['EU']);
    expect(build(rec(base)).years[0].continents).toEqual([]);
  });
});

describe('年度地表距离与分类最远通联', () => {
  const base = { CALL: 'N0TEST', QSO_DATE: '20260201', MY_GRIDSQUARE: 'OM89', GRIDSQUARE: 'PM95' };
  it('卫星记录有网格而地面记录缺少网格时保留卫星距离，不产生空分类', () => {
    const [y] = build(rec({ ...base, PROP_MODE: 'SAT' }), rec({ ...base, GRIDSQUARE: '' })).years;
    expect(y.odx?.kind).toBe('satellite');
    expect(y.odx?.distanceKm).toBeGreaterThan(1000);
    expect(y.odxByKind).toEqual({ satellite: y.odx });
  });
  it('延迟补算保留卫星名称，月反优先于错误的卫星名称', () => {
    const [y] = build(rec({ ...base, MY_GRIDSQUARE: '', SAT_NAME: 'RS-44' }),
      rec({ ...base, PROP_MODE: 'EME', SAT_NAME: 'TEST', GRIDSQUARE: 'FN31' })).years;
    expect(y.odxByKind.satellite).toMatchObject({ satName: 'RS-44', inferredHome: true });
    expect(y.odxByKind.eme).toMatchObject({ kind: 'eme', inferredHome: false });
    expect(y.odxByKind.eme?.satName).toBeUndefined();
  });
  it('网格缺失时不编造距离', () => {
    const [y] = build(rec({ ...base, MY_GRIDSQUARE: '', PROP_MODE: 'EME' })).years;
    expect(y.odx).toBeNull();
    expect(y.odxByKind).toEqual({});
  });
  it('超过五千条后的最远通联仍进入榜首', () => {
    const [y] = build(rec(base).repeat(5001),rec({ ...base, GRIDSQUARE: 'GG66', SAT_NAME: 'TEST' })).years;
    expect(y.odxList).toHaveLength(12);
    expect(y.odxList[0]).toEqual(y.odx);
    expect(y.odx?.kind).toBe('satellite');
    expect(y.odxByKind.ground?.grid).toBe('PM95');
  });
});

describe('LoTW 对方实体与本站实体', () => {
  const base = { CALL: 'BA1TEST', QSO_DATE: '20250301', MY_DXCC: 318, BAND: '20M', MODE: 'CW' };

  it('同属中国的对方计入一次，未提供对方编号的通联单列', () => {
    const [y] = build(rec({ ...base, DXCC: 318, QSL_RCVD: 'Y' }).repeat(4),
      rec({ ...base, QSL_RCVD: 'N' }).repeat(3)).years;
    expect(y).toMatchObject({ qsoTotal: 7, qslTotal: 4, dxccCount: 1, dxccList: ['#318'], dxccConfirmed: 1, dxccMissing: 3 });
  });

  it('217 条只有本站 DXCC 的记录不展示零实体战绩', async () => {
    const [y] = build(rec({ ...base, QSL_RCVD: 'N' }).repeat(217)).years;
    expect(y).toMatchObject({ qsoTotal: 217, dxccCount: 0, dxccConfirmed: 0, dxccMissing: 217 });
    const { buildHighlights, buildCovers, buildChapters } = await import('../src/components/Story');
    expect(buildHighlights(y, y.dxccConfirmed).some(h => h.id === 'dxcc')).toBe(false);
    expect(buildCovers(y, computeBadges(y)).some(c => c.id === 'dxcc')).toBe(false);
    expect(buildChapters(y)[1].metric).toBe('0 QSL');
  });
});

it('特殊传播在同一天按 UTC 排序，仅保留首次 QSO 自己的双方网格', () => {
  const base = { QSO_DATE: '20260601', BAND: '2m', MODE: 'CW', PROP_MODE: 'AS', MY_GRIDSQUARE: 'OM89' };
  const late = rec({ ...base, CALL: 'DL1AA', TIME_ON: '083000', GRIDSQUARE: 'JO42' });
  const early = rec({ ...base, CALL: 'JA1AA', TIME_ON: '013000', GRIDSQUARE: 'PM95' });
  expect(build(late, early).years[0].props?.[0]).toMatchObject({
    firstCall: 'JA1AA', count: 2, route: { myGrid: 'OM89', grid: 'PM95' },
  });
  const missing = rec({ ...base, CALL: 'JA3AA', TIME_ON: '010000' });
  expect(build(late, missing).years[0].props?.[0].route).toBeUndefined();
});

describe('年度地表里程与初始方位', () => {
  const base = { CALL: 'JA1AA', QSO_DATE: '20260115', MY_GRIDSQUARE: 'OM89', GRIDSQUARE: 'ON80' };
  it('同一对网格重复通联按次累加，卫星和月反仅计算地表距离，缺失网格不推断', () => {
    const [y] = build(rec(base), rec({ ...base, PROP_MODE: 'SAT' }), rec({ ...base, PROP_MODE: 'EME' }),
      rec({ ...base, MY_GRIDSQUARE: '' }), rec({ ...base, GRIDSQUARE: '' })).years;
    expect(y.travel?.count).toBe(3);
    expect(y.travel?.km).toBeCloseTo(333.58524, 4);
    expect(y.travel?.bearings[0]).toBe(3);
  });
  it('六位 VUCC 多网格只计一条，同网格不产生方位', () => {
    const [y] = build(rec({ ...base, MY_GRIDSQUARE: '', MY_VUCC_GRIDS: 'OM89AA,OM89AB',
      GRIDSQUARE: '', VUCC_GRIDS: 'PM95AA,PM95AB' }), rec({ ...base, GRIDSQUARE: 'OM89' })).years;
    expect(y.travel?.count).toBe(2);
    expect(y.travel?.bearings.reduce((a,b) => a+b,0)).toBe(1);
    expect(Math.round(y.travel!.km)).toBe(y.odx?.distanceKm);
  });
});
