#!/usr/bin/env node
"use strict";

/**
 * Generates accuracy metrics & vintage-vs-actual matrix from snapshots.jsonl.
 * Evaluates:
 *   1) Forward model (SNODAS-anchored) vs SNODAS across all sites
 *   2) SNODAS vs physical snow stake (USDA NRCS SCAN) on VT stations
 *   3) Forward model (SNODAS-anchored & Stake-anchored) vs physical snow stake
 *
 * Usage: node experiments/snodas-eval/report.js [--write]
 */

const fs = require("fs");
const path = require("path");

const DIR = __dirname;
const SNAPSHOTS_PATH = path.join(DIR, "snapshots.jsonl");
const REPORT_PATH = path.join(DIR, "REPORT.md");
const M_TO_IN = 39.37007874015748;

function mToIn(m) {
  return Number.isFinite(m) ? m * M_TO_IN : null;
}

function addDaysIso(dateStr, days) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function diffDaysIso(laterDate, earlierDate) {
  const [y1, m1, d1] = laterDate.split("-").map(Number);
  const [y2, m2, d2] = earlierDate.split("-").map(Number);
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86400000);
}

function stats(errs) {
  if (!errs.length) return { n: 0, bias: null, mae: null, rmse: null };
  const n = errs.length;
  const bias = errs.reduce((a, b) => a + b, 0) / n;
  const mae = errs.reduce((a, b) => a + Math.abs(b), 0) / n;
  const rmse = Math.sqrt(errs.reduce((a, b) => a + b * b, 0) / n);
  return { n, bias: +bias.toFixed(2), mae: +mae.toFixed(2), rmse: +rmse.toFixed(2) };
}

