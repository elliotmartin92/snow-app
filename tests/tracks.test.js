"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const tracks = require("../js/tracks.js");
const tours = require("../js/tours.js");

function makeOutAndBackPoints(countPerSide = 25) {
  const pts = [];
  const baseLat = 42.5000;
  const baseLon = -78.5300;
  const topLat = 42.4900; // ~1.11 km south (so descent goes N: ~0 deg)
  const topLon = -78.5300;
  const baseEle = 400;
  const topEle = 600;

  for (let i = 0; i <= countPerSide; i++) {
    const t = i / countPerSide;
    pts.push([
      baseLat + t * (topLat - baseLat),
      baseLon + t * (topLon - baseLon),
      baseEle + t * (topEle - baseEle)
    ]);
  }
  for (let i = 1; i <= countPerSide; i++) {
    const t = i / countPerSide;
    pts.push([
      topLat + t * (baseLat - topLat),
      topLon + t * (baseLon - topLon),
      topEle + t * (baseEle - topEle)
    ]);
  }
  return pts;
}

describe("generateTrackId and haversineKm", () => {
  it("generates custom-<ts>-<rand> IDs", () => {
    const id = tracks.generateTrackId();
    assert.match(id, /^custom-\d+-[a-z0-9]+$/);
  });

  it("computes accurate great-circle distance", () => {
    const dKm = tracks.haversineKm(42.5, -78.5, 42.51, -78.5);
    assert.ok(dKm > 1.1 && dKm < 1.12, `expected ~1.11 km, got ${dKm}`);
  });
});

