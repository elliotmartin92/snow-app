# Feature Requests

Active backlog of bugs, tweaks, and feature requests to be implemented.

## Bugs
- [x] **Daily hourly forecast hint text overhangs on the left**
  - Shortened to `Tap a day for hourly temp & wind.` and moved outside `.day-table-wrap` into `.day-table-section` with clean `0 2px 6px` margin so it no longer overhangs, clips, or scrolls off horizontally.

## Tweaks

## Feature Requests
- [x] **Add tour sorting option: max base per zone**
  - Added `sortBy: "max_base"` (`Sort: Max Base (Zone) ↓`) to `filterAndSortRoutes` and `groupRoutesByZone` in `js/tours.js` (exposing `maxBaseM` per zone) and wired `#toursSort` in `js/app.js` using each route's aspect-adjusted base (`proj.adjStartM`) with zone header base readouts and unit tests.
- [x] **Make distance the default sort on the Tours page**
  - Changed default `#toursSort` and `state.toursFilters.sortBy` to `gps_asc`, synced the dropdown on render, and auto-triggered silent GPS lookup when opening/booting into the Tours view if coordinates are missing or stale.
- [x] **Add Sutron Hill to Rochester group**
  - Consolidated route `#7707` (`Sutton Hill`, matching "Sutron Hill") into `Rochester Parks` (`#0d9488`, now 4 routes / 10 zones total) in `scripts/export-routes.py`, regenerated `js/routes-data.js`, and updated zone assertions in `tests/tours.test.js`.
