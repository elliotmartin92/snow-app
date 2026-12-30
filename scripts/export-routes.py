#!/usr/bin/env python3
"""
Export cleaned, DEM-enriched ski tour routes from skimomap-routes/all_routes.geojson
into SnowBase's UMD module js/routes-data.js.

- Deduplicates overlapping variant pairs (picking the fuller/higher-resolution route):
  * Keeps #7721 Boutwell Hill (24 pts, 1.56 mi) over #7869 Boutwell Hill 2 (12 pts)
  * Keeps #7726 Holiday - Snowmobile (2.42 mi) over #7712 Holiday Valley - Behind 2 (2.0 mi)
  * Keeps #7084 Stid Hill Old logger (RT, +270 ft gully loop) over #5732 Stid Hill Logger (non-RT)
  * Drops #7443 test
- Repairs zero-elevation vertices (e.g., #6491 Blue Hill) and resamples sparse lines
  using AWS Terrarium DEM tiles (cached in skimomap-routes/dem_cache).
- Computes smoothed slope stats (avg / p90 / max), descent aspect, base/top coordinates,
  multi-pixel SNODAS span flag, and nearest preloaded SnowBase spot.
"""

import io
import json
import math
import pathlib
import re
import sys
import urllib.request

try:
    import numpy as np
    from PIL import Image
    HAS_DEM_LIBS = True
except ImportError:
    HAS_DEM_LIBS = False

ROUTES_DIR = pathlib.Path(r"C:\Users\Elliot\.gemini\antigravity\scratch\skimomap-routes")
SRC_GEOJSON = ROUTES_DIR / "all_routes.geojson"
DEM_CACHE = ROUTES_DIR / "dem_cache"
OUT_JS = pathlib.Path(__file__).resolve().parent.parent / "js" / "routes-data.js"

# Explicitly excluded duplicate/variant/test route IDs
EXCLUDE_IDS = {
    7869: "Shorter/coarser duplicate of #7721 Boutwell Hill (12 pts vs 24 pts)",
    7712: "Shorter variant of #7726 Holiday Valley - Snowmobile (95% within 50 m)",
    5732: "Shorter non-RT variant of #7084 Stid Hill - Old Logger (100% within 50 m)",
    7443: "Test route (3 pts)",
}

# Route display name overrides (fixes typos, expands abbreviations, drops redundant zone suffixes)
ROUTE_NAME_OVERRIDES = {
    7727: "Buffalo Ski Club - Snowmobile",
    7726: "Holiday Valley - Snowmobile",
    7724: "Honeoye - Snowmobile",
    7720: "Ellison Park - Tube",
    7715: "Ellison Park",
    7469: "Blue Mountain",
    7324: "High Tor - Steep",
    7323: "High Tor",
    7322: "Power Station",
    7321: "Powerline 2",
    7320: "Powerline",
    7317: "Onondaga",
    7316: "Labrador",
    7243: "Ossian",
    7242: "England Hill Rd",
    7084: "Stid Hill - Old Logger",
    6490: "Algonquin North Bowl",
    5939: "Holiday Valley - Behind",
    5755: "Rob's",
}

# Zone consolidation so nearby singleton zones sit with their geographic neighbor
ZONE_OVERRIDES = {
    "Blue Hill": ("Blue Hill / Buffalo Ski Club", "#0284c7"),
    "Buffalo Ski Club": ("Blue Hill / Buffalo Ski Club", "#0284c7"),
    "Holiday Valley": ("Holiday Valley / Allegany", "#dc2626"),
    "Allegany / Bova": ("Holiday Valley / Allegany", "#dc2626"),
    "Sutton Hill": ("Rochester Parks", "#0d9488"),
}

# Out-of-state zones placed after NY zones in display order
OUT_OF_STATE_ZONES = {"Pennsylvania"}


