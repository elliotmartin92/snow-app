(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseFutureRadar = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const IEM_HRRR_WMS_URL = "https://mesonet.agron.iastate.edu/cgi-bin/wms/hrrr/refp.cgi";
  const IEM_HOME_URL = "https://mesonet.agron.iastate.edu/";
  const IEM_ATTRIBUTION_HTML = `<a href="${IEM_HOME_URL}" target="_blank" rel="noopener">IEM HRRR Simulated Reflectivity (rain/snow/mix)</a>`;

  const MIN_HOUR = 1;
  const MAX_HOUR = 18;
  const DEFAULT_MAX_HOUR = 18;
  const DEFAULT_FRAME_MS = 900;
  const ERROR_THRESHOLD = 0.6;
  const FRAME_TIMEOUT_MS = 12000;

  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function clampHour(hour) {
    const n = Number(hour);
    if (!Number.isFinite(n)) return MIN_HOUR;
    const rounded = Math.round(n);
    if (rounded < MIN_HOUR) return MIN_HOUR;
    if (rounded > MAX_HOUR) return MAX_HOUR;
    return rounded;
  }

  function hourToLayerName(hour) {
    const h = clampHour(hour);
    const minutes = h * 60;
    return `refp_${String(minutes).padStart(4, "0")}`;
  }

  function formatValidTime(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    if (!Number.isFinite(d.getTime())) return "";
    const day = WEEKDAYS[d.getDay()];
    const hr24 = d.getHours();
    const ampm = hr24 >= 12 ? "PM" : "AM";
    const hr12 = hr24 % 12 || 12;
    return `${day} ${hr12} ${ampm}`;
  }

  function roundToNextHour(nowDate) {
    const base = nowDate instanceof Date ? new Date(nowDate.getTime()) : new Date(nowDate == null ? Date.now() : nowDate);
    if (!Number.isFinite(base.getTime())) {
      const fallback = new Date();
      fallback.setMinutes(0, 0, 0);
      fallback.setHours(fallback.getHours() + 1);
      return fallback;
    }
    const needsBump = base.getMinutes() > 0 || base.getSeconds() > 0 || base.getMilliseconds() > 0;
    base.setMinutes(0, 0, 0);
    if (needsBump) base.setHours(base.getHours() + 1);
    return base;
  }

  function buildFrames(maxHour = DEFAULT_MAX_HOUR, nowDate = new Date()) {
    const limit = clampHour(maxHour);
    const base = roundToNextHour(nowDate);
    const frames = [];
    for (let hour = MIN_HOUR; hour <= limit; hour++) {
      const valid = new Date(base.getTime() + hour * 60 * 60 * 1000);
      frames.push({
        hour,
        minutes: hour * 60,
        layer: hourToLayerName(hour),
        label: `+${hour}h`,
        validLabel: formatValidTime(valid),
        validIso: valid.toISOString()
      });
    }
    return frames;
  }

  function getWmsParams(hour, overrides) {
    const params = {
      layers: hourToLayerName(hour),
      format: "image/png",
      transparent: true,
      version: "1.1.1",
      styles: "",
      uppercase: true,
      opacity: 0.6,
      maxZoom: 14,
      attribution: IEM_ATTRIBUTION_HTML
    };
    if (overrides && typeof overrides === "object") {
      return { ...params, ...overrides };
    }
    return params;
  }

  function nextFrameIndex(current, total) {
    const count = Number.isFinite(Number(total)) ? Math.floor(Number(total)) : 0;
    if (count <= 0) return 0;
    const cur = Number(current);
    if (!Number.isFinite(cur) || cur < 0) return 0;
    return (Math.floor(cur) + 1) % count;
  }

  function classifyErrorStatus(errorCount, totalCount) {
    const errs = Number.isFinite(Number(errorCount)) ? Math.max(0, Math.floor(Number(errorCount))) : 0;
    const total = Number.isFinite(Number(totalCount)) ? Math.max(0, Math.floor(Number(totalCount))) : 0;
    if (errs === 0) return "ok";
    if (total === 0) return "unavailable";
    if (errs >= total || (errs / total) >= ERROR_THRESHOLD) return "unavailable";
    return "degraded";
  }

  function formatRadarStatus(opts = {}) {
    const { hour, validLabel, loading, errorState, frameCount } = opts || {};
    const hLabel = (hour != null && Number.isFinite(Number(hour))) ? `+${clampHour(hour)}h` : "";
    const validPart = validLabel ? ` (~${validLabel})` : "";

    if (errorState === "unavailable") {
      return "Future radar temporarily unavailable (IEM HRRR busy)";
    }
    if (errorState === "degraded") {
      return hLabel
        ? `Some radar tiles failed for ${hLabel} (IEM HRRR busy)`
        : "Some radar tiles failed (IEM HRRR busy)";
    }
    if (loading) {
      return `Loading ${hLabel || "frame"}${validPart}…`;
    }
    if (hLabel) {
      return `HRRR ${hLabel}${validPart}`;
    }
    return Number.isFinite(Number(frameCount)) && Number(frameCount) > 0
      ? `Ready (${Math.floor(Number(frameCount))} hourly frames)`
      : "Ready";
  }

  return {
    IEM_HRRR_WMS_URL,
    IEM_HOME_URL,
    IEM_ATTRIBUTION_HTML,
    MIN_HOUR,
    MAX_HOUR,
    DEFAULT_MAX_HOUR,
    DEFAULT_FRAME_MS,
    ERROR_THRESHOLD,
    FRAME_TIMEOUT_MS,
    clampHour,
    hourToLayerName,
    formatValidTime,
    buildFrames,
    getWmsParams,
    nextFrameIndex,
    classifyErrorStatus,
    formatRadarStatus
  };
});
