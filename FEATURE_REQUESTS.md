# Feature Requests

Active backlog of bugs, tweaks, and feature requests to be implemented.

## Bugs
- [x] **GPS distance can't be sorted for in tours**
  - Added `Sort: Distance (GPS) ↑` (`gps_asc`) to `#toursSort` (relabeled route length to `Sort: Route Length ↓`). Both tour zones and routes within each zone now sort nearest-first using GPS coordinates, triggering location lookup automatically when missing/stale, and showing per-route distance on cards.

## Tweaks

## Feature Requests
- [x] **Add satellite option to map (summer and winter options if possible)**
  - Added `Sat Summer` (USGS National Map `USGSImageryOnly` leaf-on orthoimagery, `maxNativeZoom: 16`) and `Sat Winter` (NASA GIBS `VIIRS_NOAA20_CorrectedReflectance_TrueColor` clear-sky snowpack capture `2026-02-02`, `maxNativeZoom: 9`) basemaps with Esri `World_Boundaries_and_Places` reference labels and legend attribution notes.
- [x] **Estimated 10-day base on Tours page (with aspect-adjusted baseline)**
  - Added `getAspectSnowFactor` and `projectTourBase10d` in `js/tours.js` (scaling baseline depth and melt/loss deltas by slope aspect while keeping positive snowfall uninflated). Rendered 10-day estimate readouts with sparklines on tour cards and a KPI summary + dual-line SVG chart (aspect-adjusted vs. unadjusted) in the tour detail view.