function main() {
  if (!fs.existsSync(SNAPSHOTS_PATH)) {
    console.log("No snapshots.jsonl found yet. Run: node experiments/snodas-eval/collect.js");
    return;
  }

  const snapshots = fs.readFileSync(SNAPSHOTS_PATH, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map(l => JSON.parse(l));

  const latestRunByDate = new Map();
  for (const s of snapshots) latestRunByDate.set(s.issueDate, s);
  const runs = [...latestRunByDate.values()].sort((a, b) => a.issueDate.localeCompare(b.issueDate));

  // Collect SNODAS and physical stake observations keyed by validDate|siteId
  const snodasObs = new Map();
  const stakeObs = new Map();
  const omCurObs = new Map();

  for (const r of runs) {
    for (const site of r.sites || []) {
      const sn = site.snodas || {};
      const gt = site.groundTruth || null;
      if (gt?.history06UtcByDate) {
        for (const [dt, valIn] of Object.entries(gt.history06UtcByDate)) {
          if (Number.isFinite(valIn)) stakeObs.set(`${dt}|${site.id}`, valIn);
        }
      }
      if (sn.validDate) {
        if (sn.depthM != null) snodasObs.set(`${sn.validDate}|${site.id}`, mToIn(sn.depthM));
        const bmCur = mToIn(site.models?.best_match?.startRawDepthM);
        if (bmCur != null) omCurObs.set(`${sn.validDate}|${site.id}`, bmCur);
        if (gt?.snwd06UtcIn != null) stakeObs.set(`${sn.validDate}|${site.id}`, gt.snwd06UtcIn);
      }
    }
  }

  const siteIds = [...new Set(runs.flatMap(r => (r.sites || []).map(s => s.id)))];
  const stakeSiteIds = siteIds.filter(id => [...stakeObs.keys()].some(k => k.endsWith(`|${id}`)));

  // Build forecast-vs-SNODAS and forecast-vs-stake verification pairs
  const snodasPairs = [];
  const stakePairs = [];

  for (const r of runs) {
    for (const site of r.sites || []) {
      const gt = site.groundTruth || null;
      const stakeAtIssue = gt?.history06UtcByDate?.[r.issueDate] ?? gt?.snwd06UtcIn ?? null;
      for (const [model, mData] of Object.entries(site.models || {})) {
        for (const day of mData.days || []) {
          const verifyDate = day.verifySnodasDate || addDaysIso(day.date, 1);
          const leadDays = diffDaysIso(verifyDate, r.issueDate);
          const pred = mToIn(day.projEndM);
          const predUnfilt = mToIn(day.projEndUnfiltM);
          const predN = mToIn(day.projAspectNM);
          const predS = mToIn(day.projAspectSM);
          const pred06 = mToIn(day.proj06UtcM);
          const predRawOm = mToIn(day.rawEndDepthM);
          const deltaIn = mToIn(day.deltaFromStartM);
          const predStakeAnchored = (stakeAtIssue != null && deltaIn != null) ? Math.max(0, stakeAtIssue + deltaIn) : null;

          const actualSnodas = snodasObs.get(`${verifyDate}|${site.id}`);
          if (actualSnodas != null) {
            snodasPairs.push({
              issueDate: r.issueDate, verifyDate, leadDays, siteId: site.id, model,
              actual: actualSnodas,
              err: pred != null ? pred - actualSnodas : null,
              errUnfilt: predUnfilt != null ? predUnfilt - actualSnodas : null,
              errN: predN != null ? predN - actualSnodas : null,
              errS: predS != null ? predS - actualSnodas : null,
              err06: pred06 != null ? pred06 - actualSnodas : null,
              errRawOm: predRawOm != null ? predRawOm - actualSnodas : null
            });
          }

          const actualStake = stakeObs.get(`${verifyDate}|${site.id}`);
          if (actualStake != null) {
            stakePairs.push({
              issueDate: r.issueDate, verifyDate, leadDays, siteId: site.id, model,
              actual: actualStake,
              errApp: pred != null ? pred - actualStake : null,
              errStakeAnchored: predStakeAnchored != null ? predStakeAnchored - actualStake : null,
              errRawOm: predRawOm != null ? predRawOm - actualStake : null
            });
          }
        }
      }
    }
  }

  const lines = [];
  lines.push("# SNODAS & VT Snow Stake vs Forward Base Model — Verification Report");
  lines.push("");
  lines.push(`- Runs collected: **${runs.length}** (${runs[0].issueDate} → ${runs[runs.length - 1].issueDate})`);
  lines.push(`- SNODAS observation points: **${snodasObs.size}** · Physical stake (SCAN 06Z) points: **${stakeObs.size}**`);
  lines.push(`- Verified forecast pairs vs SNODAS: **${snodasPairs.length}** · vs Physical Stake: **${stakePairs.length}**`);
  lines.push("");

  // Section 1: Observed SNODAS Depth
  const obsDates = [...new Set([
    ...[...snodasObs.keys()].map(k => k.split("|")[0]),
    ...[...stakeObs.keys()].map(k => k.split("|")[0])
  ])].sort();
  lines.push("## 1. Observed Depth: SNODAS vs Physical Stake (06Z, inches)");
  lines.push(`| Valid Date (06Z) | ${siteIds.map(id => stakeSiteIds.includes(id) ? `${id} (SNODAS / Stake)` : id).join(" | ")} |`);
  lines.push(`| --- | ${siteIds.map(() => "---").join(" | ")} |`);
  for (const dt of obsDates) {
    lines.push(`| ${dt} | ${siteIds.map(id => {
      const sn = snodasObs.get(`${dt}|${id}`);
      const st = stakeObs.get(`${dt}|${id}`);
      if (stakeSiteIds.includes(id)) {
        return `${sn != null ? sn.toFixed(2) + '"' : "—"} / ${st != null ? "**" + st.toFixed(1) + '"**' : "—"}`;
      }
      return sn != null ? `${sn.toFixed(2)}"` : "—";
    }).join(" | ")} |`);
  }
  lines.push("");

  // Section 2: Ground-truth audit of SNODAS itself vs VT SCAN stakes
  const gtAudit = [];
  for (const dt of obsDates) {
    for (const id of stakeSiteIds) {
      const st = stakeObs.get(`${dt}|${id}`);
      const sn = snodasObs.get(`${dt}|${id}`);
      const om = omCurObs.get(`${dt}|${id}`);
      if (st != null && sn != null) {
        gtAudit.push({ dt, id, st, sn, om, snErr: sn - st, omErr: om != null ? om - st : null });
      }
    }
  }
  lines.push("## 2. Ground-Truth Check: SNODAS & Open-Meteo Now vs Physical VT Snow Stakes");
  if (gtAudit.length) {
    const sSn = stats(gtAudit.map(x => x.snErr));
    const sOm = stats(gtAudit.map(x => x.omErr).filter(Number.isFinite));
    lines.push(`| Source | n | Bias (src − stake) | MAE | RMSE |`);
    lines.push(`| --- | ---: | ---: | ---: | ---: |`);
    lines.push(`| **NOAA SNODAS (~1 km)** | ${sSn.n} | ${sSn.bias}" | ${sSn.mae}" | ${sSn.rmse}" |`);
    lines.push(`| **Open-Meteo ` + "`best_match`" + ` now** | ${sOm.n} | ${sOm.bias ?? "—"}" | ${sOm.mae ?? "—"}" | ${sOm.rmse ?? "—"}" |`);
    lines.push("");
    for (const id of stakeSiteIds) {
      const sub = gtAudit.filter(x => x.id === id);
      const a = stats(sub.map(x => x.snErr));
      const b = stats(sub.map(x => x.omErr).filter(Number.isFinite));
      lines.push(`- **${id}**: SNODAS bias \`${a.bias >= 0 ? "+" : ""}${a.bias}"\` (MAE \`${a.mae}"\`, n=${a.n}) · OM now bias \`${b.bias >= 0 ? "+" : ""}${b.bias}"\` (MAE \`${b.mae}"\`)`);
    }
  } else {
    lines.push("_No overlapping SNODAS + stake timestamps yet._");
  }
  lines.push("");

  // Section 3: Forecast verification vs SNODAS
  if (!snodasPairs.length) {
    lines.push("_Day 0 baseline captured — no future verification dates have arrived yet. Re-run `report.js --write` starting tomorrow after 06:00 UTC._");
  } else {
    const models = [...new Set(snodasPairs.map(p => p.model))];
    lines.push("## 3. Forward Model vs SNODAS (all sites, error = pred − SNODAS)");
    lines.push("| Model | n | App Bias | App MAE | App RMSE | Unfilt. MAE | Aspect-N MAE | Aspect-S MAE | Exact 06Z MAE | Raw OM MAE |");
    lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
    for (const m of models) {
      const mp = snodasPairs.filter(p => p.model === m);
      const sApp = stats(mp.map(p => p.err).filter(Number.isFinite));
      const sUnf = stats(mp.map(p => p.errUnfilt).filter(Number.isFinite));
      const sN = stats(mp.map(p => p.errN).filter(Number.isFinite));
      const sS = stats(mp.map(p => p.errS).filter(Number.isFinite));
      const s06 = stats(mp.map(p => p.err06).filter(Number.isFinite));
      const sRaw = stats(mp.map(p => p.errRawOm).filter(Number.isFinite));
      lines.push(`| ${m} | ${sApp.n} | ${sApp.bias ?? "—"} | ${sApp.mae ?? "—"} | ${sApp.rmse ?? "—"} | ${sUnf.mae ?? "—"} | ${sN.mae ?? "—"} | ${sS.mae ?? "—"} | ${s06.mae ?? "—"} | ${sRaw.mae ?? "—"} |`);
    }
    lines.push("");

    lines.push("## 4. Forward Model vs SNODAS — MAE by Lead Time (days)");
    const leads = [...new Set(snodasPairs.map(p => p.leadDays))].sort((a, b) => a - b);
    lines.push("| Lead (d) | best_match (n) | ensemble | phys_bm | phys_ens | gfs | ecmwf | icon | gem |");
    lines.push("| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
    const fmt = (arr, m, ld, field = "err") => {
      const s = stats(arr.filter(p => p.model === m && p.leadDays === ld && Number.isFinite(p[field])).map(p => p[field]));
      return s.n ? `${s.mae}"` : "—";
    };
    for (const ld of leads) {
      const nBm = snodasPairs.filter(p => p.model === "best_match" && p.leadDays === ld && Number.isFinite(p.err)).length;
      lines.push(`| +${ld}d | ${fmt(snodasPairs, "best_match", ld)} (${nBm}) | ${fmt(snodasPairs, "ensemble", ld)} | ${fmt(snodasPairs, "phys_best_match", ld)} | ${fmt(snodasPairs, "phys_ensemble", ld)} | ${fmt(snodasPairs, "gfs_seamless", ld)} | ${fmt(snodasPairs, "ecmwf_ifs025", ld)} | ${fmt(snodasPairs, "icon_seamless", ld)} | ${fmt(snodasPairs, "gem_seamless", ld)} |`);
    }
    lines.push("");

    if (stakePairs.length) {
      lines.push("## 5. Forward Model vs Physical VT Snow Stakes (error = pred − stake)");
      lines.push("| Model | n | App (SNODAS-anch.) Bias | App MAE | Stake-anch. Bias | Stake-anch. MAE | Raw OM MAE |");
      lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
      for (const m of models) {
        const mp = stakePairs.filter(p => p.model === m);
        const sApp = stats(mp.map(p => p.errApp).filter(Number.isFinite));
        const sSt = stats(mp.map(p => p.errStakeAnchored).filter(Number.isFinite));
        const sRaw = stats(mp.map(p => p.errRawOm).filter(Number.isFinite));
        lines.push(`| ${m} | ${sApp.n} | ${sApp.bias ?? "—"} | ${sApp.mae ?? "—"} | ${sSt.bias ?? "—"} | ${sSt.mae ?? "—"} | ${sRaw.mae ?? "—"} |`);
      }
      lines.push("");
    }
  }

  // Vintage matrices (capped to most recent 14 runs/target dates so REPORT.md stays readable over long seasons)
  const matrixRuns = runs.slice(-14);
  lines.push("");
  lines.push(`## Latest Forecast Vintage Matrix (\`best_match\`, projected base in inches${runs.length > 14 ? " — last 14 runs" : ""})`);
  for (const sid of siteIds) {
    lines.push("");
    lines.push(`### ${sid}`);
    const allDates = [...new Set(matrixRuns.flatMap(r => {
      const s = (r.sites || []).find(x => x.id === sid);
      return (s?.models?.best_match?.days || []).map(d => d.verifySnodasDate || addDaysIso(d.date, 1));
    }))].sort();
    const dates = allDates.slice(-16);
    lines.push(`| Issue \\\\ Target (06Z) | ${dates.map(d => d.slice(5)).join(" | ")} |`);
    lines.push(`| --- | ${dates.map(() => "---").join(" | ")} |`);
    if (stakeSiteIds.includes(sid)) {
      lines.push(`| **Stake Actual** | ${dates.map(d => {
        const v = stakeObs.get(`${d}|${sid}`);
        return v != null ? `**${v.toFixed(1)}"**` : "—";
      }).join(" | ")} |`);
    }
    lines.push(`| **SNODAS Actual** | ${dates.map(d => {
      const v = snodasObs.get(`${d}|${sid}`);
      return v != null ? `**${v.toFixed(1)}"**` : "—";
    }).join(" | ")} |`);
    for (const r of matrixRuns) {
      const s = (r.sites || []).find(x => x.id === sid);
      const dayMap = new Map((s?.models?.best_match?.days || []).map(d => [d.verifySnodasDate || addDaysIso(d.date, 1), d.projEndM]));
      lines.push(`| ${r.issueDate} | ${dates.map(d => {
        const v = mToIn(dayMap.get(d));
        return v != null ? `${v.toFixed(1)}"` : "—";
      }).join(" | ")} |`);
    }
  }

  const out = lines.join("\n") + "\n";
  console.log(out);
  if (process.argv.includes("--write")) {
    fs.writeFileSync(REPORT_PATH, out, "utf8");
    console.log(`Wrote ${REPORT_PATH}`);
  }
}

main();
