import { useEffect, useRef } from 'react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { drawCooBird } from '../lib/cooBird';

export function CooBird() {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useMediaQuery('(prefers-reduced-motion: reduce)');
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    ctx.setTransform(size, 0, 0, size, size / 2, size / 2);
    let timer = 0;
    let start = 0;
    const draw = (now: number) => {
      if (!start) start = now;
      ctx.clearRect(-.5, -.5, 1, 1);
      drawCooBird(ctx, still ? 0 : (now - start) / 1000);
      if (!still) timer = requestAnimationFrame(draw);
    };
    const observer = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(timer);
      if (entry.isIntersecting) timer = requestAnimationFrame(draw);
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(timer);
    };
  }, [still]);
  return <canvas ref={ref} width={960} height={960} aria-hidden="true"
    className="pointer-events-none absolute inset-0 h-full w-full" />;
}
