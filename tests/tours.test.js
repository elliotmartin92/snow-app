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

describe("computeZoneCentroids", () => {
  it("computes centroids and counts for all real zones in routes-data.js", () => {
    const centroids = tours.computeZoneCentroids(data.routes);
    assert.equal(Object.keys(centroids).length, data.zones.length);

    let totalCount = 0;
    for (const z of data.zones) {
      const c = centroids[z.name];
      assert.ok(c, `missing centroid for zone ${z.name}`);
      assert.equal(c.count, z.routeCount, `count mismatch for ${z.name}`);
      assert.ok(Number.isFinite(c.lat) && c.lat > 40 && c.lat < 46, `${z.name} lat out of range: ${c.lat}`);
      assert.ok(Number.isFinite(c.lon) && c.lon > -81 && c.lon < -72, `${z.name} lon out of range: ${c.lon}`);
      totalCount += c.count;
    }
    assert.equal(totalCount, data.routes.length);

    // Spot-check Adirondacks arithmetic mean against manual computation
    const adkRoutes = data.routes.filter(r => r.zone === "Adirondacks");
    const expectedLat = adkRoutes.reduce((s, r) => s + 0.5 * (r.basePt[0] + r.topPt[0]), 0) / adkRoutes.length;
    const expectedLon = adkRoutes.reduce((s, r) => s + 0.5 * (r.basePt[1] + r.topPt[1]), 0) / adkRoutes.length;
    assert.ok(Math.abs(centroids.Adirondacks.lat - expectedLat) < 1e-10);
    assert.ok(Math.abs(centroids.Adirondacks.lon - expectedLon) < 1e-10);

    // Sanity check geography: Adirondacks is north and east of Pennsylvania
    assert.ok(centroids.Adirondacks.lat > centroids.Pennsylvania.lat);
    assert.ok(centroids.Adirondacks.lon > centroids.Pennsylvania.lon);
  });

  it("handles empty inputs, missing/invalid coords, and latlngs[0] fallback", () => {
    assert.deepEqual(tours.computeZoneCentroids([]), {});
    assert.deepEqual(tours.computeZoneCentroids(null), {});
    assert.deepEqual(tours.computeZoneCentroids(undefined), {});

    const synthetic = [
      null,
      { zone: "", basePt: [42, -75], topPt: [43, -76] },
      // Valid basePt + topPt -> midpoint (42.5, -75.5)
      { zone: "Alpha", basePt: [42, -75], topPt: [43, -76] },
      // Missing basePt/topPt -> fallback to latlngs[0] = (43.5, -74.5)
      { zone: "Alpha", latlngs: [[43.5, -74.5, 500]] },
      // Invalid basePt (NaN) -> fallback to latlngs[0] = (44.0, -76.0)
      { zone: "Alpha", basePt: [NaN, -75], topPt: [43, -76], latlngs: [[44.0, -76.0]] },
      // Null inside basePt should NOT coerce to 0 -> fallback to latlngs[0] = (40.0, -79.0)
      { zone: "Beta", basePt: [null, -79], topPt: [42, -79], latlngs: [[40.0, -79.0]] },
      // String coord inside basePt -> invalid, fallback skipped if latlngs also invalid
      { zone: "InvalidOnly", basePt: ["42", -75], topPt: [43, -76], latlngs: [[Infinity, -75]] },
      // No coords at all -> skipped
      { zone: "InvalidOnly" },
      { zone: "Beta", basePt: [NaN, NaN], topPt: [NaN, NaN], latlngs: [] }
    ];

    const centroids = tours.computeZoneCentroids(synthetic);
    assert.deepEqual(Object.keys(centroids).sort(), ["Alpha", "Beta"]);
    assert.equal(centroids.Alpha.count, 3);
    assert.ok(Math.abs(centroids.Alpha.lat - (42.5 + 43.5 + 44.0) / 3) < 1e-10);
    assert.ok(Math.abs(centroids.Alpha.lon - (-75.5 + -74.5 + -76.0) / 3) < 1e-10);
    assert.deepEqual(centroids.Beta, { lat: 40.0, lon: -79.0, count: 1 });
    assert.equal(centroids.InvalidOnly, undefined);
  });
});