describe("buildTrackFromPoints", () => {
  it("computes full metrics matching SnowBase route schema", () => {
    const pts = makeOutAndBackPoints(25); // 51 points
    const tr = tracks.buildTrackFromPoints(pts, {
      name: "  Blue   Ridge\nTour  ",
      zone: "  My Zone  ",
      zoneColor: "#10b981",
      roundTrip: true,
      note: "  Good\tpowder  ",
      url: "https://example.com/tour",
      flags: ["steep", ""]
    });

    assert.match(tr.id, /^custom-/);
    assert.equal(tr.name, "Blue Ridge Tour");
    assert.equal(tr.zone, "My Zone");
    assert.equal(tr.zoneColor, "#10b981");
    assert.equal(tr.type, "SKI_TOUR");
    assert.equal(tr.roundTrip, true);
    assert.equal(tr.points, 51);
    assert.equal(tr.elevSource, "gpx");
    assert.equal(tr.isCustom, true);
    assert.equal(tr.note, "Good powder");
    assert.equal(tr.url, "https://example.com/tour");
    assert.deepEqual(tr.flags, ["steep"]);

    assert.equal(tr.minEleM, 400);
    assert.equal(tr.maxEleM, 600);
    assert.equal(tr.reliefM, 200);
    assert.ok(Math.abs(tr.vertGainM - 200) < 0.5);
    assert.ok(Math.abs(tr.vertLossM - 200) < 0.5);
    assert.ok(tr.distanceKm > 2.2 && tr.distanceKm < 2.25);
    assert.ok(tr.distanceMi > 1.35 && tr.distanceMi < 1.42);
    assert.ok(tr.spanKm >= 1.0);
    assert.equal(tr.hasMultiPixelSpan, true);

    assert.ok(tr.avgSlopeDeg > 0);
    assert.ok(tr.p90SlopeDeg >= tr.avgSlopeDeg);
    assert.ok(tr.maxSlopeDeg >= tr.p90SlopeDeg);

    assert.equal(tr.aspectLabel, "N");
    assert.equal(tr.aspectDeg, 0);

    assert.deepEqual(tr.basePt, [42.5, -78.53, 400]);
    assert.deepEqual(tr.topPt, [42.49, -78.53, 600]);
    assert.equal(tr.latlngs.length, 51);
    assert.ok(tr.profile.length <= 42);
    assert.ok(tr.profile.length >= 2);
  });

  it("supports object points and flat 2D fallback", () => {
    const tr = tracks.buildTrackFromPoints([
      { lat: 43.0, lon: -77.5 },
      { lat: 43.005, lon: -77.5 }
    ]);

    assert.equal(tr.name, "Untitled Tour");
    assert.equal(tr.zone, "Custom");
    assert.equal(tr.zoneColor, "#f59e0b");
    assert.equal(tr.elevSource, "flat");
    assert.equal(tr.minEleM, 0);
    assert.equal(tr.maxEleM, 0);
    assert.equal(tr.reliefM, 0);
    assert.equal(tr.vertGainM, 0);
    assert.equal(tr.vertLossM, 0);
    assert.equal(tr.avgSlopeDeg, 0);
    assert.equal(tr.aspectDeg, null);
    assert.equal(tr.aspectLabel, null);
    assert.equal(tr.hasMultiPixelSpan, false);
  });

  it("filters out invalid coordinates and throws on < 2 valid points", () => {
    const tr = tracks.buildTrackFromPoints([
      [91, -78, 100],
      [42.5, -181, 100],
      [NaN, -78, 100],
      [null, -78, 100],
      [42.5, -78.5, 400],
      [42.502, -78.5, 420]
    ]);
    assert.equal(tr.points, 2);
    assert.equal(tr.reliefM, 20);

    assert.throws(() => tracks.buildTrackFromPoints([[42.5, -78.5]]), /at least 2 valid points/);
    assert.throws(() => tracks.buildTrackFromPoints([[999, 0], [0, 999]]), /at least 2 valid points/);
  });

  it("ignores sub-0.4m elevation noise for gain/loss", () => {
    const tr = tracks.buildTrackFromPoints([
      [42.5, -78.5, 500.0],
      [42.501, -78.5, 500.3],
      [42.502, -78.5, 500.0],
      [42.503, -78.5, 501.0]
    ]);
    assert.equal(tr.vertGainM, 1);
    assert.equal(tr.vertLossM, 0);
  });

  it("sanitizes control characters and enforces max lengths", () => {
    const tr = tracks.buildTrackFromPoints(
      [[42.5, -78.5, 400], [42.505, -78.5, 450]],
      {
        name: "A".repeat(200),
        zone: "Z".repeat(100),
        note: "N".repeat(600)
      }
    );
    assert.equal(tr.name.length, 120);
    assert.equal(tr.zone.length, 60);
    assert.equal(tr.note.length, 500);
  });
});

