# 分享海报

页面里只有一张分享卡：**白色 3:4 竖版**。朋友圈发单图或九宫格都不裁边，发给好友也完整。

## 用户路径

1. 年度总结里点「生成分享海报」；
2. 面板里看到的就是这张卡（预览按面板大小等比缩放，所见即所得）；
3. 点「分享」可打开浏览器的分享面板（`navigator.share`，带 PNG 文件）；系统不支持分享文件时会改为下载同一张图；
4. 点「分享」右侧的下载图标可直接下载 PNG，不打开分享面板。

## 预览与分享图是同一张

`src/components/ShareSheet.tsx` 里只有一棵卡片 DOM（`src/components/Poster.tsx`）。
点分享时直接把屏幕上这张卡克隆出来渲染 PNG（`src/lib/posterImage.ts`，html-to-image，2× 像素，
约 800×1067），没有任何第二份版式。二维码是已经烘进 DOM 的 `<svg>`，克隆会把它一起带走。

## 呼号字体

卡头与卡脚的呼号用 **Times New Roman 斜体**：系统有该字体时直接用它，
没有时退到随包分发的 Tinos 斜体（度量兼容，仅拉丁子集，约 19 KB）。
截图前会 `document.fonts.load()` 等字体就绪，首次分享图里的斜体不会掉回系统衬线体。

## 导出实现的坑

`html-to-image` 克隆节点时只复制「声明在该节点样式表里的属性」，不复制继承来的自定义属性。
所以 `src/lib/posterImage.ts` 在导出前把每个元素**当前生效**的字色与材质摊成内联样式，
并在克隆根上补一份配色变量，导出完把离屏容器整个扔掉，屏幕上看到的卡片不受影响。

## Open Graph

`index.html` 预置了 `og:title` / `og:description` / `og:image`，运行时把缩略图补成当前站点的绝对地址。
把一张 478×478 的方图放到 `public/share-card.png` 即可被 Telegram、Twitter、Slack 等平台采用。
微信不读这些标签（除非接入认证服务号 JS-SDK）。
