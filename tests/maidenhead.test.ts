import { describe, expect, it } from 'vitest';
import { bearingDeg, gridDistanceKm, gridToLatLon, latLonToGrid } from '../src/lib/maidenhead';

describe('Maidenhead 网格', () => {
  it('解析 4 位与 6 位网格', () => {
    const om89 = gridToLatLon('OM89')!;
    expect(om89.lat).toBeGreaterThan(38);
    expect(om89.lat).toBeLessThan(42);
    expect(om89.lon).toBeGreaterThan(114);
    expect(om89.lon).toBeLessThan(118);

    const gg66 = gridToLatLon('GG66')!;
    expect(gg66.lat).toBeCloseTo(-23.5, 0);
    // GG66 覆盖 -48..-46，中心 -47
    expect(gg66.lon).toBeCloseTo(-47, 0);
  });

  it('非法网格返回 null', () => {
    expect(gridToLatLon('')).toBeNull();
    expect(gridToLatLon('ZZ99')).toBeNull();
    expect(gridToLatLon('OM8')).toBeNull();
  });

  it('北京 → 圣保罗 距离约 17,000+ km', () => {
    const km = gridDistanceKm('OM89', 'GG66')!;
    expect(km).toBeGreaterThan(16000);
    expect(km).toBeLessThan(18500);
  });

  it('同网格距离为 0', () => {
    expect(gridDistanceKm('OM89', 'OM89')).toBeCloseTo(0, 5);
  });

  it('经纬度转网格可往返', () => {
    const grid = latLonToGrid(39.9, 116.4);
    expect(grid.slice(0, 4)).toBe('OM89');
    const back = gridToLatLon(grid)!;
    expect(Math.abs(back.lat - 39.9)).toBeLessThan(1.5);
    expect(Math.abs(back.lon - 116.4)).toBeLessThan(1.5);

    const four = latLonToGrid(39.9, 116.4, 4);
    expect(four).toBe('OM89');
  });

  it('方位角朝东约 90 度', () => {
    const b = bearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: 10 });
    expect(Math.round(b)).toBe(90);
  });
});
