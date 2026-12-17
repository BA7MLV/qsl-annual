/**
 * 统一的加载圆环。
 *
 * 一圈 0.9s，轨道淡、缺口亮，12–16px。减少动态效果时不转，只做极轻的透明度呼吸，
 * 避免「不动的圆环」被读成装饰。
 */
export function Spinner({
  size = 14,
  className = '',
  label,
}: {
  size?: number;
  className?: string;
  /** 读屏用的说明；放在已有文字的按钮里时不必提供 */
  label?: string;
}) {
  return (
    <span
      className={['spinner', className].filter(Boolean).join(' ')}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
