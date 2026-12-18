import type { Arc, Marker } from 'cobe';
import { gridToLatLon, type LatLon } from './maidenhead';
import { angleDeg } from './globeGeo';
import type { YearStats } from './types';

const rad = Math.PI / 180;
const gold: [number, number, number] = [1, .72, .32];
const coord = (p: LatLon): [number, number] => [p.lat, p.lon];
export function ease(x: number) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

// 沿大圆的法向偏转镜头。两端仍然可见，弧线不至于投影成直线。
function arcView(a: LatLon, b: LatLon): LatLon {
  const vector = ({ lat, lon }: LatLon) => [
    Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad),
  ];
  const [x, y, z] = vector(a), [u, v, w] = vector(b);
  const normal = [y*w-z*v, z*u-x*w, x*v-y*u];
  const length = Math.hypot(...normal);
  if (length < 1e-6) return angleDeg(a,b) < 90 ? a : { lat: 0, lon: a.lon + 90 };
  const mid = [x+u, y+v, z+w];
  const offset = Math.hypot(...mid) * .65 / length * (normal[2] < 0 ? -1 : 1);
  const [i, j, k] = mid.map((value, index) => value + normal[index] * offset);
  return { lat: Math.atan2(k, Math.hypot(i,j)) / rad, lon: Math.atan2(j,i) / rad };
}

export function spaceSteps(stats: YearStats) {
  const satellite = stats.satellites.count > 0 ? 5 : -1;
  const moon = (stats.emeCount ?? 0) > 0 ? (satellite > 0 ? 6 : 5) : -1;
  return { satellite, moon, last: Math.max(4, satellite, moon) + (stats.buddy ? 2 : 1) };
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

  const { satellite, moon, last } = spaceSteps(stats);
  return (step: number) => {
    const spread = ease(step - 2);
    const dial = ease(step) - spread;
    const space = satellite < 0 ? 0 : ease(1 - Math.abs(step - satellite));
    const lunar = moon < 0 ? 0 : ease(1 - Math.abs(step - moon));
    const zoom = ease(step - 3);
    const finale = ease(step - last + 1);
    const trace = ease((step - 3.18) / .8) * (1 - ease(step - 4));
    const markers = points.slice(0, Math.ceil(points.length * (.08 + .92 * spread)));
    if (home) markers.push({ location: coord(home), size: .039, color: dark ? [1, 1, 1] : [.06, .1, .2] });
    const arcs: Arc[] = routes.map((route, i) => ({
      ...route, progress: ease((step - 1.94 - i * .042) * 1.85) * (1 - zoom + finale),
    }));
    if (start && end && trace > 0) {
      markers.push({ location: coord(start), size: .03, color: gold });
      markers.push({ location: coord(end), size: .032 * trace, color: gold });
      if (angleDeg(start, end) > .1) arcs.push({ from: coord(start), to: coord(end), color: gold, progress: trace });
    }
    return {
      phi: -Math.PI / 2 - origin.lon * rad - delta * zoom + .54 * (spread - zoom) + .95 * dial + (delta + .42) * space + (delta + 1) * lunar + delta * finale,
      theta: (origin.lat + (focus.lat - origin.lat) * zoom) * rad - .14 * (spread - zoom) + (.34 - focus.lat * rad) * (space + lunar + finale),
      scale: 1.07 - .46 * dial - .14 * spread + .08 * zoom - .31 * space - .62 * lunar - .03 * finale,
      markers, arcs: arcs.filter(r => r.progress !== 0),
    };
  };
}
