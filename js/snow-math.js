(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseMath = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const FORECAST_DAYS = 10;
  const ENSEMBLE_MODELS = ["gfs_seamless", "ecmwf_ifs025", "icon_seamless", "gem_seamless"];

  const MODEL_META = {
    ensemble: { label: "Ensemble (4-Model Median)", shortLabel: "Ensemble", color: "#4de0b2" },
    best_match: { label: "Best Match", shortLabel: "Best Match", color: "#dff2ff" },
    gfs_seamless: { label: "GFS (NOAA)", shortLabel: "GFS", color: "#7ec8f2" },
    ecmwf_ifs025: { label: "ECMWF IFS", shortLabel: "ECMWF", color: "#b9a4ff" },
    icon_seamless: { label: "ICON", shortLabel: "ICON", color: "#f5b971" },
    gem_seamless: { label: "GEM", shortLabel: "GEM", color: "#f28482" }
  };

  const WMO = {
    0: ["Clear", "clear"],
    1: ["Mostly clear", "mostly-clear"],
    2: ["Partly cloudy", "partly-cloudy"],
    3: ["Overcast", "cloudy"],
    45: ["Fog", "fog"],
    48: ["Rime fog", "fog"],
    51: ["Light drizzle", "drizzle"],
    53: ["Drizzle", "drizzle"],
    55: ["Heavy drizzle", "rain"],
    56: ["Freezing drizzle", "sleet"],
    57: ["Heavy frz. drizzle", "sleet"],
    61: ["Light rain", "rain"],
    63: ["Rain", "rain"],
    65: ["Heavy rain", "rain"],
    66: ["Freezing rain", "sleet"],
    67: ["Heavy frz. rain", "sleet"],
    71: ["Light snow", "snow-light"],
    73: ["Snow", "snow"],
    75: ["Heavy snow", "snow"],
    77: ["Snow grains", "snow-light"],
    80: ["Rain showers", "drizzle"],
    81: ["Rain showers", "rain"],
    82: ["Heavy showers", "storm"],
    85: ["Snow showers", "snow-light"],
    86: ["Heavy snow shwrs", "snow"],
    95: ["Thunderstorm", "storm"],
    96: ["T-storm w/ hail", "storm"],
    99: ["Heavy hail storm", "storm"]
  };

  const UPPER_CLOUD_PATH = `<path d="M6.5 14h11a3.2 3.2 0 0 0 0-6.4h-.2A5 5 0 0 0 8.2 7a3.8 3.8 0 0 0-1.7 7z" stroke="#9fb3c8" stroke-width="1.9" fill="rgba(159,179,200,0.2)"/>`;

  const WMO_SVG_PATHS = {
    clear: `<circle cx="12" cy="12" r="4.2" stroke="#f5c76b" stroke-width="2" fill="rgba(245,199,107,0.18)"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" stroke="#f5c76b" stroke-width="2"/>`,
    "mostly-clear": `<circle cx="9.2" cy="9.2" r="3.4" stroke="#f5c76b" stroke-width="1.9" fill="rgba(245,199,107,0.18)"/><path d="M9.2 3v1.4M3 9.2h1.4M4.8 4.8l1 1M13.6 4.8l-1 1" stroke="#f5c76b" stroke-width="1.8"/><path d="M11 19h7a3.1 3.1 0 0 0 .3-6.2 4.2 4.2 0 0 0-7.8-1.1A3.1 3.1 0 0 0 11 19z" stroke="#9fb3c8" stroke-width="1.9" fill="rgba(159,179,200,0.2)"/>`,
    "partly-cloudy": `<path d="M6.8 10.6a3.4 3.4 0 0 1 6-2.1" stroke="#f5c76b" stroke-width="1.9"/><path d="M9.8 2.8v1.4M4.8 4.8l1 1M2.8 10.2h1.4" stroke="#f5c76b" stroke-width="1.8"/><path d="M6.5 18.5h11a3.5 3.5 0 0 0 0-7h-.25A5.5 5.5 0 0 0 7.2 10.8a4 4 0 0 0-.7 7.7z" stroke="#9fb3c8" stroke-width="1.9" fill="rgba(159,179,200,0.2)"/>`,
    cloudy: `<path d="M6.5 18.5h11a3.5 3.5 0 0 0 0-7h-.25A5.5 5.5 0 0 0 7.2 10.8a4 4 0 0 0-.7 7.7z" stroke="#9fb3c8" stroke-width="1.9" fill="rgba(159,179,200,0.22)"/>`,
    fog: `<path d="M6.5 12h11a3 3 0 0 0 0-6h-.2a4.4 4.4 0 0 0-8.1-.6A3.4 3.4 0 0 0 6.5 12z" stroke="#9fb3c8" stroke-width="1.8" fill="rgba(159,179,200,0.16)"/><path d="M4 15.5h16M6 18.5h12M8.5 21.3h7" stroke="#9fb3c8" stroke-width="1.9"/>`,
    drizzle: `${UPPER_CLOUD_PATH}<path d="M9.2 17l-1 3.2M15 17l-1 3.2" stroke="#5ca8e6" stroke-width="2"/>`,
    rain: `${UPPER_CLOUD_PATH}<path d="M8.5 16.5l-1.2 4M12.5 16.5l-1.2 4M16.5 16.5l-1.2 4" stroke="#5ca8e6" stroke-width="2"/>`,
    sleet: `${UPPER_CLOUD_PATH}<path d="M8.5 16.5l-1 3.6M15.6 16.5l-1 3.6" stroke="#5ca8e6" stroke-width="2"/><polygon points="12,15.8 13.7,18.2 12,20.6 10.3,18.2" fill="#7ec8f2" stroke="#7ec8f2" stroke-width="0.8"/>`,
    "snow-light": `${UPPER_CLOUD_PATH}<circle cx="8.5" cy="17.8" r="1.3" fill="#7ec8f2"/><circle cx="12.2" cy="20.1" r="1.3" fill="#7ec8f2"/><circle cx="15.8" cy="17.8" r="1.3" fill="#7ec8f2"/>`,
    snow: `<path d="M12 3v18M19.8 7.5 4.2 16.5M19.8 16.5 4.2 7.5M10 4.5 12 6.5l2-2M17.5 6.5l-.7 2.7 2.7.7M19.5 14l-2.7.7.7 2.7M14 19.5l-2-2-2 2M6.5 17.5l.7-2.7-2.7-.7M4.5 10l2.7-.7L6.5 6.5" stroke="#7ec8f2" stroke-width="2"/>`,
    storm: `${UPPER_CLOUD_PATH}<path d="M13 13.5l-3.2 4.8h3.4l-1.2 4.2 4.2-5.4h-3.4z" fill="#f5a623" stroke="#f5a623" stroke-width="1"/>`,
    unknown: `<circle cx="12" cy="12" r="4" stroke="#9fb3c8" stroke-width="2"/>`
  };

  function safeSvgOpts(opts) {
    if (typeof opts === "number") return { size: opts, className: "", color: "" };
    const o = opts && typeof opts === "object" ? opts : {};
    return {
      size: o.size,
      className: typeof o.className === "string" ? o.className.replace(/[^a-zA-Z0-9_\-\s]/g, "").trim() : "",
      color: typeof o.color === "string" && /^(currentColor|#[0-9a-fA-F]{3,8}|var\(--[a-zA-Z0-9-]+\))$/.test(o.color) ? o.color : ""
    };
  }

  function wrapWxSvg(inner, opts, extraClass) {
    const o = safeSvgOpts(opts);
    const size = Number.isFinite(o.size) && o.size > 0 ? o.size : 16;
    const classes = ["wx-icon", extraClass, o.className].filter(Boolean).join(" ");
    return `<svg class="${classes}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`;
  }

  function wmoInfo(code) {
    return Object.prototype.hasOwnProperty.call(WMO, code) ? WMO[code] : ["Unknown", "unknown"];
  }

  function wmoIconKey(code) {
    return wmoInfo(code)[1];
  }

  function wmoIconSvg(code, opts) {
    const key = wmoIconKey(code);
    const inner = WMO_SVG_PATHS[key] || WMO_SVG_PATHS.unknown;
    return wrapWxSvg(inner, opts, `wx-icon--${key}`);
  }

  function weatherGlyphSvg(name, opts) {
    const o = safeSvgOpts(opts);
    const key = typeof name === "string" ? name : "";
    let inner = "";
    if (key === "droplet") {
      const c = o.color || "#5ca8e6";
      inner = `<path d="M12 3.5c0 0-6.2 6.9-6.2 11.4a6.2 6.2 0 0 0 12.4 0C18.2 10.4 12 3.5 12 3.5z" fill="${c}" fill-opacity="0.24" stroke="${c}" stroke-width="2"/>`;
    } else if (key === "warning") {
      const c = o.color || "currentColor";
      inner = `<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" stroke="${c}" stroke-width="2" fill="${c}" fill-opacity="0.16"/><path d="M12 9v4.5M12 17h.01" stroke="${c}" stroke-width="2.1"/>`;
    } else if (key === "bell") {
      const c = o.color || "currentColor";
      inner = `<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" stroke="${c}" stroke-width="2"/><path d="M13.73 21a2 2 0 0 1-3.46 0" stroke="${c}" stroke-width="2"/>`;
    } else {
      inner = WMO_SVG_PATHS.unknown;
    }
    return wrapWxSvg(inner, o, `wx-icon--${key || "unknown"}`);
  }

  function median(values) {
    const nums = (values || []).filter(v => v != null && Number.isFinite(v)).sort((a, b) => a - b);
    if (!nums.length) return null;
    const mid = Math.floor(nums.length / 2);
    return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  }

  function minMax(values) {
    const nums = (values || []).filter(v => v != null && Number.isFinite(v));
    if (!nums.length) return { min: null, max: null };
    return { min: Math.min(...nums), max: Math.max(...nums) };
  }

  function circularMeanDeg(angles) {
    let sinSum = 0;
    let cosSum = 0;
    let count = 0;
    for (const a of (angles || [])) {
      if (a == null || !Number.isFinite(a)) continue;
      const rad = (a * Math.PI) / 180;
      sinSum += Math.sin(rad);
      cosSum += Math.cos(rad);
      count++;
    }
    if (!count || (Math.abs(sinSum) < 1e-9 && Math.abs(cosSum) < 1e-9)) return null;
    const deg = (Math.atan2(sinSum, cosSum) * 180) / Math.PI;
    return ((deg % 360) + 360) % 360;
  }

  function windDirArrowSvg(fromDeg, opts) {
    const o = safeSvgOpts(opts);
    const size = Number.isFinite(o.size) && o.size > 0 ? o.size : 14;
    if (fromDeg == null || !Number.isFinite(fromDeg)) return "";
    // Meteorological wind direction is where wind comes FROM; arrow points WHERE it blows TO.
    const toDeg = (((fromDeg + 180) % 360) + 360) % 360;
    const color = o.color || "currentColor";
    const inner = `<g transform="rotate(${toDeg.toFixed(1)} 12 12)"><path d="M12 4v15M12 4l-4.5 5M12 4l4.5 5" stroke="${color}" stroke-width="2.2"/></g>`;
    return wrapWxSvg(inner, { ...o, size }, "wind-arrow-svg");
  }

  /**
   * Temperature-adjusted Snow-to-Liquid Ratio (SLR) estimate.
   * Open-Meteo default snowfall uses ~7:1, which under-calls cold lake-effect fluff.
   */
  function estimateSlr(tempC) {
    if (!Number.isFinite(tempC)) {
      return { ratio: 10, label: "Standard", tone: "neutral" };
    }
    if (tempC <= -12) return { ratio: 18, label: "Dry powder", tone: "powder" };
    if (tempC <= -7) return { ratio: 15, label: "Fluffy powder", tone: "powder" };
    if (tempC <= -3) return { ratio: 12, label: "Light / dry", tone: "good" };
    if (tempC <= -1) return { ratio: 10, label: "Packed / avg", tone: "neutral" };
    if (tempC <= 0.5) return { ratio: 8, label: "Dense / wet", tone: "wet" };
    return { ratio: 6, label: "Wet / slush", tone: "wet" };
  }

  /**
   * Convert Open-Meteo snowfall (assumed ~7:1) to temp-adjusted estimate when snowfall > 0.
   */
  function adjustedSnowCm(omSnowfallCm, tempC) {
    const slr = estimateSlr(tempC);
    if (!Number.isFinite(omSnowfallCm) || omSnowfallCm <= 0) {
      return { slrSnowCm: 0, ratio: slr.ratio, label: slr.label, tone: slr.tone };
    }
    const liquidMm = omSnowfallCm * (10 / 7);
    // cm of snow = liquidMm * ratio / 10
    const slrSnowCm = (liquidMm * slr.ratio) / 10;
    return { slrSnowCm, ratio: slr.ratio, label: slr.label, tone: slr.tone };
  }

  /**
   * Compute snowfall-weighted mean temperature (°C) over hours that actually receive snow (>0.05 cm).
   * Returns null if there are no qualifying snow hours with finite temperature.
   */
  function weightedSnowTemp(hours) {
    if (!Array.isArray(hours) || !hours.length) return null;
    let weightedSum = 0;
    let weightTotal = 0;
    for (const h of hours) {
      if (!h) continue;
      const sf = h.snowfallCm;
      const tp = h.tempC;
      if (Number.isFinite(sf) && sf > 0.05 && Number.isFinite(tp)) {
        weightedSum += tp * sf;
        weightTotal += sf;
      }
    }
    return weightTotal > 0 ? weightedSum / weightTotal : null;
  }

  /**
   * Compute representative upcoming snow quality using snowfall-weighted temperatures
   * during actual snowing hours (never falling back to current dry air temperature).
   * Prefers next 48h hourly snow; if dry, falls back to 10-day forecast days with snow.
   */
  function computeUpcomingQuality(hourly48, days) {
    const temp48 = weightedSnowTemp(hourly48);
    if (temp48 != null) {
      return { quality: estimateSlr(temp48), tempC: temp48, window: "48h" };
    }
    let wSum = 0;
    let wTot = 0;
    if (Array.isArray(days)) {
      for (const d of days) {
        if (d && Number.isFinite(d.snowfallCm) && d.snowfallCm > 0.05 && Number.isFinite(d.snowTempC)) {
          wSum += d.snowTempC * d.snowfallCm;
          wTot += d.snowfallCm;
        }
      }
    }
    if (wTot > 0) {
      const temp10d = wSum / wTot;
      return { quality: estimateSlr(temp10d), tempC: temp10d, window: "10d" };
    }
    return { quality: null, tempC: null, window: null };
  }

  /**
   * Compute snowpack bulk density & quality classification from SNODAS depth (m) and SWE (mm).
   * waterPct = (SWE_mm / (depth_m * 1000)) * 100.
   */
  function classifySnowpackDensity(depthM, sweMm) {
    if (!Number.isFinite(depthM) || !Number.isFinite(sweMm) || depthM <= 0 || sweMm < 0) {
      return null;
    }
    const densityKgM3 = sweMm / depthM;
    const waterPct = (sweMm / (depthM * 1000)) * 100;
    let label = "Mid-density";
    let tone = "good";
    if (waterPct < 12) {
      label = "Fluffy / dry";
      tone = "powder";
    } else if (waterPct < 22) {
      label = "Dry pack";
      tone = "good";
    } else if (waterPct < 32) {
      label = "Dense / settled";
      tone = "neutral";
    } else {
      label = "Wet / crust";
      tone = "wet";
    }
    return { densityKgM3, waterPct, label, tone };
  }

  function isRainRiskDay(snowfallCm, precipMm, tMaxC, elevM, avgFreezeM) {
    const snowWaterMm = snowfallCm * (10 / 7);
    const liquidMm = Math.max(0, precipMm - snowWaterMm);
    if (liquidMm >= 1.5 && ((elevM != null && avgFreezeM != null && avgFreezeM > elevM + 100) || (tMaxC != null && tMaxC > 1.8))) {
      return true;
    }
    return tMaxC != null && tMaxC > 3.5 && liquidMm >= 2.0;
  }

  function findCurrentHourIndex(times, curTimeIso, utcOffsetSeconds) {
    if (!Array.isArray(times) || !times.length) return 0;
    let targetPrefix = "";
    if (typeof curTimeIso === "string" && curTimeIso.length >= 13) {
      targetPrefix = curTimeIso.slice(0, 13);
    } else if (Number.isFinite(utcOffsetSeconds)) {
      const shifted = new Date(Date.now() + utcOffsetSeconds * 1000);
      targetPrefix = shifted.toISOString().slice(0, 13);
    }
    if (targetPrefix) {
      const exact = times.findIndex(t => typeof t === "string" && t.startsWith(targetPrefix));
      if (exact >= 0) return exact;
      // Fallback: last index <= targetPrefix
      let best = -1;
      for (let i = 0; i < times.length; i++) {
        if (typeof times[i] === "string" && times[i].slice(0, 13) <= targetPrefix) best = i;
      }
      if (best >= 0) return best;
    }
    return 0;
  }

  function makeHourlyPoint(hTimes, hourlyFields, i) {
    const sf = hourlyFields.snowfall?.[i];
    const tp = hourlyFields.temperature_2m?.[i];
    const pr = hourlyFields.precipitation?.[i];
    const rn = hourlyFields.rain?.[i];
    const pp = hourlyFields.precipitation_probability?.[i];
    const fl = hourlyFields.freezing_level_height?.[i];
    const sd = hourlyFields.snow_depth?.[i];
    const code = hourlyFields.weather_code?.[i];
    const ws = hourlyFields.wind_speed_10m?.[i];
    const wg = hourlyFields.wind_gusts_10m?.[i];
    const wd = hourlyFields.wind_direction_10m?.[i];
    return {
      time: hTimes[i],
      tempC: Number.isFinite(tp) ? tp : null,
      snowfallCm: Number.isFinite(sf) ? sf : 0,
      precipMm: Number.isFinite(pr) ? pr : 0,
      rainMm: Number.isFinite(rn) ? rn : null,
      precipProb: Number.isFinite(pp) ? pp : null,
      freezeM: Number.isFinite(fl) ? fl : null,
      snowDepthM: Number.isFinite(sd) ? sd : null,
      code: Number.isFinite(code) ? code : null,
      windKmh: Number.isFinite(ws) ? ws : null,
      gustKmh: Number.isFinite(wg) ? wg : null,
      windDirDeg: Number.isFinite(wd) ? wd : null
    };
  }

  function extractHourlySlice(hTimes, hourlyFields, startIdx, count = 48) {
    if (!Array.isArray(hTimes) || !hTimes.length) return [];
    const end = Math.min(hTimes.length, startIdx + count);
    const out = [];
    for (let i = startIdx; i < end; i++) {
      out.push(makeHourlyPoint(hTimes, hourlyFields, i));
    }
    return out;
  }

  function extractDayHourly(hTimes, hourlyFields, date) {
    if (!Array.isArray(hTimes) || !hTimes.length || typeof date !== "string" || !date) return [];
    const fields = hourlyFields || {};
    const out = [];
    for (let i = 0; i < hTimes.length; i++) {
      if (typeof hTimes[i] === "string" && hTimes[i].startsWith(date)) {
        out.push(makeHourlyPoint(hTimes, fields, i));
      }
    }
    return out;
  }

  /**
   * Filter unphysical model-handoff seams (e.g., Open-Meteo seamless HRRR→GFS or HRDPS→GDPS jumps)
   * out of an hourly snow_depth series while preserving real melt, rain-on-snow, snowfall, and settling.
   *
   * Returns { depthsM: Array<number|null>, deltasFromStartM: Array<number|null>, startDepthM, seamCount }.
   */
  function filterSnowDepthSeams(hourly, startIdx = 0) {
    const rawDepths = Array.isArray(hourly?.snow_depth) ? hourly.snow_depth : [];
    const temps = Array.isArray(hourly?.temperature_2m) ? hourly.temperature_2m : [];
    const snowfalls = Array.isArray(hourly?.snowfall) ? hourly.snowfall : [];
    const rains = Array.isArray(hourly?.rain) ? hourly.rain : [];
    const n = rawDepths.length;

    const depthsM = rawDepths.map(v => (Number.isFinite(v) ? v : null));
    const deltasFromStartM = new Array(n).fill(null);

    if (!n) {
      return { depthsM, deltasFromStartM, startDepthM: null, seamCount: 0 };
    }

    const sIdx = Math.max(0, Math.min(startIdx, n - 1));
    let anchorIdx = -1;
    for (let i = sIdx; i < n; i++) {
      if (Number.isFinite(rawDepths[i])) {
        anchorIdx = i;
        break;
      }
    }
    if (anchorIdx < 0) {
      return { depthsM, deltasFromStartM, startDepthM: null, seamCount: 0 };
    }

    const startDepthM = rawDepths[anchorIdx];
    depthsM[anchorIdx] = startDepthM;
    deltasFromStartM[anchorIdx] = 0;

    let prevRawIdx = anchorIdx;
    let prevFiltered = startDepthM;
    let seamCount = 0;

    for (let i = anchorIdx + 1; i < n; i++) {
      const currRaw = rawDepths[i];
      if (!Number.isFinite(currRaw)) {
        depthsM[i] = null;
        deltasFromStartM[i] = null;
        continue;
      }

      const prevRaw = rawDepths[prevRawIdx];
      const gapHrs = Math.max(1, i - prevRawIdx);
      const rawDelta = currRaw - prevRaw;
      const ratePerHr = rawDelta / gapHrs;

      // Aggregate temp/snow/rain over the gap so 3h/6h model steps are judged fairly
      let maxTemp = -Infinity;
      let hasTemp = false;
      let sumSnowCm = 0;
      let sumRainMm = 0;
      for (let g = prevRawIdx; g <= i; g++) {
        if (Number.isFinite(temps[g])) {
          if (temps[g] > maxTemp) maxTemp = temps[g];
          hasTemp = true;
        }
        if (g > prevRawIdx) {
          if (Number.isFinite(snowfalls[g])) sumSnowCm += snowfalls[g];
          if (Number.isFinite(rains[g])) sumRainMm += rains[g];
        }
      }

      // Cold drop seam: losing >1.2 cm/hr while at or below freezing (0°C) with no rain,
      // or losing >2.5 cm/hr while barely above freezing (<=1.5°C) with no rain (unphysical dry melt).
      const isColdDropSeam = hasTemp && sumRainMm < 0.2 && (
        (ratePerHr < -0.012 && maxTemp <= 0.0) ||
        (ratePerHr < -0.025 && maxTemp <= 1.5)
      );
      // Dry upward spike seam: gaining >1.5 cm/hr with virtually zero snowfall (<0.2 cm over gap)
      const isDrySpikeSeam = ratePerHr > 0.015 && sumSnowCm < 0.2;

      let effectiveDelta = rawDelta;
      if (isColdDropSeam || isDrySpikeSeam) {
        effectiveDelta = 0;
        seamCount++;
      }

      prevFiltered = Math.max(0, prevFiltered + effectiveDelta);
      depthsM[i] = prevFiltered;
      deltasFromStartM[i] = prevFiltered - startDepthM;
      prevRawIdx = i;
    }

    return { depthsM, deltasFromStartM, startDepthM, seamCount };
  }

  /**
   * Resolve a day's projected snow base depth (m):
   * - If a valid SNODAS current base is available and deltaFromStartM is finite, anchor at SNODAS.
   * - Otherwise fall back to the seam-filtered model depth.
   */
  function resolveProjectedBaseM(snodasDepthM, deltaFromStartM, fallbackDepthM) {
    if (Number.isFinite(snodasDepthM) && Number.isFinite(deltaFromStartM)) {
      return Math.max(0, snodasDepthM + deltaFromStartM);
    }
    return Number.isFinite(fallbackDepthM) ? fallbackDepthM : null;
  }

  function processOpenMeteo(raw, { forecastDays = FORECAST_DAYS } = {}) {
    const elevM = Number.isFinite(raw?.elevation) ? raw.elevation : null;
    const dTimes = raw?.daily?.time || [];
    const hTimes = raw?.hourly?.time || [];
    const offset = dTimes.length > forecastDays ? dTimes.length - forecastDays : 0;
    const curTime = raw?.current?.time || null;
    const curIdx = findCurrentHourIndex(hTimes, curTime, raw?.utc_offset_seconds);

    // Filter unphysical HRRR→GFS / HRDPS→GDPS model-handoff seams from current hour forward
    const seamFiltered = filterSnowDepthSeams(raw?.hourly, curIdx);

    // Past 24h snowfall ending at current hour
    let past24Cm = 0;
    if (hTimes.length) {
      const start = Math.max(0, curIdx - 23);
      for (let i = start; i <= curIdx; i++) {
        const v = raw.hourly?.snowfall?.[i];
        if (Number.isFinite(v)) past24Cm += v;
      }
    } else if (offset > 0) {
      past24Cm = raw.daily?.snowfall_sum?.[0] ?? 0;
    }

    const days = [];
    for (let i = 0; i < forecastDays; i++) {
      const di = offset + i;
      if (di >= dTimes.length) break;
      const date = dTimes[di];

      const rawSnowDepths = [];
      const snowDepths = [];
      const dayDeltas = [];
      const freezeLevels = [];
      const snowHours = [];
      const allTemps = [];
      for (let h = 0; h < hTimes.length; h++) {
        if (hTimes[h].startsWith(date)) {
          const rsd = raw.hourly?.snow_depth?.[h];
          const fsd = seamFiltered.depthsM[h];
          const dd = seamFiltered.deltasFromStartM[h];
          const fl = raw.hourly?.freezing_level_height?.[h];
          const tp = raw.hourly?.temperature_2m?.[h];
          const sf = raw.hourly?.snowfall?.[h];
          if (Number.isFinite(rsd)) rawSnowDepths.push(rsd);
          if (Number.isFinite(fsd)) snowDepths.push(fsd);
          if (Number.isFinite(dd)) dayDeltas.push(dd);
          if (Number.isFinite(fl)) freezeLevels.push(fl);
          if (Number.isFinite(tp)) {
            allTemps.push(tp);
            if (Number.isFinite(sf) && sf > 0.05) snowHours.push({ snowfallCm: sf, tempC: tp });
          }
        }
      }

      const rawEndDepthM = rawSnowDepths.length ? rawSnowDepths[rawSnowDepths.length - 1] : null;
      const endDepthM = snowDepths.length ? snowDepths[snowDepths.length - 1] : null;
      const deltaFromStartM = dayDeltas.length ? dayDeltas[dayDeltas.length - 1] : null;
      const avgDepthM = snowDepths.length ? snowDepths.reduce((a, b) => a + b, 0) / snowDepths.length : null;
      const maxFreezeM = freezeLevels.length ? Math.max(...freezeLevels) : null;
      const minFreezeM = freezeLevels.length ? Math.min(...freezeLevels) : null;
      const avgFreezeM = freezeLevels.length ? freezeLevels.reduce((a, b) => a + b, 0) / freezeLevels.length : null;

      const snowfallCm = Number.isFinite(raw.daily?.snowfall_sum?.[di]) ? raw.daily.snowfall_sum[di] : 0;
      const precipMm = Number.isFinite(raw.daily?.precipitation_sum?.[di]) ? raw.daily.precipitation_sum[di] : 0;
      const tMaxC = Number.isFinite(raw.daily?.temperature_2m_max?.[di]) ? raw.daily.temperature_2m_max[di] : null;
      const tMinC = Number.isFinite(raw.daily?.temperature_2m_min?.[di]) ? raw.daily.temperature_2m_min[di] : null;
      const shortwaveMj = Number.isFinite(raw.daily?.shortwave_radiation_sum?.[di]) ? raw.daily.shortwave_radiation_sum[di] : null;
      const rainRisk = isRainRiskDay(snowfallCm, precipMm, tMaxC, elevM, avgFreezeM);

      const snowTempC = weightedSnowTemp(snowHours);
      const repTempC = snowTempC != null
        ? snowTempC
        : (allTemps.length ? allTemps.reduce((a, b) => a + b, 0) / allTemps.length : (tMaxC != null && tMinC != null ? (tMaxC + tMinC) / 2 : null));
      const slrInfo = adjustedSnowCm(snowfallCm, repTempC);

      days.push({
        date,
        code: raw.daily?.weather_code?.[di] ?? 0,
        tMaxC,
        tMinC,
        snowfallCm,
        snowTempC,
        slrSnowCm: slrInfo.slrSnowCm,
        slrRatio: slrInfo.ratio,
        snowQuality: slrInfo.label,
        snowQualityTone: slrInfo.tone,
        precipMm,
        precipProb: raw.daily?.precipitation_probability_max?.[di] ?? null,
        windMaxKmh: raw.daily?.wind_speed_10m_max?.[di] ?? null,
        gustMaxKmh: raw.daily?.wind_gusts_10m_max?.[di] ?? null,
        shortwaveMj,
        sunrise: raw.daily?.sunrise?.[di] ?? null,
        sunset: raw.daily?.sunset?.[di] ?? null,
        endDepthM,
        rawEndDepthM,
        deltaFromStartM,
        avgDepthM,
        minFreezeM,
        maxFreezeM,
        avgFreezeM,
        rainRisk,
        hourly: extractDayHourly(hTimes, raw?.hourly || {}, date)
      });
    }

    const totalSnow10Cm = days.reduce((s, d) => s + d.snowfallCm, 0);
    const totalSlrSnow10Cm = days.reduce((s, d) => s + (d.slrSnowCm || 0), 0);
    const snow48Cm = (days[0]?.snowfallCm || 0) + (days[1]?.snowfallCm || 0);
    const slrSnow48Cm = (days[0]?.slrSnowCm || 0) + (days[1]?.slrSnowCm || 0);
    const peakDay = days.reduce((best, d) => (!best || d.snowfallCm > best.snowfallCm ? d : best), null);
    const rainRiskDays = days.filter(d => d.rainRisk).length;
    const endDepthM = days.length ? days[days.length - 1].endDepthM : null;
    const endDeltaFromStartM = days.length ? days[days.length - 1].deltaFromStartM : null;

    const hourly48 = extractHourlySlice(hTimes, {
      snowfall: raw.hourly?.snowfall || [],
      temperature_2m: raw.hourly?.temperature_2m || [],
      precipitation: raw.hourly?.precipitation || [],
      rain: raw.hourly?.rain || [],
      precipitation_probability: raw.hourly?.precipitation_probability || [],
      freezing_level_height: raw.hourly?.freezing_level_height || [],
      snow_depth: raw.hourly?.snow_depth || [],
      weather_code: raw.hourly?.weather_code || [],
      wind_speed_10m: raw.hourly?.wind_speed_10m || [],
      wind_gusts_10m: raw.hourly?.wind_gusts_10m || [],
      wind_direction_10m: raw.hourly?.wind_direction_10m || []
    }, curIdx, 48);

    // Representative upcoming snow quality from snowfall-weighted temps (never current dry air temp)
    const uq = computeUpcomingQuality(hourly48, days);
    const upcomingQuality = uq.quality;

    return {
      elevM,
      utcOffsetSeconds: raw?.utc_offset_seconds ?? null,
      isEnsemble: false,
      current: {
        time: curTime,
        tempC: raw?.current?.temperature_2m ?? null,
        snowDepthM: Number.isFinite(raw?.current?.snow_depth) ? raw.current.snow_depth : null,
        windKmh: raw?.current?.wind_speed_10m ?? null,
        gustKmh: raw?.current?.wind_gusts_10m ?? null,
        windDir: raw?.current?.wind_direction_10m ?? null,
        code: raw?.current?.weather_code ?? 0
      },
      past24Cm,
      days,
      hourly48,
      upcomingQuality,
      upcomingQualityTempC: uq.tempC,
      upcomingQualityWindow: uq.window,
      totalSnow10Cm,
      totalSlrSnow10Cm,
      snow48Cm,
      slrSnow48Cm,
      peakDay,
      rainRiskDays,
      endDepthM,
      endDeltaFromStartM,
      seamCount: seamFiltered.seamCount
    };
  }

  /**
   * Build a synthetic single-model Open-Meteo payload from a multi-model response.
   */
  function extractModelPayload(raw, modelKey) {
    const suffix = `_${modelKey}`;
    const hourly = { time: raw.hourly?.time || [] };
    const daily = { time: raw.daily?.time || [] };

    Object.keys(raw.hourly || {}).forEach(k => {
      if (k !== "time" && k.endsWith(suffix)) {
        hourly[k.slice(0, -suffix.length)] = raw.hourly[k];
      }
    });
    Object.keys(raw.daily || {}).forEach(k => {
      if (k !== "time" && k.endsWith(suffix)) {
        daily[k.slice(0, -suffix.length)] = raw.daily[k];
      }
    });

    return {
      elevation: raw.elevation,
      utc_offset_seconds: raw.utc_offset_seconds,
      current: raw.current || {},
      hourly,
      daily
    };
  }

  /**
   * Combine GFS, ECMWF IFS, ICON, and GEM using median + min–max spread.
   * Keeps NOAA SNODAS untouched as the primary current base estimate.
   */
  function processEnsembleBatch(raw, models = ENSEMBLE_MODELS, { forecastDays = FORECAST_DAYS } = {}) {
    const members = models
      .map(m => ({ model: m, processed: processOpenMeteo(extractModelPayload(raw, m), { forecastDays }) }))
      .filter(x => x.processed.days.length > 0);

    if (!members.length) {
      return processOpenMeteo(raw, { forecastDays });
    }

    const base = members[0].processed;
    const days = base.days.map((refDay, i) => {
      const ds = members.map(m => m.processed.days[i]).filter(Boolean);
      const sfVals = ds.map(d => d.snowfallCm);
      const sfMM = minMax(sfVals);
      const sfMed = median(sfVals) ?? 0;

      const slrVals = ds.map(d => d.slrSnowCm);
      const slrMed = median(slrVals) ?? 0;

      const edVals = ds.map(d => d.endDepthM);
      const edMM = minMax(edVals);
      const edMed = median(edVals);
      const endDepthMemberCount = edVals.filter(v => v != null && Number.isFinite(v)).length;
      const snowfallMemberCount = sfVals.filter(v => v != null && Number.isFinite(v)).length;
      const deltaVals = ds.map(d => d.deltaFromStartM);
      const deltaMM = minMax(deltaVals);
      const deltaMed = median(deltaVals);
      const rawEdMed = median(ds.map(d => d.rawEndDepthM));

      const prMed = median(ds.map(d => d.precipMm)) ?? 0;
      const ppMed = median(ds.map(d => d.precipProb));
      const tMaxMed = median(ds.map(d => d.tMaxC));
      const tMinMed = median(ds.map(d => d.tMinC));
      const wMaxMed = median(ds.map(d => d.windMaxKmh));
      const gMaxMed = median(ds.map(d => d.gustMaxKmh));
      const swMed = median(ds.map(d => d.shortwaveMj));
      const flAvgMed = median(ds.map(d => d.avgFreezeM));
      const flMinMed = median(ds.map(d => d.minFreezeM));
      const flMaxMed = median(ds.map(d => d.maxFreezeM));

      const rainRiskVotes = ds.filter(d => d.rainRisk).length;
      const rainRisk = rainRiskVotes >= Math.ceil(ds.length / 2) || isRainRiskDay(sfMed, prMed, tMaxMed, base.elevM, flAvgMed);

      const snowTempMed = median(ds.map(d => d.snowTempC));
      const repTempC = snowTempMed != null
        ? snowTempMed
        : ((tMaxMed != null && tMinMed != null) ? (tMaxMed + tMinMed) / 2 : null);
      const slrInfo = estimateSlr(repTempC);

      const refHourly = Array.isArray(refDay.hourly) ? refDay.hourly : [];
      const dayHourly = refHourly.map((refH, hi) => {
        const hs = ds.map(d => d.hourly?.[hi]).filter(Boolean);
        return {
          ...refH,
          tempC: median(hs.map(h => h.tempC)),
          snowfallCm: median(hs.map(h => h.snowfallCm)) ?? 0,
          precipMm: median(hs.map(h => h.precipMm)) ?? 0,
          rainMm: median(hs.map(h => h.rainMm)),
          precipProb: (() => {
            const p = median(hs.map(h => h.precipProb));
            return p != null ? Math.round(p) : null;
          })(),
          freezeM: median(hs.map(h => h.freezeM)),
          snowDepthM: median(hs.map(h => h.snowDepthM)),
          windKmh: median(hs.map(h => h.windKmh)),
          gustKmh: median(hs.map(h => h.gustKmh)),
          windDirDeg: circularMeanDeg(hs.map(h => h.windDirDeg))
        };
      });

      return {
        ...refDay,
        snowfallCm: sfMed,
        snowTempC: snowTempMed,
        snowfallMinCm: sfMM.min,
        snowfallMaxCm: sfMM.max,
        slrSnowCm: slrMed,
        slrRatio: slrInfo.ratio,
        snowQuality: slrInfo.label,
        snowQualityTone: slrInfo.tone,
        endDepthM: edMed,
        rawEndDepthM: rawEdMed,
        endDepthMinM: edMM.min,
        endDepthMaxM: edMM.max,
        endDepthMemberCount,
        snowfallMemberCount,
        deltaFromStartM: deltaMed,
        deltaFromStartMinM: deltaMM.min,
        deltaFromStartMaxM: deltaMM.max,
        precipMm: prMed,
        precipProb: ppMed != null ? Math.round(ppMed) : null,
        tMaxC: tMaxMed,
        tMinC: tMinMed,
        windMaxKmh: wMaxMed,
        gustMaxKmh: gMaxMed,
        shortwaveMj: swMed,
        avgFreezeM: flAvgMed,
        minFreezeM: flMinMed,
        maxFreezeM: flMaxMed,
        rainRisk,
        hourly: dayHourly
      };
    });

    const totalVals = members.map(m => m.processed.totalSnow10Cm);
    const totalMM = minMax(totalVals);
    const snow48Vals = members.map(m => m.processed.snow48Cm);
    const snow48MM = minMax(snow48Vals);
    const endVals = members.map(m => m.processed.endDepthM);
    const endMM = minMax(endVals);
    const past24Med = median(members.map(m => m.processed.past24Cm)) ?? 0;

    // Median hourly48 across ensemble members
    const hourly48 = base.hourly48.map((refH, i) => {
      const hs = members.map(m => m.processed.hourly48[i]).filter(Boolean);
      return {
        ...refH,
        tempC: median(hs.map(h => h.tempC)),
        snowfallCm: median(hs.map(h => h.snowfallCm)) ?? 0,
        precipMm: median(hs.map(h => h.precipMm)) ?? 0,
        rainMm: median(hs.map(h => h.rainMm)),
        precipProb: (() => {
          const p = median(hs.map(h => h.precipProb));
          return p != null ? Math.round(p) : null;
        })(),
        freezeM: median(hs.map(h => h.freezeM)),
        snowDepthM: median(hs.map(h => h.snowDepthM)),
        windKmh: median(hs.map(h => h.windKmh)),
        gustKmh: median(hs.map(h => h.gustKmh)),
        windDirDeg: circularMeanDeg(hs.map(h => h.windDirDeg))
      };
    });

    const totalSnow10Cm = median(totalVals) ?? 0;
    const totalSlrSnow10Cm = median(members.map(m => m.processed.totalSlrSnow10Cm)) ?? 0;
    const snow48Cm = median(snow48Vals) ?? 0;
    const slrSnow48Cm = median(members.map(m => m.processed.slrSnow48Cm)) ?? 0;
    const endDepthM = median(endVals);
    const endDeltaVals = members.map(m => m.processed.endDeltaFromStartM);
    const endDeltaFromStartM = median(endDeltaVals);
    const seamCount = members.reduce((sum, m) => sum + (m.processed.seamCount || 0), 0);
    const peakDay = days.reduce((best, d) => (!best || d.snowfallCm > best.snowfallCm ? d : best), null);
    const rainRiskDays = days.filter(d => d.rainRisk).length;

    const uq = computeUpcomingQuality(hourly48, days);
    const upcomingQuality = uq.quality;

    return {
      elevM: base.elevM,
      utcOffsetSeconds: base.utcOffsetSeconds,
      isEnsemble: true,
      ensembleModels: members.map(m => m.model),
      current: {
        ...base.current,
        // Current snow depth from raw unsuffixed current or median of members' current hour
        snowDepthM: Number.isFinite(raw?.current?.snow_depth)
          ? raw.current.snow_depth
          : median(members.map(m => m.processed.hourly48[0]?.snowDepthM))
      },
      past24Cm: past24Med,
      days,
      hourly48,
      upcomingQuality,
      upcomingQualityTempC: uq.tempC,
      upcomingQualityWindow: uq.window,
      totalSnow10Cm,
      totalSnow10MinCm: totalMM.min,
      totalSnow10MaxCm: totalMM.max,
      totalSlrSnow10Cm,
      snow48Cm,
      snow48MinCm: snow48MM.min,
      snow48MaxCm: snow48MM.max,
      slrSnow48Cm,
      peakDay,
      rainRiskDays,
      endDepthM,
      endDeltaFromStartM,
      endDepthMinM: endMM.min,
      endDepthMaxM: endMM.max,
      seamCount
    };
  }

  /**
   * Parse Open-Meteo multi-model comparison JSON.
   * Fixes current depth lookup by matching current hour instead of sd.find(...) (midnight).
   */
  function parseModelComparison(json, models = ENSEMBLE_MODELS, curTimeIso = null, forecastDays = FORECAST_DAYS) {
    const times = json?.hourly?.time || [];
    const curIdx = findCurrentHourIndex(times, curTimeIso || json?.current?.time || null, json?.utc_offset_seconds);

    return models.map(m => {
      const sf = json?.hourly?.[`snowfall_${m}`] || [];
      const sd = json?.hourly?.[`snow_depth_${m}`] || [];

      let currentDepthM = null;
      if (sd.length) {
        if (curIdx >= 0 && curIdx < sd.length && Number.isFinite(sd[curIdx])) {
          currentDepthM = sd[curIdx];
        } else {
          // Search backward from current hour first, then forward
          for (let i = Math.min(curIdx, sd.length - 1); i >= 0; i--) {
            if (Number.isFinite(sd[i])) { currentDepthM = sd[i]; break; }
          }
          if (currentDepthM == null) {
            for (let i = Math.max(0, curIdx + 1); i < sd.length; i++) {
              if (Number.isFinite(sd[i])) { currentDepthM = sd[i]; break; }
            }
          }
        }
      }

      const totalSnowCm = sf.reduce((sum, v) => sum + (Number.isFinite(v) ? v : 0), 0);
      const daily = [];
      for (let d = 0; d < forecastDays; d++) {
        const slice = sf.slice(d * 24, (d + 1) * 24);
        daily.push(slice.reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0));
      }
      const meta = MODEL_META[m] || { label: m, shortLabel: m, color: "#98aec0" };
      return { model: m, ...meta, currentDepthM, totalSnowCm, daily, times, currentHourIdx: curIdx };
    });
  }

  /**
   * Parse Open-Meteo past-days daily payload into chronological aspect-history rows.
   * Excludes today (when forecast_days=1 returns it) and caps at `maxDays` most recent past days.
   */
  function parseAspectHistory(raw, { maxDays = 14 } = {}) {
    const d = raw?.daily;
    if (!d || !Array.isArray(d.time) || !d.time.length) return [];
    const limit = Number.isFinite(maxDays) && maxDays > 0 ? Math.floor(maxDays) : 14;
    const dTimes = d.time;
    const todayIso = (typeof raw?.current?.time === "string" && raw.current.time.length >= 10)
      ? raw.current.time.slice(0, 10)
      : null;

    const round = (v, dec = 2) => {
      if (v == null || !Number.isFinite(v)) return null;
      const f = 10 ** dec;
      return Math.round(v * f) / f;
    };

    const entries = [];
    if (todayIso) {
      for (let i = 0; i < dTimes.length; i++) {
        const date = dTimes[i];
        if (typeof date !== "string" || date.length < 10) continue;
        const dayKey = date.slice(0, 10);
        if (dayKey >= todayIso) continue;
        entries.push({ i, date: dayKey });
      }
    } else {
      const end = (dTimes.length > limit || dTimes.length >= 2) ? dTimes.length - 1 : dTimes.length;
      for (let i = 0; i < end; i++) {
        const date = dTimes[i];
        if (typeof date !== "string" || date.length < 10) continue;
        entries.push({ i, date: date.slice(0, 10) });
      }
    }

    entries.sort((a, b) => a.date.localeCompare(b.date));
    const sliced = entries.length > limit ? entries.slice(entries.length - limit) : entries;

    return sliced.map(({ i, date }) => ({
      date,
      tMaxC: round(d.temperature_2m_max?.[i], 1),
      tMinC: round(d.temperature_2m_min?.[i], 1),
      snowfallCm: round(d.snowfall_sum?.[i], 2),
      precipMm: round(d.precipitation_sum?.[i], 2),
      shortwaveMj: round(d.shortwave_radiation_sum?.[i], 2)
    }));
  }

  return {
    FORECAST_DAYS,
    ENSEMBLE_MODELS,
    MODEL_META,
    WMO,
    wmoInfo,
    wmoIconKey,
    wmoIconSvg,
    weatherGlyphSvg,
    windDirArrowSvg,
    median,
    minMax,
    circularMeanDeg,
    estimateSlr,
    weightedSnowTemp,
    computeUpcomingQuality,
    adjustedSnowCm,
    classifySnowpackDensity,
    isRainRiskDay,
    findCurrentHourIndex,
    extractDayHourly,
    processOpenMeteo,
    filterSnowDepthSeams,
    resolveProjectedBaseM,
    extractModelPayload,
    processEnsembleBatch,
    parseModelComparison,
    parseAspectHistory
  };
});
