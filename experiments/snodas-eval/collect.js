#!/usr/bin/env node
"use strict";

/**
 * Daily snapshot collector for SnowBase forward-looking base model vs NOAA SNODAS
 * (plus physical ultrasonic snow-stake ground truth for USDA NRCS SCAN stations).
 * Reuses js/snow-math.js directly so projected values match the app exactly.
 *
 * Outputs in experiments/snodas-eval/:
 *   - snapshots.jsonl    (append-only raw+processed record of every run)
 *   - observations.csv   (regenerated tidy table, one row per valid_date x site_id)
 *   - forecasts.csv      (regenerated tidy table, one row per run_id x site_id x model x target_date)
 */

const fs = require("fs");
const path = require("path");

const M = require("./frozen/snow-math.js");
const T = require("./frozen/tours.js");
const U = require("./frozen/units.js");
const PHYS = require("./challenger-model.js");

const DIR = __dirname;
const FROZEN_MANIFEST_PATH = path.join(DIR, "frozen", "MANIFEST.json");
const FROZEN_MANIFEST = fs.existsSync(FROZEN_MANIFEST_PATH)
  ? JSON.parse(fs.readFileSync(FROZEN_MANIFEST_PATH, "utf8"))
  : null;
const CONFIG_PATH = path.join(DIR, "config.json");
const SNAPSHOTS_PATH = path.join(DIR, "snapshots.jsonl");
const OBS_CSV_PATH = path.join(DIR, "observations.csv");
const FC_CSV_PATH = path.join(DIR, "forecasts.csv");

const NOAA_BASE = "https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer";
const AWDB_BASE = "https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data";
const M_TO_IN = 39.37007874015748;
const CM_TO_IN = 1 / 2.54;

function round(val, dec = 3) {
  if (!Number.isFinite(val)) return null;
  const f = 10 ** dec;
  return Math.round(val * f) / f;
}

function mToIn(m, dec = 2) {
  return Number.isFinite(m) ? round(m * M_TO_IN, dec) : null;
}

function cmToIn(cm, dec = 2) {
  return Number.isFinite(cm) ? round(cm * CM_TO_IN, dec) : null;
}

function rdSumSnow(days) {
  return round((days || []).reduce((a, d) => a + (Number.isFinite(d.snowfallCm) ? d.snowfallCm : 0), 0), 3);
}

function parseSnodasValidDate(validTimeStr) {
  if (!validTimeStr || typeof validTimeStr !== "string") return null;
  const m = validTimeStr.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  const iso = validTimeStr.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return iso ? iso[1] : null;
}

