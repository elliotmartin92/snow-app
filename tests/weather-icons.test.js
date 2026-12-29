"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const snowMath = require("../js/snow-math.js");

const EMOJI_RE = /[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/u;
const GEOMETRY_RE = /<(path|circle|rect|polygon|polyline|line|ellipse)\b/;

function assertValidWxSvg(svg, label) {
  assert.equal(typeof svg, "string", `${label}: expected string`);
  assert.match(svg, /^<svg\b[^>]*>[\s\S]+<\/svg>$/, `${label}: expected inline <svg>...</svg>`);
  assert.match(svg, /\bviewBox="0 0 24 24"/, `${label}: missing viewBox`);
  assert.match(svg, /\baria-hidden="true"/, `${label}: missing aria-hidden="true"`);
  assert.match(svg, /\bfocusable="false"/, `${label}: missing focusable="false"`);
  assert.match(svg, /\bclass="wx-icon\b/, `${label}: missing wx-icon class`);
  assert.match(svg, GEOMETRY_RE, `${label}: missing SVG geometry element`);
  assert.equal(EMOJI_RE.test(svg), false, `${label}: SVG must not contain emoji or pictographs`);
}

describe("weather icons (inline SVG)", () => {
  it("maps every WMO code to a non-emoji [label, iconKey] tuple and valid SVG", () => {
    const codes = Object.keys(snowMath.WMO);
    assert.ok(codes.length >= 25, "expected full WMO table");

    for (const code of codes) {
      const info = snowMath.wmoInfo(Number(code));
      assert.ok(Array.isArray(info) && info.length === 2, `WMO ${code}: expected [label, key]`);
      const [label, key] = info;
      assert.ok(typeof label === "string" && label.length > 0, `WMO ${code}: empty label`);
      assert.match(key, /^[a-z-]+$/, `WMO ${code}: key should be clean slug, got ${key}`);
      assert.equal(EMOJI_RE.test(label), false, `WMO ${code}: label contains emoji`);
      assert.equal(EMOJI_RE.test(key), false, `WMO ${code}: key contains emoji`);
      assert.equal(snowMath.wmoIconKey(Number(code)), key);

      const svg = snowMath.wmoIconSvg(Number(code));
      assertValidWxSvg(svg, `WMO ${code}`);
      assert.ok(svg.includes(`wx-icon--${key}`), `WMO ${code}: expected modifier class wx-icon--${key}`);
    }
  });

  it("falls back gracefully for unknown, null, undefined, NaN, and prototype keys", () => {
    const badCodes = [999, -1, null, undefined, NaN, "", "toString", "constructor", "__proto__"];
    for (const bad of badCodes) {
      const info = snowMath.wmoInfo(bad);
      assert.deepEqual(info, ["Unknown", "unknown"], `expected Unknown fallback for ${String(bad)}`);
      assert.equal(snowMath.wmoIconKey(bad), "unknown");
      const svg = snowMath.wmoIconSvg(bad);
      assertValidWxSvg(svg, `bad code ${String(bad)}`);
      assert.ok(svg.includes("wx-icon--unknown"));
    }
  });

  it("supports numeric size shorthand and options while sanitizing invalid inputs", () => {
    const byNum = snowMath.wmoIconSvg(73, 20);
    assertValidWxSvg(byNum, "numeric size");
    assert.match(byNum, /\bwidth="20" height="20"/);

    const byObj = snowMath.wmoIconSvg(0, { size: 18, className: "custom-cls" });
    assertValidWxSvg(byObj, "options object");
    assert.match(byObj, /\bwidth="18" height="18"/);
    assert.match(byObj, /\bclass="wx-icon wx-icon--clear custom-cls"/);

    const badSize = snowMath.wmoIconSvg(0, { size: -5, className: 'a" onclick="x' });
    assertValidWxSvg(badSize, "sanitized options");
    assert.match(badSize, /\bwidth="16" height="16"/);
    assert.equal(badSize.includes('onclick="'), false);
  });

  it("renders valid emoji-free SVGs for droplet, warning, bell, and unknown glyphs", () => {
    for (const name of ["droplet", "warning", "bell", "nonexistent"]) {
      const svg = snowMath.weatherGlyphSvg(name, { size: 12 });
      assertValidWxSvg(svg, `glyph ${name}`);
      assert.match(svg, /\bwidth="12" height="12"/);
      assert.ok(svg.includes(`wx-icon--${name}`));
    }

    const customColor = snowMath.weatherGlyphSvg("warning", { size: 14, color: "#f5a623" });
    assert.ok(customColor.includes('stroke="#f5a623"'));

    const badColor = snowMath.weatherGlyphSvg("droplet", { color: 'red" onmouseover="bad()' });
    assert.equal(badColor.includes("onmouseover"), false);
    assert.ok(badColor.includes('stroke="#5ca8e6"'));
  });
});
