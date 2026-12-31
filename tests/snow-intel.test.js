"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const intel = require("../js/snow-intel.js");

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

describe("estimateSlr", () => {
  it("matches temperature curve stops across full range", () => {
    assert.equal(intel.estimateSlr({ tempC: -15 }).ratio, 20);
    assert.equal(intel.estimateSlr({ tempC: -12 }).ratio, 20);
    assert.equal(intel.estimateSlr({ tempC: -12 }).tier, "blower");
    assert.equal(intel.estimateSlr({ tempC: -8 }).ratio, 16);
    assert.equal(intel.estimateSlr({ tempC: -8 }).tier, "blower");
    assert.equal(intel.estimateSlr({ tempC: -5 }).ratio, 13);
    assert.equal(intel.estimateSlr({ tempC: -5 }).tier, "light");
    assert.equal(intel.estimateSlr({ tempC: -2 }).ratio, 10);
    assert.equal(intel.estimateSlr({ tempC: -2 }).tier, "mid");
    assert.equal(intel.estimateSlr({ tempC: 0 }).ratio, 7);
    assert.equal(intel.estimateSlr({ tempC: 0 }).tier, "heavy");
    assert.equal(intel.estimateSlr({ tempC: 2 }).ratio, 5);
    assert.equal(intel.estimateSlr({ tempC: 5 }).ratio, 5);
    assert.equal(intel.estimateSlr({ tempC: 5 }).tier, "wet");
  });

  it("linearly interpolates between temperature stops", () => {
    assert.equal(intel.estimateSlr({ tempC: -10 }).ratio, 18);
    assert.equal(intel.estimateSlr({ tempC: -1 }).ratio, 9); // 8.5 rounds to 9
    assert.equal(intel.estimateSlr({ tempC: 1 }).ratio, 6);
  });

  it("falls back to average of minTempC and maxTempC when tempC omitted", () => {
    const res = intel.estimateSlr({ minTempC: -14, maxTempC: -6 }); // avg -10 -> 18:1
    assert.equal(res.ratio, 18);
    assert.equal(res.tier, "blower");
    assert.equal(res.label, "Blower Powder (18:1)");
    assert.equal(res.shortLabel, "18:1 Blower");
  });

  it("blends empirical precip/snow ratio with temp curve and clamps empirical to [4, 28]", () => {
    // At -8C temp curve = 16; empirical = (20 * 10) / 10 = 20 -> blend = 18
    const blended = intel.estimateSlr({ tempC: -8, precipMm: 10, snowCm: 20 });
    assert.equal(blended.ratio, 18);
    assert.equal(blended.tier, "blower");

    // Extreme empirical high clamps to 28; blend with -12C (20) -> 24
    const highClamp = intel.estimateSlr({ tempC: -12, precipMm: 1, snowCm: 50 });
    assert.equal(highClamp.ratio, 24);

    // Extreme empirical low clamps to 4; blend with 2C (5) -> 4.5 -> 5
    const lowClamp = intel.estimateSlr({ tempC: 2, precipMm: 100, snowCm: 1 });
    assert.equal(lowClamp.ratio, 5);
  });

  it("uses empirical ratio alone when temperature is missing", () => {
    const res = intel.estimateSlr({ precipMm: 10, snowCm: 15 }); // 15:1
    assert.equal(res.ratio, 15);
    assert.equal(res.tier, "light");
    assert.equal(res.label, "Light Powder (15:1)");
    assert.equal(res.shortLabel, "15:1 Light");
  });

  it("returns unknown when no temperature or valid precip/snow data is provided", () => {
    assert.deepEqual(intel.estimateSlr({}), {
      ratio: null,
      label: "Unknown",
      tier: "unknown",
      shortLabel: "—"
    });
    assert.equal(intel.estimateSlr().tier, "unknown");
    assert.equal(intel.estimateSlr({ precipMm: 0, snowCm: 10 }).tier, "unknown");
  });
});

