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

    it("defines the 4 frozen LANDFIRE overlay configs with expected metadata", () => {
      assert.ok(Object.isFrozen(overlays.OVERLAYS));
      assert.equal(overlays.OVERLAYS.length, 4);

      const expected = [
        { id: "cbd", service: "LF2025_CBD_CONUS", defaultOpacity: 0.55, legendClass: "ramp-bar-cbd" },
        { id: "cbh", service: "LF2025_CBH_CONUS", defaultOpacity: 0.55, legendClass: "ramp-bar-cbh" },
        { id: "evc", service: "LF2025_EVC_CONUS", defaultOpacity: 0.5, legendClass: "ramp-bar-evc" },
        { id: "fbfm40", service: "LF2025_FBFM40_CONUS", defaultOpacity: 0.52, legendClass: "ramp-bar-fbfm" }
      ];

      for (let i = 0; i < expected.length; i++) {
        const item = overlays.OVERLAYS[i];
        assert.ok(Object.isFrozen(item));
        assert.equal(item.id, expected[i].id);
        assert.equal(item.service, expected[i].service);
        assert.equal(item.defaultOpacity, expected[i].defaultOpacity);
        assert.equal(item.legendClass, expected[i].legendClass);
        assert.ok(item.label.length > 0);
        assert.ok(item.shortLabel.length > 0);
        assert.ok(item.description.length > 0);
        assert.ok(item.skiHint.length > 0);
        assert.ok(item.attribution.includes("LANDFIRE LF2025"));
        assert.ok(item.legendLabel.length > 0);
        assert.ok(item.legendLow.length > 0);
        assert.ok(item.legendHigh.length > 0);
      }
    });
  });

  describe("listOverlays", () => {
    it("returns a shallow copy of OVERLAYS", () => {
      const list = overlays.listOverlays();
      assert.equal(list.length, 4);
      assert.notEqual(list, overlays.OVERLAYS);
      assert.deepEqual(list, overlays.OVERLAYS);

      list.pop();
      assert.equal(overlays.OVERLAYS.length, 4);
      assert.equal(overlays.listOverlays().length, 4);
    });
  });

  describe("getOverlayById", () => {
    it("returns matching overlay configs for valid IDs", () => {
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
    it("builds valid exportImage URLs for all 4 LANDFIRE services", () => {
      const bbox = [-11900000, 4700000, -11890000, 4710000];
      const expectedServices = {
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
});
