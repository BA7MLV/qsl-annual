<div align="center">

# QSL Year | 业余无线电年度总结

**把一年的通联日志，变成一份可以分享的年度报告**

从 ARRL LoTW 拉取日志，或导入本地 ADIF 文件，在浏览器里查看年度统计、地球地图与趣味称号，再导出海报或短片。

[![CI](https://img.shields.io/github/actions/workflow/status/BA7MLV/qsl-annual/ci.yml?label=CI&logo=github&logoColor=white)](https://github.com/BA7MLV/qsl-annual/actions/workflows/ci.yml)
[![Deploy](https://img.shields.io/github/actions/workflow/status/BA7MLV/qsl-annual/deploy.yml?label=Pages&logo=githubpages&logoColor=white)](https://github.com/BA7MLV/qsl-annual/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-20-339933?logo=nodedotjs&logoColor=white)](.github/workflows/ci.yml)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](tsconfig.json)

<p align="center">
🇨🇳 简体中文 | 🇺🇸 <a href="./README.en.md">English</a>
</p>

<p align="center">
<a href="https://ba7mlv.github.io/qsl-annual/">在线体验</a> |
<a href="#快速开始">快速开始</a> |
<a href="#隐私与本地缓存">隐私</a> |
<a href="#安装与本地开发">本地开发</a> |
<a href="#部署">部署</a>
</p>

</div>

![桌面端年度总览](docs/images/desktop-summary.png)

## 目录

- [功能特性](#功能特性)
- [截图](#截图)
- [快速开始](#快速开始)
- [使用说明](#使用说明)
- [导入前的小提示](#导入前的小提示)
- [隐私与本地缓存](#隐私与本地缓存)
- [安装与本地开发](#安装与本地开发)
- [部署](#部署)
- [实现与目录](#实现与目录)
- [称号从哪里来？](#称号从哪里来)
- [贡献](#贡献)
- [致谢](#致谢)
- [许可](#许可)

## 功能特性

- **两种日志来源**：LoTW 账号在线拉取，或本地 `.adi` / `.adif` / `.txt` 导入（最大 200 MB）。
- **纯本地运算**：解析、统计、地图与海报都在浏览器里完成，服务器不会存储您的任何数据。
- **流式解析器**：按 ADIF 字段声明的字节长度读取 `Uint8Array`，大日志分片进入 Web Worker，界面实时显示进度；流式响应不超过 1 MiB 时直接在主线程内联解析。
- **完整的年度画像**：QSO / QSL 数量与确认率、频段与模式分布、24 小时节奏、DXCC、卫星与 EME、Maidenhead 网格地图、最远通联（ODX）。
- **滚动式回顾**：随滚动逐章推进的地球动画，把「通联量 → 节奏 → 频段 → 足迹」讲一遍。
- **趣味称号**：12 条规则从真实字段算分，不随机，输出 1 个主称号与最多 3 个副徽章。
- **两种分享物**：横版或竖版 PNG 海报（1600×1000 或 1000×1600），以及 36 秒 16:9 分享短片（浏览器内录制，可选配乐）。
- **可验证构建**：GitHub Actions 构建并发布到 Pages，同时生成 SLSA 构建溯源证明。

## 截图

| 滚动回顾 | 分享海报 |
| --- | --- |
| ![滚动回顾](docs/images/desktop-journey.png) | ![分享面板](docs/images/desktop-share.png) |

| 年度海报导出图 | 频段与活跃日 |
| --- | --- |
| ![海报](docs/images/share-poster.png) | ![图表](docs/images/desktop-summary-charts.png) |

<details>
<summary>手机端截图</summary>

<br>

| 总览 | 详情 | 分享 |
| --- | --- | --- |
| ![手机总览](docs/images/mobile-summary.png) | ![手机详情](docs/images/mobile-summary-detail.png) | ![手机分享](docs/images/mobile-share.png) |

</details>

## 快速开始

### 在线使用

在本地开发模式下，点击「载入演示日志」即可用内置的 2,420 条模拟记录（台站呼号 BA7MLV）走完整流程，不需要账号。

### 三步拿到报告

1. **选择日志来源。** 开发模式可点「载入演示日志」；有日志可选「本地 ADIF」，拖入 `.adi`、`.adif` 或内容为 ADIF 的 `.txt` 文件；也可以选「LoTW 账号」，填写 LoTW 凭据与起始日期，并决定是否只拉取已确认的 QSL。
2. **浏览年度报告。** 选择日志中已有的年份，查看通联与确认数量、频段 / 模式分布、通联时段、DXCC、卫星排名、网格地图与 ODX。
3. **分享。** 点「生成分享海报」选择 8:5 横版或 5:8 竖版，点「分享」调用系统分享面板（不支持时退回下载），也可用旁边的复制图标直接复制 PNG 或下载保存；点「生成分享视频」可在本机录制 36 秒横屏短片。

> [!NOTE]
> 应用会把最近一次的聚合结果存在 IndexedDB，刷新后可直接继续查看；原始 ADIF 与 LoTW 密码不会写入。

## 使用说明

### 日志来源

| 来源 | 说明 | 是否需要代理 |
| --- | --- | --- |
| 开发版演示 | `demo/demo.adi`，与真实日志走同一套解析流程 | 否 |
| 本地文件 | 浏览器分片读取，最大 200 MB，文件不上传 | 否 |
| LoTW 拉取 | 凭据经同仓库开源的 Cloudflare Worker 内存透传至 `lotw.arrl.org` | 是 |

LoTW 拉取失败时，可以先在 LoTW 导出 `lotwreport.adi` 再从本地导入，统计结果完全一致。只拉取已确认的 QSL（`qso_qsl=yes`）时，报告反映的是筛选后的记录。

清空起始日期可查询全部历史。应用将 LoTW 的上传或确认接收起点设为 1900-01-01，避免默认接收时间窗口漏掉旧记录。选定起始日期时，按本地通联时间筛选。

DXCC 按对方的有效编号去重。与本站同属一个实体的通联也计入。LoTW 未确认记录可能只有本站编号 `MY_DXCC`，缺少对方的 `DXCC`。这些记录计入 QSO 总数。全部缺少对方编号时，报告隐藏 DXCC 统计。

### 分享物

- **海报**：横版导出为 1600×1000 PNG，竖版为 1000×1600 PNG。预览与导出是同一棵 DOM，所见即所得；二维码在导出前已烘进 DOM。
- **短片**：16:9、36 秒，用 `MediaRecorder` 在画布上录制，优先 MP4（H.264 + AAC），不支持时退到 WebM（VP8 + Opus）；可选配乐《频率上见》（`public/reel/73.mp3`）。生成期间需保持页面在前台。

## 导入前的小提示

- **想看地图和最远距离？** 导出时尽量保留对方的 `GRIDSQUARE` 和自己的 `MY_GRIDSQUARE`。没有可用网格时，地图或 ODX 可能不完整。

年度最远通联（ODX）按两台网格中心之间的大圆距离排名，同时分列地面、卫星、月反三类最远记录。卫星和月反的数值仅表示地表距离。优先使用双方单一网格，缺失时取对应 VUCC 列表的第一个有效网格。缺少本方网格时，最多为每年 20,000 条候选按当年最常用的本方网格补算，并标记为估算。
- **想看卫星排名？** 请保留 `SAT_NAME`。只有 `PROP_MODE=SAT` 而没有卫星名称的记录会计入卫星通联总数，但不参与排名。
- **通联过月球或卫星？** 有相关记录时，导入完成后的引导卡片和年度报告都会显示「电波抵达太空」，并区分月球反射（`PROP_MODE=EME`）、国际空间站（ISS）和其他卫星。
- **怎么确认日志是完整的？** 拉取后应用会校验 ARRL 给出的两个标记：文件必须以 `<APP_LoTW_EOF>` 结尾，且记录数要与头部 `APP_LoTW_NUMREC` 声明一致（判据同 DecoDXLog、Aurora 等开源实现），同时参考 `Content-Length`。不完整时会自动重试一次，仍失败则明确报错，不会用半份日志生成报告。

## 隐私与本地缓存

| 路径 | 应用如何处理 |
| --- | --- |
| 本地文件 | 在浏览器中分片读取，不上传文件。 |
| LoTW 拉取 | 浏览器以 POST 请求体向代理发送凭据；代理按 LoTW 接口要求，把凭据放入发往 ARRL 的 HTTPS 请求查询参数，并将 ADIF 响应流式转回浏览器。请只使用可信的代理；不想经代理传递密码时，请使用本地导入。 |
| IndexedDB | `qsl-annual` 的 `session/last-result` 保存最近一次汇总，包含呼号、网格等报告信息，但不保存原始 ADIF 或 LoTW 密码。 |
| `localStorage` | `qsl-theme` 保存浅色 / 深色偏好，`qsl-lang` 保存界面语言（zh / hk / en / ja）。 |

仓库自带的 [Cloudflare Worker](worker/src/index.ts) 不写入应用日志，也不使用持久化存储；[部署配置](worker/wrangler.toml) 关闭了 Worker 可观测性，并按 `ALLOWED_ORIGINS` 做来源白名单。

> [!IMPORTANT]
> 部署自己的代理后，请把 `ALLOWED_ORIGINS` 改成你的前端来源，并把实际地址通过 `VITE_LOTW_PROXY` 注入构建；否则线上仍会使用默认代理。

要删除本地数据，打开右上角菜单，选择「关于隐私」→「清除缓存并重载」。该操作也会尝试清除当前站点的 Cache Storage 与 IndexedDB；若未清除，可用浏览器的站点数据设置手动删除。

## 安装与本地开发

使用 **Node.js 20**（与 GitHub Actions 一致）和 npm。在项目根目录运行：

```bash
npm ci
npm run dev
```

打开 <http://localhost:5173>。本地导入和内置演示不需要启动代理。

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器（5173）。 |
| `npm test` | 运行单元测试（9 个文件、70 个用例），覆盖 ADIF 解析、年度统计、网格计算、称号、LoTW 校验与 i18n。 |
| `npm run test:watch` | 监听变更并重新运行测试。 |
| `npm run typecheck` | 检查前端 TypeScript 类型。 |
| `npm run worker:typecheck` | 检查 LoTW 代理的 TypeScript 类型。 |
| `npm run build` | 检查前端类型并构建到 `dist/`。 |
| `npm run preview` | 在本地预览已构建的静态站点。 |
| `npm run worker:dev` | 在本机 8787 端口启动 Wrangler 开发实例。 |
| `npm run worker:deploy` | 部署 Cloudflare Worker。 |
| `npm run fixture:big` | 生成 20,000 条压测日志。 |

### 本地调试 LoTW

在一个终端运行 `npm run worker:dev`，在另一个终端运行 `npm run dev`。默认情况下，Vite 将前端的 `/lotw` 请求转发给 `http://127.0.0.1:8787` 上的 Wrangler Worker。

### 演示与压测数据

[内置演示日志](demo/demo.adi) 包含 2,420 条模拟记录（2025 年 970 条、2026 年 1,450 条，含中文注释、卫星与 EME 通联），与真实日志走同一套解析流程。生成器按 `0.6 / 0.4` 分配两年，每年再额外补 10 条 EME 记录，所以传入 2400 会得到 2,420 条。可用以下命令重新生成，或生成压测文件：

```bash
node scripts/gen-adif.mjs 2400 demo/demo.adi
npm run fixture:big
```

将生成的 `demo/big-sample.adi` 拖进导入区，可查看读入字节数、记录数和处理阶段。

### README 截图

[`scripts/readme-shots.mjs`](scripts/readme-shots.mjs) 用无头 Chrome（macOS 默认路径）驱动公开界面生成 `docs/images/` 下的截图：

```bash
npm run build
npm run preview -- --port 5290
node scripts/readme-shots.mjs http://localhost:5290/ docs/images
```

## 部署

### 静态前端

```bash
npm run build
```

把 `dist/` 发布到任意静态托管服务即可。构建时可用 `VITE_BASE` 指定资源前缀：GitHub Pages 项目页需要 `/<repo>/`，自定义域名设为 `/`。

若使用 GitHub Pages，在仓库 **Settings → Pages → Source** 选择 **GitHub Actions**。[部署工作流](.github/workflows/deploy.yml) 在推送到 `main` 或手动触发时运行类型检查、单元测试与构建，发布 Pages，并生成构建溯源证明（`actions/attest-build-provenance`）。

| 仓库变量 | 用途 |
| --- | --- |
| `BASE_PATH` | 覆盖构建的 `VITE_BASE`；不设时按 `/<repo>/` 生成。 |
| `LOTW_PROXY` | 代理地址，构建时注入 `VITE_LOTW_PROXY`。 |

### 可选：自托管 LoTW 代理

在 [worker/wrangler.toml](worker/wrangler.toml) 中通过 `ALLOWED_ORIGINS` 配置前端来源（协议、域名及非默认端口，不含页面路径），并检查 `ALLOWED_ORIGIN_SUFFIXES` 是否适用于你的部署。使用已认证的 Wrangler 在项目根目录运行 `npm run worker:deploy`，再把实际 Worker 地址注入前端构建：

```bash
VITE_LOTW_PROXY=https://<YOUR_WORKER>.workers.dev npm run build
```

未配置 `VITE_LOTW_PROXY` 时，生产构建默认使用 `https://qsl-annual-lotw-proxy.qsl.fan`。如果代理不可用或拒绝当前来源，本地导入仍可使用。

若通过 GitHub Actions 自动发布代理，在仓库的 Actions 配置中填写：

| 名称 | 类型 | 用途 |
| --- | --- | --- |
| `ENABLE_WORKER` | Variable | 设为 `true` 才运行 Cloudflare Worker 部署任务。 |
| `CLOUDFLARE_API_TOKEN` | Secret | Wrangler 部署使用的 API 令牌。 |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | Cloudflare 账号 ID。 |

只部署前端时无需设置 Cloudflare Secrets。

## 实现与目录

前端采用 React 18、TypeScript、Vite 和 Tailwind CSS。结果页用 Chart.js 绘制图表、用 cobe 渲染地球，海报由 html-to-image 在浏览器内导出。界面采用 Bento 卡片布局，支持深色主题、系统语言跟随与减少动效偏好；按钮和动效样式集中在 [`src/index.css`](src/index.css)。

<!-- Experimental: if rendering fails, preview on GitHub -->
```mermaid
graph TD
    A[导入 ADIF 或 LoTW] --> B[分片读取]
    B --> C[解析与聚合 / Web Worker]
    C --> D[年度统计与称号]
    D --> E[滚动回顾 + Bento 总览]
    E --> F[PNG 海报 / 分享短片]
```

| 路径 | 职责 |
| --- | --- |
| [`src/lib/adif.ts`](src/lib/adif.ts) | 流式解析器在 `Uint8Array` 上按字段声明的字节长度读取，跳过统计不需要的字段；值中的 `<` 或 `>` 不会被当作新标签。 |
| [`src/workers/adif.worker.ts`](src/workers/adif.worker.ts)、[`src/lib/parserClient.ts`](src/lib/parserClient.ts) | 在 Web Worker 中读取分片、解析并聚合，向界面报告进度；流式响应不足 1 MiB 时改走主线程内联解析。 |
| [`src/lib/stats.ts`](src/lib/stats.ts)、[`src/lib/maidenhead.ts`](src/lib/maidenhead.ts) | 按年份聚合；将 Maidenhead 网格转为经纬度，用 Haversine 公式计算大圆距离。 |
| [`src/lib/badges.ts`](src/lib/badges.ts) | 根据年度指标评选主称号与副徽章。 |
| [`src/components/`](src/components/) | 日志导入、滚动回顾、Bento 报告、地球地图、海报与短片界面。 |
| [`src/lib/posterImage.ts`](src/lib/posterImage.ts)、[`src/lib/reel/`](src/lib/reel/) | 海报 PNG 导出与短片录制、分镜编排。 |
| [`src/i18n/`](src/i18n/) | 简体中文 / 繁體中文（香港）/ 英 / 日四语字典，缺键回落到简体中文。 |
| [`src/lib/lotw.ts`](src/lib/lotw.ts)、[`src/lib/lotwIntegrity.ts`](src/lib/lotwIntegrity.ts)、[`worker/`](worker/) | LoTW 客户端、下载完整性校验与可选的无状态 Cloudflare 代理。 |
| [`scripts/gen-adif.mjs`](scripts/gen-adif.mjs)、[`tests/`](tests/) | 演示与压测日志生成脚本、单元测试。 |

## 称号从哪里来？

称号依据日志统计，不随机生成。命中的规则按加权分数排序，得分最高的是主称号，随后最多三项是副徽章；不足时用「波段常客」补齐。完整规则见 [`src/lib/badges.ts`](src/lib/badges.ts)。

| 称号 | 触发条件 |
| --- | --- |
| 咕咕咕 | 全年 1–30 次通联且只有 1–7 个活跃日（优先于常规称号）。 |
| 打星小王子 | 至少 1 次卫星通联（`PROP_MODE=SAT` 或 `SAT_NAME` 非空）。 |
| 深夜守夜人 / 清晨第一声 | 换算为本地时间后，22:00–02:00 的通联占比至少 20%，或 05:00–08:00 占比至少 12%。 |
| 莫尔斯诗人 / 赛博电报员 | CW 至少 10 条且占比至少 8%；数字模式至少 10 条且占比至少 25%。 |
| 秒确认之友 | 已确认通联的最短确认间隔为 0–7 天。 |
| DX 猎手 / 半地球守望者 | 至少 30 个已确认 DXCC，或最远通联约 14,000 km 以上。 |
| 周末常驻 / 网格旅行家 / 电波老友 | 周末通联占比至少 45%；至少 40 个不同网格；或与同一呼号通联至少 8 次。 |
| 波段常客 | 兜底称号，任何年份都会获得。 |

## 贡献

欢迎提交 Issue 与 Pull Request。请遵循以下步骤：

```bash
git checkout -b feature/amazing-feature
npm ci
npm test
npm run typecheck
npm run worker:typecheck
git commit -m 'feat: add amazing feature'
git push origin feature/amazing-feature
```

提交前请确保 `npm test`、`npm run typecheck` 与 `npm run worker:typecheck` 全部通过，CI 会对 PR 运行同样的检查。

## 致谢

- [ARRL Logbook of The World](https://lotw.arrl.org/) 提供日志接口。
- 下载完整性校验的判据参考了 [iu8lmc/DecoDXLog](https://github.com/iu8lmc/DecoDXLog)、[wifi75/Aurora](https://github.com/wifi75/Aurora) 与 [sparrowhe/radio-log](https://github.com/sparrowhe/radio-log)。
- 图表、地球与导出分别使用 [Chart.js](https://www.chartjs.org/)、[cobe](https://github.com/shuding/cobe) 与 [html-to-image](https://github.com/bubkoo/html-to-image)。
- 由 [QSL.fan](https://qsl.fan/) 提供 QSL 卡在线设计及制作服务。

## 许可

本项目基于 [MIT 许可证](LICENSE) 开源。