def clean_route_name(rid, raw_name):
    """Normalize route whitespace/typos/redundant suffixes into a clean display name."""
    normalized = re.sub(r"\s+", " ", str(raw_name or "")).strip()
    if rid in ROUTE_NAME_OVERRIDES:
        return ROUTE_NAME_OVERRIDES[rid], normalized
    cleaned = normalized
    # Generic fallback rules for future routes
    cleaned = re.sub(r"\bSnomobile\b", "Snowmobile", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bOnandaga\b", "Onondaga", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bHoneyoe\b", "Honeoye", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*-\s*(Syracuse|Finger\s*lakes)\s*$", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*\((Swain)\)\s*$", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -")
    return cleaned, normalized


def resolve_zone(raw_zone, raw_color):
    """Map raw GeoJSON zone labels to consolidated SnowBase zones."""
    zone = str(raw_zone or "").strip()
    if zone in ZONE_OVERRIDES:
        return ZONE_OVERRIDES[zone]
    return zone, raw_color or "#4baae2"

# Preloaded SnowBase spots (synced with DEFAULT_PLACES in js/app.js)
DEFAULT_PLACES = [
    ("blue-hill", "Blue Hill", 42.5020, -78.5331),
    ("boutwell", "Boutwell", 42.3126, -79.1725),
    ("ellison-park", "Ellison Park", 43.1498, -77.5247),
    ("front-bristol", "Front Bristol", 42.7453, -77.4043),
    ("high-tor", "High Tor", 42.6131, -77.3578),
    ("lab-hollow", "Lab Hollow", 42.7860, -76.0460),
    ("van-neel", "Van Neel", 42.5131, -77.2652),
    ("italy-hill", "Italy Hill", 42.6132, -77.3125),
    ("bristol-mountain", "Bristol Mountain", 42.7418, -77.4157),
    ("holiday-valley", "Holiday Valley", 42.2620, -78.6668),
]

COMPASS_LABELS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]

_tile_mem_cache = {}
_tile_fetch_failed = False


