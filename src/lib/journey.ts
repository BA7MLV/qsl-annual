import type { Arc, Marker } from 'cobe';
import { bearingDeg, gridToLatLon, type LatLon } from './maidenhead';
import { angleDeg } from './globeGeo';
import type { PropCode, PropStat, YearStats } from './types';

const rad = Math.PI / 180;
const gold: [number, number, number] = [1, .72, .32];
const coord = (p: LatLon): [number, number] => [p.lat, p.lon];
export function ease(x: number) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

// 沿大圆的法向偏转镜头。两端仍然可见，弧线不至于投影成直线。
function arcView(a: LatLon, b: LatLon, deviation = .65): LatLon {
  const vector = ({ lat, lon }: LatLon) => [
    Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad),
  ];
  const [x, y, z] = vector(a), [u, v, w] = vector(b);
  const normal = [y*w-z*v, z*u-x*w, x*v-y*u];
  const length = Math.hypot(...normal);
  if (length < 1e-6) return angleDeg(a,b) < 90 ? a : { lat: 0, lon: a.lon + 90 };
  const mid = [x+u, y+v, z+w];
  const offset = Math.hypot(...mid) * deviation / length * (normal[2] < 0 ? -1 : 1);
  const [i, j, k] = mid.map((value, index) => value + normal[index] * offset);
  return { lat: Math.atan2(k, Math.hypot(i,j)) / rad, lon: Math.atan2(j,i) / rad };
}

export function travelSteps(stats: YearStats) {
  const mileage = stats.travel && stats.travel.km > 0 ? 5 : -1;
  const rose = mileage > 0 && stats.travel?.bearings.some(Boolean) ? 6 : -1;
  return { mileage, rose, end: Math.max(4, mileage, rose) };
}

export function spaceSteps(stats: YearStats) {
  const next = travelSteps(stats).end + 1;
  const satellite = stats.satellites.count > 0 ? next : -1;
  const moon = (stats.emeCount ?? 0) > 0 ? (satellite > 0 ? next + 1 : next) : -1;
  // 奇遇章：unusual 是开场（总数与名单），随后每种方式各占一个停留点，最后一种之后才进入下一章
  const unusualCount = unusualProps(stats).list.length;
  const unusual = unusualCount > 0 ? (satellite > 0 || moon > 0 ? Math.max(satellite, moon) + 1 : next) : -1;
  // 奇遇章最后一个停留点的序号
  const unusualEnd = unusual < 0 ? unusual : unusual + unusualCount;
  return {
    satellite, moon, unusual, unusualCount, unusualEnd,
    last: Math.max(next - 1, satellite, moon, unusualEnd) + (stats.buddy ? 2 : 1),
  };
}

/** 回顾里单独成章的特殊传播：卫星与月面反射之外、值得讲一句的方式 */
/** 插图挑选与过滤共用的罕见程度顺序，与 stats 里的排序保持一致 */
const PROP_ORDER: readonly PropCode[] = [
  'MS', 'AS', 'ION', 'RS', 'AUR', 'AUE', 'ECH', 'IRL', 'INTERNET', 'BS', 'FAI', 'TEP', 'TR', 'RPT',
];

export function unusualProps(stats: YearStats) {
  // 旧版本缓存的统计结果里可能带着本版已不再单独展示的代码（如偶发 E 层），这里一并滤掉
  const list = (stats.props ?? []).filter(p => p.count > 0 && PROP_ORDER.includes(p.code));
  return {
    list,
    // 插图取最罕见的一种，而不是次数最多的那种
    art: list.slice().sort((a, b) => PROP_ORDER.indexOf(a.code) - PROP_ORDER.indexOf(b.code))[0]?.code,
  };
}

/**
 * 第 k 种传播方式的插图在当前进度下的可见度。与章节文字共用同一节奏：
 * 停在自己的停留点上时完全可见，离得越远越淡，相隔一整格时完全消失。
 * 第 k 种方式停在 unusual + 1 + k（unusual 本身是这一章的开场）。
 */
export function propShow(step: number, unusual: number, k: number) {
  return unusual < 0 ? 0 : 1 - ease((Math.abs(step - unusual - 1 - k) - .08) / .84);
}

