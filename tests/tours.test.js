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
    assert.equal(data.zones.length, 10);
    assert.equal(data.zones[0].name, "Adirondacks");
    assert.equal(data.zones[data.zones.length - 1].name, "Pennsylvania");
    assert.equal(data.zones.some(z => z.name === "Sutton Hill"), false, "Sutton Hill should be consolidated into Rochester Parks");

    const sutton = data.routes.find(r => r.id === 7707);
    assert.ok(sutton, "expected route #7707 (Sutton Hill)");
    assert.equal(sutton.zone, "Rochester Parks");
    assert.equal(sutton.zoneColor, "#0d9488");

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

describe("getRouteDistanceKm", () => {
  it("computes haversine km from userLocation to route midpoint", () => {
    const route = { basePt: [42.0, -76.0, 300], topPt: [43.0, -76.0, 600] };
    const user = { lat: 42.5, lon: -77.0 };
    const expected = tours.haversineKm(user.lat, user.lon, 42.5, -76.0);
    const dist = tours.getRouteDistanceKm(route, user);
    assert.ok(Number.isFinite(dist) && dist > 70 && dist < 90);
    assert.ok(Math.abs(dist - expected) < 1e-12);
    assert.equal(tours.getRouteDistanceKm(route, { lat: 42.5, lon: -76.0 }), 0);
  });

  it("falls back to latlngs[0] when basePt/topPt are missing or invalid", () => {
    const routeFallback = {
      basePt: [NaN, -76.0],
      topPt: [43.0, -76.0],
      latlngs: [[43.0, -77.5, 400]]
    };
    const user = { lat: 43.0, lon: -76.5 };
    const expected = tours.haversineKm(user.lat, user.lon, 43.0, -77.5);
    assert.ok(Math.abs(tours.getRouteDistanceKm(routeFallback, user) - expected) < 1e-12);
  });

  it("returns null for missing or non-finite route or user coordinates", () => {
    const validRoute = { basePt: [42.0, -76.0], topPt: [42.2, -76.2] };
    const validUser = { lat: 42.1, lon: -76.1 };

    assert.equal(tours.getRouteDistanceKm(null, validUser), null);
    assert.equal(tours.getRouteDistanceKm({}, validUser), null);
    assert.equal(tours.getRouteDistanceKm({ basePt: [NaN, -76], topPt: [42, -76], latlngs: [] }, validUser), null);
    assert.equal(tours.getRouteDistanceKm(validRoute, null), null);
    assert.equal(tours.getRouteDistanceKm(validRoute, undefined), null);
    assert.equal(tours.getRouteDistanceKm(validRoute, { lat: NaN, lon: -76.1 }), null);
    assert.equal(tours.getRouteDistanceKm(validRoute, { lat: 42.1, lon: Infinity }), null);
    assert.equal(tours.getRouteDistanceKm(validRoute, { lat: "42.1", lon: -76.1 }), null);
  });
});

describe("filterAndSortRoutes gps_asc", () => {
  it("sorts ascending by GPS distance, puts missing coords last, and tie-breaks by relief desc", () => {
    const user = { lat: 42.0, lon: -76.0 };
    const routes = [
      { id: 1, name: "Far", reliefM: 500, basePt: [44.0, -76.0], topPt: [44.0, -76.0] },
      { id: 2, name: "NoCoordsHigh", reliefM: 400 },
      { id: 3, name: "NearLow", reliefM: 120, basePt: [42.1, -76.0], topPt: [42.1, -76.0] },
      { id: 4, name: "NearHigh", reliefM: 300, basePt: [42.1, -76.0], topPt: [42.1, -76.0] },
      { id: 5, name: "Mid", reliefM: 200, latlngs: [[42.5, -76.0, 400]] },
      { id: 6, name: "NoCoordsLow", reliefM: 50 }
    ];

    const sorted = tours.filterAndSortRoutes(routes, { sortBy: "gps_asc", userLocation: user });
    assert.deepEqual(sorted.map(r => r.id), [4, 3, 5, 1, 2, 6]);
  });

  it("falls back to relief descending when userLocation is absent or invalid", () => {
    const routes = [
      { id: 1, name: "A", reliefM: 100, basePt: [42.1, -76.0], topPt: [42.1, -76.0] },
      { id: 2, name: "B", reliefM: 350, basePt: [44.0, -76.0], topPt: [44.0, -76.0] },
      { id: 3, name: "C", reliefM: 220, basePt: [43.0, -76.0], topPt: [43.0, -76.0] }
    ];
    assert.deepEqual(
      tours.filterAndSortRoutes(routes, { sortBy: "gps_asc" }).map(r => r.id),
      [2, 3, 1]
    );
    assert.deepEqual(
      tours.filterAndSortRoutes(routes, { sortBy: "gps_asc", userLocation: { lat: NaN, lon: -76 } }).map(r => r.id),
      [2, 3, 1]
    );
  });

  it("orders real routes nearest-first from Syracuse", () => {
    const syracuse = { lat: 43.0481, lon: -76.1474 };
    const sorted = tours.filterAndSortRoutes(data.routes, { sortBy: "gps_asc", userLocation: syracuse });
    const dists = sorted.map(r => tours.getRouteDistanceKm(r, syracuse));
    for (let i = 1; i < dists.length; i++) {
      assert.ok(dists[i - 1] <= dists[i], `expected monotonic GPS order at index ${i}`);
    }
    assert.equal(sorted[0].zone, "Syracuse / Labrador");
  });
});