def hav_m(lat1, lon1, lat2, lon2):
    R = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * R * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def bearing_deg(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def compass_label(deg):
    if deg is None:
        return None
    return COMPASS_LABELS[int(((deg % 360.0) + 22.5) // 45) % 8]


def latlon_to_tile_xy(lat, lon, z):
    n = 2 ** z
    x = (lon + 180.0) / 360.0 * n
    lat_r = math.radians(lat)
    y = (1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n
    return x, y


def load_tile(z, tx, ty, allow_download=True):
    global _tile_fetch_failed
    key = (z, tx, ty)
    if key in _tile_mem_cache:
        return _tile_mem_cache[key]
    if not HAS_DEM_LIBS:
        return None
    DEM_CACHE.mkdir(parents=True, exist_ok=True)
    p = DEM_CACHE / f"terr_{z}_{tx}_{ty}.png"
    if not p.exists():
        if not allow_download or _tile_fetch_failed:
            return None
        url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "SnowBase-RoutesExporter/1.0"})
            with urllib.request.urlopen(req, timeout=12) as resp:
                p.write_bytes(resp.read())
        except Exception as err:
            print(f"  [warn] DEM fetch failed for {z}/{tx}/{ty}: {err}", file=sys.stderr)
            _tile_fetch_failed = True
            return None
    try:
        arr = np.array(Image.open(io.BytesIO(p.read_bytes())).convert("RGB"), dtype=np.float32)
        elev = (arr[:, :, 0] * 256.0 + arr[:, :, 1] + arr[:, :, 2] / 256.0) - 32768.0
        _tile_mem_cache[key] = elev
        return elev
    except Exception:
        return None


def sample_dem_elevation(lat, lon, allow_download=True):
    """Sample elevation (m) with bilinear interpolation from Terrarium z=13 (fallback z=14, z=11)."""
    for z in (13, 14, 11):
        xf, yf = latlon_to_tile_xy(lat, lon, z)
        tx, ty = int(math.floor(xf)), int(math.floor(yf))
        # Prefer already-cached tiles before downloading z=13
        tile = load_tile(z, tx, ty, allow_download=(allow_download and z == 13))
        if tile is None:
            continue
        px = (xf - tx) * 256.0 - 0.5
        py = (yf - ty) * 256.0 - 0.5
        x0 = max(0, min(255, int(math.floor(px))))
        y0 = max(0, min(255, int(math.floor(py))))
        x1 = max(0, min(255, x0 + 1))
        y1 = max(0, min(255, y0 + 1))
        fx = max(0.0, min(1.0, px - x0))
        fy = max(0.0, min(1.0, py - y0))
        v00 = float(tile[y0, x0])
        v10 = float(tile[y0, x1])
        v01 = float(tile[y1, x0])
        v11 = float(tile[y1, x1])
        v = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy
        if -50.0 < v < 4000.0:
            return v
    return None


def interpolate_zero_elevs(coords):
    """Linearly interpolate any missing/zero elevations along distance."""
    out = [list(c) for c in coords]
    valid = [i for i, c in enumerate(out) if len(c) >= 3 and c[2] and c[2] > 0]
    if not valid:
        return out
    dists = [0.0]
    for i in range(1, len(out)):
        dists.append(dists[-1] + hav_m(out[i - 1][1], out[i - 1][0], out[i][1], out[i][0]))
    for i in range(len(out)):
        if len(out[i]) < 3:
            out[i].append(0.0)
        if out[i][2] and out[i][2] > 0:
            continue
        prev_i = max([v for v in valid if v < i], default=None)
        next_i = min([v for v in valid if v > i], default=None)
        if prev_i is not None and next_i is not None:
            span = dists[next_i] - dists[prev_i]
            t = (dists[i] - dists[prev_i]) / span if span > 0 else 0.0
            out[i][2] = out[prev_i][2] + t * (out[next_i][2] - out[prev_i][2])
        elif prev_i is not None:
            out[i][2] = out[prev_i][2]
        elif next_i is not None:
            out[i][2] = out[next_i][2]
    return out


def resample_route(coords, step_m=30.0):
    """Resample polyline every step_m meters, returning [(lat, lon, cum_dist_m, vertex_ele_m)]."""
    pts = [(coords[0][1], coords[0][0], 0.0, float(coords[0][2]))]
    cum = 0.0
    for i in range(len(coords) - 1):
        lon1, lat1, e1 = coords[i][0], coords[i][1], float(coords[i][2])
        lon2, lat2, e2 = coords[i + 1][0], coords[i + 1][1], float(coords[i + 1][2])
        d = hav_m(lat1, lon1, lat2, lon2)
        if d < 1e-3:
            continue
        n = max(1, int(math.ceil(d / step_m)))
        for k in range(1, n + 1):
            t = k / n
            pts.append((
                lat1 + t * (lat2 - lat1),
                lon1 + t * (lon2 - lon1),
                cum + t * d,
                e1 + t * (e2 - e1),
            ))
        cum += d
    return pts


def smooth_1d(vals, passes=2):
    if len(vals) < 3:
        return list(vals)
    cur = list(vals)
    for _ in range(passes):
        nxt = [cur[0]]
        for i in range(1, len(cur) - 1):
            nxt.append(0.25 * cur[i - 1] + 0.5 * cur[i] + 0.25 * cur[i + 1])
        nxt.append(cur[-1])
        cur = nxt
    return cur


def percentile(sorted_vals, p):
    if not sorted_vals:
        return 0.0
    idx = (len(sorted_vals) - 1) * p
    lo = int(math.floor(idx))
    hi = int(math.ceil(idx))
    if lo == hi:
        return sorted_vals[lo]
    return sorted_vals[lo] + (idx - lo) * (sorted_vals[hi] - sorted_vals[lo])


def nearest_place(lat, lon):
    best = None
    for pid, pname, plat, plon in DEFAULT_PLACES:
        d_km = hav_m(lat, lon, plat, plon) / 1000.0
        if best is None or d_km < best[1]:
            best = (pid, d_km, pname)
    return best


def main():
    raw = json.loads(SRC_GEOJSON.read_text(encoding="utf-8"))
    features = [f for f in raw["features"] if f["properties"].get("item_type") == "Route"]

    kept_routes = []
    zone_map = {}
    dem_hits = 0
    dem_misses = 0

    for f in features:
        p = f["properties"]
        rid = int(p["id"])
        if rid in EXCLUDE_IDS:
            print(f"  [drop] #{rid} {p['name']}: {EXCLUDE_IDS[rid]}")
            continue

        orig_coords = interpolate_zero_elevs(f["geometry"]["coordinates"])
        had_zero = any(not c[2] or c[2] <= 0 for c in f["geometry"]["coordinates"])
        samples = resample_route(orig_coords, step_m=30.0)

        # Fill elevations from DEM where available
        dem_eles = []
        route_used_dem = False
        for lat, lon, dist_m, vele in samples:
            de = sample_dem_elevation(lat, lon, allow_download=True)
            dem_eles.append(de)
        dem_ok = sum(1 for v in dem_eles if v is not None)
        if dem_ok >= max(2, int(0.85 * len(samples))):
            route_used_dem = True
            dem_hits += 1
            raw_eles = [dem_eles[i] if dem_eles[i] is not None else samples[i][3] for i in range(len(samples))]
            sm_eles = smooth_1d(raw_eles, passes=1)
        else:
            dem_misses += 1
            sm_eles = [s[3] for s in samples]

        # Also clean vertex elevations if any were zero or DEM is available
        latlngs = []
        for c in orig_coords:
            lat, lon, ele = float(c[1]), float(c[0]), float(c[2])
            if route_used_dem:
                de = sample_dem_elevation(lat, lon, allow_download=False)
                if de is not None:
                    ele = de
            latlngs.append([round(lat, 5), round(lon, 5), round(ele, 1)])

        # Compute gain/loss, min/max, base/top pts, smoothed slopes, and descent aspect
        gain_m = 0.0
        loss_m = 0.0
        seg_slopes = []
        weighted_sin = 0.0
        weighted_cos = 0.0
        weight_sum = 0.0

        min_idx = 0
        max_idx = 0
        for i, e in enumerate(sm_eles):
            if e < sm_eles[min_idx]:
                min_idx = i
            if e > sm_eles[max_idx]:
                max_idx = i

        for i in range(len(samples) - 1):
            d = samples[i + 1][2] - samples[i][2]
            de = sm_eles[i + 1] - sm_eles[i]
            if de > 0.4:
                gain_m += de
            elif de < -0.4:
                loss_m += -de
            if d >= 5.0:
                deg = math.degrees(math.atan2(abs(de), d))
                seg_slopes.append(deg)
            # Fall-line aspect: direction going DOWNhill
            if abs(de) >= 0.8:
                if de < 0:
                    b = bearing_deg(samples[i][0], samples[i][1], samples[i + 1][0], samples[i + 1][1])
                else:
                    b = bearing_deg(samples[i + 1][0], samples[i + 1][1], samples[i][0], samples[i][1])
                w = abs(de)
                br = math.radians(b)
                weighted_sin += math.sin(br) * w
                weighted_cos += math.cos(br) * w
                weight_sum += w

        # Use a slightly wider (~60m) window for slope along profile so spikes stay realistic
        prof_slopes = []
        for i in range(len(samples)):
            j0 = max(0, i - 1)
            j1 = min(len(samples) - 1, i + 1)
            dd = samples[j1][2] - samples[j0][2]
            de = sm_eles[j1] - sm_eles[j0]
            prof_slopes.append(math.degrees(math.atan2(abs(de), dd)) if dd >= 5.0 else 0.0)

        sorted_slopes = sorted(prof_slopes)
        avg_slope = round(sum(prof_slopes) / len(prof_slopes), 1) if prof_slopes else 0.0
        p90_slope = round(percentile(sorted_slopes, 0.90), 1)
        max_slope = round(max(sorted_slopes), 1) if sorted_slopes else 0.0

        # Aspect: fall-line direction (weighted descent bearing); fallback to top→base bearing
        aspect_deg = None
        if weight_sum > 5.0:
            r = math.hypot(weighted_sin, weighted_cos)
            if r / weight_sum >= 0.2:
                aspect_deg = round((math.degrees(math.atan2(weighted_sin, weighted_cos)) + 360.0) % 360.0)
        if aspect_deg is None and max_idx != min_idx:
            aspect_deg = round(bearing_deg(samples[max_idx][0], samples[max_idx][1], samples[min_idx][0], samples[min_idx][1]))

        min_ele_m = round(sm_eles[min_idx], 1)
        max_ele_m = round(sm_eles[max_idx], 1)
        relief_m = round(max_ele_m - min_ele_m, 1)
        total_dist_m = samples[-1][2]
        dist_km = round(total_dist_m / 1000.0, 2)
        dist_mi = round(total_dist_m / 1609.344, 2)

        base_pt = [round(samples[min_idx][0], 5), round(samples[min_idx][1], 5), min_ele_m]
        top_pt = [round(samples[max_idx][0], 5), round(samples[max_idx][1], 5), max_ele_m]
        span_km = round(hav_m(base_pt[0], base_pt[1], top_pt[0], top_pt[1]) / 1000.0, 2)

        # Downsample profile to at most 42 points for crisp, lightweight SVG charts
        target_n = min(len(samples), 42)
        if len(samples) <= target_n:
            idxs = list(range(len(samples)))
        else:
            idxs = sorted(set(int(round(i * (len(samples) - 1) / (target_n - 1))) for i in range(target_n)))
        profile = [
            [round(samples[i][2] / 1000.0, 3), round(sm_eles[i], 1), round(prof_slopes[i], 1)]
            for i in idxs
        ]

        # Link to nearest SnowBase spot (using midpoint of route)
        mid_lat = 0.5 * (base_pt[0] + top_pt[0])
        mid_lon = 0.5 * (base_pt[1] + top_pt[1])
        np_id, np_km, np_name = nearest_place(mid_lat, mid_lon)

        flags = []
        raw_flags = str(p.get("flags") or "").strip()
        if p.get("round_trip") != "yes":
            if "one-way up" in raw_flags:
                flags.append("one-way up")
            elif "one-way down" in raw_flags:
                flags.append("one-way down")
            else:
                flags.append("one-way")
        if len(orig_coords) <= 5:
            flags.append(f"{len(orig_coords)} track pts")
        if had_zero and route_used_dem:
            flags.append("elev DEM-fixed")

        zone, zone_color = resolve_zone(p["zone"], p.get("zone_color"))
        if zone not in zone_map:
            zone_map[zone] = {"name": zone, "color": zone_color, "routeCount": 0, "maxReliefM": 0.0, "totalDistKm": 0.0}
        zone_map[zone]["routeCount"] += 1
        zone_map[zone]["maxReliefM"] = max(zone_map[zone]["maxReliefM"], relief_m)
        zone_map[zone]["totalDistKm"] = round(zone_map[zone]["totalDistKm"] + dist_km, 2)

        display_name, raw_name = clean_route_name(rid, p["name"])
        route_entry = {
            "id": rid,
            "name": display_name,
            **({"rawName": raw_name} if raw_name and raw_name != display_name else {}),
            "zone": zone,
            "zoneColor": zone_color,
            "type": p.get("type") or "SKI_TOUR",
            "roundTrip": p.get("round_trip") == "yes",
            "points": len(orig_coords),
            "elevSource": "dem" if route_used_dem else "gpx",
            "distanceKm": dist_km,
            "distanceMi": dist_mi,
            "minEleM": min_ele_m,
            "maxEleM": max_ele_m,
            "reliefM": relief_m,
            "vertGainM": round(gain_m, 1),
            "vertLossM": round(loss_m, 1),
            "avgSlopeDeg": avg_slope,
            "p90SlopeDeg": p90_slope,
            "maxSlopeDeg": max_slope,
            "aspectDeg": aspect_deg,
            "aspectLabel": compass_label(aspect_deg),
            "basePt": base_pt,
            "topPt": top_pt,
            "spanKm": span_km,
            "hasMultiPixelSpan": span_km >= 1.0,
            "nearestPlaceId": np_id,
            "nearestPlaceKm": round(np_km, 1),
            "flags": flags,
            "url": p.get("url") or "",
            "latlngs": latlngs,
            "profile": profile,
        }
        kept_routes.append(route_entry)

    # Order NY zones by max relief descending, with out-of-state zones last
    zones = sorted(
        zone_map.values(),
        key=lambda z: (1 if z["name"] in OUT_OF_STATE_ZONES else 0, -z["maxReliefM"]),
    )
    for z in zones:
        z["maxReliefM"] = round(z["maxReliefM"], 1)

    payload = {
        "generatedFrom": "skimomap-routes/all_routes.geojson",
        "excludedIds": sorted(EXCLUDE_IDS.keys()),
        "zones": zones,
        "routes": kept_routes,
    }

    js_text = (
        "// Auto-generated by scripts/export-routes.py from skimomap-routes/all_routes.geojson\n"
        "(function (root, factory) {\n"
        "  const api = factory();\n"
        "  if (typeof module !== \"undefined\" && module.exports) {\n"
        "    module.exports = api;\n"
        "  } else {\n"
        "    root.SnowBaseRoutesData = api;\n"
        "  }\n"
        "})(typeof globalThis !== \"undefined\" ? globalThis : this, function () {\n"
        "  \"use strict\";\n"
        f"  return {json.dumps(payload, separators=(',', ':'))};\n"
        "});\n"
    )
    OUT_JS.write_text(js_text, encoding="utf-8")
    print(f"\nWrote {OUT_JS} ({OUT_JS.stat().st_size:,} bytes)")
    print(f"Kept {len(kept_routes)} routes across {len(zones)} zones (DEM-enriched: {dem_hits}, GPX-fallback: {dem_misses})")


if __name__ == "__main__":
    main()
