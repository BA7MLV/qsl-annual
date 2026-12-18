import { startTransition, useEffect, useRef, useState } from 'react';

// Start at most one expensive card per frame, even on a jump to a section.
const pending = new Set<() => void>();
let frame: number | undefined;

function runNext() {
  const next = pending.values().next().value;
  if (next) {
    pending.delete(next);
    startTransition(next);
  }
  frame = pending.size ? requestAnimationFrame(runNext) : undefined;
}

export function useNearViewport() {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || ready) return;
    const mount = () => setReady(true);
    const enqueue = () => {
      pending.add(mount);
      frame ??= requestAnimationFrame(runNext);
    };
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      if (entries[entries.length - 1].isIntersecting) enqueue();
      else pending.delete(mount);
    }, { rootMargin: '320px 0px' });
    if (observer) observer.observe(node);
    else enqueue();
    return () => {
      observer?.disconnect();
      pending.delete(mount);
      if (!pending.size && frame !== undefined) {
        cancelAnimationFrame(frame);
        frame = undefined;
      }
    };
  }, [ready]);
  return { ref, ready };
}