describe("groupRoutesByZone gps_asc", () => {
  it("sorts zone groups nearest-first, puts null distances last, and tie-breaks by zoneOrder then name", () => {
    const user = { lat: 42.0, lon: -76.0 };
    const routes = [
      { id: 1, zone: "FarZone", basePt: [44.0, -76.0], topPt: [44.0, -76.0] },
      { id: 2, zone: "NoCoordB" },
      { id: 3, zone: "NoCoordA" },
      { id: 4, zone: "TieLater", basePt: [42.5, -76.0], topPt: [42.5, -76.0] },
      { id: 5, zone: "TieFirst", basePt: [42.5, -76.0], topPt: [42.5, -76.0] },
      { id: 6, zone: "NearZone", basePt: [42.1, -76.0], topPt: [42.1, -76.0] }
    ];
    const zoneOrder = ["FarZone", "TieFirst", "TieLater", "NearZone"];

    const gpsGroups = tours.groupRoutesByZone(routes, zoneOrder, { userLocation: user, sortBy: "gps_asc" });
    assert.deepEqual(
      gpsGroups.map(g => g.name),
      ["NearZone", "TieFirst", "TieLater", "FarZone", "NoCoordA", "NoCoordB"]
    );
    assert.equal(gpsGroups[4].distanceKm, null);
    assert.equal(gpsGroups[5].distanceKm, null);

    // Default behavior (no sortBy or non-gps sortBy) preserves zoneOrder
    const defaultGroups = tours.groupRoutesByZone(routes, zoneOrder, { userLocation: user });
    assert.deepEqual(
      defaultGroups.map(g => g.name),
      ["FarZone", "TieFirst", "TieLater", "NearZone", "NoCoordA", "NoCoordB"]
    );
    const otherSortGroups = tours.groupRoutesByZone(routes, zoneOrder, { userLocation: user, sortBy: "relief" });
    assert.deepEqual(
      otherSortGroups.map(g => g.name),
      ["FarZone", "TieFirst", "TieLater", "NearZone", "NoCoordA", "NoCoordB"]
    );
    // sortBy gps_asc without userLocation preserves default order
    const noLocGroups = tours.groupRoutesByZone(routes, zoneOrder, { sortBy: "gps_asc" });
    assert.deepEqual(
      noLocGroups.map(g => g.name),
      ["FarZone", "TieFirst", "TieLater", "NearZone", "NoCoordA", "NoCoordB"]
    );
  });

  it("places Syracuse / Labrador first when grouping real routes from Syracuse", () => {
    const syracuse = { lat: 43.0481, lon: -76.1474 };
    const groups = tours.groupRoutesByZone(data.routes, data.zones, {
      userLocation: syracuse,
      sortBy: "gps_asc"
    });
    assert.equal(groups[0].name, "Syracuse / Labrador");
    for (let i = 1; i < groups.length; i++) {
      assert.ok(groups[i - 1].distanceKm <= groups[i].distanceKm);
    }
  });
});

describe("filterAndSortRoutes max_base", () => {
  it("sorts descending by base depth from a plain object, puts invalid/missing last, and tie-breaks by relief then name", () => {
    const routes = [
      { id: 1, name: "Shallow", reliefM: 500 },
      { id: 2, name: "NullDepth", reliefM: 400 },
      { id: 3, name: "DeepLowRelief", reliefM: 120 },
      { id: 4, name: "DeepHighRelief", reliefM: 300 },
      { id: 5, name: "DeepTieB", reliefM: 300 },
      { id: 6, name: "DeepTieA", reliefM: 300 },
      { id: 7, name: "NaNDepth", reliefM: 350 },
      { id: 8, name: "InfDepth", reliefM: 360 },
      { id: 9, name: "StrDepth", reliefM: 370 },
      { id: 10, name: "ZeroDepth", reliefM: 100 },
      { id: 11, name: "Missing", reliefM: 250 }
    ];
    const baseDepthByRouteId = {
      1: 0.25,
      2: null,
      3: 0.80,
      4: 0.80,
      5: 0.80,
      6: 0.80,
      7: NaN,
      8: Infinity,
      9: "1.50",
      10: 0
    };

    const sorted = tours.filterAndSortRoutes(routes, {
      sortBy: "max_base",
      baseDepthByRouteId
    });
    assert.deepEqual(
      sorted.map(r => r.id),
      [4, 6, 5, 3, 1, 10, 2, 9, 8, 7, 11]
    );
  });

  it("supports Map input for baseDepthByRouteId", () => {
    const routes = [
      { id: 0, name: "ZeroId", reliefM: 100 },
      { id: 1, name: "Mid", reliefM: 200 },
      { id: 2, name: "Missing", reliefM: 400 },
      { id: 3, name: "Deep", reliefM: 150 }
    ];
    const baseMap = new Map([
      [0, 0.90],
      [1, 0.45],
      [3, 0.70]
    ]);

    const sorted = tours.filterAndSortRoutes(routes, {
      sortBy: "max_base",
      baseDepthByRouteId: baseMap
    });
    assert.deepEqual(sorted.map(r => r.id), [0, 3, 1, 2]);
  });

  it("falls back gracefully to relief desc then name asc when baseDepthByRouteId is omitted", () => {
    const routes = [
      { id: 1, name: "Beta", reliefM: 200 },
      { id: 2, name: "Alpha", reliefM: 200 },
      { id: 3, name: "Tall", reliefM: 350 },
      { id: 4, name: "Short", reliefM: 100 }
    ];
    assert.deepEqual(
      tours.filterAndSortRoutes(routes, { sortBy: "max_base" }).map(r => r.id),
      [3, 2, 1, 4]
    );
    assert.deepEqual(
      tours.filterAndSortRoutes(routes, { sortBy: "max_base", baseDepthByRouteId: null }).map(r => r.id),
      [3, 2, 1, 4]
    );
  });
});

