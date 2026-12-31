"use strict";

/**
 * Tier 1 Hourly 1D Snowpack Mass/Energy-Balance Challenger Model
 * (Experimental — lives strictly inside experiments/snodas-eval/ with zero app risk.)
 *
 * Initialized directly from NOAA SNODAS (depthM, sweMm) so bulk density is anchored
 * to real snowpack water equivalent rather than coarse global NWP snow_depth.
 *
 * Driven purely by atmospheric hourly forcing (eliminates HRRR→GFS snow_depth seams!):
 *   - Wet-bulb temperature (Stull 2011) from T_air and RH%
 *   - Elevation lapse-rate adjustment (-6.0°C/km) when siteElevM differs from gridElevM
 *   - Rain/snow partitioning via Jennings et al. (2018)-style logistic curve on wet-bulb T
 *   - New-snow density from air temp + wind speed (Hedstrom & Pomeroy / Kuchera-inspired)
 *   - Enhanced degree-day + shortwave radiation melt with decaying albedo (0.85 → 0.50)
 *   - Rain-on-snow sensible/latent heat melt (USACE / Hock 1999)
 *   - Cold-content / capillary liquid-water refreeze buffer (~4% of SWE)
 *   - Destructive + overburden viscous settling / metamorphism toward equilibrium density
 */

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Stull (2011) wet-bulb temperature approximation (°C) from air temp (°C) and RH (%).
 */
function wetBulbC(tC, rhPct) {
  const rh = clamp(Number.isFinite(rhPct) ? rhPct : 75, 5, 100);
  const t = Number.isFinite(tC) ? tC : 0;
  return (
    t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
    Math.atan(t + rh) -
    Math.atan(rh - 1.676331) +
    0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) -
    4.686035
  );
}

/**
 * Fraction of precipitation falling as snow (0..1) using logistic function on wet-bulb T.
 * Midpoint ~0.5°C wet-bulb, steep transition ±1.5°C.
 */
function snowFraction(tWbC) {
  return 1 / (1 + Math.exp((tWbC - 0.5) / 0.65));
}

/**
 * New-snow bulk density (kg/m³) from air temperature (°C) and 10m wind speed (km/h).
 * Cold calm snow ~65 kg/m³ (~15:1); warm windy snow ~150-210 kg/m³ (~5-7:1).
 */
function freshSnowDensityKgM3(tC, windKmh) {
  const wMs = Number.isFinite(windKmh) ? windKmh / 3.6 : 2.5;
  // Base temp curve anchored near 70 kg/m³ at -10°C, 110 at -2°C, 165 at +1°C
  let rho = 67.9 + 51.3 * Math.exp(clamp(tC, -25, 3) / 2.6);
  // Wind-packing / riming bump
  rho += clamp(wMs - 2, 0, 12) * 4.2;
  return clamp(rho, 55, 220);
}

/**
 * Simulate hourly snowpack evolution starting at curIdx.
 * Returns { hours: [{ time, utcDate, is06Z, depthM, sweMm, densityKgM3, albedo, meltMm, snowSweMm, rainMm }],
 *           byDayEnd: { [YYYY-MM-DD]: hourObj }, by06Utc: { [YYYY-MM-DD]: hourObj } }
 */
