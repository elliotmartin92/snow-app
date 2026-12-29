# Feature Requests

Backlog of feature requests and improvements to be implemented later.

## Core Feature Requests
- [x] **Sort sites by distance (GPS)**
  - Sort sites by distance from the user's current GPS location.
- [x] **Pop-out map**
  - Add a pop-out/blowup mode that makes the map take up the full screen.
- [x] **Map scale max value to 20+ in**
  - Change the maximum value on the map's color/depth scale to `20+ in`.
- [x] **Unified scale on pop-out plot**
  - Base and snowfall should share the same scale on the pop-out plot.
- [x] **Back button closes overlays**
  - Pressing the back button should close the popup card (and the same behavior for the blowup/pop-out map).
- [x] **Multi-model ensemble forecast**
  - Combine `GFS`, `ECMWF IFS`, `ICON`, and `GEM` (e.g., mean or median, plus min–max spread as a confidence indicator) for the 10-day snowfall forecast and projected base.
  - Keep **NOAA SNODAS** as the single primary current base estimate (no naive averaging with coarse global NWP models, no extra snow-stake ingestion).
- [x] **Popup cards as a dedicated page (fix background scroll)**
  - Consider turning popup cards into a new page/full-screen view instead of a modal overlay, since scrolling through a card sometimes scrolls the background.
- [x] **Button to show site on map**
  - Add a button to jump to and highlight a site on the map.
- [x] **Compact "Show on Map" button & open map fullscreen**
  - Make the "Show on Map" button more compact (e.g., icon-only or shorter label) and open the map in fullscreen mode when jumping to a site.

## Bugs & Reliability
- [x] **Fix future radar not displaying & loading text layout bounce**
  - Future radar (IEM HRRR `refp.cgi`) currently doesn't seem to display anything on the map.
  - The loading text that appears/disappears between frames causes other elements in the control bar to bounce/shift; reserve fixed space or keep layout stable during frame loads.
- [x] **Fix weather icons rendering as white squares on Android**
  - In the "Next 48 Hours — Timing & Freezing Level" strip (and anywhere `wmoInfo` emoji icons are used), emoji glyphs can render as white squares on Android; replace with clean inline SVG or CSS icons.
- [x] **Offline / last-known cache for Open-Meteo**
  - Cache the last Open-Meteo response (like SNODAS and resort reports) and display an age badge (e.g., *"Cached 3h ago"*) when offline or in spotty cell service.
- [x] **Keep stale SNODAS fallback on NOAA errors**
  - Retain cached SNODAS entries beyond the 60-minute TTL as a stale fallback when NOAA requests fail (since SNODAS updates once daily at 06:00 UTC).
- [x] **Fix model comparison current depth lookup**
  - In `fetchModelComparison` (`index.html`), match the current hour instead of using `sd.find(...)` (which grabs the first non-null hour, roughly local midnight).
- [x] **Debounce/batch UI re-renders during refresh**
  - Avoid calling `renderAll()` (and `openDetail()`) separately for every individual SNODAS/resort response completing in `refreshAll`.

## Snow & Ski Decision Value
- [x] **Temp-adjusted snow-to-liquid ratio (SLR) / snow quality cue**
  - Open-Meteo's default snowfall assumes ~7:1, which under-calls fluffy WNY/Finger Lakes lake-effect snow (often 15–20:1). Surface a simple temperature-based SLR estimate and/or *"dry powder vs. wet/slush"* tag.
- [x] **Snowpack density / quality from SNODAS SWE**
  - Combine SNODAS `depth` + `SWE` to show snowpack density / water % (fluffy vs. dense spring/crust base) instead of only raw SWE.
- [x] **Compact hourly view (next 24–48 h)**
  - Surface already-fetched hourly temperature, snowfall, precip/rain, and freezing level in the popup card for morning go/no-go timing decisions.
- [x] **Live radar overlay & NWS active winter alerts**
  - Add an optional free, no-key live precipitation radar layer on the map (to see lake-effect bands) and surface active `api.weather.gov` winter alerts (e.g., Lake-Effect Snow Warning, Winter Storm Warning).
- [x] **Future radar overlay (IEM HRRR simulated reflectivity)**
  - Add an opt-in future radar slider/loop using Iowa Environmental Mesonet's public-domain HRRR WMS (`refp.cgi`, with rain/snow/mix precip type, `+1h` to `+12h`/`+18h` hourly frames, lazy-loaded only when enabled, with graceful `503` handling and IEM attribution). Do not use RainViewer (future/nowcast discontinued Jan 1, 2026).
- [x] **Tap on day of weather to see hourly forecast for that day**
  - Allow tapping any day in the forecast to view that day's hourly breakdown. Critical info: temperature, wind speed/gust, and wind direction.

## Maintainability & Android Release
- [x] **Fix in-place Android APK updates (signing key & `versionCode`)**
  - Updating on the phone failed; a fresh install worked (likely ephemeral debug keystore mismatch between builds, and/or unchanged `versionCode 1` in `android/app/build.gradle`). Use a consistent keystore across builds (e.g. stored in GitHub Actions secrets) and increment `versionCode` on each release.
- [x] **Fix oversized plot inside cards**
  - The plot/chart inside the card is too large and overflows/doesn't fit the phone screen.
- [x] **Fix Android back button still closing the app**
  - Back button still exits the app instead of closing open overlays/cards/pop-out map.
- [x] **Base SLR snow-quality badge on snowfall-hour temperature (not current temp)**
  - Use a snowfall-weighted temperature over actual snowing hours (when it did/will snow) instead of just the current air temperature, and clarify the badge label (e.g., *"New snow ~8:1"* vs. existing SNODAS base density *"Dry pack"*).
- [x] **SNODAS-anchored, seam-filtered projected base curve**
  - Filter unphysical model-handoff seams (e.g., Open-Meteo `HRRR → GFS` and `HRDPS → GDPS` freezing-cold `snow_depth` cliffs) from hourly deltas and anchor projected base at SNODAS today when available (keeping raw OM depth in tooltips).
- [x] **Modularize `index.html` & add JS unit tests**
  - Extract pure JS logic (forecast processing, alert rules, ensemble math, units) out of the single 3,571-line `index.html`, update `scripts/sync-web.js` to copy new assets, and add automated JS unit tests.
- [x] **Gate `webContentsDebuggingEnabled` for release builds**
  - Review/disable `webContentsDebuggingEnabled: true` in `capacitor.config.json` before any broader/public Android distribution.

## Ski Tour Routes
- [x] **Improve route naming and grouping**
  - Clean up route display names (e.g., inconsistent capitalization/suffixes like `- Syracuse`, `Snomobile`, `Onandaga`) and review zone groupings.