describe("aspectToDegrees", () => {
  it("converts all 16 cardinal directions case-insensitively", () => {
    assert.equal(intel.aspectToDegrees("N"), 0);
    assert.equal(intel.aspectToDegrees(" nne "), 22.5);
    assert.equal(intel.aspectToDegrees("ne"), 45);
    assert.equal(intel.aspectToDegrees("ENE"), 67.5);
    assert.equal(intel.aspectToDegrees("E"), 90);
    assert.equal(intel.aspectToDegrees("SE"), 135);
    assert.equal(intel.aspectToDegrees("s"), 180);
    assert.equal(intel.aspectToDegrees("SW"), 225);
    assert.equal(intel.aspectToDegrees("w"), 270);
    assert.equal(intel.aspectToDegrees("NW"), 315);
    assert.equal(intel.aspectToDegrees("nnw"), 337.5);
  });

  it("normalizes numeric degrees into [0, 360)", () => {
    assert.equal(intel.aspectToDegrees(0), 0);
    assert.equal(intel.aspectToDegrees(360), 0);
    assert.equal(intel.aspectToDegrees(450), 90);
    assert.equal(intel.aspectToDegrees(-90), 270);
    assert.equal(intel.aspectToDegrees(180), 180);
  });

  it("returns null for invalid, empty, or flat values", () => {
    assert.equal(intel.aspectToDegrees(null), null);
    assert.equal(intel.aspectToDegrees(undefined), null);
    assert.equal(intel.aspectToDegrees(""), null);
    assert.equal(intel.aspectToDegrees("flat"), null);
    assert.equal(intel.aspectToDegrees("VAR"), null);
    assert.equal(intel.aspectToDegrees(NaN), null);
    assert.equal(intel.aspectToDegrees(Infinity), null);
  });
});

describe("classifyWindExposure", () => {
  it("returns sheltered when wind is calm or missing direction", () => {
    const calm = intel.classifyWindExposure("E", 270, 8);
    assert.equal(calm.state, "sheltered");
    assert.equal(calm.badge, "Sheltered");
    assert.equal(calm.impact, "neutral");
    assert.equal(calm.diffDeg, 180);

    const noAspect = intel.classifyWindExposure("flat", 270, 35);
    assert.equal(noAspect.state, "sheltered");
    assert.equal(noAspect.diffDeg, null);

    const noWind = intel.classifyWindExposure("N", null, 35);
    assert.equal(noWind.state, "sheltered");
    assert.equal(noWind.diffDeg, null);
  });

  it("classifies leeward wind-loaded slopes with speed-based impact", () => {
    const mod = intel.classifyWindExposure("E", 270, 20);
    assert.equal(mod.state, "wind_loaded");
    assert.equal(mod.label, "Wind-Loaded (Lee)");
    assert.equal(mod.badge, "Loaded");
    assert.equal(mod.impact, "info");
    assert.equal(mod.diffDeg, 180);

    const strong = intel.classifyWindExposure("SE", 270, 35);
    assert.equal(strong.state, "wind_loaded");
    assert.equal(strong.impact, "caution");
    assert.equal(strong.diffDeg, 135);
  });

  it("classifies windward wind-scoured slopes", () => {
    const scoured = intel.classifyWindExposure("WNW", 270, 25);
    assert.equal(scoured.state, "wind_scoured");
    assert.equal(scoured.badge, "Scoured");
    assert.equal(scoured.impact, "warn");
    assert.equal(scoured.diffDeg, 22.5);

    const boundary = intel.classifyWindExposure("NW", 270, 12);
    assert.equal(boundary.state, "wind_scoured");
    assert.equal(boundary.diffDeg, 45);
  });

  it("classifies cross-loaded slopes between 45 and 135 degrees", () => {
    const cross = intel.classifyWindExposure("N", 270, 25);
    assert.equal(cross.state, "cross_loaded");
    assert.equal(cross.badge, "Cross-Wind");
    assert.equal(cross.impact, "neutral");
    assert.equal(cross.diffDeg, 90);
  });
});

