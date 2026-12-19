import { ease, propRoute } from './journey';
import type { PropCode } from './types';
import type { LatLon } from './maidenhead';

type Camera = { phi: number; theta: number; scale: number };
type Route = NonNullable<ReturnType<typeof propRoute>>;
const rad = Math.PI / 180;

// 与正交地球共用相机。球面坐标按视觉区宽度归一化，z < 0 的点在背面。
export function projectGrid(point: LatLon, camera: Camera) {
  const lat = point.lat * rad, lon = point.lon * rad + camera.phi + Math.PI / 2;
  const depth = Math.cos(lon) * Math.cos(lat);
  const sin = Math.sin(camera.theta), cos = Math.cos(camera.theta);
  return {
    x: Math.sin(lon) * Math.cos(lat),
    y: depth * sin - Math.sin(lat) * cos,
    z: depth * cos + Math.sin(lat) * sin,
  };
}

// 地球、传播弧线和图标都使用同一正交投影。高度为示意，网格位置来自日志。
type Point = ReturnType<typeof projectGrid>;
function trajectory(code: PropCode, route: Route, camera: Camera) {
  const a = projectGrid(route.a, camera), b = projectGrid(route.b, camera);
  const angle = Math.acos(Math.max(-1, Math.min(1, a.x*b.x + a.y*b.y + a.z*b.z)));
  const radius = .4 * camera.scale;
  const height = code === 'AS' ? .33 : code === 'MS' ? .35 : code === 'AUR' || code === 'AUE' ? .1 : .19;
  const sin = Math.sin(angle);
  return (t: number, elevation = height) => {
    const u = Math.sin(angle * (1 - t)) / sin, v = Math.sin(angle * t) / sin;
    const r = radius * (1 + elevation * Math.sin(Math.PI * t));
    const x = r * (a.x*u + b.x*v), y = r * (a.y*u + b.y*v), z = r * (a.z*u + b.z*v);
    return { x, y, z };
  };
}

export function usesGlobeEffect(code: PropCode) {
  return code === 'AUR' || code === 'AUE' || code === 'ECH' || code === 'INTERNET';
}

export function propPose(code: PropCode, route: Route, camera: Camera, phase: number) {
  const path = trajectory(code, route, camera);
  const t = code === 'AS' ? ease((phase + .81) / 1.62)
    : code === 'IRL' || code === 'RPT' ? 1 : .5;
  const { x, y, z } = path(t);
  const prev = path(t - .001), next = path(t + .001);
  const rotation = code === 'AS' ? Math.atan2(next.y - prev.y, next.x - prev.x) : 0;
  const scale = code === 'AS' ? .66 : code === 'IRL' ? .58 : .65;
  const pivot = code === 'AS' ? 34 : code === 'IRL' ? 73 : code === 'MS' ? 46 : 55;
  const visibility = ease(z / .045);
  return { x, y, rotation, scale, pivot, visibility };
}

type Context = CanvasRenderingContext2D;
const tau = Math.PI * 2;

function glow(c: Context, p: Point, radius: number, color: string) {
  const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(p.x-radius, p.y-radius, radius*2, radius*2);
}

// 极光帘沿地理高纬带逐束投影；遮掉地球背面的部分，保留越过地平线的光。
function aurora(c: Context, route: Route, camera: Camera, phase: number, dark: boolean, layer: number) {
  const pole = Math.abs(route.a.lat) > Math.abs(route.b.lat) ? route.a : route.b;
  const radius = .4 * camera.scale;
  const sign = pole.lat < 0 ? -1 : 1;
  const opacity = c.globalAlpha;
  const center = pole.lon + 46 * phase;
  // 光帘沿可见的极区展开，底部贴近地表，顶部逐渐消散。
  c.save();
  if (dark) c.globalCompositeOperation = 'lighter';
  for (let i = -215; i <= 215; i++) {
    const u = i / 215;
    const wave = u * 7 + phase * 4 + layer;
    const lat = 61 + layer * 5 + 3.2 * Math.sin(wave) + .9 * Math.sin(wave*2.3);
    const p = projectGrid({ lat: sign * lat, lon: center + u * 118 }, camera);
    const length = Math.hypot(p.x, p.y);
    const base = p.z > 0 ? 1.012 : Math.max(1.012, 1 / length);
    const top = 1.24 + .046*Math.sin(wave*1.8) + .024*Math.sin(i*1.9);
    if (base >= top) continue;
    const x = radius*p.x, y = radius*p.y;
    const g = c.createLinearGradient(x*1.012, y*1.012, x*top, y*top);
    g.addColorStop(0, layer ? '#64b5ff' : dark ? '#52ffd5' : '#008f86');
    g.addColorStop(.24, dark ? '#13f79098' : '#04b898ae');
    g.addColorStop(.58, '#26c6ff66');
    g.addColorStop(.81, '#7754fa33');
    g.addColorStop(1, '#714dff00');
    c.globalAlpha = opacity * (layer ? .4 : 1) * (.36 + .16*Math.sin(i*2.6)) * ease((1-Math.abs(u)) * 3)
      * ease((top-base)*12) * ease((p.z+.14)/.42) * ease((.5 - Math.abs(y*base))/.065);
    c.strokeStyle = g;
    c.lineWidth = .0038;
    c.beginPath();
    c.moveTo(x*base, y*base);
    c.lineTo(x*top, y*top);
    c.stroke();
  }
  c.restore();
}