describe("getZoneDistanceKm", () => {
  it("computes haversine distance when both coordinates are finite numbers", () => {
    const centroid = { lat: 44.14, lon: -73.99, count: 3 };
    const syracuse = { lat: 43.0481, lon: -76.1474 };
    const dist = tours.getZoneDistanceKm(centroid, syracuse);
    const expected = tours.haversineKm(syracuse.lat, syracuse.lon, centroid.lat, centroid.lon);
    assert.ok(Number.isFinite(dist) && dist > 150 && dist < 250);
    assert.ok(Math.abs(dist - expected) < 1e-12);
    assert.equal(tours.getZoneDistanceKm(centroid, { lat: centroid.lat, lon: centroid.lon }), 0);
  });

  it("returns null for null, missing, non-finite, or non-numeric coordinates", () => {
    const valid = { lat: 43.0, lon: -76.0 };
    assert.equal(tours.getZoneDistanceKm(null, valid), null);
    assert.equal(tours.getZoneDistanceKm(valid, null), null);
    assert.equal(tours.getZoneDistanceKm(undefined, undefined), null);
    assert.equal(tours.getZoneDistanceKm({ lat: NaN, lon: -76 }, valid), null);
    assert.equal(tours.getZoneDistanceKm(valid, { lat: 43, lon: Infinity }), null);
    assert.equal(tours.getZoneDistanceKm({ lat: "43.0", lon: -76 }, valid), null);
    assert.equal(tours.getZoneDistanceKm(valid, { lat: 43 }), null);
    assert.equal(tours.getZoneDistanceKm({ lat: null, lon: -76 }, valid), null);
  });
});

describe("groupRoutesByZone", () => {
  it("preserves zone ordering from zones metadata with Pennsylvania last", () => {
    const groups = tours.groupRoutesByZone(data.routes, data.zones);
    assert.equal(groups[0].name, data.zones[0].name);
    assert.equal(groups[groups.length - 1].name, "Pennsylvania");
    assert.equal(groups.reduce((sum, g) => sum + g.routes.length, 0), data.routes.length);
  });

  it("attaches computed centroid by default and omits distanceKm when userLocation is absent", () => {
    const expectedCentroids = tours.computeZoneCentroids(data.routes);
    const groups = tours.groupRoutesByZone(data.routes, data.zones);
    for (const g of groups) {
      assert.deepEqual(g.centroid, expectedCentroids[g.name]);
      assert.equal("distanceKm" in g, false);
    }

    const noCoordGroups = tours.groupRoutesByZone([{ id: 1, zone: "EmptyCoords" }]);
    assert.equal(noCoordGroups[0].centroid, null);
    assert.equal("distanceKm" in noCoordGroups[0], false);
  });

  it("uses opts.centroidsByZone override for filtered subsets and falls back when missing", () => {
    const fullCentroids = tours.computeZoneCentroids(data.routes);
    const subset = [
      data.routes.find(r => r.zone === "Adirondacks"),
      { id: 9999, zone: "Synthetic", basePt: [42, -77], topPt: [42.2, -77.2] }
    ];
    const groups = tours.groupRoutesByZone(subset, data.zones, {
      centroidsByZone: { Adirondacks: fullCentroids.Adirondacks }
    });

    const adk = groups.find(g => g.name === "Adirondacks");
    const syn = groups.find(g => g.name === "Synthetic");
    assert.deepEqual(adk.centroid, fullCentroids.Adirondacks);
    assert.deepEqual(syn.centroid, { lat: 42.1, lon: -77.1, count: 1 });
  });

  it("attaches distanceKm when opts.userLocation is passed (including override and invalid cases)", () => {
    const syracuse = { lat: 43.0481, lon: -76.1474 };
    const fullCentroids = tours.computeZoneCentroids(data.routes);
    const subset = [data.routes.find(r => r.zone === "Adirondacks")];

    const groupsWithOverride = tours.groupRoutesByZone(subset, data.zones, {
      centroidsByZone: fullCentroids,
      userLocation: syracuse
    });
    const expectedDist = tours.getZoneDistanceKm(fullCentroids.Adirondacks, syracuse);
    assert.ok(Math.abs(groupsWithOverride[0].distanceKm - expectedDist) < 1e-12);

    const groupsNullLoc = tours.groupRoutesByZone(subset, data.zones, { userLocation: null });
    assert.equal(groupsNullLoc[0].distanceKm, null);

    const groupsBadLoc = tours.groupRoutesByZone(subset, data.zones, { userLocation: { lat: NaN, lon: -76 } });
    assert.equal(groupsBadLoc[0].distanceKm, null);

    const groupsNoCentroid = tours.groupRoutesByZone([{ id: 1, zone: "EmptyCoords" }], [], { userLocation: syracuse });
    assert.equal(groupsNoCentroid[0].centroid, null);
    assert.equal(groupsNoCentroid[0].distanceKm, null);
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
