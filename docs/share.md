# 分享海报

页面里只有一张分享卡：**白色 8:5 横版**（设计稿宽 800）。横向铺开，一次放下整年的内容。

## 用户路径

1. 年度总结里点「生成分享海报」；
2. 面板里看到的就是这张卡（预览按面板大小等比缩放，所见即所得）；
3. 点「分享」可打开浏览器的分享面板（`navigator.share`，带 PNG 文件）；系统不支持分享文件时会改为下载同一张图；
4. 点「分享」右侧的复制图标可将当前海报的 PNG 图片复制到剪贴板，直接粘贴到支持图片的聊天窗口或文档；也可以用旁边的下载图标保存 PNG。两者都不会打开系统分享面板。

## 预览与分享图是同一张

`src/components/ShareSheet.tsx` 里只有一棵卡片 DOM（`src/components/Poster.tsx`）。
点分享时直接把屏幕上这张卡克隆出来渲染 PNG（`src/lib/posterImage.ts`，html-to-image，2× 像素，
800×500 的设计稿导出为 1600×1000），没有任何第二份版式。二维码是已经烘进 DOM 的 `<svg>`，克隆会把它一起带走。

## 呼号字体

卡头与卡脚的呼号用 **Times New Roman 斜体**：系统有该字体时直接用它，
没有时退到随包分发的 Tinos 斜体（度量兼容，仅拉丁子集，约 19 KB）。
截图前会 `document.fonts.load()` 等字体就绪，首次分享图里的斜体不会掉回系统衬线体。

## 导出实现的坑

`html-to-image` 克隆节点时只复制「声明在该节点样式表里的属性」，不复制继承来的自定义属性。
所以 `src/lib/posterImage.ts` 在导出前把每个元素**当前生效**的字色与材质摊成内联样式，
并在克隆根上补一份配色变量，导出完把离屏容器整个扔掉，屏幕上看到的卡片不受影响。

## Open Graph

`index.html` 预置了 `og:title` / `og:description` / `og:image`（以及同内容的 `twitter:*`），并附带微信、QQ 常读的 `itemprop="image"`、`name="image" property="og:image"` 和 `name="commonjsapi"` 别名。

`og:image` 在源文件里写死为正式域名 `https://annual.qsl.fan/cdn-cgi/image/width=1200,height=630,fit=cover,format=png/share-card.png`：构建时不知道最终部署在哪个域名，而微信、QQ 等静态抓取器不执行脚本，只会读源文件。在浏览器里分享时，`index.html` 的脚本按当前站点和窗口宽度拼出同样的 URL（宽度 600–1200、比例 8:5），再同步改写 `og:image`、`twitter:image` 和上述别名。
别名标签由 `vite.config.ts` 的 `og-image-aliases` 插件在构建时注入，不要手改 `dist/`。

## 封面是实时渲染的

站点上实际发给平台的图走 Cloudflare 的 **URL 图片变换** `/cdn-cgi/image/<参数>/<源图>`：Worker 在收到请求时拿 `public/share-card@2x.png`（2400×1260）现场缩放、裁切、转 PNG，结果再进边缘缓存。不是预先截好的成品，换源图后不用管尺寸。

- 源图固定是 2× 版本；`width=1200` 只是把源图缩到目标尺寸，`height=630` 配合 `fit=cover` 保证比例，`format=png` 避免头像被压成有损图。
- Worker 路由到 `annual.qsl.fan` 时，**Worker 级别**的图片变换设置会覆盖 zone 设置；而开启 Worker 级别 URL 变换的 `[images.url_transformations] enabled = true` 只有 wrangler 4 才认（项目当前是 3.114，`--dry-run` 会报 `Unexpected fields found in images field`）。所以目前走 zone 设置：Dashboard → Images → Transformations 为 `annual.qsl.fan` 打开。以后升级到 wrangler 4 可以把这一行加进 `wrangler.home.toml`，部署时就自动带上，不必再手点 Dashboard。
- `public/share-card.png`（1200×630）是兼容图：老卡片、以及没有 `/cdn-cgi/image/` 的环境（如 GitHub Pages 上的预览）回落到它。
- 本地 `vite preview` 没有该接口，`vite.config.ts` 会把 `/cdn-cgi/image/<参数>/<路径>` 重写到 `<路径>`，只用于本地验证。

验证线上是否生效：

```bash
curl -sI "https://annual.qsl.fan/cdn-cgi/image/width=1200,height=630,fit=cover,format=png/share-card.png" | head -3
# 期望 200 image/png；404 表示变换没开，平台会退回读不到图
```

封面是 **1200×630** 的横版图，Telegram、Twitter、Slack、Discord 等平台按 `summary_large_image` 展示。
图由脚本生成，不手改：

```bash
npm run share-card   # 输出 public/share-card@2x.png 与 public/share-card.png
```

`scripts/gen-share-card.mjs` 用本机 Chrome 无头渲染一张**左右排版**的封面：

- **左栏**：项目名 `QSL Year`、标题「我的年度电波总结」、一句简介（LoTW / ADIF、本地生成、零后端），以及链接 `ba7mlv.github.io/qsl-annual`。
- **右栏**：设备壳层里一张**真实的应用总览截图**，由脚本借 CDP 载入演示日志后现场截图；截图按 1.85 倍放大后再由窗口裁切，保证 `BA7MLV 的 2026年度总览` 和 DXCC 卡在缩略图尺寸下仍然清楚。

封面不放浮动的数据卡、抖动纹理或页脚；所有数字都来自截图本身。先按 2× 出图再缩到 1200×630，改配色或文案改脚本里的常量或 HTML，重新跑一遍即可。构建时 `public/` 会被原样复制到 `dist/`，所以 `share-card.png` 跟着部署走。

脚本不会自己起服务，跑之前先 `npx vite build && npx vite preview --port 5290`。

微信不读这些标签（除非接入认证服务号 JS-SDK）。