describe("classifySurfaceState", () => {
  it("prioritizes bare and thin coverage over snow/weather rules", () => {
    const bare = intel.classifySurfaceState({ baseIn: 2, snow24In: 10, maxTempC: -8 });
    assert.equal(bare.code, "bare");
    assert.equal(bare.tone, "bad");

    const thin = intel.classifySurfaceState({ baseIn: 6, minCoverIn: 8, snow24In: 8, maxTempC: -6 });
    assert.equal(thin.code, "thin");
    assert.equal(thin.tone, "warn");
  });

  it("flags rain crust risk when rainRisk48 is true and snow24In < 2", () => {
    const res = intel.classifySurfaceState({ baseIn: 20, rainRisk48: true, snow24In: 1 });
    assert.equal(res.code, "rain_crust");
    assert.equal(res.tone, "bad");
  });

  it("distinguishes dry powder, fresh snow, and wind-packed powder", () => {
    const dry = intel.classifySurfaceState({ baseIn: 20, snow24In: 6, maxTempC: -6, windSpeedKmh: 10 });
    assert.equal(dry.code, "powder");
    assert.equal(dry.label, "Dry Powder");
    assert.equal(dry.tone, "good");

    const slrDry = intel.classifySurfaceState({ baseIn: 20, snow24In: 5, maxTempC: -1, slr: 15, windSpeedKmh: 5 });
    assert.equal(slrDry.code, "powder");
    assert.equal(slrDry.label, "Dry Powder");

    const fresh = intel.classifySurfaceState({ baseIn: 20, snow24In: 5, maxTempC: -1, slr: 10, windSpeedKmh: 12 });
    assert.equal(fresh.code, "powder");
    assert.equal(fresh.label, "Fresh Snow");

    const windPacked = intel.classifySurfaceState({ baseIn: 20, snow24In: 6, maxTempC: -5, windSpeedKmh: 34 });
    assert.equal(windPacked.code, "wind_packed");
    assert.equal(windPacked.label, "Wind-Packed Powder");
  });

  it("detects fresh_over_crust, corn, slush_melt, crust, and settled default", () => {
    assert.equal(
      intel.classifySurfaceState({ baseIn: 18, snow48In: 3, pastRainEvents: 1 }).code,
      "fresh_over_crust"
    );
    assert.equal(
      intel.classifySurfaceState({ baseIn: 18, minTempC: -3, maxTempC: 3, snow24In: 0 }).code,
      "corn"
    );
    assert.equal(
      intel.classifySurfaceState({ baseIn: 18, minTempC: 1, maxTempC: 4, snow24In: 0 }).code,
      "slush_melt"
    );
    assert.equal(
      intel.classifySurfaceState({ baseIn: 18, pastRainEvents: 2, snow48In: 0.5 }).code,
      "crust"
    );
    assert.equal(
      intel.classifySurfaceState({ baseIn: 18 }).code,
      "settled"
    );
  });
});