describe("groupRoutesByZone max_base", () => {
  it("computes maxBaseM, sorts descending with nulls last, and tie-breaks by zoneOrder then name", () => {
    const routes = [
      { id: 1, zone: "ShallowZone" },
      { id: 2, zone: "ShallowZone" },
      { id: 3, zone: "NullZoneB" },
      { id: 4, zone: "NullZoneA" },
      { id: 5, zone: "TieLater" },
      { id: 6, zone: "TieFirst" },
      { id: 7, zone: "DeepZone" },
      { id: 8, zone: "DeepZone" },
      { id: 9, zone: "ZeroZone" }
    ];
    const zoneOrder = ["ShallowZone", "TieFirst", "TieLater", "DeepZone"];
    const baseDepthByRouteId = {
      1: 0.15,
      2: 0.30,
      3: null,
      4: NaN,
      5: 0.65,
      6: 0.65,
      7: 0.90,
      8: 0.40,
      9: 0
    };

    const groups = tours.groupRoutesByZone(routes, zoneOrder, {
      baseDepthByRouteId,
      sortBy: "max_base"
    });
    assert.deepEqual(
      groups.map(g => g.name),
      ["DeepZone", "TieFirst", "TieLater", "ShallowZone", "ZeroZone", "NullZoneA", "NullZoneB"]
    );
    assert.deepEqual(
      groups.map(g => g.maxBaseM),
      [0.90, 0.65, 0.65, 0.30, 0, null, null]
    );

    // Also supports Map input
    const mapGroups = tours.groupRoutesByZone(routes, zoneOrder, {
      baseDepthByRouteId: new Map(Object.entries(baseDepthByRouteId).map(([k, v]) => [Number(k), v])),
      sortBy: "max_base"
    });
    assert.deepEqual(
      mapGroups.map(g => g.name),
      ["DeepZone", "TieFirst", "TieLater", "ShallowZone", "ZeroZone", "NullZoneA", "NullZoneB"]
    );
    assert.deepEqual(
      mapGroups.map(g => g.maxBaseM),
      [0.90, 0.65, 0.65, 0.30, 0, null, null]
    );
  });

  it("omits maxBaseM when neither baseDepthByRouteId nor sortBy='max_base' is provided", () => {
    const routes = [
      { id: 1, zone: "Alpha" },
      { id: 2, zone: "Beta" }
    ];
    const groups = tours.groupRoutesByZone(routes, ["Beta", "Alpha"]);
    assert.deepEqual(groups.map(g => g.name), ["Beta", "Alpha"]);
    for (const g of groups) {
      assert.equal("maxBaseM" in g, false);
    }

    // Passing sortBy='max_base' without baseDepthByRouteId attaches maxBaseM: null and preserves zoneOrder
    const sortOnly = tours.groupRoutesByZone(routes, ["Beta", "Alpha"], { sortBy: "max_base" });
    assert.deepEqual(sortOnly.map(g => g.name), ["Beta", "Alpha"]);
    assert.deepEqual(sortOnly.map(g => g.maxBaseM), [null, null]);
  });

  it("attaches maxBaseM while preserving default zoneOrder when sortBy is not 'max_base'", () => {
    const routes = [
      { id: 1, zone: "ShallowFirst" },
      { id: 2, zone: "DeepSecond" }
    ];
    const baseDepthByRouteId = { 1: 0.20, 2: 0.95 };

    const defaultGroups = tours.groupRoutesByZone(routes, ["ShallowFirst", "DeepSecond"], {
      baseDepthByRouteId
    });
    assert.deepEqual(defaultGroups.map(g => g.name), ["ShallowFirst", "DeepSecond"]);
    assert.deepEqual(defaultGroups.map(g => g.maxBaseM), [0.20, 0.95]);

    const reliefGroups = tours.groupRoutesByZone(routes, ["ShallowFirst", "DeepSecond"], {
      baseDepthByRouteId,
      sortBy: "relief"
    });
    assert.deepEqual(reliefGroups.map(g => g.name), ["ShallowFirst", "DeepSecond"]);
    assert.deepEqual(reliefGroups.map(g => g.maxBaseM), [0.20, 0.95]);
  });
});

describe("getAspectSnowFactor", () => {
  it("returns expected factors for all 8 compass aspects", () => {
    const expected = {
      N: { baselineMult: 1.12, meltMult: 0.72, tone: "good", label: "Shaded (+12% base, slower melt)" },
      NE: { baselineMult: 1.07, meltMult: 0.80, tone: "good", label: "Mostly shaded (+7% base, slower melt)" },
      NW: { baselineMult: 1.07, meltMult: 0.80, tone: "good", label: "Mostly shaded (+7% base, slower melt)" },
      E: { baselineMult: 1.00, meltMult: 1.00, tone: "neutral", label: "Neutral sun exposure" },
      W: { baselineMult: 1.00, meltMult: 1.00, tone: "neutral", label: "Neutral sun exposure" },
      SE: { baselineMult: 0.91, meltMult: 1.22, tone: "warn", label: "Sun-exposed (−9% base, faster melt)" },
      SW: { baselineMult: 0.91, meltMult: 1.22, tone: "warn", label: "Sun-exposed (−9% base, faster melt)" },
      S: { baselineMult: 0.85, meltMult: 1.35, tone: "warn", label: "Full sun (−15% base, faster melt)" }
    };

    for (const [asp, spec] of Object.entries(expected)) {
      const f = tours.getAspectSnowFactor(asp);
      assert.equal(f.aspect, asp);
      assert.equal(f.baselineMult, spec.baselineMult);
      assert.equal(f.meltMult, spec.meltMult);
      assert.equal(f.tone, spec.tone);
      assert.equal(f.label, spec.label);
      assert.ok(typeof f.summary === "string" && f.summary.includes(asp));
    }

    // Returned objects are fresh copies
    const copy = tours.getAspectSnowFactor("N");
    copy.baselineMult = 99;
    assert.equal(tours.getAspectSnowFactor("N").baselineMult, 1.12);
  });

  it("handles lowercase/whitespace, numeric degree fallback, and unknown/flat inputs", () => {
    assert.equal(tours.getAspectSnowFactor("  n  ").aspect, "N");
    assert.equal(tours.getAspectSnowFactor("sw").aspect, "SW");
    assert.equal(tours.getAspectSnowFactor(null, 0).aspect, "N");
    assert.equal(tours.getAspectSnowFactor("", 359).aspect, "N");
    assert.equal(tours.getAspectSnowFactor(undefined, 45).aspect, "NE");
    assert.equal(tours.getAspectSnowFactor(undefined, 90).aspect, "E");
    assert.equal(tours.getAspectSnowFactor(undefined, 135).aspect, "SE");
    assert.equal(tours.getAspectSnowFactor(undefined, 180).aspect, "S");
    assert.equal(tours.getAspectSnowFactor(undefined, 225).aspect, "SW");
    assert.equal(tours.getAspectSnowFactor(undefined, 270).aspect, "W");
    assert.equal(tours.getAspectSnowFactor(undefined, -45).aspect, "NW");

    for (const bad of [null, undefined, "", "FLAT", "—", "unknown"]) {
      const f = tours.getAspectSnowFactor(bad);
      assert.equal(f.baselineMult, 1.00);
      assert.equal(f.meltMult, 1.00);
      assert.equal(f.tone, "neutral");
      assert.equal(f.label, "Unadjusted (mixed/unknown aspect)");
    }
    assert.equal(tours.getAspectSnowFactor(null, NaN).label, "Unadjusted (mixed/unknown aspect)");
  });
});

