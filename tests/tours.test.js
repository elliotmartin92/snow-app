"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const tours = require("../js/tours.js");
const data = require("../js/routes-data.js");

describe("routes-data.js export integrity", () => {
  it("contains deduplicated routes with excluded variant/test IDs removed", () => {
    const ids = new Set(data.routes.map(r => r.id));
    assert.ok(data.routes.length >= 30, "expected curated route set");
    for (const badId of [7869, 7712, 5732, 7443]) {
      assert.equal(ids.has(badId), false, `excluded route #${badId} should not be present`);
    }
    for (const keptId of [7721, 7726, 7084, 6491, 7897]) {
      assert.equal(ids.has(keptId), true, `preferred route #${keptId} should be kept`);
    }
  });

  it("has valid elevations and no zero-elevation vertices", () => {
    for (const r of data.routes) {
      assert.ok(Number.isFinite(r.minEleM) && r.minEleM > 0, `${r.name} minEleM`);
      assert.ok(Number.isFinite(r.maxEleM) && r.maxEleM > r.minEleM, `${r.name} maxEleM > minEleM`);
      assert.ok(Array.isArray(r.latlngs) && r.latlngs.length >= 2, `${r.name} latlngs`);
      assert.ok(Array.isArray(r.profile) && r.profile.length >= 2, `${r.name} profile`);
      for (const v of r.latlngs) {
        assert.ok(Number.isFinite(v[2]) && v[2] > 0, `${r.name} has non-positive vertex elev: ${v[2]}`);
      }
    }
  });
  it("has clean display names without known typos or redundant suffixes", () => {
    const bannedPatterns = [
      /snomobile/i,
      /onandaga/i,
      /honeyoe/i,
      /-\s*syracuse\b/i,
      /-\s*fingerlakes\b/i,
      /\(swain\)/i,
      / {2,}/,
      /\s-\s*$/,
    ];
    for (const r of data.routes) {
      assert.equal(r.name, r.name.trim(), `leading/trailing whitespace in "${r.name}"`);
      for (const re of bannedPatterns) {
        assert.equal(re.test(r.name), false, `route #${r.id} "${r.name}" matched ${re}`);
      }
      if (r.rawName !== undefined) {
        assert.notEqual(r.rawName, r.name, `route #${r.id} rawName should only be set when changed`);
      }
    }
    const byId = new Map(data.routes.map(r => [r.id, r]));
    assert.equal(byId.get(7727).name, "Buffalo Ski Club - Snowmobile");
    assert.equal(byId.get(7726).name, "Holiday Valley - Snowmobile");
    assert.equal(byId.get(7724).name, "Honeoye - Snowmobile");
    assert.equal(byId.get(7317).name, "Onondaga");
    assert.equal(byId.get(7321).name, "Powerline 2");
    assert.equal(byId.get(7322).name, "Power Station");
    assert.equal(byId.get(7084).name, "Stid Hill - Old Logger");
    assert.equal(byId.get(6490).name, "Algonquin North Bowl");
    assert.equal(byId.get(7469).name, "Blue Mountain");
  });

  it("has consistent, consolidated zones with Pennsylvania ordered last", () => {
    assert.equal(data.zones.length, 11);
    assert.equal(data.zones[0].name, "Adirondacks");
    assert.equal(data.zones[data.zones.length - 1].name, "Pennsylvania");

    // Verify route counts and maxReliefM match routes array
    const byZone = new Map();
    for (const r of data.routes) {
      if (!byZone.has(r.zone)) byZone.set(r.zone, []);
      byZone.get(r.zone).push(r);
    }
    assert.equal(byZone.size, data.zones.length);
    for (const z of data.zones) {
      const list = byZone.get(z.name);
      assert.ok(list && list.length === z.routeCount, `${z.name} routeCount mismatch`);
      const maxRel = Math.max(...list.map(r => r.reliefM));
      assert.equal(z.maxReliefM, maxRel, `${z.name} maxReliefM mismatch`);
      for (const r of list) {
        assert.equal(r.zoneColor, z.color, `route #${r.id} zoneColor mismatch`);
      }
    }

    // NY zones stay ordered by maxReliefM descending
    const nyZones = data.zones.filter(z => z.name !== "Pennsylvania");
    for (let i = 1; i < nyZones.length; i++) {
      assert.ok(nyZones[i - 1].maxReliefM >= nyZones[i].maxReliefM, `NY zone ordering broken at ${nyZones[i].name}`);
    }
  });
});

