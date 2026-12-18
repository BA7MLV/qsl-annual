/**
 * 系统现在画的是哪种滚动条：占布局的传统滚动条，还是浮在内容上的覆盖式滚动条。
 *
 * 网页读不到系统的设置本身，只能读到浏览器把它实现成了什么。所以这里不按平台猜，
 * 而是量：一个一直有滚动条的探针元素，如果它少了宽度，说明浏览器画的是传统滚动条
 * （macOS 选「始终显示」或插了鼠标、多数 Windows 浏览器）；没少就是覆盖式（「滚动时显示」）。
 *
 * 量一次不够：macOS 的「根据鼠标或触控板自动」会随插拔设备换一种画法。窗口尺寸变了
 * 或重新获得焦点时再量一次（见 subscribeScrollbarStyle）。
 */

export type ScrollbarStyle = 'classic' | 'overlay' | 'styled';

const STYLE_EVENT = 'qsl:scrollbar-style';

export function probeScrollbarStyle(): ScrollbarStyle {
  if (typeof document === 'undefined') return 'overlay';
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:absolute;top:-9999px;left:0;width:100px;height:100px;overflow:scroll;pointer-events:none;';
  document.documentElement.appendChild(probe);
  const gutter = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  if (gutter === 0) return 'overlay';
  // 15 上下是经典滚动条（macOS 15、Windows 17）；更窄的是 Windows 11「覆盖式但占布局」的细条：
  // 同样占宽度，同样该藏。
  return gutter >= 10 ? 'classic' : 'styled';
}

/**
 * 整页标尺要不要藏掉浏览器自己那条：一律藏。
 *
 * 页面右侧已经有 ScrollArea 的整页标尺，原生那条再画出来（覆盖式在滚动时也会出现）
 * 就是并排的两条。早先在「覆盖式」下留着原生那条，是为了少一层合成绘制；
 * 代价就是两条滚动条同时出现，这条理由不足以留下它。
 */
export function hideNative(_style: ScrollbarStyle): boolean {
  return true;
}

/** 量一次并写进 <html data-scrollbars> 与 <html data-scrollbar-native>；真的变了才广播 */
export function refreshScrollbarStyle(): ScrollbarStyle {
  const next = probeScrollbarStyle();
  const root = document.documentElement;
  const prev = root.dataset.scrollbars as ScrollbarStyle | undefined;
  root.dataset.scrollbarNative = hideNative(next) ? 'hidden' : 'shown';
  if (prev !== next) {
    root.dataset.scrollbars = next;
    // 从改动之后才广播：这时的订阅者房间里已经是新画法。首次（没有 prev）不广播。
    if (prev) window.dispatchEvent(new CustomEvent(STYLE_EVENT));
  }
  return next;
}

/** main.tsx 在挂载前先量一次，ScrollArea 首次挂载就按真实结果画，不会先画错一帧 */
export function getScrollbarStyle(): ScrollbarStyle {
  if (typeof document === 'undefined') return 'overlay';
  const root = document.documentElement;
  // 以 <html data-scrollbars> 为准：headless 里 CSS 造的槽位归 styled 管；main.tsx 量过一次才写这个
  const current = root.dataset.scrollbars;
  if (current === 'classic' || current === 'overlay' || current === 'styled') return current;
  const next = refreshScrollbarStyle();
  if (root.dataset.scrollbars !== next) root.dataset.scrollbars = next;
  return next;
}

export function subscribeScrollbarStyle(onChange: () => void): () => void {
  const remeasure = () => refreshScrollbarStyle();
  window.addEventListener('resize', remeasure);
  window.addEventListener('focus', remeasure);
  window.addEventListener(STYLE_EVENT, onChange);
  return () => {
    window.removeEventListener('resize', remeasure);
    window.removeEventListener('focus', remeasure);
    window.removeEventListener(STYLE_EVENT, onChange);
  };
}
