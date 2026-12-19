import { useEffect, useRef } from 'react';
import type { PropCode, YearStats } from '../lib/types';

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

/**
 * 特殊传播章节的插图：日志里出现过的每一种方式都有一张自己的图。
 * 卫星与月面反射已有自己的章节，这里画的是其余方式。
 *
 * 动作由滚动驱动，不按时间循环：--in 从 0 到 1 是这一种方式被「画」出来，
 * --out 从 0 到 1 是它离开（做完最后的动作、退场）。两个值由 useFlight 逐帧写在槽位上，
 * 分享视频按同一组值逐格取图。不写这两个值时（静态排版）图形是完整的。
 */
const ENDS = <>
  {[24, 216].map(x => <g key={x} transform={'translate(' + x + ' 118)'}>
    <circle r="10" fill="currentColor" opacity=".12" />
    <circle r="5" fill="currentColor" stroke="white" strokeWidth="1.5" />
  </g>)}
</>;

function Signal({ d }: { d: string }) {
  return <g className="schematic">
    <path d={d} stroke="currentColor" strokeOpacity=".34" strokeDasharray="2 4" />
    <path d={d} className="draw" pathLength="100" stroke="currentColor" strokeWidth="1.6" />
    <path d={d} className="packet" pathLength="100" stroke="#ffad32" strokeWidth="3.6" strokeLinecap="round" />
    {ENDS}
  </g>;
}

/** 画到哪一步：--d 是 0 到 1 的描线进度，几个变体让同一张图里的线先后出现 */
const DRAW = 'stroke-dasharray: 100 100; stroke-dashoffset: calc(100 - var(--d) * 100); --d: var(--i);';

/** 样式写在 SVG 内部，序列化成图片（分享视频）时动作仍然成立 */
const MOTION = `
.art.mapped .schematic { display: none; }
.art { --p: var(--phase, 0); --i: var(--in, 1); --o: var(--out, 0); }
.art :is(.draw,.draw-early,.draw-late) { ${DRAW} }
.art .draw-early { --d: clamp(0, calc(var(--i) * 2), 1); }
.art .draw-late { --d: clamp(0, calc((var(--i) - .5) * 2), 1); }
.art .packet { stroke-dasharray: 7 100; stroke-dashoffset: calc(7 - (var(--i) + var(--o)) * 54); }
.art-ms .meteor { transform: translate(calc((var(--i) - 1 + var(--o)) * 61px), calc((var(--i) - 1 + var(--o)) * 25px)); }
.art-as .plane {
  transform: translate(calc(120px + var(--p) * 159px), calc(34px + var(--p) * var(--p) * 42px))
    rotate(calc(var(--p) * 28deg)) scale(calc(1 - var(--p) * var(--p) * .42));
}
.art-as.mapped .plane { transform: translate(120px,34px) rotate(calc(var(--p) * 8deg)); }
.art-as.mapped .plane > path:first-child { transform: scaleX(.55); transform-origin: -21px 0; }
.art-as .wing { transform: scaleY(calc(1 - var(--p) * var(--p) * .7)); }
.art-ion .prop-turb path { opacity: 0; }
.art-ion .prop-turb path:nth-child(1) { opacity: calc(clamp(0, calc((var(--i) - .3) * 5), 1) * (1 - var(--o))); }
.art-ion .prop-turb path:nth-child(2) { opacity: calc(clamp(0, calc((var(--i) - .5) * 5), 1) * (1 - var(--o))); }
.art-ion .prop-turb path:nth-child(3) { opacity: calc(clamp(0, calc((var(--i) - .7) * 5), 1) * (1 - var(--o))); }
.art-rs .prop-cloud { transform-origin: 120px 44px; transform: scale(calc(.6 + .4 * var(--i))); opacity: var(--i); }
.art-rs .prop-rain { transform: translateY(calc(-8px + (var(--i) + var(--o)) * 8px)); opacity: calc(clamp(0, calc((var(--i) - .55) * 3), 1) * (1 - var(--o))); }
.art-aur .prop-curtain path {
  transform-origin: 0 55px;
  transform: translate(calc(-18px * var(--p)), calc(8px * sin(var(--p) * 5rad + var(--wave))))
    skewX(calc(12deg * var(--p))) scaleY(clamp(.02, calc(1.5 - abs(var(--p) * 2.1 - var(--delay))), 1));
}
.art-aue .prop-layer { transform-origin: 120px 62px; transform: scaleX(var(--i)); }
.art-ech .prop-node, .art-net .prop-node {
  transform-origin: 120px 42px;
  transform: rotate(calc(var(--p) * 32deg)) scale(calc(1 - var(--p) * var(--p) * .85));
}
.art-irl .mast { transform-origin: 120px 73px; transform: scaleY(var(--rise)); }
.art-irl { --rise: clamp(0, calc(1.42 - abs(var(--p)) * 1.8), 1); }
.art-irl .beacon { transform: translateY(calc(44px * (1 - var(--rise)))); }
.art-irl .wave { transform-origin: 120px 29px; transform: scale(calc(.1 + 1.5 * var(--i) + var(--o))); opacity: var(--rise); }
.art-bs .prop-echo-end { opacity: calc(clamp(0, calc((var(--i) - .9) * 10), 1)); }
.art-tep .prop-lobe { opacity: calc(clamp(0, calc((var(--i) - .6) * 2.5), 1) * (1 - var(--o))); }
.art-tr .prop-duct path { transform-origin: 16px 0; transform: scaleX(var(--i)); }
.art-rpt .prop-node { transform-origin: 120px 62px; transform: scale(calc(.6 + .4 * var(--i))); opacity: var(--i); }
`;