function simulateSnowpackHourly({
  hourly,
  curIdx = 0,
  snodasDepthM,
  snodasSweMm = null,
  gridElevM = null,
  siteElevM = null,
  utcOffsetSec = -18000,
  meltFactorTDay = 2.1,      // mm SWE / °C / day (winter NY/VT mixed forest/open calibration)
  radMeltFactor = 0.0016,    // mm SWE / (W/m² absorbed) / hr
  rainMeltCoeff = 0.0125     // mm SWE / (mm rain · °C)
}) {
  if (!Number.isFinite(snodasDepthM) || snodasDepthM < 0) return null;
  const times = Array.isArray(hourly?.time) ? hourly.time : [];
  if (!times.length || curIdx >= times.length) return null;

  // Initial snowpack state anchored to SNODAS depth & SWE
  let depthM = snodasDepthM;
  let sweMm = (Number.isFinite(snodasSweMm) && snodasSweMm >= 0 && snodasDepthM > 0)
    ? snodasSweMm
    : snodasDepthM * 220;
  if (depthM === 0) sweMm = 0;

  let densityKgM3 = (depthM > 0 && sweMm > 0) ? clamp(sweMm / depthM, 75, 520) : 220;
  let albedo = depthM > 0 ? 0.68 : 0.25;
  let liquidWaterMm = 0;      // retained liquid water in pack (capillary)
  let coldDeficitMm = 0;      // thermal cold content expressed in mm melt-equivalent

  // Lapse-rate offset (moist/standard ~ -6.0°C/km)
  const elevDeltaM = (Number.isFinite(siteElevM) && Number.isFinite(gridElevM))
    ? (siteElevM - gridElevM)
    : 0;
  const tempOffsetC = elevDeltaM * -0.006;

  const hours = [];
  const byDayEnd = {};
  const by06Utc = {};

  for (let i = curIdx; i < times.length; i++) {
    const localIso = times[i];
    if (typeof localIso !== "string" || localIso.length < 13) continue;

    const rawT = hourly.temperature_2m?.[i];
    const rawRh = hourly.relative_humidity_2m?.[i];
    const rawPrecip = hourly.precipitation?.[i];
    const rawSw = hourly.shortwave_radiation?.[i];
    const rawWind = hourly.wind_speed_10m?.[i];

    // Stop if core forcing drops off (e.g. ICON past Day 7)
    if (!Number.isFinite(rawT) || !Number.isFinite(rawPrecip)) break;

    const tC = rawT + tempOffsetC;
    const tWbC = wetBulbC(tC, rawRh);
    const precipMm = Math.max(0, rawPrecip);
    const swWm2 = Number.isFinite(rawSw) ? Math.max(0, rawSw) : 0;
    const windKmh = Number.isFinite(rawWind) ? Math.max(0, rawWind) : 10;

    // 1. Partition precipitation via wet-bulb temperature
    const fSnow = snowFraction(tWbC);
    const snowSweMm = precipMm * fSnow;
    const rainMm = precipMm * (1 - fSnow);

    // 2. Add fresh snowfall (mixing densities by volume, resetting albedo)
    if (snowSweMm > 0.01) {
      const rhoNew = freshSnowDensityKgM3(tC, windKmh);
      const newDepthM = snowSweMm / rhoNew;
      depthM += newDepthM;
      sweMm += snowSweMm;
      densityKgM3 = clamp(sweMm / Math.max(depthM, 1e-6), 60, 520);
      // Fresh snow refreshes albedo toward 0.85
      const refresh = clamp(snowSweMm / 5.0, 0, 1);
      albedo = albedo + refresh * (0.85 - albedo);
    }

    // 3. Albedo aging (faster during melt, slower in deep cold)
    if (sweMm > 0.1) {
      const decayPerHr = tC > 0 ? 0.0045 : 0.0008;
      albedo = 0.50 + (albedo - 0.50) * Math.exp(-decayPerHr);
    } else {
      albedo = 0.25;
    }

    // 4. Cold-content update & melt / refreeze (only if pack exists)
    let meltMm = 0;
    if (sweMm > 0.05) {
      if (tC < 0) {
        // Cooling builds modest cold content (capped at 4 mm melt-eq) and refreezes retained liquid
        const refreezePotMm = Math.abs(tC) * 0.04;
        if (liquidWaterMm > 0) {
          const rf = Math.min(liquidWaterMm, refreezePotMm);
          liquidWaterMm -= rf;
        }
        coldDeficitMm = Math.min(4.0, coldDeficitMm + refreezePotMm * 0.4);
      }

      // Compute hourly melt potential: sensible/degree-day + absorbed shortwave + rain-on-snow
      const meltTempMm = Math.max(0, tC) * (meltFactorTDay / 24);
      const meltRadMm = (1 - albedo) * swWm2 * radMeltFactor * (tC > -2.5 ? 1 : 0);
      const meltRainMm = rainMm > 0 ? rainMeltCoeff * rainMm * Math.max(0, tWbC) : 0;
      let potMeltMm = meltTempMm + meltRadMm + meltRainMm;

      // Rain adds liquid water to pack pore space before draining
      if (rainMm > 0) {
        liquidWaterMm += rainMm;
      }

      // Satisfy cold deficit before mass leaves pack
      if (potMeltMm > 0 && coldDeficitMm > 0) {
        const used = Math.min(potMeltMm, coldDeficitMm);
        coldDeficitMm -= used;
        potMeltMm -= used;
      }

      // Actual SWE melt & runoff (capillary retention ~4% of remaining SWE)
      if (potMeltMm > 0) {
        meltMm = Math.min(sweMm, potMeltMm);
        sweMm = Math.max(0, sweMm - meltMm);
        liquidWaterMm += meltMm;
        const maxCapillaryMm = sweMm * 0.04;
        if (liquidWaterMm > maxCapillaryMm) {
          liquidWaterMm = maxCapillaryMm;
        }
      }

      // 5. Compaction / metamorphism (gentle destructive + warm/wet settling)
      if (sweMm > 0.05) {
        const targetRho = (tC > 0 || liquidWaterMm > 0.3) ? 460 : 340;
        const ratePerHr = (tC > 0 || liquidWaterMm > 0.3)
          ? 0.0085     // warm/wet pack settles noticeably
          : (densityKgM3 < 150 ? 0.0045 : 0.0012); // fresh fluff settles faster than old dense pack
        if (densityKgM3 < targetRho) {
          densityKgM3 = clamp(densityKgM3 + (targetRho - densityKgM3) * ratePerHr, 60, 520);
        }
        depthM = Math.max(0, sweMm / densityKgM3);
      } else {
        sweMm = 0;
        depthM = 0;
        liquidWaterMm = 0;
        coldDeficitMm = 0;
      }
    }

    const localMs = Date.parse(`${localIso}:00Z`);
    const utcDt = Number.isFinite(localMs) ? new Date(localMs - utcOffsetSec * 1000) : null;
    const is06Z = Boolean(utcDt && utcDt.getUTCHours() === 6);
    const utcDate = utcDt ? utcDt.toISOString().slice(0, 10) : null;
    const dayKey = localIso.slice(0, 10);

    const pt = {
      time: localIso,
      utcDate,
      is06Z,
      depthM: Math.round(depthM * 10000) / 10000,
      sweMm: Math.round(sweMm * 100) / 100,
      densityKgM3: Math.round(densityKgM3),
      albedo: Math.round(albedo * 1000) / 1000,
      snowSweMm: Math.round(snowSweMm * 100) / 100,
      rainMm: Math.round(rainMm * 100) / 100,
      meltMm: Math.round(meltMm * 100) / 100,
      tWbC: Math.round(tWbC * 10) / 10
    };
    hours.push(pt);
    byDayEnd[dayKey] = pt;
    if (is06Z && utcDate) by06Utc[utcDate] = pt;
  }

  return { hours, byDayEnd, by06Utc, tempOffsetC: Math.round(tempOffsetC * 100) / 100 };
}

/**
 * Build median hourly forcing across available ensemble member payloads
 * (only including members with finite values at each hour).
 */
function buildEnsembleHourlyForcing(raw, modelNames, medianFn) {
  const times = raw?.hourly?.time || [];
  const fields = ["temperature_2m", "relative_humidity_2m", "precipitation", "shortwave_radiation", "wind_speed_10m"];
  const out = { time: times };
  for (const f of fields) {
    out[f] = times.map((_, i) => {
      const vals = modelNames.map(m => raw?.hourly?.[`${f}_${m}`]?.[i]).filter(Number.isFinite);
      return vals.length ? medianFn(vals) : null;
    });
  }
  return out;
}

module.exports = {
  wetBulbC,
  snowFraction,
  freshSnowDensityKgM3,
  simulateSnowpackHourly,
  buildEnsembleHourlyForcing
};
