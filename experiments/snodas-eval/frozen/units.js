(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseUnits = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const M_TO_IN = 39.3700787;
  const CM_TO_IN = 0.393700787;
  const IN_TO_CM = 2.54;
  const M_TO_FT = 3.2808399;
  const KMH_TO_MPH = 0.621371;
  const MM_TO_IN = 0.0393700787;
  const KM_TO_MI = 0.62137119;
  const EARTH_RADIUS_KM = 6371;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHttpUrl(raw) {
    if (!raw || typeof raw !== "string") return null;
    try {
      const u = new URL(raw.trim());
      return (u.protocol === "https:" || u.protocol === "http:") ? u.href : null;
    } catch {
      return null;
    }
  }

  function slugify(name) {
    const base = String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "spot";
    return `${base}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function depthUnit(imp) {
    return imp ? "in" : "cm";
  }

  function elevUnit(imp) {
    return imp ? "ft" : "m";
  }

  function depthFromM(m, imp = true, digits = 1) {
    if (m == null || !Number.isFinite(m)) return "—";
    if (imp) return `${(m * M_TO_IN).toFixed(digits)} in`;
    return `${(m * 100).toFixed(digits === 0 ? 0 : 1)} cm`;
  }

  function depthNumFromM(m, imp = true) {
    if (m == null || !Number.isFinite(m)) return null;
    return imp ? m * M_TO_IN : m * 100;
  }

  function snowFromCm(cm, imp = true, digits = 1) {
    if (cm == null || !Number.isFinite(cm)) return "—";
    if (imp) return `${(cm * CM_TO_IN).toFixed(digits)} in`;
    return `${cm.toFixed(digits)} cm`;
  }

  function snowNumFromCm(cm, imp = true) {
    if (cm == null || !Number.isFinite(cm)) return 0;
    return imp ? cm * CM_TO_IN : cm;
  }

  function depthFromIn(inches, imp = true, digits = 0) {
    if (inches == null || !Number.isFinite(inches)) return "—";
    if (imp) return `${digits === 0 ? Math.round(inches) : inches.toFixed(digits)} in`;
    return `${Math.round(inches * IN_TO_CM)} cm`;
  }

  function depthRangeFromIn(minIn, maxIn, imp = true) {
    const hasMin = Number.isFinite(minIn);
    const hasMax = Number.isFinite(maxIn);
    if (!hasMin && !hasMax) return null;
    if (hasMin && hasMax && minIn !== maxIn) {
      if (imp) return `${Math.round(minIn)}–${Math.round(maxIn)} in`;
      return `${Math.round(minIn * IN_TO_CM)}–${Math.round(maxIn * IN_TO_CM)} cm`;
    }
    return depthFromIn(hasMax ? maxIn : minIn, imp, 0);
  }

  function snowRangeFromCm(minCm, maxCm, imp = true, digits = 1) {
    const hasMin = Number.isFinite(minCm);
    const hasMax = Number.isFinite(maxCm);
    if (!hasMin && !hasMax) return "—";
    const lo = hasMin ? snowNumFromCm(minCm, imp) : snowNumFromCm(maxCm, imp);
    const hi = hasMax ? snowNumFromCm(maxCm, imp) : snowNumFromCm(minCm, imp);
    const unit = depthUnit(imp);
    if (Math.abs(hi - lo) < (imp ? 0.15 : 0.35)) {
      return `${((lo + hi) / 2).toFixed(digits)} ${unit}`;
    }
    return `${lo.toFixed(digits)}–${hi.toFixed(digits)} ${unit}`;
  }

  function elevFromM(m, imp = true) {
    if (m == null || !Number.isFinite(m)) return "—";
    if (imp) return `${Math.round(m * M_TO_FT).toLocaleString()} ft`;
    return `${Math.round(m).toLocaleString()} m`;
  }

  function elevNumFromM(m, imp = true) {
    if (m == null || !Number.isFinite(m)) return null;
    return imp ? m * M_TO_FT : m;
  }

  function tempFromC(c, imp = true) {
    if (c == null || !Number.isFinite(c)) return "—";
    if (imp) return `${Math.round(c * 9 / 5 + 32)}°F`;
    return `${Math.round(c)}°C`;
  }

  function windFromKmh(kmh, imp = true) {
    if (kmh == null || !Number.isFinite(kmh)) return "—";
    if (imp) return `${Math.round(kmh * KMH_TO_MPH)} mph`;
    return `${Math.round(kmh)} km/h`;
  }

  function precipFromMm(mm, imp = true) {
    if (mm == null || !Number.isFinite(mm)) return "—";
    if (imp) return `${(mm * MM_TO_IN).toFixed(2)} in`;
    return `${mm.toFixed(1)} mm`;
  }

  function compass(deg) {
    if (deg == null || !Number.isFinite(deg)) return "";
    const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return dirs[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
    return EARTH_RADIUS_KM * c;
  }

  function distFromKm(km, imp = true) {
    if (km == null || !Number.isFinite(km)) return "—";
    const val = imp ? km * KM_TO_MI : km;
    const unit = imp ? "mi" : "km";
    return `${val < 10 ? val.toFixed(1) : Math.round(val)} ${unit}`;
  }

  function fmtAge(tsMs, nowMs = Date.now()) {
    if (!Number.isFinite(tsMs) || tsMs <= 0) return "";
    const diffSec = Math.max(0, Math.floor((nowMs - tsMs) / 1000));
    if (diffSec < 60) return "just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 48) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    return `${diffDay}d ago`;
  }

  function fmtDayShort(isoDate) {
    const [y, m, d] = String(isoDate).split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" });
  }

  function fmtDayTiny(isoDate) {
    const [y, m, d] = String(isoDate).split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, { weekday: "narrow" });
  }

  function fmtTime(iso) {
    if (!iso) return "—";
    const part = String(iso).split("T")[1];
    if (!part) return String(iso);
    const [hh, mm] = part.split(":").map(Number);
    const ampm = hh >= 12 ? "PM" : "AM";
    const h12 = hh % 12 || 12;
    return `${h12}:${String(mm).padStart(2, "0")} ${ampm}`;
  }

  function fmtHourShort(iso) {
    if (!iso) return "—";
    const parts = String(iso).split("T");
    if (parts.length < 2) return String(iso);
    const [hh] = parts[1].split(":").map(Number);
    const ampm = hh >= 12 ? "p" : "a";
    const h12 = hh % 12 || 12;
    return `${h12}${ampm}`;
  }

  function localHourIsoPrefix(dateObj, utcOffsetSeconds) {
    const baseMs = dateObj instanceof Date ? dateObj.getTime() : Number(dateObj);
    if (!Number.isFinite(baseMs)) return "";
    if (Number.isFinite(utcOffsetSeconds)) {
      const shifted = new Date(baseMs + utcOffsetSeconds * 1000);
      return shifted.toISOString().slice(0, 13);
    }
    const d = new Date(baseMs);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const hr = String(d.getHours()).padStart(2, "0");
    return `${y}-${m}-${day}T${hr}`;
  }

  return {
    M_TO_IN,
    CM_TO_IN,
    IN_TO_CM,
    M_TO_FT,
    KMH_TO_MPH,
    MM_TO_IN,
    KM_TO_MI,
    esc,
    safeHttpUrl,
    slugify,
    depthUnit,
    elevUnit,
    depthFromM,
    depthNumFromM,
    snowFromCm,
    snowNumFromCm,
    depthFromIn,
    depthRangeFromIn,
    snowRangeFromCm,
    elevFromM,
    elevNumFromM,
    tempFromC,
    windFromKmh,
    precipFromMm,
    compass,
    haversineKm,
    distFromKm,
    fmtAge,
    fmtDayShort,
    fmtDayTiny,
    fmtTime,
    fmtHourShort,
    localHourIsoPrefix
  };
});
