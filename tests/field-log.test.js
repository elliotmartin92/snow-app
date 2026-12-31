"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fieldLog = require("../js/field-log.js");

describe("field-log.js", () => {
  describe("SURFACE_OPTIONS and BRUSH_OPTIONS", () => {
    it("exports frozen arrays with the expected option values", () => {
      assert.equal(Object.isFrozen(fieldLog.SURFACE_OPTIONS), true);
      assert.deepEqual(
        fieldLog.SURFACE_OPTIONS.map(o => o.value),
        ["powder", "packed", "wind_packed", "crust", "corn", "slush", "thin"]
      );
      for (const opt of fieldLog.SURFACE_OPTIONS) {
        assert.equal(Object.isFrozen(opt), true);
        assert.equal(typeof opt.label, "string");
        assert.ok(opt.label.length > 0);
      }

      assert.equal(Object.isFrozen(fieldLog.BRUSH_OPTIONS), true);
      assert.deepEqual(
        fieldLog.BRUSH_OPTIONS.map(o => o.value),
        ["covered", "manageable", "brushy", "bare"]
      );
      for (const opt of fieldLog.BRUSH_OPTIONS) {
        assert.equal(Object.isFrozen(opt), true);
        assert.equal(typeof opt.label, "string");
        assert.ok(opt.label.length > 0);
      }
    });
  });

  describe("normalizeObservation", () => {
    it("applies safe defaults for missing or malformed input", () => {
      const before = Date.now();
      const obs = fieldLog.normalizeObservation(null);
      const after = Date.now();

      assert.equal(typeof obs.id, "string");
      assert.ok(obs.id.length > 0);
      assert.ok(obs.ts >= before && obs.ts <= after);
      assert.equal(obs.poleDepthIn, null);
      assert.equal(obs.bootPenIn, null);
      assert.equal(obs.snodasAtLogIn, null);
      assert.equal(obs.surface, "packed");
      assert.equal(obs.brush, "manageable");
      assert.equal(obs.note, "");
    });

    it("preserves valid numeric values including 0 and clamps note length", () => {
      const longNote = `  ${"a".repeat(320)}  `;
      const obs = fieldLog.normalizeObservation({
        id: "obs-123",
        ts: 1736900000000,
        poleDepthIn: 0,
        bootPenIn: "6.25",
        snodasAtLogIn: 14.5,
        surface: "wind_packed",
        brush: "covered",
        note: longNote
      });

      assert.equal(obs.id, "obs-123");
      assert.equal(obs.ts, 1736900000000);
      assert.equal(obs.poleDepthIn, 0);
      assert.equal(obs.bootPenIn, 6.25);
      assert.equal(obs.snodasAtLogIn, 14.5);
      assert.equal(obs.surface, "wind_packed");
      assert.equal(obs.brush, "covered");
      assert.equal(obs.note.length, 280);
    });

    it("rejects negative, NaN, Infinity, boolean, and empty-string numerics and unknown enums", () => {
      const obs = fieldLog.normalizeObservation({
        ts: -10,
        poleDepthIn: -5,
        bootPenIn: Infinity,
        snodasAtLogIn: "",
        surface: "ice_rink",
        brush: "jungle",
        note: 42
      });

      assert.ok(Number.isFinite(obs.ts) && obs.ts > 0);
      assert.equal(obs.poleDepthIn, null);
      assert.equal(obs.bootPenIn, null);
      assert.equal(obs.snodasAtLogIn, null);
      assert.equal(obs.surface, "packed");
      assert.equal(obs.brush, "manageable");
      assert.equal(obs.note, "");
    });
  });

  describe("addObservation / getObservations / deleteObservation", () => {
    it("prepends newest-first without mutating original map or array and caps at 50", () => {
      const initial = { other: [{ id: "keep" }] };
      const afterFirst = fieldLog.addObservation(initial, "zone-a", { id: "obs1", ts: 1000, poleDepthIn: 20 });
      const afterSecond = fieldLog.addObservation(afterFirst, "zone-a", { id: "obs2", ts: 2000, poleDepthIn: 24 });

      assert.deepEqual(fieldLog.getObservations(initial, "zone-a"), []);
      assert.equal(fieldLog.getObservations(afterFirst, "zone-a").length, 1);
      assert.deepEqual(
        fieldLog.getObservations(afterSecond, "zone-a").map(o => o.id),
        ["obs2", "obs1"]
      );
      assert.equal(fieldLog.getObservations(afterSecond, "other")[0].id, "keep");

      let map = {};
      for (let i = 1; i <= 55; i++) {
        map = fieldLog.addObservation(map, "zone-cap", { id: `o${i}`, ts: i });
      }
      const capped = fieldLog.getObservations(map, "zone-cap");
      assert.equal(capped.length, 50);
      assert.equal(capped[0].id, "o55");
      assert.equal(capped[49].id, "o6");
    });

    it("returns a shallow copy when targetKey is invalid or unsafe", () => {
      const orig = { a: [{ id: "x" }] };
      assert.deepEqual(fieldLog.addObservation(orig, "", { id: "y" }), orig);
      assert.notEqual(fieldLog.addObservation(orig, "   ", { id: "y" }), orig);
      assert.deepEqual(fieldLog.addObservation(orig, "__proto__", { id: "y" }), orig);
      assert.deepEqual(fieldLog.getObservations(orig, "__proto__"), []);
      assert.deepEqual(fieldLog.getObservations(null, "a"), []);
    });

    it("deletes matching observation immutably and removes empty key", () => {
      const map = {
        z1: [{ id: "a" }, { id: "b" }],
        z2: [{ id: "only" }]
      };
      const updated = fieldLog.deleteObservation(map, "z1", "a");
      assert.deepEqual(map.z1.map(o => o.id), ["a", "b"]);
      assert.deepEqual(updated.z1.map(o => o.id), ["b"]);

      const emptied = fieldLog.deleteObservation(updated, "z2", "only");
      assert.equal(Object.prototype.hasOwnProperty.call(emptied, "z2"), false);
      assert.deepEqual(fieldLog.getObservations(emptied, "z2"), []);
      assert.deepEqual(fieldLog.deleteObservation(map, "z1", ""), map);
      assert.deepEqual(fieldLog.deleteObservation(null, "z1", "a"), {});
    });
  });

  describe("computeBiasCalibration", () => {
    it("returns unready states for 0 or 1 paired entries and ignores snodas < 1", () => {
      assert.deepEqual(fieldLog.computeBiasCalibration([]), {
        ready: false,
        count: 0,
        ratio: 1,
        offsetIn: 0,
        label: "Log 2+ pole depths to calibrate"
      });

      const onePaired = [
        { poleDepthIn: 18, snodasAtLogIn: 15 },
        { poleDepthIn: 12, snodasAtLogIn: null },
        { poleDepthIn: null, snodasAtLogIn: 10 },
        { poleDepthIn: 5, snodasAtLogIn: 0.5 }
      ];
      assert.deepEqual(fieldLog.computeBiasCalibration(onePaired), {
        ready: false,
        count: 1,
        ratio: 1,
        offsetIn: 0,
        label: "Need 1 more paired log"
      });
    });

    it("computes median positive, negative, and matching SNODAS calibrations", () => {
      const pos = fieldLog.computeBiasCalibration([
        { poleDepthIn: 12.8, snodasAtLogIn: 10 }, // 1.28, +2.8
        { poleDepthIn: 25.6, snodasAtLogIn: 20 }, // 1.28, +5.6
        { poleDepthIn: 30.0, snodasAtLogIn: 15 }  // 2.00, +15.0 (outlier)
      ]);
      assert.equal(pos.ready, true);
      assert.equal(pos.count, 3);
      assert.equal(pos.ratio, 1.28);
      assert.equal(pos.offsetIn, 5.6);
      assert.equal(pos.pctDiff, 28);
      assert.equal(pos.label, "+28% vs SNODAS (3 logs)");

      const neg = fieldLog.computeBiasCalibration([
        { poleDepthIn: 8.8, snodasAtLogIn: 10 },
        { poleDepthIn: 17.6, snodasAtLogIn: 20 }
      ]);
      assert.equal(neg.ready, true);
      assert.equal(neg.count, 2);
      assert.equal(neg.ratio, 0.88);
      assert.equal(neg.offsetIn, -1.8);
      assert.equal(neg.pctDiff, -12);
      assert.equal(neg.label, "-12% vs SNODAS (2 logs)");

      const exact = fieldLog.computeBiasCalibration([
        { poleDepthIn: 15, snodasAtLogIn: 15 },
        { poleDepthIn: 20, snodasAtLogIn: 20 }
      ]);
      assert.equal(exact.ready, true);
      assert.equal(exact.pctDiff, 0);
      assert.equal(exact.label, "Matches SNODAS (±0%, 2 logs)");
    });

    it("clamps extreme median ratios to [0.3, 3.0]", () => {
      const high = fieldLog.computeBiasCalibration([
        { poleDepthIn: 50, snodasAtLogIn: 5 },
        { poleDepthIn: 60, snodasAtLogIn: 5 }
      ]);
      assert.equal(high.ratio, 3.0);
      assert.equal(high.pctDiff, 200);

      const low = fieldLog.computeBiasCalibration([
        { poleDepthIn: 1, snodasAtLogIn: 10 },
        { poleDepthIn: 0, snodasAtLogIn: 10 }
      ]);
      assert.equal(low.ratio, 0.3);
      assert.equal(low.pctDiff, -70);
    });
  });

  describe("formatTripPlanText", () => {
    it("formats full imperial trip plan cleanly", () => {
      const text = fieldLog.formatTripPlanText({
        name: "Highland Forest",
        zone: "Fabius, NY",
        lat: 42.78512,
        lon: -75.95129,
        baseIn: 22,
        adjNote: "+20% local bias",
        score: 84,
        scoreTier: "Prime",
        scoreReason: "deep pack & fresh powder",
        surfaceLabel: "Powder",
        windLabel: "8 mph NW",
        slrLabel: "Dry powder (18:1)",
        snow48In: 6.5,
        snow10In: 14,
        nwsEvents: ["Lake Effect Snow Warning", "Wind Advisory"],
        bestWindow: "Sat 8am–1pm",
        url: "https://example.com/#pin=highland"
      }, true);

      assert.ok(text.includes("Highland Forest (Fabius, NY)"));
      assert.ok(text.includes("42.7851, -75.9513"));
      assert.ok(text.includes("Base: 22 in (+20% local bias)"));
      assert.ok(text.includes("Score: 84/100 (Prime) — deep pack & fresh powder"));
      assert.ok(text.includes("48h: 6.5 in"));
      assert.ok(text.includes("10d: 14 in"));
      assert.ok(text.includes("Surface: Powder"));
      assert.ok(text.includes("Quality: Dry powder (18:1)"));
      assert.ok(text.includes("Wind: 8 mph NW"));
      assert.ok(text.includes("Best window: Sat 8am–1pm"));
      assert.ok(text.includes("NWS Alerts: Lake Effect Snow Warning, Wind Advisory"));
      assert.ok(text.includes("https://example.com/#pin=highland"));
      assert.ok(!/undefined|null|NaN/i.test(text));
    });

    it("converts depths to cm when isImp is false and omits missing fields", () => {
      const text = fieldLog.formatTripPlanText({
        name: "Tug Hill",
        baseIn: 10,
        snow48In: 2,
        snow10In: undefined,
        score: null,
        nwsEvents: [],
        url: ""
      }, false);

      assert.ok(text.includes("Tug Hill"));
      assert.ok(text.includes("Base: 25 cm"));
      assert.ok(text.includes("48h: 5.1 cm"));
      assert.ok(!text.includes("10d:"));
      assert.ok(!text.includes("Score:"));
      assert.ok(!text.includes("Alerts:"));
      assert.ok(!/undefined|null|NaN/i.test(text));
    });

    it("returns empty string for empty or null payload", () => {
      assert.equal(fieldLog.formatTripPlanText(null), "");
      assert.equal(fieldLog.formatTripPlanText({}), "");
    });
  });

  describe("encodeDeepLink / decodeDeepLink", () => {
    it("round-trips tour, pin, and ll deep links including special characters", () => {
      const tourLink = fieldLog.encodeDeepLink({ type: "tour", id: "bear swamp/east 1" });
      assert.equal(tourLink, "#tour=bear%20swamp%2Feast%201");
      assert.deepEqual(fieldLog.decodeDeepLink(tourLink), { type: "tour", id: "bear swamp/east 1" });

      const pinLink = fieldLog.encodeDeepLink({ type: "pin", id: "pin-42" });
      assert.equal(pinLink, "#pin=pin-42");
      assert.deepEqual(fieldLog.decodeDeepLink(pinLink), { type: "pin", id: "pin-42" });

      const llZoom = fieldLog.encodeDeepLink({ type: "ll", lat: 42.7418, lon: -77.4157, zoom: 13 });
      assert.equal(llZoom, "#ll=42.7418,-77.4157,13");
      assert.deepEqual(fieldLog.decodeDeepLink(llZoom), { type: "ll", lat: 42.7418, lon: -77.4157, zoom: 13 });

      const llNoZoom = fieldLog.encodeDeepLink({ type: "ll", lat: 42.7418, lon: -77.4157 });
      assert.equal(llNoZoom, "#ll=42.7418,-77.4157");
      assert.deepEqual(fieldLog.decodeDeepLink(llNoZoom), { type: "ll", lat: 42.7418, lon: -77.4157, zoom: null });
    });

    it("returns empty string for invalid encode inputs and null for invalid decode inputs", () => {
      assert.equal(fieldLog.encodeDeepLink(null), "");
      assert.equal(fieldLog.encodeDeepLink({ type: "unknown", id: "x" }), "");
      assert.equal(fieldLog.encodeDeepLink({ type: "tour", id: "   " }), "");
      assert.equal(fieldLog.encodeDeepLink({ type: "ll", lat: 95, lon: -77 }), "");
      assert.equal(fieldLog.encodeDeepLink({ type: "ll", lat: 42, lon: 190 }), "");

      assert.equal(fieldLog.decodeDeepLink(""), null);
      assert.equal(fieldLog.decodeDeepLink("#"), null);
      assert.equal(fieldLog.decodeDeepLink("#tour="), null);
      assert.equal(fieldLog.decodeDeepLink("#tour=%E0%A4%A"), null);
      assert.equal(fieldLog.decodeDeepLink("#foo=bar"), null);
      assert.equal(fieldLog.decodeDeepLink("#ll=42.7"), null);
      assert.equal(fieldLog.decodeDeepLink("#ll=99,-77,12"), null);
      assert.equal(fieldLog.decodeDeepLink("#ll=42,-77,bad"), null);
      assert.equal(fieldLog.decodeDeepLink("#ll=42,-77,30"), null);
    });
  });
});
