"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const overlays = require("../js/terrain-overlays.js");

const WORLD_HALF = 20037508.342789244;

describe("terrain-overlays.js", () => {
  describe("constants", () => {
    it("exports LANDFIRE LF2025 base, TreeMap reference URLs, and default tile size", () => {
      assert.equal(
        overlays.LANDFIRE_BASE,
        "https://lfps.usgs.gov/arcgis/rest/services/Landfire_LF2025"
      );
      assert.equal(
        overlays.TREEMAP_EXPLORER_URL,
        "https://apps.fs.usda.gov/lcms-viewer/treemap.html"
      );
      assert.equal(
        overlays.TREEMAP_DATA_URL,
        "https://data.fs.usda.gov/geodata/rastergateway/treemap/"
      );
      assert.equal(overlays.DEFAULT_TILE_SIZE, 256);
    });

    it("defines the 5 frozen LANDFIRE overlay configs with server-verified legend metadata", () => {
      assert.ok(Object.isFrozen(overlays.OVERLAYS));
      assert.equal(overlays.OVERLAYS.length, 5);

      const expected = [
        { id: "cc", service: "LF2025_CC_CONUS", defaultOpacity: 0.55, legendClass: "ramp-bar-cc", legendType: "ramp" },
        { id: "cbd", service: "LF2025_CBD_CONUS", defaultOpacity: 0.55, legendClass: "ramp-bar-cbd", legendType: "ramp" },
        { id: "cbh", service: "LF2025_CBH_CONUS", defaultOpacity: 0.55, legendClass: "ramp-bar-cbh", legendType: "ramp" },
        { id: "evc", service: "LF2025_EVC_CONUS", defaultOpacity: 0.5, legendClass: "ramp-bar-evc", legendType: "categories" },
        { id: "fbfm40", service: "LF2025_FBFM40_CONUS", defaultOpacity: 0.52, legendClass: "ramp-bar-fbfm", legendType: "categories" }
      ];

      for (let i = 0; i < expected.length; i++) {
        const item = overlays.OVERLAYS[i];
        assert.ok(Object.isFrozen(item));
        assert.equal(item.id, expected[i].id);
        assert.equal(item.service, expected[i].service);
        assert.equal(item.defaultOpacity, expected[i].defaultOpacity);
        assert.equal(item.legendClass, expected[i].legendClass);
        assert.equal(item.legendType, expected[i].legendType);
        assert.ok(item.label.length > 0);
        assert.ok(item.shortLabel.length > 0);
        assert.ok(item.description.length > 0);
        assert.ok(item.skiHint.length > 0);
        assert.ok(item.attribution.includes("LANDFIRE LF2025"));
        assert.ok(item.legendLabel.length > 0);
        assert.ok(item.legendLow.length > 0);
        assert.ok(item.legendHigh.length > 0);
      }

      const cc = overlays.getOverlayById("cc");
      assert.equal(cc.label, "Tree Canopy Cover (CC)");
      assert.equal(cc.shortLabel, "Canopy Cover");
      assert.equal(cc.legendLabel, "Canopy Cover");
      assert.equal(cc.legendLow, "10%");
      assert.equal(cc.legendHigh, "90–100%");
      assert.equal(cc.nonForestedColor, "#b0b0b0");
      assert.equal(cc.nonForestedLabel, "Non-forested");
      assert.ok(Object.isFrozen(cc.legendStops));
      assert.deepEqual(cc.legendStops, [
        "#eaffbf",
        "#bbe695",
        "#8cc96d",
        "#62b04a",
        "#3b992b",
        "#008000",
        "#0f5c0b",
        "#113d0c",
        "#10240c"
      ]);

      const cbd = overlays.getOverlayById("cbd");
      assert.equal(cbd.legendLow, "0.01 Open");
      assert.equal(cbd.legendHigh, "0.45+ kg/m³");
      assert.equal(cbd.nonForestedColor, "#000000");
      assert.equal(cbd.nonForestedLabel, "Non-forested");
      assert.ok(Object.isFrozen(cbd.legendStops));
      assert.deepEqual(cbd.legendStops, ["#beffe8", "#94d8da", "#6eb4cd", "#4089be", "#004da8"]);
      assert.match(cbd.skiHint, /cyan\/blue/i);
      assert.match(cbd.skiHint, /black/i);

      const cbh = overlays.getOverlayById("cbh");
      assert.equal(cbh.legendLow, "0.2 m low");
      assert.equal(cbh.legendHigh, "10+ m high");
      assert.equal(cbh.nonForestedColor, "#000000");
      assert.equal(cbh.nonForestedLabel, "Non-forested");
      assert.ok(Object.isFrozen(cbh.legendStops));
      assert.deepEqual(cbh.legendStops, ["#faa905", "#e6a317", "#c0973a", "#808373", "#4070ad", "#005ce6"]);
      assert.match(cbh.skiHint, /amber/i);
      assert.match(cbh.skiHint, /blue/i);
      assert.match(cbh.skiHint, /black/i);

      const evc = overlays.getOverlayById("evc");
      assert.ok(Object.isFrozen(evc.legendCategories));
      assert.equal(evc.legendCategories.length, 5);
      for (const cat of evc.legendCategories) {
        assert.ok(Object.isFrozen(cat));
      }
      assert.deepEqual(evc.legendCategories, [
        { label: "Tree", color: "#408f28", range: "10–99%" },
        { label: "Shrub", color: "#c47654", range: "10–79%" },
        { label: "Herb", color: "#ff8d36", range: "10–99%" },
        { label: "Crops", color: "#ffff78" },
        { label: "Developed", color: "#ad001c" }
      ]);

      const fbfm40 = overlays.getOverlayById("fbfm40");
      assert.ok(Object.isFrozen(fbfm40.legendCategories));
      assert.equal(fbfm40.legendCategories.length, 7);
      for (const cat of fbfm40.legendCategories) {
        assert.ok(Object.isFrozen(cat));
      }
      assert.deepEqual(fbfm40.legendCategories, [
        { label: "TL (Timber Litter)", color: "#00c5ff", hint: "Cleanest" },
        { label: "TU (Understory)", color: "#70a800" },
        { label: "GR (Grass)", color: "#f5de29" },
        { label: "GS (Grass-Shrub)", color: "#ff6300" },
        { label: "SH (Brush)", color: "#a83800", hint: "Avoid" },
        { label: "SB (Slash/Blowdown)", color: "#c500ff", hint: "Avoid" },
        { label: "NB (Non-burn/Water)", color: "#686868" }
      ]);
    });
  });

  describe("listOverlays", () => {
    it("returns a shallow copy of OVERLAYS", () => {
      const list = overlays.listOverlays();
      assert.equal(list.length, 5);
      assert.notEqual(list, overlays.OVERLAYS);
      assert.deepEqual(list, overlays.OVERLAYS);

      list.pop();
      assert.equal(overlays.OVERLAYS.length, 5);
      assert.equal(overlays.listOverlays().length, 5);
    });
  });

  describe("getOverlayById", () => {
    it("returns matching overlay configs for valid IDs", () => {
      assert.equal(overlays.getOverlayById("cc").service, "LF2025_CC_CONUS");
      assert.equal(overlays.getOverlayById("cbd").service, "LF2025_CBD_CONUS");
      assert.equal(overlays.getOverlayById("cbh").service, "LF2025_CBH_CONUS");
      assert.equal(overlays.getOverlayById("evc").service, "LF2025_EVC_CONUS");
      assert.equal(overlays.getOverlayById("fbfm40").service, "LF2025_FBFM40_CONUS");
    });

    it("returns null for unknown or invalid IDs", () => {
      assert.equal(overlays.getOverlayById("unknown"), null);
      assert.equal(overlays.getOverlayById("CBD"), null);
      assert.equal(overlays.getOverlayById(""), null);
      assert.equal(overlays.getOverlayById(null), null);
      assert.equal(overlays.getOverlayById(undefined), null);
      assert.equal(overlays.getOverlayById(123), null);
    });
  });

  describe("mercatorBboxFromTile", () => {
    it("returns the full Web Mercator world extent for tile (0, 0, 0)", () => {
      const bbox = overlays.mercatorBboxFromTile(0, 0, 0);
      assert.deepEqual(bbox, [-WORLD_HALF, -WORLD_HALF, WORLD_HALF, WORLD_HALF]);
    });

    it("computes accurate quadrants at zoom 1", () => {
      assert.deepEqual(overlays.mercatorBboxFromTile(0, 0, 1), [-WORLD_HALF, 0, 0, WORLD_HALF]);
      assert.deepEqual(overlays.mercatorBboxFromTile(1, 0, 1), [0, 0, WORLD_HALF, WORLD_HALF]);
      assert.deepEqual(overlays.mercatorBboxFromTile(0, 1, 1), [-WORLD_HALF, -WORLD_HALF, 0, 0]);
      assert.deepEqual(overlays.mercatorBboxFromTile(1, 1, 1), [0, -WORLD_HALF, WORLD_HALF, 0]);
    });

    it("computes standard tile coords at higher zoom levels", () => {
      const z = 12;
      const x = 852;
      const y = 1554;
      const bbox = overlays.mercatorBboxFromTile(x, y, z);
      assert.equal(bbox.length, 4);
      const [minX, minY, maxX, maxY] = bbox;
      const expectedSpan = (WORLD_HALF * 2) / Math.pow(2, z);
      assert.ok(Math.abs((maxX - minX) - expectedSpan) < 1e-6);
      assert.ok(Math.abs((maxY - minY) - expectedSpan) < 1e-6);
      assert.ok(minX < maxX && minY < maxY);
      assert.ok(Math.abs(minX - (-WORLD_HALF + x * expectedSpan)) < 1e-6);
      assert.ok(Math.abs(maxY - (WORLD_HALF - y * expectedSpan)) < 1e-6);
    });

    it("returns null for invalid tile coordinates", () => {
      assert.equal(overlays.mercatorBboxFromTile(0, 0, -1), null);
      assert.equal(overlays.mercatorBboxFromTile(0, 0, 1.5), null);
      assert.equal(overlays.mercatorBboxFromTile(-1, 0, 2), null);
      assert.equal(overlays.mercatorBboxFromTile(0, -1, 2), null);
      assert.equal(overlays.mercatorBboxFromTile(4, 0, 2), null);
      assert.equal(overlays.mercatorBboxFromTile(0, 4, 2), null);
      assert.equal(overlays.mercatorBboxFromTile(NaN, 0, 5), null);
      assert.equal(overlays.mercatorBboxFromTile(0, Infinity, 5), null);
      assert.equal(overlays.mercatorBboxFromTile("0", 0, 1), null);
      assert.equal(overlays.mercatorBboxFromTile(null, 0, 1), null);
      assert.equal(overlays.mercatorBboxFromTile(0, undefined, 1), null);
    });
  });

  describe("buildExportImageUrl", () => {
    it("builds valid exportImage URLs for all 5 LANDFIRE services", () => {
      const bbox = [-11900000, 4700000, -11890000, 4710000];
      const expectedServices = {
        cc: "LF2025_CC_CONUS",
        cbd: "LF2025_CBD_CONUS",
        cbh: "LF2025_CBH_CONUS",
        evc: "LF2025_EVC_CONUS",
        fbfm40: "LF2025_FBFM40_CONUS"
      };

      for (const [id, service] of Object.entries(expectedServices)) {
        const rawUrl = overlays.buildExportImageUrl(id, bbox);
        const parsed = new URL(rawUrl);
        assert.equal(parsed.origin, "https://lfps.usgs.gov");
        assert.equal(
          parsed.pathname,
          `/arcgis/rest/services/Landfire_LF2025/${service}/ImageServer/exportImage`
        );
        assert.equal(parsed.searchParams.get("bbox"), "-11900000,4700000,-11890000,4710000");
        assert.equal(parsed.searchParams.get("bboxSR"), "3857");
        assert.equal(parsed.searchParams.get("imageSR"), "3857");
        assert.equal(parsed.searchParams.get("size"), "256,256");
        assert.equal(parsed.searchParams.get("format"), "png32");
        assert.equal(parsed.searchParams.get("transparent"), "true");
        assert.equal(parsed.searchParams.get("noData"), "0");
        assert.equal(parsed.searchParams.get("f"), "image");
      }
    });

    it("accepts a comma-separated bbox string", () => {
      const rawUrl = overlays.buildExportImageUrl("cbd", "-11900000, 4700000, -11890000, 4710000");
      const parsed = new URL(rawUrl);
      assert.equal(parsed.searchParams.get("bbox"), "-11900000,4700000,-11890000,4710000");
    });

    it("supports custom tile sizes and clamps to 64..1024", () => {
      const bbox = [-1000, -1000, 1000, 1000];
      assert.equal(
        new URL(overlays.buildExportImageUrl("evc", bbox, { size: 512 })).searchParams.get("size"),
        "512,512"
      );
      assert.equal(
        new URL(overlays.buildExportImageUrl("evc", bbox, { size: 16 })).searchParams.get("size"),
        "64,64"
      );
      assert.equal(
        new URL(overlays.buildExportImageUrl("evc", bbox, { size: 4096 })).searchParams.get("size"),
        "1024,1024"
      );
      assert.equal(
        new URL(overlays.buildExportImageUrl("evc", bbox, { size: 0 })).searchParams.get("size"),
        "256,256"
      );
      assert.equal(
        new URL(overlays.buildExportImageUrl("evc", bbox, { size: NaN })).searchParams.get("size"),
        "256,256"
      );
      assert.equal(
        new URL(overlays.buildExportImageUrl("evc", bbox, { size: 127.6 })).searchParams.get("size"),
        "128,128"
      );
    });

    it("returns empty string for invalid overlayId or bbox", () => {
      const bbox = [-1000, -1000, 1000, 1000];
      assert.equal(overlays.buildExportImageUrl("invalid", bbox), "");
      assert.equal(overlays.buildExportImageUrl("", bbox), "");
      assert.equal(overlays.buildExportImageUrl(null, bbox), "");
      assert.equal(overlays.buildExportImageUrl("cbd", null), "");
      assert.equal(overlays.buildExportImageUrl("cbd", [1, 2, 3]), "");
      assert.equal(overlays.buildExportImageUrl("cbd", [1, 2, NaN, 4]), "");
      assert.equal(overlays.buildExportImageUrl("cbd", [100, 0, 100, 10]), "");
      assert.equal(overlays.buildExportImageUrl("cbd", [100, 50, 0, 100]), "");
      assert.equal(overlays.buildExportImageUrl("cbd", [0, 50, 100, 50]), "");
      assert.equal(overlays.buildExportImageUrl("cbd", "1,2,3"), "");
      assert.equal(overlays.buildExportImageUrl("cbd", "1,2,bad,4"), "");
      assert.equal(overlays.buildExportImageUrl("cbd", "1,,3,4"), "");
      assert.equal(overlays.buildExportImageUrl("cbd", {}), "");
    });
  });

  describe("buildTileUrl", () => {
    it("combines mercatorBboxFromTile and buildExportImageUrl", () => {
      const expectedBbox = overlays.mercatorBboxFromTile(1, 0, 1);
      const expectedUrl = overlays.buildExportImageUrl("fbfm40", expectedBbox, { size: 512 });
      const actualUrl = overlays.buildTileUrl("fbfm40", 1, 0, 1, { size: 512 });
      assert.equal(actualUrl, expectedUrl);

      const parsed = new URL(actualUrl);
      assert.equal(
        parsed.pathname,
        "/arcgis/rest/services/Landfire_LF2025/LF2025_FBFM40_CONUS/ImageServer/exportImage"
      );
      assert.equal(parsed.searchParams.get("bbox"), `0,0,${WORLD_HALF},${WORLD_HALF}`);
      assert.equal(parsed.searchParams.get("size"), "512,512");
    });

    it("returns empty string for invalid overlay or tile coordinates", () => {
      assert.equal(overlays.buildTileUrl("invalid", 0, 0, 0), "");
      assert.equal(overlays.buildTileUrl("cbd", -1, 0, 1), "");
      assert.equal(overlays.buildTileUrl("cbd", 2, 0, 1), "");
      assert.equal(overlays.buildTileUrl("cbd", 0, 0, -1), "");
    });
  });

  describe("buildIdentifyUrl", () => {
    it("builds valid EPSG:3857 identify URLs for all 5 overlays", () => {
      const lat = 40.5763;
      const lon = -111.6319;
      const expectedServices = {
        cc: "LF2025_CC_CONUS",
        cbd: "LF2025_CBD_CONUS",
        cbh: "LF2025_CBH_CONUS",
        evc: "LF2025_EVC_CONUS",
        fbfm40: "LF2025_FBFM40_CONUS"
      };

      const expectedX = (lon * Math.PI / 180) * 6378137;
      const expectedY = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI / 180) / 2)) * 6378137;

      for (const [id, service] of Object.entries(expectedServices)) {
        const rawUrl = overlays.buildIdentifyUrl(id, lat, lon);
        const parsed = new URL(rawUrl);
        assert.equal(parsed.origin, "https://lfps.usgs.gov");
        assert.equal(
          parsed.pathname,
          `/arcgis/rest/services/Landfire_LF2025/${service}/ImageServer/identify`
        );
        assert.equal(parsed.searchParams.get("geometryType"), "esriGeometryPoint");
        assert.equal(parsed.searchParams.get("returnGeometry"), "false");
        assert.equal(parsed.searchParams.get("returnCatalogItems"), "false");
        assert.equal(parsed.searchParams.get("f"), "json");

        const geom = JSON.parse(parsed.searchParams.get("geometry"));
        assert.deepEqual(geom.spatialReference, { wkid: 3857 });
        assert.ok(Math.abs(geom.x - expectedX) < 1e-4);
        assert.ok(Math.abs(geom.y - expectedY) < 1e-4);
      }
    });

    it("handles origin (0, 0) and extreme valid coordinates without Infinity/NaN", () => {
      const originGeom = JSON.parse(
        new URL(overlays.buildIdentifyUrl("cc", 0, 0)).searchParams.get("geometry")
      );
      assert.equal(originGeom.x, 0);
      assert.ok(Math.abs(originGeom.y) < 1e-9);

      const poleGeom = JSON.parse(
        new URL(overlays.buildIdentifyUrl("cc", 90, 180)).searchParams.get("geometry")
      );
      assert.ok(Number.isFinite(poleGeom.x));
      assert.ok(Number.isFinite(poleGeom.y));
      assert.ok(Math.abs(poleGeom.x - WORLD_HALF) < 1e-6);
      assert.ok(Math.abs(poleGeom.y - WORLD_HALF) < 1e-3);

      const southPoleGeom = JSON.parse(
        new URL(overlays.buildIdentifyUrl("cc", -90, -180)).searchParams.get("geometry")
      );
      assert.ok(Number.isFinite(southPoleGeom.x));
      assert.ok(Number.isFinite(southPoleGeom.y));
      assert.ok(Math.abs(southPoleGeom.x + WORLD_HALF) < 1e-6);
      assert.ok(Math.abs(southPoleGeom.y + WORLD_HALF) < 1e-3);
    });

    it("returns empty string for invalid overlayId or coordinates", () => {
      assert.equal(overlays.buildIdentifyUrl("unknown", 40, -111), "");
      assert.equal(overlays.buildIdentifyUrl("", 40, -111), "");
      assert.equal(overlays.buildIdentifyUrl(null, 40, -111), "");
      assert.equal(overlays.buildIdentifyUrl("cc", 90.01, 0), "");
      assert.equal(overlays.buildIdentifyUrl("cc", -90.01, 0), "");
      assert.equal(overlays.buildIdentifyUrl("cc", 0, 180.01), "");
      assert.equal(overlays.buildIdentifyUrl("cc", 0, -180.01), "");
      assert.equal(overlays.buildIdentifyUrl("cc", NaN, 0), "");
      assert.equal(overlays.buildIdentifyUrl("cc", 0, Infinity), "");
      assert.equal(overlays.buildIdentifyUrl("cc", "40", -111), "");
      assert.equal(overlays.buildIdentifyUrl("cc", 40, null), "");
      assert.equal(overlays.buildIdentifyUrl("cc", undefined, -111), "");
    });
  });

  describe("formatIdentifyValue", () => {
    it("handles NoData sentinels consistently across overlays", () => {
      const ids = ["cc", "cbd", "cbh", "evc", "fbfm40"];
      const empties = ["NoData", "nodata", " NoData ", -9999, "-9999", "", "   ", null, undefined, NaN];
      for (const id of ids) {
        for (const val of empties) {
          assert.equal(overlays.formatIdentifyValue(id, val), "No data");
        }
      }
    });

    it("formats cc (Canopy Cover) values", () => {
      assert.equal(overlays.formatIdentifyValue("cc", 0), "Non-forested");
      assert.equal(overlays.formatIdentifyValue("cc", "0"), "Non-forested");
      assert.equal(overlays.formatIdentifyValue("cc", 1), "Non-forested");
      assert.equal(overlays.formatIdentifyValue("cc", 9), "Non-forested");
      assert.equal(overlays.formatIdentifyValue("cc", 10), "10% tree cover");
      assert.equal(overlays.formatIdentifyValue("cc", "45"), "45% tree cover");
      assert.equal(overlays.formatIdentifyValue("cc", 100), "100% tree cover");
      assert.equal(overlays.formatIdentifyValue("cc", 105), "105");
      assert.equal(overlays.formatIdentifyValue("cc", -5), "-5");
      assert.equal(overlays.formatIdentifyValue("cc", "Custom"), "Custom");
    });

    it("formats cbd (Canopy Bulk Density) values", () => {
      assert.equal(overlays.formatIdentifyValue("cbd", 0), "Non-forested");
      assert.equal(overlays.formatIdentifyValue("cbd", "0"), "Non-forested");
      assert.equal(overlays.formatIdentifyValue("cbd", 1), "0.01 kg/m³");
      assert.equal(overlays.formatIdentifyValue("cbd", "18"), "0.18 kg/m³");
      assert.equal(overlays.formatIdentifyValue("cbd", 45), "0.45 kg/m³");
      assert.equal(overlays.formatIdentifyValue("cbd", "Dense"), "Dense");
    });

    it("formats cbh (Canopy Base Height) values", () => {
      assert.equal(overlays.formatIdentifyValue("cbh", 0), "Non-forested");
      assert.equal(overlays.formatIdentifyValue("cbh", "0"), "Non-forested");
      assert.equal(overlays.formatIdentifyValue("cbh", 2), "0.2 m");
      assert.equal(overlays.formatIdentifyValue("cbh", "35"), "3.5 m");
      assert.equal(overlays.formatIdentifyValue("cbh", 100), "10.0 m");
      assert.equal(overlays.formatIdentifyValue("cbh", "Low"), "Low");
    });

    it("formats evc (Existing Vegetation Cover) values and descriptive labels", () => {
      assert.equal(overlays.formatIdentifyValue("evc", 101), "Tree cover 1%");
      assert.equal(overlays.formatIdentifyValue("evc", "168"), "Tree cover 68%");
      assert.equal(overlays.formatIdentifyValue("evc", 199), "Tree cover 99%");
      assert.equal(overlays.formatIdentifyValue("evc", 201), "Shrub cover 1%");
      assert.equal(overlays.formatIdentifyValue("evc", 245), "Shrub cover 45%");
      assert.equal(overlays.formatIdentifyValue("evc", 299), "Shrub cover 99%");
      assert.equal(overlays.formatIdentifyValue("evc", 301), "Herb cover 1%");
      assert.equal(overlays.formatIdentifyValue("evc", 372), "Herb cover 72%");
      assert.equal(overlays.formatIdentifyValue("evc", 399), "Herb cover 99%");
      assert.equal(overlays.formatIdentifyValue("evc", 11), "Class 11");
      assert.equal(overlays.formatIdentifyValue("evc", 24), "Class 24");
      assert.equal(overlays.formatIdentifyValue("evc", "  Tree Cover = 68%  "), "Tree Cover = 68%");
    });

    it("formats fbfm40 Scott & Burgan fuel model codes", () => {
      assert.equal(overlays.formatIdentifyValue("fbfm40", 91), "NB1 Urban");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 92), "NB2 Snow/Ice");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 93), "NB3 Ag");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 98), "NB8 Water");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 99), "NB9 Bare");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 101), "GR1 Grass");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 109), "GR9 Grass");
      assert.equal(overlays.formatIdentifyValue("fbfm40", "121"), "GS1 Grass-Shrub");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 124), "GS4 Grass-Shrub");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 141), "SH1 Brush");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 149), "SH9 Brush");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 161), "TU1 Understory");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 165), "TU5 Understory");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 181), "TL1 Timber Litter");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 189), "TL9 Timber Litter");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 201), "SB1 Slash/Blowdown");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 204), "SB4 Slash/Blowdown");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 150), "150");
      assert.equal(overlays.formatIdentifyValue("fbfm40", 101.5), "101.5");
      assert.equal(overlays.formatIdentifyValue("fbfm40", "TL5"), "TL5");
    });

    it("falls back to trimmed string for unknown overlay IDs", () => {
      assert.equal(overlays.formatIdentifyValue("other", "  42  "), "42");
      assert.equal(overlays.formatIdentifyValue("other", 42), "42");
    });
  });
});