describe("projectTourBase10d", () => {
  it("diverges N vs E vs S on melt days without inflating positive accumulation days", () => {
    const om = {
      days: [
        { date: "2026-01-10", deltaFromStartM: 0.10, snowfallCm: 10, rainRisk: false, tMaxC: -3, avgFreezeM: 200 },
        { date: "2026-01-11", deltaFromStartM: 0.00, snowfallCm: 0, rainRisk: true, tMaxC: 5, avgFreezeM: 900 },
        { date: "2026-01-12", deltaFromStartM: -0.05, snowfallCm: 0, rainRisk: false, tMaxC: 4, avgFreezeM: 700 }
      ]
    };
    const baseDepthM = 0.50;

    const projN = tours.projectTourBase10d({ baseDepthM, om, aspectLabel: "N" });
    const projE = tours.projectTourBase10d({ baseDepthM, om, aspectLabel: "E" });
    const projS = tours.projectTourBase10d({ baseDepthM, om, aspectLabel: "S" });

    // Baselines scaled by aspect
    assert.ok(Math.abs(projN.adjStartM - 0.56) < 1e-9);
    assert.ok(Math.abs(projE.adjStartM - 0.50) < 1e-9);
    assert.ok(Math.abs(projS.adjStartM - 0.425) < 1e-9);

    // Day 0 (+0.10 m snow): identical adjDeltaM across all aspects (no inflation)
    assert.ok(Math.abs(projN.days[0].adjDeltaM - 0.10) < 1e-9);
    assert.ok(Math.abs(projE.days[0].adjDeltaM - 0.10) < 1e-9);
    assert.ok(Math.abs(projS.days[0].adjDeltaM - 0.10) < 1e-9);

    // Day 1 (-0.10 m melt) & Day 2 (-0.05 m melt): scaled by meltMult
    assert.ok(Math.abs(projN.days[1].adjDeltaM - (-0.072)) < 1e-9);
    assert.ok(Math.abs(projE.days[1].adjDeltaM - (-0.10)) < 1e-9);
    assert.ok(Math.abs(projS.days[1].adjDeltaM - (-0.135)) < 1e-9);

    assert.ok(Math.abs(projN.adjEndM - (0.56 + 0.10 - 0.15 * 0.72)) < 1e-9);
    assert.ok(Math.abs(projE.adjEndM - 0.45) < 1e-9);
    assert.ok(Math.abs(projS.adjEndM - (0.425 + 0.10 - 0.15 * 1.35)) < 1e-9);

    assert.ok(projN.adjEndM > projE.adjEndM && projE.adjEndM > projS.adjEndM);
    assert.ok(Math.abs(projN.rawDelta10M - (-0.05)) < 1e-9);
    assert.ok(Math.abs(projN.adjDelta10M - (projN.adjEndM - projN.adjStartM)) < 1e-9);
    assert.ok(Math.abs(projS.adjPeakM - 0.525) < 1e-9);
    assert.ok(Math.abs(projS.adjMinM - projS.adjEndM) < 1e-9);
  });

  it("clamps depths at 0 and handles negative/NaN daily values safely", () => {
    const om = {
      days: [
        { date: "2026-01-10", deltaFromStartM: -0.50, snowfallCm: NaN, rainRisk: 1, tMaxC: NaN },
        { date: "2026-01-11", deltaFromStartM: NaN, endDepthM: -0.10, snowfallCm: -3 },
        { date: "2026-01-12" }
      ]
    };
    const proj = tours.projectTourBase10d({ baseDepthM: 0.15, om, aspectLabel: "S" });
    assert.equal(proj.rawEndM, 0);
    assert.equal(proj.adjEndM, 0);
    assert.equal(proj.adjMinM, 0);
    assert.equal(proj.days[0].snowfallCm, 0);
    assert.equal(proj.days[0].tMaxC, null);
    assert.equal(proj.days[0].rainRisk, true);
    assert.equal(proj.days[1].snowfallCm, 0);
    assert.equal(proj.days[2].rawBaseM, 0);
    assert.equal(proj.days[2].adjBaseM, 0);
  });

  it("falls back to endDepthM when deltaFromStartM is absent", () => {
    const om = {
      days: [
        { date: "2026-01-10", endDepthM: 0.45 },
        { date: "2026-01-11", endDepthM: 0.35 }
      ]
    };
    const proj = tours.projectTourBase10d({ baseDepthM: 0.40, om, aspectLabel: "N" });
    assert.ok(Math.abs(proj.days[0].rawDeltaM - 0.05) < 1e-9);
    assert.ok(Math.abs(proj.days[0].adjDeltaM - 0.05) < 1e-9);
    assert.ok(Math.abs(proj.days[1].rawDeltaM - (-0.10)) < 1e-9);
    assert.ok(Math.abs(proj.days[1].adjDeltaM - (-0.072)) < 1e-9);
  });

  it("handles empty/missing days, om.current.snowDepthM fallback, and missing depth returning null", () => {
    const emptyProj = tours.projectTourBase10d({ baseDepthM: 0.30, om: { days: [] }, aspectLabel: "N" });
    assert.equal(emptyProj.rawStartM, 0.30);
    assert.ok(Math.abs(emptyProj.adjStartM - 0.336) < 1e-9);
    assert.equal(emptyProj.rawEndM, 0.30);
    assert.ok(Math.abs(emptyProj.adjEndM - 0.336) < 1e-9);
    assert.deepEqual(emptyProj.days, []);

    const noOmProj = tours.projectTourBase10d({ baseDepthM: 0.25 });
    assert.equal(noOmProj.rawStartM, 0.25);
    assert.equal(noOmProj.adjStartM, 0.25);
    assert.deepEqual(noOmProj.days, []);

    const fallbackProj = tours.projectTourBase10d({
      baseDepthM: null,
      om: { current: { snowDepthM: 0.40 }, days: [] },
      aspectLabel: "S"
    });
    assert.equal(fallbackProj.rawStartM, 0.40);
    assert.ok(Math.abs(fallbackProj.adjStartM - 0.34) < 1e-9);

    assert.equal(tours.projectTourBase10d({ baseDepthM: null, om: null }), null);
    assert.equal(tours.projectTourBase10d({ baseDepthM: NaN, om: { days: [] } }), null);
    assert.equal(tours.projectTourBase10d({ baseDepthM: -0.2, om: { days: [] } }), null);
    assert.equal(tours.projectTourBase10d(), null);
  });

  it("integrates with real routes for aspect, elevation freezeBand, and caps at 10 days", () => {
    const northRoute = data.routes.find(r => r.id === 7897); // Blue Hill - 1, N, 395..613.7 m
    const southRoute = data.routes.find(r => r.id === 7722); // South Hill - Turbine, S, 455.2..590.9 m
    const days = Array.from({ length: 12 }, (_, i) => ({
      date: `2026-01-${String(i + 1).padStart(2, "0")}`,
      deltaFromStartM: i < 2 ? 0.05 * (i + 1) : 0.10 - 0.03 * (i - 1),
      snowfallCm: i < 2 ? 5 : 0,
      rainRisk: i === 4,
      tMaxC: i < 2 ? -4 : 3,
      avgFreezeM: i === 0 ? 300 : (i === 1 ? 500 : 800)
    }));
    const om = { days };

    const pN = tours.projectTourBase10d({ baseDepthM: 0.60, om, route: northRoute });
    const pS = tours.projectTourBase10d({ baseDepthM: 0.60, om, route: southRoute });

    assert.equal(pN.aspect.aspect, "N");
    assert.equal(pS.aspect.aspect, "S");
    assert.equal(pN.days.length, 10);
    assert.equal(pN.days[0].freezeBand, "all_snow");
    assert.equal(pN.days[1].freezeBand, "mixed");
    assert.equal(pN.days[2].freezeBand, "all_rain");
    assert.ok(pN.adjEndM > pS.adjEndM);

    // Explicit aspectDeg overrides route.aspectLabel when aspectLabel omitted
    const pOverride = tours.projectTourBase10d({ baseDepthM: 0.60, om, aspectDeg: 180, route: northRoute });
    assert.equal(pOverride.aspect.aspect, "S");
  });

  it("uses computeDynamicAspectFactor when pastDays is provided and weights forecast melt by shortwaveMj", () => {
    const sunnyWarm = Array.from({ length: 5 }, (_, i) => ({
      date: `2026-12-2${i + 1}`,
      tMaxC: 6,
      tMinC: 0,
      snowfallCm: 0,
      precipMm: 0,
      shortwaveMj: 7.5
    }));
    const om = {
      days: [
        // Day 0: fresh snow (never inflated or scaled)
        { date: "2026-12-30", deltaFromStartM: 0.10, snowfallCm: 10, tMaxC: -3, shortwaveMj: 7.5 },
        // Day 1: sunny melt (-0.05 m)
        { date: "2026-12-31", deltaFromStartM: 0.05, snowfallCm: 0, tMaxC: 4, shortwaveMj: 7.5 },
        // Day 2: cloudy melt (-0.05 m)
        { date: "2027-01-01", deltaFromStartM: 0.00, snowfallCm: 0, tMaxC: 4, shortwaveMj: 1.5 },
        // Day 3: melt without shortwaveMj (-0.05 m -> raw aspect.meltMult)
        { date: "2027-01-02", deltaFromStartM: -0.05, snowfallCm: 0, tMaxC: 4 }
      ]
    };

    const pN = tours.projectTourBase10d({ baseDepthM: 0.45, om, aspectLabel: "N", pastDays: sunnyWarm });
    const pS = tours.projectTourBase10d({ baseDepthM: 0.45, om, aspectLabel: "S", pastDays: sunnyWarm });

    assert.equal(pN.aspect.mode, "dynamic");
    assert.equal(pS.aspect.mode, "dynamic");
    assert.ok(pN.aspect.baselineMult > 1.10);
    assert.ok(pS.aspect.baselineMult < 0.85);
    assert.equal(pN.days[0].adjDeltaM, 0.10);
    assert.equal(pS.days[0].adjDeltaM, 0.10);

    // Sunny melt (day 1) diverges strictly more than cloudy melt (day 2)
    assert.ok(Math.abs(pS.days[1].adjDeltaM) > Math.abs(pS.days[2].adjDeltaM));
    assert.ok(Math.abs(pN.days[1].adjDeltaM) < Math.abs(pN.days[2].adjDeltaM));

    // Missing shortwaveMj (day 3) uses intrinsic aspect.meltMult directly
    assert.ok(Math.abs(pS.days[3].adjDeltaM - (-0.05 * 1.35)) < 1e-9);
    assert.ok(Math.abs(pN.days[3].adjDeltaM - (-0.05 * 0.72)) < 1e-9);

    // Exact sunny/cloudy values on day 1 (Dec ref = 7.8 -> sunRatio = 7.5/7.8) and day 2 (Jan ref = 8.5 -> clamped 0.25)
    const decSun = 7.5 / 7.8;
    assert.ok(Math.abs(pS.days[1].adjDeltaM - (-0.05 * (1 + 0.35 * decSun))) < 1e-9);
    assert.ok(Math.abs(pS.days[2].adjDeltaM - (-0.05 * (1 + 0.35 * 0.25))) < 1e-9);
    assert.ok(Math.abs(pN.days[1].adjDeltaM - (-0.05 * (1 - 0.28 * decSun))) < 1e-9);
    assert.ok(Math.abs(pN.days[2].adjDeltaM - (-0.05 * (1 - 0.28 * 0.25))) < 1e-9);

    // Empty pastDays preserves static behavior
    const pStatic = tours.projectTourBase10d({ baseDepthM: 0.45, om, aspectLabel: "S", pastDays: [] });
    assert.equal(pStatic.aspect.baselineMult, 0.85);
    assert.equal(pStatic.aspect.mode, undefined);
  });
});

