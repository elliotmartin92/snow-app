# Feature Requests

Active backlog of bugs, tweaks, and feature requests to be implemented.

## Bugs
- [x] **48-hour look is bugged (consider removing)**
  - The "Next 48 Hours — Timing & Freezing Level" strip is bugged (e.g., identical icons/temps/`—` shown across hours). Also largely superseded by the tap-a-day dropdown hourly forecast — removed in favor of the daily tap-to-expand hourly breakdown.
- [x] **Map scale stays static when swapping overlays**
  - Switching map overlays now dynamically updates the map legend/color scale (SNODAS snow depth, NEXRAD reflectivity, HRRR precip type / reflectivity, or None).
- [x] **Overlays use checkmarks instead of mutually exclusive toggles**
  - Converted raster map overlays (`None`, `SNODAS`, `Live Radar`, `Future Radar`) to a mutually exclusive radio selector (while keeping `Tour Routes` as an independent vector overlay toggle).

## Tweaks
- [x] **Default map layer to Topo**
  - Default map basemap changed to `Topo` (USGS National Map), with `Dark` loaded lazily when selected.

## Feature Requests
- [x] **Distance to tour zone**
  - Precalculated tour zone centroids (`computeZoneCentroids`) and displayed distance to each zone in the Tours zone header and filter dropdown using GPS location.
- [x] **OpenStreetMap / trail basemap**
  - Added an `OSM Trails` basemap combining OpenStreetMap standard tiles with Waymarked Trails hiking route overlays.

