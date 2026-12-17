import type { YearStats } from '../types';
import { ease } from '../journey';

export const duration = 36;
export const stationName = (stats: YearStats) => stats.callsign.trim() || 'HAM';

// 沿用滚动轨迹。每章停留供阅读，转场期间推进到下一章，最后一章完整停留。
export function stepAt(seconds: number, last: number) {
  const slot = duration / (last + 1);
  const index = Math.floor(Math.max(0, seconds) / slot);
  return Math.min(last, index + ease((seconds - (index + 1) * slot + 1.6) / 1.6));
}
