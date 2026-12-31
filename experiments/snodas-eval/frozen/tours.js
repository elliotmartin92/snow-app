(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseTours = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const NEAR_PLACE_MAX_KM = 25;
  const MULTI_PIXEL_SPAN_KM = 1.0;
  const COMPASS_8 = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  // Approximate mid-latitude NY (~42-44°N) clear-sky daily shortwave radiation (MJ/m²/day) by month (1..12)
  const CLEAR_SKY_MJ_BY_MONTH = Object.freeze([
    0, 8.5, 12.0, 17.5, 22.5, 26.5, 28.5, 27.5, 24.0, 18.5, 13.0, 9.0, 7.8
  ]);
  const DEFAULT_CLEAR_SKY_MJ = 9.0;
  const DEFAULT_SUN_RATIO = 0.7;
  const DEFAULT_DYNAMIC_PACK_CM = 40;
  const DYNAMIC_MULT_MIN = 0.55;
  const DYNAMIC_MULT_MAX = 1.35;

  const ASPECT_SNOW_FACTORS = Object.freeze({
    N: Object.freeze({
      aspect: "N",
      baselineMult: 1.12,
      meltMult: 0.72,
      tone: "good",
      label: "Shaded (+12% base, slower melt)",
      summary: "N-facing: +12% base, 0.72× melt"
    }),
    NE: Object.freeze({
      aspect: "NE",
      baselineMult: 1.07,
      meltMult: 0.80,
      tone: "good",
      label: "Mostly shaded (+7% base, slower melt)",
      summary: "NE-facing: +7% base, 0.80× melt"
    }),
    NW: Object.freeze({
      aspect: "NW",
      baselineMult: 1.07,
      meltMult: 0.80,
      tone: "good",
      label: "Mostly shaded (+7% base, slower melt)",
      summary: "NW-facing: +7% base, 0.80× melt"
    }),
    E: Object.freeze({
      aspect: "E",
      baselineMult: 1.00,
      meltMult: 1.00,
      tone: "neutral",
      label: "Neutral sun exposure",
      summary: "E-facing: neutral base, 1.00× melt"
    }),
    W: Object.freeze({
      aspect: "W",
      baselineMult: 1.00,
      meltMult: 1.00,
      tone: "neutral",
      label: "Neutral sun exposure",
      summary: "W-facing: neutral base, 1.00× melt"
    }),
    SE: Object.freeze({
      aspect: "SE",
      baselineMult: 0.91,
      meltMult: 1.22,
      tone: "warn",
      label: "Sun-exposed (−9% base, faster melt)",
      summary: "SE-facing: −9% base, 1.22× melt"
    }),
    SW: Object.freeze({
      aspect: "SW",
      baselineMult: 0.91,
      meltMult: 1.22,
      tone: "warn",
      label: "Sun-exposed (−9% base, faster melt)",
      summary: "SW-facing: −9% base, 1.22× melt"
    }),
    S: Object.freeze({
      aspect: "S",
      baselineMult: 0.85,
      meltMult: 1.35,
      tone: "warn",
      label: "Full sun (−15% base, faster melt)",
      summary: "S-facing: −15% base, 1.35× melt"
    }),
    UNKNOWN: Object.freeze({
      aspect: "mixed",
      baselineMult: 1.00,
      meltMult: 1.00,
      tone: "neutral",
      label: "Unadjusted (mixed/unknown aspect)",
      summary: "Mixed/unknown aspect: neutral base, 1.00× melt"
    })
  });

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371.0;
    const toRad = d => (d * Math.PI) / 180;
    const p1 = toRad(lat1);
    const p2 = toRad(lat2);
    const dp = toRad(lat2 - lat1);
    const dl = toRad(lon2 - lon1);
    const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function findNearestPlace(route, places) {
    if (!route || !Array.isArray(places) || !places.length) return null;
    const midLat = (Array.isArray(route.basePt) && Array.isArray(route.topPt))
      ? 0.5 * (route.basePt[0] + route.topPt[0])
      : route.latlngs?.[0]?.[0];
    const midLon = (Array.isArray(route.basePt) && Array.isArray(route.topPt))
      ? 0.5 * (route.basePt[1] + route.topPt[1])
      : route.latlngs?.[0]?.[1];
    if (!Number.isFinite(midLat) || !Number.isFinite(midLon)) return null;

    let best = null;
    for (const p of places) {
      if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
      const distKm = haversineKm(midLat, midLon, p.lat, p.lon);
      if (!best || distKm < best.distKm) {
        best = { place: p, distKm };
      }
    }
    return best;
  }

  function isNearSavedPlace(route, maxKm = NEAR_PLACE_MAX_KM, distKmOverride = null) {
    const d = Number.isFinite(distKmOverride) ? distKmOverride : route?.nearestPlaceKm;
    return Number.isFinite(d) && d <= maxKm;
  }

  function readBaseDepth(baseDepthByRouteId, routeId) {
    if (!baseDepthByRouteId || routeId == null) return null;
    let raw;
    if (baseDepthByRouteId instanceof Map) {
      if (!baseDepthByRouteId.has(routeId)) return null;
      raw = baseDepthByRouteId.get(routeId);
    } else if (typeof baseDepthByRouteId === "object") {
      if (!Object.prototype.hasOwnProperty.call(baseDepthByRouteId, routeId)) return null;
      raw = baseDepthByRouteId[routeId];
    } else {
      return null;
    }
    return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
  }

  function filterAndSortRoutes(routes, opts = {}) {
    const q = String(opts.query || "").trim().toLowerCase();
    const zone = String(opts.zone || "").trim();
    const minReliefM = Number.isFinite(opts.minReliefM) ? opts.minReliefM : 0;
    const onlyRoundTrip = Boolean(opts.onlyRoundTrip);
    const sortBy = String(opts.sortBy || "relief");
    const userLocation = opts.userLocation;
    const baseDepthByRouteId = opts.baseDepthByRouteId;

    const filtered = (routes || []).filter(r => {
      if (!r) return false;
      if (zone && r.zone !== zone) return false;
      if (onlyRoundTrip && !r.roundTrip) return false;
      if ((r.reliefM ?? 0) < minReliefM) return false;
      if (q) {
        const hay = `${r.name || ""} ${r.rawName || ""} ${r.zone || ""} ${r.aspectLabel || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const routeDistMap = sortBy === "gps_asc"
      ? new Map(filtered.map(r => [r, getRouteDistanceKm(r, userLocation)]))
      : null;
    const routeBaseMap = sortBy === "max_base"
      ? new Map(filtered.map(r => [r, readBaseDepth(baseDepthByRouteId, r.id)]))
      : null;

    return filtered.slice().sort((a, b) => {
      switch (sortBy) {
        case "max_base": {
          const ba = routeBaseMap.get(a);
          const bb = routeBaseMap.get(b);
          const aHas = ba !== null;
          const bHas = bb !== null;
          if (aHas && bHas) {
            if (bb !== ba) return bb - ba;
          } else if (aHas !== bHas) {
            return aHas ? -1 : 1;
          }
          const reliefDiff = (b.reliefM ?? 0) - (a.reliefM ?? 0);
          if (reliefDiff !== 0) return reliefDiff;
          return String(a.name || "").localeCompare(String(b.name || ""));
        }
        case "gps_asc": {
          const da = routeDistMap.get(a);
          const db = routeDistMap.get(b);
          const aHas = Number.isFinite(da);
          const bHas = Number.isFinite(db);
          if (aHas && bHas) {
            if (da !== db) return da - db;
          } else if (aHas !== bHas) {
            return aHas ? -1 : 1;
          }
          return (b.reliefM ?? 0) - (a.reliefM ?? 0);
        }
        case "dist":
          return (b.distanceKm ?? 0) - (a.distanceKm ?? 0);
        case "slope":
          return (b.p90SlopeDeg ?? b.maxSlopeDeg ?? 0) - (a.p90SlopeDeg ?? a.maxSlopeDeg ?? 0);
        case "elev":
          return (b.maxEleM ?? 0) - (a.maxEleM ?? 0);
        case "name":
          return String(a.name || "").localeCompare(String(b.name || ""));
        case "relief":
        default:
          return (b.reliefM ?? 0) - (a.reliefM ?? 0);
      }
    });
  }

  /**
   * Compute great-circle distance (km) from userLocation ({ lat, lon })
   * to a route's midpoint. Returns null if either coordinate is missing/non-finite.
   */
  function getRouteDistanceKm(route, userLocation) {
    const mid = getRouteMidpoint(route);
    if (
      !mid ||
      !userLocation ||
      !Number.isFinite(userLocation.lat) ||
      !Number.isFinite(userLocation.lon)
    ) {
      return null;
    }
    return haversineKm(userLocation.lat, userLocation.lon, mid.lat, mid.lon);
  }

  function getRouteMidpoint(route) {
    if (!route) return null;
    if (
      Array.isArray(route.basePt) &&
      Array.isArray(route.topPt) &&
      Number.isFinite(route.basePt[0]) &&
      Number.isFinite(route.basePt[1]) &&
      Number.isFinite(route.topPt[0]) &&
      Number.isFinite(route.topPt[1])
    ) {
      return {
        lat: 0.5 * (route.basePt[0] + route.topPt[0]),
        lon: 0.5 * (route.basePt[1] + route.topPt[1])
      };
    }
    const first = route.latlngs?.[0];
    if (Array.isArray(first) && Number.isFinite(first[0]) && Number.isFinite(first[1])) {
      return { lat: first[0], lon: first[1] };
    }
    return null;
  }

  function computeZoneCentroids(routes) {
    const accum = new Map();
    for (const r of (routes || [])) {
      if (!r || !r.zone) continue;
      const mid = getRouteMidpoint(r);
      if (!mid) continue;
      if (!accum.has(r.zone)) {
        accum.set(r.zone, { sumLat: 0, sumLon: 0, count: 0 });
      }
      const entry = accum.get(r.zone);
      entry.sumLat += mid.lat;
      entry.sumLon += mid.lon;
      entry.count += 1;
    }
    const out = {};
    for (const [zone, entry] of accum.entries()) {
      out[zone] = {
        lat: entry.sumLat / entry.count,
        lon: entry.sumLon / entry.count,
        count: entry.count
      };
    }
    return out;
  }

  function getZoneDistanceKm(centroid, userLocation) {
    if (
      !centroid ||
      !userLocation ||
      !Number.isFinite(centroid.lat) ||
      !Number.isFinite(centroid.lon) ||
      !Number.isFinite(userLocation.lat) ||
      !Number.isFinite(userLocation.lon)
    ) {
      return null;
    }
    return haversineKm(userLocation.lat, userLocation.lon, centroid.lat, centroid.lon);
  }

  function toExcludeSet(excludeZones) {
    const set = new Set();
    if (excludeZones instanceof Set || Array.isArray(excludeZones)) {
      for (const z of excludeZones) {
        if (typeof z === "string" && z) set.add(z);
      }
    }
    return set;
  }

  function listZonesWithDistances(lat, lon, routes, opts = {}) {
    const options = opts && typeof opts === "object" ? opts : {};
    const centroids = (options.centroidsByZone && typeof options.centroidsByZone === "object")
      ? options.centroidsByZone
      : computeZoneCentroids(routes || []);
    const excluded = toExcludeSet(options.excludeZones);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);

    const names = new Set();
    for (const zone of Object.keys(centroids)) {
      if (zone && !excluded.has(zone)) names.add(zone);
    }
    if (Array.isArray(options.zoneNames)) {
      for (const zone of options.zoneNames) {
        if (typeof zone === "string" && zone && !excluded.has(zone)) names.add(zone);
      }
    }

    const entries = [];
    for (const zone of names) {
      const raw = Object.prototype.hasOwnProperty.call(centroids, zone) ? centroids[zone] : null;
      const validCentroid = raw && Number.isFinite(raw.lat) && Number.isFinite(raw.lon) ? raw : null;
      const distKm = (hasCoords && validCentroid)
        ? haversineKm(lat, lon, validCentroid.lat, validCentroid.lon)
        : null;
      const count = validCentroid && Number.isFinite(validCentroid.count) ? validCentroid.count : 0;
      entries.push({
        zone,
        distKm,
        centroid: validCentroid,
        count
      });
    }

    return entries.sort((a, b) => {
      const aHas = Number.isFinite(a.distKm);
      const bHas = Number.isFinite(b.distKm);
      if (aHas && bHas) {
        if (a.distKm !== b.distKm) return a.distKm - b.distKm;
      } else if (aHas !== bHas) {
        return aHas ? -1 : 1;
      }
      return a.zone.localeCompare(b.zone);
    });
  }

  function findNearestZone(lat, lon, routes, opts = {}) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const options = opts && typeof opts === "object" ? opts : {};
    const maxDistKm = (typeof options.maxDistKm === "number" && Number.isFinite(options.maxDistKm) && options.maxDistKm > 0)
      ? options.maxDistKm
      : null;
    const list = listZonesWithDistances(lat, lon, routes, {
      centroidsByZone: options.centroidsByZone,
      excludeZones: options.excludeZones
    });
    if (!list.length || !Number.isFinite(list[0].distKm)) return null;
    const best = list[0];
    if (maxDistKm !== null && best.distKm > maxDistKm) return null;
    return {
      zone: best.zone,
      distKm: best.distKm,
      centroid: best.centroid
    };
  }

  function groupRoutesByZone(routes, zoneOrder = [], opts = {}) {
    const options = opts && typeof opts === "object" ? opts : {};
    const overrideCentroids = options.centroidsByZone && typeof options.centroidsByZone === "object"
      ? options.centroidsByZone
      : null;
    const hasUserLocation = Object.prototype.hasOwnProperty.call(options, "userLocation")
      && options.userLocation !== undefined;
    const hasBaseDepth = Object.prototype.hasOwnProperty.call(options, "baseDepthByRouteId")
      && options.baseDepthByRouteId !== undefined;
    const sortByMaxBase = String(options.sortBy || "") === "max_base";
    const includeMaxBase = hasBaseDepth || sortByMaxBase;

    const orderIdx = new Map();
    zoneOrder.forEach((z, i) => {
      const name = typeof z === "string" ? z : z?.name;
      if (name) orderIdx.set(name, i);
    });
    const map = new Map();
    for (const r of (routes || [])) {
      if (!r || !r.zone) continue;
      if (!map.has(r.zone)) {
        map.set(r.zone, {
          name: r.zone,
          color: r.zoneColor || "#4baae2",
          routes: []
        });
      }
      map.get(r.zone).routes.push(r);
    }

    const groups = Array.from(map.values()).map(group => {
      const override = overrideCentroids?.[group.name];
      const centroid = override && Number.isFinite(override.lat) && Number.isFinite(override.lon)
        ? override
        : (computeZoneCentroids(group.routes)[group.name] || null);
      const result = {
        ...group,
        centroid
      };
      if (hasUserLocation) {
        result.distanceKm = getZoneDistanceKm(centroid, options.userLocation);
      }
      if (includeMaxBase) {
        let maxBaseM = null;
        for (const r of group.routes) {
          const d = readBaseDepth(options.baseDepthByRouteId, r.id);
          if (d !== null && (maxBaseM === null || d > maxBaseM)) {
            maxBaseM = d;
          }
        }
        result.maxBaseM = maxBaseM;
      }
      return result;
    });

    const sortByGps = String(options.sortBy || "") === "gps_asc" && hasUserLocation;

    return groups.sort((a, b) => {
      if (sortByMaxBase) {
        const ba = a.maxBaseM;
        const bb = b.maxBaseM;
        const aHas = Number.isFinite(ba);
        const bHas = Number.isFinite(bb);
        if (aHas && bHas) {
          if (bb !== ba) return bb - ba;
        } else if (aHas !== bHas) {
          return aHas ? -1 : 1;
        }
      }
      if (sortByGps) {
        const da = a.distanceKm;
        const db = b.distanceKm;
        const aHas = Number.isFinite(da);
        const bHas = Number.isFinite(db);
        if (aHas && bHas) {
          if (da !== db) return da - db;
        } else if (aHas !== bHas) {
          return aHas ? -1 : 1;
        }
      }
      const ia = orderIdx.has(a.name) ? orderIdx.get(a.name) : 999;
      const ib = orderIdx.has(b.name) ? orderIdx.get(b.name) : 999;
      if (ia !== ib) return ia - ib;
      return a.name.localeCompare(b.name);
    });
  }

  function routeBaseContext(route) {
    const p90 = Number(route?.p90SlopeDeg);
    const maxS = Number(route?.maxSlopeDeg);
    const refSlope = Number.isFinite(p90) && p90 > 0 ? p90 : (Number.isFinite(maxS) ? maxS : null);

    let pitchLabel = "Unknown pitch";
    let pitchTone = "neutral";
    let coverNote = "Slope data unavailable.";
    if (refSlope != null) {
      if (refSlope < 14) {
        pitchLabel = "Mellow";
        pitchTone = "good";
        coverNote = "Low-angle trail/glade — skiable on a thinner base than steep pitches.";
      } else if (refSlope < 22) {
        pitchLabel = "Moderate";
        pitchTone = "neutral";
        coverNote = "Moderate pitch — check for logs/brush on thin early-season cover.";
      } else if (refSlope < 28) {
        pitchLabel = "Steep";
        pitchTone = "warn";
        coverNote = "Steep pitch — sheds snow faster and needs a deeper base for clean turns.";
      } else {
        pitchLabel = "Very steep";
        pitchTone = "alert";
        coverNote = "Steep fall line — wind scour and thin-cover hazards likely on shallow bases.";
      }
    }

    const asp = String(route?.aspectLabel || "").toUpperCase();
    let aspectTone = "neutral";
    let aspectNote = "Mixed or unknown sun exposure.";
    if (asp === "N" || asp === "NE" || asp === "NW") {
      aspectTone = "good";
      aspectNote = `${asp}-facing (shaded) — holds snow better between storms.`;
    } else if (asp === "S" || asp === "SE" || asp === "SW") {
      aspectTone = "warn";
      aspectNote = `${asp}-facing (sun-exposed) — more prone to thaw, crust, and loss of base.`;
    } else if (asp === "E" || asp === "W") {
      aspectTone = "neutral";
      aspectNote = `${asp}-facing — moderate sun exposure (morning/afternoon melt).`;
    }

    return { pitchLabel, pitchTone, coverNote, aspectLabel: asp || "—", aspectTone, aspectNote };
  }

  /**
   * Compare a freezing-level height (m) against a route's min→max elevation band (m).
   * Returns: "all_snow" | "mixed" | "all_rain" | "unknown".
   */
  function evaluateFreezeBand(avgFreezeM, minEleM, maxEleM) {
    if (!Number.isFinite(avgFreezeM) || !Number.isFinite(minEleM) || !Number.isFinite(maxEleM)) {
      return "unknown";
    }
    const lo = Math.min(minEleM, maxEleM);
    const hi = Math.max(minEleM, maxEleM);
    if (avgFreezeM <= lo) return "all_snow";
    if (avgFreezeM >= hi) return "all_rain";
    return "mixed";
  }

  /**
   * Choose SNODAS sampling points for a route.
   * Compact routes (<1 km span) usually sit in 1–2 SNODAS pixels (~1 km grid),
   * so default to one representative mid/top sample unless span >= 1 km.
   */
  function getSnodasSamplePoints(route) {
    if (!route || !Array.isArray(route.basePt) || !Array.isArray(route.topPt)) {
      return { multiPixel: false, spanKm: 0, points: [] };
    }
    const spanKm = Number.isFinite(route.spanKm)
      ? route.spanKm
      : haversineKm(route.basePt[0], route.basePt[1], route.topPt[0], route.topPt[1]);
    const multiPixel = Boolean(route.hasMultiPixelSpan || spanKm >= MULTI_PIXEL_SPAN_KM);

    if (multiPixel) {
      return {
        multiPixel: true,
        spanKm,
        points: [
          { key: "base", label: "Base", lat: route.basePt[0], lon: route.basePt[1], eleM: route.basePt[2] },
          { key: "top", label: "Top", lat: route.topPt[0], lon: route.topPt[1], eleM: route.topPt[2] }
        ]
      };
    }
    const midLat = 0.5 * (route.basePt[0] + route.topPt[0]);
    const midLon = 0.5 * (route.basePt[1] + route.topPt[1]);
    const midEle = 0.5 * (route.basePt[2] + route.topPt[2]);
    return {
      multiPixel: false,
      spanKm,
      points: [
        { key: "mid", label: "Route (1 SNODAS cell)", lat: midLat, lon: midLon, eleM: midEle }
      ]
    };
  }

  function snodasRangeSummary(baseDepthM, topDepthM) {
    const hasBase = Number.isFinite(baseDepthM);
    const hasTop = Number.isFinite(topDepthM);
    if (!hasBase && !hasTop) return null;
    if (hasBase && hasTop) {
      return {
        minM: Math.min(baseDepthM, topDepthM),
        maxM: Math.max(baseDepthM, topDepthM),
        deltaM: topDepthM - baseDepthM,
        sameValue: Math.abs(topDepthM - baseDepthM) < 0.005
      };
    }
    const v = hasTop ? topDepthM : baseDepthM;
    return { minM: v, maxM: v, deltaM: 0, sameValue: true };
  }

  function degToAspectLabel(deg) {
    if (!Number.isFinite(deg)) return null;
    const norm = ((deg % 360) + 360) % 360;
    return COMPASS_8[Math.round(norm / 45) % 8];
  }

  /**
   * Return northern-hemisphere mid-latitude solar-exposure multipliers relative
   * to a neutral flat/E–W SNODAS grid cell. Accepts a compass aspect label
   * (N/NE/E/SE/S/SW/W/NW) with an optional numeric degree fallback.
   */
  function getAspectSnowFactor(aspectLabel, aspectDeg) {
    const cleaned = typeof aspectLabel === "string" ? aspectLabel.trim().toUpperCase() : "";
    if (cleaned && Object.prototype.hasOwnProperty.call(ASPECT_SNOW_FACTORS, cleaned) && cleaned !== "UNKNOWN") {
      return { ...ASPECT_SNOW_FACTORS[cleaned] };
    }
    const fromDeg = degToAspectLabel(aspectDeg);
    if (fromDeg && Object.prototype.hasOwnProperty.call(ASPECT_SNOW_FACTORS, fromDeg)) {
      return { ...ASPECT_SNOW_FACTORS[fromDeg] };
    }
    return { ...ASPECT_SNOW_FACTORS.UNKNOWN };
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function clearSkyRefMjForDate(dateStr) {
    if (typeof dateStr !== "string") return DEFAULT_CLEAR_SKY_MJ;
    const m = /^(\d{4})-(\d{2})-\d{2}/.exec(dateStr.trim());
    if (!m) return DEFAULT_CLEAR_SKY_MJ;
    const month = Number(m[2]);
    if (!Number.isInteger(month) || month < 1 || month > 12) return DEFAULT_CLEAR_SKY_MJ;
    return CLEAR_SKY_MJ_BY_MONTH[month];
  }

  function computeSunRatio(shortwaveMj, dateStr) {
    if (!Number.isFinite(shortwaveMj)) return DEFAULT_SUN_RATIO;
    return clamp(shortwaveMj / clearSkyRefMjForDate(dateStr), 0.25, 1.0);
  }

  function round3(v) {
    return Math.round(v * 1000) / 1000;
  }

  /**
   * Compute a bounded 14-day dynamic solar/melt aspect factor anchored to SNODAS.
   * Fresh snow dilutes prior divergence; diffuse cloudy melt weakens aspect spread;
   * complete meltout resets prior bias cleanly.
   */
  function computeDynamicAspectFactor(aspectLabel, aspectDeg, pastDays, opts = {}) {
    const base = getAspectSnowFactor(aspectLabel, aspectDeg);
    const validDays = Array.isArray(pastDays)
      ? pastDays.filter(d => d && typeof d === "object")
      : [];

    if (validDays.length === 0) {
      return {
        ...base,
        staticBaselineMult: base.baselineMult,
        staticMeltMult: base.meltMult,
        mode: "static",
        reason: "No recent history (using static factor)",
        thawDays: 0,
        sunnyThawDays: 0,
        recentSnowCm: 0,
        daysUsed: 0
      };
    }

    // Sort chronologically oldest -> newest when ISO date strings are present
    const sorted = validDays.slice().sort((a, b) => {
      const da = typeof a.date === "string" ? a.date : "";
      const db = typeof b.date === "string" ? b.date : "";
      if (da && db) return da.localeCompare(db);
      return 0;
    });
    const days = sorted.slice(-14);

    let bias = 0;
    let thawDays = 0;
    let sunnyThawDays = 0;
    let recentSnowCm = 0;
    let packCm = (Number.isFinite(opts?.baseDepthM) && opts.baseDepthM > 0)
      ? Math.max(10, opts.baseDepthM * 100)
      : DEFAULT_DYNAMIC_PACK_CM;
    const isNeutral = base.aspect === "E" || base.aspect === "W" || base.aspect === "mixed";

    for (let i = 0; i < days.length; i++) {
      const d = days[i];
      const sf = Number.isFinite(d.snowfallCm) ? Math.max(0, d.snowfallCm) : 0;
      const pr = Number.isFinite(d.precipMm) ? Math.max(0, d.precipMm) : 0;
      const tMax = Number.isFinite(d.tMaxC) ? d.tMaxC : null;
      const tMin = Number.isFinite(d.tMinC) ? d.tMinC : null;
      const tMean = (tMax != null && tMin != null)
        ? 0.5 * (tMax + tMin)
        : (tMax != null ? tMax - 2 : null);
      const sunRatio = computeSunRatio(d.shortwaveMj, d.date);

      if (sf > 0) {
        const oldShare = packCm / (packCm + sf);
        bias *= oldShare;
        packCm += sf;
        if (i >= days.length - 3) recentSnowCm += sf;
      }

      const ddm = (tMean != null && tMean > 0) ? tMean * 0.9 : 0;
      const warmRad = (tMax != null && tMax > -1.0)
        ? Math.max(0, tMax + 1.0) * 0.35 * sunRatio
        : 0;
      const snowWaterMm = sf * (10 / 7);
      const liquidMm = Math.max(0, pr - snowWaterMm);
      const rainMelt = (tMax != null && tMax > 1.0 && liquidMm >= 1.5)
        ? Math.min(3.5, liquidMm * 0.22)
        : 0;
      const meltCm = ddm + warmRad + rainMelt;

      if (meltCm >= 0.8) {
        thawDays++;
        if (sunRatio >= 0.55) sunnyThawDays++;
      }

      if (!isNeutral && meltCm > 0 && packCm > 0) {
        const effMeltMult = 1 + (base.meltMult - 1) * sunRatio;
        const meltFrac = Math.min(1.0, meltCm / Math.max(6, packCm));
        bias += meltFrac * (1 - effMeltMult) * 1.15;
        packCm = Math.max(0, packCm - meltCm);
        if (packCm <= 0.1) bias = 0;
      }
    }

    const roundedRecentSnowCm = Math.round(recentSnowCm * 10) / 10;

    if (isNeutral) {
      const reason = "Neutral aspect exposure";
      return {
        ...base,
        baselineMult: 1.0,
        meltMult: 1.0,
        tone: "neutral",
        label: `${base.label} · 14d dynamic`,
        summary: `${base.aspect}-facing (14d): neutral base, 1.00× melt — ${reason}`,
        staticBaselineMult: base.baselineMult,
        staticMeltMult: base.meltMult,
        mode: "dynamic",
        reason,
        thawDays,
        sunnyThawDays,
        recentSnowCm: roundedRecentSnowCm,
        daysUsed: days.length
      };
    }

    const baselineMult = round3(clamp(1 + bias, DYNAMIC_MULT_MIN, DYNAMIC_MULT_MAX));
    const isMinimal = Math.abs(baselineMult - 1) < 0.03;

    let reason;
    if (isMinimal) {
      reason = (recentSnowCm >= 5 && thawDays > 0)
        ? "Recent snow reset sun divergence"
        : "Fresh/cold pack — minimal sun divergence";
    } else if (baselineMult > 1) {
      reason = sunnyThawDays >= 2
        ? "Sunny thaw history — shaded slope retained more"
        : "Thaw history — shaded slope retained more";
    } else {
      reason = sunnyThawDays >= 2
        ? "Sunny thaw history — sun-exposed loss"
        : "Thaw history — sun-exposed loss";
    }

    const pct = Math.round((baselineMult - 1) * 100);
    const pctStr = (isMinimal || pct === 0)
      ? "neutral"
      : (pct > 0 ? `+${pct}%` : `−${Math.abs(pct)}%`);
    const label = `${pctStr === "neutral"
      ? "Minimal divergence"
      : (baselineMult > 1 ? `Shaded (${pctStr} base)` : `Sun-exposed (${pctStr} base)`)} · 14d dynamic`;
    const summary = `${base.aspect}-facing (14d): ${pctStr} base, ${base.meltMult.toFixed(2)}× melt — ${reason}`;
    const tone = isMinimal ? "neutral" : (baselineMult > 1 ? "good" : "warn");

    return {
      ...base,
      baselineMult,
      meltMult: base.meltMult,
      tone,
      label,
      summary,
      staticBaselineMult: base.baselineMult,
      staticMeltMult: base.meltMult,
      mode: "dynamic",
      reason,
      thawDays,
      sunnyThawDays,
      recentSnowCm: roundedRecentSnowCm,
      daysUsed: days.length
    };
  }

  /**
   * Project a tour's 10-day snowpack/base depth (m) using an aspect-adjusted
   * baseline and melt multiplier. Positive accumulation days are never inflated.
   * When pastDays is supplied, uses computeDynamicAspectFactor and weights forecast
   * melt days by day.shortwaveMj when finite.
   * Returns null if neither baseDepthM nor om.current.snowDepthM is finite and >= 0.
   */
  function projectTourBase10d(opts = {}) {
    const { baseDepthM, om, aspectLabel, aspectDeg, route, pastDays } = opts && typeof opts === "object" ? opts : {};

    let rawStartM = null;
    if (Number.isFinite(baseDepthM) && baseDepthM >= 0) {
      rawStartM = baseDepthM;
    } else if (Number.isFinite(om?.current?.snowDepthM) && om.current.snowDepthM >= 0) {
      rawStartM = om.current.snowDepthM;
    }
    if (rawStartM === null) return null;

    let resolvedLabel = null;
    let resolvedDeg = undefined;
    if (typeof aspectLabel === "string" && aspectLabel.trim()) {
      resolvedLabel = aspectLabel;
      resolvedDeg = aspectDeg;
    } else if (Number.isFinite(aspectDeg)) {
      resolvedDeg = aspectDeg;
    } else {
      resolvedLabel = route?.aspectLabel;
      resolvedDeg = route?.aspectDeg;
    }

    const aspect = (Array.isArray(pastDays) && pastDays.length > 0)
      ? computeDynamicAspectFactor(resolvedLabel, resolvedDeg, pastDays, { baseDepthM: rawStartM })
      : getAspectSnowFactor(resolvedLabel, resolvedDeg);

    const adjStartM = rawStartM * aspect.baselineMult;
    const inputDays = Array.isArray(om?.days) ? om.days.slice(0, 10) : [];
    const minEleM = route?.minEleM;
    const maxEleM = route?.maxEleM;

    let rawBaseM = rawStartM;
    let adjBaseM = adjStartM;
    let prevRawOmDelta = 0;
    let prevRawDepthRef = rawStartM;
    let adjPeakM = adjStartM;
    let adjMinM = adjStartM;
    const days = [];

    for (let i = 0; i < inputDays.length; i++) {
      const day = inputDays[i] || {};
      let rawDeltaM = 0;
      if (Number.isFinite(day.deltaFromStartM)) {
        rawDeltaM = day.deltaFromStartM - prevRawOmDelta;
        prevRawOmDelta = day.deltaFromStartM;
        prevRawDepthRef = Math.max(0, rawStartM + day.deltaFromStartM);
      } else if (Number.isFinite(day.endDepthM)) {
        const clampedEnd = Math.max(0, day.endDepthM);
        rawDeltaM = clampedEnd - prevRawDepthRef;
        prevRawDepthRef = clampedEnd;
        prevRawOmDelta = clampedEnd - rawStartM;
      }

      const effMeltMult = Number.isFinite(day.shortwaveMj)
        ? 1 + (aspect.meltMult - 1) * computeSunRatio(day.shortwaveMj, day.date)
        : aspect.meltMult;
      const adjDeltaM = rawDeltaM < 0 ? rawDeltaM * effMeltMult : rawDeltaM;
      rawBaseM = Math.max(0, rawBaseM + rawDeltaM);
      adjBaseM = Math.max(0, adjBaseM + adjDeltaM);

      if (adjBaseM > adjPeakM) adjPeakM = adjBaseM;
      if (adjBaseM < adjMinM) adjMinM = adjBaseM;

      days.push({
        index: i,
        date: typeof day.date === "string" ? day.date : null,
        rawBaseM,
        adjBaseM,
        rawDeltaM,
        adjDeltaM,
        rawDeltaFromStartM: rawBaseM - rawStartM,
        adjDeltaFromStartM: adjBaseM - adjStartM,
        snowfallCm: Number.isFinite(day.snowfallCm) ? Math.max(0, day.snowfallCm) : 0,
        rainRisk: Boolean(day.rainRisk),
        tMaxC: Number.isFinite(day.tMaxC) ? day.tMaxC : null,
        freezeBand: evaluateFreezeBand(day.avgFreezeM, minEleM, maxEleM)
      });
    }

    const rawEndM = rawBaseM;
    const adjEndM = adjBaseM;

    return {
      aspect,
      rawStartM,
      adjStartM,
      rawEndM,
      adjEndM,
      adjDelta10M: adjEndM - adjStartM,
      rawDelta10M: rawEndM - rawStartM,
      adjPeakM,
      adjMinM,
      days
    };
  }

  return {
    NEAR_PLACE_MAX_KM,
    MULTI_PIXEL_SPAN_KM,
    haversineKm,
    findNearestPlace,
    isNearSavedPlace,
    filterAndSortRoutes,
    getRouteDistanceKm,
    computeZoneCentroids,
    getZoneDistanceKm,
    findNearestZone,
    listZonesWithDistances,
    groupRoutesByZone,
    routeBaseContext,
    getAspectSnowFactor,
    computeDynamicAspectFactor,
    projectTourBase10d,
    evaluateFreezeBand,
    getSnodasSamplePoints,
    snodasRangeSummary
  };
});