describe("GPX export and parseTracksImport round-trip", () => {
  it("round-trips single and bulk tracks with XML escaping", () => {
    const t1 = tracks.buildTrackFromPoints(
      [[42.5, -78.5, 400], [42.505, -78.5, 480]],
      { name: `Rock & Roll <"North"> 'Line'`, note: "Best after 6\" & cold" }
    );
    const t2 = tracks.buildTrackFromPoints(
      [[42.6, -77.4, 300], [42.608, -77.405, 500]],
      { name: "Backside Glades", note: "" }
    );

    const singleGpx = tracks.trackToGpx(t1);
    assert.ok(singleGpx.startsWith("<?xml version=\"1.0\" encoding=\"UTF-8\"?>"));
    assert.ok(singleGpx.includes("xmlns=\"http://www.topografix.com/GPX/1/1\""));
    assert.ok(singleGpx.includes("&amp;"));
    assert.ok(singleGpx.includes("&lt;"));

    const parsedSingle = tracks.parseTracksImport(singleGpx, "rock.gpx");
    assert.equal(parsedSingle.format, "gpx");
    assert.equal(parsedSingle.tracks.length, 1);
    assert.equal(parsedSingle.tracks[0].name, t1.name);
    assert.equal(parsedSingle.tracks[0].note, t1.note);
    assert.equal(parsedSingle.tracks[0].reliefM, t1.reliefM);

    const bulkGpx = tracks.tracksToGpx([t1, t2], "My Pack");
    const parsedBulk = tracks.parseTracksImport(bulkGpx, "pack.gpx");
    assert.equal(parsedBulk.tracks.length, 2);
    assert.notEqual(parsedBulk.tracks[0].id, parsedBulk.tracks[1].id);
    assert.equal(parsedBulk.tracks[1].name, "Backside Glades");
    assert.equal(parsedBulk.tracks[1].reliefM, 200);
  });

  it("handles lon-before-lat, single quotes, <rte> fallback, and drops bad points with warnings", () => {
    const gpx = `<?xml version="1.0"?>
    <gpx version="1.1">
      <rte>
        <name>Route &amp; &#x2603; Test</name>
        <rtept lon='-78.50' lat='42.50'><ele>410.5</ele></rtept>
        <rtept lon="bad" lat="42.51"><ele>420</ele></rtept>
        <rtept lon='-78.51' lat='42.52'/>
      </rte>
    </gpx>`;

    const res = tracks.parseTracksImport(gpx, "route.gpx");
    assert.equal(res.format, "gpx");
    assert.equal(res.tracks.length, 1);
    assert.equal(res.tracks[0].name, "Route & ☃ Test");
    assert.equal(res.tracks[0].points, 2);
    assert.ok(res.warnings.length >= 1);
    assert.match(res.warnings[0], /Skipped 1 invalid point/);
  });

  it("omits <ele> in GPX only when non-finite", () => {
    const gpx = tracks.trackToGpx({
      name: "Mixed Ele",
      latlngs: [
        [42.5, -78.5, 450.2],
        [42.51, -78.5, NaN],
        [42.52, -78.5]
      ]
    });
    assert.ok(gpx.includes("<ele>450.2</ele>"));
    const eleCount = (gpx.match(/<ele>/g) || []).length;
    assert.equal(eleCount, 1);
  });
});

describe("GeoJSON export and parseTracksImport round-trip", () => {
  it("exports [lon, lat, ele] order and round-trips Feature & FeatureCollection", () => {
    const t1 = tracks.buildTrackFromPoints(
      [[42.5, -78.5, 400], [42.51, -78.52, 550]],
      { id: "geo-1", name: "Ridge Line", zone: "WNY", note: "Sunny", roundTrip: true }
    );
    const feat = tracks.trackToGeoJson(t1);
    assert.equal(feat.type, "Feature");
    assert.equal(feat.geometry.type, "LineString");
    assert.deepEqual(feat.geometry.coordinates[0], [-78.5, 42.5, 400]);
    assert.equal(feat.properties.id, "geo-1");
    assert.equal(feat.properties.isCustom, true);
    assert.equal(feat.properties.note, "Sunny");

    const parsedFeat = tracks.parseTracksImport(JSON.stringify(feat));
    assert.equal(parsedFeat.format, "geojson");
    assert.equal(parsedFeat.tracks.length, 1);
    assert.equal(parsedFeat.tracks[0].id, "geo-1");
    assert.equal(parsedFeat.tracks[0].zone, "WNY");
    assert.equal(parsedFeat.tracks[0].reliefM, 150);

    const fc = tracks.tracksToGeoJson([t1]);
    assert.equal(fc.type, "FeatureCollection");
    const parsedFc = tracks.parseTracksImport(JSON.stringify(fc));
    assert.equal(parsedFc.tracks.length, 1);
    assert.equal(parsedFc.tracks[0].name, "Ridge Line");
  });

  it("splits MultiLineString into individual tracks", () => {
    const mls = {
      type: "Feature",
      properties: { name: "Twin Lines", zone: "ADK" },
      geometry: {
        type: "MultiLineString",
        coordinates: [
          [[-74.0, 44.1, 800], [-74.01, 44.11, 1000]],
          [[-74.02, 44.12, 850], [-74.03, 44.13, 1100]]
        ]
      }
    };
    const res = tracks.parseTracksImport(JSON.stringify(mls));
    assert.equal(res.format, "geojson");
    assert.equal(res.tracks.length, 2);
    assert.equal(res.tracks[0].name, "Twin Lines (Part 1)");
    assert.equal(res.tracks[1].name, "Twin Lines (Part 2)");
    assert.equal(res.tracks[1].reliefM, 250);
  });
});

