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
 * 整页标尺要不要藏掉浏览器自己那条：量出「传统」时藏（否则会占掉 15px 宽度，
 * 整块版式横移）；量出「覆盖式」时留着——它本来就不占宽度，又不常出现，
 * 那时藏掉浏览器那条等于在原生滚动上覆盖绘制（合成器合成），能少一层。
 */
export function hideNative(style: ScrollbarStyle): boolean {
  // 只在「量出来占宽度」时藏。匹配到的窗口里，styled 那种（styled 滚动条会把覆盖式也变成占宽度的）一样按传统处理。
  return style === 'classic' || style === 'styled';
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