describe("computeTourScore", () => {
  it("scores prime deep powder close-to-home tour as Go", () => {
    const res = intel.computeTourScore({
      baseIn: 24,
      snow48In: 10,
      snow24In: 6,
      distanceMi: 12,
      windSpeedKmh: 8,
      surface: { code: "powder" }
    });
    assert.ok(res.score >= 85 && res.score <= 100);
    assert.equal(res.tier, "Go");
    assert.equal(res.tone, "good");
    assert.match(res.reason, /Deep base/);
    assert.match(res.reason, /\+10"\/48h/);
  });

  it("penalizes thin base, rain risk, strong wind, and NWS alerts", () => {
    const res = intel.computeTourScore({
      baseIn: 4,
      snow48In: 0,
      rainRisk48: true,
      windSpeedKmh: 40,
      distanceMi: 50,
      nwsAlertCount: 2
    });
    assert.ok(res.score < 32);
    assert.equal(res.tier, "Skip");
    assert.equal(res.tone, "bad");
    assert.match(res.reason, /Thin base/);
    assert.match(res.reason, /rain risk/);
    assert.match(res.reason, /2 alerts/);
  });

  it("uses neutral base and access scores when null and clamps to [0, 100]", () => {
    const neutral = intel.computeTourScore({});
    assert.equal(neutral.breakdown.base, 15);
    assert.equal(neutral.breakdown.access, 5);
    assert.equal(neutral.score, 35);
    assert.equal(neutral.tier, "Wait");

    const floor = intel.computeTourScore({
      baseIn: 0,
      rainRisk48: true,
      windSpeedKmh: 50,
      distanceMi: 120,
      nwsAlertCount: 3
    });
    assert.equal(floor.score, 0);
    assert.equal(floor.tier, "Skip");

    const ceil = intel.computeTourScore({
      baseIn: 60,
      snow48In: 30,
      snow24In: 15,
      distanceMi: 2,
      surface: { code: "powder" }
    });
    assert.equal(ceil.score, 100);
    assert.equal(ceil.tier, "Go");
  });

  it("awards corn surface bonus and maps distance tiers correctly", () => {
    const corn = intel.computeTourScore({
      baseIn: 12,
      snow48In: 0,
      distanceMi: 25,
      surface: { code: "corn" }
    });
    assert.equal(corn.breakdown.quality, 19);
    assert.equal(corn.breakdown.access, 7);
    assert.equal(corn.tier, "Fair");
  });
});

describe("SNODAS rolling history helpers", () => {
  const T0 = Date.UTC(2026, 0, 10, 12, 0, 0);

  it("deduplicates close small changes, appends meaningful changes, prunes >14d, and caps at 40", () => {
    const h0 = null;
    const h1 = intel.recordSnodasSnapshot(h0, "zoneA", 0.30, T0);
    assert.equal(h1.zoneA.length, 1);

    // Within 6h and < 0.005m change -> skipped
    const h2 = intel.recordSnodasSnapshot(h1, "zoneA", 0.302, T0 + 2 * HOUR_MS);
    assert.equal(h2.zoneA.length, 1);
    // Does not mutate h1
    assert.equal(h1.zoneA.length, 1);

    // Within 6h but >= 0.005m change -> appended
    const h3 = intel.recordSnodasSnapshot(h2, "zoneA", 0.31, T0 + 3 * HOUR_MS);
    assert.equal(h3.zoneA.length, 2);

    // After 6h with identical depth -> appended
    const h4 = intel.recordSnodasSnapshot(h3, "zoneA", 0.31, T0 + 9 * HOUR_MS);
    assert.equal(h4.zoneA.length, 3);

    // Jump 15 days ahead -> old entries pruned
    const h5 = intel.recordSnodasSnapshot(h4, "zoneA", 0.50, T0 + 16 * DAY_MS);
    assert.equal(h5.zoneA.length, 1);
    assert.equal(h5.zoneA[0].depthM, 0.50);

    // Cap at 40 samples within 14d
    let hCap = {};
    for (let i = 0; i < 45; i++) {
      hCap = intel.recordSnodasSnapshot(hCap, "zoneB", 0.2 + i * 0.01, T0 + i * 6 * HOUR_MS);
    }
    assert.equal(hCap.zoneB.length, 40);
    assert.equal(hCap.zoneB[0].ts, T0 + 5 * 6 * HOUR_MS);
  });

  it("ignores invalid depth or missing key without throwing", () => {
    const h = intel.recordSnodasSnapshot(null, "", 0.4, T0);
    assert.deepEqual(h, {});
    const h2 = intel.recordSnodasSnapshot(undefined, "k", NaN, T0);
    assert.deepEqual(h2, {});
    assert.equal(intel.summarizeSnodasHistory(null, "k", T0).trend, "unknown");
    assert.equal(intel.summarizeSnodasHistory({}, "missing", T0).count, 0);
  });

  it("interpolates 48h and 7d deltas and detects building, settling, and steady trends", () => {
    let h = {};
    h = intel.recordSnodasSnapshot(h, "z", 0.20, T0 - 7 * DAY_MS);
    h = intel.recordSnodasSnapshot(h, "z", 0.30, T0 - 60 * HOUR_MS);
    h = intel.recordSnodasSnapshot(h, "z", 0.38, T0 - 36 * HOUR_MS);
    h = intel.recordSnodasSnapshot(h, "z", 0.46, T0);

    // At T0 - 48h (midpoint between -60h and -36h), interpolated depth = 0.34m
    const sum = intel.summarizeSnodasHistory(h, "z", T0);
    assert.equal(sum.count, 4);
    assert.equal(sum.latestM, 0.46);
    assert.equal(sum.delta48M, 0.12);
    assert.equal(sum.delta7dM, 0.26);
    assert.equal(sum.trend, "building");

    let hSettling = {};
    hSettling = intel.recordSnodasSnapshot(hSettling, "z", 0.50, T0 - 48 * HOUR_MS);
    hSettling = intel.recordSnodasSnapshot(hSettling, "z", 0.42, T0);
    assert.equal(intel.summarizeSnodasHistory(hSettling, "z", T0).trend, "settling");

    let hSteady = {};
    hSteady = intel.recordSnodasSnapshot(hSteady, "z", 0.40, T0 - 48 * HOUR_MS);
    hSteady = intel.recordSnodasSnapshot(hSteady, "z", 0.41, T0);
    assert.equal(intel.summarizeSnodasHistory(hSteady, "z", T0).trend, "steady");

    // Insufficient history span -> unknown deltas and trend
    let hShort = {};
    hShort = intel.recordSnodasSnapshot(hShort, "z", 0.40, T0 - 8 * HOUR_MS);
    hShort = intel.recordSnodasSnapshot(hShort, "z", 0.45, T0);
    const shortSum = intel.summarizeSnodasHistory(hShort, "z", T0);
    assert.equal(shortSum.delta48M, null);
    assert.equal(shortSum.delta7dM, null);
    assert.equal(shortSum.trend, "unknown");
  });
});