function parseSnodasValidIsoUtc(validTimeStr) {
  if (!validTimeStr || typeof validTimeStr !== "string") return null;
  const m = validTimeStr.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return null;
  let hh = parseInt(m[4], 10);
  const ap = (m[7] || "").toUpperCase();
  if (ap === "PM" && hh < 12) hh += 12;
  if (ap === "AM" && hh === 12) hh = 0;
  return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}T${String(hh).padStart(2, "0")}:${m[5]}:${m[6]}Z`;
}

function addDaysIso(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function diffDaysIso(laterDate, earlierDate) {
  const [y1, m1, d1] = laterDate.split("-").map(Number);
  const [y2, m2, d2] = earlierDate.split("-").map(Number);
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86400000);
}

function localDateIso(tz) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const get = (t) => parts.find(p => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

async function fetchJsonWithRetry(url, timeoutMs = 15000, attempts = 2) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (i + 1 < attempts) await new Promise(r => setTimeout(r, 800));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

async function fetchSnodasPoint(site) {
  const { lat, lon } = site;
  const extent = `${(lon - 0.05).toFixed(4)},${(lat - 0.05).toFixed(4)},${(lon + 0.05).toFixed(4)},${(lat + 0.05).toFixed(4)}`;
  const u = new URL(`${NOAA_BASE}/identify`);
  u.searchParams.set("f", "json");
  u.searchParams.set("geometry", JSON.stringify({ x: lon, y: lat, spatialReference: { wkid: 4326 } }));
  u.searchParams.set("geometryType", "esriGeometryPoint");
  u.searchParams.set("sr", "4326");
  u.searchParams.set("layers", "all:0,4");
  u.searchParams.set("tolerance", "1");
  u.searchParams.set("mapExtent", extent);
  u.searchParams.set("imageDisplay", "400,400,96");
  u.searchParams.set("returnGeometry", "false");

  const json = await fetchJsonWithRetry(u.toString(), 12000, 3);
  const results = json.results || [];
  const dImg = results.find(r => r.layerId === 3);
  const sImg = results.find(r => r.layerId === 7);
  const fp = results.find(r => r.layerId === 2 || r.layerId === 6 || (r.attributes && r.attributes.idp_validtime));
  const parseVal = (val) => {
    if (val == null) return null;
    const s = String(val).trim().toLowerCase();
    if (!s || s === "nodata" || s === "null" || s === "nan") return null;
    const n = parseFloat(s);
    return Number.isFinite(n) && n >= 0 && n <= 5000 ? n : null;
  };
  const depthM = dImg ? parseVal(dImg.attributes?.["Service Pixel Value"]) : null;
  const sweMm = sImg ? parseVal(sImg.attributes?.["Service Pixel Value"]) : null;
  const validTime = fp?.attributes?.idp_validtime || null;
  const density = M.classifySnowpackDensity(depthM, sweMm);

  return {
    depthM,
    sweMm,
    waterPct: density ? round(density.waterPct, 1) : null,
    validTime,
    validDate: parseSnodasValidDate(validTime),
    validIsoUtc: parseSnodasValidIsoUtc(validTime)
  };
}

/**
 * Fetch hourly snow depth (SNWD, inches) and air temp (TOBS, degF) from USDA NRCS AWDB REST API.
 * Stations store timestamps in fixed local standard time (dataTimeZone = -5 => 01:00 == 06:00 UTC).
 */
async function fetchAwdbScanBatch(sites, issueDate) {
  const scanSites = sites.filter(s => s.groundTruth?.type === "usda_awdb_scan" && s.groundTruth?.stationTriplet);
  const out = new Map();
  if (!scanSites.length) return out;

  const triplets = scanSites.map(s => s.groundTruth.stationTriplet).join(",");
  const beginDate = addDaysIso(issueDate, -2);
  const hourlyUrl = `${AWDB_BASE}?stationTriplets=${encodeURIComponent(triplets)}&elements=SNWD,TOBS&duration=HOURLY&beginDate=${encodeURIComponent(`${beginDate} 00:00`)}&endDate=${encodeURIComponent(`${issueDate} 23:00`)}`;
  const dailyUrl = `${AWDB_BASE}?stationTriplets=${encodeURIComponent(triplets)}&elements=SNWD&duration=DAILY&beginDate=${encodeURIComponent(beginDate)}&endDate=${encodeURIComponent(issueDate)}`;

  const [hourlyArr, dailyArr] = await Promise.all([
    fetchJsonWithRetry(hourlyUrl, 15000, 3),
    fetchJsonWithRetry(dailyUrl, 15000, 3)
  ]);

  for (const site of scanSites) {
    const triplet = site.groundTruth.stationTriplet;
    const tzHours = Number.isFinite(site.groundTruth.dataTimeZone) ? site.groundTruth.dataTimeZone : -5;
    // Hour in station local standard time that equals 06:00 UTC (for EST -5 => 01:00)
    const targetLocalHour = ((6 + tzHours) % 24 + 24) % 24;
    const targetPrefix = `${issueDate} ${String(targetLocalHour).padStart(2, "0")}:00`;

    const hStation = (Array.isArray(hourlyArr) ? hourlyArr : []).find(x => x.stationTriplet === triplet);
    const dStation = (Array.isArray(dailyArr) ? dailyArr : []).find(x => x.stationTriplet === triplet);

    const snwdSeries = (hStation?.data || []).find(d => d.stationElement?.elementCode === "SNWD")?.values || [];
    const tobsSeries = (hStation?.data || []).find(d => d.stationElement?.elementCode === "TOBS")?.values || [];
    const dailySnwd = (dStation?.data || []).find(d => d.stationElement?.elementCode === "SNWD")?.values || [];

    const validSnwd = snwdSeries.filter(v => Number.isFinite(v.value) && v.value >= 0);
    const validTobs = tobsSeries.filter(v => Number.isFinite(v.value));
    const at06Utc = validSnwd.find(v => typeof v.date === "string" && v.date.startsWith(targetPrefix)) || null;
    const latestSnwd = validSnwd.length ? validSnwd[validSnwd.length - 1] : null;
    const latestTobs = validTobs.length ? validTobs[validTobs.length - 1] : null;
    const latestDaily = dailySnwd.filter(v => Number.isFinite(v.value) && v.value >= 0).slice(-1)[0] || null;

    // Also store all 06Z readings seen in the 3-day window so missed days self-backfill in observations.csv!
    const history06UtcByDate = {};
    const hhSuffix = ` ${String(targetLocalHour).padStart(2, "0")}:00`;
    for (const pt of validSnwd) {
      if (typeof pt.date === "string" && pt.date.endsWith(hhSuffix)) {
        history06UtcByDate[pt.date.slice(0, 10)] = round(pt.value, 2);
      }
    }

    out.set(site.id, {
      source: "usda_awdb_scan",
      stationTriplet: triplet,
      elevFt: site.elevFt ?? null,
      snwd06UtcIn: at06Utc ? round(at06Utc.value, 2) : null,
      snwd06UtcDate: at06Utc ? issueDate : null,
      snwdLatestIn: latestSnwd ? round(latestSnwd.value, 2) : null,
      snwdLatestLocalTime: latestSnwd?.date || null,
      snwdDailyLatestIn: latestDaily ? round(latestDaily.value, 2) : null,
      snwdDailyLatestDate: latestDaily?.date || null,
      tobsLatestF: latestTobs ? round(latestTobs.value, 1) : null,
      history06UtcByDate
    });
  }

  return out;
}

async function fetchAspectHistoryBatch(sites) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", sites.map(s => s.lat.toFixed(4)).join(","));
  url.searchParams.set("longitude", sites.map(s => s.lon.toFixed(4)).join(","));
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,snowfall_sum,precipitation_sum,shortwave_radiation_sum");
  url.searchParams.set("past_days", "14");
  url.searchParams.set("forecast_days", "1");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("models", "best_match");
  const json = await fetchJsonWithRetry(url.toString(), 15000, 3);
  const arr = Array.isArray(json) ? json : [json];
  return arr.map(raw => M.parseAspectHistory(raw));
}

async function fetchOpenMeteoBatch(sites, models) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", sites.map(s => s.lat.toFixed(4)).join(","));
  url.searchParams.set("longitude", sites.map(s => s.lon.toFixed(4)).join(","));
  url.searchParams.set("current", "temperature_2m,snow_depth,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code");
  url.searchParams.set("hourly", "snowfall,snow_depth,freezing_level_height,temperature_2m,relative_humidity_2m,precipitation,rain,precipitation_probability,shortwave_radiation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m");
  url.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,shortwave_radiation_sum,sunrise,sunset");
  url.searchParams.set("past_days", "1");
  url.searchParams.set("forecast_days", String(M.FORECAST_DAYS));
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("models", models.join(","));
  const json = await fetchJsonWithRetry(url.toString(), 20000, 3);
  return Array.isArray(json) ? json : [json];
}

function extract06UtcSeries(modelRaw, snodasDepthM) {
  const hTimes = modelRaw?.hourly?.time || [];
  const utcOffsetSec = Number.isFinite(modelRaw?.utc_offset_seconds) ? modelRaw.utc_offset_seconds : -18000;
  const curIdx = M.findCurrentHourIndex(hTimes, modelRaw?.current?.time || null, utcOffsetSec);
  const seamFiltered = M.filterSnowDepthSeams(modelRaw?.hourly, curIdx);
  const rawDepths = modelRaw?.hourly?.snow_depth || [];
  const startRawDepthM = Number.isFinite(rawDepths[curIdx])
    ? rawDepths[curIdx]
    : seamFiltered.startDepthM;

  const byUtcDate = {};
  for (let i = curIdx; i < hTimes.length; i++) {
    const localIso = hTimes[i];
    if (typeof localIso !== "string" || localIso.length < 13) continue;
    const localMs = Date.parse(`${localIso}:00Z`);
    if (!Number.isFinite(localMs)) continue;
    const utcDt = new Date(localMs - utcOffsetSec * 1000);
    if (utcDt.getUTCHours() !== 6) continue;
    const utcDate = utcDt.toISOString().slice(0, 10);
    const rawM = Number.isFinite(rawDepths[i]) ? rawDepths[i] : null;
    const filtM = Number.isFinite(seamFiltered.depthsM[i]) ? seamFiltered.depthsM[i] : null;
    const deltaM = Number.isFinite(seamFiltered.deltasFromStartM[i]) ? seamFiltered.deltasFromStartM[i] : null;
    const rawDeltaM = (rawM != null && startRawDepthM != null) ? (rawM - startRawDepthM) : null;
    byUtcDate[utcDate] = {
      localTime: localIso,
      rawM: round(rawM, 4),
      filtM: round(filtM, 4),
      deltaM: round(deltaM, 4),
      rawDeltaM: round(rawDeltaM, 4),
      projM: round(M.resolveProjectedBaseM(snodasDepthM, deltaM, filtM), 4),
      projUnfiltM: round(M.resolveProjectedBaseM(snodasDepthM, rawDeltaM, rawM), 4)
    };
  }
  return { startRawDepthM: round(startRawDepthM, 4), byUtcDate };
}

function csvCell(v) {
  if (v == null || v === "") return "";
  const s = String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function writeCsv(filePath, headers, rows) {
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map(h => csvCell(row[h])).join(","));
  }
  fs.writeFileSync(filePath, lines.join("\n") + "\n", "utf8");
}

function rebuildCsvs() {
  if (!fs.existsSync(SNAPSHOTS_PATH)) return;
  const snapshots = fs.readFileSync(SNAPSHOTS_PATH, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map(line => JSON.parse(line));

  const obsMap = new Map();
  const fcRows = [];

  for (const snap of snapshots) {
    for (const site of snap.sites || []) {
      const sn = site.snodas || {};
      const gt = site.groundTruth || null;
      const obsDate = sn.validDate || snap.issueDate;
      const obsKey = `${obsDate}|${site.id}`;
      const bm = site.models?.best_match;

      // Backfill any earlier 06Z stake readings fetched inside the 3-day window
      if (gt?.history06UtcByDate) {
        for (const [dt, valIn] of Object.entries(gt.history06UtcByDate)) {
          const bk = `${dt}|${site.id}`;
          if (!obsMap.has(bk)) {
            obsMap.set(bk, {
              valid_date: dt,
              site_id: site.id,
              site_name: site.name,
              snodas_depth_m: "",
              snodas_depth_in: "",
              snodas_swe_mm: "",
              water_pct: "",
              snodas_valid_utc: "",
              stake_source: gt.source,
              stake_depth_06z_in: valIn,
              stake_depth_latest_in: "",
              snodas_minus_stake_in: "",
              om_best_match_cur_in: "",
              om_minus_stake_in: "",
              captured_at_utc: snap.runTsUtc
            });
          } else if (obsMap.get(bk).stake_depth_06z_in === "" && valIn != null) {
            const ex = obsMap.get(bk);
            ex.stake_depth_06z_in = valIn;
            ex.stake_source = gt.source;
            if (Number.isFinite(ex.snodas_depth_in)) ex.snodas_minus_stake_in = round(ex.snodas_depth_in - valIn, 2);
            if (Number.isFinite(ex.om_best_match_cur_in)) ex.om_minus_stake_in = round(ex.om_best_match_cur_in - valIn, 2);
          }
        }
      }

      const snIn = mToIn(sn.depthM, 2);
      const omCurIn = mToIn(bm?.startRawDepthM, 2);
      const stake06In = gt?.history06UtcByDate?.[obsDate] ?? gt?.snwd06UtcIn ?? null;
      const stakeLatestIn = gt?.snwdLatestIn ?? null;

      if (sn.depthM != null || stake06In != null) {
        obsMap.set(obsKey, {
          valid_date: obsDate,
          site_id: site.id,
          site_name: site.name,
          snodas_depth_m: round(sn.depthM, 4),
          snodas_depth_in: snIn,
          snodas_swe_mm: sn.sweMm,
          water_pct: sn.waterPct,
          snodas_valid_utc: sn.validIsoUtc || sn.validTime || "",
          stake_source: gt?.source || "",
          stake_depth_06z_in: stake06In,
          stake_depth_latest_in: stakeLatestIn,
          snodas_minus_stake_in: (snIn != null && stake06In != null) ? round(snIn - stake06In, 2) : "",
          om_best_match_cur_in: omCurIn,
          om_minus_stake_in: (omCurIn != null && stake06In != null) ? round(omCurIn - stake06In, 2) : "",
          captured_at_utc: snap.runTsUtc
        });
      }

      for (const [modelName, mData] of Object.entries(site.models || {})) {
        for (const day of mData.days || []) {
          const verifySnodasDate = addDaysIso(day.date, 1);
          const leadDays = diffDaysIso(verifySnodasDate, snap.issueDate);
          fcRows.push({
            run_id: snap.runId,
            run_ts_utc: snap.runTsUtc,
            issue_date: snap.issueDate,
            site_id: site.id,
            model: modelName,
            forecast_day_date: day.date,
            verify_snodas_date: verifySnodasDate,
            lead_days: leadDays,
            snodas_at_issue_in: snIn,
            stake_at_issue_in: stake06In,
            snodas_valid_utc: sn.validIsoUtc || sn.validTime || "",
            proj_base_in: mToIn(day.projEndM, 2),
            proj_base_unfiltered_in: mToIn(day.projEndUnfiltM, 2),
            proj_aspect_n_in: mToIn(day.projAspectNM, 2),
            proj_aspect_s_in: mToIn(day.projAspectSM, 2),
            aspect_n_mult: mData.aspectNMult ?? "",
            aspect_s_mult: mData.aspectSMult ?? "",
            proj_06utc_in: mToIn(day.proj06UtcM, 2),
            proj_06utc_unfilt_in: mToIn(day.proj06UtcUnfiltM, 2),
            proj_swe_mm: day.projSweMm ?? "",
            raw_om_start_in: mToIn(mData.startRawDepthM, 2),
            raw_om_end_in: mToIn(day.rawEndDepthM, 2),
            filt_om_end_in: mToIn(day.endDepthM, 2),
            delta_in: mToIn(day.deltaFromStartM, 2),
            snowfall_in: cmToIn(day.snowfallCm, 2),
            slr_snow_in: cmToIn(day.slrSnowCm, 2),
            precip_mm: round(day.precipMm, 2),
            t_min_c: round(day.tMinC, 1),
            t_max_c: round(day.tMaxC, 1),
            rain_risk: day.rainRisk ? 1 : 0,
            seam_count: mData.seamCount ?? 0
          });
        }
      }
    }
  }

  const obsHeaders = [
    "valid_date", "site_id", "site_name",
    "snodas_depth_m", "snodas_depth_in", "snodas_swe_mm", "water_pct", "snodas_valid_utc",
    "stake_source", "stake_depth_06z_in", "stake_depth_latest_in", "snodas_minus_stake_in",
    "om_best_match_cur_in", "om_minus_stake_in", "captured_at_utc"
  ];
  const obsRows = [...obsMap.values()].sort((a, b) =>
    a.valid_date.localeCompare(b.valid_date) || a.site_id.localeCompare(b.site_id)
  );
  writeCsv(OBS_CSV_PATH, obsHeaders, obsRows);

  const fcHeaders = [
    "run_id", "run_ts_utc", "issue_date", "site_id", "model",
    "forecast_day_date", "verify_snodas_date", "lead_days",
    "snodas_at_issue_in", "stake_at_issue_in", "snodas_valid_utc",
    "proj_base_in", "proj_base_unfiltered_in",
    "proj_aspect_n_in", "proj_aspect_s_in", "aspect_n_mult", "aspect_s_mult",
    "proj_06utc_in", "proj_06utc_unfilt_in", "proj_swe_mm",
    "raw_om_start_in", "raw_om_end_in", "filt_om_end_in", "delta_in",
    "snowfall_in", "slr_snow_in", "precip_mm", "t_min_c", "t_max_c", "rain_risk", "seam_count"
  ];
  writeCsv(FC_CSV_PATH, fcHeaders, fcRows);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--rebuild-csv")) {
    rebuildCsvs();
    console.log("Rebuilt observations.csv and forecasts.csv from snapshots.jsonl");
    return;
  }

  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const tz = config.timezone || "America/New_York";
  const sites = config.sites || [];
  const models = config.models || ["best_match", ...M.ENSEMBLE_MODELS];
  const runNow = new Date();
  const runTsUtc = runNow.toISOString();
  const issueDate = localDateIso(tz);
  const runId = `${issueDate}_${runTsUtc.slice(11, 19).replace(/:/g, "")}Z`;

  console.log(`[${runId}] Fetching SNODAS + USDA AWDB SCAN stakes + Open-Meteo + 14d aspect history for ${sites.length} sites...`);

  const [snodasList, stakeMap, omBatch, aspectHistList] = await Promise.all([
    Promise.all(sites.map(s => fetchSnodasPoint(s).catch(err => ({ error: err.message, depthM: null, sweMm: null, validTime: null, validDate: null })))),
    fetchAwdbScanBatch(sites, issueDate).catch(err => {
      console.warn("USDA AWDB SCAN fetch failed:", err.message);
      return new Map();
    }),
    fetchOpenMeteoBatch(sites, models),
    fetchAspectHistoryBatch(sites).catch(err => {
      console.warn("Aspect history fetch failed:", err.message);
      return sites.map(() => []);
    })
  ]);

  const siteRecords = sites.map((site, i) => {
    const sn = snodasList[i];
    const gt = stakeMap.get(site.id) || null;
    const pastDays = aspectHistList[i] || [];
    const raw = omBatch[i];
    const modelMap = {};
    const exact06ByModel = {};

    for (const modelName of models) {
      const mRaw = M.extractModelPayload(raw, modelName);
      const proc = M.processOpenMeteo(mRaw);
      const exact06 = extract06UtcSeries(mRaw, sn.depthM);
      exact06ByModel[modelName] = exact06;

      const projN = T.projectTourBase10d({ baseDepthM: sn.depthM, om: proc, aspectLabel: "N", aspectDeg: 0, pastDays });
      const projS = T.projectTourBase10d({ baseDepthM: sn.depthM, om: proc, aspectLabel: "S", aspectDeg: 180, pastDays });

      const days = proc.days.map((d, di) => {
        const verifyDate = addDaysIso(d.date, 1);
        const rawDeltaM = (Number.isFinite(d.rawEndDepthM) && Number.isFinite(exact06.startRawDepthM))
          ? (d.rawEndDepthM - exact06.startRawDepthM)
          : null;
        const h06 = exact06.byUtcDate[verifyDate] || null;
        return {
          date: d.date,
          verifySnodasDate: verifyDate,
          snowfallCm: round(d.snowfallCm, 3),
          slrSnowCm: round(d.slrSnowCm, 3),
          precipMm: round(d.precipMm, 3),
          tMinC: round(d.tMinC, 1),
          tMaxC: round(d.tMaxC, 1),
          rainRisk: Boolean(d.rainRisk),
          rawEndDepthM: round(d.rawEndDepthM, 4),
          endDepthM: round(d.endDepthM, 4),
          deltaFromStartM: round(d.deltaFromStartM, 4),
          projEndM: round(M.resolveProjectedBaseM(sn.depthM, d.deltaFromStartM, d.endDepthM), 4),
          projEndUnfiltM: round(M.resolveProjectedBaseM(sn.depthM, rawDeltaM, d.rawEndDepthM), 4),
          projAspectNM: projN?.days?.[di] ? round(projN.days[di].adjBaseM, 4) : null,
          projAspectSM: projS?.days?.[di] ? round(projS.days[di].adjBaseM, 4) : null,
          proj06UtcM: h06 ? h06.projM : null,
          proj06UtcUnfiltM: h06 ? h06.projUnfiltM : null
        };
      });

      modelMap[modelName] = {
        elevM: proc.elevM,
        omCurrentTime: proc.current.time,
        startRawDepthM: exact06.startRawDepthM,
        seamCount: proc.seamCount,
        totalSnow10Cm: round(proc.totalSnow10Cm, 3),
        aspectNMult: projN?.aspect?.baselineMult ?? null,
        aspectSMult: projS?.aspect?.baselineMult ?? null,
        aspectMode: projN?.aspect?.mode ?? null,
        days
      };
    }

    if (config.includeEnsemble !== false) {
      const ens = M.processEnsembleBatch(raw, M.ENSEMBLE_MODELS);
      const memberStarts = M.ENSEMBLE_MODELS.map(m => exact06ByModel[m]?.startRawDepthM).filter(Number.isFinite);
      const ensStartRawM = M.median(memberStarts);
      const projN = T.projectTourBase10d({ baseDepthM: sn.depthM, om: ens, aspectLabel: "N", aspectDeg: 0, pastDays });
      const projS = T.projectTourBase10d({ baseDepthM: sn.depthM, om: ens, aspectLabel: "S", aspectDeg: 180, pastDays });
      const days = ens.days.map((d, di) => {
        const verifyDate = addDaysIso(d.date, 1);
        const h06ProjVals = M.ENSEMBLE_MODELS.map(m => exact06ByModel[m]?.byUtcDate[verifyDate]?.projM).filter(Number.isFinite);
        const h06UnfiltVals = M.ENSEMBLE_MODELS.map(m => exact06ByModel[m]?.byUtcDate[verifyDate]?.projUnfiltM).filter(Number.isFinite);
        const rawDeltaM = (Number.isFinite(d.rawEndDepthM) && Number.isFinite(ensStartRawM))
          ? (d.rawEndDepthM - ensStartRawM)
          : null;
        return {
          date: d.date,
          verifySnodasDate: verifyDate,
          snowfallCm: round(d.snowfallCm, 3),
          slrSnowCm: round(d.slrSnowCm, 3),
          precipMm: round(d.precipMm, 3),
          tMinC: round(d.tMinC, 1),
          tMaxC: round(d.tMaxC, 1),
          rainRisk: Boolean(d.rainRisk),
          rawEndDepthM: round(d.rawEndDepthM, 4),
          endDepthM: round(d.endDepthM, 4),
          deltaFromStartM: round(d.deltaFromStartM, 4),
          projEndM: round(M.resolveProjectedBaseM(sn.depthM, d.deltaFromStartM, d.endDepthM), 4),
          projEndUnfiltM: round(M.resolveProjectedBaseM(sn.depthM, rawDeltaM, d.rawEndDepthM), 4),
          projAspectNM: projN?.days?.[di] ? round(projN.days[di].adjBaseM, 4) : null,
          projAspectSM: projS?.days?.[di] ? round(projS.days[di].adjBaseM, 4) : null,
          proj06UtcM: round(M.median(h06ProjVals), 4),
          proj06UtcUnfiltM: round(M.median(h06UnfiltVals), 4)
        };
      });

      modelMap.ensemble = {
        elevM: ens.elevM,
        omCurrentTime: ens.current.time,
        startRawDepthM: round(ensStartRawM, 4),
        seamCount: ens.seamCount,
        totalSnow10Cm: round(ens.totalSnow10Cm, 3),
        aspectNMult: projN?.aspect?.baselineMult ?? null,
        aspectSMult: projS?.aspect?.baselineMult ?? null,
        aspectMode: projN?.aspect?.mode ?? null,
        days
      };
    }

    // Tier 1 Hourly 1D Physics Challenger Models (initialized from SNODAS depth + SWE)
    if (sn.depthM != null) {
      const siteElevM = Number.isFinite(site.elevFt) ? site.elevFt * 0.3048 : null;
      const bmRaw = M.extractModelPayload(raw, "best_match");
      const bmProc = modelMap.best_match;
      const utcOffsetSec = Number.isFinite(bmRaw?.utc_offset_seconds) ? bmRaw.utc_offset_seconds : -18000;
      const curIdx = M.findCurrentHourIndex(bmRaw?.hourly?.time || [], bmRaw?.current?.time || null, utcOffsetSec);

      const physSpecs = [
        { key: "phys_best_match", hourly: bmRaw?.hourly, refDays: bmProc?.days || [] },
        { key: "phys_ensemble", hourly: PHYS.buildEnsembleHourlyForcing(raw, M.ENSEMBLE_MODELS, M.median), refDays: modelMap.ensemble?.days || bmProc?.days || [] }
      ];

      for (const spec of physSpecs) {
        const sim = PHYS.simulateSnowpackHourly({
          hourly: spec.hourly,
          curIdx,
          snodasDepthM: sn.depthM,
          snodasSweMm: sn.sweMm,
          gridElevM: bmProc?.elevM ?? null,
          siteElevM,
          utcOffsetSec
        });
        if (!sim) continue;
        const pDays = spec.refDays.map(rd => {
          const verifyDate = rd.verifySnodasDate || addDaysIso(rd.date, 1);
          const endPt = sim.byDayEnd[rd.date] || null;
          const h06Pt = sim.by06Utc[verifyDate] || null;
          const projEndM = endPt ? endPt.depthM : null;
          return {
            date: rd.date,
            verifySnodasDate: verifyDate,
            snowfallCm: rd.snowfallCm,
            slrSnowCm: rd.slrSnowCm,
            precipMm: rd.precipMm,
            tMinC: rd.tMinC,
            tMaxC: rd.tMaxC,
            rainRisk: rd.rainRisk,
            rawEndDepthM: null,
            endDepthM: projEndM,
            deltaFromStartM: projEndM != null ? round(projEndM - sn.depthM, 4) : null,
            projEndM,
            projEndUnfiltM: projEndM,
            projAspectNM: null,
            projAspectSM: null,
            proj06UtcM: h06Pt ? h06Pt.depthM : null,
            proj06UtcUnfiltM: h06Pt ? h06Pt.depthM : null,
            projSweMm: endPt ? endPt.sweMm : null
          };
        });
        modelMap[spec.key] = {
          elevM: siteElevM ?? bmProc?.elevM ?? null,
          omCurrentTime: bmProc?.omCurrentTime ?? null,
          startRawDepthM: round(sn.depthM, 4),
          seamCount: 0,
          totalSnow10Cm: rdSumSnow(pDays),
          aspectNMult: null,
          aspectSMult: null,
          aspectMode: "physics_1d",
          tempOffsetC: sim.tempOffsetC,
          days: pDays
        };
      }
    }

    return {
      id: site.id,
      name: site.name,
      lat: site.lat,
      lon: site.lon,
      elevFt: site.elevFt ?? null,
      snodas: sn,
      groundTruth: gt,
      aspectHistoryDays: pastDays.length,
      models: modelMap
    };
  });

  const snapshot = {
    runId,
    runTsUtc,
    issueDate,
    timezone: tz,
    frozenBaseCommit: FROZEN_MANIFEST?.baseCommit || null,
    frozenAtUtc: FROZEN_MANIFEST?.frozenAtUtc || null,
    sites: siteRecords
  };
  fs.appendFileSync(SNAPSHOTS_PATH, JSON.stringify(snapshot) + "\n", "utf8");
  rebuildCsvs();

  const summary = siteRecords.map(s => ({
    site: s.id,
    stake06Z: s.groundTruth?.snwd06UtcIn ?? "—",
    snodasIn: mToIn(s.snodas.depthM, 2),
    sweMm: s.snodas.sweMm,
    bm_d10: mToIn(s.models.best_match?.days[9]?.projEndM, 1),
    ens_d10: mToIn(s.models.ensemble?.days[9]?.projEndM, 1),
    phys_bm10: mToIn(s.models.phys_best_match?.days[9]?.projEndM, 1),
    phys_en10: mToIn(s.models.phys_ensemble?.days[9]?.projEndM, 1),
    bm_seams: s.models.best_match?.seamCount,
    err: s.snodas.error || ""
  }));
  console.table(summary);

  if (sites.length >= 2) {
    const dMi = (a, b) => +(U.haversineKm(a.lat, a.lon, b.lat, b.lon) * 0.621371).toFixed(1);
    const maxPair = { d: 0, label: "" };
    for (let i = 0; i < sites.length; i++) {
      for (let j = i + 1; j < sites.length; j++) {
        const d = dMi(sites[i], sites[j]);
        if (d > maxPair.d) { maxPair.d = d; maxPair.label = `${sites[i].id}↔${sites[j].id}`; }
      }
    }
    console.log(`Saved snapshot to snapshots.jsonl + rebuilt CSVs. Max span: ${maxPair.label} (${maxPair.d} mi)`);
  }
}

main().catch(err => {
  console.error("Collection failed:", err);
  process.exit(1);
});
