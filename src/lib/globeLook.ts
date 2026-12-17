/**
 * cobe 地球的两套配色，跟着主题走。
 *
 * cobe 画的是一颗「被照亮的球」：它只能往更亮处加色，压不出深色。所以浅色主题
 * 不能把白球直接放在白卡上——球面、大陆、通联点会挤进同一条灰阶。
 * 白天的做法反过来：让球比卡片亮一档，大陆和蓝点才有对比；
 * 再压低 mapBrightness，大海和陆地才分得开。
 */

export type RGB = [number, number, number];

export const LOOK_DARK = {
  dark: 1 as const,
  base: [0.15, 0.16, 0.2] as RGB,
  mapBrightness: 8,
  marker: [0.3, 0.75, 1] as RGB,
  home: [1, 1, 1] as RGB,
  glow: [0.1, 0.13, 0.3] as RGB,
  diffuse: 1.2,
  /** 深底上的点要放大些才看得见 */
  markerScale: 1.6,
};

export const LOOK_LIGHT = {
  dark: 0.08 as const,
  base: [0.97, 0.98, 1] as RGB,
  mapBrightness: 1.2,
  marker: [0, 0.45, 1] as RGB,
  home: [0.11, 0.12, 0.14] as RGB,
  glow: [0.74, 0.85, 1] as RGB,
  diffuse: 1.3,
  markerScale: 1.6,
};

export type GlobeLook = typeof LOOK_DARK | typeof LOOK_LIGHT;