// 停留区内文字静止，过半后才让下一章入场。
export function chapterMotion(distance: number) {
  const t = ease((Math.abs(distance) - .16) / .34);
  return { opacity: 1 - t * t, y: Math.sign(distance) * 32 * t * t };
}

export function propMotion(step: number, unusual: number, k: number) {
  const d = step - (unusual + 1 + k);
  return {
    alpha: propShow(step, unusual, k),
    enter: ease(1 + d),
    leave: ease(d),
  };
}

// 初始大圆方位角，从真北顺时针量起。重合和对跖点没有唯一方位。
export function propRoute(prop: PropStat) {
  if (!prop.route) return null;
  const a = gridToLatLon(prop.route.myGrid), b = gridToLatLon(prop.route.grid);
  if (!a || !b) return null;
  const dl = (b.lon - a.lon) * rad;
  const east = Math.sin(dl) * Math.cos(b.lat * rad);
  const north = Math.cos(a.lat * rad) * Math.sin(b.lat * rad)
    - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos(dl);
  if (Math.hypot(east, north) < 1e-7) return null;
  return { a, b, bearing: bearingDeg(a, b), ...prop.route };
}

export function journeyFrames(stats: YearStats, dark: boolean) {
  const home = gridToLatLon(stats.myGrid);
  const start = stats.odx && gridToLatLon(stats.odx.myGrid);
  const end = stats.odx && gridToLatLon(stats.odx.grid);
  const origin = home ?? start ?? stats.gridPoints[0] ?? { lat: 22, lon: 110 };
  const focus = start && end ? arcView(start, end) : { lat: 30, lon: origin.lon - 90 };
  const turn = (focus.lon - origin.lon) * rad;
  const delta = Math.atan2(Math.sin(turn), Math.cos(turn));
  const points: Marker[] = stats.gridPoints.map(p => ({
    location: coord(p), size: Math.min(.024, .009 + .0025 * Math.log2(p.count + 1)),
  }));
  const routes: Arc[] = [];
  const add = (a: LatLon | null, b: LatLon | null) => {
    if (!a || !b || routes.length >= 12) return;
    const span = angleDeg(a, b);
    if (span < 9 || span > 125) return;
    if (routes.some(r => r.to[0] === b.lat && r.to[1] === b.lon)) return;
    routes.push({ from: coord(a), to: coord(b) });
  };
  // 漫游时仅连接记录里成对的网格，避免把所有线路都画到主网格。
  (stats.routeSample ?? stats.odxList).forEach(r => add(gridToLatLon(r.myGrid), gridToLatLon(r.grid)));

  const { mileage, rose } = travelSteps(stats);
  const { satellite, moon, unusual, unusualEnd, last } = spaceSteps(stats);
  // 相邻机位走最短经度差，跨日期变更线也不会绕地球一周。
  const modes = unusualProps(stats).list;
  const props = modes.map(propRoute);
  const located = props.length > 0 && props.every(Boolean);
  const cameras = [{ turn: .2, tilt: .34, scale: located ? .82 : .8, lift: located ? 0 : .13 }];
  for (const [index, route] of props.entries()) {
    const prev = cameras[cameras.length - 1];
    const code = modes[index].code;
    if (!route) { cameras.push({ ...prev, turn: prev.turn + .36, scale: .8, lift: .13 }); continue; }
    // 从大圆侧面观看散射路径；极光镜头保留高纬度的地平线。
    const polar = code === 'AUR' || code === 'AUE';
    const scatter = code === 'AS' || code === 'MS';
    const hemisphere = route.a.lat + route.b.lat < 0 ? -1 : 1;
    const view = arcView(route.a, route.b, -hemisphere * (scatter ? 1.58 : polar ? .54 : .46));
    const diff = (origin.lon - view.lon) * rad - prev.turn;
    cameras.push({
      turn: prev.turn + Math.atan2(Math.sin(diff), Math.cos(diff)),
      tilt: view.lat * rad, lift: 0,
      scale: scatter ? .98 : polar ? 1.12 : code === 'IRL' ? 1.14 : 1.08,
    });
  }
  const exitTurn = !props.length ? 0 : Math.round((cameras[cameras.length - 1].turn + (stats.buddy ? delta : 0)) / (2 * Math.PI)) * 2 * Math.PI;
  return (step: number) => {
    const miles = mileage < 0 ? 0 : ease(1 - Math.abs(step - mileage));
    const compass = rose < 0 ? 0 : ease(1 - Math.abs(step - rose));
    const spread = ease(step - 2);
    const dial = ease(step) - spread;
    const space = satellite < 0 ? 0 : ease(1 - Math.abs(step - satellite));
    const lunar = moon < 0 ? 0 : ease(1 - Math.abs(step - moon));
    const position = Math.max(0, Math.min(props.length, step - unusual));
    const left = cameras[Math.floor(position)], right = cameras[Math.ceil(position)];
    const mix = ease(position % 1);
    const turn = left.turn + mix * (right.turn - left.turn);
    const tilt = left.tilt + mix * (right.tilt - left.tilt);
    // 转场中段退后，地球转到目标方向后再推近。无网格时留出上方示意图空间。
    const pullback = Math.min(.19, Math.abs(right.turn - left.turn) * .09 + .045);
    const scale = left.scale + mix * (right.scale - left.scale)
      - (!left.lift && !right.lift ? pullback * Math.sin(Math.PI * mix) ** 2 : 0);
    const lift = left.lift + mix * (right.lift - left.lift);
    const zoomOut = unusual < 0 ? 0 : ease(1 - Math.max(0, unusual - step, step - unusualEnd));
    const zoom = ease(step - 3);
    const finale = ease(step - last + 1);
    const trace = ease((step - 3.18) / .8) * (1 - ease(step - 4));
    const markers = points.slice(0, Math.ceil(points.length * (.08 + .92 * spread)));
    if (home) markers.push({ location: coord(home), size: .039, color: dark ? [1, 1, 1] : [.06, .1, .2] });
    const arcs: Arc[] = routes.map((route, i) => ({
      ...route, progress: ease((step - 1.94 - i * .042) * 1.85) * (1 - zoom + finale),
    }));
    if (miles > 0) {
      routes.forEach((route, i) => {
        const progress = ease((step - 4 - .032 * i) / .6) * (1 - ease(step - 5));
        if (progress > 0) arcs.push({ ...route, progress, ...(i % 4 === 0 ? { color: gold } : {}) });
      });
    }
    if (start && end && trace > 0) {
      markers.push({ location: coord(start), size: .03, color: gold });
      markers.push({ location: coord(end), size: .032 * trace, color: gold });
      if (angleDeg(start, end) > .1) arcs.push({ from: coord(start), to: coord(end), color: gold, progress: trace });
    }
    if (zoomOut > 0 && props.length) {
      // points 跨帧复用，不能改写标记本身，否则反向滚动时会不断缩小。
      for (let i = 0; i < markers.length; i++) {
        markers[i] = { ...markers[i], size: markers[i].size * (1 - .92 * zoomOut) };
      }
    }
    return {
      lift: lift * zoomOut,
      phi: -Math.PI / 2 - origin.lon * rad - delta * zoom + .54 * (spread - zoom) + .95 * dial + (delta + .42) * space + (delta + 1) * lunar + (delta + turn) * zoomOut + (delta - .42) * miles + delta * compass + delta * finale + (step > unusualEnd ? exitTurn * (1 - zoomOut) : 0),
      theta: (origin.lat + (focus.lat - origin.lat) * zoom) * rad - .14 * (spread - zoom) + (.34 - focus.lat * rad) * (space + lunar + finale) + (tilt - focus.lat * rad) * zoomOut + (.36 - focus.lat * rad) * miles + (origin.lat - focus.lat) * rad * compass,
      scale: 1.07 - .46 * dial - .14 * spread + .08 * zoom - .31 * space - .62 * lunar + (scale - 1.01) * zoomOut - .03 * finale - .13 * miles - .45 * compass,
      markers, arcs: arcs.filter(r => r.progress !== 0),
    };
  };
}
