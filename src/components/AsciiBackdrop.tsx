import { useEffect, useRef } from 'react';

/**
 * 首屏的 ASCII 底纹。
 *
 * 一片细密的等宽字符网格：深浅决定「墨的浓度」，中间几圈涟漪一直在动，
 * 像电波从电台里一圈圈荡开。字形本身只有十几个，按列种下随机种子，
 * 所以静止的底纹也不会显得机械。
 *
 * 只画字符，不碰布局：画布绝对定位垫在卡片背景之下，文字始终在 DOM 里。
 * 静止时（减少动态偏好）只画一帧，不跑动画。
 */

// 由稀到密：下标越大越亮
const RAMP = ' .:-=+*#%@';
// 涟漪的振幅下限 / 上限（亮度 0–1）
const RIPPLE_FLOOR = 0.12;
const RIPPLE_CEIL = 0.92;
// 两道涟漪的角速度：一道慢、一道稍快，叠出非周期的摆动
const W1 = 0.9;
// 两张交叉的电波弧：圆心放在右上方，弧线扫过整个卡片
const ARC_RADIUS = [0.55, 0.78, 1.02, 1.3];

export function AsciiBackdrop({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dark = () => document.documentElement.classList.contains('dark');

    // 预先量一次字符宽高：网格间距按字形定，字符之间才不会互相挤
    let cellW = 8;
    let cellH = 13;
    let fontSize = 11;
    let cols = 0;
    let rows = 0;
    // 每列的字符随机种子：同一列始终偏亮或偏暗一点
    let seeds: Float32Array = new Float32Array(0);
    // 涟漪中心（相对卡片的 0–1 坐标）：偏向呼号那一块，让动静落在标题后面
    const center = { x: 0.5, y: 0.42 };

    const measure = () => {
      fontSize = Math.max(10, Math.min(12, host.clientWidth / 46));
      ctx.font = `${fontSize}px "SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      cellW = ctx.measureText('M').width || fontSize * 0.6;
      cellH = Math.round(fontSize * 1.15);
      cols = Math.max(1, Math.ceil(host.clientWidth / cellW));
      rows = Math.max(1, Math.ceil(host.clientHeight / cellH));
      seeds = new Float32Array(cols);
      for (let i = 0; i < cols; i++) seeds[i] = Math.random();
    };

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      measure();
      draw(performance.now());
    };

    const draw = (t: number) => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      const time = t / 1000;
      const isDark = dark();

      ctx.clearRect(0, 0, w, h);
      // 墨色：浅色下是近黑的蓝灰，深色下是偏青的灰白
      ctx.fillStyle = isDark ? '#E8F0F4' : '#111827';
      ctx.font = `${fontSize}px "SF Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textBaseline = 'top';

      const cx = center.x * w;
      const cy = center.y * h;
      // 让涟漪的波长跟卡片短边走：窄屏一大圈，宽屏好几圈
      const scale = Math.min(w, h) * 1.1;

      for (let r = 0; r < rows; r++) {
        const py = r * cellH + cellH / 2;
        for (let c = 0; c < cols; c++) {
          const px = c * cellW + cellW / 2;

          // 到涟漪中心的距离，按短边归一
          const dx = (px - cx) / scale;
          const dy = (py - cy) / scale;
          const d = Math.sqrt(dx * dx + dy * dy);

          // 两道向外扩散的波，沿距离推相位
          const wave =
            Math.sin(d * 16 - time * 2.2 + seeds[c] * 1.4) * 0.5 +
            Math.sin(d * 9 + time * W1 * 2 + seeds[(c * 7) % cols] * 3.1) * 0.3;

          // 交叉的电波弧：以卡片上方偏右为圆心，弧线越往下越暗
          const ax = (px - w * 0.78) / scale;
          const ay = (py - h * 0.06) / scale;
          const ad = Math.sqrt(ax * ax + ay * ay);
          let arc = 0;
          for (const rad of ARC_RADIUS) {
            const gap = Math.abs(ad - rad);
            if (gap < 0.06) arc += (1 - gap / 0.06) * 0.85;
          }

          // 整体往中心淡出：边缘留白，中间最密；两成格子直接留空，疏密才有呼吸
          if (seeds[(c * 3 + r * 5) % cols] < 0.18) continue;
          const falloff = Math.max(0, 1 - d * 0.85);

          const v = RIPPLE_FLOOR + wave * 0.5 + arc + falloff * 0.25;
          const level = Math.max(0, Math.min(1, v * RIPPLE_CEIL));
          const idx = Math.round(level * (RAMP.length - 1));
          const ch = RAMP[idx];
          if (ch === ' ') continue;

          // 亮度转透明度：密处浓、稀处淡，叠在卡片上像一张印刷底纹
          // 淡处几乎看不见、密处仍然克制：它只是一张底纹，不该抢标题
          const alpha = (isDark ? 0.09 : 0.07) * Math.pow(level, 1.6);
          ctx.globalAlpha = alpha;
          ctx.fillText(ch, c * cellW, r * cellH);
        }
      }
      ctx.globalAlpha = 1;
    };

    resize();

    let raf = 0;
    const loop = (t: number) => {
      draw(t);
      raf = window.requestAnimationFrame(loop);
    };

    const start = () => {
      window.cancelAnimationFrame(raf);
      raf = 0;
      if (reduced.matches) {
        draw(0);
      } else {
        raf = window.requestAnimationFrame(loop);
      }
    };

    const ro = new ResizeObserver(() => resize());
    ro.observe(host);

    // 切换深浅色只换颜色：重画即可
    const mo = new MutationObserver(() => draw(performance.now()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const onMotion = () => start();
    reduced.addEventListener('change', onMotion);

    start();

    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      mo.disconnect();
      reduced.removeEventListener('change', onMotion);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={['pointer-events-none absolute inset-0 select-none', className].join(' ')}
    />
  );
}
