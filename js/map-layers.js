(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseMapLayers = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const TERRARIUM_URL_TEMPLATE =
    "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
  const TERRARIUM_MAX_ZOOM = 14;
  const PHOTON_BASE_URL = "https://photon.komoot.io/api/";
  const PADUS_QUERY_URL =
    "https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/Public_Access/FeatureServer/0/query";

  const SLOPE_LEGEND = Object.freeze([
    Object.freeze({ label: "15–25°", color: "#fde047", minDeg: 15, maxDeg: 25 }),
    Object.freeze({ label: "25–30°", color: "#fb923c", minDeg: 25, maxDeg: 30 }),
    Object.freeze({ label: "30–35°", color: "#ef4444", minDeg: 30, maxDeg: 35 }),
    Object.freeze({ label: "35–45°", color: "#b91c1c", minDeg: 35, maxDeg: 45 }),
    Object.freeze({ label: "45°+", color: "#9333ea", minDeg: 45, maxDeg: 90 })
  ]);

  const PADUS_OUT_FIELDS = "Unit_Nm,Pub_Access,Mang_Type,Mang_Name,Des_Tp";

  const PADUS_STYLES = Object.freeze({
    OA: Object.freeze({
      color: "#10b981",
      fillColor: "#10b981",
      fillOpacity: 0.16,
      weight: 1.5,
      label: "Open Access"
    }),
    RA: Object.freeze({
      color: "#f59e0b",
      fillColor: "#f59e0b",
      fillOpacity: 0.16,
      weight: 1.5,
      label: "Restricted"
    }),
    XA: Object.freeze({
      color: "#ef4444",
      fillColor: "#ef4444",
      fillOpacity: 0.18,
      weight: 1.5,
      label: "Closed"
    }),
    UK: Object.freeze({
      color: "#64748b",
      fillColor: "#64748b",
      fillOpacity: 0.12,
      weight: 1.25,
      label: "Unknown"
    })
  });

  const PHOTON_ZOOM_14 = new Set([
    "peak",
    "volcano",
    "saddle",
    "ridge",
    "attraction",
    "viewpoint",
    "park",
    "national_park",
    "nature_reserve",
    "ski",
    "ski_resort",
    "piste",
    "amenity",
    "trailhead",
    "alpine_hut",
    "wilderness_hut",
    "camp_site",
    "parking",
    "resort"
  ]);

  const PHOTON_ZOOM_12 = new Set([
    "town",
    "city",
    "village",
    "hamlet",
    "county",
    "municipality",
    "borough",
    "suburb",
    "locality"
  ]);

  const PHOTON_ZOOM_10 = new Set([
    "state",
    "region",
    "province",
    "territory",
    "country"
  ]);

  const LAT_LON_RE =
    /^([+-]?\d+(?:\.\d+)?)\s*°?\s*([NS])?[\s,;]+([+-]?\d+(?:\.\d+)?)\s*°?\s*([EW])?$/i;

  function parseLatLonQuery(input) {
    if (typeof input !== "string") return null;
    const trimmed = input.trim();
    if (!trimmed) return null;

    const match = trimmed.match(LAT_LON_RE);
    if (!match) return null;

    const rawLat = match[1];
    const hemiLat = match[2] ? match[2].toUpperCase() : "";
    const rawLon = match[3];
    const hemiLon = match[4] ? match[4].toUpperCase() : "";

    // Require either both hemisphere letters or neither
    if (Boolean(hemiLat) !== Boolean(hemiLon)) return null;
    // Disallow combining explicit +/- sign with hemisphere letter
    if (hemiLat && (/^[+-]/.test(rawLat) || /^[+-]/.test(rawLon))) return null;

    let lat = Number(rawLat);
    let lon = Number(rawLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

    if (hemiLat === "S") lat = -lat;
    if (hemiLon === "W") lon = -lon;

    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat, lon };
  }

  function searchLocalItems(query, places = [], routes = [], limit = 6) {
    if (typeof query !== "string") return [];
    const q = query.trim().toLowerCase();
    if (!q) return [];
    if (!Number.isFinite(limit) || limit <= 0) return [];
    const maxItems = Math.floor(limit);
    const tokens = q.split(/\s+/).filter(Boolean);

    const results = [];

    function evaluate(kind, item, label, haystackParts, defaultSublabel) {
      if (!item || typeof item !== "object") return;
      const lat = Number(item.lat);
      const lon = Number(Number.isFinite(item.lon) ? item.lon : item.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

      const labelStr = typeof label === "string" ? label.trim() : "";
      if (!labelStr) return;
      const labelLower = labelStr.toLowerCase();
      const haystack = haystackParts
        .filter(v => typeof v === "string" && v.trim())
        .map(v => v.trim().toLowerCase())
        .join(" ");

      const allTokensMatch = tokens.every(tok => haystack.includes(tok));
      if (!allTokensMatch) return;

      let rank = 2;
      if (labelLower.startsWith(q)) {
        rank = 0;
      } else if (labelLower.includes(q)) {
        rank = 1;
      }

      const subParts = haystackParts
        .slice(1)
        .filter(v => typeof v === "string" && v.trim())
        .map(v => v.trim());

      results.push({
        rank,
        entry: {
          kind,
          id: item.id ?? null,
          label: labelStr,
          sublabel: subParts.join(" · ") || defaultSublabel,
          lat,
          lon,
          zoom: 13
        }
      });
    }

    if (Array.isArray(places)) {
      for (const p of places) {
        evaluate("pin", p, p?.name, [p?.name, p?.region, p?.notes], "Saved pin");
      }
    }

    if (Array.isArray(routes)) {
      for (const r of routes) {
        evaluate("tour", r, r?.name, [r?.name, r?.zone, r?.aspect], "Tour route");
      }
    }

    results.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.entry.label.localeCompare(b.entry.label);
    });

    return results.slice(0, maxItems).map(r => r.entry);
  }

  function buildPhotonUrl(query, opts = {}) {
    if (typeof query !== "string") return "";
    const trimmed = query.trim();
    if (trimmed.length < 2) return "";

    const o = opts && typeof opts === "object" ? opts : {};
    const rawLimit = Number.isFinite(o.limit) ? Math.round(o.limit) : 6;
    const limit = Math.max(1, Math.min(50, rawLimit));

    const params = new URLSearchParams();
    params.set("q", trimmed);
    params.set("limit", String(limit));

    if (
      Number.isFinite(o.lat) &&
      Number.isFinite(o.lon) &&
      Math.abs(o.lat) <= 90 &&
      Math.abs(o.lon) <= 180
    ) {
      params.set("lat", String(o.lat));
      params.set("lon", String(o.lon));
    }

    return `${PHOTON_BASE_URL}?${params.toString()}`;
  }

  function pickPhotonZoom(props) {
    const osmValue = typeof props.osm_value === "string" ? props.osm_value.trim().toLowerCase() : "";
    const osmKey = typeof props.osm_key === "string" ? props.osm_key.trim().toLowerCase() : "";
    const type = typeof props.type === "string" ? props.type.trim().toLowerCase() : "";

    if (PHOTON_ZOOM_14.has(osmValue) || osmKey === "amenity") return 14;
    if (PHOTON_ZOOM_12.has(osmValue)) return 12;
    if (PHOTON_ZOOM_10.has(osmValue)) return 10;

    if (PHOTON_ZOOM_14.has(type)) return 14;
    if (PHOTON_ZOOM_12.has(type)) return 12;
    if (PHOTON_ZOOM_10.has(type)) return 10;

    return 13;
  }

  function normalizePhotonResults(geojson, limit = 6) {
    if (!geojson || !Array.isArray(geojson.features)) return [];
    if (!Number.isFinite(limit) || limit <= 0) return [];
    const maxItems = Math.floor(limit);

    const out = [];
    const seen = new Set();

    for (const feature of geojson.features) {
      if (out.length >= maxItems) break;
      const coords = feature?.geometry?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) continue;

      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;

      const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const props = feature?.properties && typeof feature.properties === "object"
        ? feature.properties
        : {};

      const streetLine = [props.housenumber, props.street].filter(Boolean).join(" ").trim();
      const label = (
        props.name ||
        streetLine ||
        props.city ||
        props.county ||
        props.state ||
        props.country ||
        `${lat.toFixed(4)}, ${lon.toFixed(4)}`
      ).toString().trim();

      const labelLower = label.toLowerCase();
      const subSeen = new Set([labelLower]);
      const subParts = [];
      for (const part of [props.city, props.county, props.state, props.country]) {
        if (typeof part !== "string") continue;
        const clean = part.trim();
        if (!clean) continue;
        const low = clean.toLowerCase();
        if (subSeen.has(low)) continue;
        subSeen.add(low);
        subParts.push(clean);
      }

      const osmValue = typeof props.osm_value === "string"
        ? props.osm_value
        : (typeof props.type === "string" ? props.type : "");

      out.push({
        kind: "place",
        label,
        sublabel: subParts.join(", "),
        lat,
        lon,
        zoom: pickPhotonZoom(props),
        osmValue
      });
    }

    return out;
  }

  function decodeTerrariumElevation(r, g, b) {
    return (r * 256 + g + b / 256) - 32768;
  }

  function terrariumTileUrl(x, y, z) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) return "";
    if (z < 0 || z > TERRARIUM_MAX_ZOOM) return "";
    const maxIdx = Math.pow(2, z);
    if (x < 0 || x >= maxIdx || y < 0 || y >= maxIdx) return "";
    return TERRARIUM_URL_TEMPLATE
      .replace("{z}", String(z))
      .replace("{x}", String(x))
      .replace("{y}", String(y));
  }

  function metersPerPixelAtLat(latDeg, zoom) {
    return (156543.03392 * Math.cos((latDeg * Math.PI) / 180)) / Math.pow(2, zoom);
  }

  function computeSlopeAspect(elevGrid, width, height, cellSizeM) {
    const w = Number.isInteger(width) ? width : 0;
    const h = Number.isInteger(height) ? height : 0;
    const total = w * h;
    if (
      !elevGrid ||
      w <= 0 ||
      h <= 0 ||
      elevGrid.length < total ||
      !Number.isFinite(cellSizeM) ||
      cellSizeM <= 0
    ) {
      return { slopes: new Float32Array(0), aspects: new Float32Array(0) };
    }

    const slopes = new Float32Array(total);
    const aspects = new Float32Array(total);
    aspects.fill(NaN);

    const denom = 8 * cellSizeM;
    const radToDeg = 180 / Math.PI;

    function computeAt(x, y) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < w - 1 ? x + 1 : w - 1;
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;

      const a = elevGrid[ym * w + xm];
      const b = elevGrid[ym * w + x];
      const c = elevGrid[ym * w + xp];
      const d = elevGrid[y * w + xm];
      const f = elevGrid[y * w + xp];
      const g = elevGrid[yp * w + xm];
      const hh = elevGrid[yp * w + x];
      const ii = elevGrid[yp * w + xp];

      const idx = y * w + x;
      if (
        !Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) ||
        !Number.isFinite(d) || !Number.isFinite(f) ||
        !Number.isFinite(g) || !Number.isFinite(hh) || !Number.isFinite(ii)
      ) {
        slopes[idx] = 0;
        aspects[idx] = NaN;
        return;
      }

      // Horn's 3x3 gradient (raster space: +x = East, +y = South)
      const dzdx = ((c + 2 * f + ii) - (a + 2 * d + g)) / denom;
      const dzdy = ((g + 2 * hh + ii) - (a + 2 * b + c)) / denom;

      const rise = Math.hypot(dzdx, dzdy);
      const slopeDeg = Math.atan(rise) * radToDeg;
      slopes[idx] = slopeDeg;

      if (slopeDeg < 0.5) {
        aspects[idx] = NaN;
      } else {
        // Downhill direction vector in compass axes: East = -dzdx, North = +dzdy
        const rawBearing = Math.atan2(-dzdx, dzdy) * radToDeg;
        aspects[idx] = ((rawBearing % 360) + 360) % 360;
      }
    }

    if (w >= 3 && h >= 3) {
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          computeAt(x, y);
        }
      }
      // Clamp boundary pixels to their nearest interior neighbor
      for (let y = 0; y < h; y++) {
        const cy = y === 0 ? 1 : (y === h - 1 ? h - 2 : y);
        for (let x = 0; x < w; x++) {
          if (y > 0 && y < h - 1 && x > 0 && x < w - 1) continue;
          const cx = x === 0 ? 1 : (x === w - 1 ? w - 2 : x);
          const idx = y * w + x;
          const src = cy * w + cx;
          slopes[idx] = slopes[src];
          aspects[idx] = aspects[src];
        }
      }
    } else {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          computeAt(x, y);
        }
      }
    }

    return { slopes, aspects };
  }

  function slopeAngleToRgba(slopeDeg) {
    if (!Number.isFinite(slopeDeg) || slopeDeg < 15) return [0, 0, 0, 0];
    if (slopeDeg < 25) return [253, 224, 71, 130];
    if (slopeDeg < 30) return [251, 146, 60, 165];
    if (slopeDeg < 35) return [239, 68, 68, 185];
    if (slopeDeg < 45) return [185, 28, 28, 200];
    return [147, 51, 234, 210];
  }

  function buildPadusQueryUrl(bounds, opts = {}) {
    if (!bounds || typeof bounds !== "object") return "";
    const { west, south, east, north } = bounds;
    if (
      !Number.isFinite(west) ||
      !Number.isFinite(south) ||
      !Number.isFinite(east) ||
      !Number.isFinite(north)
    ) {
      return "";
    }
    if (west >= east || south >= north) return "";

    const o = opts && typeof opts === "object" ? opts : {};
    const rawCount = Number.isFinite(o.resultRecordCount) ? Math.round(o.resultRecordCount) : 150;
    const resultRecordCount = Math.max(1, Math.min(500, rawCount));

    const params = new URLSearchParams();
    params.set("where", "1=1");
    params.set("geometry", `${west},${south},${east},${north}`);
    params.set("geometryType", "esriGeometryEnvelope");
    params.set("inSR", "4326");
    params.set("spatialRel", "esriSpatialRelIntersects");
    params.set("outFields", PADUS_OUT_FIELDS);
    params.set("outSR", "4326");
    params.set("f", "geojson");
    params.set("resultRecordCount", String(resultRecordCount));

    return `${PADUS_QUERY_URL}?${params.toString()}`;
  }

  function padusStyleForAccess(pubAccess) {
    const code = typeof pubAccess === "string" ? pubAccess.trim().toUpperCase() : "";
    const style = Object.prototype.hasOwnProperty.call(PADUS_STYLES, code)
      ? PADUS_STYLES[code]
      : PADUS_STYLES.UK;
    return { ...style };
  }

  return {
    TERRARIUM_URL_TEMPLATE,
    TERRARIUM_MAX_ZOOM,
    PHOTON_BASE_URL,
    PADUS_QUERY_URL,
    SLOPE_LEGEND,
    parseLatLonQuery,
    searchLocalItems,
    buildPhotonUrl,
    normalizePhotonResults,
    decodeTerrariumElevation,
    terrariumTileUrl,
    metersPerPixelAtLat,
    computeSlopeAspect,
    slopeAngleToRgba,
    buildPadusQueryUrl,
    padusStyleForAccess
  };
});
