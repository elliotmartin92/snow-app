(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseFieldLog = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAX_OBSERVATIONS_PER_TARGET = 50;
  const MAX_NOTE_LENGTH = 280;
  const IN_TO_CM = 2.54;

  const SURFACE_OPTIONS = Object.freeze([
    Object.freeze({ value: "powder", label: "Powder" }),
    Object.freeze({ value: "packed", label: "Packed" }),
    Object.freeze({ value: "wind_packed", label: "Wind-packed" }),
    Object.freeze({ value: "crust", label: "Crust" }),
    Object.freeze({ value: "corn", label: "Corn" }),
    Object.freeze({ value: "slush", label: "Slush" }),
    Object.freeze({ value: "thin", label: "Thin" })
  ]);

  const BRUSH_OPTIONS = Object.freeze([
    Object.freeze({ value: "covered", label: "Covered" }),
    Object.freeze({ value: "manageable", label: "Manageable" }),
    Object.freeze({ value: "brushy", label: "Brushy" }),
    Object.freeze({ value: "bare", label: "Bare" })
  ]);

  const VALID_SURFACES = new Set(SURFACE_OPTIONS.map(o => o.value));
  const VALID_BRUSH = new Set(BRUSH_OPTIONS.map(o => o.value));
  const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

  function toFiniteNonNeg(val) {
    if (val === null || val === undefined || val === "" || typeof val === "boolean") {
      return null;
    }
    const num = typeof val === "number" ? val : Number(val);
    if (!Number.isFinite(num) || num < 0) return null;
    return num;
  }

  function toFiniteNumber(val) {
    if (val === null || val === undefined || val === "" || typeof val === "boolean") {
      return null;
    }
    const num = typeof val === "number" ? val : Number(val);
    return Number.isFinite(num) ? num : null;
  }

  function roundTo(num, decimals) {
    const factor = 10 ** decimals;
    return Math.round(num * factor) / factor;
  }

  function median(nums) {
    const sorted = nums.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function isValidKey(key) {
    if (typeof key !== "string") return false;
    const trimmed = key.trim();
    return trimmed.length > 0 && !UNSAFE_KEYS.has(trimmed);
  }

  function isPlainMap(map) {
    return map !== null && typeof map === "object" && !Array.isArray(map);
  }

  function cleanText(val) {
    if (typeof val !== "string") return "";
    return val.trim();
  }

  function normalizeObservation(raw) {
    const src = raw && typeof raw === "object" ? raw : {};

    const rawTs = toFiniteNonNeg(src.ts);
    const ts = rawTs !== null ? Math.round(rawTs) : Date.now();

    const rawId = cleanText(src.id);
    const id = rawId || `obs_${ts}_${Math.random().toString(36).slice(2, 8)}`;

    const rawPole = toFiniteNonNeg(src.poleDepthIn);
    const poleDepthIn = rawPole !== null ? roundTo(rawPole, 2) : null;

    const rawBoot = toFiniteNonNeg(src.bootPenIn);
    const bootPenIn = rawBoot !== null ? roundTo(rawBoot, 2) : null;

    const rawSnodas = toFiniteNonNeg(src.snodasAtLogIn);
    const snodasAtLogIn = rawSnodas !== null ? roundTo(rawSnodas, 2) : null;

    const rawSurface = cleanText(src.surface);
    const surface = VALID_SURFACES.has(rawSurface) ? rawSurface : "packed";

    const rawBrush = cleanText(src.brush);
    const brush = VALID_BRUSH.has(rawBrush) ? rawBrush : "manageable";

    const note = typeof src.note === "string"
      ? src.note.trim().slice(0, MAX_NOTE_LENGTH)
      : "";

    return {
      id,
      ts,
      poleDepthIn,
      bootPenIn,
      snodasAtLogIn,
      surface,
      brush,
      note
    };
  }

  function getObservations(logMap, targetKey) {
    if (!isPlainMap(logMap) || !isValidKey(targetKey)) return [];
    const key = targetKey.trim();
    if (!Object.prototype.hasOwnProperty.call(logMap, key)) return [];
    const list = logMap[key];
    return Array.isArray(list) ? list : [];
  }

  function addObservation(logMap, targetKey, rawObs) {
    const next = isPlainMap(logMap) ? { ...logMap } : {};
    if (!isValidKey(targetKey)) return next;
    const key = targetKey.trim();
    const existing = getObservations(logMap, key);
    const obs = normalizeObservation(rawObs);
    next[key] = [obs, ...existing].slice(0, MAX_OBSERVATIONS_PER_TARGET);
    return next;
  }

  function deleteObservation(logMap, targetKey, obsId) {
    const next = isPlainMap(logMap) ? { ...logMap } : {};
    if (!isValidKey(targetKey) || typeof obsId !== "string" || !obsId.trim()) {
      return next;
    }
    const key = targetKey.trim();
    if (!Object.prototype.hasOwnProperty.call(next, key) || !Array.isArray(next[key])) {
      return next;
    }
    const filtered = next[key].filter(item => item && item.id !== obsId);
    if (filtered.length === 0) {
      delete next[key];
    } else {
      next[key] = filtered;
    }
    return next;
  }

  function computeBiasCalibration(observations) {
    const list = Array.isArray(observations) ? observations : [];
    const paired = [];
    for (const obs of list) {
      if (!obs || typeof obs !== "object") continue;
      const pole = toFiniteNonNeg(obs.poleDepthIn);
      const snodas = toFiniteNonNeg(obs.snodasAtLogIn);
      if (pole !== null && snodas !== null && snodas >= 1) {
        paired.push({ pole, snodas });
      }
    }

    const count = paired.length;
    if (count < 2) {
      return {
        ready: false,
        count,
        ratio: 1,
        offsetIn: 0,
        label: count === 1 ? "Need 1 more paired log" : "Log 2+ pole depths to calibrate"
      };
    }

    const rawRatios = paired.map(p => p.pole / p.snodas);
    const rawOffsets = paired.map(p => p.pole - p.snodas);
    const clampedRatio = Math.max(0.3, Math.min(3.0, median(rawRatios)));
    const medOffset = median(rawOffsets);
    const pctDiff = Math.round((clampedRatio - 1) * 100);

    let label;
    if (pctDiff > 0) {
      label = `+${pctDiff}% vs SNODAS (${count} logs)`;
    } else if (pctDiff < 0) {
      label = `${pctDiff}% vs SNODAS (${count} logs)`;
    } else {
      label = `Matches SNODAS (±0%, ${count} logs)`;
    }

    return {
      ready: true,
      count,
      ratio: roundTo(clampedRatio, 3),
      offsetIn: roundTo(medOffset, 2),
      pctDiff,
      label
    };
  }

  function formatMeasure(inches, isImp) {
    const num = toFiniteNonNeg(inches);
    if (num === null) return "";
    if (isImp) {
      const val = num < 10 ? roundTo(num, 1) : Math.round(num);
      return `${val} in`;
    }
    const cm = num * IN_TO_CM;
    const val = cm < 10 ? roundTo(cm, 1) : Math.round(cm);
    return `${val} cm`;
  }

  function formatTripPlanText(payload, isImp = true) {
    const p = payload && typeof payload === "object" ? payload : {};
    const lines = [];

    const name = cleanText(p.name);
    const zone = cleanText(p.zone);
    if (name && zone) {
      lines.push(`${name} (${zone})`);
    } else if (name) {
      lines.push(name);
    } else if (zone) {
      lines.push(zone);
    }

    const lat = toFiniteNumber(p.lat);
    const lon = toFiniteNumber(p.lon);
    if (lat !== null && lon !== null && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
      lines.push(`Coords: ${lat.toFixed(4)}, ${lon.toFixed(4)}`);
    }

    const baseStr = formatMeasure(p.baseIn, isImp);
    const adjNote = cleanText(p.adjNote);
    if (baseStr) {
      lines.push(adjNote ? `Base: ${baseStr} (${adjNote})` : `Base: ${baseStr}`);
    }

    const score = toFiniteNumber(p.score);
    const scoreTier = cleanText(p.scoreTier);
    const scoreReason = cleanText(p.scoreReason);
    if (score !== null) {
      let scoreLine = `Score: ${Math.round(score)}/100`;
      if (scoreTier) scoreLine += ` (${scoreTier})`;
      if (scoreReason) scoreLine += ` — ${scoreReason}`;
      lines.push(scoreLine);
    } else if (scoreTier || scoreReason) {
      lines.push([scoreTier, scoreReason].filter(Boolean).join(" — "));
    }

    const snowParts = [];
    const snow48Str = formatMeasure(p.snow48In, isImp);
    const snow10Str = formatMeasure(p.snow10In, isImp);
    if (snow48Str) snowParts.push(`48h: ${snow48Str}`);
    if (snow10Str) snowParts.push(`10d: ${snow10Str}`);
    if (snowParts.length) {
      lines.push(`Snow ${snowParts.join(" · ")}`);
    }

    const condParts = [];
    const surfaceLabel = cleanText(p.surfaceLabel);
    const slrLabel = cleanText(p.slrLabel);
    const windLabel = cleanText(p.windLabel);
    if (surfaceLabel) condParts.push(`Surface: ${surfaceLabel}`);
    if (slrLabel) condParts.push(`Quality: ${slrLabel}`);
    if (windLabel) condParts.push(`Wind: ${windLabel}`);
    if (condParts.length) {
      lines.push(condParts.join(" | "));
    }

    const bestWindow = cleanText(p.bestWindow);
    if (bestWindow) {
      lines.push(`Best window: ${bestWindow}`);
    }

    let events = [];
    if (Array.isArray(p.nwsEvents)) {
      events = p.nwsEvents.map(cleanText).filter(Boolean);
    } else if (typeof p.nwsEvents === "string") {
      const single = cleanText(p.nwsEvents);
      if (single) events = [single];
    }
    if (events.length) {
      lines.push(`NWS Alerts: ${events.join(", ")}`);
    }

    const url = cleanText(p.url);
    if (url) {
      lines.push(url);
    }

    return lines.join("\n");
  }

  function encodeDeepLink(target) {
    if (!target || typeof target !== "object") return "";
    const type = target.type;
    if (type === "tour" || type === "pin") {
      const id = cleanText(target.id);
      if (!id) return "";
      return `#${type}=${encodeURIComponent(id)}`;
    }
    if (type === "ll") {
      const lat = toFiniteNumber(target.lat);
      const lon = toFiniteNumber(target.lon);
      if (lat === null || lon === null || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return "";
      }
      const coords = `${lat.toFixed(4)},${lon.toFixed(4)}`;
      const zoom = toFiniteNumber(target.zoom);
      if (zoom !== null && zoom >= 1 && zoom <= 22) {
        return `#ll=${coords},${Math.round(zoom)}`;
      }
      return `#ll=${coords}`;
    }
    return "";
  }

  function decodeDeepLink(hash) {
    if (typeof hash !== "string") return null;
    const raw = hash.trim();
    if (!raw) return null;
    const body = raw.startsWith("#") ? raw.slice(1) : raw;
    const eqIdx = body.indexOf("=");
    if (eqIdx <= 0) return null;

    const key = body.slice(0, eqIdx);
    const encodedVal = body.slice(eqIdx + 1);
    if (!encodedVal) return null;

    if (key === "tour" || key === "pin") {
      let decoded;
      try {
        decoded = decodeURIComponent(encodedVal).trim();
      } catch {
        return null;
      }
      if (!decoded) return null;
      return { type: key, id: decoded };
    }

    if (key === "ll") {
      let decoded;
      try {
        decoded = decodeURIComponent(encodedVal).trim();
      } catch {
        return null;
      }
      const parts = decoded.split(",").map(s => s.trim());
      if (parts.length !== 2 && parts.length !== 3) return null;
      if (parts.some(p => !p)) return null;

      const lat = Number(parts[0]);
      const lon = Number(parts[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return null;
      }

      if (parts.length === 3) {
        const zoom = Number(parts[2]);
        if (!Number.isFinite(zoom) || zoom < 1 || zoom > 22) return null;
        return { type: "ll", lat, lon, zoom };
      }
      return { type: "ll", lat, lon, zoom: null };
    }

    return null;
  }

  return {
    SURFACE_OPTIONS,
    BRUSH_OPTIONS,
    normalizeObservation,
    addObservation,
    getObservations,
    deleteObservation,
    computeBiasCalibration,
    formatTripPlanText,
    encodeDeepLink,
    decodeDeepLink
  };
});