describe("SnowBase JSON export and parseTracksImport round-trip", () => {
  it("handles { version, tracks }, bare array, and single track object", () => {
    const t1 = tracks.buildTrackFromPoints(
      [[42.5, -78.5, 400], [42.505, -78.505, 520]],
      { id: "sb-1", name: "Bowl Lap", zone: "Custom" }
    );
    const exported = tracks.exportTracksJson([t1]);
    assert.equal(exported.version, 1);
    assert.equal(exported.app, "SnowBase");
    assert.ok(typeof exported.exportedAt === "string");

    const fromWrap = tracks.parseTracksImport(JSON.stringify(exported));
    assert.equal(fromWrap.format, "json");
    assert.equal(fromWrap.tracks.length, 1);
    assert.equal(fromWrap.tracks[0].id, "sb-1");

    const fromArr = tracks.parseTracksImport(JSON.stringify([t1]));
    assert.equal(fromArr.format, "json");
    assert.equal(fromArr.tracks.length, 1);

    const fromSingle = tracks.parseTracksImport(JSON.stringify(t1));
    assert.equal(fromSingle.format, "json");
    assert.equal(fromSingle.tracks.length, 1);
    assert.equal(fromSingle.tracks[0].reliefM, 120);
  });
});

describe("parseTracksImport error handling", () => {
  it("throws on malformed JSON, empty GPX, and unsupported text", () => {
    assert.throws(() => tracks.parseTracksImport("{bad json"), /Invalid JSON/);
    assert.throws(() => tracks.parseTracksImport("<gpx version=\"1.1\"></gpx>"), /No <trk> or <rte>/);
    assert.throws(
      () => tracks.parseTracksImport("<gpx><trk><name>Tiny</name><trkseg><trkpt lat=\"42\" lon=\"-78\"/></trkseg></trk></gpx>"),
      /No valid tracks found/
    );
    assert.throws(() => tracks.parseTracksImport("hello world"), /Unrecognized track file format/);
    assert.throws(() => tracks.parseTracksImport("   "), /empty/);
  });
});

describe("SnowBaseTours compatibility", () => {
  it("works with filterAndSortRoutes, groupRoutesByZone, and projectTourBase10d", () => {
    const custom = tracks.buildTrackFromPoints(makeOutAndBackPoints(20), {
      name: "Secret North Glade",
      zone: "Custom",
      zoneColor: "#f59e0b",
      roundTrip: true
    });

    const filtered = tours.filterAndSortRoutes([custom], {
      query: "secret",
      zone: "Custom",
      minReliefM: 150,
      onlyRoundTrip: true,
      sortBy: "relief"
    });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, custom.id);

    const grouped = tours.groupRoutesByZone([custom], ["Custom"]);
    assert.equal(grouped.length, 1);
    assert.equal(grouped[0].name, "Custom");
    assert.equal(grouped[0].routes[0].id, custom.id);

    const proj = tours.projectTourBase10d({
      baseDepthM: 0.5,
      route: custom,
      om: {
        days: [
          { date: "2026-01-10", deltaFromStartM: 0.1, snowfallCm: 10, avgFreezeM: 300 },
          { date: "2026-01-11", deltaFromStartM: -0.05, snowfallCm: 0, avgFreezeM: 700 }
        ]
      }
    });
    assert.ok(proj);
    assert.equal(proj.aspect.aspect, "N");
    assert.equal(proj.days.length, 2);
    assert.equal(proj.days[0].freezeBand, "all_snow");
    assert.equal(proj.days[1].freezeBand, "all_rain");
  });
});
