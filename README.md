# SnowBase — Est. Snow Depth & 10-Day Forecast

A free, zero-subscription, zero-backend static web dashboard using only sanctioned, free, zero-API-key public endpoints:
- **NOAA/NWS NOHRSC SNODAS (~1 km US public domain)** for current estimated snow depth + SWE (and live map overlay)
- **Open-Meteo (free non-commercial API, CC BY 4.0)** — the same source HuntGrid Snow's `Today` page uses — for current snow depth, past 24 h new snow, **10-day forecasts**, freezing-level / rain-risk analysis, and multi-model comparison (`Best Match`, `GFS`, `ECMWF IFS`, `ICON`, `GEM`)
- **OpenFreeMap** (free open dark vector tiles, no API key) & **USGS National Map (`USGSTopo`)** (US public domain topographic tiles) for the interactive map
- **Official resort snow reports** (CORS-enabled, no API key) for **Bristol Mountain** (WordPress REST API for `/conditions/`) and **Holiday Valley** (`/snow-report/`).
- **Nearby webcam linkouts** to verified WeatherBug traffic cameras, official ski resort webcams (Bristol Mountain, Holiday Valley, HoliMont, Labrador Mountain, Kissing Bridge), and **511NY** — plus an optional custom webcam URL field when adding or editing any pin.

No API keys, no accounts, and no build step required.

## Preloaded Spots
Extracted from HuntGrid Snow's `Today` page (matched to Western / Finger Lakes / Central NY coordinates — click **Edit Pin** on any spot to fine-tune exact trailheads):
- **Blue Hill** (`42.5020, -78.5331`) — Blue Hill State Forest, Yorkshire, NY
- **Boutwell** (`42.3126, -79.1725`) — Boutwell Hill State Forest, Cherry Creek, NY
- **Ellison Park** (`43.1498, -77.5247`) — Rochester, NY
- **Front Bristol** (`42.7453, -77.4043`) — Bristol Mountain area, South Bristol, NY
- **High Tor** (`42.6131, -77.3578`) — High Tor WMA, Naples, NY
- **Lab Hollow** (`42.7860, -76.0460`) — Labrador Hollow Unique Area, Tully, NY
- **Van Neel** (`42.5131, -77.2652`)
- **Italy Hill** (`42.6132, -77.3125`)
- **Bristol Mountain** (`42.7418, -77.4157`) — Ski Resort, Canandaigua, NY (live official lift/trail/status report; base depth if posted)
- **Holiday Valley** (`42.2620, -78.6668`) — Ski Resort, Ellicottville, NY (live official reported base depth, past 24h, season total, lifts & trails)

Saved places persist in your browser's `localStorage` (and in Android native `SharedPreferences` inside the APK, so clearing browser cookies never wipes them), and you can **Export / Import Pins** as JSON to move them between devices.

## Per-Site Opt-In Snow Alerts
Each saved site has its own **opt-in** snow alert (off by default) in **Edit Pin** or the **Alerts** panel:
- Default compound rule: notify when **next 48h forecast > 6 in** **and** **current base ≥ 6 in** (adjustable per site in `in` or `cm`).
- Choose which current base counts (`Best available`: Official Resort → SNODAS → Open-Meteo, or lock to a specific source).
- Per-site cooldown (default 24 h) prevents repeat buzzes for the same storm.
- Alerts are tagged if a rain-on-snow / warm freezing-level day falls inside the 48h window.

## Android App (APK)
The Android app wraps this exact UI with **Capacitor 7** plus a native **WorkManager** background alert checker (runs every 3 hours while connected), native `SharedPreferences` persistence, and native HTTPS fetching (no CORS issues on NOAA SNODAS or resort pages).
- GitHub Actions automatically runs unit tests, builds `SnowBase-debug.apk`, and updates the **`android-latest`** GitHub Release on every push to `main`.
- Download the latest APK from: `https://github.com/elliotmartin92/snow-app/releases/latest`

## Viewing Remotely (Free Static Hosting)
Because there is no backend, any static host works over HTTPS (which also lets NOAA SNODAS return full CORS headers — `file://` blocks SNODAS due to `Origin: null`):
- **GitHub Pages (recommended):** Push this folder to a GitHub repo → *Settings → Pages → Deploy from branch (`main`, `/ (root)`)*. Works great as an iOS/Android "Add to Home Screen" web app.
- **Netlify Drop:** Drag and drop the `snow-app` folder onto https://app.netlify.com/drop for an instant HTTPS link.
- **Cloudflare Pages:** Upload the `snow-app` folder as a direct upload project.
