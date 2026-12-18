import { useNearViewport } from '../hooks/useNearViewport';

// 让每格的着墨率取决于它在 4×4 Bayer 矩阵中的位置：同一个灰阶会得到规则的疏密纹理。
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

const ink = {
  blue: 'text-sky-700/55 dark:text-sky-300/50',
  jade: 'text-teal-700/55 dark:text-teal-300/50',
  lilac: 'text-indigo-700/50 dark:text-indigo-300/50',
  gold: 'text-amber-700/55 dark:text-amber-300/50',
};

type Field = {
  center: [x: number, y: number];
  frequency: number;
  phase: number;
  ink: keyof typeof ink;
};

// 同一种电波场，只调整波源与间距；这些纹理不编码卡片上的统计数据。
const fields = {
  dxcc: { center: [0.84, 0.08], frequency: 16, phase: 1.3, ink: 'blue' },
  qso: { center: [0.72, 1.18], frequency: 16, phase: 0.6, ink: 'blue' },
  qsl: { center: [0.94, -0.55], frequency: 13, phase: 0.2, ink: 'jade' },
  bands: { center: [1.22, -0.38], frequency: 22, phase: 2.4, ink: 'lilac' },
  odx: { center: [0.48, -0.94], frequency: 9, phase: 1.6, ink: 'blue' },
  hours: { center: [0.78, -0.24], frequency: 13, phase: 3, ink: 'lilac' },
  days: { center: [0.38, 1.08], frequency: 21, phase: 0.4, ink: 'jade' },
  grids: { center: [-0.11, -0.86], frequency: 16, phase: 1.2, ink: 'blue' },
  badge: { center: [0.8, 0.02], frequency: 21, phase: 0.1, ink: 'gold' },
} satisfies Record<string, Field>;

export type CoverArtId = keyof typeof fields;

function makeArt(id: CoverArtId) {
  const featured = id === 'dxcc';
  const width = featured ? 192 : 112;
  const height = featured ? 88 : 44;
  const { center: [cx, cy], frequency, phase, ink: tone } = fields[id];
  const segments: string[] = [];

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const fade = (1 - v ** 1.8) ** 1.4;
    let start = -1;

    for (let x = 0; x <= width; x++) {
      const u = (x + 0.5) / width;
      const radius = Math.hypot((u - cx) * 1.7, v - cy);
      const crest = 0.5 + 0.5 * Math.cos(radius * frequency + phase);
      const density = fade * (0.18 + 0.82 * u) * (0.10 + 0.83 * crest ** 1.7);
      const lit = x < width && density * 16 > BAYER[y % 4][x % 4] + 0.5;

      // 把同行连续的像素合成一段，整张图只需要一个 SVG path。
      if (lit && start < 0) start = x;
      if (!lit && start >= 0) {
        segments.push(`M${start} ${y}h${x - start}v1H${start}z`);
        start = -1;
      }
    }
  }

  return { viewBox: `0 0 ${width} ${height}`, path: segments.join(''), className: ink[tone] };
}

const art: Partial<Record<CoverArtId, ReturnType<typeof makeArt>>> = {};

export function CoverDither({ id }: { id: CoverArtId }) {
  const { ref, ready } = useNearViewport();
  const image = ready ? (art[id] ??= makeArt(id)) : null;

  return (
    <div ref={ref} data-summary-pending={ready ? undefined : ''} aria-hidden="true" className="pointer-events-none relative -mx-4 -mt-4 min-h-16 flex-1 sm:-mx-5 sm:-mt-5">
      {image && <svg
        viewBox={image.viewBox}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        className={`absolute inset-0 h-full w-full ${image.className}`}
      >
        <path d={image.path} fill="currentColor" />
      </svg>}
    </div>
  );
}
