# Feature Requests

Active backlog of bugs, tweaks, and feature requests to be implemented.

## Bugs

## Tweaks

## Feature Requests
- [x] **Clarification / merge redundant 10-day base panels**
  - Confirmed they partially overlapped (unadjusted snowfall+base chart vs. aspect-adjusted base chart) and merged them into a single **"10-Day Snowfall & Projected Base"** panel on the tour detail page with the aspect mode badge (`14d dynamic` / `static`), thaw/recent-snow summary, 4 KPI tiles, and one unified chart plotting snowfall bars, ensemble whiskers/band, SNODAS reference line, unadjusted dashed baseline, and solid aspect-adjusted base curve.
- [x] **Move tour drawing / import / export to a new page**
  - Added a dedicated **`Tracks`** tab (`#viewTracks` / `#tracksWrap`) in the main view switcher containing `+ Draw Tour`, `Import` (with zone-assignment selector), `Export All`, custom track management (inline zone reassignment, Open/Export/Delete), and deleted default-tour recovery. Removed those controls from the `Tours` filter bar.
- [x] **Plot text is too small**
  - Increased SVG chart typography across the board (`renderSparkBars`: `8.5` → `10.5`, full charts `renderSnowAndBaseChart`, `renderFreezeChart`, `renderTourElevationChart`, `renderTourFreezeBandChart`: `9.5–10.5` → `12.5`) with expanded chart heights and padding so labels never clip.
- [x] **Use proper legends instead of text descriptions above plots**
  - Added visual swatch styles (`.swatch-bar`, `.swatch-line`, `.swatch-line-dashed`, `.swatch-band`) under `.legend-inline` and replaced prose descriptions above point and tour plots with visual swatch legends.
- [x] **Assign new tours to existing zones (manual or auto by distance)**
  - Added `findNearestZone` and `listZonesWithDistances` helpers in `js/tours.js` (with tests in `tests/tours.test.js`). Upgraded Save Track modal (`#trackSaveZoneSelect` with live nearest-zone preview, distance-sorted existing zones, and `New / custom zone…` option), added import zone mode (`#importZoneMode`) on the `Tracks` page, and added inline zone reassignment for custom tracks.
- [x] **Ability to delete points and tours**
  - Added `#deleteFromDetailBtn` on the Point Detail header (shared `deletePlaceById` with confirmation) alongside Edit Pin's delete button. Extended `deleteTourById` to support deleting both custom and built-in tours (persisting deleted built-in IDs in `snowbase.deletedTourIds.v1`) with a `Restore Default Tours` banner on the `Tracks` page.
- [x] **Unsaved map points should not run any queries**
  - Updated `map.on("click")` to drop a marker and show a lightweight popup with coordinates and `+ Save This Spot` without triggering Open-Meteo, SNODAS, or NWS requests until the spot is actually saved.
- [x] **USFS TreeMap overlay(s) for scouting skiable terrain**
  - Verified raw USFS TreeMap REST services return HTTP 403 (download/GEE-only) while USGS/USFS **LANDFIRE LF2025** (`ImageServer/exportImage`, 30 m/px, public, CORS `*`, PNG32) is live. Added `js/terrain-overlays.js` (with `tests/terrain-overlays.test.js`) and a collapsible **`Scouting`** map overlay menu for **Canopy Bulk Density (CBD)**, **Canopy Base Height (CBH)**, **Existing Veg Cover (EVC)**, and **Surface Fuels / Brush (FBFM40)** with dynamic legends, ski hints, attributions, and a link to the official USFS TreeMap Explorer.
