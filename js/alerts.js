(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.SnowBaseAlerts = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULT_ALERT_RULE = {
    enabled: false,
    minSnow48In: 6,
    minBaseIn: 6,
    baseSource: "best",
    cooldownHours: 24
  };

  const BASE_SOURCE_LABELS = {
    best: "Best available",
    snodas: "SNODAS (~1 km)",
    open_meteo: "Open-Meteo",
    resort: "Official resort"
  };

  const WINTER_ALERT_RE = /\b(snow|winter|blizzard|lake[- ]effect|ice\s*storm|freezing\s*(rain|drizzle|fog)|sleet|wind\s*chill|cold\s*weather|squall|avalanche|extreme\s*cold|frost|freeze)\b/i;

  function normalizeAlertRule(raw) {
    if (!raw || typeof raw !== "object") return { ...DEFAULT_ALERT_RULE };
    const minSnow48In = Number(raw.minSnow48In);
    const minBaseIn = Number(raw.minBaseIn);
    const cooldownHours = Number(raw.cooldownHours);
    const baseSource = BASE_SOURCE_LABELS[raw.baseSource] ? raw.baseSource : "best";
    return {
      enabled: Boolean(raw.enabled),
      minSnow48In: Number.isFinite(minSnow48In) && minSnow48In > 0 ? minSnow48In : DEFAULT_ALERT_RULE.minSnow48In,
      minBaseIn: Number.isFinite(minBaseIn) && minBaseIn >= 0 ? minBaseIn : DEFAULT_ALERT_RULE.minBaseIn,
      baseSource,
      cooldownHours: Number.isFinite(cooldownHours) && cooldownHours >= 1 ? Math.round(cooldownHours) : DEFAULT_ALERT_RULE.cooldownHours
    };
  }

  function getEffectiveBase(place, data, source = "best") {
    if (!data) return { baseIn: null, label: "Loading" };
    const resortIn = (data.resort && !data.resort.error && Number.isFinite(data.resort.baseMaxIn))
      ? data.resort.baseMaxIn
      : (data.resort && !data.resort.error && Number.isFinite(data.resort.baseMinIn))
        ? data.resort.baseMinIn
        : null;
    const snodasIn = Number.isFinite(data.snodas?.depthM) ? data.snodas.depthM * 39.3700787 : null;
    const omIn = Number.isFinite(data.om?.current?.snowDepthM) ? data.om.current.snowDepthM * 39.3700787 : null;

    if (source === "resort") return { baseIn: resortIn, label: "Official resort" };
    if (source === "snodas") return { baseIn: snodasIn, label: "SNODAS" };
    if (source === "open_meteo") return { baseIn: omIn, label: "Open-Meteo" };

    if (resortIn != null) return { baseIn: resortIn, label: "Official resort" };
    if (snodasIn != null) return { baseIn: snodasIn, label: "SNODAS" };
    if (omIn != null) return { baseIn: omIn, label: "Open-Meteo" };
    return { baseIn: null, label: "Unavailable" };
  }

  function evaluateAlertRule(place, data) {
    const rule = normalizeAlertRule(place?.alert);
    const snow48In = Number.isFinite(data?.om?.snow48Cm) ? data.om.snow48Cm * 0.393700787 : null;
    const base = getEffectiveBase(place, data, rule.baseSource);
    const rainRisk48 = Boolean(data?.om?.days?.slice(0, 2).some(d => d.rainRisk));
    const readyBase = base.baseIn != null && base.baseIn >= rule.minBaseIn;
    const readySnow = snow48In != null && snow48In > rule.minSnow48In;
    const triggered = Boolean(rule.enabled && readyBase && readySnow);
    let statusText = "Off";
    if (rule.enabled) {
      if (!data?.om) statusText = "Loading";
      else if (triggered) statusText = "Triggered";
      else if (base.baseIn == null) statusText = "Base N/A";
      else if (!readyBase) statusText = "Needs base";
      else statusText = "Watching";
    }
    return {
      rule,
      enabled: rule.enabled,
      triggered,
      readyBase,
      readySnow,
      snow48In,
      baseIn: base.baseIn,
      baseSourceLabel: base.label,
      rainRisk48,
      statusText
    };
  }

  function isWinterAlert(eventName, headline = "") {
    return WINTER_ALERT_RE.test(`${eventName || ""} ${headline || ""}`);
  }

  function severityRank(severity) {
    switch (String(severity || "").toLowerCase()) {
      case "extreme": return 4;
      case "severe": return 3;
      case "moderate": return 2;
      case "minor": return 1;
      default: return 0;
    }
  }

  /**
   * Filter and normalize NWS api.weather.gov GeoJSON FeatureCollection for active winter alerts.
   */
  function filterNwsWinterAlerts(geojson, nowMs = Date.now()) {
    const features = Array.isArray(geojson?.features) ? geojson.features : [];
    const seen = new Set();
    const out = [];
    for (const f of features) {
      const props = f?.properties;
      if (!props) continue;
      const event = String(props.event || "").trim();
      const headline = String(props.headline || "").trim();
      if (!event || !isWinterAlert(event, headline)) continue;
      const expiresMs = props.expires ? Date.parse(props.expires) : NaN;
      if (Number.isFinite(expiresMs) && expiresMs < nowMs) continue;
      const key = `${event}|${props.expires || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: props.id || key,
        event,
        severity: String(props.severity || "Unknown"),
        urgency: String(props.urgency || ""),
        headline: headline || event,
        description: String(props.description || "").trim(),
        expires: props.expires || null,
        senderName: String(props.senderName || "NWS")
      });
    }
    out.sort((a, b) => severityRank(b.severity) - severityRank(a.severity));
    return out;
  }

  return {
    DEFAULT_ALERT_RULE,
    BASE_SOURCE_LABELS,
    normalizeAlertRule,
    getEffectiveBase,
    evaluateAlertRule,
    isWinterAlert,
    filterNwsWinterAlerts
  };
});
