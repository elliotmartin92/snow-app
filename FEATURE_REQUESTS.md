# Feature Requests

Active backlog of bugs, tweaks, and feature requests to be implemented.

## Bugs
- [x] **Possible bug: brush/foliage overlay scales don't match map or are unclear**
  - Replaced all 4 mismatched hardcoded CSS ramps with server-verified LANDFIRE LF2025 legends (`1A`): accurate ramps with units for `CC`/`CBD`/`CBH` (plus Non-Forested swatch note) and labeled categorical color chips for `EVC` and `FBFM40`.

## Tweaks

## Feature Requests
- [x] **Intuitive way to minimize and bring up map viz controls**
  - Implemented `2A`: slim persistent map header bar with collapsible `Layers ▾` drawer (`#mapControlsToggleBtn` / `#mapControlsDrawer`), active summary badge (`SNODAS · Topo · +N`), persisted state, and `⛶ Expand`.
- [x] **Add location search on map**
  - Implemented `3A`: Photon (`photon.komoot.io/api/`) autocomplete + instant local pin/tour search + raw `lat, lon` jumping in `#mapSearchInput`. Selecting a result flies to the location and opens the probe popup with `Inspect Pixel` and `+ Save Spot`.
- [x] **Evaluate removing Tree Canopy overlay (or move to Scouting)**
  - Implemented `Option C`: removed standalone NLCD 2021 `Tree Canopy` pill and `mrlc.gov` WMS; added LANDFIRE **`LF2025_CC_CONUS`** (pure tree cover, 10% bins) inside `Scouting`.
- [x] **10× Upgrade Suite**
  - Added `js/snow-intel.js` (Go/No-Go tour score, surface & wind-loading classifier, SLR quality, 14-day SNODAS delta history), `js/map-layers.js` (Terrarium live slope-angle canvas shading, USGS PAD-US v3.0 public lands overlay, tap-to-inspect X-Ray pixel query), `js/field-log.js` (field observations, SNODAS bias calibration, SMS/Signal trip-plan share, `#tour=`/`#pin=`/`#ll=` deep links), live GPS dot + track recording, and `sw.js` offline app-shell/tile caching with per-tour `Offline` cache button.
