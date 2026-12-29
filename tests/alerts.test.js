"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const alerts = require("../js/alerts.js");

describe("alerts.js", () => {
  describe("normalizeAlertRule", () => {
    it("returns defaults for null or non-object inputs", () => {
      assert.deepEqual(alerts.normalizeAlertRule(null), alerts.DEFAULT_ALERT_RULE);
      assert.deepEqual(alerts.normalizeAlertRule(undefined), alerts.DEFAULT_ALERT_RULE);
      assert.deepEqual(alerts.normalizeAlertRule("bad"), alerts.DEFAULT_ALERT_RULE);
    });

    it("validates and clamps fields while preserving 0 minBaseIn and valid baseSource", () => {
      const normalized = alerts.normalizeAlertRule({
        enabled: 1,
        minSnow48In: 8.5,
        minBaseIn: 0,
        baseSource: "snodas",
        cooldownHours: 12.6
      });
      assert.deepEqual(normalized, {
        enabled: true,
        minSnow48In: 8.5,
        minBaseIn: 0,
        baseSource: "snodas",
        cooldownHours: 13
      });

      const invalid = alerts.normalizeAlertRule({
        enabled: false,
        minSnow48In: 0,
        minBaseIn: -5,
        baseSource: "unknown_source",
        cooldownHours: 0
      });
      assert.deepEqual(invalid, {
        enabled: false,
        minSnow48In: 6,
        minBaseIn: 6,
        baseSource: "best",
        cooldownHours: 24
      });
    });
  });

  describe("getEffectiveBase", () => {
    const M_TO_IN = 39.3700787;

    it("returns Loading when data is missing", () => {
      assert.deepEqual(alerts.getEffectiveBase({}, null), { baseIn: null, label: "Loading" });
    });

    it("follows priority resort > snodas > open_meteo for best source", () => {
      const fullData = {
        resort: { baseMinIn: 20, baseMaxIn: 36 },
        snodas: { depthM: 0.5 },
        om: { current: { snowDepthM: 0.2 } }
      };
      assert.deepEqual(alerts.getEffectiveBase({}, fullData, "best"), {
        baseIn: 36,
        label: "Official resort"
      });

      // Falls back to baseMinIn when baseMaxIn is absent
      assert.deepEqual(alerts.getEffectiveBase({}, {
        resort: { baseMinIn: 18 },
        snodas: { depthM: 0.5 }
      }, "best"), { baseIn: 18, label: "Official resort" });

      // Ignores resort when error is present and falls back to SNODAS
      const noResort = alerts.getEffectiveBase({}, {
        resort: { error: "404", baseMaxIn: 50 },
        snodas: { depthM: 0.5 },
        om: { current: { snowDepthM: 0.2 } }
      }, "best");
      assert.equal(noResort.label, "SNODAS");
      assert.ok(Math.abs(noResort.baseIn - 0.5 * M_TO_IN) < 1e-6);

      // Falls back to Open-Meteo when resort and SNODAS unavailable
      const onlyOm = alerts.getEffectiveBase({}, {
        om: { current: { snowDepthM: 0.25 } }
      }, "best");
      assert.equal(onlyOm.label, "Open-Meteo");
      assert.ok(Math.abs(onlyOm.baseIn - 0.25 * M_TO_IN) < 1e-6);

      assert.deepEqual(alerts.getEffectiveBase({}, {}, "best"), {
        baseIn: null,
        label: "Unavailable"
      });
    });

    it("respects explicit baseSource selection", () => {
      const data = {
        resort: { baseMaxIn: 40 },
        snodas: { depthM: 0.5 },
        om: { current: { snowDepthM: 0.1 } }
      };
      assert.equal(alerts.getEffectiveBase({}, data, "resort").baseIn, 40);
      assert.ok(Math.abs(alerts.getEffectiveBase({}, data, "snodas").baseIn - 0.5 * M_TO_IN) < 1e-6);
      assert.ok(Math.abs(alerts.getEffectiveBase({}, data, "open_meteo").baseIn - 0.1 * M_TO_IN) < 1e-6);
    });
  });

  describe("evaluateAlertRule", () => {
    it("is opt-in: disabled rules never trigger even when thresholds are exceeded", () => {
      const place = { alert: { enabled: false, minSnow48In: 6, minBaseIn: 12 } };
      const data = {
        resort: { baseMaxIn: 30 },
        om: { snow48Cm: 40, days: [{ rainRisk: false }, { rainRisk: false }] }
      };
      const ev = alerts.evaluateAlertRule(place, data);
      assert.equal(ev.enabled, false);
      assert.equal(ev.readyBase, true);
      assert.equal(ev.readySnow, true);
      assert.equal(ev.triggered, false);
      assert.equal(ev.statusText, "Off");
    });

    it("uses strict > for 48h snow and >= for base depth", () => {
      // Exact 6.00 in snow (15.24 cm / 0.393700787 = 15.24 cm -> 6.0 in): strict > fails
      const exactSnowCm = 6 / 0.393700787;
      const place = { alert: { enabled: true, minSnow48In: 6, minBaseIn: 18, baseSource: "resort" } };
      const atBoundary = alerts.evaluateAlertRule(place, {
        resort: { baseMaxIn: 18 },
        om: { snow48Cm: exactSnowCm, days: [{ rainRisk: false }, { rainRisk: false }] }
      });
      assert.equal(atBoundary.readyBase, true); // >= passes at 18
      assert.equal(atBoundary.readySnow, false); // strict > fails at 6
      assert.equal(atBoundary.triggered, false);
      assert.equal(atBoundary.statusText, "Watching");

      const aboveSnow = alerts.evaluateAlertRule(place, {
        resort: { baseMaxIn: 18 },
        om: { snow48Cm: exactSnowCm + 0.1, days: [{ rainRisk: false }, { rainRisk: false }] }
      });
      assert.equal(aboveSnow.readyBase, true);
      assert.equal(aboveSnow.readySnow, true);
      assert.equal(aboveSnow.triggered, true);
      assert.equal(aboveSnow.statusText, "Triggered");
    });

    it("uses baseSource selection and checks rainRisk48 only across first 2 days", () => {
      const place = { alert: { enabled: true, minSnow48In: 4, minBaseIn: 15, baseSource: "open_meteo" } };
      const data = {
        resort: { baseMaxIn: 40 },
        snodas: { depthM: 0.6 }, // ~23.6 in
        om: {
          current: { snowDepthM: 0.25 }, // ~9.8 in (< 15 in)
          snow48Cm: 20, // ~7.9 in (> 4 in)
          days: [{ rainRisk: false }, { rainRisk: false }, { rainRisk: true }]
        }
      };
      const ev = alerts.evaluateAlertRule(place, data);
      assert.equal(ev.baseSourceLabel, "Open-Meteo");
      assert.equal(ev.readyBase, false);
      assert.equal(ev.triggered, false);
      assert.equal(ev.statusText, "Needs base");
      assert.equal(ev.rainRisk48, false);

      data.om.days[1].rainRisk = true;
      const evWithRain = alerts.evaluateAlertRule(place, data);
      assert.equal(evWithRain.rainRisk48, true);
    });

    it("reports Loading and Base N/A states accurately", () => {
      const enabledPlace = { alert: { enabled: true, minSnow48In: 6, minBaseIn: 12 } };
      assert.equal(alerts.evaluateAlertRule(enabledPlace, null).statusText, "Loading");
      assert.equal(alerts.evaluateAlertRule(enabledPlace, { om: { snow48Cm: 20, days: [] } }).statusText, "Base N/A");
    });
  });

  describe("isWinterAlert", () => {
    it("matches winter hazards and excludes non-winter events", () => {
      assert.equal(alerts.isWinterAlert("Winter Storm Warning"), true);
      assert.equal(alerts.isWinterAlert("Lake Effect Snow Advisory"), true);
      assert.equal(alerts.isWinterAlert("Blizzard Warning"), true);
      assert.equal(alerts.isWinterAlert("Freezing Rain Advisory"), true);
      assert.equal(alerts.isWinterAlert("Avalanche Warning"), true);
      assert.equal(alerts.isWinterAlert("Special Weather Statement", "Heavy snow squall expected"), true);

      assert.equal(alerts.isWinterAlert("Tornado Warning"), false);
      assert.equal(alerts.isWinterAlert("Heat Advisory"), false);
      assert.equal(alerts.isWinterAlert("Flood Watch"), false);
    });
  });

  describe("filterNwsWinterAlerts", () => {
    it("excludes non-winter alerts, excludes expired alerts, deduplicates, and sorts by severity", () => {
      const nowMs = Date.parse("2026-01-15T12:00:00Z");
      const geojson = {
        features: [
          {
            properties: {
              id: "1",
              event: "Heat Advisory",
              severity: "Extreme",
              expires: "2026-01-16T00:00:00Z"
            }
          },
          {
            properties: {
              id: "2",
              event: "Winter Weather Advisory",
              severity: "Minor",
              expires: "2026-01-16T00:00:00Z",
              headline: "2 to 4 inches of snow"
            }
          },
          {
            properties: {
              id: "3",
              event: "Blizzard Warning",
              severity: "Extreme",
              expires: "2026-01-15T11:59:00Z" // expired
            }
          },
          {
            properties: {
              id: "4",
              event: "Winter Storm Warning",
              severity: "Severe",
              expires: "2026-01-16T06:00:00Z",
              senderName: "NWS Burlington"
            }
          },
          {
            properties: {
              id: "4-dup",
              event: "Winter Storm Warning",
              severity: "Severe",
              expires: "2026-01-16T06:00:00Z"
            }
          },
          {
            properties: {
              id: "5",
              event: "Avalanche Watch",
              severity: "Moderate",
              expires: "2026-01-16T12:00:00Z"
            }
          },
          {
            properties: {
              id: "6",
              event: "Freeze Warning",
              severity: "Extreme",
              expires: "2026-01-16T03:00:00Z"
            }
          }
        ]
      };

      const filtered = alerts.filterNwsWinterAlerts(geojson, nowMs);
      assert.equal(filtered.length, 4);
      assert.deepEqual(
        filtered.map(a => [a.event, a.severity]),
        [
          ["Freeze Warning", "Extreme"],
          ["Winter Storm Warning", "Severe"],
          ["Avalanche Watch", "Moderate"],
          ["Winter Weather Advisory", "Minor"]
        ]
      );
      assert.equal(filtered[1].senderName, "NWS Burlington");
    });

    it("handles empty or malformed GeoJSON safely", () => {
      assert.deepEqual(alerts.filterNwsWinterAlerts(null), []);
      assert.deepEqual(alerts.filterNwsWinterAlerts({ features: [{}, { properties: {} }] }), []);
    });
  });
});