describe("computeDynamicAspectFactor", () => {
  const BRISTOL_DEC_16_29 = [
    { date: "2026-12-16", tMaxC: -2, tMinC: -8, snowfallCm: 2, precipMm: 2, shortwaveMj: 4.5 },
    { date: "2026-12-17", tMaxC: -1, tMinC: -7, snowfallCm: 1, precipMm: 1, shortwaveMj: 5.0 },
    { date: "2026-12-18", tMaxC: 1, tMinC: -5, snowfallCm: 0, precipMm: 0, shortwaveMj: 6.5 },
    { date: "2026-12-19", tMaxC: 2, tMinC: -4, snowfallCm: 0, precipMm: 0, shortwaveMj: 6.8 },
    { date: "2026-12-20", tMaxC: 0, tMinC: -6, snowfallCm: 1, precipMm: 1, shortwaveMj: 5.2 },
    { date: "2026-12-21", tMaxC: 3, tMinC: -3, snowfallCm: 0, precipMm: 0, shortwaveMj: 7.0 },
    { date: "2026-12-22", tMaxC: 6, tMinC: 0, snowfallCm: 0, precipMm: 0, shortwaveMj: 7.4 },
    { date: "2026-12-23", tMaxC: 7, tMinC: 1, snowfallCm: 0, precipMm: 0, shortwaveMj: 7.2 },
    { date: "2026-12-24", tMaxC: 5, tMinC: -1, snowfallCm: 0, precipMm: 0, shortwaveMj: 6.9 },
    { date: "2026-12-25", tMaxC: 1, tMinC: -5, snowfallCm: 0, precipMm: 0, shortwaveMj: 3.5 },
    { date: "2026-12-26", tMaxC: -1, tMinC: -7, snowfallCm: 1, precipMm: 1, shortwaveMj: 2.8 },
    { date: "2026-12-27", tMaxC: -2, tMinC: -8, snowfallCm: 1, precipMm: 1, shortwaveMj: 3.0 },
    { date: "2026-12-28", tMaxC: -3, tMinC: -9, snowfallCm: 8, precipMm: 6, shortwaveMj: 2.1 },
    { date: "2026-12-29", tMaxC: -4, tMinC: -11, snowfallCm: 6, precipMm: 4, shortwaveMj: 2.5 }
  ];

  it("falls back to static factor when pastDays is omitted, empty, or contains no valid entries", () => {
    for (const bad of [undefined, null, [], [null, undefined, "x"]]) {
      const f = tours.computeDynamicAspectFactor("S", 180, bad);
      assert.equal(f.mode, "static");
      assert.equal(f.aspect, "S");
      assert.equal(f.baselineMult, 0.85);
      assert.equal(f.meltMult, 1.35);
      assert.equal(f.staticBaselineMult, 0.85);
      assert.equal(f.staticMeltMult, 1.35);
      assert.equal(f.reason, "No recent history (using static factor)");
      assert.equal(f.thawDays, 0);
      assert.equal(f.sunnyThawDays, 0);
      assert.equal(f.recentSnowCm, 0);
      assert.equal(f.daysUsed, 0);
    }
  });

  it("returns neutral 1.00 baselineMult for 14 cold snowy days", () => {
    const cold = Array.from({ length: 14 }, (_, i) => ({
      date: `2026-12-${String(16 + i).padStart(2, "0")}`,
      tMaxC: -3,
      tMinC: -9,
      snowfallCm: 2,
      precipMm: 1.5,
      shortwaveMj: 6.5
    }));
    const fN = tours.computeDynamicAspectFactor("N", 0, cold);
    const fS = tours.computeDynamicAspectFactor("S", 180, cold);

    assert.equal(fN.mode, "dynamic");
    assert.equal(fN.baselineMult, 1.0);
    assert.equal(fS.baselineMult, 1.0);
    assert.equal(fN.meltMult, 0.72);
    assert.equal(fS.meltMult, 1.35);
    assert.equal(fN.thawDays, 0);
    assert.equal(fN.sunnyThawDays, 0);
    assert.equal(fN.recentSnowCm, 6);
    assert.equal(fN.daysUsed, 14);
    assert.equal(fN.reason, "Fresh/cold pack — minimal sun divergence");
    assert.equal(fN.tone, "neutral");
  });

  it("diverges strongly on a sunny warm thaw week (N > 1.10, S < 0.85)", () => {
    const sunnyWarm = Array.from({ length: 5 }, (_, i) => ({
      date: `2026-12-2${i + 1}`,
      tMaxC: 6,
      tMinC: 0,
      snowfallCm: 0,
      precipMm: 0,
      shortwaveMj: 7.5
    }));
    const fN = tours.computeDynamicAspectFactor("N", 0, sunnyWarm);
    const fS = tours.computeDynamicAspectFactor("S", 180, sunnyWarm);

    assert.equal(fN.mode, "dynamic");
    assert.equal(fS.mode, "dynamic");
    assert.ok(fN.baselineMult > 1.10, `expected N > 1.10, got ${fN.baselineMult}`);
    assert.ok(fS.baselineMult < 0.85, `expected S < 0.85, got ${fS.baselineMult}`);
    assert.equal(fN.meltMult, 0.72);
    assert.equal(fS.meltMult, 1.35);
    assert.equal(fN.thawDays, 5);
    assert.equal(fN.sunnyThawDays, 5);
    assert.equal(fN.tone, "good");
    assert.equal(fS.tone, "warn");
    assert.ok(fN.label.includes("14d dynamic"));
    assert.ok(fS.summary.includes("S-facing (14d):"));
    assert.equal(fN.reason, "Sunny thaw history — shaded slope retained more");
    assert.equal(fS.reason, "Sunny thaw history — sun-exposed loss");
  });

  it("produces strictly smaller divergence on a cloudy warm thaw week than sunny thaw", () => {
    const sunnyWarm = Array.from({ length: 5 }, (_, i) => ({
      date: `2026-12-2${i + 1}`,
      tMaxC: 6,
      tMinC: 0,
      snowfallCm: 0,
      precipMm: 0,
      shortwaveMj: 7.5
    }));
    const cloudyWarm = sunnyWarm.map(d => ({ ...d, shortwaveMj: 1.8 }));

    const sunN = tours.computeDynamicAspectFactor("N", 0, sunnyWarm);
    const cldN = tours.computeDynamicAspectFactor("N", 0, cloudyWarm);
    const sunS = tours.computeDynamicAspectFactor("S", 180, sunnyWarm);
    const cldS = tours.computeDynamicAspectFactor("S", 180, cloudyWarm);

    assert.ok(Math.abs(cldN.baselineMult - 1) < Math.abs(sunN.baselineMult - 1));
    assert.ok(Math.abs(cldS.baselineMult - 1) < Math.abs(sunS.baselineMult - 1));
    assert.equal(cldN.sunnyThawDays, 0);
    assert.ok(cldN.thawDays > 0);
  });

  it("dilutes prior sun divergence after fresh snow in Bristol Dec 16–29 sequence", () => {
    const beforeStorm = BRISTOL_DEC_16_29.slice(0, 9); // through Dec 24
    const preN = tours.computeDynamicAspectFactor("N", 0, beforeStorm);
    const preS = tours.computeDynamicAspectFactor("S", 180, beforeStorm);
    const postN = tours.computeDynamicAspectFactor("N", 0, BRISTOL_DEC_16_29);
    const postS = tours.computeDynamicAspectFactor("S", 180, BRISTOL_DEC_16_29);

    assert.ok(preN.baselineMult > 1.10);
    assert.ok(preS.baselineMult < 0.85);
    assert.ok(Math.abs(postN.baselineMult - 1) < Math.abs(preN.baselineMult - 1));
    assert.ok(Math.abs(postS.baselineMult - 1) < Math.abs(preS.baselineMult - 1));
    assert.equal(postN.recentSnowCm, 15);
    assert.equal(postN.daysUsed, 14);
  });

  it("always returns neutral 1.00 multipliers for E, W, and UNKNOWN aspects", () => {
    for (const [label, deg] of [["E", 90], ["W", 270], ["UNKNOWN", null]]) {
      const f = tours.computeDynamicAspectFactor(label, deg, BRISTOL_DEC_16_29);
      assert.equal(f.mode, "dynamic");
      assert.equal(f.baselineMult, 1.0);
      assert.equal(f.meltMult, 1.0);
      assert.equal(f.reason, "Neutral aspect exposure");
      assert.equal(f.tone, "neutral");
      assert.equal(f.daysUsed, 14);
      assert.ok(f.thawDays > 0);
      assert.equal(f.recentSnowCm, 15);
    }
  });

  it("resets divergence on total meltout and clamps partial meltout to [0.55, 1.35]", () => {
    const meltoutDays = Array.from({ length: 6 }, (_, i) => ({
      date: `2026-12-2${i + 1}`,
      tMaxC: 10,
      tMinC: 4,
      snowfallCm: 0,
      precipMm: 5,
      shortwaveMj: 7.5
    }));
    const mS = tours.computeDynamicAspectFactor("S", 180, meltoutDays);
    const mN = tours.computeDynamicAspectFactor("N", 0, meltoutDays);
    assert.equal(mS.baselineMult, 1.0);
    assert.equal(mN.baselineMult, 1.0);

    // Explicit shallow baseDepthM also melts out cleanly
    const shallowMelt = tours.computeDynamicAspectFactor("S", 180, meltoutDays.slice(0, 3), { baseDepthM: 0.15 });
    assert.equal(shallowMelt.baselineMult, 1.0);

    // Heavy sunny melt across 14 days on a slightly larger pack hits lower/upper clamps without melting out
    const extremePartial = Array.from({ length: 14 }, (_, i) => ({
      date: `2026-12-${String(16 + i).padStart(2, "0")}`,
      tMaxC: 6,
      tMinC: 0,
      snowfallCm: 0,
      precipMm: 0,
      shortwaveMj: 7.8
    }));
    const cS = tours.computeDynamicAspectFactor("S", 180, extremePartial, { baseDepthM: 0.80 });
    const cN = tours.computeDynamicAspectFactor("N", 0, extremePartial, { baseDepthM: 0.80 });
    assert.equal(cS.baselineMult, 0.55);
    assert.equal(cN.baselineMult, 1.35);
  });

  it("sorts unsorted dates, keeps only the last 14 entries, and handles missing fields cleanly", () => {
    const reversed = BRISTOL_DEC_16_29.slice().reverse();
    const fOrdered = tours.computeDynamicAspectFactor("S", 180, BRISTOL_DEC_16_29);
    const fReversed = tours.computeDynamicAspectFactor("S", 180, reversed);
    assert.equal(fReversed.baselineMult, fOrdered.baselineMult);
    assert.equal(fReversed.recentSnowCm, fOrdered.recentSnowCm);

    // Extra old entries beyond 14 are ignored
    const padded = [
      { date: "2026-12-01", tMaxC: 10, tMinC: 4, snowfallCm: 0, precipMm: 10, shortwaveMj: 7.8 },
      ...BRISTOL_DEC_16_29
    ];
    const fPadded = tours.computeDynamicAspectFactor("S", 180, padded);
    assert.equal(fPadded.daysUsed, 14);
    assert.equal(fPadded.baselineMult, fOrdered.baselineMult);

    // Missing shortwaveMj defaults to 0.7, tMax-only uses tMax-2, rain-on-snow boosts melt
    const sparse = Array.from({ length: 4 }, (_, i) => ({
      date: "not-a-date",
      tMaxC: 5,
      precipMm: 8,
      snowfallCm: 0
    }));
    const fSparseS = tours.computeDynamicAspectFactor("S", 180, sparse);
    assert.equal(fSparseS.mode, "dynamic");
    assert.ok(fSparseS.baselineMult < 1.0);
    assert.equal(fSparseS.thawDays, 4);
  });
});