// 从对方站沿球面扩散的等角距离环，随地球旋转产生透视压缩。
function relay(c: Context, route: Route, camera: Camera, phase: number, color: string) {
  const p = projectGrid(route.b, camera);
  const h = Math.hypot(p.x, p.y);
  const r = .4 * camera.scale;
  c.save();
  c.rotate(Math.atan2(p.y, p.x));
  const alpha = c.globalAlpha;
  for (let i = 0; i < 4; i++) {
    const d = .13 * i + .29 * (phase + .5);
    if (d <= 0 || d > .8) continue;
    c.globalAlpha = alpha * .8 * ease(d * 12) * ease((.8-d)*2) * ease(p.z/.32);
    c.strokeStyle = color;
    c.lineWidth = .0024;
    c.beginPath();
    for (let j = 0; j <= 100; j++) {
      const a = j * tau / 100;
      const x = Math.cos(a) * Math.sin(d);
      const px = r * (h * Math.cos(d) + p.z * x), py = r * Math.sin(d) * Math.sin(a);
      if (!j || p.z * Math.cos(d) - h * x < 0) c.moveTo(px,py);
      else c.lineTo(px,py);
    }
    c.stroke();
  }
  c.restore();
}

export function drawPropPath(c: Context, code: PropCode, route: Route, camera: Camera,
  phase: number, alpha: number, dark: boolean, width: number) {
  const path = trajectory(code, route, camera);
  const a = path(0), b = path(1);
  const blue = dark ? '#64deff' : '#005dcc';
  const gold = dark ? '#ffce67' : '#eb7800';
  const px = 1 / Math.max(240, width);
  const network = ['IRL','ECH','INTERNET','RPT'].includes(code);
  c.save();
  c.globalAlpha = alpha;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  // 球缘薄光随视角变化，移动端与视频使用相同的球半径。
  const r = .4 * camera.scale;
  const limb = c.createRadialGradient(0, 0, .87*r, 0, 0, r*1.1);
  limb.addColorStop(0, '#329cff00');
  limb.addColorStop(.52, dark ? '#228fff23' : '#68baff22');
  limb.addColorStop(.56, dark ? '#7fdfff6a' : '#478de137');
  limb.addColorStop(.59, dark ? '#2b91ff28' : '#68baff1c');
  limb.addColorStop(1, '#329cff00');
  c.fillStyle = limb;
  c.fillRect(-.5,-.5,1,1);
  if (code === 'AUR' || code === 'AUE') {
    aurora(c, route, camera, phase, dark, 1);
    aurora(c, route, camera, phase, dark, 0);
  }
  if (network) relay(c, route, camera, phase, blue);
  function trace(start: number, end: number, color: string, weight: number, ground = false) {
    c.beginPath();
    let visible = false;
    for (let i = 0; i <= 72; i++) {
      const p = path(start + (end - start) * i / 72, ground ? 0 : undefined);
      if (p.z > 0) {
        if (visible) c.lineTo(p.x, p.y);
        else c.moveTo(p.x, p.y);
      }
      visible = p.z > 0;
    }
    c.lineWidth = weight * px;
    c.strokeStyle = color;
    c.stroke();
  }
  const progress = ease((phase + .81) / 1.62);
  c.setLineDash([2*px,5*px]);
  trace(0, 1, dark ? '#98dbff88' : '#315c9488', 1, true);
  c.setLineDash([]);
  trace(0, 1, dark ? '#80deff88' : '#0059cb66', 1.5);
  trace(0, progress, blue + '25', 7);
  trace(0, progress, blue, 1.8);
  trace(Math.max(0, progress - .08), progress, gold, 2.6);
  if (network) {
    for (let i = 0; i < 4; i++) {
      const t = (progress + i/4) % 1;
      const p = path(t);
      if (p.z <= 0) continue;
      glow(c,p, .024, blue + 'cc');
      c.fillStyle = blue;
      c.beginPath();
      c.arc(p.x,p.y,2.4*px,0,tau);
      c.fill();
    }
  }
  for (const t of [0, 1, progress]) {
    const p = path(t);
    if (p.z <= 0) continue;
    c.globalAlpha = alpha * ease(p.z / .05);
    const color = t === progress ? gold : blue;
    glow(c, p, .042, color + 'a0');
    c.beginPath();
    c.arc(p.x, p.y, (t === progress ? 3 : 4) * px, 0, tau);
    c.fillStyle = color;
    c.fill();
    c.lineWidth = 1.4 * px;
    c.strokeStyle = dark ? '#071733' : '#fff';
    c.stroke();
  }
  c.restore();
}