describe("filterAndSortRoutes", () => {
  it("filters by search query, zone, min relief, and round-trip", () => {
    const res = tours.filterAndSortRoutes(data.routes, {
      query: "blue",
      zone: "Blue Hill / Buffalo Ski Club",
      minReliefM: 180,
      onlyRoundTrip: true,
      sortBy: "relief"
    });
    assert.equal(res.length, 2);
    assert.ok(res[0].reliefM >= res[1].reliefM);
  });

  it("matches legacy rawName typos during search", () => {
    assert.equal(tours.filterAndSortRoutes(data.routes, { query: "onandaga" })[0]?.id, 7317);
    assert.equal(tours.filterAndSortRoutes(data.routes, { query: "snomobile" })[0]?.id, 7727);
    assert.equal(tours.filterAndSortRoutes(data.routes, { query: "honeyoe" })[0]?.id, 7724);
  });

  it("sorts by distance, slope, elevation, and name", () => {
    const byDist = tours.filterAndSortRoutes(data.routes, { sortBy: "dist" });
    assert.ok(byDist[0].distanceKm >= byDist[byDist.length - 1].distanceKm);

    const bySlope = tours.filterAndSortRoutes(data.routes, { sortBy: "slope" });
    assert.ok(bySlope[0].p90SlopeDeg >= bySlope[bySlope.length - 1].p90SlopeDeg);

    const byElev = tours.filterAndSortRoutes(data.routes, { sortBy: "elev" });
    assert.equal(byElev[0].name, "Algonquin North Bowl");

    const byName = tours.filterAndSortRoutes(data.routes, { sortBy: "name" });
    assert.ok(byName[0].name.localeCompare(byName[1].name) <= 0);
  });
});

describe("groupRoutesByZone", () => {
  it("preserves zone ordering from zones metadata with Pennsylvania last", () => {
    const groups = tours.groupRoutesByZone(data.routes, data.zones);
    assert.equal(groups[0].name, data.zones[0].name);
    assert.equal(groups[groups.length - 1].name, "Pennsylvania");
    assert.equal(groups.reduce((sum, g) => sum + g.routes.length, 0), data.routes.length);
  });
});

describe("routeBaseContext", () => {
  it("flags steep vs mellow pitch and shaded vs sun-exposed aspect", () => {
    const steepN = tours.routeBaseContext({ p90SlopeDeg: 26.5, aspectLabel: "NE" });
    assert.equal(steepN.pitchLabel, "Steep");
    assert.equal(steepN.aspectTone, "good");

    const mellowS = tours.routeBaseContext({ p90SlopeDeg: 9.0, aspectLabel: "SW" });
    assert.equal(mellowS.pitchLabel, "Mellow");
    assert.equal(mellowS.aspectTone, "warn");
  });
});

describe("evaluateFreezeBand", () => {
  it("classifies all_snow, mixed, and all_rain against route elevation band", () => {
    assert.equal(tours.evaluateFreezeBand(250, 300, 600), "all_snow");
    assert.equal(tours.evaluateFreezeBand(450, 300, 600), "mixed");
    assert.equal(tours.evaluateFreezeBand(750, 300, 600), "all_rain");
    assert.equal(tours.evaluateFreezeBand(null, 300, 600), "unknown");
  });
});

describe("getSnodasSamplePoints & snodasRangeSummary", () => {
  it("uses 2 points for routes spanning >= 1 km and 1 point for compact routes", () => {
    const longRoute = data.routes.find(r => r.id === 6490); // Alg N. Bowl
    const shortRoute = data.routes.find(r => r.id === 7715); // Ellison
    const sLong = tours.getSnodasSamplePoints(longRoute);
    const sShort = tours.getSnodasSamplePoints(shortRoute);

    assert.equal(sLong.multiPixel, true);
    assert.equal(sLong.points.length, 2);
    assert.equal(sLong.points[0].key, "base");
    assert.equal(sLong.points[1].key, "top");

    assert.equal(sShort.multiPixel, false);
    assert.equal(sShort.points.length, 1);
    assert.equal(sShort.points[0].key, "mid");
  });

  it("summarizes base vs top SNODAS depth range", () => {
    const range = tours.snodasRangeSummary(0.15, 0.35);
    assert.ok(Math.abs(range.minM - 0.15) < 1e-6);
    assert.ok(Math.abs(range.maxM - 0.35) < 1e-6);
    assert.ok(Math.abs(range.deltaM - 0.20) < 1e-6);
    assert.equal(range.sameValue, false);

    const same = tours.snodasRangeSummary(0.20, 0.202);
    assert.equal(same.sameValue, true);
    assert.equal(tours.snodasRangeSummary(null, null), null);
  });
});

describe("findNearestPlace & isNearSavedPlace", () => {
  it("links near routes to saved places and flags distant routes", () => {
    const places = [
      { id: "blue-hill", name: "Blue Hill", lat: 42.5020, lon: -78.5331 },
      { id: "lab-hollow", name: "Lab Hollow", lat: 42.7860, lon: -76.0460 }
    ];
    const blue = data.routes.find(r => r.id === 7897);
    const adk = data.routes.find(r => r.id === 6490);
    const nBlue = tours.findNearestPlace(blue, places);
    const nAdk = tours.findNearestPlace(adk, places);

    assert.equal(nBlue.place.id, "blue-hill");
    assert.equal(tours.isNearSavedPlace(blue, 25, nBlue.distKm), true);
    assert.equal(tours.isNearSavedPlace(adk, 25, nAdk.distKm), false);
  });
});