describe("findNearestZone", () => {
  it("picks the closest zone centroid accurately for real routes", () => {
    const syracuse = { lat: 43.0481, lon: -76.1474 };
    const nearest = tours.findNearestZone(syracuse.lat, syracuse.lon, data.routes);
    const centroids = tours.computeZoneCentroids(data.routes);

    assert.ok(nearest);
    assert.equal(nearest.zone, "Syracuse / Labrador");
    assert.deepEqual(nearest.centroid, centroids["Syracuse / Labrador"]);
    const expectedDist = tours.haversineKm(
      syracuse.lat,
      syracuse.lon,
      centroids["Syracuse / Labrador"].lat,
      centroids["Syracuse / Labrador"].lon
    );
    assert.ok(Math.abs(nearest.distKm - expectedDist) < 1e-12);
  });

  it("tie-breaks equal distances alphabetically by zone name", () => {
    const centroidsByZone = {
      Zulu: { lat: 43.5, lon: -76.0, count: 2 },
      Alpha: { lat: 43.5, lon: -76.0, count: 1 }
    };
    const nearest = tours.findNearestZone(43.0, -76.0, [], { centroidsByZone });
    assert.equal(nearest.zone, "Alpha");
    assert.deepEqual(nearest.centroid, centroidsByZone.Alpha);
  });

  it("skips excluded zones passed as array or Set", () => {
    const centroidsByZone = {
      Custom: { lat: 43.01, lon: -76.0, count: 1 },
      Nearby: { lat: 43.20, lon: -76.0, count: 3 },
      Far: { lat: 44.50, lon: -76.0, count: 5 }
    };
    const fromArray = tours.findNearestZone(43.0, -76.0, null, {
      centroidsByZone,
      excludeZones: ["Custom"]
    });
    assert.equal(fromArray.zone, "Nearby");

    const fromSet = tours.findNearestZone(43.0, -76.0, null, {
      centroidsByZone,
      excludeZones: new Set(["Custom", "Nearby"])
    });
    assert.equal(fromSet.zone, "Far");

    const allExcluded = tours.findNearestZone(43.0, -76.0, null, {
      centroidsByZone,
      excludeZones: ["Custom", "Nearby", "Far"]
    });
    assert.equal(allExcluded, null);
  });

  it("enforces positive finite maxDistKm threshold", () => {
    const centroidsByZone = {
      Close: { lat: 43.1, lon: -76.0, count: 2 }
    };
    const exactDist = tours.haversineKm(43.0, -76.0, 43.1, -76.0);

    assert.equal(tours.findNearestZone(43.0, -76.0, null, { centroidsByZone, maxDistKm: exactDist - 0.1 }), null);
    assert.equal(tours.findNearestZone(43.0, -76.0, null, { centroidsByZone, maxDistKm: exactDist }).zone, "Close");
    assert.equal(tours.findNearestZone(43.0, -76.0, null, { centroidsByZone, maxDistKm: exactDist + 5 }).zone, "Close");

    // Non-positive or non-finite maxDistKm values are ignored
    for (const ignored of [0, -10, NaN, Infinity, "5"]) {
      assert.equal(
        tours.findNearestZone(43.0, -76.0, null, { centroidsByZone, maxDistKm: ignored }).zone,
        "Close"
      );
    }
  });

  it("supports centroidsByZone override without routes and honors empty override", () => {
    const override = {
      OverrideZone: { lat: 42.0, lon: -77.0 }
    };
    const hit = tours.findNearestZone(42.05, -77.0, [], { centroidsByZone: override });
    assert.equal(hit.zone, "OverrideZone");
    assert.deepEqual(hit.centroid, { lat: 42.0, lon: -77.0 });
    assert.ok(Number.isFinite(hit.distKm));

    assert.equal(tours.findNearestZone(42.05, -77.0, data.routes, { centroidsByZone: {} }), null);
  });

  it("returns null for invalid lat/lon or empty/invalid centroids", () => {
    const centroidsByZone = { Valid: { lat: 43.0, lon: -76.0, count: 1 } };
    for (const [lat, lon] of [
      [NaN, -76],
      [43, NaN],
      [Infinity, -76],
      [43, -Infinity],
      ["43", -76],
      [null, -76],
      [undefined, undefined]
    ]) {
      assert.equal(tours.findNearestZone(lat, lon, data.routes, { centroidsByZone }), null);
    }
    assert.equal(tours.findNearestZone(43.0, -76.0, []), null);
    assert.equal(tours.findNearestZone(43.0, -76.0, null), null);
    assert.equal(tours.findNearestZone(43.0, -76.0, [{ id: 1, zone: "NoCoords" }]), null);
    assert.equal(
      tours.findNearestZone(43.0, -76.0, null, { centroidsByZone: { Bad: { lat: NaN, lon: -76 } } }),
      null
    );
  });
});

