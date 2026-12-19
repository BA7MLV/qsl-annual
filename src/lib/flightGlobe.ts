import createGlobe from 'cobe';
import type { journeyFrames } from './journey';

export function flightGlobe(canvas: HTMLCanvasElement, initial: ReturnType<ReturnType<typeof journeyFrames>>,
  dark: boolean, width: number, ratio: number) {
  return createGlobe(canvas, {
    ...initial,
    width: width, height: width, devicePixelRatio: ratio,
    mapSamples: width < 420 ? 18000 : 34000, diffuse: 1.22,
    dark: dark ? 1 : .08, mapBrightness: dark ? 5 : 1.36,
    baseColor: dark ? [.16, .25, .42] : [.94, .96, 1],
    glowColor: dark ? [.05, .14, .34] : [.78, .84, .94],
    markerColor: dark ? [.29, .98, 1] : [.02, .31, .88], markerElevation: .012,
    arcColor: dark ? [.42, .88, 1] : [.06, .36, .94], arcWidth: .74, arcHeight: .32,
  });
}
