(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseIntel = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const HOUR_MS = 3600 * 1000;
  const DAY_MS = 24 * HOUR_MS;
  const SNODAS_MIN_INTERVAL_MS = 6 * HOUR_MS;
  const SNODAS_MIN_DELTA_M = 0.005;
  const SNODAS_MAX_AGE_MS = 14 * DAY_MS;
  const SNODAS_MAX_SAMPLES = 40;

  const CARDINAL_DEGREES = {
    N: 0,
    NNE: 22.5,
    NE: 45,
    ENE: 67.5,
    E: 90,
    ESE: 112.5,
    SE: 135,
    SSE: 157.5,
    S: 180,
    SSW: 202.5,
    SW: 225,
    WSW: 247.5,
    W: 270,
    WNW: 292.5,
    NW: 315,
    NNW: 337.5
  };

  const SLR_STOPS = [
    [-12, 20],
    [-8, 16],
    [-5, 13],
    [-2, 10],
    [0, 7],
    [2, 5]
  ];

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function isFiniteNum(val) {
    return typeof val === "number" && Number.isFinite(val);
  }

  function roundTo(val, decimals) {
    const f = Math.pow(10, decimals);
    return Math.round(val * f) / f;
  }

  function tempCurveSlr(tempC) {
    if (tempC <= SLR_STOPS[0][0]) return SLR_STOPS[0][1];
    const last = SLR_STOPS[SLR_STOPS.length - 1];
    if (tempC >= last[0]) return last[1];
    for (let i = 0; i < SLR_STOPS.length - 1; i++) {
      const [t0, r0] = SLR_STOPS[i];
      const [t1, r1] = SLR_STOPS[i + 1];
      if (tempC >= t0 && tempC <= t1) {
        const frac = (tempC - t0) / (t1 - t0);
        return r0 + frac * (r1 - r0);
      }
    }
    return 10;
  }

  function slrTierInfo(ratio) {
    if (ratio >= 16) return { tier: "blower", name: "Blower Powder", shortName: "Blower" };
    if (ratio >= 13) return { tier: "light", name: "Light Powder", shortName: "Light" };
    if (ratio >= 10) return { tier: "mid", name: "Mid-Density", shortName: "Mid" };
    if (ratio >= 7) return { tier: "heavy", name: "Heavy / Dense", shortName: "Heavy" };
    return { tier: "wet", name: "Wet / Slushy", shortName: "Wet" };
  }

  /**
   * Estimate Snow-to-Liquid Ratio (SLR) from storm temperature and optional
   * empirical precip/snow amounts.
   */
  function estimateSlr(input) {
    const opts = input && typeof input === "object" ? input : {};
    const { tempC, minTempC, maxTempC, precipMm, snowCm } = opts;

    let effectiveTempC = null;
    if (isFiniteNum(tempC)) {
      effectiveTempC = tempC;
    } else if (isFiniteNum(minTempC) && isFiniteNum(maxTempC)) {
      effectiveTempC = (minTempC + maxTempC) / 2;
    }

    const tempRatio = effectiveTempC != null ? tempCurveSlr(effectiveTempC) : null;
    const hasEmpirical = isFiniteNum(precipMm) && precipMm > 0 && isFiniteNum(snowCm) && snowCm > 0;
    const empiricalRatio = hasEmpirical ? clamp((snowCm * 10) / precipMm, 4, 28) : null;

    let rawRatio = null;
    if (empiricalRatio != null && tempRatio != null) {
      rawRatio = 0.5 * empiricalRatio + 0.5 * tempRatio;
    } else if (empiricalRatio != null) {
      rawRatio = empiricalRatio;
    } else if (tempRatio != null) {
      rawRatio = tempRatio;
    }

    if (rawRatio == null) {
      return { ratio: null, label: "Unknown", tier: "unknown", shortLabel: "—" };
    }

    const ratio = Math.round(rawRatio);
    const info = slrTierInfo(ratio);
    return {
      ratio,
      label: `${info.name} (${ratio}:1)`,
      tier: info.tier,
      shortLabel: `${ratio}:1 ${info.shortName}`
    };
  }

  /**
   * Convert a cardinal direction string or numeric degree value into
   * normalized degrees in [0, 360), or null if invalid / flat.
   */
  function aspectToDegrees(aspect) {
    if (aspect == null) return null;
    if (typeof aspect === "number") {
      if (!Number.isFinite(aspect)) return null;
      const norm = ((aspect % 360) + 360) % 360;
      return norm >= 360 ? 0 : norm;
    }
    if (typeof aspect === "string") {
      const key = aspect.trim().toUpperCase();
      if (!key || !Object.prototype.hasOwnProperty.call(CARDINAL_DEGREES, key)) {
        return null;
      }
      return CARDINAL_DEGREES[key];
    }
    return null;
  }

  /**
   * Classify wind loading / scouring exposure for a slope aspect given
   * meteorological wind-from direction (deg or cardinal) and wind speed (km/h).
   */
  function classifyWindExposure(slopeAspect, windFromDeg, windSpeedKmh) {
    const slopeDeg = aspectToDegrees(slopeAspect);
    const windDeg = aspectToDegrees(windFromDeg);

    let diffDeg = null;
    if (slopeDeg != null && windDeg != null) {
      const raw = Math.abs(slopeDeg - windDeg) % 360;
      diffDeg = raw > 180 ? 360 - raw : raw;
    }

    if (
      !isFiniteNum(windSpeedKmh) ||
      windSpeedKmh < 12 ||
      slopeDeg == null ||
      windDeg == null
    ) {
      return {
        state: "sheltered",
        label: "Sheltered / Calm",
        badge: "Sheltered",
        impact: "neutral",
        diffDeg
      };
    }

    if (diffDeg >= 135) {
      return {
        state: "wind_loaded",
        label: "Wind-Loaded (Lee)",
        badge: "Loaded",
        impact: windSpeedKmh >= 30 ? "caution" : "info",
        diffDeg
      };
    }

    if (diffDeg <= 45) {
      return {
        state: "wind_scoured",
        label: "Wind-Scoured",
        badge: "Scoured",
        impact: "warn",
        diffDeg
      };
    }

    return {
      state: "cross_loaded",
      label: "Cross-Loaded",
      badge: "Cross-Wind",
      impact: "neutral",
      diffDeg
    };
  }

  /**
   * Deterministically classify likely snow surface state using base depth,
   * recent snowfall, rain risk, temperatures, wind, and SLR.
   */
  function classifySurfaceState(input) {
    const opts = input && typeof input === "object" ? input : {};
    const baseIn = isFiniteNum(opts.baseIn) ? opts.baseIn : null;
    const minCoverIn = isFiniteNum(opts.minCoverIn) ? opts.minCoverIn : 8;
    const snow24In = isFiniteNum(opts.snow24In) ? opts.snow24In : 0;
    const snow48In = isFiniteNum(opts.snow48In) ? opts.snow48In : 0;
    const rainRisk48 = Boolean(opts.rainRisk48);
    const maxTempC = isFiniteNum(opts.maxTempC) ? opts.maxTempC : null;
    const minTempC = isFiniteNum(opts.minTempC) ? opts.minTempC : null;
    const pastRainEvents = isFiniteNum(opts.pastRainEvents) ? opts.pastRainEvents : 0;
    const windSpeedKmh = isFiniteNum(opts.windSpeedKmh) ? opts.windSpeedKmh : null;
    const slrRatio = isFiniteNum(opts.slr)
      ? opts.slr
      : (opts.slr && isFiniteNum(opts.slr.ratio) ? opts.slr.ratio : null);

    if (baseIn != null && baseIn < 3) {
      return {
        code: "bare",
        label: "Minimal / Bare",
        tone: "bad",
        note: "Insufficient base for touring."
      };
    }

    if (baseIn != null && baseIn < minCoverIn) {
      return {
        code: "thin",
        label: "Thin / Brushy",
        tone: "warn",
        note: "Watch for rocks, logs, and brush."
      };
    }

    if (rainRisk48 && snow24In < 2) {
      return {
        code: "rain_crust",
        label: "Rain Crust Risk",
        tone: "bad",
        note: "Warm/rain layer likely creating wet or breakable crust."
      };
    }

    if (snow24In >= 4 && (maxTempC == null || maxTempC <= -0.5)) {
      if (windSpeedKmh != null && windSpeedKmh >= 30) {
        return {
          code: "wind_packed",
          label: "Wind-Packed Powder",
          tone: "info",
          note: "Recent snow stiffened by strong wind; check lee slopes."
        };
      }
      const isDry = (slrRatio != null && slrRatio >= 14) || (maxTempC != null && maxTempC <= -4);
      return {
        code: "powder",
        label: isDry ? "Dry Powder" : "Fresh Snow",
        tone: "good",
        note: isDry
          ? "Cold, light storm snow for prime turns."
          : "Recent snowfall improving surface conditions."
      };
    }

    if (snow48In >= 2 && pastRainEvents > 0) {
      return {
        code: "fresh_over_crust",
        label: "Fresh Over Crust",
        tone: "info",
        note: "New snow resting over a prior rain or melt layer."
      };
    }

    if (minTempC != null && maxTempC != null && minTempC <= -1 && maxTempC >= 1.5 && snow24In < 1) {
      return {
        code: "corn",
        label: "Corn / Freeze-Thaw",
        tone: "good",
        note: "Overnight freeze with daytime softening cycle."
      };
    }

    if (maxTempC != null && maxTempC > 2 && snow24In < 1) {
      return {
        code: "slush_melt",
        label: "Warm / Soft",
        tone: "warn",
        note: "Above-freezing temps softening the surface snow."
      };
    }

    if (pastRainEvents > 0 && snow48In < 1) {
      return {
        code: "crust",
        label: "Old Crust / Firm",
        tone: "warn",
        note: "Prior rain or melt event left a firm surface layer."
      };
    }

    return {
      code: "settled",
      label: "Settled / Packed",
      tone: "neutral",
      note: "Stable consolidated snowpack surface."
    };
  }

  function formatSnowInches(inches) {
    if (inches >= 10) return `${Math.round(inches)}"`;
    const r = Math.round(inches * 2) / 2;
    return `${r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)}"`;
  }

  /**
   * Compute a 0..100 tour suitability score, tier, tone, and concise reason.
   */
  function computeTourScore(input) {
    const opts = input && typeof input === "object" ? input : {};
    const baseIn = isFiniteNum(opts.baseIn) ? opts.baseIn : null;
    const snow48In = isFiniteNum(opts.snow48In) ? Math.max(0, opts.snow48In) : 0;
    const snow24In = isFiniteNum(opts.snow24In) ? Math.max(0, opts.snow24In) : 0;
    const rainRisk48 = Boolean(opts.rainRisk48);
    const windSpeedKmh = isFiniteNum(opts.windSpeedKmh) ? opts.windSpeedKmh : null;
    const distanceMi = isFiniteNum(opts.distanceMi) ? opts.distanceMi : null;
    const minCoverIn = isFiniteNum(opts.minCoverIn) ? opts.minCoverIn : 8;
    const nwsAlertCount = isFiniteNum(opts.nwsAlertCount) ? Math.max(0, Math.floor(opts.nwsAlertCount)) : 0;

    let surfaceObj = null;
    if (typeof opts.surface === "string") {
      surfaceObj = { code: opts.surface };
    } else if (opts.surface && typeof opts.surface === "object" && typeof opts.surface.code === "string") {
      surfaceObj = opts.surface;
    } else {
      surfaceObj = classifySurfaceState({
        baseIn,
        minCoverIn,
        snow24In,
        snow48In,
        rainRisk48,
        windSpeedKmh
      });
    }
    const surfaceCode = surfaceObj.code;

    // 1. Base coverage (up to 40 pts)
    let basePts = 15;
    if (baseIn != null) {
      if (baseIn < 2) {
        basePts = 0;
      } else if (baseIn < 10) {
        basePts = ((baseIn - 2) / 8) * 30;
      } else if (baseIn < 20) {
        basePts = 30 + ((baseIn - 10) / 10) * 10;
      } else {
        basePts = 40;
      }
    }

    // 2. Fresh snow 48h (up to 30 pts)
    let snowPts = 0;
    if (snow48In >= 12) {
      snowPts = 30;
    } else if (snow48In >= 6) {
      snowPts = 20 + ((snow48In - 6) / 6) * 10;
    } else if (snow48In > 0) {
      snowPts = (snow48In / 6) * 20;
    }

    // 3. Surface / weather quality (baseline 15, capped at 20)
    let qualityPts = 15;
    if (rainRisk48) qualityPts -= 15;
    if (windSpeedKmh != null) {
      if (windSpeedKmh >= 35) qualityPts -= 8;
      else if (windSpeedKmh >= 25) qualityPts -= 4;
    }
    if (nwsAlertCount > 0) qualityPts -= 4;
    if (surfaceCode === "powder") qualityPts += 5;
    else if (surfaceCode === "corn") qualityPts += 4;
    if (qualityPts > 20) qualityPts = 20;

    // 4. Access proximity (up to 10 pts)
    let accessPts = 5;
    if (distanceMi != null) {
      if (distanceMi <= 15) accessPts = 10;
      else if (distanceMi <= 35) accessPts = 7;
      else if (distanceMi <= 60) accessPts = 4;
      else accessPts = 1;
    }

    const score = clamp(Math.round(basePts + snowPts + qualityPts + accessPts), 0, 100);

    let tier = "Skip";
    let tone = "bad";
    if (score >= 72) {
      tier = "Go";
      tone = "good";
    } else if (score >= 50) {
      tier = "Fair";
      tone = "info";
    } else if (score >= 32) {
      tier = "Wait";
      tone = "warn";
    }

    const parts = [];
    if (baseIn == null) {
      parts.push("No base data");
    } else if (baseIn >= 18) {
      parts.push("Deep base");
    } else if (baseIn >= minCoverIn) {
      parts.push("Adequate base");
    } else if (baseIn >= 3) {
      parts.push("Thin base");
    } else {
      parts.push("Minimal base");
    }

    if (snow48In >= 1) {
      parts.push(`+${formatSnowInches(snow48In)}/48h`);
    }

    if (rainRisk48) {
      parts.push("rain risk");
    } else if (windSpeedKmh != null && windSpeedKmh >= 35) {
      parts.push("strong wind");
    } else if (windSpeedKmh != null && windSpeedKmh >= 25) {
      parts.push("gusty wind");
    } else if (surfaceCode === "powder") {
      parts.push("powder");
    } else if (surfaceCode === "corn") {
      parts.push("corn cycle");
    } else if (windSpeedKmh != null && windSpeedKmh < 12) {
      parts.push("calm wind");
    }

    if (nwsAlertCount > 0) {
      parts.push(nwsAlertCount === 1 ? "1 alert" : `${nwsAlertCount} alerts`);
    }

    return {
      score,
      tier,
      tone,
      reason: parts.join(" · "),
      breakdown: {
        base: roundTo(basePts, 1),
        snow: roundTo(snowPts, 1),
        quality: roundTo(qualityPts, 1),
        access: roundTo(accessPts, 1)
      }
    };
  }

  function normalizeSamples(rawList) {
    if (!Array.isArray(rawList)) return [];
    const out = [];
    for (const item of rawList) {
      if (item && isFiniteNum(item.ts) && isFiniteNum(item.depthM) && item.depthM >= 0) {
        out.push({ ts: item.ts, depthM: item.depthM });
      }
    }
    out.sort((a, b) => a.ts - b.ts);
    return out;
  }

  /**
   * Append a SNODAS snow-depth snapshot into a shallow copy of historyMap.
   * Deduplicates snapshots < 6h apart with < 0.005m change, prunes entries
   * older than 14 days, and caps each key at 40 samples.
   */
  function recordSnodasSnapshot(historyMap, key, depthM, tsMs) {
    const next = historyMap && typeof historyMap === "object" && !Array.isArray(historyMap)
      ? { ...historyMap }
      : {};

    if (!key || typeof key !== "string" || !isFiniteNum(depthM) || depthM < 0) {
      return next;
    }

    const ts = isFiniteNum(tsMs) ? tsMs : Date.now();
    const cutoff = ts - SNODAS_MAX_AGE_MS;
    const existing = normalizeSamples(next[key]).filter(s => s.ts >= cutoff);

    const last = existing.length ? existing[existing.length - 1] : null;
    const shouldAppend = !last || (
      ts >= last.ts &&
      ((ts - last.ts) >= SNODAS_MIN_INTERVAL_MS || Math.abs(depthM - last.depthM) >= SNODAS_MIN_DELTA_M)
    );

    if (shouldAppend) {
      existing.push({ ts, depthM });
    }

    next[key] = existing.length > SNODAS_MAX_SAMPLES
      ? existing.slice(existing.length - SNODAS_MAX_SAMPLES)
      : existing;

    return next;
  }

  function sampleAtTarget(samples, targetTs, toleranceMs) {
    if (!samples.length) return null;
    const latest = samples[samples.length - 1];
    if (latest.ts < targetTs) return null;

    const first = samples[0];
    if (first.ts > targetTs) {
      return (first.ts - targetTs) <= toleranceMs ? first.depthM : null;
    }

    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      if (a.ts === targetTs) return a.depthM;
      if (b.ts === targetTs) return b.depthM;
      if (a.ts < targetTs && targetTs < b.ts) {
        const frac = (targetTs - a.ts) / (b.ts - a.ts);
        return a.depthM + frac * (b.depthM - a.depthM);
      }
    }
    return null;
  }

  /**
   * Summarize rolling SNODAS history for a given key relative to nowMs.
   */
  function summarizeSnodasHistory(historyMap, key, nowMs) {
    const empty = {
      count: 0,
      latestM: null,
      delta48M: null,
      delta7dM: null,
      trend: "unknown",
      samples: []
    };

    if (!historyMap || typeof historyMap !== "object" || !key || typeof key !== "string") {
      return empty;
    }

    const samples = normalizeSamples(historyMap[key]);
    if (!samples.length) return empty;

    const now = isFiniteNum(nowMs) ? nowMs : Date.now();
    const latestM = samples[samples.length - 1].depthM;

    const base48 = sampleAtTarget(samples, now - 48 * HOUR_MS, 12 * HOUR_MS);
    const base7d = sampleAtTarget(samples, now - 7 * DAY_MS, 24 * HOUR_MS);

    const delta48M = base48 != null ? roundTo(latestM - base48, 4) : null;
    const delta7dM = base7d != null ? roundTo(latestM - base7d, 4) : null;

    const refDelta = delta48M != null ? delta48M : delta7dM;
    let trend = "unknown";
    if (refDelta != null) {
      if (refDelta >= 0.02) trend = "building";
      else if (refDelta <= -0.02) trend = "settling";
      else trend = "steady";
    }

    return {
      count: samples.length,
      latestM,
      delta48M,
      delta7dM,
      trend,
      samples
    };
  }

  return {
    estimateSlr,
    aspectToDegrees,
    classifyWindExposure,
    classifySurfaceState,
    computeTourScore,
    recordSnodasSnapshot,
    summarizeSnodasHistory
  };
});
