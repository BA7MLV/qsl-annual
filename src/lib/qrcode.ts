/**
 * 海报上展示、并编进二维码的站点地址。
 *
 * 取当前页面的目录并去掉文件名与查询串：
 * 部署在 GitHub Pages 子路径（/qsl-annual/）或自定义域名下，扫出来都指向首页。
 */
export function siteUrl(): string {
  if (typeof window === 'undefined') return 'https://qsl.fan';
  const { origin, pathname } = window.location;
  const dir = pathname.replace(/[^/]*$/, '');
  return `${origin}${dir}`;
}

/** 二维码模块矩阵，true 为黑块。行 × 列，已含标准静区之外的纯矩阵。 */
export type QrMatrix = boolean[][];

let matrixJob: Promise<QrMatrix | null> | null = null;

/**
 * 按站点地址生成二维码矩阵（按需动态加载 qrcode，只做一次）。
 *
 * 导出海报之前要 await 它：卡片挂载到能下载之间只有几百毫秒，
 * 二维码是异步生成的，早一步截图就会得到一块空白。
 */
export function qrMatrix(): Promise<QrMatrix | null> {
  if (matrixJob) return matrixJob;
  matrixJob = (async () => {
    try {
      const QR = await import('qrcode');
      const qr = QR.create(siteUrl(), { errorCorrectionLevel: 'M' });
      const data = qr.modules.data as Uint8Array;
      const count = qr.modules.size;
      const grid: QrMatrix = [];
      for (let y = 0; y < count; y++) {
        const row: boolean[] = [];
        for (let x = 0; x < count; x++) row.push(data[y * count + x] === 1);
        grid.push(row);
      }
      return grid;
    } catch {
      // 失败就不显示二维码，不让它拖住海报的其余部分
      return null;
    }
  })();
  return matrixJob;
}
