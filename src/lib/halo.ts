// Only wait for visible cards. Below the fold, lazy components may never mount.
function hasPendingContent(root: HTMLElement) {
  return Array.from(root.querySelectorAll('[data-summary-pending]')).some(node => {
    const { top, bottom, width } = node.getBoundingClientRect();
    return width > 0 && bottom > 0 && top < window.innerHeight;
  });
}

/** Start after the visible Suspense fallbacks are gone and the charts have painted. */
export function afterSummaryPaint(root: HTMLElement, start: () => void) {
  let frame = 0;
  let stopped = false;
  let clearFrames = 0;
  const observer = new MutationObserver(schedule);

  function stop() {
    stopped = true;
    observer.disconnect();
    cancelAnimationFrame(frame);
  }

  function schedule() {
    if (!stopped && !frame) frame = requestAnimationFrame(check);
  }

  function check() {
    frame = 0;
    if (!root.isConnected || document.hidden || window.scrollY > 4) return stop();
    if (hasPendingContent(root)) {
      clearFrames = 0;
      // The observer wakes us when a placeholder is replaced, even on a slow connection.
      return;
    }
    if (document.fonts?.status === 'loading') {
      clearFrames = 0;
      void document.fonts.ready.then(schedule);
      return;
    }
    // React mounts the canvases before their effects draw the first frame.
    if (++clearFrames < 3) return schedule();
    stop();
    start();
  }

  observer.observe(root, { childList: true, subtree: true, attributeFilter: ['data-summary-pending'] });
  schedule();
  return stop;
}
