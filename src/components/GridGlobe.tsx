import { CooBird } from './CooBird';
import { isQuietYear } from '../lib/badges';
import { useMemo, useState } from 'react';
import type { Marker } from 'cobe';
import { Globe2 } from 'lucide-react';
import type { YearStats } from '../lib/types';
import { gridToLatLon } from '../lib/maidenhead';
import { LOOK_DARK, LOOK_LIGHT } from '../lib/globeLook';
import type { GlobeLook } from '../lib/globeLook';
import { useDark } from '../hooks/useDark';
import { GlobeCanvas } from './GlobeCanvas';
import { useI18n } from '../i18n';

/**
 * 电波抵达的地图：cobe 画一颗地球，点位是真日志里的网格。
 *
 * 球本身的性能与降级策略都在 GlobeCanvas 里；这里只管「哪些点是哪些、
 * 旁边配一行什么字」。只画点，不画连线：点的大小就够表达每个网格通了多少。
 * 配色跟着主题走：白天是浅灰屏 + 深蓝点，夜里是近黑屏 + 亮蓝色，两套都在 globeLook 里定好。
 */
export function GridGlobe({ stats, height = 300 }: { stats: YearStats; height?: number }) {
  const [failed, setFailed] = useState(false);
  const dark = useDark();
  const { t } = useI18n();
  const look: GlobeLook = dark ? LOOK_DARK : LOOK_LIGHT;

  const { gridPoints: points, odx } = stats;

  /**
   * 出发点只有一个：主网格（出现最多的 MY_GRIDSQUARE）。
   * 弧线与视角都以它为准。
   */
  const home = useMemo(() => {
    const ll = stats.myGrid ? gridToLatLon(stats.myGrid) : null;
    return ll ? { ...ll, grid: stats.myGrid } : null;
  }, [stats.myGrid]);

  // 点位：其余按通联次数给大小；出发点固定实心点
  const markers = useMemo<Marker[]>(() => {
    const k = look.markerScale;
    const list: Marker[] = [];
    // 出发点单独一个色：蓝点太多时，需要一个能一眼找到的锚
    if (home) list.push({ location: [home.lat, home.lon], size: 0.04 * k, color: look.home });
    for (const p of points) {
      if (home && p.grid === home.grid) continue;
      list.push({
        location: [p.lat, p.lon],
        // 0.012–0.038：再大就糊成一片，再小在大屏上看不见
        size: (0.012 + Math.min(0.026, p.count / 9000)) * k,
      });
    }
    if (odx) {
      const ll = gridToLatLon(odx.grid);
      if (ll) list.push({ location: [ll.lat, ll.lon], size: 0.034 * k });
    }
    return list;
  }, [points, home, odx, look]);

  // 出发点单独一个色标出——地图上蓝点太多，需要一个能一眼找到的锚。
  // 不在球面上挂文字标签：最远的台常和自己的位置接近对跖，两者不会同时
  // 转到正面，标签会一整个年度都看不见；球心挂呼号又会挡住陆地。
  if (!points.length && !home) {
    return (
      <div
        className="flex items-center justify-center text-xs text-[#6E6E73] dark:text-[#98989D]"
        style={{ height }}
      >
        {t('gridglobe.noGrid')}
      </div>
    );
  }

  return (
    <div className="mx-auto" style={{ width: height, maxWidth: '100%' }}>
      {failed ? (
        <div
          className="inset-panel flex flex-col items-center justify-center gap-1 border border-black/[0.06] px-6 text-center dark:border-white/[0.08]"
          style={{ aspectRatio: '1 / 1' }}
        >
          <Globe2 size={18} className="text-[#6E6E73] dark:text-[#98989D]" aria-hidden="true" />
          <div className="text-xs font-semibold">{t('gridglobe.noWebgl')}</div>
          <div className="text-[11px] leading-relaxed text-[#6E6E73] dark:text-[#98989D]">
            {t('gridglobe.noWebgl.detail', { n: points.length })}
          </div>
        </div>
      ) : (
        <div className="relative">
          <GlobeCanvas
            markers={markers}
            look={look}
            home={home}
            size={height}
            onFailedChange={setFailed}
          />
          {isQuietYear(stats) && <CooBird />}
        </div>
      )}
    </div>
  );
}