const ART: Record<PropCode, { mod: string; body: React.ReactNode }> = {
  MS: { mod: 'ms', body: <>
    <Signal d="M24 118L120 36L216 118" />
    <defs>
      <linearGradient id="meteor-tail">
        <stop stopColor="#358cff" stopOpacity="0" />
        <stop offset=".65" stopColor="#47bbff" />
        <stop offset="1" stopColor="#ffb53f" />
      </linearGradient>
    </defs>
    <g className="meteor">
      <path d="M12 0L148 43L148 52Z" fill="url(#meteor-tail)" opacity=".55" />
      <path d="M12 0L148 48M70 29L134 46M90 19L143 43" stroke="url(#meteor-tail)" strokeWidth="1.8" />
      <circle cx="148" cy="48" r="10" fill="#ffb13a" opacity=".23" />
      <path d="M148 34L151 45L162 48L151 51L148 62L145 51L134 48L145 45Z" fill="#ffab28" />
      <circle cx="148" cy="48" r="3" fill="white" />
    </g>
  </> },
  AS: { mod: 'as', body: <>
    <Signal d="M24 118L120 34L216 118" />
    <defs>
      <linearGradient id="jet-stream">
        <stop stopColor="currentColor" stopOpacity="0" />
        <stop offset="1" stopColor="currentColor" stopOpacity=".68" />
      </linearGradient>
    </defs>
    <g className="plane">
      <path d="M-135 10Q-72 -6 -21 -5M-135 20Q-72 4 -21 5" stroke="url(#jet-stream)" strokeWidth="1.6" />
      <g className="wing" fill="currentColor">
        <path d="M-6 0L-17 -24L-12 -24L10 0L-12 24L-17 24Z" />
        <path d="M-10 -11h7M-10 11h7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </g>
      <path d="M-26 0L-29 -10H-26L-18 -3H19Q27 -3 30 0Q27 3 19 3H-18L-26 10H-29Z" fill="currentColor" stroke="white" strokeWidth=".7" />
      <path d="M-18 -1H18" stroke="white" strokeWidth=".7" opacity=".75" />
    </g>
  </> },
  // 电离层散射：电波被电离层里的湍流打散
  ION: { mod: 'ion', body: <>
    <Signal d="M24 118Q120 -21 216 118" />
    <g className="prop-turb" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none">
      <path d="M86 52q8 -8 16 0t16 0" />
      <path d="M112 40q8 -8 16 0t16 0" />
      <path d="M96 66q8 -8 16 0t16 0" />
    </g>
  </> },
  // 雨散射：一片雨云聚拢，雨落下来，云成了反射面
  RS: { mod: 'rs', body: <>
    <Signal d="M24 118Q120 9 216 118" />
    <path className="prop-cloud" d="M66 50q2 -20 26 -19q9 -15 30 -8q21 -5 27 11q21 3 18 20q-3 14 -21 14H84q-19 0 -18 -18z" fill="currentColor" fillOpacity=".08" stroke="currentColor" strokeOpacity=".5" />
    <g className="prop-rain" stroke="currentColor" strokeOpacity=".6" strokeWidth="1.6" strokeLinecap="round">
      <path d="M94 74l-5 13M122 74l-5 13M150 74l-5 13" />
    </g>
  </> },
  AUR: { mod: 'aur', body: <>
    <defs>
      <linearGradient id="aurora" x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#6865ff" stopOpacity="0" />
        <stop offset=".65" stopColor="#14cad1" stopOpacity=".45" />
        <stop offset="1" stopColor="#00bd87" />
      </linearGradient>
    </defs>
    <g className="prop-curtain">
      {Array.from({ length: 84 }, (_, i) => {
        const x = 26 + i * 2.2;
        const y = 48 + Math.sin(i * .14) * 11 + Math.cos(i * .25) * 5;
        return <path key={i} style={{ '--wave': (i * .18) + 'rad', '--delay': (i / 83 - .5) * .95 } as React.CSSProperties} d={'M' + x + ' ' + y + 'l12 ' + (-39 - 8 * Math.sin(i * .48))}
          stroke="url(#aurora)" strokeWidth="2.6" opacity={.68 + .3 * Math.sin(i * .59)} />;
      })}
    </g>
    <Signal d="M24 118Q120 -28 216 118" />
  </> },
  // 极光-E：一层异常的 E 层铺开，电波在它下面连跳几次
  AUE: { mod: 'aue', body: <>
    <defs>
      <linearGradient id="aue" x1="0" y1="0" x2="1" y2="0">
        <stop stopColor="#7dfcc1" /><stop offset="1" stopColor="#7dfcc1" stopOpacity=".1" />
      </linearGradient>
    </defs>
    <path className="prop-layer" d="M20 44H220" stroke="url(#aue)" strokeWidth="5" strokeLinecap="round" />
    <Signal d="M24 118L72 44L120 75L168 44L216 118" />
  </> },
  ECH: { mod: 'ech', body: <>
    <Signal d="M24 118L96 38H144L216 118" />
    <g className="prop-node" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      {[-1, 1].map(side => <g key={side} transform={'translate(120 38) scale(' + side + ' 1)'}>
        <circle cx="26" r="5" fill="currentColor" stroke="white" />
        <path d="M18 -8Q10 0 18 8M12 -14Q-1 0 12 14" />
      </g>)}
    </g>
  </> },
  IRL: { mod: 'irl', body: <>
    <Signal d="M24 118L120 29L216 118" />
    <g className="prop-node" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
      <path className="mast" d="M108 73L120 29L132 73M111 60L131 72M129 60L109 72M115 49L128 59M125 49L112 59M103 73H137" />
      <g className="beacon">
        <path className="wave" d="M114 23Q108 29 114 35M126 23Q132 29 126 35M109 18Q98 29 109 40M131 18Q142 29 131 40" strokeWidth="1.3" />
        <circle cx="120" cy="29" r="7" fill="#ffb22c" stroke="none" opacity=".25" />
        <circle cx="120" cy="29" r="3.6" fill="#ffb22c" stroke="white" strokeWidth="1" />
      </g>
    </g>
  </> },
  INTERNET: { mod: 'net', body: <>
    <Signal d="M24 118L84 46L120 22L156 46L216 118" />
    <g className="prop-node" stroke="currentColor" strokeWidth="1.5">
      <path d="M84 46L120 62L156 46H84M120 22V62" opacity=".6" />
      {[[84,46],[120,22],[156,46],[120,62]].map(([x,y]) =>
        <circle key={y + '-' + x} cx={x} cy={y} r="5" fill="currentColor" stroke="white" />)}
    </g>
  </> },
  // 后向散射：电波射向远方，却折回到出发地附近
  BS: { mod: 'bs', body: <>
    <Signal d="M24 118Q120 -12 216 118" />
    <path className="draw-late" d="M120 53Q84 60 58 90" pathLength="100" stroke="currentColor" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round" />
    <circle className="prop-echo-end" cx="58" cy="90" r="3" fill="#ffd479" />
  </> },
  // 场向不规则体传播：沿地磁场排列的电子团块把电波引向远方
  FAI: { mod: 'fai', body: <>
    <g stroke="currentColor" strokeOpacity=".4" strokeWidth="1.4" fill="none">
      <path className="draw-early" d="M40 36q40 22 80 22t80 -22" pathLength="100" />
      <path className="draw" d="M40 52q40 22 80 22t80 -22" pathLength="100" />
      <path className="draw-late" d="M40 68q40 22 80 22t80 -22" pathLength="100" />
    </g>
    <Signal d="M24 118Q120 -18 216 118" />
  </> },
  // 跨赤道传播：赤道线亮起，电波越过赤道上空的异常电离，落到另一个半球
  TEP: { mod: 'tep', body: <>
    <path className="draw-early" d="M16 72H224" pathLength="100" stroke="currentColor" strokeOpacity=".5" strokeWidth="1.5" strokeLinecap="round" />
    <Signal d="M24 118Q120 6 216 118" />
    <ellipse className="prop-lobe" cx="120" cy="46" rx="52" ry="14" stroke="currentColor" strokeOpacity=".5" strokeDasharray="3 5" fill="none" />
  </> },
  // 对流层波导：一段大气管道从一端铺到另一端，电波顺着它走到地平线之外
  TR: { mod: 'tr', body: <>
    <g className="prop-duct" stroke="currentColor" strokeOpacity=".45" strokeWidth="1.5" strokeLinecap="round">
      <path d="M16 116Q120 -14 224 116" />
      <path d="M24 124Q120 17 216 124" />
    </g>
    <Signal d="M24 118Q120 4 216 118" />
  </> },
  // 中继台：电波先上到中继台，再从那里下去
  RPT: { mod: 'rpt', body: <>
    <Signal d="M24 118L120 30L216 118" />
    <g className="prop-node">
      <path d="M120 62V22M106 34h28M109 26h22" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M108 62h24l-6 22h-12z" fill="currentColor" fillOpacity=".12" stroke="currentColor" strokeOpacity=".6" />
    </g>
  </> },
};

export function PropArt({ code, mapped = false }: { code: PropCode; mapped?: boolean }) {
  const { mod, body } = ART[code];
  return (
    <div className={'flight-prop flight-prop-' + mod}>
      <svg className={'art art-' + mod + (mapped ? ' mapped' : '')} viewBox="0 0 240 140" fill="none">
        <style>{MOTION}</style>
        {body}
      </svg>
    </div>
  );
}
