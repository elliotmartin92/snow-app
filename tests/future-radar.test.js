"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fr = require("../js/future-radar.js");

describe("future-radar.js", () => {
  describe("constants", () => {
    it("targets IEM HRRR refp.cgi WMS endpoint with expected bounds", () => {
      assert.equal(fr.IEM_HRRR_WMS_URL, "https://mesonet.agron.iastate.edu/cgi-bin/wms/hrrr/refp.cgi");
      assert.equal(fr.MIN_HOUR, 1);
      assert.equal(fr.MAX_HOUR, 18);
      assert.equal(fr.DEFAULT_FRAME_MS, 900);
      assert.ok(fr.ERROR_THRESHOLD > 0 && fr.ERROR_THRESHOLD <= 1);
      assert.ok(fr.IEM_ATTRIBUTION_HTML.includes("https://mesonet.agron.iastate.edu/"));
    });
  });

  describe("hourToLayerName", () => {
    it("maps forecast hours 1..18 to zero-padded minute layer names", () => {
      assert.equal(fr.hourToLayerName(1), "refp_0060");
      assert.equal(fr.hourToLayerName(2), "refp_0120");
      assert.equal(fr.hourToLayerName(12), "refp_0720");
      assert.equal(fr.hourToLayerName(18), "refp_1080");
    });

    it("clamps and rounds out-of-range or non-integer inputs", () => {
      assert.equal(fr.hourToLayerName(0), "refp_0060");
      assert.equal(fr.hourToLayerName(-5), "refp_0060");
      assert.equal(fr.hourToLayerName(24), "refp_1080");
      assert.equal(fr.hourToLayerName(3.6), "refp_0240");
      assert.equal(fr.hourToLayerName(NaN), "refp_0060");
      assert.equal(fr.hourToLayerName(null), "refp_0060");
    });
  });

  describe("buildFrames", () => {
    it("builds hourly frames rounded up from mid-hour timestamps", () => {
      const now = new Date(2026, 0, 15, 14, 25, 0, 0); // local Thu 2:25 PM -> base 3:00 PM
      const frames = fr.buildFrames(12, now);
      assert.equal(frames.length, 12);

      assert.equal(frames[0].hour, 1);
      assert.equal(frames[0].minutes, 60);
      assert.equal(frames[0].layer, "refp_0060");
      assert.equal(frames[0].label, "+1h");
      assert.equal(frames[0].validLabel, "Thu 4 PM");

      assert.equal(frames[11].hour, 12);
      assert.equal(frames[11].minutes, 720);
      assert.equal(frames[11].layer, "refp_0720");
      assert.equal(frames[11].label, "+12h");
      assert.equal(frames[11].validLabel, "Fri 3 AM");
    });

    it("does not add an extra hour when already on the exact top of hour", () => {
      const exact = new Date(2026, 0, 15, 10, 0, 0, 0); // local Thu 10:00 AM
      const frames = fr.buildFrames(18, exact);
      assert.equal(frames.length, 18);
      assert.equal(frames[0].validLabel, "Thu 11 AM");
      assert.equal(frames[17].layer, "refp_1080");
      assert.equal(frames[17].label, "+18h");
      assert.equal(frames[17].validLabel, "Fri 4 AM");
    });

    it("clamps maxHour above MAX_HOUR and below MIN_HOUR", () => {
      const now = new Date(2026, 0, 15, 12, 0, 0, 0);
      assert.equal(fr.buildFrames(99, now).length, 18);
      assert.equal(fr.buildFrames(0, now).length, 1);
    });
  });

  describe("getWmsParams", () => {
    it("returns WMS 1.1.1 transparent PNG params for the requested hour", () => {
      const params = fr.getWmsParams(6);
      assert.equal(params.layers, "refp_0360");
      assert.equal(params.format, "image/png");
      assert.equal(params.transparent, true);
      assert.equal(params.version, "1.1.1");
      assert.equal(params.styles, "");
      assert.equal(params.uppercase, true);
      assert.equal(params.opacity, 0.6);
      assert.equal(params.maxZoom, 14);
      assert.ok(params.attribution.includes("mesonet.agron.iastate.edu"));
    });

    it("allows safe overrides without mutating defaults", () => {
      const params = fr.getWmsParams(2, { opacity: 0.75, pane: "overlayPane" });
      assert.equal(params.layers, "refp_0120");
      assert.equal(params.opacity, 0.75);
      assert.equal(params.pane, "overlayPane");
      assert.equal(fr.getWmsParams(2).opacity, 0.6);
    });
  });

  describe("nextFrameIndex", () => {
    it("advances and wraps around cleanly", () => {
      assert.equal(fr.nextFrameIndex(0, 18), 1);
      assert.equal(fr.nextFrameIndex(5, 18), 6);
      assert.equal(fr.nextFrameIndex(17, 18), 0);
      assert.equal(fr.nextFrameIndex(0, 1), 0);
    });

    it("handles invalid inputs safely", () => {
      assert.equal(fr.nextFrameIndex(0, 0), 0);
      assert.equal(fr.nextFrameIndex(3, -1), 0);
      assert.equal(fr.nextFrameIndex(-2, 12), 0);
      assert.equal(fr.nextFrameIndex(NaN, 12), 0);
    });
  });

  describe("classifyErrorStatus", () => {
    it("classifies ok, degraded, and unavailable states from tile error ratios", () => {
      assert.equal(fr.classifyErrorStatus(0, 6), "ok");
      assert.equal(fr.classifyErrorStatus(0, 0), "ok");
      assert.equal(fr.classifyErrorStatus(1, 6), "degraded");
      assert.equal(fr.classifyErrorStatus(2, 4), "degraded");
      assert.equal(fr.classifyErrorStatus(3, 5), "unavailable"); // 0.6 >= ERROR_THRESHOLD
      assert.equal(fr.classifyErrorStatus(4, 4), "unavailable");
      assert.equal(fr.classifyErrorStatus(2, 0), "unavailable");
    });
  });

  describe("formatRadarStatus", () => {
    it("formats unavailable, degraded, loading, active, and idle messages", () => {
      assert.equal(
        fr.formatRadarStatus({ hour: 3, validLabel: "Thu 5 PM", errorState: "unavailable" }),
        "Future radar temporarily unavailable (IEM HRRR busy)"
      );
      assert.equal(
        fr.formatRadarStatus({ hour: 3, validLabel: "Thu 5 PM", errorState: "degraded" }),
        "Some radar tiles failed for +3h (IEM HRRR busy)"
      );
      assert.equal(
        fr.formatRadarStatus({ errorState: "degraded" }),
        "Some radar tiles failed (IEM HRRR busy)"
      );
      assert.equal(
        fr.formatRadarStatus({ hour: 4, validLabel: "Thu 6 PM", loading: true }),
        "Loading +4h (~Thu 6 PM)…"
      );
      assert.equal(
        fr.formatRadarStatus({ hour: 4, validLabel: "Thu 6 PM", loading: false, errorState: "ok" }),
        "HRRR +4h (~Thu 6 PM)"
      );
      assert.equal(
        fr.formatRadarStatus({ frameCount: 18 }),
        "Ready (18 hourly frames)"
      );
      assert.equal(fr.formatRadarStatus({}), "Ready");
    });

    it("includes model run init label, forecast hour tag, and product label when provided", () => {
      assert.equal(
        fr.formatRadarStatus({ hour: 1, forecastHour: 3, initLabel: "20Z", product: "refp", loading: false, errorState: "ok" }),
        "Precip Type +1h · 20Z run · F03"
      );
      assert.equal(
        fr.formatRadarStatus({ hour: 4, forecastHour: 6, initLabel: "20Z", product: "refd", loading: false, errorState: "ok" }),
        "Composite dBZ +4h · 20Z run · F06"
      );
    });
  });

  describe("TMS helpers & model_init_utc alignment", () => {
    it("builds cached IEM TMS tile URLs for REFP and REFD", () => {
      assert.equal(
        fr.getTileUrlTemplate("refp", 60),
        "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/hrrr::REFP-F0060-0/{z}/{x}/{y}.png"
      );
      assert.equal(
        fr.getTileUrlTemplate("refd", 360),
        "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/hrrr::REFD-F0360-0/{z}/{x}/{y}.png"
      );
      assert.equal(
        fr.getTileUrlTemplate("invalid", 120),
        "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/hrrr::REFP-F0120-0/{z}/{x}/{y}.png"
      );
    });

    it("parses model_init_utc metadata safely", () => {
      const parsed = fr.parseModelInitMeta({ model_init_utc: "2026-12-29T20:00:00Z" });
      assert.equal(parsed.initLabel, "20Z");
      assert.equal(parsed.initIso, "2026-12-29T20:00:00.000Z");
      assert.equal(fr.parseModelInitMeta({}), null);
      assert.equal(fr.parseModelInitMeta({ model_init_utc: "not-a-date" }), null);
    });

    it("aligns frames to the first upcoming hour when initDate is older than now", () => {
      const initDate = new Date("2026-12-29T20:00:00Z");
      const now = new Date("2026-12-29T22:40:00Z"); // 2.67h after init -> F03 is first future frame
      const frames = fr.buildFrames(18, now, { initDate, product: "refd" });
      assert.equal(frames.length, 16); // F03..F18
      assert.equal(frames[0].hour, 1);
      assert.equal(frames[0].forecastHour, 3);
      assert.equal(frames[0].minutes, 180);
      assert.equal(frames[0].layer, "refp_0180");
      assert.equal(frames[0].validIso, "2026-12-29T23:00:00.000Z");
      assert.ok(frames[0].tileUrl.includes("hrrr::REFD-F0180-0"));
      assert.equal(frames[15].forecastHour, 18);
      assert.equal(frames[15].minutes, 1080);
    });
  });
});
