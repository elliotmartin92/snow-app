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
  const IEM_TMS_BASE = "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0";
  const IEM_HOME_URL = "https://mesonet.agron.iastate.edu/";
  const IEM_ATTRIBUTION_HTML = `<a href="${IEM_HOME_URL}" target="_blank" rel="noopener">IEM HRRR Simulated Reflectivity (rain/snow/mix)</a>`;

  const PRODUCTS = {
    refp: {
      key: "refp",
      label: "Precip Type",
      shortLabel: "Precip",
      tmsPrefix: "REFP",
      metaUrl: "https://mesonet.agron.iastate.edu/data/gis/images/4326/hrrr/refp_0000.json",
      attribution: `<a href="${IEM_HOME_URL}" target="_blank" rel="noopener">IEM HRRR Precip Type (rain/snow/mix)</a>`
    },
    refd: {
      key: "refd",
      label: "Composite dBZ",
      shortLabel: "Refl",
      tmsPrefix: "REFD",
      metaUrl: "https://mesonet.agron.iastate.edu/data/gis/images/4326/hrrr/refd_0000.json",
      attribution: `<a href="${IEM_HOME_URL}" target="_blank" rel="noopener">IEM HRRR Composite Reflectivity</a>`
    }
  };

  const DEFAULT_PRODUCT = "refp";
  const MIN_HOUR = 1;
  const MAX_HOUR = 18;
  const DEFAULT_MAX_HOUR = 18;
  const DEFAULT_FRAME_MS = 900;
  const ERROR_THRESHOLD = 0.6;
  const FRAME_TIMEOUT_MS = 12000;

  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function normalizeProduct(product) {
    return Object.prototype.hasOwnProperty.call(PRODUCTS, product) ? product : DEFAULT_PRODUCT;
  }

  function getTileUrlTemplate(product, minutes) {
    const prod = PRODUCTS[normalizeProduct(product)];
    const minsNum = Number(minutes);
    const safeMins = Number.isFinite(minsNum)
      ? Math.max(0, Math.min(MAX_HOUR * 60, Math.round(minsNum)))
      : 60;
    const fTag = `F${String(safeMins).padStart(4, "0")}`;
    return `${IEM_TMS_BASE}/hrrr::${prod.tmsPrefix}-${fTag}-0/{z}/{x}/{y}.png`;
  }

  function parseModelInitMeta(json) {
    const rawIso = json && typeof json.model_init_utc === "string" ? json.model_init_utc : null;
    if (!rawIso) return null;
    const initDate = new Date(rawIso);
    if (!Number.isFinite(initDate.getTime())) return null;
    const zHour = String(initDate.getUTCHours()).padStart(2, "0");
    return {
      initDate,
      initIso: initDate.toISOString(),
      initLabel: `${zHour}Z`
    };
  }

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

  function buildFrames(maxHour = DEFAULT_MAX_HOUR, nowDate = new Date(), opts = null) {
    const limit = clampHour(maxHour);
    const options = opts && typeof opts === "object" ? opts : {};
    const product = normalizeProduct(options.product);
    const initDate = options.initDate instanceof Date && Number.isFinite(options.initDate.getTime())
      ? options.initDate
      : (typeof options.initDate === "string" && Number.isFinite(Date.parse(options.initDate)) ? new Date(options.initDate) : null);

    if (initDate) {
      const nowMs = nowDate instanceof Date && Number.isFinite(nowDate.getTime())
        ? nowDate.getTime()
        : (Number.isFinite(Date.parse(nowDate)) ? Date.parse(nowDate) : Date.now());
      const startForecastHr = Math.max(MIN_HOUR, Math.ceil((nowMs - initDate.getTime()) / 3600000));
      if (startForecastHr <= limit) {
        const frames = [];
        for (let fHr = startForecastHr; fHr <= limit; fHr++) {
          const leadHours = fHr - startForecastHr + 1;
          const minutes = fHr * 60;
          const valid = new Date(initDate.getTime() + minutes * 60 * 1000);
          frames.push({
            hour: leadHours,
            forecastHour: fHr,
            minutes,
            layer: hourToLayerName(fHr),
            tileUrl: getTileUrlTemplate(product, minutes),
            label: `+${leadHours}h`,
            validLabel: formatValidTime(valid),
            validIso: valid.toISOString()
          });
        }
        return frames;
      }
    }

    const base = roundToNextHour(nowDate);
    const frames = [];
    for (let hour = MIN_HOUR; hour <= limit; hour++) {
      const minutes = hour * 60;
      const valid = new Date(base.getTime() + minutes * 60 * 1000);
      frames.push({
        hour,
        forecastHour: hour,
        minutes,
        layer: hourToLayerName(hour),
        tileUrl: getTileUrlTemplate(product, minutes),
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
    const { hour, validLabel, loading, errorState, frameCount, initLabel, product, forecastHour } = opts || {};
    const hLabel = (hour != null && Number.isFinite(Number(hour))) ? `+${clampHour(hour)}h` : "";
    const validPart = validLabel ? ` (~${validLabel})` : "";
    const runPart = initLabel ? `${initLabel} run` : "";
    const fTag = (forecastHour != null && Number.isFinite(Number(forecastHour)))
      ? `F${String(clampHour(forecastHour)).padStart(2, "0")}`
      : "";
    const prodLabel = product && PRODUCTS[product] ? PRODUCTS[product].label : "HRRR";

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
      const details = [runPart, fTag].filter(Boolean).join(" · ");
      return details
        ? `${prodLabel} ${hLabel} · ${details}`
        : `HRRR ${hLabel}${validPart}`;
    }
    return Number.isFinite(Number(frameCount)) && Number(frameCount) > 0
      ? `Ready (${Math.floor(Number(frameCount))} hourly frames)`
      : "Ready";
  }

  return {
    IEM_HRRR_WMS_URL,
    IEM_TMS_BASE,
    IEM_HOME_URL,
    IEM_ATTRIBUTION_HTML,
    PRODUCTS,
    DEFAULT_PRODUCT,
    MIN_HOUR,
    MAX_HOUR,
    DEFAULT_MAX_HOUR,
    DEFAULT_FRAME_MS,
    ERROR_THRESHOLD,
    FRAME_TIMEOUT_MS,
    normalizeProduct,
    getTileUrlTemplate,
    parseModelInitMeta,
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
