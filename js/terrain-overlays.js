(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseTerrainOverlays = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const LANDFIRE_BASE = "https://lfps.usgs.gov/arcgis/rest/services/Landfire_LF2025";
  const TREEMAP_EXPLORER_URL = "https://apps.fs.usda.gov/lcms-viewer/treemap.html";
  const TREEMAP_DATA_URL = "https://data.fs.usda.gov/geodata/rastergateway/treemap/";
  const DEFAULT_TILE_SIZE = 256;

  const EARTH_RADIUS_M = 6378137;
  const WORLD_HALF_EXTENT = 20037508.342789244; // Math.PI * EARTH_RADIUS_M
  const MIN_TILE_SIZE = 64;
  const MAX_TILE_SIZE = 1024;

  const OVERLAYS = Object.freeze([
    Object.freeze({
      id: "cbd",
      label: "Canopy Bulk Density (CBD)",
      shortLabel: "Canopy Density",
      service: "LF2025_CBD_CONUS",
      defaultOpacity: 0.55,
      description: "30 m canopy fuel bulk density (tree crown spacing).",
      skiHint: "Lower values indicate wider tree spacing and more open glades.",
      attribution: "LANDFIRE LF2025 CBD (USGS/USFS)",
      legendLabel: "CBD",
      legendLow: "Open",
      legendHigh: "Dense",
      legendClass: "ramp-bar-cbd"
    }),
    Object.freeze({
      id: "cbh",
      label: "Canopy Base Height (CBH)",
      shortLabel: "Canopy Base Ht",
      service: "LF2025_CBH_CONUS",
      defaultOpacity: 0.55,
      description: "30 m height from ground to lowest live branches.",
      skiHint: "Higher values suggest cleaner under-canopy turns vs. low-branching thickets.",
      attribution: "LANDFIRE LF2025 CBH (USGS/USFS)",
      legendLabel: "CBH",
      legendLow: "Low limbs",
      legendHigh: "High crown",
      legendClass: "ramp-bar-cbh"
    }),
    Object.freeze({
      id: "evc",
      label: "Existing Veg Cover (EVC)",
      shortLabel: "Veg Cover",
      service: "LF2025_EVC_CONUS",
      defaultOpacity: 0.5,
      description: "30 m cover separating open/herb, shrub/brush, and tree canopy.",
      skiHint: "Avoid dense shrub classes; target open meadows or mature tree cover.",
      attribution: "LANDFIRE LF2025 EVC (USGS/USFS)",
      legendLabel: "EVC",
      legendLow: "Open/Herb",
      legendHigh: "Shrub/Tree",
      legendClass: "ramp-bar-evc"
    }),
    Object.freeze({
      id: "fbfm40",
      label: "Surface Fuels / Brush (FBFM40)",
      shortLabel: "Brush & Fuels",
      service: "LF2025_FBFM40_CONUS",
      defaultOpacity: 0.52,
      description: "30 m surface fuel model separating timber litter, brush, grass, and slash/blowdown.",
      skiHint: "Timber litter (TL) skis cleaner; dense shrub (SH) and slash/blowdown (SB) catch skis.",
      attribution: "LANDFIRE LF2025 FBFM40 (USGS/USFS)",
      legendLabel: "Fuels",
      legendLow: "Timber/Grass",
      legendHigh: "Brush/Slash",
      legendClass: "ramp-bar-fbfm"
    })
  ]);

  function parseFiniteNumber(value) {
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) return null;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : null;
    }
    return null;
  }

  function listOverlays() {
    return OVERLAYS.slice();
  }

  function getOverlayById(id) {
    if (typeof id !== "string" || !id) return null;
    for (let i = 0; i < OVERLAYS.length; i++) {
      if (OVERLAYS[i].id === id) return OVERLAYS[i];
    }
    return null;
  }

  function mercatorBboxFromTile(x, y, z) {
    if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number") {
      return null;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return null;
    }
    if (z < 0 || !Number.isInteger(z)) {
      return null;
    }
    const n = Math.pow(2, z);
    if (!Number.isFinite(n) || x < 0 || y < 0 || x >= n || y >= n) {
      return null;
    }

    const worldSpan = WORLD_HALF_EXTENT * 2;
    const tileSpan = worldSpan / n;
    const minX = -WORLD_HALF_EXTENT + x * tileSpan;
    const maxX = minX + tileSpan;
    const maxY = WORLD_HALF_EXTENT - y * tileSpan;
    const minY = maxY - tileSpan;

    return [minX, minY, maxX, maxY];
  }

  function normalizeBbox(bbox3857) {
    let parts = null;
    if (Array.isArray(bbox3857)) {
      if (bbox3857.length !== 4) return null;
      parts = bbox3857;
    } else if (typeof bbox3857 === "string") {
      const split = bbox3857.split(",");
      if (split.length !== 4) return null;
      parts = split;
    } else {
      return null;
    }

    const minX = parseFiniteNumber(parts[0]);
    const minY = parseFiniteNumber(parts[1]);
    const maxX = parseFiniteNumber(parts[2]);
    const maxY = parseFiniteNumber(parts[3]);
    if (minX === null || minY === null || maxX === null || maxY === null) {
      return null;
    }
    if (minX >= maxX || minY >= maxY) {
      return null;
    }
    return [minX, minY, maxX, maxY];
  }

  function clampTileSize(rawSize) {
    const num = Number(rawSize || DEFAULT_TILE_SIZE);
    if (!Number.isFinite(num)) return DEFAULT_TILE_SIZE;
    return Math.max(MIN_TILE_SIZE, Math.min(MAX_TILE_SIZE, Math.round(num)));
  }

  function buildExportImageUrl(overlayId, bbox3857, opts = {}) {
    const overlay = getOverlayById(overlayId);
    if (!overlay) return "";
    const bbox = normalizeBbox(bbox3857);
    if (!bbox) return "";

    const options = opts && typeof opts === "object" ? opts : {};
    const size = clampTileSize(options.size);
    const params = new URLSearchParams({
      bbox: `${bbox[0]},${bbox[1]},${bbox[2]},${bbox[3]}`,
      bboxSR: "3857",
      imageSR: "3857",
      size: `${size},${size}`,
      format: "png32",
      transparent: "true",
      noData: "0",
      f: "image"
    });
    return `${LANDFIRE_BASE}/${overlay.service}/ImageServer/exportImage?${params.toString()}`;
  }

  function buildTileUrl(overlayId, x, y, z, opts = {}) {
    const bbox = mercatorBboxFromTile(x, y, z);
    if (!bbox) return "";
    return buildExportImageUrl(overlayId, bbox, opts);
  }

  return {
    LANDFIRE_BASE,
    TREEMAP_EXPLORER_URL,
    TREEMAP_DATA_URL,
    DEFAULT_TILE_SIZE,
    OVERLAYS,
    listOverlays,
    getOverlayById,
    mercatorBboxFromTile,
    buildExportImageUrl,
    buildTileUrl
  };
});
