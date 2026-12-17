# QSL Year | Amateur Radio Year in Review

[简体中文](README.md) · **English**

Turn your contacts into a shareable year-in-review report. Fetch your log from [ARRL Logbook of The World (LoTW)](https://lotw.arrl.org/) or import a local ADIF file to explore annual statistics, a globe map, and activity badges in your browser, then export a PNG poster.

**Local ADIF files are never uploaded.** Parsing, statistics, and poster generation run in your browser. Credentials and the downloaded log pass through a Cloudflare proxy only when you choose to fetch from LoTW.

## Quick start

To run the app on your machine, see [Local development](#local-development).

1. **Choose a log source.** Click **载入演示日志** (Load demo log) to try it without an account. If you have a log, select **本地 .adi 文件导入** (Import local ADIF) and drop in an `.adi`, `.adif`, or `.txt` file containing ADIF data (up to 200 MB). To fetch your log instead, select **LoTW 账号拉取** (Fetch from LoTW), enter your LoTW credentials and a start date, and choose whether to fetch only confirmed QSOs.
2. **Explore your report.** Pick a year from your log to see contact (QSO) and confirmation (QSL) totals, band and mode breakdowns, operating hours, DXCC, satellite rankings, a Maidenhead grid map, and your longest contact (ODX).
3. **Share a poster.** Click **生成分享海报** (Create share poster) to see one white 3:4 portrait card. Click **分享** (Share) to open the system share sheet with a 2× PNG (about 800×1067) for WeChat Moments or a friend; when the browser can't share files, it downloads the same image instead.

### Before importing

- **Want a map and distance statistics?** Include the other station's `GRIDSQUARE` and your `MY_GRIDSQUARE` in the export. Without usable grid locators, the map or ODX may be incomplete.
- **Want to see satellite rankings?** Include `SAT_NAME`. Contacts marked `PROP_MODE=SAT` without a name count toward the satellite total but not the rankings.
- **Can't fetch from LoTW?** Export `lotwreport.adi` from LoTW and import it locally. If you fetch only confirmed QSOs, the report describes that subset rather than all of your contacts.
- **How do I know the download is complete?** The app checks the two markers ARRL provides: the file must end with `<APP_LoTW_EOF>`, and the record count must match the `APP_LoTW_NUMREC` declared in the header (the same checks DecoDXLog and Aurora use). An incomplete download is retried once automatically; if it still fails, the app reports it clearly instead of building a report from half a log.

## Privacy and local storage

| Path | How the app handles it |
| --- | --- |
| Local files | The browser reads the file in chunks without uploading it. |
| LoTW fetch | The browser sends credentials to the proxy in the POST body. The proxy puts them in the query parameters of its HTTPS request to ARRL, as expected by LoTW, and streams the ADIF response back. Use a proxy you trust, or import a local file if you prefer not to send your password through a proxy. |
| IndexedDB | `session/last-result` in `qsl-annual` stores the latest summary, including report details such as callsigns and grids, but not the raw ADIF or LoTW password. The summary survives a reload and is replaced on the next import. |
| `localStorage` | `qsl-theme` stores the light or dark theme preference. |

The included [Cloudflare Worker](worker/src/index.ts) writes no application logs and uses no persistent storage. Worker observability is disabled in its [deployment configuration](worker/wrangler.toml). To remove local data, open the menu in the top right and select **关于隐私** (About privacy), then **清除缓存并重载** (Clear cache and reload). This also attempts to clear Cache Storage and IndexedDB for the current site. If data remains, clear it in your browser's site settings.

## Local development

Use **Node.js 20** (to match GitHub Actions) and npm. From the project root, run:

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. Local imports and the built-in demo do not require a proxy.

| Command | Purpose |
| --- | --- |
| `npm test` | Run unit tests covering ADIF parsing, annual statistics, grid calculations, and more. |
| `npm run test:watch` | Watch for changes and rerun tests. |
| `npm run typecheck` | Type-check the frontend. |
| `npm run worker:typecheck` | Type-check the LoTW proxy. |
| `npm run build` | Type-check the frontend and build to `dist/`. |
| `npm run preview` | Preview the built static site locally. |

### Testing LoTW locally

Run `npm run worker:dev` in one terminal and `npm run dev` in another. By default, Vite forwards the frontend's `/lotw` requests to the Wrangler Worker at `http://127.0.0.1:8787`.

### Demo and load-test data

The [built-in demo log](public/demo/demo.adi) contains 2,400 synthetic records, including Chinese comments and satellite contacts. It uses the same parser as real logs. To regenerate it or create a 20,000-record load-test file, run:

```bash
node scripts/gen-adif.mjs 2400 public/demo/demo.adi
npm run fixture:big
```

Drop the generated `public/demo/big-sample.adi` into the import area to see the bytes read, record count, and processing stage.

## Deployment

### Static frontend

Run `npm run build` and publish `dist/` to a static hosting service. The current [Vite configuration](vite.config.ts) sets `base: './'`, so build assets use relative URLs. For GitHub Pages, select **GitHub Actions** under **Settings → Pages → Source**. The [deployment workflow](.github/workflows/deploy.yml) runs checks, builds the site, and publishes it to Pages on pushes to `main` or when triggered manually. It also includes a build provenance step.

### Optional: self-host the LoTW proxy

Set `ALLOWED_ORIGINS` in [worker/wrangler.toml](worker/wrangler.toml) to the frontend origins (scheme, hostname, and any non-default port, without a page path), and review `ALLOWED_ORIGIN_SUFFIXES` for your deployment. With Wrangler authenticated, run `npm run worker:deploy` from the project root, then supply the actual Worker URL when building the frontend:

```bash
VITE_LOTW_PROXY=https://your-worker.example.com npm run build
```

If `VITE_LOTW_PROXY` is unset, production builds use `https://qsl-annual-lotw-proxy.letjsproxy.workers.dev`. If that proxy is unavailable or rejects the current origin, local imports and the demo still work.

To deploy the proxy through GitHub Actions, configure the following repository variables and secrets:

| Name | Type | Purpose |
| --- | --- | --- |
| `LOTW_PROXY` | Variable | Proxy URL passed to the build as `VITE_LOTW_PROXY`. |
| `ENABLE_WORKER` | Variable | Set to `true` to run the Cloudflare Worker deployment job. |
| `CLOUDFLARE_API_TOKEN` | Secret | API token used by Wrangler to deploy the Worker. |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | Cloudflare account ID. |

You do not need Cloudflare secrets for a frontend-only deployment. If you already have a proxy, set `LOTW_PROXY` without enabling Worker deployment. The workflow still passes `BASE_PATH` as `VITE_BASE`, but the current Vite configuration does not use it to change build paths.

## Architecture and repository layout

The frontend uses React 18, TypeScript, Vite, and Tailwind CSS. The report uses Chart.js for charts and cobe for the globe, and html-to-image exports posters in the browser. The Bento-card interface supports dark mode and reduced motion; shared button and animation styles are in [`src/index.css`](src/index.css).

| Path | Responsibility |
| --- | --- |
| [`src/lib/adif.ts`](src/lib/adif.ts) | The streaming parser reads declared field lengths as bytes from a `Uint8Array` and skips fields that aren't needed for statistics. `<` or `>` inside a field value isn't treated as a new tag. |
| [`src/workers/adif.worker.ts`](src/workers/adif.worker.ts), [`src/lib/parserClient.ts`](src/lib/parserClient.ts) | Read chunks, parse records, and aggregate statistics in a browser Web Worker, reporting progress to the UI. |
| [`src/lib/stats.ts`](src/lib/stats.ts), [`src/lib/maidenhead.ts`](src/lib/maidenhead.ts) | Aggregate by year, convert Maidenhead grids to coordinates, and calculate great-circle distances with the Haversine formula. |
| [`src/lib/badges.ts`](src/lib/badges.ts) | Select headline and secondary badges from annual statistics. |
| [`src/components/`](src/components/) | Log import, Bento report, globe map, and share poster interface. |
| [`src/lib/lotw.ts`](src/lib/lotw.ts), [`worker/`](worker/) | LoTW client and optional stateless Cloudflare proxy. |
| [`scripts/gen-adif.mjs`](scripts/gen-adif.mjs), [`tests/`](tests/) | Generators for demo and load-test logs, and unit tests. |

### How are badges awarded?

Badges come from log statistics, not chance. The app ranks eligible badges by a weighted score, picks the highest as the headline badge, and shows up to three runners-up. The default **Band Regular** badge fills any remaining slots. See [`src/lib/badges.ts`](src/lib/badges.ts) for the full rules. The English names below are translations of the labels in the app.

| Badge | Trigger |
| --- | --- |
| Satellite Operator | At least one satellite contact (`PROP_MODE=SAT` or `SAT_NAME` is present). |
| Night Owl / Early Bird | At least 20% of contacts occur from 22:00 to 02:00, or at least 12% from 05:00 to 08:00, respectively, in local time. |
| Morse Poet / Digital Operator | At least 10 CW contacts accounting for at least 8% of the log, or at least 10 digital contacts accounting for at least 25%, respectively. |
| Quick Confirmation | The shortest delay among confirmed contacts is 0–7 days. |
| DX Hunter / Halfway Around the World | At least 30 confirmed DXCC entities or a longest contact of roughly 14,000 km or more, respectively. |
| Weekend Regular / Grid Explorer / On-Air Friend | At least 45% of contacts occur on weekends, at least 40 distinct grids are worked, or at least eight contacts are made with one callsign, respectively. |

## License

MIT
