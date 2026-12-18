import { useEffect, useState } from 'react';
import { useI18n, t } from '../i18n';
import { qrMatrix, siteUrl } from '../lib/qrcode';
import type { QrMatrix } from '../lib/qrcode';

/**
 * 站点二维码。
 *
 * 以 SVG 形式输出（每个模块一个 rect），而不是 <canvas> 或 <img>：
 * 导出海报用的 html-to-image 会克隆 DOM，<canvas> 需要转 dataURL 再等图片解码，
 * 内联 <img> 又会在克隆后卡住等待加载，两者都会让「下载 PNG」永远停在渲染中。
 * 纯 SVG 是静态标记，克隆与序列化都是同步的，导出稳定。
 */
export function QrCode({
  size = 68,
  modules,
}: {
  /** 显示边长（px） */
  size?: number;
  /** 预生成的模块矩阵（行 × 列，true 为黑块）；不传则按当前站点地址生成 */
  modules?: QrMatrix;
}) {
  const [matrix, setMatrix] = useState<QrMatrix | null>(modules ?? null);
  const { lang } = useI18n();

  useEffect(() => {
    if (modules) {
      setMatrix(modules);
      return;
    }
    let cancelled = false;
    // 与导出共用同一个矩阵：下载海报前会 await 它，导出时不会取到半成品
    void qrMatrix().then((grid) => {
      if (!cancelled) setMatrix(grid);
    });
    return () => {
      cancelled = true;
    };
  }, [modules]);

  if (!matrix) {
    // 生成中或失败：留一块白底，不影响海报其余部分
    return <div aria-hidden="true" style={{ width: size, height: size }} className="bg-white" />;
  }

  const count = matrix.length;
  // 静区留 2 格，扫码更稳
  const quiet = 2;
  const total = count + quiet * 2;
  const rects: string[] = [];
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (matrix[y][x]) rects.push(`M${x + quiet} ${y + quiet}h1v1h-1z`);
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={t(lang, 'qr.aria', { url: siteUrl() })}
      /* 导出器按这个属性等二维码挂载（lib/posterImage.ts），不依赖会随语言变化的 aria-label */
      data-qr=""
      className="block"
    >
      <rect width={total} height={total} fill="#FFFFFF" />
      <path d={rects.join('')} fill="#0B0B0D" />
    </svg>
  );
}
