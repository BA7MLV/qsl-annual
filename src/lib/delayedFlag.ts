/**
 * 加载态的通用规则，和框架无关：
 *
 *  - 短于 delay 的操作完全不出现加载态：出现一下就消失只会闪一下，比没有更糟。
 *  - 一旦出现，至少停留 minDuration：闪一下就走同样读不清。
 *
 * 单独放一个类而不是直接写在 hook 里，是为了能在 node 里用假计时器验这两个区间。
 */
export class DelayedFlag {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private shown = false;
  private shownAt = 0;

  constructor(
    private readonly onChange: (visible: boolean) => void,
    private readonly delay = 300,
    private readonly minDuration = 500,
    private readonly now: () => number = Date.now,
  ) {}

  get visible(): boolean {
    return this.shown;
  }

  set(active: boolean): void {
    this.clearTimer();

    if (active) {
      if (this.shown) return;
      this.timer = setTimeout(() => {
        this.timer = null;
        this.shown = true;
        this.shownAt = this.now();
        this.onChange(true);
      }, this.delay);
      return;
    }

    if (!this.shown) return;
    const elapsed = this.now() - this.shownAt;
    const left = Math.max(0, this.minDuration - elapsed);
    if (left === 0) {
      this.hide();
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.hide();
    }, left);
  }

  dispose(): void {
    this.clearTimer();
  }

  private hide() {
    this.shown = false;
    this.onChange(false);
  }

  private clearTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
