"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const units = require("../js/units.js");

describe("units.js", () => {
  describe("esc", () => {
    it("escapes HTML special characters", () => {
      assert.equal(
        units.esc(`<script attr="a" single='b'>&</script>`),
        "&lt;script attr=&quot;a&quot; single=&#39;b&#39;&gt;&amp;&lt;/script&gt;"
      );
    });

    it("handles null, undefined, and numbers", () => {
      assert.equal(units.esc(null), "");
      assert.equal(units.esc(undefined), "");
      assert.equal(units.esc(42), "42");
    });
  });

  describe("safeHttpUrl", () => {
    it("accepts http and https URLs and trims whitespace", () => {
      assert.equal(units.safeHttpUrl("  https://example.com/snow?x=1 "), "https://example.com/snow?x=1");
      assert.equal(units.safeHttpUrl("http://resort.local/report"), "http://resort.local/report");
    });

    it("rejects unsafe protocols and invalid inputs", () => {
      assert.equal(units.safeHttpUrl("javascript:alert(1)"), null);
      assert.equal(units.safeHttpUrl("data:text/html,<script>"), null);
      assert.equal(units.safeHttpUrl("ftp://example.com/file"), null);
      assert.equal(units.safeHttpUrl("not a url"), null);
      assert.equal(units.safeHttpUrl(""), null);
      assert.equal(units.safeHttpUrl(null), null);
      assert.equal(units.safeHttpUrl(123), null);
    });
  });

  describe("slugify", () => {
    it("normalizes names and appends a 4-char suffix", () => {
      const slug = units.slugify("  Mount Mansfield (Stowe)!  ");
      assert.match(slug, /^mount-mansfield-stowe-[a-z0-9]{1,4}$/);
    });

    it("falls back to spot for empty or punctuation-only names", () => {
      assert.match(units.slugify(""), /^spot-[a-z0-9]{1,4}$/);
      assert.match(units.slugify("!!!"), /^spot-[a-z0-9]{1,4}$/);
    });
  });

  describe("depthFromM and depthNumFromM", () => {
    it("converts meters to inches or centimeters", () => {
      assert.equal(units.depthFromM(1, true, 1), "39.4 in");
      assert.equal(units.depthFromM(1, true, 0), "39 in");
      assert.equal(units.depthFromM(1.25, false, 1), "125.0 cm");
      assert.equal(units.depthFromM(1.25, false, 0), "125 cm");

      assert.ok(Math.abs(units.depthNumFromM(1, true) - 39.3700787) < 1e-6);
      assert.equal(units.depthNumFromM(1.25, false), 125);
    });

    it("handles null and non-finite inputs", () => {
      assert.equal(units.depthFromM(null), "—");
      assert.equal(units.depthFromM(NaN), "—");
      assert.equal(units.depthFromM(Infinity), "—");
      assert.equal(units.depthNumFromM(null), null);
      assert.equal(units.depthNumFromM(NaN, false), null);
    });
  });

  describe("snowFromCm and snowNumFromCm", () => {
    it("converts cm to inches or keeps cm", () => {
      assert.equal(units.snowFromCm(25.4, true, 1), "10.0 in");
      assert.equal(units.snowFromCm(25.4, false, 1), "25.4 cm");
      assert.ok(Math.abs(units.snowNumFromCm(25.4, true) - 10) < 1e-4);
      assert.equal(units.snowNumFromCm(25.4, false), 25.4);
    });

    it("returns dash for snowFromCm and 0 for snowNumFromCm on invalid inputs", () => {
      assert.equal(units.snowFromCm(null), "—");
      assert.equal(units.snowFromCm(Infinity), "—");
      assert.equal(units.snowNumFromCm(null), 0);
      assert.equal(units.snowNumFromCm(NaN, false), 0);
    });
  });

  describe("depthFromIn and depthRangeFromIn", () => {
    it("formats single inch values in imperial and metric", () => {
      assert.equal(units.depthFromIn(24.4, true), "24 in");
      assert.equal(units.depthFromIn(24.4, true, 1), "24.4 in");
      assert.equal(units.depthFromIn(10, false), "25 cm");
      assert.equal(units.depthFromIn(null), "—");
    });

    it("formats ranges, collapsing equal values and handling missing bounds", () => {
      assert.equal(units.depthRangeFromIn(20, 30, true), "20–30 in");
      assert.equal(units.depthRangeFromIn(10, 20, false), "25–51 cm");
      assert.equal(units.depthRangeFromIn(24, 24, true), "24 in");
      assert.equal(units.depthRangeFromIn(null, 30, true), "30 in");
      assert.equal(units.depthRangeFromIn(20, null, true), "20 in");
      assert.equal(units.depthRangeFromIn(null, null, true), null);
    });
  });

  describe("snowRangeFromCm", () => {
    it("formats ranges when spread exceeds threshold and collapses narrow spreads", () => {
      assert.equal(units.snowRangeFromCm(10, 20, true, 1), "3.9–7.9 in");
      assert.equal(units.snowRangeFromCm(10, 20, false, 1), "10.0–20.0 cm");
      // Narrow spread (< 0.15 in or < 0.35 cm) collapses to midpoint
      assert.equal(units.snowRangeFromCm(10, 10.2, true, 1), "4.0 in");
      assert.equal(units.snowRangeFromCm(10, 10.2, false, 1), "10.1 cm");
      assert.equal(units.snowRangeFromCm(null, 10, false, 1), "10.0 cm");
      assert.equal(units.snowRangeFromCm(10, null, false, 1), "10.0 cm");
      assert.equal(units.snowRangeFromCm(null, NaN), "—");
    });
  });

  describe("elevFromM, tempFromC, windFromKmh, precipFromMm", () => {
    it("formats elevation", () => {
      assert.equal(units.elevFromM(1000, true), `${Math.round(1000 * units.M_TO_FT).toLocaleString()} ft`);
      assert.equal(units.elevFromM(1000, false), `${(1000).toLocaleString()} m`);
      assert.equal(units.elevFromM(null), "—");
    });

    it("formats temperature", () => {
      assert.equal(units.tempFromC(0, true), "32°F");
      assert.equal(units.tempFromC(-40, true), "-40°F");
      assert.equal(units.tempFromC(-12.4, false), "-12°C");
      assert.equal(units.tempFromC(undefined), "—");
    });

    it("formats wind speed", () => {
      assert.equal(units.windFromKmh(100, true), "62 mph");
      assert.equal(units.windFromKmh(100.4, false), "100 km/h");
      assert.equal(units.windFromKmh(NaN), "—");
    });

    it("formats precipitation", () => {
      assert.equal(units.precipFromMm(25.4, true), "1.00 in");
      assert.equal(units.precipFromMm(12.34, false), "12.3 mm");
      assert.equal(units.precipFromMm(null), "—");
    });
  });

  describe("compass", () => {
    it("maps cardinal, intercardinal, negative, and wrapped bearings", () => {
      assert.equal(units.compass(0), "N");
      assert.equal(units.compass(22.5), "NNE");
      assert.equal(units.compass(90), "E");
      assert.equal(units.compass(180), "S");
      assert.equal(units.compass(270), "W");
      assert.equal(units.compass(360), "N");
      assert.equal(units.compass(-90), "W");
      assert.equal(units.compass(null), "");
      assert.equal(units.compass(NaN), "");
    });
  });

  describe("haversineKm and distFromKm", () => {
    it("computes great-circle distance and handles invalid coordinates", () => {
      assert.equal(units.haversineKm(44.5, -72.8, 44.5, -72.8), 0);
      const oneDegLat = units.haversineKm(0, 0, 1, 0);
      assert.ok(Math.abs(oneDegLat - 111.195) < 0.1);
      assert.equal(units.haversineKm(44.5, NaN, 45, -73), null);
    });

    it("formats distance in miles or km with precision based on magnitude", () => {
      assert.equal(units.distFromKm(5, true), "3.1 mi");
      assert.equal(units.distFromKm(20, true), "12 mi");
      assert.equal(units.distFromKm(5.24, false), "5.2 km");
      assert.equal(units.distFromKm(25.6, false), "26 km");
      assert.equal(units.distFromKm(null), "—");
    });
  });

  describe("time formatting helpers", () => {
    it("formats relative ages via fmtAge", () => {
      const now = 1_700_000_000_000;
      assert.equal(units.fmtAge(0, now), "");
      assert.equal(units.fmtAge(NaN, now), "");
      assert.equal(units.fmtAge(now - 30_000, now), "just now");
      assert.equal(units.fmtAge(now + 10_000, now), "just now");
      assert.equal(units.fmtAge(now - 5 * 60_000, now), "5m ago");
      assert.equal(units.fmtAge(now - 10 * 3_600_000, now), "10h ago");
      assert.equal(units.fmtAge(now - 72 * 3_600_000, now), "3d ago");
    });

    it("formats clock times via fmtTime", () => {
      assert.equal(units.fmtTime("2026-01-15T00:05"), "12:05 AM");
      assert.equal(units.fmtTime("2026-01-15T12:00"), "12:00 PM");
      assert.equal(units.fmtTime("2026-01-15T15:09"), "3:09 PM");
      assert.equal(units.fmtTime("2026-01-15"), "2026-01-15");
      assert.equal(units.fmtTime(null), "—");
    });

    it("formats short hours via fmtHourShort", () => {
      assert.equal(units.fmtHourShort("2026-01-15T00:00"), "12a");
      assert.equal(units.fmtHourShort("2026-01-15T09:00"), "9a");
      assert.equal(units.fmtHourShort("2026-01-15T12:00"), "12p");
      assert.equal(units.fmtHourShort("2026-01-15T17:30"), "5p");
      assert.equal(units.fmtHourShort("no-time"), "no-time");
      assert.equal(units.fmtHourShort(""), "—");
    });

    it("computes localHourIsoPrefix with and without utcOffsetSeconds", () => {
      const utcMs = Date.UTC(2026, 0, 15, 3, 30, 0);
      assert.equal(units.localHourIsoPrefix(new Date(utcMs), -5 * 3600), "2026-01-14T22");
      assert.equal(units.localHourIsoPrefix(utcMs, 3600), "2026-01-15T04");
      assert.equal(units.localHourIsoPrefix(new Date(utcMs), 0), "2026-01-15T03");

      const local = new Date(2026, 1, 2, 7, 15, 0);
      assert.equal(units.localHourIsoPrefix(local), "2026-02-02T07");
      assert.equal(units.localHourIsoPrefix("invalid"), "");
    });
  });
});
