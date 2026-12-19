/**
 * Maidenhead 网格 ↔ 经纬度，以及 Haversine 大圆距离。
 * 支持 2 / 4 / 6 / 8 位网格；不合法输入返回 null。
 */

export interface LatLon {
  lat: number;
  lon: number;
}

/**
 * 网格转经纬度（取网格中心点）。
 * 例：`PM95` → 东京一带。
 */
export function gridToLatLon(grid: string): LatLon | null {
  if (!grid) return null;
  const g = grid.trim().toUpperCase();
  if (!/^[A-R]{2}(\d{2}([A-X]{2}(\d{2})?)?)?$/.test(g)) return null;

  // 经度起点 -180，纬度起点 -90
  let lon = (g.charCodeAt(0) - 65) * 20 - 180;
  let lat = (g.charCodeAt(1) - 65) * 10 - 90;
  let lonSize = 20;
  let latSize = 10;

  if (g.length >= 4) {
    lon += Number(g[2]) * 2;
    lat += Number(g[3]) * 1;
    lonSize = 2;
    latSize = 1;
  }
  if (g.length >= 6) {
    lon += (g.charCodeAt(4) - 65) * (2 / 24);
    lat += (g.charCodeAt(5) - 65) * (1 / 24);
    lonSize = 2 / 24;
    latSize = 1 / 24;
  }
  if (g.length >= 8) {
    lon += Number(g[6]) * (2 / 240);
    lat += Number(g[7]) * (1 / 240);
    lonSize = 2 / 240;
    latSize = 1 / 240;
  }

  return { lat: lat + latSize / 2, lon: lon + lonSize / 2 };
}

/**
 * 经纬度转网格（用于手动输入或缺少 MY_GRIDSQUARE 的场景）。
 * precision：4 = 标准网格，6 = 扩展网格（默认），8 = 极高精度。
 */
export function latLonToGrid(lat: number, lon: number, precision: 4 | 6 | 8 = 6): string {
  const A = 'A'.charCodeAt(0);
  // 夹到合法范围，避免极点在取整时溢出
  const adjLon = Math.min(359.999999, Math.max(0, lon + 180));
  const adjLat = Math.min(179.999999, Math.max(0, lat + 90));

  const field =
    String.fromCharCode(A + Math.floor(adjLon / 20)) + String.fromCharCode(A + Math.floor(adjLat / 10));
  const square = String(Math.floor((adjLon % 20) / 2)) + String(Math.floor((adjLat % 10) / 1));
  const subsquare =
    String.fromCharCode(A + Math.floor((adjLon % 2) / (2 / 24))) +
    String.fromCharCode(A + Math.floor((adjLat % 1) / (1 / 24)));
  const ext =
    String(Math.floor(((adjLon % 2) % (2 / 24)) / (2 / 240))) +
    String(Math.floor(((adjLat % 1) % (1 / 24)) / (1 / 240)));

  const base = `${field}${square}${subsquare}`.toUpperCase();
  return precision >= 8 ? `${base}${ext}` : precision === 4 ? base.slice(0, 4) : base;
}

export const EARTH_RADIUS_KM = 6371.0088;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Haversine 大圆距离（公里） */
export function haversineKm(a: LatLon, b: LatLon): number {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 两个网格之间的距离（公里）；任一网格无效时返回 null */
export function gridDistanceKm(a: string, b: string): number | null {
  const pa = gridToLatLon(a);
  const pb = gridToLatLon(b);
  if (!pa || !pb) return null;
  return haversineKm(pa, pb);
}

/** 方位角（度，正北为 0） */
export function bearingDeg(from: LatLon, to: LatLon): number {
  const φ1 = toRad(from.lat);
  const φ2 = toRad(to.lat);
  const Δλ = toRad(to.lon - from.lon);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  // 归一化到 [0, 360)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
