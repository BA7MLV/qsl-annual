import { useEffect, useState } from 'react';

/**
 * 订阅一条媒体查询。整站是客户端渲染，首次取值就是真实值，
 * 因此「窄屏用 sheet、宽屏用原样」不会先画错一种再换过来。
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(query).matches,
  );

  useEffect(() => {
    const mq = window.matchMedia(query);
    const sync = () => setMatches(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [query]);

  return matches;
}
