/**
 * 球面上的两个小计算：初始转角、两点间的大圆夹角。
 * 与 cobe 的坐标约定绑在一起，所以单独放一处，地图和落地页的球共用。
 */

export interface LatLon {
  lat: number;
  lon: number;
}

/**
 * 初始转角：把「我的网格」放到球面正中偏右。
 *
 * cobe 的球面点在转到镜头前时的深度是 sin(φ − α)，α 由点自身的经纬度决定，
 * 所以让 α 落在 φ 上就是把该点转到正中。
 * 再偏 0.35 rad：我的网格稍微离开正中，不在几何中心上也一眼能找到。
 */
export function initialPhi(home: LatLon | null): number {
  if (!home) return 2.4;
  const lat = (home.lat * Math.PI) / 180;
  const lon = (home.lon * Math.PI) / 180 - Math.PI;
  const x = -Math.cos(lat) * Math.sin(lon);
  const z = Math.cos(lat) * Math.cos(lon);
  return Math.atan2(z, -x) - 0.35;
}

/** 两个球面点之间的大圆夹角（度）。用来判断一条弧线会不会在球缘外侧折出刺。 */
export function angleDeg(a: LatLon, b: LatLon): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const p1 = toRad(a.lat);
  const p2 = toRad(b.lat);
  const dl = toRad(b.lon - a.lon);
  const cos = Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}
