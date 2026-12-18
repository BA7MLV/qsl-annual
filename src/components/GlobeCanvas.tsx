import { useEffect, useRef } from 'react';
import createGlobe from 'cobe';
import type { Globe, Marker } from 'cobe';
import type { GlobeLook } from '../lib/globeLook';
import { initialPhi } from '../lib/globeGeo';
import type { LatLon } from '../lib/globeGeo';
import { useI18n } from '../i18n';

/**
 * 一块只负责「画球」的屏：cobe 的 canvas + 视觉控制，不掺业务文案。
 *
 * 这颗球是 WebGL 画满整个圆的，纯 fill-rate 开销：软件渲染的环境里一帧要
 * 200ms 以上，有 GPU 的设备才正常。所以：
 *  - 只在滚进视口时转（IntersectionObserver），离开或切到后台就停，停住时一帧都不重画；
 *  - reduced-motion 下不自动转 仍可手动旋转；
 *  - 尺寸真的变了（≥8px）才重建，重建前 destroy 旧上下文，不泄漏 WebGL context；
 *  - 主题切换换一套配色重建一次，不动转角。
 * 没有 WebGL 时把 failed 交给调用方，让它自己决定退化文案。
 */

export function GlobeCanvas({
  markers,
  look,
  home,
  size,
  swing = true,
  className = '',
  onFailedChange,
}: {
  markers: Marker[];
  look: GlobeLook;
  home: LatLon | null;
  size: number;
   /** 手动旋转前缓慢来回摆；关掉则不自动摆动 */
  swing?: boolean;
  className?: string;
  onFailedChange?: (failed: boolean) => void;
}) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const { t } = useI18n();
  // 回调放 ref 里：父组件每次渲染都会传一个新的内联函数，不该因此重建地球
  const failedRef = useRef(onFailedChange);
  failedRef.current = onFailedChange;

  // 换主题或重建 canvas 时保留视角；只有「我的网格」变了才重新摆位。
  const homeKey = home ? `${home.lat},${home.lon}` : '';
  const viewRef = useRef<{
    homeKey: string;
    phi: number;
    theta: number;
    elapsed: number;
    manual: boolean;
  } | null>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const host = hostRef.current;
    if (!stage || !host) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // cobe 在没有 WebGL 时悄悄返回一个空壳，不会抛错；这里先自己探一次。
    // 探完立刻释放上下文：浏览器对 WebGL 上下文有硬上限，白占一个会挤掉真图表。
    const probe = document.createElement('canvas');
    const probeGl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!probeGl) {
      failedRef.current?.(true);
      return;
    }
    probeGl.getExtension('WEBGL_lose_context')?.loseContext();

    let globe: Globe | null = null;
    const base = initialPhi(home);
    const view = viewRef.current?.homeKey === homeKey
      ? viewRef.current
      : (viewRef.current = { homeKey, phi: base, theta: 0.28, elapsed: 0, manual: false });

    const build = () => {
      const box = stage.getBoundingClientRect();
      const px = Math.max(180, Math.round(Math.min(box.width, box.height)));
      // 先放掉上一条 WebGL 上下文，再换新 canvas：不 destroy 会一直漏 context
      globe?.destroy();
      globe = null;
      // 每次重建换一块新 canvas：cobe 会把自己的包装层插在 canvas 外层，
      // 复用同一块 canvas 会让包装层一层套一层。
      host.replaceChildren();
      const canvas = document.createElement('canvas');
      canvas.className = 'block h-full w-full';
      canvas.setAttribute('aria-hidden', 'true');
      host.appendChild(canvas);
      try {
        globe = createGlobe(canvas, {
          devicePixelRatio: dpr,
          width: px,
          height: px,
          phi: view.phi,
          theta: view.theta,
          dark: look.dark,
          diffuse: look.diffuse,
          // 留一点边：球不要顶到圆角边框上，否则外面那圈光被切掉
          scale: 0.92,
          mapSamples: 16000,
          mapBrightness: look.mapBrightness,
          // cobe 的色值都是 0–1；这里的取值对着设计 token 调过
          baseColor: look.base,
          markerColor: look.marker,
          glowColor: look.glow,
          markers,
          markerElevation: 0.02,
        });
        failedRef.current?.(false);
      } catch {
        failedRef.current?.(true);
      }
    };

    let raf = 0;
    let visible = false;
    let dirty = false;
    let drag: { id: number; x: number; y: number } | null = null;
    const canSwing = () => swing && !reduced && !view.manual && !drag;
    // 只累计「真的在转」的时间：滚出视口时停下，回来接着摆，不会跳相位
    let last = 0;
    const tick = (now: number) => {
      raf = 0;
      if (canSwing()) {
        if (last) view.elapsed += now - last;
      last = now;
        // 幅度 0.35 rad 一个来回约 48 秒。
        view.phi = base + Math.sin((view.elapsed / 48000) * Math.PI * 2) * 0.35;
        dirty = true;
      }
      if (dirty) {
        globe?.update({ phi: view.phi, theta: view.theta });
        dirty = false;
      }
      start();
    };
    const start = () => {
      if (raf || !globe || !visible || document.hidden || (!dirty && !canSwing())) return;
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      last = 0; // 下次启动时重新起算，别把停住的那段空白算进相位
      if (!raf) return;
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const rotate = (dPhi: number, dTheta = 0) => {
      view.manual = true;
      view.phi = (view.phi + dPhi) % (Math.PI * 2);
      view.theta = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, view.theta + dTheta));
      dirty = true;
      start();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!globe || drag || !e.isPrimary || e.button !== 0) return;
      stage.focus({ preventScroll: true });
      stage.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      last = 0;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (dx || dy) rotate(dx * 0.01, dy * 0.01);
    };
    const endDrag = (e: PointerEvent) => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      start();
    };
    const onWheel = (e: WheelEvent) => {
      // 先点击或用 Tab 聚焦地图才接管滚轮 普通页面滚动不受影响。
      if (!globe || document.activeElement !== stage || e.ctrlKey || e.metaKey || !e.cancelable) return;
      const unit = e.deltaMode;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!delta) return;
      e.preventDefault();
      const pixels = delta * (unit === 1 ? 16 : unit === 2 ? stage.clientHeight : 1);
      rotate(Math.max(-80, Math.min(80, pixels)) * 0.005);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!globe || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      switch (e.key) {
        case 'ArrowLeft': rotate(-0.15); break;
        case 'ArrowRight': rotate(0.15); break;
        case 'ArrowUp': rotate(0, -0.15); break;
        case 'ArrowDown': rotate(0, 0.15); break;
        default: return;
      }
      e.preventDefault();
    };

    build();

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('lostpointercapture', endDrag);
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('keydown', onKeyDown);

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries.some((e) => e.isIntersecting);
        if (visible) start();
        else stop();
      },
      { rootMargin: '120px' },
    );
    io.observe(stage);

    const onVis = () => {
      if (document.hidden) stop();
      else start();
    };
    document.addEventListener('visibilitychange', onVis);

    // 容器宽度跟着窗口变：尺寸真的变了才重建，静止时不碰
    let lastW = Math.round(stage.getBoundingClientRect().width);
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (Math.abs(w - lastW) < 8) return;
      lastW = w;
      build();
      if (visible) start();
    });
    ro.observe(stage);

    return () => {
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('lostpointercapture', endDrag);
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('keydown', onKeyDown);
      if (drag && stage.hasPointerCapture(drag.id)) stage.releasePointerCapture(drag.id);
      stop();
      globe?.destroy();
      host.replaceChildren();
    };
  }, [markers, look, home, homeKey, swing]);

  return (
    <div
      ref={stageRef}
      tabIndex={0}
      role="group"
      aria-label={t('globe.aria')}
      className={[
        'relative cursor-grab touch-pan-y touch-pinch-zoom select-none overflow-hidden rounded-panel active:cursor-grabbing',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-apple-blue',
        className,
      ].join(' ')}
      // 球是圆的：宽高始终 1:1。窄屏上宽度被卡片夹住时，高度跟着收，
      // 不把方形的画面拉成竖椭圆。
      style={{ width: size, maxWidth: '100%', aspectRatio: '1 / 1' }}
    >
      <div ref={hostRef} className="absolute inset-0" />
    </div>
  );
}
