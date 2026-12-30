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

  function filterAndSortRoutes(routes, opts = {}) {
    const q = String(opts.query || "").trim().toLowerCase();
    const zone = String(opts.zone || "").trim();
    const minReliefM = Number.isFinite(opts.minReliefM) ? opts.minReliefM : 0;
    const onlyRoundTrip = Boolean(opts.onlyRoundTrip);
    const sortBy = String(opts.sortBy || "relief");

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

    return filtered.slice().sort((a, b) => {
      switch (sortBy) {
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

  function groupRoutesByZone(routes, zoneOrder = [], opts = {}) {
    const options = opts && typeof opts === "object" ? opts : {};
    const overrideCentroids = options.centroidsByZone && typeof options.centroidsByZone === "object"
      ? options.centroidsByZone
      : null;
    const hasUserLocation = Object.prototype.hasOwnProperty.call(options, "userLocation")
      && options.userLocation !== undefined;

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
      return result;
    });

    return groups.sort((a, b) => {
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

  return {
    NEAR_PLACE_MAX_KM,
    MULTI_PIXEL_SPAN_KM,
    haversineKm,
    findNearestPlace,
    isNearSavedPlace,
    filterAndSortRoutes,
    computeZoneCentroids,
    getZoneDistanceKm,
    groupRoutesByZone,
    routeBaseContext,
    evaluateFreezeBand,
    getSnodasSamplePoints,
    snodasRangeSummary
  };
});
