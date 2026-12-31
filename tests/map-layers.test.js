"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const layers = require("../js/map-layers.js");

function makeTiltedPlane(width, height, cellSizeM, dzdx, dzdy, baseElev = 1000) {
  const grid = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      grid[y * width + x] = baseElev + x * cellSizeM * dzdx + y * cellSizeM * dzdy;
    }
  }
  return grid;
}

describe("map-layers.js", () => {
  describe("constants", () => {
    it("exports expected URLs and max zoom", () => {
      assert.equal(
        layers.TERRARIUM_URL_TEMPLATE,
        "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
      );
      assert.equal(layers.TERRARIUM_MAX_ZOOM, 14);
      assert.equal(layers.PHOTON_BASE_URL, "https://photon.komoot.io/api/");
      assert.equal(
        layers.PADUS_QUERY_URL,
        "https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/Public_Access/FeatureServer/0/query"
      );
    });

    it("exports frozen SLOPE_LEGEND matching slopeAngleToRgba colors", () => {
      assert.ok(Object.isFrozen(layers.SLOPE_LEGEND));
      assert.equal(layers.SLOPE_LEGEND.length, 5);

      const expected = [
        { label: "15–25°", color: "#fde047", minDeg: 15, maxDeg: 25, testDeg: 20 },
        { label: "25–30°", color: "#fb923c", minDeg: 25, maxDeg: 30, testDeg: 27 },
        { label: "30–35°", color: "#ef4444", minDeg: 30, maxDeg: 35, testDeg: 32 },
        { label: "35–45°", color: "#b91c1c", minDeg: 35, maxDeg: 45, testDeg: 40 },
        { label: "45°+", color: "#9333ea", minDeg: 45, maxDeg: 90, testDeg: 50 }
      ];

      for (let i = 0; i < expected.length; i++) {
        const entry = layers.SLOPE_LEGEND[i];
        assert.ok(Object.isFrozen(entry));
        assert.equal(entry.label, expected[i].label);
        assert.equal(entry.color, expected[i].color);
        assert.equal(entry.minDeg, expected[i].minDeg);
        assert.equal(entry.maxDeg, expected[i].maxDeg);

        const [r, g, b, a] = layers.slopeAngleToRgba(expected[i].testDeg);
        const hex =
          "#" +
          [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
        assert.equal(hex, entry.color);
        assert.ok(a > 0);
      }
    });
  });

  describe("parseLatLonQuery", () => {
    it("parses comma-separated decimal degrees", () => {
      const res = layers.parseLatLonQuery("42.7418, -77.4157");
      assert.deepEqual(res, { lat: 42.7418, lon: -77.4157 });
    });

    it("parses space-separated decimal degrees", () => {
      const res = layers.parseLatLonQuery("  44.3659   -73.9026 ");
      assert.deepEqual(res, { lat: 44.3659, lon: -73.9026 });
    });

    it("parses N/S/E/W hemisphere formats with or without degree symbols", () => {
      assert.deepEqual(layers.parseLatLonQuery("42.74N 77.41W"), { lat: 42.74, lon: -77.41 });
      assert.deepEqual(layers.parseLatLonQuery("45.5°S, 170.2°E"), { lat: -45.5, lon: 170.2 });
      assert.deepEqual(layers.parseLatLonQuery("0n 0e"), { lat: 0, lon: 0 });
    });

    it("accepts exact range limits and rejects out-of-range or malformed strings", () => {
      assert.deepEqual(layers.parseLatLonQuery("90, -180"), { lat: 90, lon: -180 });
      assert.deepEqual(layers.parseLatLonQuery("-90 180"), { lat: -90, lon: 180 });

      assert.equal(layers.parseLatLonQuery("90.1, -77"), null);
      assert.equal(layers.parseLatLonQuery("42, 180.5"), null);
      assert.equal(layers.parseLatLonQuery("42.74N -77.41W"), null);
      assert.equal(layers.parseLatLonQuery("42.74N 77.41"), null);
      assert.equal(layers.parseLatLonQuery("Mount Marcy"), null);
      assert.equal(layers.parseLatLonQuery(""), null);
      assert.equal(layers.parseLatLonQuery(null), null);
      assert.equal(layers.parseLatLonQuery(42.74), null);
    });
  });

  describe("searchLocalItems", () => {
    const places = [
      { id: "p1", name: "Bristol Mountain", region: "Finger Lakes, NY", notes: "Night skiing", lat: 42.7418, lon: -77.4157 },
      { id: "p2", name: "Mount Marcy", region: "Adirondacks", notes: "High peak near Bristol ridge", lat: 44.1127, lon: -73.9235 },
      { id: "p3", name: "No Coords", region: "NY", notes: "Bristol", lat: null, lon: null }
    ];
    const routes = [
      { id: "r1", name: "Bristol Back Bowl", zone: "Finger Lakes", aspect: "N/NE", lat: 42.743, lon: -77.417 },
      { id: "r2", name: "Slide Brook Glades", zone: "Stowe", aspect: "East", lat: 44.525, lon: -72.78 }
    ];

    it("matches case-insensitively across places and routes with prefix matches first", () => {
      const res = layers.searchLocalItems("bristol", places, routes, 6);
      assert.equal(res.length, 3);
      assert.equal(res[0].kind, "tour");
      assert.equal(res[0].id, "r1");
      assert.equal(res[0].zoom, 13);
      assert.equal(res[0].sublabel, "Finger Lakes · N/NE");

      assert.equal(res[1].kind, "pin");
      assert.equal(res[1].id, "p1");
      assert.equal(res[1].sublabel, "Finger Lakes, NY · Night skiing");

      // Substring in notes comes after prefix matches
      assert.equal(res[2].id, "p2");
    });

    it("supports multi-token matching and respects limit", () => {
      const res = layers.searchLocalItems("east stowe", places, routes, 6);
      assert.equal(res.length, 1);
      assert.equal(res[0].id, "r2");

      const limited = layers.searchLocalItems("bristol", places, routes, 2);
      assert.equal(limited.length, 2);
    });

    it("returns empty array for blank query or zero limit", () => {
      assert.deepEqual(layers.searchLocalItems("   ", places, routes), []);
      assert.deepEqual(layers.searchLocalItems("bristol", places, routes, 0), []);
    });
  });

  describe("buildPhotonUrl", () => {
    it("returns empty string for queries shorter than 2 trimmed chars", () => {
      assert.equal(layers.buildPhotonUrl(""), "");
      assert.equal(layers.buildPhotonUrl(" a "), "");
      assert.equal(layers.buildPhotonUrl(null), "");
    });

    it("builds URL with query, default limit, and optional proximity bias", () => {
      const url1 = new URL(layers.buildPhotonUrl("Stowe VT"));
      assert.equal(url1.origin + url1.pathname, layers.PHOTON_BASE_URL);
      assert.equal(url1.searchParams.get("q"), "Stowe VT");
      assert.equal(url1.searchParams.get("limit"), "6");
      assert.equal(url1.searchParams.get("lat"), null);
      assert.equal(url1.searchParams.get("lon"), null);

      const url2 = new URL(layers.buildPhotonUrl("peak", { limit: 10, lat: 44.1, lon: -73.9 }));
      assert.equal(url2.searchParams.get("q"), "peak");
      assert.equal(url2.searchParams.get("limit"), "10");
      assert.equal(url2.searchParams.get("lat"), "44.1");
      assert.equal(url2.searchParams.get("lon"), "-73.9");
    });

    it("omits proximity bias when coordinates are non-finite or out of range", () => {
      const url = new URL(layers.buildPhotonUrl("peak", { lat: NaN, lon: -73.9 }));
      assert.equal(url.searchParams.get("lat"), null);
      assert.equal(url.searchParams.get("lon"), null);

      const urlOor = new URL(layers.buildPhotonUrl("peak", { lat: 95, lon: -73.9 }));
      assert.equal(urlOor.searchParams.get("lat"), null);
    });
  });

  describe("normalizePhotonResults", () => {
    it("normalizes GeoJSON, dedupes rounded coords, picks zoom, and respects limit", () => {
      const geojson = {
        type: "FeatureCollection",
        features: [
          {
            geometry: { coordinates: [-73.92351, 44.11271] },
            properties: { name: "Mount Marcy", county: "Essex County", state: "New York", country: "United States", osm_value: "peak" }
          },
          // Duplicate within 4 decimal places
          {
            geometry: { coordinates: [-73.92354, 44.11274] },
            properties: { name: "Mount Marcy Duplicate", osm_value: "peak" }
          },
          {
            geometry: { coordinates: [-72.6874, 44.4654] },
            properties: { name: "Stowe", state: "Vermont", country: "United States", osm_value: "town" }
          },
          {
            geometry: { coordinates: [-72.5778, 44.5588] },
            properties: { name: "Vermont", country: "United States", osm_value: "state" }
          },
          {
            geometry: { coordinates: [-77.4157, 42.7418] },
            properties: { name: "Bristol Trail", state: "New York", osm_value: "track" }
          },
          // Invalid geometry should be skipped
          {
            geometry: { coordinates: [NaN, 42] },
            properties: { name: "Bad Coords" }
          }
        ]
      };

      const res = layers.normalizePhotonResults(geojson, 6);
      assert.equal(res.length, 4);

      assert.deepEqual(res[0], {
        kind: "place",
        label: "Mount Marcy",
        sublabel: "Essex County, New York, United States",
        lat: 44.11271,
        lon: -73.92351,
        zoom: 14,
        osmValue: "peak"
      });
      assert.equal(res[1].zoom, 12);
      assert.equal(res[2].zoom, 10);
      assert.equal(res[3].zoom, 13);

      const capped = layers.normalizePhotonResults(geojson, 2);
      assert.equal(capped.length, 2);
    });

    it("handles null or invalid GeoJSON safely", () => {
      assert.deepEqual(layers.normalizePhotonResults(null), []);
      assert.deepEqual(layers.normalizePhotonResults({}), []);
    });
  });

  describe("terrarium & projection helpers", () => {
    it("decodes Terrarium RGB elevations accurately", () => {
      assert.equal(layers.decodeTerrariumElevation(128, 0, 0), 0);
      assert.equal(layers.decodeTerrariumElevation(127, 255, 0), -1);
      assert.equal(layers.decodeTerrariumElevation(132, 0, 128), 1024.5);
      assert.equal(layers.decodeTerrariumElevation(0, 0, 0), -32768);
    });

    it("formats valid Terrarium tile URLs and rejects invalid coordinates", () => {
      assert.equal(
        layers.terrariumTileUrl(4664, 6035, 14),
        "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/14/4664/6035.png"
      );
      assert.equal(
        layers.terrariumTileUrl(0, 0, 0),
        "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/0/0/0.png"
      );
      assert.equal(layers.terrariumTileUrl(0, 0, 15), "");
      assert.equal(layers.terrariumTileUrl(-1, 0, 2), "");
      assert.equal(layers.terrariumTileUrl(4, 0, 2), "");
      assert.equal(layers.terrariumTileUrl(0, 1.5, 2), "");
      assert.equal(layers.terrariumTileUrl(0, 0, -1), "");
    });

    it("computes metersPerPixelAtLat accurately", () => {
      assert.ok(Math.abs(layers.metersPerPixelAtLat(0, 0) - 156543.03392) < 1e-4);
      const midLat = layers.metersPerPixelAtLat(42.7418, 13);
      const expected = (156543.03392 * Math.cos((42.7418 * Math.PI) / 180)) / Math.pow(2, 13);
      assert.ok(Math.abs(midLat - expected) < 1e-9);
    });
  });

  describe("computeSlopeAspect", () => {
    it("returns slope 0 and NaN aspect for a flat plane", () => {
      const grid = makeTiltedPlane(5, 5, 10, 0, 0, 500);
      const { slopes, aspects } = layers.computeSlopeAspect(grid, 5, 5, 10);
      assert.equal(slopes.length, 25);
      assert.equal(aspects.length, 25);
      for (let i = 0; i < 25; i++) {
        assert.equal(slopes[i], 0);
        assert.ok(Number.isNaN(aspects[i]));
      }
    });

    it("computes exact slope and compass aspect for synthetic cardinal tilted planes", () => {
      const slope30 = Math.tan((30 * Math.PI) / 180);

      // Rising toward +y (South) => downhill faces North (0°)
      const northPlane = makeTiltedPlane(5, 5, 10, 0, slope30);
      const nRes = layers.computeSlopeAspect(northPlane, 5, 5, 10);
      for (let i = 0; i < 25; i++) {
        assert.ok(Math.abs(nRes.slopes[i] - 30) < 1e-4, `north slope=${nRes.slopes[i]}`);
        const dN = Math.min(nRes.aspects[i], 360 - nRes.aspects[i]);
        assert.ok(dN < 1e-3, `north aspect=${nRes.aspects[i]}`);
      }

      // Rising toward -y (North) => downhill faces South (180°)
      const southPlane = makeTiltedPlane(5, 5, 10, 0, -slope30);
      const sRes = layers.computeSlopeAspect(southPlane, 5, 5, 10);
      assert.ok(Math.abs(sRes.slopes[12] - 30) < 1e-4);
      assert.ok(Math.abs(sRes.aspects[12] - 180) < 1e-3);

      // Rising toward -x (West) => downhill faces East (90°)
      const eastPlane = makeTiltedPlane(5, 5, 10, -slope30, 0);
      const eRes = layers.computeSlopeAspect(eastPlane, 5, 5, 10);
      assert.ok(Math.abs(eRes.slopes[12] - 30) < 1e-4);
      assert.ok(Math.abs(eRes.aspects[12] - 90) < 1e-3);

      // Rising toward +x (East) => downhill faces West (270°)
      const westPlane = makeTiltedPlane(5, 5, 10, slope30, 0);
      const wRes = layers.computeSlopeAspect(westPlane, 5, 5, 10);
      assert.ok(Math.abs(wRes.slopes[12] - 30) < 1e-4);
      assert.ok(Math.abs(wRes.aspects[12] - 270) < 1e-3);
    });

    it("computes exact 45° diagonal slope and NE (45°) / SW (225°) aspects", () => {
      const comp = Math.SQRT1_2; // rise = hypot(comp, comp) = 1 => slope = 45°

      // Downhill NE (+x East, -y North) => elevation rises toward -x, +y
      const nePlane = makeTiltedPlane(5, 5, 15, -comp, comp);
      const neRes = layers.computeSlopeAspect(nePlane, 5, 5, 15);
      assert.ok(Math.abs(neRes.slopes[12] - 45) < 1e-4);
      assert.ok(Math.abs(neRes.aspects[12] - 45) < 1e-3);

      // Downhill SW (-x West, +y South) => elevation rises toward +x, -y
      const swPlane = makeTiltedPlane(5, 5, 15, comp, -comp);
      const swRes = layers.computeSlopeAspect(swPlane, 5, 5, 15);
      assert.ok(Math.abs(swRes.slopes[12] - 45) < 1e-4);
      assert.ok(Math.abs(swRes.aspects[12] - 225) < 1e-3);
    });

    it("sets aspect to NaN when slope is below 0.5 degrees", () => {
      const gentle = Math.tan((0.3 * Math.PI) / 180);
      const grid = makeTiltedPlane(4, 4, 10, gentle, 0);
      const res = layers.computeSlopeAspect(grid, 4, 4, 10);
      assert.ok(res.slopes[5] > 0.25 && res.slopes[5] < 0.35);
      assert.ok(Number.isNaN(res.aspects[5]));
    });

    it("returns empty typed arrays on invalid input", () => {
      const res = layers.computeSlopeAspect([], 0, 0, 10);
      assert.equal(res.slopes.length, 0);
      assert.equal(res.aspects.length, 0);
      const res2 = layers.computeSlopeAspect(new Float32Array(4), 2, 2, 0);
      assert.equal(res2.slopes.length, 0);
    });
  });

  describe("slopeAngleToRgba", () => {
    it("maps each slope threshold accurately", () => {
      assert.deepEqual(layers.slopeAngleToRgba(NaN), [0, 0, 0, 0]);
      assert.deepEqual(layers.slopeAngleToRgba(0), [0, 0, 0, 0]);
      assert.deepEqual(layers.slopeAngleToRgba(14.99), [0, 0, 0, 0]);
      assert.deepEqual(layers.slopeAngleToRgba(15), [253, 224, 71, 130]);
      assert.deepEqual(layers.slopeAngleToRgba(24.99), [253, 224, 71, 130]);
      assert.deepEqual(layers.slopeAngleToRgba(25), [251, 146, 60, 165]);
      assert.deepEqual(layers.slopeAngleToRgba(29.99), [251, 146, 60, 165]);
      assert.deepEqual(layers.slopeAngleToRgba(30), [239, 68, 68, 185]);
      assert.deepEqual(layers.slopeAngleToRgba(34.99), [239, 68, 68, 185]);
      assert.deepEqual(layers.slopeAngleToRgba(35), [185, 28, 28, 200]);
      assert.deepEqual(layers.slopeAngleToRgba(44.99), [185, 28, 28, 200]);
      assert.deepEqual(layers.slopeAngleToRgba(45), [147, 51, 234, 210]);
      assert.deepEqual(layers.slopeAngleToRgba(85), [147, 51, 234, 210]);
    });
  });

  describe("buildPadusQueryUrl", () => {
    it("builds a valid FeatureServer/0 GeoJSON query URL with defaults and clamped count", () => {
      const urlStr = layers.buildPadusQueryUrl({
        west: -74.1,
        south: 44.0,
        east: -73.8,
        north: 44.2
      });
      const url = new URL(urlStr);
      assert.equal(url.origin + url.pathname, layers.PADUS_QUERY_URL);
      assert.equal(url.searchParams.get("where"), "1=1");
      assert.equal(url.searchParams.get("geometry"), "-74.1,44,-73.8,44.2");
      assert.equal(url.searchParams.get("geometryType"), "esriGeometryEnvelope");
      assert.equal(url.searchParams.get("inSR"), "4326");
      assert.equal(url.searchParams.get("outSR"), "4326");
      assert.equal(url.searchParams.get("f"), "geojson");
      assert.equal(url.searchParams.get("outFields"), "Unit_Nm,Pub_Access,Mang_Type,Mang_Name,Des_Tp");
      assert.equal(url.searchParams.get("resultRecordCount"), "150");

      const high = new URL(layers.buildPadusQueryUrl(
        { west: -74.1, south: 44.0, east: -73.8, north: 44.2 },
        { resultRecordCount: 999 }
      ));
      assert.equal(high.searchParams.get("resultRecordCount"), "500");

      const low = new URL(layers.buildPadusQueryUrl(
        { west: -74.1, south: 44.0, east: -73.8, north: 44.2 },
        { resultRecordCount: 0 }
      ));
      assert.equal(low.searchParams.get("resultRecordCount"), "1");
    });

    it("returns empty string on invalid bounds", () => {
      assert.equal(layers.buildPadusQueryUrl(null), "");
      assert.equal(layers.buildPadusQueryUrl({ west: -73, south: 44, east: -74, north: 45 }), "");
      assert.equal(layers.buildPadusQueryUrl({ west: -74, south: 45, east: -73, north: 44 }), "");
      assert.equal(layers.buildPadusQueryUrl({ west: NaN, south: 44, east: -73, north: 45 }), "");
    });
  });

  describe("padusStyleForAccess", () => {
    it("returns expected styles for OA, RA, XA, UK, and unknown values", () => {
      const oa = layers.padusStyleForAccess("OA");
      assert.equal(oa.color, "#10b981");
      assert.equal(oa.fillColor, "#10b981");
      assert.equal(oa.label, "Open Access");
      assert.ok(oa.fillOpacity > 0 && oa.weight > 0);

      const ra = layers.padusStyleForAccess("ra");
      assert.equal(ra.color, "#f59e0b");
      assert.equal(ra.fillColor, "#f59e0b");
      assert.equal(ra.label, "Restricted");

      const xa = layers.padusStyleForAccess(" XA ");
      assert.equal(xa.color, "#ef4444");
      assert.equal(xa.fillColor, "#ef4444");
      assert.equal(xa.label, "Closed");

      const uk = layers.padusStyleForAccess("UK");
      assert.equal(uk.color, "#64748b");
      assert.equal(uk.fillColor, "#64748b");
      assert.equal(uk.label, "Unknown");

      assert.deepEqual(layers.padusStyleForAccess(null), uk);
      assert.deepEqual(layers.padusStyleForAccess("OTHER"), uk);
    });
  });
});