describe("listZonesWithDistances", () => {
  it("sorts ascending by distKm, places null-distance extra zones last alphabetically, and includes count", () => {
    const centroidsByZone = {
      Far: { lat: 45.0, lon: -76.0, count: 4 },
      Near: { lat: 43.1, lon: -76.0, count: 2 },
      Mid: { lat: 43.8, lon: -76.0, count: 7 },
      TieB: { lat: 44.0, lon: -76.0, count: 1 },
      TieA: { lat: 44.0, lon: -76.0 },
      Custom: { lat: 43.01, lon: -76.0, count: 1 },
      BadCentroid: { lat: NaN, lon: -76.0, count: 3 }
    };

    const list = tours.listZonesWithDistances(43.0, -76.0, null, {
      centroidsByZone,
      zoneNames: ["Zeta", "Alpha", "Near", "ExcludedEmpty"],
      excludeZones: ["Custom", "ExcludedEmpty"]
    });

    assert.deepEqual(
      list.map(z => z.zone),
      ["Near", "Mid", "TieA", "TieB", "Far", "Alpha", "BadCentroid", "Zeta"]
    );
    assert.deepEqual(
      list.map(z => z.count),
      [2, 7, 0, 1, 4, 0, 0, 0]
    );

    // Finite distances sorted monotonically ascending
    for (let i = 1; i < 5; i++) {
      assert.ok(list[i - 1].distKm <= list[i].distKm);
    }
    assert.ok(Number.isFinite(list[0].distKm));
    assert.deepEqual(list[0].centroid, { lat: 43.1, lon: -76.0, count: 2 });

    // Null-distance entries at the end
    for (const z of list.slice(5)) {
      assert.equal(z.distKm, null);
      assert.equal(z.centroid, null);
    }
  });

  it("computes centroids from routes when centroidsByZone is omitted and handles invalid lat/lon", () => {
    const syracuse = { lat: 43.0481, lon: -76.1474 };
    const list = tours.listZonesWithDistances(syracuse.lat, syracuse.lon, data.routes);
    assert.equal(list.length, data.zones.length);
    assert.equal(list[0].zone, "Syracuse / Labrador");
    for (let i = 1; i < list.length; i++) {
      assert.ok(list[i - 1].distKm <= list[i].distKm);
    }
    const adk = list.find(z => z.zone === "Adirondacks");
    const adkMeta = data.zones.find(z => z.name === "Adirondacks");
    assert.equal(adk.count, adkMeta.routeCount);

    // Invalid lat/lon still returns zones with null distKm sorted alphabetically
    const invalidCoordList = tours.listZonesWithDistances(NaN, -76, data.routes, { zoneNames: ["AAA New"] });
    assert.equal(invalidCoordList.length, data.zones.length + 1);
    assert.equal(invalidCoordList[0].zone, "AAA New");
    assert.equal(invalidCoordList[0].distKm, null);
    assert.equal(invalidCoordList[0].centroid, null);
    assert.equal(invalidCoordList[0].count, 0);
    for (let i = 1; i < invalidCoordList.length; i++) {
      assert.equal(invalidCoordList[i].distKm, null);
      assert.ok(invalidCoordList[i - 1].zone.localeCompare(invalidCoordList[i].zone) <= 0);
    }
  });
});
