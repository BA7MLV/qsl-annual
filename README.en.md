<div align="center">

# QSL Year | Amateur Radio Year in Review

**Turn a year of contacts into a report worth sharing**

Fetch your log from ARRL LoTW or import a local ADIF file, explore annual statistics, a globe map, and playful badges in your browser, then export a poster or a short video.

[![CI](https://img.shields.io/github/actions/workflow/status/BA7MLV/qsl-annual/ci.yml?label=CI&logo=github&logoColor=white)](https://github.com/BA7MLV/qsl-annual/actions/workflows/ci.yml)
[![Deploy](https://img.shields.io/github/actions/workflow/status/BA7MLV/qsl-annual/deploy.yml?label=Pages&logo=githubpages&logoColor=white)](https://github.com/BA7MLV/qsl-annual/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node-20-339933?logo=nodedotjs&logoColor=white)](.github/workflows/ci.yml)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](tsconfig.json)

<p align="center">
🇨🇳 <a href="./README.md">简体中文</a> | 🇺🇸 English
</p>

<p align="center">
<a href="https://ba7mlv.github.io/qsl-annual/">Live demo</a> |
<a href="#quick-start">Quick start</a> |
<a href="#privacy-and-local-storage">Privacy</a> |
<a href="#installation-and-local-development">Development</a> |
<a href="#deployment">Deployment</a>
</p>

</div>

![Desktop year overview](docs/images/desktop-summary.png)

## Table of contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Usage](#usage)
- [Before importing](#before-importing)
- [Privacy and local storage](#privacy-and-local-storage)
- [Installation and local development](#installation-and-local-development)
- [Deployment](#deployment)
- [Architecture and repository layout](#architecture-and-repository-layout)
- [How are badges awarded?](#how-are-badges-awarded)
- [Contributing](#contributing)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## Features

- **Two log sources**: fetch from LoTW online, or import a local `.adi` / `.adif` / `.txt` file (up to 200 MB).
- **Everything runs locally**: parsing, statistics, maps, and posters happen in the browser; raw ADIF and your password are never written to disk.
- **Streaming parser**: reads declared field lengths as bytes from a `Uint8Array`; large logs are fed to a Web Worker in chunks with live progress, while a streamed response under 1 MiB is parsed inline on the main thread.
- **A complete year in numbers**: QSO and QSL counts with confirmation rate, band and mode breakdowns, 24-hour rhythm, DXCC, satellites and EME, a Maidenhead grid map, and your longest contact (ODX).
- **Scroll-driven journey**: chapter by chapter, a globe animation walks through volume, rhythm, bands, and reach.
- **Playful badges**: 12 rules scored from real ADIF fields, never random, producing one headline badge and up to three runners-up.
- **Two things to share**: a landscape or portrait PNG poster (1600×1000 or 1000×1600) and a 36-second 16:9 short video recorded in the browser with optional music.
- **Verifiable builds**: GitHub Actions builds and publishes to Pages with an SLSA build provenance attestation.

## Screenshots

| Scroll journey | Share sheet |
| --- | --- |
| ![Scroll journey](docs/images/desktop-journey.png) | ![Share sheet](docs/images/desktop-share.png) |

| Exported poster | Bands and active days |
| --- | --- |
| ![Poster](docs/images/share-poster.png) | ![Charts](docs/images/desktop-summary-charts.png) |

<details>
<summary>Mobile screenshots</summary>

<br>

| Summary | Detail | Share |
| --- | --- | --- |
| ![Mobile summary](docs/images/mobile-summary.png) | ![Mobile detail](docs/images/mobile-summary-detail.png) | ![Mobile share](docs/images/mobile-share.png) |

</details>

## Quick start

### Try the development demo

In local development, click **载入演示日志** (Load demo log) to walk through the whole flow with 2,420 synthetic records for station BA7MLV. No account needed.

### Three steps to a report

1. **Choose a log source.** Select **本地 ADIF** (Import local ADIF) and drop in an `.adi`, `.adif`, or `.txt` file, or select **LoTW 账号** (Fetch from LoTW), enter your credentials and a start date, and decide whether to fetch only confirmed QSOs. The interface follows your browser language (Simplified or Traditional Chinese, English, or Japanese).
2. **Explore the report.** Pick a year from your log to see QSO and QSL totals, band and mode breakdowns, operating hours, DXCC, satellite rankings, the grid map, and ODX.
3. **Share it.** Click **生成分享海报** (Create share poster) to choose landscape or portrait; **分享** (Share) opens the system share sheet and falls back to a download, while the copy icon next to it puts the PNG on the clipboard and the download icon saves it. **生成分享视频** (Create share video) records a 36-second landscape clip locally.

> [!NOTE]
> The latest aggregated result is stored in IndexedDB so a reload keeps the report. Raw ADIF files and LoTW passwords are never stored.

## Usage

### Log sources

| Source | Description | Proxy needed |
| --- | --- | --- |
| Development demo | `demo/demo.adi`, parsed by the same pipeline as real logs | No |
| Local file | Read in chunks by the browser, up to 200 MB, never uploaded | No |
| LoTW fetch | Credentials pass through the open-source Cloudflare Worker in this repo and on to `lotw.arrl.org` | Yes |

If LoTW fetching fails, export `lotwreport.adi` from LoTW and import it locally; the statistics are identical. Fetching only confirmed QSOs (`qso_qsl=yes`) means the report describes that subset rather than your whole log.

Clear the start date to request the full history. The app sets the LoTW receipt date for uploads or confirmations to 1900-01-01 to avoid the default reporting window. A selected start date filters by local QSO time.

DXCC counts distinct numeric IDs of contacted stations, including contacts within your own entity. Unconfirmed records may contain only `MY_DXCC`. They count toward the QSO total. If no contact has a usable `DXCC` field, the report hides the DXCC statistics.

### Shareable output

- **Poster**: export a 1600×1000 landscape or 1000×1600 portrait PNG. The preview and the export are the same DOM tree, so what you see is what you get; the QR code is already baked into the DOM before export.
- **Short video**: 16:9, 36 seconds, recorded from a canvas with `MediaRecorder`, preferring MP4 (H.264 + AAC) and falling back to WebM (VP8 + Opus). Music (*频率上见*, `public/reel/73.mp3`) is optional. Keep the page in the foreground while it records.

## Before importing

- **Want a map and distance statistics?** Include the other station's `GRIDSQUARE` and your `MY_GRIDSQUARE` in the export. Without usable grid locators, the map or ODX may be incomplete.

Annual ODX uses the great-circle distance between station grid centers. Ground, satellite and EME contacts also have separate maxima. Relay and reflection paths are excluded. If a single grid is missing, the first valid VUCC grid is used. Up to 20,000 contacts per year with a missing home grid can be estimated using the most frequent home grid for that year.
- **Want satellite rankings?** Include `SAT_NAME`. Contacts marked `PROP_MODE=SAT` without a name count toward the satellite total but not the rankings.
- **Worked the moon or a satellite?** When such records exist, the onboarding card and the report show a **电波抵达太空** (signals reached space) section that distinguishes moonbounce (`PROP_MODE=EME`), the ISS, and other satellites.
- **How do I know the download is complete?** The app checks the markers ARRL provides: the file must end with `<APP_LoTW_EOF>`, and the record count must match the `APP_LoTW_NUMREC` declared in the header (the same checks DecoDXLog and Aurora use), along with `Content-Length` when present. An incomplete download is retried once; if it still fails, the app reports it clearly instead of building a report from half a log.

## Privacy and local storage

| Path | How the app handles it |
| --- | --- |
| Local files | Read in chunks in the browser; the file is never uploaded. |
| LoTW fetch | The browser sends credentials to the proxy in the POST body. The proxy puts them in the query parameters of its HTTPS request to ARRL, as the LoTW API requires, and streams the ADIF response back. Use a proxy you trust, or import a local file if you prefer not to send your password through one. |
| IndexedDB | `session/last-result` in `qsl-annual` stores the latest summary, including report details such as callsigns and grids, but not the raw ADIF or your LoTW password. |
| `localStorage` | `qsl-theme` stores the light or dark preference, and `qsl-lang` stores the interface language (zh / hk / en / ja). |

The included [Cloudflare Worker](worker/src/index.ts) writes no application logs and uses no persistent storage; its [deployment configuration](worker/wrangler.toml) disables observability and restricts origins via `ALLOWED_ORIGINS`.

> [!IMPORTANT]
> After deploying your own proxy, set `ALLOWED_ORIGINS` to your frontend origins and inject the real URL through `VITE_LOTW_PROXY` at build time; otherwise the site keeps using the default proxy.

To remove local data, open the menu in the top right and select **关于隐私** (About privacy) → **清除缓存并重载** (Clear cache and reload). This also attempts to clear Cache Storage and IndexedDB for the current site; if data remains, clear it in your browser's site settings.

## Installation and local development

Use **Node.js 20** (to match GitHub Actions) and npm. From the project root:

```bash
npm ci
npm run dev
```

Open <http://localhost:5173>. Local imports and the built-in demo do not need a proxy.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server on port 5173. |
| `npm test` | Run unit tests (9 files, 70 cases) covering ADIF parsing, annual statistics, grids, badges, LoTW integrity, and i18n. |
| `npm run test:watch` | Watch for changes and rerun tests. |
| `npm run typecheck` | Type-check the frontend. |
| `npm run worker:typecheck` | Type-check the LoTW proxy. |
| `npm run build` | Type-check the frontend and build to `dist/`. |
| `npm run preview` | Preview the built static site locally. |
| `npm run worker:dev` | Run a local Wrangler instance on port 8787. |
| `npm run worker:deploy` | Deploy the Cloudflare Worker. |
| `npm run fixture:big` | Generate a 20,000-record load-test log. |

### Testing LoTW locally

Run `npm run worker:dev` in one terminal and `npm run dev` in another. By default, Vite forwards the frontend's `/lotw` requests to the Wrangler Worker at `http://127.0.0.1:8787`.

### Demo and load-test data

The [built-in demo log](demo/demo.adi) contains 2,420 synthetic records (970 in 2025 and 1,450 in 2026, including Chinese comments, satellite, and EME contacts) and goes through the same parser as real logs. The generator splits a count into 0.6 / 0.4 across the two years and adds 10 EME records per year, so passing 2400 yields 2,420. To regenerate it or create a large fixture:

```bash
node scripts/gen-adif.mjs 2400 demo/demo.adi
npm run fixture:big
```

Drop the generated `demo/big-sample.adi` into the import area to see bytes read, record count, and processing stage.

### README screenshots

[`scripts/readme-shots.mjs`](scripts/readme-shots.mjs) drives the public UI with headless Chrome (default macOS path) and writes the images under `docs/images/`:

```bash
npm run build
npm run preview -- --port 5290
node scripts/readme-shots.mjs http://localhost:5290/ docs/images
```

## Deployment

### Static frontend

```bash
npm run build
```

Publish `dist/` to any static host. Set `VITE_BASE` at build time to choose the asset prefix: `/<repo>/` for a GitHub Pages project site, `/` for a custom domain.

For GitHub Pages, select **GitHub Actions** under **Settings → Pages → Source**. The [deployment workflow](.github/workflows/deploy.yml) runs type-checks, unit tests, and the build on pushes to `main` or manual dispatch, publishes to Pages, and creates a build provenance attestation with `actions/attest-build-provenance`.

| Repository variable | Purpose |
| --- | --- |
| `BASE_PATH` | Overrides `VITE_BASE`; defaults to `/<repo>/`. |
| `LOTW_PROXY` | Proxy URL passed to the build as `VITE_LOTW_PROXY`. |

### Optional: self-host the LoTW proxy

Set `ALLOWED_ORIGINS` in [worker/wrangler.toml](worker/wrangler.toml) to your frontend origins (scheme, hostname, and any non-default port, without a page path), and review `ALLOWED_ORIGIN_SUFFIXES` for your deployment. With Wrangler authenticated, run `npm run worker:deploy` from the project root, then supply the Worker URL when building the frontend:

```bash
VITE_LOTW_PROXY=https://<YOUR_WORKER>.workers.dev npm run build
```

If `VITE_LOTW_PROXY` is unset, production builds use `https://qsl-annual-lotw-proxy.qsl.fan`. If that proxy is unavailable or rejects the current origin, local imports still work.

To deploy the proxy through GitHub Actions, configure the following:

| Name | Type | Purpose |
| --- | --- | --- |
| `ENABLE_WORKER` | Variable | Set to `true` to run the Cloudflare Worker deployment job. |
| `CLOUDFLARE_API_TOKEN` | Secret | API token used by Wrangler. |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | Cloudflare account ID. |

A frontend-only deployment needs no Cloudflare secrets.

## Architecture and repository layout

The frontend uses React 18, TypeScript, Vite, and Tailwind CSS. The report draws charts with Chart.js and the globe with cobe, and html-to-image exports posters in the browser. The Bento-card layout supports dark mode, system language detection, and reduced motion; shared button and animation styles live in [`src/index.css`](src/index.css).

<!-- Experimental: if rendering fails, preview on GitHub -->
```mermaid
graph TD
    A[ADIF or LoTW import] --> B[Chunked reading]
    B --> C[Parse and aggregate / Web Worker]
    C --> D[Annual stats and badges]
    D --> E[Scroll journey + Bento report]
    E --> F[PNG poster / share video]
```

| Path | Responsibility |
| --- | --- |
| [`src/lib/adif.ts`](src/lib/adif.ts) | The streaming parser reads declared field lengths as bytes from a `Uint8Array` and skips fields the statistics don't need; `<` or `>` inside a value is not treated as a new tag. |
| [`src/workers/adif.worker.ts`](src/workers/adif.worker.ts), [`src/lib/parserClient.ts`](src/lib/parserClient.ts) | Read chunks, parse, and aggregate in a Web Worker while reporting progress; a streamed response under 1 MiB is parsed inline on the main thread. |
| [`src/lib/stats.ts`](src/lib/stats.ts), [`src/lib/maidenhead.ts`](src/lib/maidenhead.ts) | Aggregate by year, convert Maidenhead grids to coordinates, and compute great-circle distances with the Haversine formula. |
| [`src/lib/badges.ts`](src/lib/badges.ts) | Select headline and secondary badges from annual statistics. |
| [`src/components/`](src/components/) | Log import, scroll journey, Bento report, globe, poster, and video UI. |
| [`src/lib/posterImage.ts`](src/lib/posterImage.ts), [`src/lib/reel/`](src/lib/reel/) | PNG poster export and video recording/storyboarding. |
| [`src/i18n/`](src/i18n/) | Simplified Chinese, Traditional Chinese (Hong Kong), English, and Japanese dictionaries; missing keys fall back to Simplified Chinese. |
| [`src/lib/lotw.ts`](src/lib/lotw.ts), [`src/lib/lotwIntegrity.ts`](src/lib/lotwIntegrity.ts), [`worker/`](worker/) | LoTW client, download integrity checks, and the optional stateless Cloudflare proxy. |
| [`scripts/gen-adif.mjs`](scripts/gen-adif.mjs), [`tests/`](tests/) | Generators for demo and load-test logs, and unit tests. |

## How are badges awarded?

Badges come from log statistics, not chance. Eligible rules are ranked by a weighted score; the highest becomes the headline badge, and up to three runners-up follow. Leftover slots are filled with **Band Regular** (波段常客). See [`src/lib/badges.ts`](src/lib/badges.ts) for the full rules. The English names below are translations of the labels shown in the app.

| Badge | Trigger |
| --- | --- |
| Quiet Year (咕咕咕) | 1–30 contacts across only 1–7 active days; outranks the regular rules. |
| Satellite Operator | At least one satellite contact (`PROP_MODE=SAT` or `SAT_NAME` present). |
| Night Owl / Early Bird | At least 20% of contacts from 22:00 to 02:00 local time, or at least 12% from 05:00 to 08:00. |
| Morse Poet / Digital Operator | At least 10 CW contacts making up at least 8% of the log, or at least 10 digital contacts making up at least 25%. |
| Quick Confirmation | The shortest confirmation delay is 0–7 days. |
| DX Hunter / Halfway Around the World | At least 30 confirmed DXCC entities, or a longest contact of roughly 14,000 km or more. |
| Weekend Regular / Grid Explorer / On-Air Friend | At least 45% of contacts on weekends, at least 40 distinct grids, or at least eight contacts with one callsign. |
| Band Regular | Fallback badge, awarded for any year. |

## Contributing

Issues and pull requests are welcome. A typical workflow:

```bash
git checkout -b feature/amazing-feature
npm ci
npm test
npm run typecheck
npm run worker:typecheck
git commit -m 'feat: add amazing feature'
git push origin feature/amazing-feature
```

Make sure `npm test`, `npm run typecheck`, and `npm run worker:typecheck` pass before you open a PR; CI runs the same checks.

## Acknowledgements

- [ARRL Logbook of The World](https://lotw.arrl.org/) for the log API.
- Download integrity checks follow [iu8lmc/DecoDXLog](https://github.com/iu8lmc/DecoDXLog), [wifi75/Aurora](https://github.com/wifi75/Aurora), and [sparrowhe/radio-log](https://github.com/sparrowhe/radio-log).
- Charts, globe, and export use [Chart.js](https://www.chartjs.org/), [cobe](https://github.com/shuding/cobe), and [html-to-image](https://github.com/bubkoo/html-to-image).
- Online QSL card design and production services are provided by [QSL.fan](https://qsl.fan/).

## License

Released under the [MIT License](LICENSE).
