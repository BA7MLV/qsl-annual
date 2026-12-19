import type { YearStats } from '../types';
import { ease } from '../journey';

/** 每个停留点的时间：停留供阅读，转场期间推进到下一章。 */
const slot = 36 / 10;
/** 没有 10 章时保持 36 秒不变，多一个停留点（比如多一种特殊传播）就多一个时间片。 */
export const reelDuration = (last: number) => Math.round(slot * (last + 1) * 10) / 10;

export const stationName = (stats: YearStats) => stats.callsign.trim() || 'HAM';

// 沿用滚动轨迹。每章停留供阅读，转场期间推进到下一章，最后一章完整停留。
export function stepAt(seconds: number, last: number) {
  const index = Math.floor(Math.max(0, seconds) / slot);
  return Math.min(last, index + ease((seconds - (index + 1) * slot + 1.6) / 1.6));
}
