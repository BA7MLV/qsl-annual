/**
 * 落地页首屏那块「演示数据」预览里的三个数。
 *
 * 它们来自 `public/demo/demo.adi` —— 不是编的，是那份演示日志跑完整条
 * 解析与统计路径之后的真实结果。数字写死在这里只是为了首屏不必为了三个数
 * 去拉 670 KB 的 ADIF 再跑一遍 Worker。
 *
 * `tests/demo-preview.test.ts` 会重新解析那份日志并对这三个数，改演示数据
 * 却忘了改这里时，测试会直接失败。
 */
export const DEMO_PREVIEW = {
  /** 通联过的 Maidenhead 网格数 */
  grids: 83,
  /** 演示日志按 UTC+8 统计的活跃日 */
  days: 241,
  /** 已识别的 DXCC 实体数 */
  dxcc: 72,
};
