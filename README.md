# QSL Year｜业余无线电年度总结

**简体中文** · [English](README.en.md)

把通联日志变成一份可分享的年度报告。从 [ARRL Logbook of The World（LoTW）](https://lotw.arrl.org/) 拉取日志，或导入本地 ADIF 文件，就能在浏览器里查看年度统计、地球地图和趣味称号，并导出 PNG 海报。

**本地 ADIF 文件不会上传。** 解析、统计和海报生成均在浏览器内完成；仅在主动选择 LoTW 拉取时，凭据和下载的日志才会经过 Cloudflare 代理。

## 快速体验

尚未启动应用？见[本地开发](#本地开发)。

1. **选择日志来源。** 没有日志可点击「载入演示日志」，无需账号；有日志可选择「本地 .adi 文件导入」，拖入 `.adi`、`.adif` 或内容为 ADIF 的 `.txt` 文件（最大 200 MB）。也可以选择「LoTW 账号拉取」，填写 LoTW 凭据和起始日期，并选择是否仅拉取已确认的 QSL。
2. **浏览年度报告。** 选择日志中已有的年份，查看通联（QSO）和确认（QSL）数量、频段和模式分布、通联时段、DXCC、卫星排名、Maidenhead 网格地图及最远通联（ODX）。
3. **分享海报。** 点击「生成分享海报」，看到的就是一张白色 3:4 竖版卡（约 800×1067 的 2× PNG），点「分享」调用浏览器分享面板，可直接发朋友圈或好友；系统不支持时退回下载。

### 导入前的小提示

- **想看地图和最远距离？** 导出时尽量保留对方的 `GRIDSQUARE` 和自己的 `MY_GRIDSQUARE`。没有可用网格时，地图或 ODX 可能不完整。
- **想看卫星排名？** 请保留 `SAT_NAME`。只有 `PROP_MODE=SAT` 而没有卫星名称的记录，也会计入卫星通联总数，但不参与排名。
- **通联过月球或卫星？** 有相关记录时，导入完成后的引导卡片和年度报告都会显示「电波抵达太空」，区分月球反射（`PROP_MODE=EME`）、国际空间站（ISS）和其他卫星。
- **LoTW 拉取失败？** 可以先在 LoTW 导出 `lotwreport.adi`，再从本地导入。只拉取已确认的 QSL 时，报告反映的是筛选后的记录，而非全部通联。
- **怎么确认日志是完整的？** 拉取后应用会校验 ARRL 给出的两个标记：文件必须以 `<APP_LoTW_EOF>` 结尾，且记录数要与头部 `APP_LoTW_NUMREC` 声明的一致（判据同 DecoDXLog、Aurora 等开源实现）。不完整时会自动重试一次，仍失败则明确报错，不会用半份日志生成报告。

## 隐私与本地缓存

| 路径 | 应用如何处理 |
| --- | --- |
| 本地文件 | 在浏览器中分片读取，不上传文件。 |
| LoTW 拉取 | 浏览器以 POST 请求体向代理发送凭据；代理按 LoTW 接口要求，将凭据放入发往 ARRL 的 HTTPS 请求查询参数，并将 ADIF 响应流式转回浏览器。请只使用可信的代理；不想经代理传递密码时，请使用本地导入。 |
| IndexedDB | `qsl-annual` 中的 `session/last-result` 保存最近一次汇总，包含呼号、网格等报告信息，但不保存原始 ADIF 或 LoTW 密码。刷新后可继续查看，下一次导入会覆盖。 |
| `localStorage` | `qsl-theme` 保存浅色或深色偏好。 |

仓库自带的 [Cloudflare Worker](worker/src/index.ts) 不写入应用日志或持久化存储，[部署配置](worker/wrangler.toml) 关闭了 Worker 可观测性。要删除本地数据，可打开右上角菜单，选择「关于隐私」→「清除缓存并重载」。该操作也会尝试清除当前站点的 Cache Storage 和 IndexedDB；若未清除，可用浏览器的站点数据设置手动删除。

## 本地开发

使用 **Node.js 20**（与 GitHub Actions 一致）和 npm。在项目根目录运行：

```bash
npm ci
npm run dev
```

打开 <http://localhost:5173>。本地 ADIF 导入和内置演示不需要启动代理。

| 命令 | 用途 |
| --- | --- |
| `npm test` | 运行单元测试，覆盖 ADIF 解析、年度统计、网格计算等。 |
| `npm run test:watch` | 监听变更并重新运行测试。 |
| `npm run typecheck` | 检查前端 TypeScript 类型。 |
| `npm run worker:typecheck` | 检查 LoTW 代理的 TypeScript 类型。 |
| `npm run build` | 检查前端类型并构建到 `dist/`。 |
| `npm run preview` | 在本地预览已构建的静态站点。 |

### 本地调试 LoTW

在一个终端运行 `npm run worker:dev`，在另一个终端运行 `npm run dev`。默认情况下，Vite 将前端的 `/lotw` 请求转发给 `http://127.0.0.1:8787` 上的 Wrangler Worker。

### 演示与压测数据

[内置演示日志](public/demo/demo.adi) 包含 2,400 条模拟记录（含中文注释及卫星通联），与真实日志走同一套解析流程。可用以下命令重新生成，或生成 20,000 条记录的压测文件：

```bash
node scripts/gen-adif.mjs 2400 public/demo/demo.adi
npm run fixture:big
```

将生成的 `public/demo/big-sample.adi` 拖进导入区，可查看读入字节数、记录数和处理阶段。

## 部署

### 静态前端

运行 `npm run build` 后，将 `dist/` 发布到静态站点托管服务。当前 [Vite 配置](vite.config.ts) 固定使用 `base: './'`，因此构建产物使用相对资源路径。若使用 GitHub Pages，在仓库 **Settings → Pages → Source** 选择 **GitHub Actions**。[部署工作流](.github/workflows/deploy.yml) 在推送到 `main` 或手动触发时运行检查、构建并发布 Pages，也配置了构建溯源步骤。

### 可选：自托管 LoTW 代理

在 [worker/wrangler.toml](worker/wrangler.toml) 中通过 `ALLOWED_ORIGINS` 配置前端来源（协议、域名及非默认端口，不含页面路径），并检查 `ALLOWED_ORIGIN_SUFFIXES` 是否适用于你的部署。使用已认证的 Wrangler 在项目根目录运行 `npm run worker:deploy`，再把实际 Worker 地址注入前端构建：

```bash
VITE_LOTW_PROXY=https://your-worker.example.com npm run build
```

未配置 `VITE_LOTW_PROXY` 时，生产构建默认使用 `https://qsl-annual-lotw-proxy.letjsproxy.workers.dev`。如果代理不可用或拒绝当前来源，本地导入和演示仍可使用。

若通过 GitHub Actions 自动发布代理，在仓库的 Actions 配置中填写：

| 名称 | 类型 | 用途 |
| --- | --- | --- |
| `LOTW_PROXY` | Variable | 代理地址，构建时注入 `VITE_LOTW_PROXY`。 |
| `ENABLE_WORKER` | Variable | 设为 `true` 才运行 Cloudflare Worker 部署任务。 |
| `CLOUDFLARE_API_TOKEN` | Secret | Wrangler 部署使用的 API 令牌。 |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | Cloudflare 账号 ID。 |

只部署前端时，无需设置 Cloudflare Secrets。如果已经有代理，可以仅设置 `LOTW_PROXY`。工作流仍传入 `BASE_PATH`（经 `VITE_BASE`），但当前 Vite 配置不使用它来改变产物路径。

## 实现与目录

前端采用 React 18、TypeScript、Vite 和 Tailwind CSS。结果页用 Chart.js 绘制图表、用 cobe 渲染地球，海报由 html-to-image 在浏览器内导出。界面采用 Bento 卡片布局，支持深色主题和减少动效偏好；按钮和动效样式集中在 [`src/index.css`](src/index.css)。

| 路径 | 职责 |
| --- | --- |
| [`src/lib/adif.ts`](src/lib/adif.ts) | 流式解析器在 `Uint8Array` 上按字段声明的字节长度读取，跳过统计不需要的字段；值中的 `<` 或 `>` 不会被当作新标签。 |
| [`src/workers/adif.worker.ts`](src/workers/adif.worker.ts)、[`src/lib/parserClient.ts`](src/lib/parserClient.ts) | 在浏览器的 Web Worker 中读取分片、解析并聚合，向界面报告进度。 |
| [`src/lib/stats.ts`](src/lib/stats.ts)、[`src/lib/maidenhead.ts`](src/lib/maidenhead.ts) | 按年份聚合；将 Maidenhead 网格转为经纬度，用 Haversine 公式计算大圆距离。 |
| [`src/lib/badges.ts`](src/lib/badges.ts) | 根据年度指标评选主称号与副徽章。 |
| [`src/components/`](src/components/) | 日志导入、Bento 报告、地球地图及分享海报界面。 |
| [`src/lib/lotw.ts`](src/lib/lotw.ts)、[`worker/`](worker/) | LoTW 请求客户端和可选的无状态 Cloudflare 代理。 |
| [`scripts/gen-adif.mjs`](scripts/gen-adif.mjs)、[`tests/`](tests/) | 演示与压测日志生成脚本、单元测试。 |

### 称号从哪里来？

称号依据日志统计，不随机生成。命中的规则按加权分数排序，得分最高的是主称号，随后最多三项是副徽章；不足时用「波段常客」补齐。完整规则见 [`src/lib/badges.ts`](src/lib/badges.ts)。

| 称号 | 触发条件 |
| --- | --- |
| 打星小王子 | 至少 1 次卫星通联（`PROP_MODE=SAT` 或 `SAT_NAME` 非空）。 |
| 深夜守夜人 / 清晨第一声 | 换算为本地时间后，22:00–02:00 的通联占比至少 20%，或 05:00–08:00 占比至少 12%，分别对应两个称号。 |
| 莫尔斯诗人 / 赛博电报员 | CW 至少 10 条且占比至少 8%；数字模式至少 10 条且占比至少 25%，分别对应两个称号。 |
| 秒确认之友 | 已确认通联的最短确认间隔为 0–7 天。 |
| DX 猎手 / 半地球守望者 | 至少 30 个已确认 DXCC，或最远通联约 14,000 km 以上，分别对应两个称号。 |
| 周末常驻 / 网格旅行家 / 电波老友 | 周末通联占比至少 45%；至少 40 个不同网格；或与同一呼号通联至少 8 次，分别对应三个称号。 |

## 许可

MIT
