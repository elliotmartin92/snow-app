(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseTracks = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MULTI_PIXEL_SPAN_KM = 1.0;
  const GAIN_LOSS_THRESHOLD_M = 0.4;
  const ASPECT_MIN_DE_M = 0.8;
  const ASPECT_MIN_WEIGHT_SUM = 5.0;
  const ASPECT_MIN_CONCENTRATION = 0.2;
  const MIN_SLOPE_RUN_M = 5.0;
  const MAX_PROFILE_POINTS = 42;
  const COMPASS_LABELS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const VALID_ELEV_SOURCES = new Set(["gpx", "dem", "flat"]);

  const DEFAULT_NAME = "Untitled Tour";
  const DEFAULT_ZONE = "Custom";
  const DEFAULT_ZONE_COLOR = "#f59e0b";
  const MAX_ID_LEN = 120;
  const MAX_NAME_LEN = 120;
  const MAX_ZONE_LEN = 60;
  const MAX_COLOR_LEN = 32;
  const MAX_URL_LEN = 500;
  const MAX_NOTE_LEN = 500;
  const MAX_FLAG_LEN = 48;

  function roundTo(val, decimals) {
    if (!Number.isFinite(val)) return 0;
    const f = 10 ** decimals;
    const r = Math.round(val * f) / f;
    return r === 0 ? 0 : r;
  }

  function sanitizeString(value, maxLen, fallback = "") {
    if (value === undefined || value === null) return fallback;
    const cleaned = String(value)
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x1F\x7F]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned) return fallback;
    return cleaned.length > maxLen ? cleaned.slice(0, maxLen).trim() : cleaned;
  }

  function stripInvalidXmlChars(value) {
    return String(value ?? "").replace(
      // eslint-disable-next-line no-control-regex
      /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,
      ""
    );
  }

  function escapeXml(value) {
    return stripInvalidXmlChars(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function unescapeXml(value) {
    if (typeof value !== "string") return "";
    return value
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
        const cp = parseInt(hex, 16);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : "";
      })
      .replace(/&#([0-9]+);/g, (_, dec) => {
        const cp = parseInt(dec, 10);
        return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : "";
      })
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, "\"")
      .replace(/&gt;/g, ">")
      .replace(/&lt;/g, "<")
      .replace(/&amp;/g, "&");
  }

  function unwrapCdataAndUnescape(raw) {
    if (typeof raw !== "string") return "";
    const parts = [];
    const cdataRe = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
    let lastIndex = 0;
    let match;
    while ((match = cdataRe.exec(raw)) !== null) {
      if (match.index > lastIndex) {
        parts.push(unescapeXml(raw.slice(lastIndex, match.index)));
      }
      parts.push(match[1]);
      lastIndex = cdataRe.lastIndex;
    }
    if (lastIndex < raw.length) {
      parts.push(unescapeXml(raw.slice(lastIndex)));
    }
    return parts.join("");
  }

  function toFiniteNumber(value) {
    if (typeof value === "number") {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) return null;
      const num = Number(trimmed);
      return Number.isFinite(num) ? num : null;
    }
    return null;
  }

  function isValidLatLon(lat, lon) {
    return (
      lat !== null &&
      lon !== null &&
      lat >= -90 &&
      lat <= 90 &&
      lon >= -180 &&
      lon <= 180
    );
  }

  function parsePoint(pt) {
    if (!pt) return null;
    let lat = null;
    let lon = null;
    let eleRaw = null;

    if (Array.isArray(pt)) {
      if (pt.length < 2) return null;
      lat = toFiniteNumber(pt[0]);
      lon = toFiniteNumber(pt[1]);
      eleRaw = pt.length >= 3 ? toFiniteNumber(pt[2]) : null;
    } else if (typeof pt === "object") {
      lat = toFiniteNumber(pt.lat);
      lon = toFiniteNumber(pt.lon);
      if (pt.eleM !== undefined) {
        eleRaw = toFiniteNumber(pt.eleM);
      } else if (pt.ele !== undefined) {
        eleRaw = toFiniteNumber(pt.ele);
      }
    } else {
      return null;
    }

    if (!isValidLatLon(lat, lon)) return null;
    return { lat, lon, eleM: eleRaw };
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371.0;
    const toRad = d => (d * Math.PI) / 180;
    const p1 = toRad(lat1);
    const p2 = toRad(lat2);
    const dp = toRad(lat2 - lat1);
    const dl = toRad(lon2 - lon1);
    const a =
      Math.sin(dp / 2) ** 2 +
      Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    const toRad = d => (d * Math.PI) / 180;
    const p1 = toRad(lat1);
    const p2 = toRad(lat2);
    const dl = toRad(lon2 - lon1);
    const y = Math.sin(dl) * Math.cos(p2);
    const x =
      Math.cos(p1) * Math.sin(p2) -
      Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
  }

  function compassLabel(deg) {
    if (deg === null || deg === undefined || !Number.isFinite(deg)) return null;
    const norm = ((deg % 360) + 360) % 360;
    return COMPASS_LABELS[Math.floor((norm + 22.5) / 45) % 8];
  }

  function percentile(sortedVals, p) {
    if (!sortedVals.length) return 0;
    const idx = (sortedVals.length - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sortedVals[lo];
    return sortedVals[lo] + (idx - lo) * (sortedVals[hi] - sortedVals[lo]);
  }

  function generateTrackId() {
    return "custom-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
  }

  function buildTrackFromPoints(points, meta = {}) {
    if (!Array.isArray(points)) {
      throw new Error("Track points must be an array.");
    }

    const opts = meta && typeof meta === "object" ? meta : {};
    const parsed = [];
    let hasNonZeroEle = false;

    for (let i = 0; i < points.length; i++) {
      const p = parsePoint(points[i]);
      if (!p) continue;
      const eleM = p.eleM !== null ? p.eleM : 0;
      if (p.eleM !== null && p.eleM !== 0) {
        hasNonZeroEle = true;
      }
      parsed.push([p.lat, p.lon, eleM]);
    }

    if (parsed.length < 2) {
      throw new Error(
        `Track requires at least 2 valid points (got ${parsed.length}).`
      );
    }

    const n = parsed.length;
    const latlngs = parsed.map(([lat, lon, ele]) => [
      roundTo(lat, 5),
      roundTo(lon, 5),
      roundTo(ele, 1)
    ]);

    const cumM = [0];
    for (let i = 1; i < n; i++) {
      const dM =
        haversineKm(
          parsed[i - 1][0],
          parsed[i - 1][1],
          parsed[i][0],
          parsed[i][1]
        ) * 1000;
      cumM.push(cumM[i - 1] + dM);
    }

    let minIdx = 0;
    let maxIdx = 0;
    for (let i = 1; i < n; i++) {
      if (parsed[i][2] < parsed[minIdx][2]) minIdx = i;
      if (parsed[i][2] > parsed[maxIdx][2]) maxIdx = i;
    }

    let gainM = 0;
    let lossM = 0;
    let weightedSin = 0;
    let weightedCos = 0;
    let weightSum = 0;

    for (let i = 0; i < n - 1; i++) {
      const de = parsed[i + 1][2] - parsed[i][2];
      if (de > GAIN_LOSS_THRESHOLD_M) {
        gainM += de;
      } else if (de < -GAIN_LOSS_THRESHOLD_M) {
        lossM += -de;
      }
      if (Math.abs(de) >= ASPECT_MIN_DE_M) {
        const b =
          de < 0
            ? bearingDeg(
                parsed[i][0],
                parsed[i][1],
                parsed[i + 1][0],
                parsed[i + 1][1]
              )
            : bearingDeg(
                parsed[i + 1][0],
                parsed[i + 1][1],
                parsed[i][0],
                parsed[i][1]
              );
        const w = Math.abs(de);
        const br = (b * Math.PI) / 180;
        weightedSin += Math.sin(br) * w;
        weightedCos += Math.cos(br) * w;
        weightSum += w;
      }
    }

    const profSlopes = [];
    for (let i = 0; i < n; i++) {
      const j0 = Math.max(0, i - 1);
      const j1 = Math.min(n - 1, i + 1);
      const dd = cumM[j1] - cumM[j0];
      const de = parsed[j1][2] - parsed[j0][2];
      const deg =
        dd >= MIN_SLOPE_RUN_M
          ? (Math.atan2(Math.abs(de), dd) * 180) / Math.PI
          : 0;
      profSlopes.push(deg);
    }

    const sortedSlopes = profSlopes.slice().sort((a, b) => a - b);
    const avgSlopeDeg = roundTo(
      profSlopes.reduce((acc, s) => acc + s, 0) / profSlopes.length,
      1
    );
    const p90SlopeDeg = roundTo(percentile(sortedSlopes, 0.9), 1);
    const maxSlopeDeg = roundTo(sortedSlopes[sortedSlopes.length - 1], 1);

    let aspectDeg = null;
    if (weightSum > ASPECT_MIN_WEIGHT_SUM) {
      const r = Math.hypot(weightedSin, weightedCos);
      if (r / weightSum >= ASPECT_MIN_CONCENTRATION) {
        aspectDeg =
          ((Math.round(
            ((Math.atan2(weightedSin, weightedCos) * 180) / Math.PI + 360) % 360
          ) %
            360) +
            360) %
          360;
      }
    }
    if (aspectDeg === null && maxIdx !== minIdx) {
      const rawAspect = bearingDeg(
        parsed[maxIdx][0],
        parsed[maxIdx][1],
        parsed[minIdx][0],
        parsed[minIdx][1]
      );
      aspectDeg = ((Math.round(rawAspect) % 360) + 360) % 360;
    }

    const minEleM = roundTo(parsed[minIdx][2], 1);
    const maxEleM = roundTo(parsed[maxIdx][2], 1);
    const reliefM = roundTo(maxEleM - minEleM, 1);
    const totalDistM = cumM[n - 1];
    const distanceKm = roundTo(totalDistM / 1000, 2);
    const distanceMi = roundTo(totalDistM / 1609.344, 2);

    const basePt = [
      roundTo(parsed[minIdx][0], 5),
      roundTo(parsed[minIdx][1], 5),
      minEleM
    ];
    const topPt = [
      roundTo(parsed[maxIdx][0], 5),
      roundTo(parsed[maxIdx][1], 5),
      maxEleM
    ];
    const spanKm = roundTo(
      haversineKm(basePt[0], basePt[1], topPt[0], topPt[1]),
      2
    );

    const targetN = Math.min(n, MAX_PROFILE_POINTS);
    let idxs;
    if (n <= targetN) {
      idxs = Array.from({ length: n }, (_, i) => i);
    } else {
      const seen = new Set();
      idxs = [];
      for (let i = 0; i < targetN; i++) {
        const idx = Math.round((i * (n - 1)) / (targetN - 1));
        if (!seen.has(idx)) {
          seen.add(idx);
          idxs.push(idx);
        }
      }
    }
    const profile = idxs.map(i => [
      roundTo(cumM[i] / 1000, 3),
      roundTo(parsed[i][2], 1),
      roundTo(profSlopes[i], 1)
    ]);

    const rawElevSource =
      typeof opts.elevSource === "string"
        ? opts.elevSource.trim().toLowerCase()
        : "";
    const elevSource = VALID_ELEV_SOURCES.has(rawElevSource)
      ? rawElevSource
      : hasNonZeroEle
      ? "gpx"
      : "flat";

    const id = sanitizeString(opts.id, MAX_ID_LEN, "") || generateTrackId();
    const name = sanitizeString(opts.name, MAX_NAME_LEN, DEFAULT_NAME);
    const zone = sanitizeString(opts.zone, MAX_ZONE_LEN, DEFAULT_ZONE);
    const zoneColor = sanitizeString(
      opts.zoneColor,
      MAX_COLOR_LEN,
      DEFAULT_ZONE_COLOR
    );
    const url = sanitizeString(opts.url, MAX_URL_LEN, "");
    const note = sanitizeString(opts.note, MAX_NOTE_LEN, "");
    const flags = Array.isArray(opts.flags)
      ? opts.flags
          .map(f => sanitizeString(f, MAX_FLAG_LEN, ""))
          .filter(Boolean)
      : [];

    const track = {
      id,
      name,
      zone,
      zoneColor,
      type: "SKI_TOUR",
      roundTrip: Boolean(opts.roundTrip),
      points: n,
      elevSource,
      distanceKm,
      distanceMi,
      minEleM,
      maxEleM,
      reliefM,
      vertGainM: roundTo(gainM, 1),
      vertLossM: roundTo(lossM, 1),
      avgSlopeDeg,
      p90SlopeDeg,
      maxSlopeDeg,
      aspectDeg,
      aspectLabel: compassLabel(aspectDeg),
      basePt,
      topPt,
      spanKm,
      hasMultiPixelSpan: spanKm >= MULTI_PIXEL_SPAN_KM,
      flags,
      url,
      latlngs,
      profile,
      isCustom: true
    };
    if (note) {
      track.note = note;
    }
    return track;
  }

  function normalizeCustomTrack(raw) {
    if (!raw || typeof raw !== "object") {
      throw new Error("Track must be an object.");
    }
    if (!Array.isArray(raw.latlngs)) {
      throw new Error("Track is missing a latlngs array.");
    }
    return buildTrackFromPoints(raw.latlngs, {
      id: raw.id,
      name: raw.name,
      zone: raw.zone,
      zoneColor: raw.zoneColor,
      roundTrip: raw.roundTrip,
      note: raw.note,
      url: raw.url,
      elevSource: raw.elevSource,
      flags: raw.flags
    });
  }

  function formatTrackGpxElement(track) {
    const t = track && typeof track === "object" ? track : {};
    const pts = Array.isArray(t.latlngs) ? t.latlngs : [];
    const lines = ["  <trk>"];
    lines.push(
      `    <name>${escapeXml(sanitizeString(t.name, MAX_NAME_LEN, DEFAULT_NAME))}</name>`
    );
    const note = sanitizeString(t.note, MAX_NOTE_LEN, "");
    if (note) {
      lines.push(`    <desc>${escapeXml(note)}</desc>`);
    }
    lines.push("    <trkseg>");
    for (let i = 0; i < pts.length; i++) {
      const p = parsePoint(pts[i]);
      if (!p) continue;
      const latStr = roundTo(p.lat, 5).toFixed(5);
      const lonStr = roundTo(p.lon, 5).toFixed(5);
      if (p.eleM !== null && Number.isFinite(p.eleM)) {
        const eleStr = String(roundTo(p.eleM, 1));
        lines.push(
          `      <trkpt lat="${latStr}" lon="${lonStr}"><ele>${eleStr}</ele></trkpt>`
        );
      } else {
        lines.push(`      <trkpt lat="${latStr}" lon="${lonStr}" />`);
      }
    }
    lines.push("    </trkseg>");
    lines.push("  </trk>");
    return lines.join("\n");
  }

  function tracksToGpx(tracks, collectionName = "SnowBase Tours") {
    const list = Array.isArray(tracks) ? tracks : [];
    const title = sanitizeString(collectionName, MAX_NAME_LEN, "SnowBase Tours");
    const lines = [
      "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
      "<gpx version=\"1.1\" creator=\"SnowBase\" xmlns=\"http://www.topografix.com/GPX/1/1\">",
      "  <metadata>",
      `    <name>${escapeXml(title)}</name>`,
      "  </metadata>"
    ];
    for (let i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      lines.push(formatTrackGpxElement(list[i]));
    }
    lines.push("</gpx>");
    return lines.join("\n");
  }

  function trackToGpx(track) {
    if (!track || typeof track !== "object") {
      throw new Error("Track must be an object.");
    }
    return tracksToGpx([track], track.name || "SnowBase Tour");
  }

  function trackToGeoJson(track) {
    if (!track || typeof track !== "object") {
      throw new Error("Track must be an object.");
    }
    const pts = Array.isArray(track.latlngs) ? track.latlngs : [];
    const coordinates = [];
    for (let i = 0; i < pts.length; i++) {
      const p = parsePoint(pts[i]);
      if (!p) continue;
      const lon = roundTo(p.lon, 5);
      const lat = roundTo(p.lat, 5);
      if (p.eleM !== null && Number.isFinite(p.eleM)) {
        coordinates.push([lon, lat, roundTo(p.eleM, 1)]);
      } else {
        coordinates.push([lon, lat]);
      }
    }
    return {
      type: "Feature",
      properties: {
        id: sanitizeString(track.id, MAX_ID_LEN, ""),
        name: sanitizeString(track.name, MAX_NAME_LEN, DEFAULT_NAME),
        zone: sanitizeString(track.zone, MAX_ZONE_LEN, DEFAULT_ZONE),
        zoneColor: sanitizeString(
          track.zoneColor,
          MAX_COLOR_LEN,
          DEFAULT_ZONE_COLOR
        ),
        roundTrip: Boolean(track.roundTrip),
        distanceKm: Number.isFinite(track.distanceKm) ? track.distanceKm : 0,
        reliefM: Number.isFinite(track.reliefM) ? track.reliefM : 0,
        aspectLabel: track.aspectLabel ?? null,
        elevSource: VALID_ELEV_SOURCES.has(track.elevSource)
          ? track.elevSource
          : "flat",
        note: sanitizeString(track.note, MAX_NOTE_LEN, ""),
        isCustom: true
      },
      geometry: {
        type: "LineString",
        coordinates
      }
    };
  }

  function tracksToGeoJson(tracks) {
    const list = Array.isArray(tracks) ? tracks : [];
    return {
      type: "FeatureCollection",
      features: list.filter(Boolean).map(trackToGeoJson)
    };
  }

  function exportTracksJson(tracks) {
    const list = Array.isArray(tracks) ? tracks : [];
    return {
      version: 1,
      app: "SnowBase",
      exportedAt: new Date().toISOString(),
      tracks: list.filter(Boolean).map(normalizeCustomTrack)
    };
  }

  function filenameStem(filename) {
    if (typeof filename !== "string" || !filename.trim()) return "";
    const base = filename.trim().split(/[/\\]/).pop() || "";
    const stem = base.replace(/\.[^.]+$/, "");
    return sanitizeString(stem, MAX_NAME_LEN, "");
  }

  function uniqueTrackId(candidate, seenIds) {
    let id = sanitizeString(candidate, MAX_ID_LEN, "");
    if (!id) {
      do {
        id = generateTrackId();
      } while (seenIds.has(id));
    }
    seenIds.add(id);
    return id;
  }

  function extractXmlTagText(block, tagName) {
    const re = new RegExp(
      `<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`,
      "i"
    );
    const m = re.exec(block);
    if (!m) return "";
    return unwrapCdataAndUnescape(m[1]).trim();
  }

  function extractAttr(attrStr, attrName) {
    const re = new RegExp(
      `(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`,
      "i"
    );
    const m = re.exec(attrStr);
    if (!m) return null;
    const raw = m[1] !== undefined ? m[1] : m[2];
    return unescapeXml(raw);
  }

  function parseGpxPoints(xmlBody, tagName, warnings, label) {
    const pts = [];
    let dropped = 0;
    const ptRe = new RegExp(
      `<${tagName}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/${tagName}>)`,
      "gi"
    );
    let m;
    while ((m = ptRe.exec(xmlBody)) !== null) {
      const attrs = m[1] || "";
      const inner = m[2] || "";
      const lat = toFiniteNumber(extractAttr(attrs, "lat"));
      const lon = toFiniteNumber(extractAttr(attrs, "lon"));
      if (!isValidLatLon(lat, lon)) {
        dropped += 1;
        continue;
      }
      const eleText = inner ? extractXmlTagText(inner, "ele") : "";
      const eleM = eleText ? toFiniteNumber(eleText) : null;
      pts.push([lat, lon, eleM]);
    }
    if (dropped > 0) {
      warnings.push(
        `Skipped ${dropped} invalid point${dropped === 1 ? "" : "s"} in "${label}".`
      );
    }
    return pts;
  }

  function parseGpx(text, filename) {
    const cleaned = text.replace(/<!--[\s\S]*?-->/g, "");
    const tracks = [];
    const warnings = [];
    const seenIds = new Set();
    const stem = filenameStem(filename);

    const trkBlocks = [];
    const trkRe = /<trk\b[^>]*>([\s\S]*?)<\/trk>/gi;
    let tm;
    while ((tm = trkRe.exec(cleaned)) !== null) {
      trkBlocks.push({ kind: "trk", body: tm[1] });
    }

    const rteBlocks = [];
    const rteRe = /<rte\b[^>]*>([\s\S]*?)<\/rte>/gi;
    let rm;
    while ((rm = rteRe.exec(cleaned)) !== null) {
      rteBlocks.push({ kind: "rte", body: rm[1] });
    }

    const blocks = trkBlocks.concat(rteBlocks);
    if (blocks.length === 0) {
      throw new Error("No <trk> or <rte> elements found in GPX file.");
    }

    for (let i = 0; i < blocks.length; i++) {
      const blk = blocks[i];
      const ptTag = blk.kind === "trk" ? "trkpt" : "rtept";
      const rawName = extractXmlTagText(blk.body, "name");
      const rawDesc = extractXmlTagText(blk.body, "desc");
      const fallbackName =
        stem && blocks.length === 1
          ? stem
          : stem
          ? `${stem} ${i + 1}`
          : `Imported Tour ${i + 1}`;
      const name = sanitizeString(rawName, MAX_NAME_LEN, fallbackName);

      let pts;
      if (blk.kind === "trk") {
        const segRe = /<trkseg\b[^>]*>([\s\S]*?)<\/trkseg>/gi;
        const segBodies = [];
        let sm;
        while ((sm = segRe.exec(blk.body)) !== null) {
          segBodies.push(sm[1]);
        }
        const bodyForPts = segBodies.length > 0 ? segBodies.join("\n") : blk.body;
        pts = parseGpxPoints(bodyForPts, ptTag, warnings, name);
      } else {
        pts = parseGpxPoints(blk.body, ptTag, warnings, name);
      }

      if (pts.length < 2) {
        warnings.push(
          `Skipped "${name}": fewer than 2 valid points (${pts.length}).`
        );
        continue;
      }

      const id = uniqueTrackId("", seenIds);
      tracks.push(
        buildTrackFromPoints(pts, {
          id,
          name,
          note: rawDesc
        })
      );
    }

    if (tracks.length === 0) {
      const detail = warnings.length ? ` (${warnings.join(" ")})` : "";
      throw new Error(`No valid tracks found in GPX file${detail}.`);
    }

    return { format: "gpx", tracks, warnings };
  }

  function convertGeoJsonCoords(coords, warnings, label) {
    if (!Array.isArray(coords)) return [];
    const pts = [];
    let dropped = 0;
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      if (!Array.isArray(c) || c.length < 2) {
        dropped += 1;
        continue;
      }
      const lon = toFiniteNumber(c[0]);
      const lat = toFiniteNumber(c[1]);
      if (!isValidLatLon(lat, lon)) {
        dropped += 1;
        continue;
      }
      const eleM = c.length >= 3 ? toFiniteNumber(c[2]) : null;
      pts.push([lat, lon, eleM]);
    }
    if (dropped > 0) {
      warnings.push(
        `Skipped ${dropped} invalid coordinate${dropped === 1 ? "" : "s"} in "${label}".`
      );
    }
    return pts;
  }

  function parseGeoJson(obj, filename) {
    const tracks = [];
    const warnings = [];
    const seenIds = new Set();
    const stem = filenameStem(filename);

    const features = [];
    if (obj.type === "FeatureCollection") {
      if (!Array.isArray(obj.features)) {
        throw new Error("GeoJSON FeatureCollection is missing a features array.");
      }
      for (const f of obj.features) {
        if (f && typeof f === "object") features.push(f);
      }
    } else if (obj.type === "Feature") {
      features.push(obj);
    } else if (obj.type === "LineString" || obj.type === "MultiLineString") {
      features.push({ type: "Feature", properties: {}, geometry: obj });
    } else {
      throw new Error(`Unsupported GeoJSON type "${obj.type}".`);
    }

    for (let i = 0; i < features.length; i++) {
      const feat = features[i];
      const geom = feat.geometry;
      const props = feat.properties && typeof feat.properties === "object"
        ? feat.properties
        : {};
      if (!geom || typeof geom !== "object") {
        warnings.push(`Skipped feature #${i + 1}: missing geometry.`);
        continue;
      }
      const fallbackBase =
        stem && features.length === 1
          ? stem
          : stem
          ? `${stem} ${i + 1}`
          : `Imported Tour ${i + 1}`;
      const baseName = sanitizeString(props.name, MAX_NAME_LEN, fallbackBase);

      if (geom.type === "LineString") {
        const pts = convertGeoJsonCoords(geom.coordinates, warnings, baseName);
        if (pts.length < 2) {
          warnings.push(
            `Skipped "${baseName}": fewer than 2 valid points (${pts.length}).`
          );
          continue;
        }
        const id = uniqueTrackId(props.id, seenIds);
        tracks.push(
          buildTrackFromPoints(pts, {
            id,
            name: baseName,
            zone: props.zone,
            zoneColor: props.zoneColor,
            roundTrip: props.roundTrip,
            note: props.note || props.desc,
            url: props.url,
            elevSource: props.elevSource,
            flags: props.flags
          })
        );
      } else if (geom.type === "MultiLineString") {
        const parts = Array.isArray(geom.coordinates) ? geom.coordinates : [];
        for (let pIdx = 0; pIdx < parts.length; pIdx++) {
          const partName =
            parts.length > 1 ? `${baseName} (Part ${pIdx + 1})` : baseName;
          const pts = convertGeoJsonCoords(parts[pIdx], warnings, partName);
          if (pts.length < 2) {
            warnings.push(
              `Skipped "${partName}": fewer than 2 valid points (${pts.length}).`
            );
            continue;
          }
          const partId =
            pIdx === 0 && props.id
              ? uniqueTrackId(props.id, seenIds)
              : uniqueTrackId("", seenIds);
          tracks.push(
            buildTrackFromPoints(pts, {
              id: partId,
              name: partName,
              zone: props.zone,
              zoneColor: props.zoneColor,
              roundTrip: props.roundTrip,
              note: props.note || props.desc,
              url: props.url,
              elevSource: props.elevSource,
              flags: props.flags
            })
          );
        }
      } else {
        warnings.push(
          `Skipped feature #${i + 1}: unsupported geometry type "${geom.type}".`
        );
      }
    }

    if (tracks.length === 0) {
      const detail = warnings.length ? ` (${warnings.join(" ")})` : "";
      throw new Error(`No valid tracks found in GeoJSON${detail}.`);
    }

    return { format: "geojson", tracks, warnings };
  }

  function parseSnowBaseJson(parsed) {
    const warnings = [];
    const tracks = [];
    const seenIds = new Set();

    let rawList;
    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (parsed && typeof parsed === "object" && Array.isArray(parsed.tracks)) {
      rawList = parsed.tracks;
    } else if (parsed && typeof parsed === "object" && Array.isArray(parsed.latlngs)) {
      rawList = [parsed];
    } else {
      throw new Error(
        "Unrecognized JSON track format. Expected { tracks: [...] }, an array of tracks, or a single track object with latlngs."
      );
    }

    for (let i = 0; i < rawList.length; i++) {
      const raw = rawList[i];
      try {
        const normalized = normalizeCustomTrack({
          ...raw,
          id: uniqueTrackId(raw?.id, seenIds)
        });
        tracks.push(normalized);
      } catch (err) {
        warnings.push(`Skipped track #${i + 1}: ${err.message}`);
      }
    }

    if (tracks.length === 0) {
      const detail = warnings.length ? ` (${warnings.join(" ")})` : "";
      throw new Error(`No valid tracks found in JSON${detail}.`);
    }

    return { format: "json", tracks, warnings };
  }

  function parseTracksImport(text, filename = "") {
    if (typeof text !== "string") {
      throw new Error("Import input must be a string.");
    }
    const trimmed = text.replace(/^\uFEFF/, "").trim();
    if (!trimmed) {
      throw new Error("Import file is empty.");
    }

    const lowerName = typeof filename === "string" ? filename.toLowerCase() : "";
    const looksLikeXml =
      trimmed.startsWith("<") ||
      (lowerName.endsWith(".gpx") && /<(?:gpx|trk|rte)\b/i.test(trimmed));

    if (looksLikeXml) {
      return parseGpx(trimmed, filename);
    }

    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        throw new Error(`Invalid JSON: ${err.message}`);
      }
      if (
        parsed &&
        typeof parsed === "object" &&
        !Array.isArray(parsed) &&
        ["FeatureCollection", "Feature", "LineString", "MultiLineString"].includes(
          parsed.type
        )
      ) {
        return parseGeoJson(parsed, filename);
      }
      return parseSnowBaseJson(parsed);
    }

    throw new Error(
      "Unrecognized track file format. Supported formats: GPX, GeoJSON, and SnowBase JSON."
    );
  }

  return {
    haversineKm,
    generateTrackId,
    buildTrackFromPoints,
    normalizeCustomTrack,
    trackToGpx,
    tracksToGpx,
    trackToGeoJson,
    tracksToGeoJson,
    exportTracksJson,
    parseTracksImport
  };
});
