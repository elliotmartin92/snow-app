"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const snowMath = require("../js/snow-math.js");

function makeHourlySeries(startDateIso, hoursCount, perHourFn) {
  const startMs = Date.parse(`${startDateIso}T00:00:00Z`);
  const times = [];
  const snowfall = [];
  const temperature_2m = [];
  const precipitation = [];
  const rain = [];
  const precipitation_probability = [];
  const freezing_level_height = [];
  const snow_depth = [];
  const weather_code = [];

  for (let i = 0; i < hoursCount; i++) {
    const t = new Date(startMs + i * 3600_000).toISOString().slice(0, 16);
    const v = perHourFn(i, t);
    times.push(t);
    snowfall.push(v.snowfall ?? 0);
    temperature_2m.push(v.tempC ?? -5);
    precipitation.push(v.precipMm ?? 0);
    rain.push(v.rainMm ?? 0);
    precipitation_probability.push(v.precipProb ?? 20);
    freezing_level_height.push(v.freezeM ?? 500);
    snow_depth.push(v.snowDepthM ?? 0.5);
    weather_code.push(v.code ?? 71);
  }

  return {
    time: times,
    snowfall,
    temperature_2m,
    precipitation,
    rain,
    precipitation_probability,
    freezing_level_height,
    snow_depth,
    weather_code
  };
}

function makeDailySeries(dates, perDayFn) {
  const snowfall_sum = [];
  const precipitation_sum = [];
  const temperature_2m_max = [];
  const temperature_2m_min = [];
  const weather_code = [];
  const precipitation_probability_max = [];
  const wind_speed_10m_max = [];
  const wind_gusts_10m_max = [];
  const sunrise = [];
  const sunset = [];

  dates.forEach((d, idx) => {
    const v = perDayFn(idx, d);
    snowfall_sum.push(v.snowfallCm ?? 0);
    precipitation_sum.push(v.precipMm ?? 0);
    temperature_2m_max.push(v.tMaxC ?? -2);
    temperature_2m_min.push(v.tMinC ?? -10);
    weather_code.push(v.code ?? 73);
    precipitation_probability_max.push(v.precipProb ?? 60);
    wind_speed_10m_max.push(v.windMaxKmh ?? 20);
    wind_gusts_10m_max.push(v.gustMaxKmh ?? 35);
    sunrise.push(`${d}T07:15`);
    sunset.push(`${d}T16:45`);
  });

  return {
    time: dates,
    snowfall_sum,
    precipitation_sum,
    temperature_2m_max,
    temperature_2m_min,
    weather_code,
    precipitation_probability_max,
    wind_speed_10m_max,
    wind_gusts_10m_max,
    sunrise,
    sunset
  };
}

