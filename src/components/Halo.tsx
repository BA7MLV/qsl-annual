import { useEffect, useRef, useState } from 'react';
import { afterSummaryPaint } from '../lib/halo';
import type { View } from '../store';

/** A single radio wave on the journey-to-summary transition, never on a cached reload. */
export function Halo({ view }: { view: View }) {
  const previous = useRef(view);
  const [playing, setPlaying] = useState(false);
  const finish = useRef<() => void>();

  useEffect(() => {
    const from = previous.current;
    previous.current = view;
    if (view !== 'summary' || from !== 'journey') return;
    const root = document.getElementById('annual-summary');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!root || reduced.matches || document.hidden) return;

    const cancelWait = afterSummaryPaint(root, () => setPlaying(true));
    // Don't interrupt someone who has already moved on while the page was loading.
    const onScroll = () => { if (window.scrollY > 4) cancel(); };
    const cancel = () => {
      cancelWait();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointerdown', cancel);
      document.removeEventListener('visibilitychange', cancel);
      reduced.removeEventListener('change', cancel);
      finish.current = undefined;
      setPlaying(false);
    };
    finish.current = cancel;
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointerdown', cancel);
    document.addEventListener('visibilitychange', cancel);
    reduced.addEventListener('change', cancel);
    return cancel;
  }, [view]);

  if (!playing || view !== 'summary') return null;
  return (
    <div aria-hidden="true" className="summary-halo">
      <div className="summary-wave" onAnimationEnd={() => finish.current?.()} />
    </div>
  );
}
