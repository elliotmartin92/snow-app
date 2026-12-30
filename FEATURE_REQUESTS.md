# Feature Requests

Active backlog of bugs, tweaks, and feature requests to be implemented.

## Bugs

## Tweaks

## Feature Requests
- [x] **Feature parity of tour pages with point pages**
  - Upgraded `renderTourDetailBody` with `.chart-panel` styling, preserved scroll position, midpoint coords/elev/GPS distance/model subtitle, NWS winter alerts, linked resort reports, `formatSnodasSub` density/SWE labels, async multi-model comparison grid, `renderSnowAndBaseChart`, shared tappable 10-day forecast table + hourly wind/temp breakdown, nearby webcams, full external links row, and `#modelSelect` refresh for open standalone tours.
- [x] **Check: Android app optimizations**
  - Fixed native `httpGet` dropping request headers (allowlisting `Accept`/`If-None-Match`/`If-Modified-Since` for NWS GeoJSON), bounded plugin thread pool to 4, added native `shareText` via `FileProvider` (fixes Export in WebView), skipped/canceled 3-hr `WorkManager` wakes when no alerts are enabled, added SDK 35 edge-to-edge safe-area insets, removed unused Google Fonts links, added in-memory cache backing + 15-min OM TTL (`OM_CACHE_KEY` capped at 20), foreground `visibilitychange` refresh, and smart edit saves that skip full re-fetch when coordinates are unchanged.
- [x] **Winter map is too blurry — find alternative sources**
  - Upgraded `Sat Winter` to layer NASA GIBS **HLS Sentinel-2** (`HLS_S30_Nadir_BRDF_Adjusted_Reflectance`, 30 m/px, `maxNativeZoom: 12`, clear snow date `2025-01-22`) over `VIIRS_NOAA20_CorrectedReflectance_TrueColor` (`2026-02-02` fallback for swath/cloud gaps) with Esri reference labels.
- [x] **Ability to draw tour tracks**
  - Added `js/tracks.js` UMD module and `+ Draw Tour` interactive map drawing toolbar (`Undo`, `Clear`, `Save Track`, `Cancel`, live distance, back/`Escape` cancel) with optional Open-Meteo vertex elevation enrichment (flat fallback offline) and `localStorage` persistence.
- [x] **Ability to import/export tracks (individual and bulk)**
  - Added pure-JS single/bulk **GPX 1.1**, **GeoJSON**, and **SnowBase JSON** import/export in `js/tracks.js` (with `tests/tracks.test.js`), UI buttons for individual tour export/delete and bulk import/export with deduplication, and native Android `shareText` export fallback (also fixing `Export Pins`).
- [x] **Tree density maps or overlays**
  - Added toggleable **Tree Canopy** overlay pill using **MRLC / USFS NLCD Tree Canopy Cover 2021** WMS (`mrlc_display:nlcd_tcc_conus_2021_v2021-4`, 30 m/px, 0% transparent, public domain, `opacity: 0.55`) with dynamic legend ramp and attribution.
- [x] **Overlay trails and/or topo on satellite**
  - Added independent toggleable **Contours** (USGS dynamic `contours/MapServer/export` PNG32) and **Trails** (OpenSnowMap Pistes + Waymarked Trails Hiking) overlays layerable on any basemap including `Sat Summer` and `Sat Winter`, with dynamic legend attributions.