describe("snow-math.js", () => {
  describe("median and minMax", () => {
    it("computes median for odd/even counts and ignores non-finite values", () => {
      assert.equal(snowMath.median([10, 2, 6]), 6);
      assert.equal(snowMath.median([10, 2, 6, 4]), 5);
      assert.equal(snowMath.median([null, 8, NaN, 2, Infinity, undefined]), 5);
      assert.equal(snowMath.median([]), null);
      assert.equal(snowMath.median([null, NaN]), null);
    });

    it("computes minMax and ignores non-finite values", () => {
      assert.deepEqual(snowMath.minMax([5, 1, 9, null, NaN]), { min: 1, max: 9 });
      assert.deepEqual(snowMath.minMax([4]), { min: 4, max: 4 });
      assert.deepEqual(snowMath.minMax([]), { min: null, max: null });
    });
  });

  describe("estimateSlr and adjustedSnowCm", () => {
    it("maps temperature regimes to SLR ratios and quality labels", () => {
      assert.deepEqual(snowMath.estimateSlr(-15), { ratio: 18, label: "Dry powder", tone: "powder" });
      assert.deepEqual(snowMath.estimateSlr(-9), { ratio: 15, label: "Fluffy powder", tone: "powder" });
      assert.deepEqual(snowMath.estimateSlr(-4), { ratio: 12, label: "Light / dry", tone: "good" });
      assert.deepEqual(snowMath.estimateSlr(-1.5), { ratio: 10, label: "Packed / avg", tone: "neutral" });
      assert.deepEqual(snowMath.estimateSlr(0), { ratio: 8, label: "Dense / wet", tone: "wet" });
      assert.deepEqual(snowMath.estimateSlr(2), { ratio: 6, label: "Wet / slush", tone: "wet" });
      assert.deepEqual(snowMath.estimateSlr(NaN), { ratio: 10, label: "Standard", tone: "neutral" });
    });

    it("increases cold fluffy snowfall above Open-Meteo ~7:1 default", () => {
      const cold = snowMath.adjustedSnowCm(7, -14);
      // 7 cm at 7:1 = 10 mm liquid -> at 18:1 = 18 cm
      assert.equal(cold.ratio, 18);
      assert.ok(cold.slrSnowCm > 7);
      assert.ok(Math.abs(cold.slrSnowCm - 18) < 1e-9);
      assert.equal(cold.label, "Dry powder");

      const fluffy = snowMath.adjustedSnowCm(14, -8);
      // 14 cm at 7:1 = 20 mm liquid -> at 15:1 = 30 cm
      assert.equal(fluffy.ratio, 15);
      assert.ok(Math.abs(fluffy.slrSnowCm - 30) < 1e-9);

      const warm = snowMath.adjustedSnowCm(7, 2);
      assert.equal(warm.ratio, 6);
      assert.ok(Math.abs(warm.slrSnowCm - 6) < 1e-9);

      assert.equal(snowMath.adjustedSnowCm(0, -15).slrSnowCm, 0);
      assert.equal(snowMath.adjustedSnowCm(NaN, -15).slrSnowCm, 0);
    });
  });

  describe("classifySnowpackDensity", () => {
    it("computes water% and density kg/m3 and classifies snowpack regimes", () => {
      const fluffy = snowMath.classifySnowpackDensity(1.0, 100);
      assert.equal(fluffy.densityKgM3, 100);
      assert.equal(fluffy.waterPct, 10);
      assert.equal(fluffy.label, "Fluffy / dry");
      assert.equal(fluffy.tone, "powder");

      const dryPack = snowMath.classifySnowpackDensity(0.5, 90);
      assert.equal(dryPack.densityKgM3, 180);
      assert.equal(dryPack.waterPct, 18);
      assert.equal(dryPack.label, "Dry pack");
      assert.equal(dryPack.tone, "good");

      const dense = snowMath.classifySnowpackDensity(1.0, 250);
      assert.equal(dense.densityKgM3, 250);
      assert.equal(dense.waterPct, 25);
      assert.equal(dense.label, "Dense / settled");
      assert.equal(dense.tone, "neutral");

      const wet = snowMath.classifySnowpackDensity(0.5, 200);
      assert.equal(wet.densityKgM3, 400);
      assert.equal(wet.waterPct, 40);
      assert.equal(wet.label, "Wet / crust");
      assert.equal(wet.tone, "wet");
    });

    it("returns null for invalid depth or SWE", () => {
      assert.equal(snowMath.classifySnowpackDensity(0, 50), null);
      assert.equal(snowMath.classifySnowpackDensity(-1, 50), null);
      assert.equal(snowMath.classifySnowpackDensity(1, -5), null);
      assert.equal(snowMath.classifySnowpackDensity(NaN, 50), null);
    });
  });

  describe("isRainRiskDay", () => {
    it("flags rain risk when excess liquid combines with high freeze level or warm temps", () => {
      // Pure snow (7 cm -> 10 mm SWE, 10 mm precip -> 0 mm liquid)
      assert.equal(snowMath.isRainRiskDay(7, 10, 0, 1000, 1500), false);
      // Mixed precip: 3.5 cm snow (5 mm SWE), 8 mm precip -> 3 mm liquid, freeze > elev + 100
      assert.equal(snowMath.isRainRiskDay(3.5, 8, 1.0, 1000, 1200), true);
      // Warm tMax > 1.8 with >= 1.5 mm liquid
      assert.equal(snowMath.isRainRiskDay(0, 2.0, 2.0, 1000, 900), true);
      // Very warm tMax > 3.5 with >= 2.0 mm liquid even if freeze level missing
      assert.equal(snowMath.isRainRiskDay(0, 2.5, 4.0, null, null), true);
      // Cold day with liquid < 1.5 mm
      assert.equal(snowMath.isRainRiskDay(7, 11, -3, 1000, 900), false);
    });
  });

  describe("findCurrentHourIndex", () => {
    it("matches exact hour prefix or falls back to latest prior hour", () => {
      const times = ["2026-01-15T12:00", "2026-01-15T13:00", "2026-01-15T14:00", "2026-01-15T16:00"];
      assert.equal(snowMath.findCurrentHourIndex(times, "2026-01-15T14:23"), 2);
      // Missing 15:00 -> picks 14:00 (last <= target)
      assert.equal(snowMath.findCurrentHourIndex(times, "2026-01-15T15:10"), 2);
      // Target before first entry -> falls back to 0
      assert.equal(snowMath.findCurrentHourIndex(times, "2026-01-15T09:00"), 0);
      assert.equal(snowMath.findCurrentHourIndex([], "2026-01-15T14:00"), 0);
    });
  });

  describe("processOpenMeteo", () => {
    it("extracts hourly48 from current hour, computes SLR, totals, past24Cm, and upcomingQuality", () => {
      const dates = ["2026-01-14", "2026-01-15", "2026-01-16", "2026-01-17"];
      const hourly = makeHourlySeries("2026-01-14", 96, (i) => {
        // Day 0 (2026-01-14): hours 0..23 -> 0.5 cm snow each hour
        // Day 1 (2026-01-15): hours 24..47 -> cold snow (-14C, 1 cm/hr during hours 38..43)
        const isActiveSnow = i >= 38 && i <= 43;
        return {
          snowfall: i < 24 ? 0.5 : (isActiveSnow ? 1.0 : 0),
          tempC: i >= 38 && i <= 43 ? -14 : -4,
          precipMm: isActiveSnow ? 1.43 : (i >= 60 && i <= 62 ? 3.0 : 0),
          rainMm: i >= 60 && i <= 62 ? 3.0 : 0,
          precipProb: isActiveSnow ? 85 : 15,
          freezeM: i >= 48 && i < 72 ? 1500 : 600,
          snowDepthM: 0.4 + i * 0.005,
          code: isActiveSnow ? 73 : 2
        };
      });

      const daily = makeDailySeries(dates, (idx) => {
        if (idx === 0) return { snowfallCm: 12, precipMm: 17, tMaxC: -3, tMinC: -10 };
        if (idx === 1) return { snowfallCm: 7, precipMm: 10, tMaxC: -8, tMinC: -16 };
        if (idx === 2) return { snowfallCm: 0, precipMm: 9, tMaxC: 3.0, tMinC: -1 };
        return { snowfallCm: 3.5, precipMm: 5, tMaxC: -4, tMinC: -12 };
      });

      // Forecast starts at 2026-01-15 (offset = 1 because 4 dates and forecastDays = 3)
      const raw = {
        elevation: 1000,
        utc_offset_seconds: 0,
        current: {
          time: "2026-01-15T14:00", // hour index 38
          temperature_2m: -5,
          snow_depth: 0.59,
          wind_speed_10m: 18,
          wind_gusts_10m: 30,
          wind_direction_10m: 270,
          weather_code: 73
        },
        hourly,
        daily
      };

      const res = snowMath.processOpenMeteo(raw, { forecastDays: 3 });
      assert.equal(res.isEnsemble, false);
      assert.equal(res.days.length, 3);
      assert.equal(res.days[0].date, "2026-01-15");
      assert.equal(res.days[1].date, "2026-01-16");
      assert.equal(res.days[2].date, "2026-01-17");

      // Past 24h ending at hour 38: hours 15..23 (9 * 0.5 = 4.5) + hour 38 (1.0) = 5.5 cm
      assert.ok(Math.abs(res.past24Cm - 5.5) < 1e-9);

      // Day 0 had active snow at -14C -> SLR 18:1 -> 7 cm becomes 18 cm
      assert.equal(res.days[0].slrRatio, 18);
      assert.ok(Math.abs(res.days[0].slrSnowCm - 18) < 1e-9);
      assert.equal(res.days[0].rainRisk, false);

      // Day 1 had 9 mm liquid rain and freezeM 1500 > 1000+100 and tMaxC 3.0 -> rainRisk true
      assert.equal(res.days[1].rainRisk, true);
      assert.equal(res.rainRiskDays, 1);

      // hourly48 starts at curIdx (38 -> 2026-01-15T14:00) and includes 48 hours
      assert.equal(res.hourly48.length, 48);
      assert.equal(res.hourly48[0].time, "2026-01-15T14:00");
      assert.equal(res.hourly48[0].snowfallCm, 1.0);
      assert.equal(res.hourly48[0].tempC, -14);
      assert.equal(res.hourly48[0].precipMm, 1.43);
      assert.equal(res.hourly48[0].rainMm, 0);
      assert.equal(res.hourly48[0].freezeM, 600);
      assert.equal(res.hourly48[22].rainMm, 3.0); // hour 60 (38 + 22)

      // upcomingQuality is computed from active snow hours in hourly48 (all at -14C -> Dry powder 18:1)
      assert.deepEqual(res.upcomingQuality, { ratio: 18, label: "Dry powder", tone: "powder" });

      assert.equal(res.snow48Cm, 7);
      assert.equal(res.totalSnow10Cm, 10.5);
      assert.equal(res.peakDay.date, "2026-01-15");
    });
  });

  describe("processEnsembleBatch", () => {
    it("computes median and min/max spread across GFS/ECMWF/ICON/GEM and sets isEnsemble: true", () => {
      const dates = ["2026-01-15", "2026-01-16"];
      const modelSpecs = {
        gfs_seamless: { sf: [4, 2], sd: 0.4, temp: -10, precip: [6, 3], freeze: 600 },
        ecmwf_ifs025: { sf: [10, 6], sd: 0.8, temp: -12, precip: [14, 9], freeze: 500 },
        icon_seamless: { sf: [6, 4], sd: 0.5, temp: -8, precip: [9, 6], freeze: 700 },
        gem_seamless: { sf: [14, 8], sd: 1.0, temp: -14, precip: [20, 12], freeze: 400 }
      };

      const times = [];
      for (let i = 0; i < 48; i++) {
        times.push(new Date(Date.parse("2026-01-15T00:00:00Z") + i * 3600_000).toISOString().slice(0, 16));
      }

      const hourly = { time: times };
      const daily = { time: dates };

      for (const [m, spec] of Object.entries(modelSpecs)) {
        hourly[`snowfall_${m}`] = times.map((_, i) => (i === 12 ? spec.sf[0] : i === 36 ? spec.sf[1] : 0));
        hourly[`temperature_2m_${m}`] = times.map(() => spec.temp);
        hourly[`precipitation_${m}`] = times.map((_, i) => (i === 12 ? spec.precip[0] : i === 36 ? spec.precip[1] : 0));
        hourly[`rain_${m}`] = times.map(() => 0);
        hourly[`precipitation_probability_${m}`] = times.map(() => 70);
        hourly[`freezing_level_height_${m}`] = times.map(() => spec.freeze);
        hourly[`snow_depth_${m}`] = times.map(() => spec.sd);
        hourly[`weather_code_${m}`] = times.map(() => 73);

        daily[`snowfall_sum_${m}`] = spec.sf;
        daily[`precipitation_sum_${m}`] = spec.precip;
        daily[`temperature_2m_max_${m}`] = [spec.temp + 2, spec.temp + 2];
        daily[`temperature_2m_min_${m}`] = [spec.temp - 4, spec.temp - 4];
        daily[`weather_code_${m}`] = [73, 71];
        daily[`precipitation_probability_max_${m}`] = [80, 60];
        daily[`wind_speed_10m_max_${m}`] = [20, 15];
        daily[`wind_gusts_10m_max_${m}`] = [35, 25];
      }

      const raw = {
        elevation: 1200,
        utc_offset_seconds: 0,
        current: { time: "2026-01-15T12:00", temperature_2m: -10 },
        hourly,
        daily
      };

      const res = snowMath.processEnsembleBatch(raw, snowMath.ENSEMBLE_MODELS, { forecastDays: 2 });
      assert.equal(res.isEnsemble, true);
      assert.deepEqual(res.ensembleModels, ["gfs_seamless", "ecmwf_ifs025", "icon_seamless", "gem_seamless"]);

      // Day 0 snowfall values: [4, 6, 10, 14] -> median = 8, min = 4, max = 14
      assert.equal(res.days[0].snowfallCm, 8);
      assert.equal(res.days[0].snowfallMinCm, 4);
      assert.equal(res.days[0].snowfallMaxCm, 14);

      // Day 1 snowfall values: [2, 4, 6, 8] -> median = 5, min = 2, max = 8
      assert.equal(res.days[1].snowfallCm, 5);
      assert.equal(res.days[1].snowfallMinCm, 2);
      assert.equal(res.days[1].snowfallMaxCm, 8);

      // 48h / 2-day totals across models: [6, 10, 16, 22] -> median = 13, min = 6, max = 22
      assert.equal(res.snow48Cm, 13);
      assert.equal(res.snow48MinCm, 6);
      assert.equal(res.snow48MaxCm, 22);
      assert.equal(res.totalSnow10Cm, 13);
      assert.equal(res.totalSnow10MinCm, 6);
      assert.equal(res.totalSnow10MaxCm, 22);

      // End depth values: [0.4, 0.5, 0.8, 1.0] -> median = 0.65, min = 0.4, max = 1.0
      assert.ok(Math.abs(res.endDepthM - 0.65) < 1e-9);
      assert.equal(res.endDepthMinM, 0.4);
      assert.equal(res.endDepthMaxM, 1.0);
      assert.ok(Math.abs(res.current.snowDepthM - 0.65) < 1e-9);

      // hourly48[0] corresponds to 12:00 (snowfall values [4, 6, 10, 14] -> median 8)
      assert.equal(res.hourly48[0].time, "2026-01-15T12:00");
      assert.equal(res.hourly48[0].snowfallCm, 8);
      assert.equal(res.hourly48[0].tempC, -11); // median of [-14, -12, -10, -8]
    });

    it("falls back to processOpenMeteo when members list is empty", () => {
      const raw = {
        elevation: 800,
        utc_offset_seconds: 0,
        current: { time: "2026-01-15T06:00", temperature_2m: -5 },
        hourly: makeHourlySeries("2026-01-15", 24, () => ({ snowfall: 0.5, snowDepthM: 0.3 })),
        daily: makeDailySeries(["2026-01-15"], () => ({ snowfallCm: 12, precipMm: 15 }))
      };
      const res = snowMath.processEnsembleBatch(raw, [], { forecastDays: 1 });
      assert.equal(res.isEnsemble, false);
      assert.equal(res.days[0].snowfallCm, 12);
    });
  });

  describe("parseModelComparison", () => {
    it("matches the current hour instead of index 0 (midnight) and handles null fallbacks", () => {
      const times = [];
      for (let i = 0; i < 48; i++) {
        times.push(new Date(Date.parse("2026-01-15T00:00:00Z") + i * 3600_000).toISOString().slice(0, 16));
      }

      const makeDepths = (at0, at14) => times.map((_, i) => (i === 0 ? at0 : i === 14 ? at14 : 0.5));
      const gfsDepths = makeDepths(0.1, 0.85);
      // ECMWF has null at curIdx (14), valid value at 13 -> searches backward first
      const ecmwfDepths = times.map((_, i) => (i === 0 ? 0.2 : i === 13 ? 0.92 : i === 14 ? null : 0.5));
      // ICON has nulls up through 15, valid at 16 -> searches forward
      const iconDepths = times.map((_, i) => (i <= 15 ? null : i === 16 ? 0.77 : 0.8));
      // GEM normal
      const gemDepths = makeDepths(0.15, 1.05);

      const json = {
        utc_offset_seconds: 0,
        hourly: {
          time: times,
          snow_depth_gfs_seamless: gfsDepths,
          snow_depth_ecmwf_ifs025: ecmwfDepths,
          snow_depth_icon_seamless: iconDepths,
          snow_depth_gem_seamless: gemDepths,
          snowfall_gfs_seamless: times.map((_, i) => (i < 24 ? 1 : 0.5)),
          snowfall_ecmwf_ifs025: times.map((_, i) => (i < 24 ? 2 : 0)),
          snowfall_icon_seamless: times.map(() => 0),
          snowfall_gem_seamless: times.map(() => 1)
        }
      };

      const rows = snowMath.parseModelComparison(json, snowMath.ENSEMBLE_MODELS, "2026-01-15T14:00", 2);
      assert.equal(rows.length, 4);

      const byModel = Object.fromEntries(rows.map(r => [r.model, r]));
      assert.equal(byModel.gfs_seamless.currentHourIdx, 14);
      // Must be 0.85 (hour 14), NOT 0.1 (midnight index 0)
      assert.equal(byModel.gfs_seamless.currentDepthM, 0.85);
      assert.equal(byModel.gfs_seamless.totalSnowCm, 36);
      assert.deepEqual(byModel.gfs_seamless.daily, [24, 12]);

      assert.equal(byModel.ecmwf_ifs025.currentDepthM, 0.92);
      assert.deepEqual(byModel.ecmwf_ifs025.daily, [48, 0]);

      assert.equal(byModel.icon_seamless.currentDepthM, 0.77);
      assert.equal(byModel.gem_seamless.currentDepthM, 1.05);
    });
  });

  describe("weightedSnowTemp and computeUpcomingQuality", () => {
    it("weights temperature by snowfall amount and ignores dry/trace hours", () => {
      const hours = [
        { snowfallCm: 0.0, tempC: 5 },
        { snowfallCm: 0.04, tempC: 4 },
        { snowfallCm: 0.5, tempC: 0 },
        { snowfallCm: 4.5, tempC: -10 }
      ];
      // Weighted: (0.5*0 + 4.5*-10) / 5.0 = -9.0°C (Fluffy powder, 15:1)
      const wt = snowMath.weightedSnowTemp(hours);
      assert.ok(Math.abs(wt - (-9.0)) < 1e-9);
      const uq = snowMath.computeUpcomingQuality(hours, []);
      assert.equal(uq.window, "48h");
      assert.equal(uq.quality.ratio, 15);
      assert.equal(uq.quality.label, "Fluffy powder");
    });

    it("falls back to later 10d snowfall days when next 48h is dry, and returns null if no snow", () => {
      const dryHours = [
        { snowfallCm: 0, tempC: 3 },
        { snowfallCm: 0.02, tempC: 2 }
      ];
      const daysWithLaterSnow = [
        { snowfallCm: 0, snowTempC: null },
        { snowfallCm: 1.0, snowTempC: -1 },
        { snowfallCm: 9.0, snowTempC: -11 }
      ];
      const uqLater = snowMath.computeUpcomingQuality(dryHours, daysWithLaterSnow);
      assert.equal(uqLater.window, "10d");
      // Weighted: (1*-1 + 9*-11) / 10 = -10.0°C (Fluffy powder, 15:1)
      assert.ok(Math.abs(uqLater.tempC - (-10.0)) < 1e-9);
      assert.equal(uqLater.quality.ratio, 15);

      const uqNone = snowMath.computeUpcomingQuality(dryHours, [{ snowfallCm: 0, snowTempC: null }]);
      assert.equal(uqNone.quality, null);
      assert.equal(uqNone.window, null);
    });

    it("does not fall back to warm current air temp in processOpenMeteo", () => {
      const dates = ["2026-01-15", "2026-01-16", "2026-01-17", "2026-01-18"];
      const raw = {
        elevation: 400,
        utc_offset_seconds: 0,
        current: { time: "2026-01-15T12:00", temperature_2m: 4, snow_depth: 0.2, weather_code: 3 },
        hourly: makeHourlySeries("2026-01-15", 96, (i) => {
          // Only day 4 (hours 72-75, past the 48h window starting at hour 12) has snow, and it's cold (-13°C)
          if (i >= 72 && i < 76) return { snowfall: 2.0, tempC: -13, snowDepthM: 0.3 };
          return { snowfall: 0, tempC: 4, snowDepthM: 0.2 };
        }),
        daily: makeDailySeries(dates, (idx) => ({
          snowfallCm: idx === 3 ? 8 : 0,
          tMaxC: idx === 3 ? -5 : 5,
          tMinC: idx === 3 ? -14 : 0
        }))
      };
      const out = snowMath.processOpenMeteo(raw);
      assert.equal(out.upcomingQualityWindow, "10d");
      assert.equal(out.upcomingQuality.ratio, 18);
      assert.equal(out.upcomingQuality.label, "Dry powder");
      assert.ok(Math.abs(out.upcomingQualityTempC - (-13)) < 1e-9);
    });
  });

  describe("filterSnowDepthSeams and resolveProjectedBaseM", () => {
    it("removes cold model-handoff drop seams like Lab Hollow HRRR->GFS while preserving normal settling", () => {
      // Mirrors Lab Hollow: 0.34m -> 0.32m gentle settling, then 0.32m -> 0.24m -> 0.15m seam at -6C
      const hourly = {
        snow_depth: [0.34, 0.33, 0.32, 0.293, 0.267, 0.24, 0.21, 0.18, 0.15, 0.145],
        temperature_2m: [-2, -4, -6.3, -6.4, -6.5, -6.6, -5.8, -5.0, -4.1, -3.5],
        snowfall: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        rain: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      };
      const res = snowMath.filterSnowDepthSeams(hourly, 0);
      assert.equal(res.startDepthM, 0.34);
      assert.ok(res.seamCount >= 6, `expected seam steps filtered, got ${res.seamCount}`);
      // Gentle settling kept (-0.02m) and final gentle step kept (-0.005m), cliff removed
      const endDepth = res.depthsM[res.depthsM.length - 1];
      assert.ok(endDepth > 0.30, `expected smooth end depth > 0.30m, got ${endDepth}`);
      assert.ok(Math.abs(endDepth - 0.315) < 1e-6);
      assert.ok(Math.abs(res.deltasFromStartM[res.deltasFromStartM.length - 1] - (-0.025)) < 1e-6);
    });

    it("removes near-freezing HRRR->GFS handoff cliffs (-0.8C to -0.3C) and extreme barely-above-freezing dry drops", () => {
      // Mirrors Lab Hollow 2026-12-31 10:00..15:00 best_match/GFS seam: -19cm in 4h at -0.8C..-0.3C, zero rain
      const labHollow = {
        snow_depth: [0.34, 0.33, 0.33, 0.29, 0.24, 0.19, 0.14, 0.14],
        temperature_2m: [-2.1, -2.5, -4.4, -0.8, -0.4, -0.3, -0.3, -0.5],
        snowfall: [0, 0, 0, 0, 0, 0, 0, 0],
        rain: [0, 0, 0, 0, 0, 0, 0, 0]
      };
      const res = snowMath.filterSnowDepthSeams(labHollow, 0);
      assert.equal(res.seamCount, 4);
      assert.ok(Math.abs(res.depthsM[res.depthsM.length - 1] - 0.33) < 1e-9);
      assert.ok(Math.abs(res.deltasFromStartM[res.deltasFromStartM.length - 1] - (-0.01)) < 1e-9);

      // Extreme dry drop (>2.5 cm/hr) at +1.0C with no rain is still filtered
      const barelyAbove = {
        snow_depth: [0.30, 0.26, 0.25],
        temperature_2m: [0.5, 1.0, 1.0],
        snowfall: [0, 0, 0],
        rain: [0, 0, 0]
      };
      const res2 = snowMath.filterSnowDepthSeams(barelyAbove, 0);
      assert.equal(res2.seamCount, 1);
      assert.ok(Math.abs(res2.depthsM[2] - 0.29) < 1e-9);

      // Moderate melt (<=2.5 cm/hr) slightly above freezing (+1.0C) is preserved
      const modestMelt = {
        snow_depth: [0.30, 0.28, 0.26],
        temperature_2m: [1.0, 1.0, 1.0],
        snowfall: [0, 0, 0],
        rain: [0, 0, 0]
      };
      const res3 = snowMath.filterSnowDepthSeams(modestMelt, 0);
      assert.equal(res3.seamCount, 0);
      assert.equal(res3.depthsM[2], 0.26);
    });

    it("preserves real warm melt and rain-on-snow drops", () => {
      const warmHourly = {
        snow_depth: [0.30, 0.26, 0.22],
        temperature_2m: [4, 5, 6],
        snowfall: [0, 0, 0],
        rain: [0, 0, 0]
      };
      const warmRes = snowMath.filterSnowDepthSeams(warmHourly, 0);
      assert.equal(warmRes.seamCount, 0);
      assert.equal(warmRes.depthsM[2], 0.22);

      const rainHourly = {
        snow_depth: [0.30, 0.25],
        temperature_2m: [-1.5, -1.5],
        snowfall: [0, 0],
        rain: [0, 2.0]
      };
      const rainRes = snowMath.filterSnowDepthSeams(rainHourly, 0);
      assert.equal(rainRes.seamCount, 0);
      assert.equal(rainRes.depthsM[1], 0.25);
    });

    it("filters dry upward spike seams but keeps real snowfall increases", () => {
      const hourly = {
        snow_depth: [0.10, 0.15, 0.19],
        temperature_2m: [-5, -5, -5],
        snowfall: [0, 0, 3.5],
        rain: [0, 0, 0]
      };
      const res = snowMath.filterSnowDepthSeams(hourly, 0);
      assert.equal(res.seamCount, 1);
      // Dry +0.05m jump removed; real +0.04m snow increase kept -> 0.14m
      assert.ok(Math.abs(res.depthsM[2] - 0.14) < 1e-9);
    });

    it("anchors projected base at SNODAS, clamps at 0, and falls back when SNODAS is missing", () => {
      assert.ok(Math.abs(snowMath.resolveProjectedBaseM(0.21, -0.025, 0.315) - 0.185) < 1e-9);
      assert.equal(snowMath.resolveProjectedBaseM(0.05, -0.10, 0.02), 0);
      assert.equal(snowMath.resolveProjectedBaseM(null, -0.025, 0.315), 0.315);
      assert.equal(snowMath.resolveProjectedBaseM(undefined, null, 0.25), 0.25);
      assert.equal(snowMath.resolveProjectedBaseM(null, null, null), null);
    });
  });

  describe("hourly wind & daily breakdown helpers", () => {
    it("computes circularMeanDeg accurately across the 0/360 north wraparound", () => {
      const northAvg = snowMath.circularMeanDeg([350, 10]);
      assert.ok(northAvg < 1e-6 || Math.abs(northAvg - 360) < 1e-6, `expected ~0 deg, got ${northAvg}`);
      const westAvg = snowMath.circularMeanDeg([260, 280]);
      assert.ok(Math.abs(westAvg - 270) < 1e-6, `expected ~270 deg, got ${westAvg}`);
      assert.equal(snowMath.circularMeanDeg([null, NaN]), null);
      assert.equal(snowMath.circularMeanDeg([0, 180]), null);
    });

    it("renders rotated inline wind direction SVG arrows and omits invalid bearings", () => {
      const svg = snowMath.windDirArrowSvg(270, { size: 12, color: "#7ec8f2" });
      assert.ok(svg.startsWith("<svg "));
      assert.ok(svg.includes('rotate(90.0 12 12)')); // wind from W (270) blows E (90)
      assert.ok(svg.includes('aria-hidden="true"'));
      assert.equal(snowMath.windDirArrowSvg(null), "");
      assert.equal(snowMath.windDirArrowSvg(NaN), "");
    });

    it("extracts per-day hourly wind speed, gust, direction, and temp in processOpenMeteo and ensemble", () => {
      const hourly = makeHourlySeries("2026-01-15", 48, (i) => ({
        tempC: i < 24 ? -6 : -2,
        snowfall: i === 6 ? 1.5 : 0
      }));
      hourly.wind_speed_10m = hourly.time.map((_, i) => (i < 24 ? 15 + (i % 5) : 10));
      hourly.wind_gusts_10m = hourly.time.map((_, i) => (i < 24 ? 30 + (i % 5) : 20));
      hourly.wind_direction_10m = hourly.time.map((_, i) => (i < 24 ? 290 : 350));

      const raw = {
        elevation: 600,
        utc_offset_seconds: 0,
        current: { time: "2026-01-15T06:00", temperature_2m: -6 },
        hourly,
        daily: makeDailySeries(["2026-01-15", "2026-01-16"], () => ({ snowfallCm: 1.5 }))
      };
      const single = snowMath.processOpenMeteo(raw, { forecastDays: 2 });
      assert.equal(single.days[0].hourly.length, 24);
      assert.equal(single.days[0].hourly[0].tempC, -6);
      assert.equal(single.days[0].hourly[0].windKmh, 15);
      assert.equal(single.days[0].hourly[0].gustKmh, 30);
      assert.equal(single.days[0].hourly[0].windDirDeg, 290);
      assert.equal(single.days[1].hourly[0].windDirDeg, 350);

      // Build minimal 2-model ensemble payload with 350 and 10 deg wind directions
      const ensHourly = { time: hourly.time };
      const ensDaily = { time: ["2026-01-15", "2026-01-16"] };
      [["gfs_seamless", 350, 12, 24], ["ecmwf_ifs025", 10, 18, 36]].forEach(([m, wd, ws, wg]) => {
        ensHourly[`snowfall_${m}`] = hourly.snowfall;
        ensHourly[`temperature_2m_${m}`] = hourly.temperature_2m;
        ensHourly[`precipitation_${m}`] = hourly.precipitation;
        ensHourly[`rain_${m}`] = hourly.rain;
        ensHourly[`precipitation_probability_${m}`] = hourly.precipitation_probability;
        ensHourly[`freezing_level_height_${m}`] = hourly.freezing_level_height;
        ensHourly[`snow_depth_${m}`] = hourly.snow_depth;
        ensHourly[`weather_code_${m}`] = hourly.weather_code;
        ensHourly[`wind_speed_10m_${m}`] = hourly.time.map(() => ws);
        ensHourly[`wind_gusts_10m_${m}`] = hourly.time.map(() => wg);
        ensHourly[`wind_direction_10m_${m}`] = hourly.time.map(() => wd);
        ensDaily[`snowfall_sum_${m}`] = [1.5, 0];
        ensDaily[`precipitation_sum_${m}`] = [2, 0];
        ensDaily[`temperature_2m_max_${m}`] = [-2, 0];
        ensDaily[`temperature_2m_min_${m}`] = [-10, -6];
        ensDaily[`weather_code_${m}`] = [73, 2];
        ensDaily[`precipitation_probability_max_${m}`] = [60, 20];
        ensDaily[`wind_speed_10m_max_${m}`] = [ws, ws];
        ensDaily[`wind_gusts_10m_max_${m}`] = [wg, wg];
      });
      const ens = snowMath.processEnsembleBatch({
        elevation: 600,
        utc_offset_seconds: 0,
        current: { time: "2026-01-15T06:00", temperature_2m: -6 },
        hourly: ensHourly,
        daily: ensDaily
      }, ["gfs_seamless", "ecmwf_ifs025"], { forecastDays: 2 });
      assert.equal(ens.days[0].hourly.length, 24);
      assert.equal(ens.days[0].hourly[0].windKmh, 15);
      assert.equal(ens.days[0].hourly[0].gustKmh, 30);
      assert.ok(ens.days[0].hourly[0].windDirDeg < 1e-6 || Math.abs(ens.days[0].hourly[0].windDirDeg - 360) < 1e-6);
    });
  });

  describe("shortwaveMj and parseAspectHistory", () => {
    it("extracts shortwaveMj in processOpenMeteo and takes median in processEnsembleBatch", () => {
      const dates = ["2026-01-15", "2026-01-16"];
      const daily = makeDailySeries(dates, () => ({ snowfallCm: 2 }));
      daily.shortwave_radiation_sum = [6.4, null];
      const raw = {
        elevation: 600,
        utc_offset_seconds: 0,
        current: { time: "2026-01-15T12:00", temperature_2m: -3 },
        hourly: makeHourlySeries("2026-01-15", 48, () => ({ tempC: -3 })),
        daily
      };
      const single = snowMath.processOpenMeteo(raw, { forecastDays: 2 });
      assert.equal(single.days[0].shortwaveMj, 6.4);
      assert.equal(single.days[1].shortwaveMj, null);

      const ensHourly = { time: raw.hourly.time };
      const ensDaily = { time: dates };
      const modelSpecs = [
        ["gfs_seamless", [4.0, 10.0]],
        ["ecmwf_ifs025", [8.0, null]],
        ["icon_seamless", [6.0, 14.0]],
        ["gem_seamless", [12.0, 12.0]]
      ];
      for (const [m, sw] of modelSpecs) {
        ensHourly[`snowfall_${m}`] = raw.hourly.snowfall;
        ensHourly[`temperature_2m_${m}`] = raw.hourly.temperature_2m;
        ensHourly[`precipitation_${m}`] = raw.hourly.precipitation;
        ensHourly[`rain_${m}`] = raw.hourly.rain;
        ensHourly[`precipitation_probability_${m}`] = raw.hourly.precipitation_probability;
        ensHourly[`freezing_level_height_${m}`] = raw.hourly.freezing_level_height;
        ensHourly[`snow_depth_${m}`] = raw.hourly.snow_depth;
        ensHourly[`weather_code_${m}`] = raw.hourly.weather_code;
        ensDaily[`snowfall_sum_${m}`] = [2, 0];
        ensDaily[`precipitation_sum_${m}`] = [3, 0];
        ensDaily[`temperature_2m_max_${m}`] = [-1, 1];
        ensDaily[`temperature_2m_min_${m}`] = [-8, -5];
        ensDaily[`weather_code_${m}`] = [73, 2];
        ensDaily[`precipitation_probability_max_${m}`] = [60, 20];
        ensDaily[`wind_speed_10m_max_${m}`] = [15, 10];
        ensDaily[`wind_gusts_10m_max_${m}`] = [25, 18];
        ensDaily[`shortwave_radiation_sum_${m}`] = sw;
      }
      const ens = snowMath.processEnsembleBatch({
        elevation: 600,
        utc_offset_seconds: 0,
        current: { time: "2026-01-15T12:00", temperature_2m: -3 },
        hourly: ensHourly,
        daily: ensDaily
      }, snowMath.ENSEMBLE_MODELS, { forecastDays: 2 });
      // [4, 6, 8, 12] -> median 7.0; [10, 12, 14] -> median 12.0
      assert.equal(ens.days[0].shortwaveMj, 7);
      assert.equal(ens.days[1].shortwaveMj, 12);
    });

    it("parseAspectHistory excludes today, caps at maxDays, rounds values, and handles missing/malformed inputs", () => {
      assert.deepEqual(snowMath.parseAspectHistory(null), []);
      assert.deepEqual(snowMath.parseAspectHistory({}), []);
      assert.deepEqual(snowMath.parseAspectHistory({ daily: { time: [] } }), []);

      const dates = [];
      for (let i = 16; i >= 0; i--) {
        dates.push(new Date(Date.parse("2026-02-20T00:00:00Z") - i * 86400_000).toISOString().slice(0, 10));
      }
      // 17 dates: 2026-02-04 .. 2026-02-20 (today)
      const payload = {
        current: { time: "2026-02-20T09:15" },
        daily: {
          time: dates,
          temperature_2m_max: dates.map((_, i) => (i === 5 ? null : 1.234 + i * 0.1)),
          temperature_2m_min: dates.map((_, i) => (i === 6 ? NaN : -5.678)),
          snowfall_sum: dates.map((_, i) => (i === 10 ? 3.4567 : 0)),
          precipitation_sum: dates.map((_, i) => (i === 10 ? 5.129 : 0.25)),
          shortwave_radiation_sum: dates.map((_, i) => (i === 15 ? 9.8765 : null))
        }
      };
      const parsed = snowMath.parseAspectHistory(payload, { maxDays: 14 });
      assert.equal(parsed.length, 14);
      // Oldest 2 days dropped (2026-02-04, 2026-02-05) and today (2026-02-20) excluded
      assert.equal(parsed[0].date, "2026-02-06");
      assert.equal(parsed[13].date, "2026-02-19");
      // Index 5 (2026-02-09) has null tMaxC, index 6 (2026-02-10) has null tMinC
      assert.equal(parsed[3].tMaxC, null);
      assert.equal(parsed[4].tMinC, null);
      // Index 10 (2026-02-14) rounded values
      assert.equal(parsed[8].snowfallCm, 3.46);
      assert.equal(parsed[8].precipMm, 5.13);
      assert.equal(parsed[8].tMaxC, 2.2);
      assert.equal(parsed[8].tMinC, -5.7);
      // Index 15 (2026-02-19) shortwave rounded
      assert.equal(parsed[13].shortwaveMj, 9.88);

      // Without current.time, drops the final entry when length >= 2
      const noCur = snowMath.parseAspectHistory({
        daily: {
          time: ["2026-02-18", "2026-02-19", "2026-02-20"],
          temperature_2m_max: [2, 3, 4],
          temperature_2m_min: [-4, -3, -2],
          snowfall_sum: [0, 1, 0],
          precipitation_sum: [0, 1.5, 0],
          shortwave_radiation_sum: [5.5, 6.6, 7.7]
        }
      });
      assert.equal(noCur.length, 2);
      assert.deepEqual(noCur.map(x => x.date), ["2026-02-18", "2026-02-19"]);
    });
  });
});
