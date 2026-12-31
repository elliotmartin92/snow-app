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
  const MAX_MERCATOR_LAT = 85.05112877980659;
  const MIN_TILE_SIZE = 64;
  const MAX_TILE_SIZE = 1024;

  const FBFM40_CODES = Object.freeze({
    91: "NB1 Urban",
    92: "NB2 Snow/Ice",
    93: "NB3 Ag",
    98: "NB8 Water",
    99: "NB9 Bare"
  });

  const OVERLAYS = Object.freeze([
    Object.freeze({
      id: "cc",
      label: "Tree Canopy Cover (CC)",
      shortLabel: "Canopy Cover",
      service: "LF2025_CC_CONUS",
      defaultOpacity: 0.55,
      description: "30 m tree-only canopy cover in 10% bins (LF2025).",
      skiHint: "Pure tree cover (10–100%). 20–60% favors glades; gray = non-forested.",
      attribution: "LANDFIRE LF2025 CC (USGS/USFS)",
      legendLabel: "Canopy Cover",
      legendLow: "10%",
      legendHigh: "90–100%",
      legendClass: "ramp-bar-cc",
      legendType: "ramp",
      legendStops: Object.freeze([
        "#eaffbf",
        "#bbe695",
        "#8cc96d",
        "#62b04a",
        "#3b992b",
        "#008000",
        "#0f5c0b",
        "#113d0c",
        "#10240c"
      ]),
      nonForestedColor: "#b0b0b0",
      nonForestedLabel: "Non-forested"
    }),
    Object.freeze({
      id: "cbd",
      label: "Canopy Bulk Density (CBD)",
      shortLabel: "Canopy Density",
      service: "LF2025_CBD_CONUS",
      defaultOpacity: 0.55,
      description: "30 m canopy fuel bulk density (tree crown spacing).",
      skiHint: "Lower values indicate wider tree spacing and more open glades. Cyan/blue = denser crown fuel; black = non-forested.",
      attribution: "LANDFIRE LF2025 CBD (USGS/USFS)",
      legendLabel: "CBD",
      legendLow: "0.01 Open",
      legendHigh: "0.45+ kg/m³",
      legendClass: "ramp-bar-cbd",
      legendType: "ramp",
      legendStops: Object.freeze(["#beffe8", "#94d8da", "#6eb4cd", "#4089be", "#004da8"]),
      nonForestedColor: "#000000",
      nonForestedLabel: "Non-forested"
    }),
    Object.freeze({
      id: "cbh",
      label: "Canopy Base Height (CBH)",
      shortLabel: "Canopy Base Ht",
      service: "LF2025_CBH_CONUS",
      defaultOpacity: 0.55,
      description: "30 m height from ground to lowest live branches.",
      skiHint: "Higher values suggest cleaner under-canopy turns. Amber = low limbs; blue = high crown; black = non-forested.",
      attribution: "LANDFIRE LF2025 CBH (USGS/USFS)",
      legendLabel: "CBH",
      legendLow: "0.2 m low",
      legendHigh: "10+ m high",
      legendClass: "ramp-bar-cbh",
      legendType: "ramp",
      legendStops: Object.freeze(["#faa905", "#e6a317", "#c0973a", "#808373", "#4070ad", "#005ce6"]),
      nonForestedColor: "#000000",
      nonForestedLabel: "Non-forested"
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
      legendClass: "ramp-bar-evc",
      legendType: "categories",
      legendCategories: Object.freeze([
        Object.freeze({ label: "Tree", color: "#408f28", range: "10–99%" }),
        Object.freeze({ label: "Shrub", color: "#c47654", range: "10–79%" }),
        Object.freeze({ label: "Herb", color: "#ff8d36", range: "10–99%" }),
        Object.freeze({ label: "Crops", color: "#ffff78" }),
        Object.freeze({ label: "Developed", color: "#ad001c" })
      ])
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
      legendClass: "ramp-bar-fbfm",
      legendType: "categories",
      legendCategories: Object.freeze([
        Object.freeze({ label: "TL (Timber Litter)", color: "#00c5ff", hint: "Cleanest" }),
        Object.freeze({ label: "TU (Understory)", color: "#70a800" }),
        Object.freeze({ label: "GR (Grass)", color: "#f5de29" }),
        Object.freeze({ label: "GS (Grass-Shrub)", color: "#ff6300" }),
        Object.freeze({ label: "SH (Brush)", color: "#a83800", hint: "Avoid" }),
        Object.freeze({ label: "SB (Slash/Blowdown)", color: "#c500ff", hint: "Avoid" }),
        Object.freeze({ label: "NB (Non-burn/Water)", color: "#686868" })
      ])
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

  function buildIdentifyUrl(overlayId, lat, lon) {
    const overlay = getOverlayById(overlayId);
    if (!overlay) return "";
    if (typeof lat !== "number" || typeof lon !== "number") return "";
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "";
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return "";

    const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
    const latRad = clampedLat * (Math.PI / 180);
    const x = lon * (Math.PI / 180) * EARTH_RADIUS_M;
    const y = Math.log(Math.tan(Math.PI / 4 + latRad / 2)) * EARTH_RADIUS_M;
    const geometry = JSON.stringify({ x, y, spatialReference: { wkid: 3857 } });

    const params = new URLSearchParams({
      geometry,
      geometryType: "esriGeometryPoint",
      returnGeometry: "false",
      returnCatalogItems: "false",
      f: "json"
    });
    return `${LANDFIRE_BASE}/${overlay.service}/ImageServer/identify?${params.toString()}`;
  }

  function formatFbfm40Code(code) {
    if (!Number.isInteger(code)) return null;
    if (Object.prototype.hasOwnProperty.call(FBFM40_CODES, code)) {
      return FBFM40_CODES[code];
    }
    if (code >= 101 && code <= 109) return `GR${code - 100} Grass`;
    if (code >= 121 && code <= 124) return `GS${code - 120} Grass-Shrub`;
    if (code >= 141 && code <= 149) return `SH${code - 140} Brush`;
    if (code >= 161 && code <= 165) return `TU${code - 160} Understory`;
    if (code >= 181 && code <= 189) return `TL${code - 180} Timber Litter`;
    if (code >= 201 && code <= 204) return `SB${code - 200} Slash/Blowdown`;
    return null;
  }

  function formatIdentifyValue(overlayId, rawValue) {
    if (rawValue === null || rawValue === undefined) return "No data";
    if (typeof rawValue === "number" && !Number.isFinite(rawValue)) return "No data";

    const trimmed = String(rawValue).trim();
    if (!trimmed || trimmed.toLowerCase() === "nodata") return "No data";

    const num = parseFiniteNumber(trimmed);
    if (num === -9999) return "No data";

    switch (overlayId) {
      case "cc":
        if (num === null) return trimmed;
        if (num >= 0 && num < 10) return "Non-forested";
        if (num >= 10 && num <= 100) return `${num}% tree cover`;
        return trimmed;
      case "cbd":
        if (num === null) return trimmed;
        if (num === 0) return "Non-forested";
        if (num > 0) return `${(num / 100).toFixed(2)} kg/m³`;
        return trimmed;
      case "cbh":
        if (num === null) return trimmed;
        if (num === 0) return "Non-forested";
        if (num > 0) return `${(num / 10).toFixed(1)} m`;
        return trimmed;
      case "evc":
        if (num === null) return trimmed;
        if (num >= 101 && num <= 199) return `Tree cover ${num - 100}%`;
        if (num >= 201 && num <= 299) return `Shrub cover ${num - 200}%`;
        if (num >= 301 && num <= 399) return `Herb cover ${num - 300}%`;
        return `Class ${num}`;
      case "fbfm40": {
        if (num === null) return trimmed;
        const formatted = formatFbfm40Code(num);
        return formatted || trimmed;
      }
      default:
        return trimmed;
    }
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
    buildTileUrl,
    buildIdentifyUrl,
    formatIdentifyValue
  };
});
