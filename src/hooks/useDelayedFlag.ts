import { useEffect, useRef, useState } from 'react';
import { DelayedFlag } from '../lib/delayedFlag';

/**
 * 延迟出现 + 最短停留。
 *
 * 用法：const showSpinner = useDelayedFlag(busy, 300, 500);
 *
 * 规则在 DelayedFlag 里：短于 delay 的操作完全不出现加载态，
 * 一旦出现至少停留 minDuration，避免「闪一下」。
 */
export function useDelayedFlag(active: boolean, delay = 300, minDuration = 500): boolean {
  const [shown, setShown] = useState(false);
  const flagRef = useRef<DelayedFlag | null>(null);

  if (!flagRef.current) {
    flagRef.current = new DelayedFlag(setShown, delay, minDuration, () => performance.now());
  }

  useEffect(() => {
    const flag = flagRef.current!;
    flag.set(active);
  }, [active]);

  useEffect(() => {
    const flag = flagRef.current!;
    return () => flag.dispose();
  }, []);

  return shown;
}
