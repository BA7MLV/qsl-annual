import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseAdif, toQsoRecord } from '../src/lib/adif';
import { StatsEngine } from '../src/lib/stats';
import { DEMO_PREVIEW } from '../src/lib/demoPreview';

/**
 * 首屏那块「演示数据」预览是写死的三个数。写死是为了首屏不必为三个数字
 * 拉 670 KB 的 ADIF 再跑一遍 Worker；这里负责保证它没跟演示日志走散。
 */
describe('首屏演示预览', () => {
  it('三个数与 demo.adi 的实际统计一致', () => {
    const path = fileURLToPath(new URL('../public/demo/demo.adi', import.meta.url));
    const engine = new StatsEngine({ tzOffsetHours: 8 });
    for (const raw of parseAdif(readFileSync(path, 'utf8'))) {
      const rec = toQsoRecord(raw);
      if (rec) engine.add(rec);
    }
    engine.finalizeGrids();
    const year = engine.results()[0];

    expect(year.buddy).toEqual({ call: 'JA1QRF', count: 12, days: 12 });
    expect({
      grids: year.grids.count,
      days: year.activeDays,
      dxcc: year.dxccCount,
    }).toEqual(DEMO_PREVIEW);
  });
});
