import { useEffect, useRef } from 'react';
import type { YearStats } from '../lib/types';

// 24 根刻度按本地小时的 QSO 数伸展。频段圆弧按各频段占全年 QSO 的比例绘制。
export function Dial({ stats }: { stats: YearStats }) {
  const max = Math.max(1, ...stats.byHour);
  return (
    <svg className="flight-dial" viewBox="-200 -200 400 400">
      <g className="flight-hours">
        {stats.byHour.map((count, i) => (
          <g key={i} transform={'rotate(' + i * 15 + ')'}>
            <path d="M0 -111V-160" stroke="currentColor" strokeOpacity=".09" strokeWidth="9" strokeLinecap="round" />
            {!!count && <path d={'M0 -111v-' + 49 * count / max} stroke="currentColor" strokeWidth="9" strokeLinecap="round" />}
            {i % 6 === 0 && <text textAnchor="middle" y="-177" transform={'rotate(' + -i * 15 + ' 0 -181)'} fill="currentColor" fontSize="12">{i}:00</text>}
          </g>
        ))}
      </g>
      <g className="flight-bands" fill="none" strokeWidth="13" strokeLinecap="round">
        {stats.bands.slice(0, 3).map((b, i) => (
          <g key={b.band}>
            <circle r={163 - i * 23} stroke="currentColor" opacity=".09" />
            <circle r={163 - i * 23} stroke={['#2687ff', '#805aff', '#11b8cd'][i]} pathLength={100}
              transform="rotate(-90)" strokeDasharray={b.share + ' 100'} />
          </g>
        ))}
      </g>
    </svg>
  );
}

export function SatelliteArt() {
  return (
    <div className="flight-satellite">
      <svg viewBox="0 0 240 140" fill="none">
        <defs>
          <linearGradient id="metal" x2=".8" y2=".6">
            <stop stopColor="#9faec3"/><stop offset=".38" stopColor="white"/><stop offset=".9" stopColor="#8f9bad"/><stop offset="1" stopColor="#43526a"/>
          </linearGradient>
          <linearGradient id="cells" x2=".6" y2="1">
            <stop stopColor="#5898ee"/><stop offset=".33" stopColor="#28539f"/><stop offset="1" stopColor="#101e42"/>
          </linearGradient>
          <pattern id="solar-grid" patternUnits="userSpaceOnUse" width="9" height="10">
            <path d="M9 0H0V10" stroke="#b9e2ff" strokeWidth=".8"/>
          </pattern>
        </defs>
        <path d="M60 66H180" stroke="#667385" strokeWidth="6"/>
        <path d="M60 64H180" stroke="#d6e0ec" strokeWidth="2"/>
        {[9, 159].map(x => <g key={x} transform={'translate(' + x + ' 45) skewY(-6)'}>
          <rect width="72" height="50" rx="2" stroke="#9caabe" strokeWidth="2" fill="url(#cells)"/>
          <rect width="72" height="50" fill="url(#solar-grid)"/>
          <path d="M36 0V50" stroke="#bdcadd" strokeWidth="1.5"/>
        </g>)}
        <path d="M106 40V12M133 43V22" stroke="#8092ad" strokeWidth="2"/>
        <rect x="100" y="37" width="40" height="55" rx="6" fill="url(#metal)"/>
        <rect x="100" y="48" width="40" height="27" fill="#df9842"/>
        <path d="M101 50L126 73L139 50M104 74L116 50L136 74" stroke="#ffda89" strokeWidth="2"/>
        <path d="M90 105Q120 67 150 105Z" fill="url(#metal)"/>
        <ellipse cx="120" cy="105" rx="30" ry="9" fill="#647186" stroke="#d8e1e8" strokeWidth="2"/>
        <path d="M97 104L120 123L143 104M120 104V123" stroke="#a2adbe" strokeWidth="2"/>
        <circle cx="120" cy="123" r="4" fill="url(#metal)"/>
      </svg>
    </div>
  );
}

// 用多尺度噪声、陨坑和球面光照生成月面示意，位图只在挂载时画一次。
function paintMoon(ctx: CanvasRenderingContext2D, n: number) {
  let seed = 73;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const field = Float32Array.from({ length: 65536 }, random);
  const at = (x: number, y: number) => field[(x & 255) + ((y & 255) << 8)];
  const noise = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    return (at(i,j)*(1-a) + at(i+1,j)*a)*(1-b) + (at(i,j+1)*(1-a) + at(i+1,j+1)*a)*b;
  };
  const image = ctx.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const x = (i % n) / n * 2 - 1, y = Math.floor(i / n) / n * 2 - 1;
    if (x*x + y*y > 1) continue;
    const z = Math.sqrt(1 - x*x - y*y);
    const light = Math.max(0, .64*z - .71*x - .3*y);
    const u = 2 * Math.atan2(x, z), v = 2 * Math.asin(y);
    let rock = 0;
    for (let f = 1; f <= 64; f *= 2) rock += (noise(u*f+7, v*f+3) - .5) / f ** .55;
    const sea = Math.min(1, Math.max(0, (rock - .15) * 5));
    const gray = 28 + Math.sqrt(light) * (205 - 72*sea + 45*rock + (random()-.5)*44);
    image.data[i*4] = gray * .98;
    image.data[i*4+1] = gray;
    image.data[i*4+2] = gray * 1.03 + 6;
    image.data[i*4+3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  for (let i = 0; i < 1800; i++) {
    const x = random() * n, y = random() * n, r = 1 + 15 * random() ** 9;
    const t = Math.hypot(x / n - .5, y / n - .5);
    if (t > .49) continue;
    ctx.beginPath();
    ctx.ellipse(x, y, r * Math.sqrt(1 - 4*t*t), r, Math.atan2(y-n/2,x-n/2), 0, Math.PI*2);
    ctx.lineWidth = r * .21;
    ctx.strokeStyle = 'rgba(255,255,255,.085)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,.14)';
    ctx.fill();
  }
}

export function MoonArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) paintMoon(ctx, 440);
  }, []);
  return <canvas ref={ref} className="flight-moon" width={440} height={440} />;
}
