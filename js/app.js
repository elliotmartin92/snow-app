(() => {
  "use strict";

  const U = window.SnowBaseUnits;
  const M = window.SnowBaseMath;
  const A = window.SnowBaseAlerts;
  const R = window.SnowBaseRoutesData || { zones: [], routes: [] };
  const T = window.SnowBaseTours;
  const FR = window.SnowBaseFutureRadar;
  const TR = window.SnowBaseTracks;
  const TO = window.SnowBaseTerrainOverlays;
  const SI = window.SnowBaseIntel;
  const ML = window.SnowBaseMapLayers;
  const FL = window.SnowBaseFieldLog;

  const STORAGE_KEY = "snowbase_places_v1";
  const PREFS_KEY = "snowbase_prefs_v1";
  const RESORT_SEED_KEY = "snowbase_seed_resorts_v1";
  const OM_CACHE_KEY = "snowbase_om_cache_v1";
  const SNODAS_CACHE_KEY = "snowbase_snodas_cache_v1";
  const SNODAS_HIST_KEY = "snowbase_snodas_hist_v1";
  const FIELD_LOG_KEY = "snowbase_field_log_v1";
  const MAP_CONTROLS_COLLAPSED_KEY = "snowbase_map_ctrl_collapsed_v1";
  const RESORT_CACHE_KEY = "snowbase_resort_cache_v1";
  const NWS_CACHE_KEY = "snowbase_nws_cache_v1";
  const ASPECT_HIST_CACHE_KEY = "snowbase_aspect_hist_v1";
  const GPS_CACHE_KEY = "snowbase_gps_v1";
  const CUSTOM_TOURS_KEY = "snowbase_custom_tours_v1";
  const DELETED_TOURS_KEY = "snowbase.deletedTourIds.v1";

  const FORECAST_DAYS = M.FORECAST_DAYS;
  const ENSEMBLE_MODELS = M.ENSEMBLE_MODELS;
  const MODEL_META = M.MODEL_META;
  const DEFAULT_ALERT_RULE = A.DEFAULT_ALERT_RULE;
  const BASE_SOURCE_LABELS = A.BASE_SOURCE_LABELS;

  const NOAA_BASE = "https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer";
  const NEXRAD_TILE_URL = "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png";
  const OM_TTL_MS = 15 * 60 * 1000;                  // 15 min cold-start OM cache TTL
  const SNODAS_TTL_MS = 60 * 60 * 1000;              // 60 min (SNODAS updates daily 06:00 UTC)
  const RESORT_TTL_MS = 60 * 60 * 1000;              // 60 min
  const RESORT_REFRESH_COOLDOWN_MS = 10 * 60 * 1000; // 10 min manual cooldown
  const RESORT_ERR_TTL_MS = 15 * 60 * 1000;          // 15 min error backoff
  const NWS_TTL_MS = 15 * 60 * 1000;                 // 15 min active alerts cache
  const ASPECT_HIST_TTL_MS = 3 * 60 * 60 * 1000;     // 3 hr past solar/melt aspect history
  const GPS_MAX_AGE_MS = 15 * 60 * 1000;             // 15 min cached GPS fix

  const nativeBridge = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SnowBaseNative)
    ? window.Capacitor.Plugins.SnowBaseNative
    : null;

  const RESORT_SOURCES = {
    bristol: {
      label: "Bristol Mountain",
      pageUrl: "https://www.bristolmountain.com/conditions/",
      fetchUrl: "https://www.bristolmountain.com/wp-json/wp/v2/pages/104",
      kind: "bristol_wp"
    },
    holiday_valley: {
      label: "Holiday Valley",
      pageUrl: "https://www.holidayvalley.com/snow-report/",
      fetchUrl: "https://www.holidayvalley.com/snow-report/",
      kind: "holiday_valley_html"
    }
  };

  const DEFAULT_WEBCAMS = {
    "italy-hill": [
      { label: "Italy / NY-53 Prattsburgh (WeatherBug)", dist: "~3.5 mi", url: "https://www.weatherbug.com/traffic-cam/italy-ny-14512/481718" },
      { label: "Bristol Mountain Cams", dist: "~10 mi", url: "https://www.bristolmountain.com/webcam/" },
      { label: "NY-14A Milo (WeatherBug)", dist: "~15 mi", url: "https://www.weatherbug.com/traffic-cam/italy-ny-14512/481753" }
    ],
    "high-tor": [
      { label: "Italy / NY-53 Prattsburgh (WeatherBug)", dist: "~5 mi", url: "https://www.weatherbug.com/traffic-cam/italy-ny-14512/481718" },
      { label: "Bristol Mountain Cams", dist: "~9.4 mi", url: "https://www.bristolmountain.com/webcam/" }
    ],
    "van-neel": [
      { label: "Italy / NY-53 Prattsburgh (WeatherBug)", dist: "~3.8 mi", url: "https://www.weatherbug.com/traffic-cam/italy-ny-14512/481718" },
      { label: "NY-14A Milo (WeatherBug)", dist: "~14 mi", url: "https://www.weatherbug.com/traffic-cam/italy-ny-14512/481753" }
    ],
    "front-bristol": [
      { label: "Bristol Mountain Cams", dist: "~0.6 mi", url: "https://www.bristolmountain.com/webcam/" },
      { label: "Italy / NY-53 Prattsburgh (WeatherBug)", dist: "~14 mi", url: "https://www.weatherbug.com/traffic-cam/italy-ny-14512/481718" }
    ],
    "bristol-mountain": [
      { label: "Bristol Mountain Cams", dist: "on-site", url: "https://www.bristolmountain.com/webcam/" },
      { label: "Italy / NY-53 Prattsburgh (WeatherBug)", dist: "~14 mi", url: "https://www.weatherbug.com/traffic-cam/italy-ny-14512/481718" }
    ],
    "ellison-park": [
      { label: "I-590 @ Browncroft (WeatherBug)", dist: "~0.9 mi", url: "https://www.weatherbug.com/traffic-cam/penfield-ny-14526/481635" },
      { label: "I-590 @ Edgewood (WeatherBug)", dist: "nearby", url: "https://www.weatherbug.com/traffic-cam/penfield-ny-14526/481636" }
    ],
    "lab-hollow": [
      { label: "Labrador Mountain Cams", dist: "~0.4 mi", url: "https://www.skicny.com/labrador/" },
      { label: "NY-11 @ NY-281/80 Tully (WeatherBug)", dist: "~3.1 mi", url: "https://www.weatherbug.com/traffic-cam/la-fayette-ny-13084/481053" },
      { label: "I-81 N of Exit 14 Tully (WeatherBug)", dist: "~5 mi", url: "https://www.weatherbug.com/traffic-cam/lafayette-ny-13084/480539" }
    ],
    "holiday-valley": [
      { label: "Holiday Valley Cams", dist: "on-site", url: "https://www.holidayvalley.com/webcams/" },
      { label: "HoliMont SnowCam", dist: "nearby", url: "https://holimont.com/slope-report/" },
      { label: "Ellicottville Cams (WeatherBug)", dist: "area hub", url: "https://www.weatherbug.com/traffic-cam/ellicottville-ny-14731" }
    ],
    "blue-hill": [
      { label: "Kissing Bridge Cams", dist: "~9.8 mi", url: "https://www.kissingbridge.com/on-the-slopes/mountain-cams" },
      { label: "Yorkshire Cams (WeatherBug)", dist: "area hub", url: "https://www.weatherbug.com/traffic-cam/yorkshire-ny-14042" },
      { label: "Holiday Valley Cams", dist: "~18 mi", url: "https://www.holidayvalley.com/webcams/" }
    ],
    "boutwell": [
      { label: "I-90 @ New Rd (WeatherBug)", dist: "~12 mi", url: "https://www.weatherbug.com/traffic-cam/south-dayton-ny-14138/480408" },
      { label: "Cherry Creek Cams (WeatherBug)", dist: "area hub", url: "https://www.weatherbug.com/traffic-cam/cherry-creek-ny-14723" }
    ]
  };

  const CAM_ICON_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>`;
  const PIN_ICON_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`;

  const DEFAULT_PLACES = [
    { id: "blue-hill", name: "Blue Hill", note: "Blue Hill State Forest · Yorkshire, NY", lat: 42.5020, lon: -78.5331 },
    { id: "boutwell", name: "Boutwell", note: "Boutwell Hill State Forest · Cherry Creek, NY", lat: 42.3126, lon: -79.1725 },
    { id: "ellison-park", name: "Ellison Park", note: "Rochester, NY", lat: 43.1498, lon: -77.5247 },
    { id: "front-bristol", name: "Front Bristol", note: "Bristol Mountain area · South Bristol, NY", lat: 42.7453, lon: -77.4043 },
    { id: "high-tor", name: "High Tor", note: "High Tor WMA · Naples, NY", lat: 42.6131, lon: -77.3578 },
    { id: "lab-hollow", name: "Lab Hollow", note: "Labrador Hollow Unique Area · Tully, NY", lat: 42.7860, lon: -76.0460 },
    { id: "van-neel", name: "Van Neel", note: "", lat: 42.5131, lon: -77.2652 },
    { id: "italy-hill", name: "Italy Hill", note: "", lat: 42.6132, lon: -77.3125 },
    { id: "bristol-mountain", name: "Bristol Mountain", note: "Ski Resort · Canandaigua, NY", lat: 42.7418, lon: -77.4157, reportKey: "bristol" },
    { id: "holiday-valley", name: "Holiday Valley", note: "Ski Resort · Ellicottville, NY", lat: 42.2620, lon: -78.6668, reportKey: "holiday_valley" }
  ];

  // State
  const state = {
    places: loadPlaces(),
    prefs: loadPrefs(),
    customTours: loadCustomTours(),
    deletedTourIds: loadDeletedTourIds(),
    snodasHistory: (() => { try { return JSON.parse(localStorage.getItem(SNODAS_HIST_KEY) || "{}") || {}; } catch { return {}; } })(),
    fieldLog: (() => { try { return JSON.parse(localStorage.getItem(FIELD_LOG_KEY) || "{}") || {}; } catch { return {}; } })(),
    tourDraw: { active: false, points: [], group: null, polyline: null, markers: [] },
    exportModalTarget: { mode: "bulk", routeId: null, scope: "custom" },
    dataById: {},
    modelCompareCache: {},
    snodasError: false,
    snodasStaleCount: 0,
    omCachedTs: null,
    openDetailId: null,
    openTourId: null,
    lastRenderedTourId: null,
    tourSamplesById: {},
    tourZoneCollapsed: new Set(),
    toursFilters: { query: "", zone: "", sortBy: "gps_asc", onlyRoundTrip: false, minReliefFt: 0 },
    toursZonesReady: false,
    lastUpdated: null,
    alertStatus: null,
    userLocation: loadGpsCache(),
    gpsLoading: false,
    mapFullscreen: false,
    map: null,
    markersLayer: null,
    markerById: new Map(),
    highlightedSiteId: null,
    siteHighlightLayer: null,
    siteHighlightTimer: null,
    sitePanTimer: null,
    toursLayer: null,
    tourLayerById: new Map(),
    highlightedTourId: null,
    slopeLayer: null,
    publicLandsLayer: null,
    contoursLayer: null,
    trailsOverlayLayer: null,
    scoutingLayers: new Map(),
    activeScoutingIds: new Set(),
    gpsMarker: null,
    gpsWatchId: null,
    recordingGps: false,
    mapControlsCollapsed: (() => {
      try {
        const saved = localStorage.getItem(MAP_CONTROLS_COLLAPSED_KEY);
        if (saved === "1") return true;
        if (saved === "0") return false;
      } catch {}
      return typeof window !== "undefined" && window.matchMedia && window.matchMedia("(max-width: 768px)").matches;
    })(),
    searchTimer: null,
    searchSeq: 0,
    padusAbort: null,
    padusTimer: null,
    probeMarker: null,
    activeOverlay: "snodas",
    activeBasemap: "topo",
    snodasValidUtc: null,
    snodasOverlay: null,
    radarOverlay: null,
    futureRadar: {
      enabled: false,
      playing: false,
      product: "refp",
      initMetaByProduct: {},
      frames: [],
      index: 0,
      activeLayer: null,
      pendingLayer: null,
      timer: null,
      frameTimeout: null,
      seq: 0,
      errorState: "ok",
      loading: false
    },
    expandedForecastDay: { placeId: null, date: null },
    updateSnodasOverlay: null,
    baseLayers: {}
  };

  // Convenience wrappers over SnowBaseUnits using current unit preference
  const isImp = () => state.prefs.unit === "imp";
  const esc = U.esc;
  const safeHttpUrl = U.safeHttpUrl;
  const slugify = U.slugify;
  const depthUnit = () => U.depthUnit(isImp());
  const elevUnit = () => U.elevUnit(isImp());
  const depthFromM = (m, digits = 1) => U.depthFromM(m, isImp(), digits);
  const depthNumFromM = (m) => U.depthNumFromM(m, isImp());
  const snowFromCm = (cm, digits = 1) => U.snowFromCm(cm, isImp(), digits);
  const snowNumFromCm = (cm) => U.snowNumFromCm(cm, isImp());
  const snowRangeFromCm = (minCm, maxCm, digits = 1) => U.snowRangeFromCm(minCm, maxCm, isImp(), digits);
  const depthFromIn = (inches, digits = 0) => U.depthFromIn(inches, isImp(), digits);
  const depthRangeFromIn = (minIn, maxIn) => U.depthRangeFromIn(minIn, maxIn, isImp());
  const elevFromM = (m) => U.elevFromM(m, isImp());
  const elevNumFromM = (m) => U.elevNumFromM(m, isImp());
  const tempFromC = (c) => U.tempFromC(c, isImp());
  const windFromKmh = (kmh) => U.windFromKmh(kmh, isImp());
  const precipFromMm = (mm) => U.precipFromMm(mm, isImp());
  const distFromKm = (km) => U.distFromKm(km, isImp());
  const wmoInfo = M.wmoInfo;
  const wmoIconSvg = M.wmoIconSvg;
  const weatherGlyphSvg = M.weatherGlyphSvg;
  const normalizeAlertRule = A.normalizeAlertRule;
  const evaluateAlertRule = A.evaluateAlertRule;

  // Batched render scheduler (avoids re-rendering DOM per individual SNODAS/resort/NWS completion)
  let renderTimer = null;
  let pendingDetailRefresh = false;

  function scheduleRender({ updateDetail = false, delayMs = 120 } = {}) {
    if (updateDetail) pendingDetailRefresh = true;
    if (renderTimer != null) return;
    renderTimer = setTimeout(() => {
      renderTimer = null;
      const shouldUpdateDetail = pendingDetailRefresh;
      pendingDetailRefresh = false;
      requestAnimationFrame(() => {
        renderAll();
        if (shouldUpdateDetail && state.openDetailId) {
          openDetail(state.openDetailId, true);
        }
      });
    }, delayMs);
  }

  function flushRender({ updateDetail = false } = {}) {
    if (renderTimer != null) {
      clearTimeout(renderTimer);
      renderTimer = null;
    }
    const shouldUpdateDetail = updateDetail || pendingDetailRefresh;
    pendingDetailRefresh = false;
    renderAll();
    if (shouldUpdateDetail && state.openDetailId) {
      openDetail(state.openDetailId, true);
    }
  }

  // History API overlay stack (Back button closes topmost overlay / fullscreen map)
  let overlayHistoryDepth = 0;
  let expectedHistoryPops = 0;

  function pushOverlayHistory(name, { replace = false } = {}) {
    try {
      if (replace && overlayHistoryDepth > 0) {
        history.replaceState({ snowbaseOverlay: name, depth: overlayHistoryDepth }, "");
      } else {
        overlayHistoryDepth++;
        history.pushState({ snowbaseOverlay: name, depth: overlayHistoryDepth }, "");
      }
    } catch {}
  }

  function popOverlayHistory(count = 1) {
    const n = Math.min(count, overlayHistoryDepth);
    if (n <= 0) return;
    overlayHistoryDepth -= n;
    expectedHistoryPops++;
    try {
      if (n === 1) history.back();
      else history.go(-n);
    } catch {
      expectedHistoryPops = Math.max(0, expectedHistoryPops - 1);
    }
  }

  function closeTopmostOverlayFromBack({ fromNative = false } = {}) {
    const popFlag = fromNative ? { fromPop: false } : { fromPop: true };
    if (document.getElementById("trackSaveBackdrop")?.classList.contains("open")) {
      closeTrackSaveModal(popFlag);
      return true;
    }
    if (document.getElementById("exportTracksBackdrop")?.classList.contains("open")) {
      closeExportTracksModal(popFlag);
      return true;
    }
    if (document.getElementById("placeBackdrop").classList.contains("open")) {
      closePlaceModal(popFlag);
      return true;
    }
    if (document.getElementById("alertsBackdrop").classList.contains("open")) {
      closeAlertsModal(popFlag);
      return true;
    }
    if (document.getElementById("tourDetailBackdrop").classList.contains("open")) {
      closeTourDetail(popFlag);
      return true;
    }
    if (document.getElementById("detailBackdrop").classList.contains("open")) {
      closeDetail(popFlag);
      return true;
    }
    if (state.tourDraw.active) {
      stopTourDraw();
      return true;
    }
    if (state.mapFullscreen) {
      setMapFullscreen(false, popFlag);
      return true;
    }
    return false;
  }

  window.__snowbaseHandleBack = function () {
    return closeTopmostOverlayFromBack({ fromNative: true });
  };

  window.addEventListener("popstate", () => {
    if (expectedHistoryPops > 0) {
      expectedHistoryPops--;
      return;
    }
    if (overlayHistoryDepth > 0) overlayHistoryDepth--;
    closeTopmostOverlayFromBack();
  });

  // Storage helpers
  function readJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJsonStorage(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  // In-memory backing store so frequent cache lookups avoid repeated JSON.parse/stringify
  const cacheMem = { om: null, snodas: null, nws: null, resort: null, aspectHist: null };
  function readCacheMap(memKey, storageKey) {
    if (cacheMem[memKey] && typeof cacheMem[memKey] === "object") return cacheMem[memKey];
    const parsed = readJsonStorage(storageKey, {});
    cacheMem[memKey] = (parsed && typeof parsed === "object" && !Array.isArray(parsed)) ? parsed : {};
    return cacheMem[memKey];
  }
  function writeCacheMap(memKey, storageKey, obj) {
    cacheMem[memKey] = obj;
    writeJsonStorage(storageKey, obj);
  }

  function loadCustomTours() {
    const parsed = readJsonStorage(CUSTOM_TOURS_KEY, []);
    if (!Array.isArray(parsed)) return [];
    const api = window.SnowBaseTracks || TR;
    return parsed
      .map(r => (api && typeof api.normalizeCustomTrack === "function") ? api.normalizeCustomTrack(r) : r)
      .filter(r => r && r.id != null && Array.isArray(r.latlngs) && r.latlngs.length >= 2)
      .map(r => ({ ...r, isCustom: true }));
  }

  function saveCustomTours() {
    writeJsonStorage(CUSTOM_TOURS_KEY, state.customTours);
  }

  function loadDeletedTourIds() {
    const parsed = readJsonStorage(DELETED_TOURS_KEY, []);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.map(id => String(id)).filter(Boolean))];
  }

  function saveDeletedTourIds() {
    writeJsonStorage(DELETED_TOURS_KEY, state.deletedTourIds);
  }

  function getTerrainOverlaysApi() {
    return window.SnowBaseTerrainOverlays || TO || null;
  }

  let toastTimer = null;
  function showToast(msg, durationMs = 3000) {
    const el = document.getElementById("appToast");
    if (!el || !msg) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastTimer = null;
      el.classList.add("hidden");
    }, durationMs);
  }

  async function exportTextFile(filename, text, mime = "application/octet-stream") {
    if (nativeBridge && typeof nativeBridge.shareText === "function") {
      try {
        await nativeBridge.shareText({ title: filename, text, filename });
        return;
      } catch (err) {
        console.warn("nativeBridge.shareText failed, falling back to download:", err);
      }
    }
    const blob = new Blob([text], { type: mime });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function getReportKey(place) {
    if (!place) return null;
    if (place.reportKey && RESORT_SOURCES[place.reportKey]) return place.reportKey;
    const match = DEFAULT_PLACES.find(d => d.id === place.id && d.reportKey);
    return match ? match.reportKey : null;
  }

  function getWebcams(place) {
    if (!place) return [];
    const list = [];
    const seen = new Set();
    const add = (label, url, dist = "") => {
      const clean = safeHttpUrl(url);
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({ label: label || "Webcam", url: clean, dist: dist || "" });
    };
    if (place.webcamUrl) add("Custom Webcam", place.webcamUrl, "saved");
    if (Array.isArray(place.webcams)) {
      place.webcams.forEach(c => { if (c && c.url) add(c.label, c.url, c.dist); });
    }
    if (DEFAULT_WEBCAMS[place.id]) {
      DEFAULT_WEBCAMS[place.id].forEach(c => add(c.label, c.url, c.dist));
    } else {
      const normName = String(place.name || "").trim().toLowerCase();
      const lat = Number(place.lat);
      const lon = Number(place.lon);
      const match = DEFAULT_PLACES.find(d =>
        (normName && d.name.trim().toLowerCase() === normName) ||
        (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(d.lat - lat) < 0.01 && Math.abs(d.lon - lon) < 0.01)
      );
      if (match && DEFAULT_WEBCAMS[match.id]) {
        DEFAULT_WEBCAMS[match.id].forEach(c => add(c.label, c.url, c.dist));
      }
    }
    return list;
  }

  function loadPlaces() {
    let places = null;
    const parsed = readJsonStorage(STORAGE_KEY, null);
    if (Array.isArray(parsed) && parsed.length > 0) places = parsed;

    if (!places) {
      places = DEFAULT_PLACES.map(p => ({ ...p }));
      try { localStorage.setItem(RESORT_SEED_KEY, "1"); } catch {}
      return places;
    }

    let seeded = false;
    try { seeded = localStorage.getItem(RESORT_SEED_KEY) === "1"; } catch {}
    if (!seeded) {
      let changed = false;
      DEFAULT_PLACES.filter(d => d.reportKey).forEach(resort => {
        if (!places.some(p => p.id === resort.id)) {
          places.push({ ...resort });
          changed = true;
        }
      });
      try {
        localStorage.setItem(RESORT_SEED_KEY, "1");
        if (changed) localStorage.setItem(STORAGE_KEY, JSON.stringify(places));
      } catch {}
    }
    return places;
  }

  function savePlaces() {
    writeJsonStorage(STORAGE_KEY, state.places);
    if (nativeBridge && typeof nativeBridge.savePlaces === "function") {
      nativeBridge.savePlaces({ places: state.places }).catch(err => console.warn("Native savePlaces failed:", err));
    }
  }

  function loadPrefs() {
    const defaults = { unit: "imp", model: "best_match", view: "cards", sort: "custom" };
    const saved = readJsonStorage(PREFS_KEY, null);
    if (saved && typeof saved === "object") {
      const merged = { ...defaults, ...saved };
      if (!MODEL_META[merged.model]) merged.model = "best_match";
      return merged;
    }
    return defaults;
  }

  function savePrefs() {
    writeJsonStorage(PREFS_KEY, state.prefs);
    if (nativeBridge && typeof nativeBridge.savePrefs === "function") {
      nativeBridge.savePrefs({ prefs: state.prefs }).catch(err => console.warn("Native savePrefs failed:", err));
    }
  }

  // GPS Location helpers (for Distance sort)
  function loadGpsCache() {
    const entry = readJsonStorage(GPS_CACHE_KEY, null);
    if (!entry || !Number.isFinite(entry.lat) || !Number.isFinite(entry.lon)) return null;
    return entry;
  }

  function getPlaceDistanceKm(place) {
    if (!state.userLocation || !place) return null;
    return U.haversineKm(state.userLocation.lat, state.userLocation.lon, place.lat, place.lon);
  }

  function requestUserLocation({ silent = false } = {}) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== "function") {
        const err = new Error("Geolocation is not supported in this browser/device.");
        if (!silent) setNotice(err.message);
        reject(err);
        return;
      }
      state.gpsLoading = true;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          state.gpsLoading = false;
          const loc = {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracyM: pos.coords.accuracy,
            ts: Date.now()
          };
          state.userLocation = loc;
          writeJsonStorage(GPS_CACHE_KEY, loc);
          renderAll();
          resolve(loc);
        },
        (err) => {
          state.gpsLoading = false;
          const msg = err?.code === 1
            ? "Location permission denied — enable GPS/location access to sort by distance."
            : "Could not get current GPS location. Check location services and try again.";
          if (!silent) setNotice(msg);
          reject(err || new Error(msg));
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: GPS_MAX_AGE_MS }
      );
    });
  }

  // Network helper
  async function httpGetText(url, timeoutMs = 10000, headers = null) {
    if (nativeBridge && typeof nativeBridge.httpGet === "function") {
      const opts = { url, timeoutMs };
      if (headers && typeof headers === "object") opts.headers = headers;
      const res = await nativeBridge.httpGet(opts);
      if (!res || res.status < 200 || res.status >= 300) {
        throw new Error(`HTTP ${res ? res.status : "error"}`);
      }
      return String(res.body || "");
    }
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const opts = {};
      if (ctrl) opts.signal = ctrl.signal;
      if (headers) opts.headers = headers;
      const res = await fetch(url, opts);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Open-Meteo cache (in-memory backed + offline / cold-start fallback)
  function omSpotCacheKey(lat, lon, model) {
    return `${lat.toFixed(4)},${lon.toFixed(4)}|${model}`;
  }

  function getCachedOmSpot(lat, lon, model) {
    const cache = readCacheMap("om", OM_CACHE_KEY);
    const entry = cache[omSpotCacheKey(lat, lon, model)];
    if (!entry || !entry.ts || !entry.raw) return null;
    return entry;
  }

  function setCachedOmBatch(places, model, rawArr) {
    const cache = readCacheMap("om", OM_CACHE_KEY);
    const now = Date.now();
    places.forEach((p, idx) => {
      if (rawArr[idx]) {
        cache[omSpotCacheKey(p.lat, p.lon, model)] = { ts: now, raw: rawArr[idx] };
      }
    });
    const keys = Object.keys(cache);
    if (keys.length > 20) {
      keys.sort((a, b) => (cache[a].ts || 0) - (cache[b].ts || 0))
        .slice(0, keys.length - 20)
        .forEach(k => delete cache[k]);
    }
    writeCacheMap("om", OM_CACHE_KEY, cache);
  }

  async function fetchOpenMeteoBatch(places, model) {
    if (!places.length) return [];
    const lats = places.map(p => p.lat.toFixed(4)).join(",");
    const lons = places.map(p => p.lon.toFixed(4)).join(",");
    const isEnsemble = model === "ensemble";
    const modelsParam = isEnsemble ? ENSEMBLE_MODELS.join(",") : model;

    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", lats);
    url.searchParams.set("longitude", lons);
    url.searchParams.set("current", "temperature_2m,snow_depth,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code");
    url.searchParams.set("hourly", "snowfall,snow_depth,freezing_level_height,temperature_2m,precipitation,rain,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m");
    url.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,shortwave_radiation_sum,sunrise,sunset");
    url.searchParams.set("past_days", "1");
    url.searchParams.set("forecast_days", String(FORECAST_DAYS));
    url.searchParams.set("timezone", "auto");
    url.searchParams.set("models", modelsParam);

    const text = await httpGetText(url.toString(), 15000);
    const json = JSON.parse(text);
    return Array.isArray(json) ? json : [json];
  }

  function processOmPayload(raw, model) {
    return model === "ensemble"
      ? M.processEnsembleBatch(raw, ENSEMBLE_MODELS)
      : M.processOpenMeteo(raw);
  }

  // 14-day solar/melt aspect history cache (3h TTL, capped at 40 entries)
  function aspectHistCacheKey(lat, lon) {
    return `${lat.toFixed(4)},${lon.toFixed(4)}`;
  }

  function getCachedAspectHistory(lat, lon, { allowStale = false } = {}) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    const entry = readCacheMap("aspectHist", ASPECT_HIST_CACHE_KEY)[aspectHistCacheKey(lat, lon)];
    if (!entry || !entry.ts || !Array.isArray(entry.days)) return null;
    const isExpired = (Date.now() - entry.ts) > ASPECT_HIST_TTL_MS;
    if (isExpired && !allowStale) return null;
    return { ts: entry.ts, days: entry.days, cached: true, stale: isExpired };
  }

  function setCachedAspectHistoryBatch(places, rawArr) {
    if (!Array.isArray(places) || !Array.isArray(rawArr) || typeof M.parseAspectHistory !== "function") return;
    const cache = readCacheMap("aspectHist", ASPECT_HIST_CACHE_KEY);
    const now = Date.now();
    let changed = false;
    places.forEach((p, idx) => {
      if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || !rawArr[idx]) return;
      const days = M.parseAspectHistory(rawArr[idx]);
      if (!days.length) return;
      cache[aspectHistCacheKey(p.lat, p.lon)] = { ts: now, days };
      changed = true;
    });
    if (!changed) return;
    const keys = Object.keys(cache);
    if (keys.length > 40) {
      keys.sort((a, b) => (cache[a].ts || 0) - (cache[b].ts || 0))
        .slice(0, keys.length - 40)
        .forEach(k => delete cache[k]);
    }
    writeCacheMap("aspectHist", ASPECT_HIST_CACHE_KEY, cache);
  }

  async function fetchAspectHistoryBatch(places, { force = false } = {}) {
    const out = new Map();
    if (!Array.isArray(places) || !places.length || typeof M.parseAspectHistory !== "function") return out;

    const toFetch = [];
    const seenKeys = new Set();
    for (const p of places) {
      if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
      const key = aspectHistCacheKey(p.lat, p.lon);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      if (!force) {
        const cached = getCachedAspectHistory(p.lat, p.lon, { allowStale: false });
        if (cached) {
          out.set(key, cached);
          continue;
        }
      }
      toFetch.push({ lat: p.lat, lon: p.lon, key });
    }

    if (!toFetch.length) return out;

    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", toFetch.map(p => p.lat.toFixed(4)).join(","));
    url.searchParams.set("longitude", toFetch.map(p => p.lon.toFixed(4)).join(","));
    url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min,snowfall_sum,precipitation_sum,shortwave_radiation_sum");
    url.searchParams.set("past_days", "14");
    url.searchParams.set("forecast_days", "1");
    url.searchParams.set("timezone", "auto");
    url.searchParams.set("models", "best_match");

    try {
      const text = await httpGetText(url.toString(), 9000);
      const json = JSON.parse(text);
      const rawArr = Array.isArray(json) ? json : [json];
      setCachedAspectHistoryBatch(toFetch, rawArr);
      const now = Date.now();
      toFetch.forEach((p, idx) => {
        const days = rawArr[idx] ? M.parseAspectHistory(rawArr[idx]) : [];
        if (days.length) {
          out.set(p.key, { ts: now, days, cached: false, stale: false });
        } else {
          const stale = getCachedAspectHistory(p.lat, p.lon, { allowStale: true });
          if (stale) out.set(p.key, stale);
        }
      });
    } catch (err) {
      console.warn("Aspect history fetch failed:", err);
      toFetch.forEach(p => {
        const stale = getCachedAspectHistory(p.lat, p.lon, { allowStale: true });
        if (stale) out.set(p.key, stale);
      });
    }
    return out;
  }

  function refreshAspectHistoryInBackground(places, { force = false } = {}) {
    if (!Array.isArray(places) || !places.length) return;
    const needed = force
      ? places
      : places.filter(p => !getCachedAspectHistory(p.lat, p.lon, { allowStale: false }));
    if (!needed.length) return;
    fetchAspectHistoryBatch(needed, { force }).then(histMap => {
      let updated = false;
      needed.forEach(p => {
        const entry = histMap.get(aspectHistCacheKey(p.lat, p.lon));
        if (entry?.days?.length && state.dataById[p.id]) {
          state.dataById[p.id].aspectHistory = entry.days;
          updated = true;
        }
      });
      if (updated) {
        scheduleRender();
        if (state.openTourId != null) {
          const r = getTourById(state.openTourId);
          if (r) renderTourDetailBody(r);
        }
      }
    }).catch(() => {});
  }

  // SNODAS cache — keeps stale entries beyond 60-min TTL as fallback on NOAA errors
  function snodasCacheKey(lat, lon) {
    return `${lat.toFixed(4)},${lon.toFixed(4)}`;
  }

  function getCachedSnodas(lat, lon, { allowStale = false } = {}) {
    const entry = readCacheMap("snodas", SNODAS_CACHE_KEY)[snodasCacheKey(lat, lon)];
    if (!entry || !entry.ts || !entry.data) return null;
    const isExpired = (Date.now() - entry.ts) > SNODAS_TTL_MS;
    if (isExpired && !allowStale) return null;
    return { ...entry.data, ts: entry.ts, cached: true, stale: isExpired };
  }

  function setCachedSnodas(lat, lon, data) {
    const cache = readCacheMap("snodas", SNODAS_CACHE_KEY);
    cache[snodasCacheKey(lat, lon)] = { ts: Date.now(), data };
    const keys = Object.keys(cache);
    if (keys.length > 50) {
      keys.sort((a, b) => (cache[a].ts || 0) - (cache[b].ts || 0))
        .slice(0, keys.length - 50)
        .forEach(k => delete cache[k]);
    }
    writeCacheMap("snodas", SNODAS_CACHE_KEY, cache);
  }

  async function fetchSnodasPoint(lat, lon, { force = false } = {}) {
    if (!force) {
      const cached = getCachedSnodas(lat, lon, { allowStale: false });
      if (cached) return cached;
    }

    const extent = `${(lon - 0.05).toFixed(4)},${(lat - 0.05).toFixed(4)},${(lon + 0.05).toFixed(4)},${(lat + 0.05).toFixed(4)}`;
    const geometry = JSON.stringify({ x: lon, y: lat, spatialReference: { wkid: 4326 } });

    const u = new URL(`${NOAA_BASE}/identify`);
    u.searchParams.set("f", "json");
    u.searchParams.set("geometry", geometry);
    u.searchParams.set("geometryType", "esriGeometryPoint");
    u.searchParams.set("sr", "4326");
    u.searchParams.set("layers", "all:0,4");
    u.searchParams.set("tolerance", "1");
    u.searchParams.set("mapExtent", extent);
    u.searchParams.set("imageDisplay", "400,400,96");
    u.searchParams.set("returnGeometry", "false");
    const url = u.toString();

    const parseVal = (val) => {
      if (val == null) return null;
      const s = String(val).trim().toLowerCase();
      if (!s || s === "nodata" || s === "null" || s === "nan") return null;
      const n = parseFloat(s);
      if (!Number.isFinite(n) || n < 0 || n > 5000) return null;
      return n;
    };

    let json;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await httpGetText(url, 10000);
        json = JSON.parse(text);
        break;
      } catch (err) {
        if (attempt === 1) throw err;
        await new Promise(r => setTimeout(r, 600));
      }
    }
    const results = json.results || [];
    const dImg = results.find(r => r.layerId === 3);
    const sImg = results.find(r => r.layerId === 7);
    const fp = results.find(r => r.layerId === 2 || r.layerId === 6 || (r.attributes && r.attributes.idp_validtime));
    const depthM = dImg ? parseVal(dImg.attributes?.["Service Pixel Value"]) : null;
    const sweMm = sImg ? parseVal(sImg.attributes?.["Service Pixel Value"]) : null;
    const validTime = fp?.attributes?.idp_validtime || null;

    const data = { depthM, sweMm, validTime };
    if (depthM != null || validTime != null) setCachedSnodas(lat, lon, data);
    if (depthM != null && SI && typeof SI.recordSnodasSnapshot === "function") {
      const hKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
      state.snodasHistory = SI.recordSnodasSnapshot(state.snodasHistory, hKey, depthM, Date.now());
      try { localStorage.setItem(SNODAS_HIST_KEY, JSON.stringify(state.snodasHistory)); } catch {}
    }
    return { ...data, ts: Date.now(), cached: false, stale: false };
  }

  // NWS active winter alerts (free, no API key, US public domain)
  function nwsCacheKey(lat, lon) {
    // Round to 0.1° (~11 km) so nearby spots share the same county/zone query
    return `${lat.toFixed(1)},${lon.toFixed(1)}`;
  }

  function getCachedNws(lat, lon, { allowStale = false } = {}) {
    const entry = readCacheMap("nws", NWS_CACHE_KEY)[nwsCacheKey(lat, lon)];
    if (!entry || !entry.ts || !Array.isArray(entry.alerts)) return null;
    const isExpired = (Date.now() - entry.ts) > NWS_TTL_MS;
    if (isExpired && !allowStale) return null;
    return entry.alerts;
  }

  function setCachedNws(lat, lon, alerts) {
    const cache = readCacheMap("nws", NWS_CACHE_KEY);
    cache[nwsCacheKey(lat, lon)] = { ts: Date.now(), alerts };
    const keys = Object.keys(cache);
    if (keys.length > 30) {
      keys.sort((a, b) => (cache[a].ts || 0) - (cache[b].ts || 0))
        .slice(0, keys.length - 30)
        .forEach(k => delete cache[k]);
    }
    writeCacheMap("nws", NWS_CACHE_KEY, cache);
  }

  const nwsInFlight = {};
  async function fetchNwsAlerts(lat, lon, { force = false } = {}) {
    const key = nwsCacheKey(lat, lon);
    if (!force) {
      const cached = getCachedNws(lat, lon, { allowStale: false });
      if (cached) return cached;
    }
    if (nwsInFlight[key]) return nwsInFlight[key];
    const url = `https://api.weather.gov/alerts/active?point=${lat.toFixed(4)},${lon.toFixed(4)}`;
    const job = (async () => {
      try {
        const text = await httpGetText(url, 8000, { Accept: "application/geo+json" });
        const json = JSON.parse(text);
        const alerts = A.filterNwsWinterAlerts(json);
        setCachedNws(lat, lon, alerts);
        return alerts;
      } catch (err) {
        const stale = getCachedNws(lat, lon, { allowStale: true });
        if (stale) return stale;
        return [];
      } finally {
        delete nwsInFlight[key];
      }
    })();
    nwsInFlight[key] = job;
    return job;
  }

  // Resort snow reports
  const resortInFlight = {};
  function readResortCache() {
    return readCacheMap("resort", RESORT_CACHE_KEY);
  }

  function getCachedResort(key, { maxAgeMs = RESORT_TTL_MS } = {}) {
    const entry = readResortCache()[key];
    if (!entry || !entry.ts) return null;
    const ttl = entry.error ? RESORT_ERR_TTL_MS : maxAgeMs;
    if (Date.now() - entry.ts > ttl) return null;
    if (entry.error) {
      return entry.data ? { ...entry.data, stale: true, ts: entry.ts } : { error: true, sourceUrl: RESORT_SOURCES[key]?.pageUrl };
    }
    return entry.data ? { ...entry.data, ts: entry.ts } : null;
  }

  function setCachedResort(key, data, { isError = false } = {}) {
    const cache = readResortCache();
    const prev = cache[key];
    const now = Date.now();
    const storedData = isError ? (prev?.data && !prev.data.error ? prev.data : data) : data;
    cache[key] = { ts: now, lastAttemptTs: now, error: isError, data: storedData };
    writeCacheMap("resort", RESORT_CACHE_KEY, cache);
  }

  function parseInchesRange(raw) {
    if (!raw) return { minIn: null, maxIn: null };
    const nums = String(raw).match(/\d+(?:\.\d+)?/g);
    if (!nums || !nums.length) return { minIn: null, maxIn: null };
    const a = parseFloat(nums[0]);
    const b = nums.length > 1 ? parseFloat(nums[1]) : a;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { minIn: null, maxIn: null };
    return { minIn: Math.min(a, b), maxIn: Math.max(a, b) };
  }

  function cleanText(str) {
    return String(str || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function parseHolidayValleyReport(html, sourceUrl) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const findBigNumber = (labelRe) => {
      const headings = [...doc.querySelectorAll("h3.box-label, h3")];
      const h = headings.find(el => labelRe.test(cleanText(el.textContent)));
      const valEl = h?.parentElement?.querySelector(".big-number");
      return valEl ? cleanText(valEl.textContent) : null;
    };

    const rawBase = findBigNumber(/base\s*depth/i) || cleanText(doc.querySelector(".conditions-widget .snow-value")?.textContent);
    const raw24 = findBigNumber(/past\s*24\s*hrs?/i);
    const rawSeason = findBigNumber(/season\s*total/i);

    const base = parseInchesRange(rawBase);
    const past24 = parseInchesRange(raw24);
    const season = parseInchesRange(rawSeason);

    const numVar = (name) => {
      const m = html.match(new RegExp(`var\\s+${name}\\s*=\\s*(\\d+)`));
      return m ? parseInt(m[1], 10) : null;
    };
    const liftsOpen = numVar("liftsValue") ?? numVar("liftsValueWidget");
    const liftsTotal = numVar("totalValueLift") ?? numVar("totalValueLiftWidget");
    const trailsOpen = numVar("trailsValue") ?? numVar("trailsValueWidget");
    const trailsTotal = numVar("totalTrail") ?? numVar("totalTrailWidget");

    const noteEl = doc.querySelector(".comments .comment-text p");
    const note = noteEl ? cleanText(noteEl.textContent) : "";
    const isOpen = (liftsOpen != null && liftsOpen > 0) || (trailsOpen != null && trailsOpen > 0) || (base.maxIn != null && base.maxIn > 0);

    return {
      source: "Holiday Valley",
      sourceUrl,
      isOpen,
      statusText: isOpen ? "Open" : "Closed / Pre-season",
      baseMinIn: base.minIn,
      baseMaxIn: base.maxIn,
      past24In: past24.maxIn,
      seasonIn: season.maxIn,
      liftsOpen,
      liftsTotal,
      trailsOpen,
      trailsTotal,
      updated: null,
      note
    };
  }

  function parseBristolReport(json, sourceUrl) {
    const html = json?.content?.rendered || "";
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("style, script").forEach(el => el.remove());

    let liftsOpen = 0, liftsTotal = 0;
    let trailsOpen = 0, trailsTotal = 0;
    let sawLiftTable = false, sawTrailTable = false;

    doc.querySelectorAll("table").forEach(table => {
      const headerRow = table.querySelector("tr");
      if (!headerRow) return;
      const headers = [...headerRow.querySelectorAll("th, td")].map(c => cleanText(c.textContent).toLowerCase());
      const dataRows = [...table.querySelectorAll("tr")].slice(1);
      if (headers[0] === "lift" && headers.includes("status")) {
        sawLiftTable = true;
        dataRows.forEach(r => {
          const cells = r.querySelectorAll("td");
          if (cells.length < 2) return;
          liftsTotal++;
          if (/^open/i.test(cleanText(cells[1].textContent))) liftsOpen++;
        });
      } else if (headers[0] === "trail" && headers.includes("status") && headers.some(h => h.includes("surface"))) {
        const isNordic = dataRows.some(r => /km\s*loop/i.test(cleanText(r.textContent)));
        if (isNordic) return;
        sawTrailTable = true;
        dataRows.forEach(r => {
          const cells = r.querySelectorAll("td");
          if (cells.length < 2) return;
          trailsTotal++;
          if (/^open/i.test(cleanText(cells[1].textContent))) trailsOpen++;
        });
      }
    });

    const updatedEl = doc.querySelector(".last-modified-timestamp");
    const updated = updatedEl ? cleanText(updatedEl.textContent) : (json?.modified_gmt ? `${json.modified_gmt.replace("T", " ").slice(0, 16)} UTC` : null);

    const fullText = cleanText(doc.body?.textContent);
    let note = "";
    const scHead = [...doc.querySelectorAll("h2, h3, h4")].find(h => /surface\s*conditions/i.test(cleanText(h.textContent)));
    if (scHead) {
      const sections = [...doc.querySelectorAll(".avia_textblock")];
      const idx = sections.findIndex(s => s.contains(scHead));
      if (idx >= 0 && sections[idx + 1]) {
        const clone = sections[idx + 1].cloneNode(true);
        clone.querySelectorAll("a, strong").forEach(el => {
          if (/season\s*pass/i.test(el.textContent)) el.remove();
        });
        note = cleanText(clone.textContent).replace(/Last Updated:.*$/i, "").replace(/Get your\s+[\d\s–-]*!/gi, "").trim();
      }
    }

    const baseMatch = (note + " " + fullText).match(/\b(?:base\s*depth\s*[:\-]?\s*(\d+(?:\.\d+)?)(?:\s*(?:"|″|in\.?|inches))?(?:\s*(?:[-–]|to)\s*(\d+(?:\.\d+)?)(?:\s*(?:"|″|in\.?|inches))?)?|base\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:"|″|in\.?|inches)(?:\s*(?:[-–]|to)\s*(\d+(?:\.\d+)?)\s*(?:"|″|in\.?|inches)?)?)/i);
    const base = baseMatch ? parseInchesRange(baseMatch[0]) : { minIn: null, maxIn: null };
    const isOpen = (sawLiftTable && liftsOpen > 0) || (sawTrailTable && trailsOpen > 0);

    return {
      source: "Bristol Mountain",
      sourceUrl,
      isOpen,
      statusText: isOpen ? "Open" : "Closed / Pre-season",
      baseMinIn: base.minIn,
      baseMaxIn: base.maxIn,
      past24In: null,
      seasonIn: null,
      liftsOpen: sawLiftTable ? liftsOpen : null,
      liftsTotal: sawLiftTable ? liftsTotal : null,
      trailsOpen: sawTrailTable ? trailsOpen : null,
      trailsTotal: sawTrailTable ? trailsTotal : null,
      updated,
      note
    };
  }

  async function fetchResortReport(reportKey, { force = false } = {}) {
    const src = RESORT_SOURCES[reportKey];
    if (!src) return null;

    const entry = readResortCache()[reportKey];
    const now = Date.now();
    if (force) {
      const lastAttempt = entry?.lastAttemptTs || entry?.ts || 0;
      if (lastAttempt && now - lastAttempt < RESORT_REFRESH_COOLDOWN_MS) {
        if (entry?.data) return { ...entry.data, cached: true, stale: Boolean(entry.error), ts: entry.ts };
        if (entry?.error) return { error: true, sourceUrl: src.pageUrl };
      }
    } else {
      const cached = getCachedResort(reportKey);
      if (cached) return { ...cached, cached: true };
    }

    if (resortInFlight[reportKey]) return resortInFlight[reportKey];

    const job = (async () => {
      try {
        const body = await httpGetText(src.fetchUrl, 10000);
        const data = src.kind === "bristol_wp"
          ? parseBristolReport(JSON.parse(body), src.pageUrl)
          : parseHolidayValleyReport(body, src.pageUrl);
        setCachedResort(reportKey, data, { isError: false });
        return { ...data, ts: Date.now() };
      } catch (err) {
        const fallback = { error: true, sourceUrl: src.pageUrl };
        setCachedResort(reportKey, fallback, { isError: true });
        throw err;
      } finally {
        delete resortInFlight[reportKey];
      }
    })();

    resortInFlight[reportKey] = job;
    return job;
  }

  // Model comparison (uses fixed current-hour depth lookup)
  async function fetchModelComparison(place, curTimeIso = null) {
    const key = `${place.lat.toFixed(4)},${place.lon.toFixed(4)}`;
    const cached = state.modelCompareCache[key];
    if (cached && Date.now() - cached.ts < 10 * 60 * 1000) return cached.data;

    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.searchParams.set("latitude", place.lat.toFixed(4));
    url.searchParams.set("longitude", place.lon.toFixed(4));
    url.searchParams.set("hourly", "snowfall,snow_depth");
    url.searchParams.set("forecast_days", String(FORECAST_DAYS));
    url.searchParams.set("timezone", "auto");
    url.searchParams.set("models", ENSEMBLE_MODELS.join(","));

    const text = await httpGetText(url.toString(), 12000);
    const json = JSON.parse(text);
    const out = M.parseModelComparison(json, ENSEMBLE_MODELS, curTimeIso, FORECAST_DAYS);

    state.modelCompareCache[key] = { ts: Date.now(), data: out };
    return out;
  }

  // Refresh all data (batched UI re-renders + offline OM cache + stale SNODAS fallback)
  async function refreshAll({ forceSnodas = false, skipSnodas = false } = {}) {
    const refreshBtn = document.getElementById("refreshBtn");
    refreshBtn.disabled = true;
    refreshBtn.textContent = "Loading…";
    state.snodasError = false;
    state.snodasStaleCount = 0;
    state.omCachedTs = null;
    setNotice("");

    renderPlaces();

    try {
      let omBatch;
      let omFromCache = false;
      let oldestCacheTs = null;

      try {
        omBatch = await fetchOpenMeteoBatch(state.places, state.prefs.model);
        setCachedOmBatch(state.places, state.prefs.model, omBatch);
      } catch (omErr) {
        // Offline / spotty cell fallback: load cached Open-Meteo payloads per spot
        const fallbackArr = state.places.map(p => getCachedOmSpot(p.lat, p.lon, state.prefs.model));
        if (fallbackArr.some(Boolean)) {
          omFromCache = true;
          omBatch = fallbackArr.map(e => e?.raw || null);
          const tsList = fallbackArr.filter(Boolean).map(e => e.ts);
          oldestCacheTs = Math.min(...tsList);
          state.omCachedTs = oldestCacheTs;
          setNotice(`Offline or Open-Meteo unreachable (${omErr.message}). Showing cached forecast from ${U.fmtAge(oldestCacheTs)}.`);
        } else {
          throw omErr;
        }
      }

      const omProcessed = omBatch.map(raw => raw ? processOmPayload(raw, state.prefs.model) : null);
      state.places.forEach((p, idx) => {
        const om = omProcessed[idx];
        if (!om) return;
        const reportKey = getReportKey(p);
        const cachedSn = (!forceSnodas) ? getCachedSnodas(p.lat, p.lon, { allowStale: false }) : null;
        const prevSnodas = state.dataById[p.id]?.snodas || cachedSn || { depthM: null, sweMm: null, validTime: null, loading: !skipSnodas };
        const cachedRp = reportKey ? getCachedResort(reportKey) : null;
        const prevResort = reportKey
          ? (state.dataById[p.id]?.resort || cachedRp || { loading: !skipSnodas, sourceUrl: RESORT_SOURCES[reportKey].pageUrl })
          : null;
        const cachedNws = getCachedNws(p.lat, p.lon, { allowStale: true }) || [];
        const cachedAspectHist = getCachedAspectHistory(p.lat, p.lon, { allowStale: true })?.days || null;
        state.dataById[p.id] = {
          om,
          snodas: prevSnodas,
          resort: prevResort,
          nwsAlerts: state.dataById[p.id]?.nwsAlerts || cachedNws,
          aspectHistory: state.dataById[p.id]?.aspectHistory || cachedAspectHist,
          model: state.prefs.model,
          omCachedTs: omFromCache ? oldestCacheTs : null
        };
      });
      state.lastUpdated = omFromCache ? new Date(oldestCacheTs) : new Date();
      state.modelCompareCache = {};
      flushRender({ updateDetail: Boolean(state.openDetailId) });
      refreshAspectHistoryInBackground(state.places, { force: forceSnodas });

      if (!skipSnodas) {
        // Resort reports in parallel (batched render)
        const resortJobs = state.places
          .map(p => ({ p, reportKey: getReportKey(p) }))
          .filter(x => x.reportKey)
          .map(async ({ p, reportKey }) => {
            try {
              const rp = await fetchResortReport(reportKey, { force: forceSnodas });
              if (state.dataById[p.id]) {
                state.dataById[p.id].resort = rp;
                scheduleRender({ updateDetail: state.openDetailId === p.id });
              }
            } catch (err) {
              console.warn("Resort report failed for", p.name, err);
              const fallback = getCachedResort(reportKey, { maxAgeMs: Infinity }) || { error: true, sourceUrl: RESORT_SOURCES[reportKey].pageUrl };
              if (state.dataById[p.id]) {
                state.dataById[p.id].resort = fallback;
                scheduleRender({ updateDetail: state.openDetailId === p.id });
              }
            }
          });

        // NWS active winter alerts in parallel (deduplicated by rounded grid key inside fetchNwsAlerts)
        const nwsJobs = state.places.map(async (p) => {
          const alerts = await fetchNwsAlerts(p.lat, p.lon, { force: forceSnodas });
          if (state.dataById[p.id]) {
            state.dataById[p.id].nwsAlerts = alerts;
            scheduleRender({ updateDetail: state.openDetailId === p.id });
          }
        });

        // NOAA SNODAS with concurrency cap of 3 + stale cache fallback on errors
        const snodasResults = new Array(state.places.length);
        let cursor = 0;
        const worker = async () => {
          while (cursor < state.places.length) {
            const i = cursor++;
            const p = state.places[i];
            try {
              const sn = await fetchSnodasPoint(p.lat, p.lon, { force: forceSnodas });
              snodasResults[i] = sn;
              if (state.dataById[p.id]) {
                state.dataById[p.id].snodas = sn;
                scheduleRender({ updateDetail: state.openDetailId === p.id });
              }
            } catch (err) {
              state.snodasError = true;
              console.warn("SNODAS failed for", p.name, err);
              const stale = getCachedSnodas(p.lat, p.lon, { allowStale: true });
              const fallback = stale
                ? { ...stale, stale: true, error: false }
                : { depthM: null, sweMm: null, validTime: null, error: true };
              if (stale) state.snodasStaleCount++;
              snodasResults[i] = fallback;
              if (state.dataById[p.id]) {
                state.dataById[p.id].snodas = fallback;
                scheduleRender({ updateDetail: state.openDetailId === p.id });
              }
            }
          }
        };

        await Promise.all([
          ...resortJobs,
          ...nwsJobs,
          ...Array.from({ length: Math.min(3, state.places.length) }, worker)
        ]);

        const firstValid = snodasResults.find(s => s?.validTime)?.validTime;
        if (firstValid) {
          state.snodasValidUtc = firstValid;
          updateMapLegend();
        }

        if (state.snodasError && !omFromCache) {
          const isFile = location.protocol === "file:";
          if (isFile) {
            setNotice("NOAA SNODAS blocks direct browser requests from file:// (Origin: null). Open-Meteo forecasts still work here — host on GitHub Pages or use the Android app for live NOAA ~1 km snow depth & overlay.");
          } else if (state.snodasStaleCount > 0) {
            setNotice(`NOAA SNODAS didn't respond for one or more spots — showing last cached SNODAS depth (${state.snodasStaleCount} stale) alongside live Open-Meteo forecasts.`);
          } else {
            setNotice("NOAA SNODAS timed out or didn't respond for one or more spots (temporary service hiccup or outside continental US). Open-Meteo depth and 10-day forecasts are loaded.");
          }
        }
      }
    } catch (err) {
      console.error(err);
      setNotice(`Could not load forecast data: ${err.message}. Check your connection and click Refresh.`);
    } finally {
      refreshBtn.disabled = false;
      refreshBtn.textContent = "↻ Refresh";
      flushRender({ updateDetail: Boolean(state.openDetailId) });
    }
  }

  function setNotice(msg) {
    const el = document.getElementById("statusNotice");
    if (!msg) {
      el.classList.add("hidden");
      el.textContent = "";
    } else {
      el.classList.remove("hidden");
      el.textContent = msg;
    }
  }

  // Sorting
  function projectedEndDepthM(om, snodas) {
    return M.resolveProjectedBaseM(snodas?.depthM, om?.endDeltaFromStartM, om?.endDepthM);
  }

  function projectedDayDepthM(day, snodas) {
    return M.resolveProjectedBaseM(snodas?.depthM, day?.deltaFromStartM, day?.endDepthM);
  }

  function getSortedPlaces() {
    const list = state.places.map((p, idx) => ({ p, idx, d: state.dataById[p.id], distKm: getPlaceDistanceKm(p) }));
    const key = state.prefs.sort;
    if (key === "custom") return list.map(x => x.p);

    const metric = (item) => {
      if (key === "dist_asc") return item.distKm != null ? item.distKm : Infinity;
      const d = item.d;
      if (!d) return -Infinity;
      switch (key) {
        case "snodas_desc": return d.snodas?.depthM ?? -1;
        case "om_desc": return d.om?.current?.snowDepthM ?? -1;
        case "reported_desc": return d.resort?.baseMaxIn ?? (d.resort?.baseMinIn ?? -1);
        case "past24_desc": return d.om?.past24Cm ?? -1;
        case "snow48_desc": return d.om?.snow48Cm ?? -1;
        case "snow10_desc": return d.om?.totalSnow10Cm ?? -1;
        case "end_desc": return projectedEndDepthM(d.om, d.snodas) ?? -1;
        case "name": return item.p.name.toLowerCase();
        default: return item.idx;
      }
    };

    list.sort((a, b) => {
      const ma = metric(a), mb = metric(b);
      if (key === "name") return ma.localeCompare(mb);
      if (key === "dist_asc") return ma !== mb ? ma - mb : a.idx - b.idx;
      if (mb !== ma) return mb - ma;
      return a.idx - b.idx;
    });
    return list.map(x => x.p);
  }

  // Mini SVG Spark Bars (10-day snowfall)
  function renderSparkBars(days, width = 220, height = 44) {
    if (!days?.length) return "";
    const vals = days.map(d => snowNumFromCm(d.snowfallCm));
    const max = Math.max(isImp() ? 2 : 5, ...vals);
    const gap = 3;
    const barW = (width - gap * (days.length - 1)) / days.length;
    const bars = days.map((d, i) => {
      const v = vals[i];
      const bh = Math.max(v > 0.05 ? 3 : 1.5, (v / max) * (height - 16));
      const x = i * (barW + gap);
      const y = height - 14 - bh;
      const color = d.rainRisk ? "#f5a623" : v >= (isImp() ? 1.5 : 3.8) ? "#56c596" : v > 0.05 ? "#7ec8f2" : "#253847";
      const spreadTip = (Number.isFinite(d.snowfallMinCm) && Number.isFinite(d.snowfallMaxCm))
        ? ` (range ${snowRangeFromCm(d.snowfallMinCm, d.snowfallMaxCm)})`
        : "";
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${color}"><title>${esc(U.fmtDayShort(d.date))}: ${esc(snowFromCm(d.snowfallCm))}${esc(spreadTip)}${d.rainRisk ? " (rain risk)" : ""}</title></rect>
        <text x="${(x + barW / 2).toFixed(1)}" y="${height - 2}" text-anchor="middle" font-size="10.5" fill="#7f97aa">${esc(U.fmtDayTiny(d.date))}</text>`;
    }).join("");
    return `<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="10-day snowfall bars">${bars}</svg>`;
  }

  function formatSnodasSub(sn) {
    if (!sn) return "~1 km US model";
    if (sn.error) return "Unavailable";
    const parts = [];
    if (sn.sweMm != null) {
      const density = M.classifySnowpackDensity(sn.depthM, sn.sweMm);
      if (density) {
        parts.push(`${Math.round(density.waterPct)}% H₂O · ${density.label}`);
      } else {
        parts.push(`SWE ${precipFromMm(sn.sweMm)}`);
      }
    } else {
      parts.push("~1 km US model");
    }
    if (sn.stale && sn.ts) {
      parts.push(`cached ${U.fmtAge(sn.ts)}`);
    }
    return parts.join(" · ");
  }

  // NWS active winter alert banner across all saved places
  function renderNwsBanner() {
    const el = document.getElementById("nwsAlertBanner");
    if (!el) return;
    const byEvent = new Map();
    state.places.forEach(p => {
      const alerts = state.dataById[p.id]?.nwsAlerts || [];
      alerts.forEach(al => {
        if (!byEvent.has(al.event)) {
          byEvent.set(al.event, { event: al.event, severity: al.severity, places: new Set(), expires: al.expires });
        }
        byEvent.get(al.event).places.add(p.name);
      });
    });
    if (!byEvent.size) {
      el.classList.add("hidden");
      el.innerHTML = "";
      return;
    }
    const items = [...byEvent.values()].map(x => {
      const placeList = [...x.places];
      const where = placeList.length <= 3 ? placeList.join(", ") : `${placeList.slice(0, 3).join(", ")} +${placeList.length - 3}`;
      const exp = x.expires ? ` (until ${new Date(x.expires).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })})` : "";
      return `<span>${weatherGlyphSvg("warning", { size: 14, color: "#f5a623" })} <strong>${esc(x.event)}</strong>: ${esc(where)}${esc(exp)}</span>`;
    });
    el.classList.remove("hidden");
    el.innerHTML = items.join(" &nbsp;·&nbsp; ");
  }

  // Render KPIs
  function renderKpis() {
    const items = state.places.map(p => ({ p, d: state.dataById[p.id] })).filter(x => x.d?.om);
    if (!items.length) return;

    const bestSnodas = items.filter(x => x.d.snodas?.depthM != null).sort((a, b) => b.d.snodas.depthM - a.d.snodas.depthM)[0];
    const bestOM = [...items].sort((a, b) => (b.d.om.current.snowDepthM ?? -1) - (a.d.om.current.snowDepthM ?? -1))[0];
    if (bestSnodas) {
      document.getElementById("kpiDeepVal").textContent = depthFromM(bestSnodas.d.snodas.depthM);
      const staleTag = bestSnodas.d.snodas.stale ? " (stale)" : "";
      document.getElementById("kpiDeepSub").textContent = `${bestSnodas.p.name}${staleTag} · OM: ${depthFromM(bestSnodas.d.om.current.snowDepthM)}`;
    } else {
      document.getElementById("kpiDeepVal").textContent = depthFromM(bestOM.d.om.current.snowDepthM);
      document.getElementById("kpiDeepSub").textContent = `${bestOM.p.name} (Open-Meteo)`;
    }

    const best10 = [...items].sort((a, b) => b.d.om.totalSnow10Cm - a.d.om.totalSnow10Cm)[0];
    document.getElementById("kpiSnowVal").textContent = snowFromCm(best10.d.om.totalSnow10Cm);
    const spread10 = best10.d.om.isEnsemble
      ? ` · Range ${snowRangeFromCm(best10.d.om.totalSnow10MinCm, best10.d.om.totalSnow10MaxCm, 0)}`
      : (best10.d.om.peakDay ? ` · Peak ${U.fmtDayShort(best10.d.om.peakDay.date)}` : "");
    document.getElementById("kpiSnowSub").textContent = `${best10.p.name}${spread10}`;

    const best48 = [...items].sort((a, b) => b.d.om.snow48Cm - a.d.om.snow48Cm)[0];
    document.getElementById("kpi48Val").textContent = snowFromCm(best48.d.om.snow48Cm);
    const spread48 = best48.d.om.isEnsemble
      ? ` · ${snowRangeFromCm(best48.d.om.snow48MinCm, best48.d.om.snow48MaxCm, 1)}`
      : "";
    document.getElementById("kpi48Sub").textContent = `${best48.p.name}${spread48}`;

    const bestEnd = [...items].sort((a, b) => (projectedEndDepthM(b.d.om, b.d.snodas) ?? -1) - (projectedEndDepthM(a.d.om, a.d.snodas) ?? -1))[0];
    document.getElementById("kpiEndVal").textContent = depthFromM(projectedEndDepthM(bestEnd.d.om, bestEnd.d.snodas));
    const meta = MODEL_META[state.prefs.model];
    document.getElementById("kpiEndSub").textContent = `${bestEnd.p.name} (${meta ? meta.shortLabel || meta.label : state.prefs.model})`;
  }

  // Render Cards & Table
  function renderPlaces() {
    const sorted = getSortedPlaces();
    const grid = document.getElementById("cardsGrid");
    const tbody = document.getElementById("compareTbody");

    grid.classList.toggle("hidden", state.prefs.view !== "cards");
    document.getElementById("tableWrap").classList.toggle("hidden", state.prefs.view !== "table");
    document.getElementById("toursWrap").classList.toggle("hidden", state.prefs.view !== "tours");
    document.getElementById("tracksWrap")?.classList.toggle("hidden", state.prefs.view !== "tracks");
    document.getElementById("sortSelect").classList.toggle("hidden", state.prefs.view === "tours" || state.prefs.view === "tracks");

    grid.innerHTML = sorted.map(p => {
      const d = state.dataById[p.id];
      const distKm = getPlaceDistanceKm(p);
      const distTxt = distKm != null ? ` · ${distFromKm(distKm)}` : "";

      if (!d) {
        return `<article class="card loading" data-id="${esc(p.id)}">
          <div class="card-head"><div><div class="card-title">${esc(p.name)}</div><div class="card-sub">${esc(p.note || `${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}`)}${esc(distTxt)}</div></div></div>
          <div class="meta-line">Loading snow depth &amp; 10-day forecast…</div>
        </article>`;
      }
      const om = d.om;
      const sn = d.snodas;
      const rp = d.resort;
      const nwsAlerts = d.nwsAlerts || [];
      const spotIntel = computeSpotIntel(p, d);
      const curIconSvg = wmoIconSvg(om.current.code, { size: 14 });
      const today = om.days[0];
      const badge = om.snow48Cm >= 5.0
        ? `<span class="pill pill-fresh">+${esc(snowFromCm(om.snow48Cm))} / 48h</span>`
        : om.totalSnow10Cm >= 7.5
          ? `<span class="pill pill-snow">${esc(snowFromCm(om.totalSnow10Cm))} / 10d</span>`
          : om.rainRiskDays > 0
            ? `<span class="pill pill-warn">${om.rainRiskDays} rain risk</span>`
            : `<span class="pill pill-muted">${esc(tempFromC(om.current.tempC))} ${curIconSvg}</span>`;

      const nwsChipHtml = nwsAlerts.length
        ? `<span class="pill pill-bad" title="${esc(nwsAlerts[0].headline)}">${weatherGlyphSvg("warning", { size: 11 })} ${esc(nwsAlerts[0].event)}${nwsAlerts.length > 1 ? ` +${nwsAlerts.length - 1}` : ""}</span>`
        : "";

      const slrWindowLabel = om.upcomingQualityWindow === "10d" ? "Next snow" : "New snow (48h)";
      const slrTempNote = Number.isFinite(om.upcomingQualityTempC) ? ` at ${tempFromC(om.upcomingQualityTempC)} avg while snowing` : "";
      const slrChipHtml = (om.upcomingQuality && (om.snow48Cm >= 1.0 || om.totalSnow10Cm >= 3.0))
        ? `<span class="pill ${om.upcomingQuality.tone === "powder" ? "pill-powder" : om.upcomingQuality.tone === "wet" ? "pill-warn" : "pill-muted"}" title="${esc(`Forecasted new-snow quality (snowfall-weighted temp${slrTempNote}). Est. ratio ~${om.upcomingQuality.ratio}:1 vs. Open-Meteo ~7:1 default.${om.snow48Cm >= 1.0 ? ` SLR-adjusted 48h: ${snowFromCm(om.slrSnow48Cm)}.` : ""} Distinct from existing SNODAS base density.`)}" >${esc(slrWindowLabel)} ~${om.upcomingQuality.ratio}:1 ${esc(om.upcomingQuality.label)}</span>`
        : "";
      const surfaceChipHtml = spotIntel?.surface
        ? `<span class="pill ${spotIntel.surface.tone === "good" ? "pill-ok" : spotIntel.surface.tone === "bad" ? "pill-bad" : spotIntel.surface.tone === "warn" ? "pill-warn" : "pill-intel"}" title="${esc(spotIntel.surface.note || "")}">${esc(spotIntel.surface.label)}</span>`
        : "";
      const snodasDeltaTxt = (spotIntel?.snodasHist && Number.isFinite(spotIntel.snodasHist.delta48M))
        ? ` · 48h ${signedDepthFromM(spotIntel.snodasHist.delta48M, 1)}`
        : "";
      const biasCal = spotIntel?.biasCal;
      const biasChipHtml = biasCal?.ready
        ? `<span class="pill pill-intel" title="${esc(`Local field-log calibration vs SNODAS (${biasCal.count} logs)`)}">Cal ${biasCal.pctDiff > 0 ? "+" : ""}${biasCal.pctDiff}%</span>`
        : "";

      let resortHtml = "";
      if (rp) {
        const baseTxt = depthRangeFromIn(rp.baseMinIn, rp.baseMaxIn);
        const ltParts = [];
        if (rp.liftsOpen != null && rp.liftsTotal != null) ltParts.push(`${rp.liftsOpen}/${rp.liftsTotal} lifts`);
        if (rp.trailsOpen != null && rp.trailsTotal != null) ltParts.push(`${rp.trailsOpen}/${rp.trailsTotal} trails`);
        const subParts = [];
        if (rp.past24In != null) subParts.push(`24h: ${depthFromIn(rp.past24In, 0)}`);
        if (rp.seasonIn != null) subParts.push(`Season: ${depthFromIn(rp.seasonIn, 0)}`);
        if (rp.updated) subParts.push(`Upd. ${rp.updated}`);
        if (rp.stale && rp.ts) subParts.push(`cached ${U.fmtAge(rp.ts)}`);
        const closedCls = rp.isOpen ? "" : " is-closed";
        const dotColor = rp.isOpen ? "var(--good)" : "var(--dim)";
        const rightTop = rp.loading ? "Loading…" : rp.error ? "Unavailable" : (rp.statusText || "Official");
        const mainVal = rp.loading ? "…" : rp.error ? "—" : (baseTxt || (rp.isOpen ? "Not posted" : "Pre-season"));
        const noteLine = (!rp.loading && !rp.error && !baseTxt && rp.note)
          ? `<div class="resort-note">${esc(rp.note)}</div>`
          : (subParts.length ? `<div class="resort-note">${esc(subParts.join(" · "))}</div>` : "");
        resortHtml = `
        <div class="resort-box${closedCls}">
          <div class="resort-top">
            <span><i class="dot" style="background:${dotColor}"></i>Reported Base (Official)</span>
            <span>${esc(rightTop)}</span>
          </div>
          <div class="resort-mid">
            <span class="resort-val">${esc(mainVal)}</span>
            <span class="resort-meta">${esc(ltParts.join(" · "))}</span>
          </div>
          ${noteLine}
        </div>`;
      }

      const cams = getWebcams(p);
      const camChipHtml = cams.length
        ? `<a class="cam-chip" href="${esc(cams[0].url)}" target="_blank" rel="noopener" title="${esc(`${cams[0].label}${cams[0].dist ? ` (${cams[0].dist})` : ""}${cams.length > 1 ? ` · +${cams.length - 1} more in details` : ""}`)}" aria-label="Open nearby webcam for ${esc(p.name)}">${CAM_ICON_SVG}<span>${cams.length > 1 ? `Cams (${cams.length})` : "Cam"} ↗</span></a>`
        : "";
      const al = evaluateAlertRule(p, d);
      const alertChipHtml = al.enabled
        ? `<span class="pill ${al.triggered ? "pill-alert" : "pill-alert-idle"}" title="${esc(`Alert: >${depthFromIn(al.rule.minSnow48In, 1)}/48h when base ≥ ${depthFromIn(al.rule.minBaseIn, 1)} (${al.statusText})`)}">${weatherGlyphSvg("bell", { size: 11 })} ${al.triggered ? "Alert Ready" : "Alert On"}</span>`
        : "";

      const snow10Summary = om.isEnsemble
        ? `${snowFromCm(om.totalSnow10Cm)} (${snowRangeFromCm(om.totalSnow10MinCm, om.totalSnow10MaxCm, 0)})`
        : `${snowFromCm(om.totalSnow10Cm)} total · Day 10: ${depthFromM(projectedEndDepthM(om, sn))}`;

      return `<article class="card" data-id="${esc(p.id)}" tabindex="0" role="button" aria-label="Open 10-day forecast for ${esc(p.name)}">
        <div class="card-head">
          <div>
            <div class="card-title">${esc(p.name)}</div>
            <div class="card-sub">${esc(p.note || `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`)} · ${esc(elevFromM(om.elevM))}${esc(distTxt)}</div>
          </div>
          <div class="card-head-right">
            ${badge}
            ${alertChipHtml}
            <div class="card-head-actions">
              <button type="button" class="map-chip" data-show-map="${esc(p.id)}" title="Show ${esc(p.name)} on map" aria-label="Show ${esc(p.name)} on map">${PIN_ICON_SVG}<span>Map</span></button>
              ${camChipHtml}
            </div>
          </div>
        </div>
        ${(nwsChipHtml || slrChipHtml || surfaceChipHtml || biasChipHtml) ? `<div class="card-chips">${nwsChipHtml}${surfaceChipHtml}${slrChipHtml}${biasChipHtml}</div>` : ""}

        <div class="stat-grid">
          <div class="stat-box">
            <div class="lbl"><span class="dot" style="background:var(--snodas)"></span>SNODAS Base</div>
            <div class="val">${esc(depthFromM(sn?.depthM))}</div>
            <div class="sub">${esc(formatSnodasSub(sn))}${esc(snodasDeltaTxt)}</div>
          </div>
          <div class="stat-box">
            <div class="lbl"><span class="dot" style="background:var(--gfs)"></span>Open-Meteo Base</div>
            <div class="val">${esc(depthFromM(om.current.snowDepthM))}</div>
            <div class="sub">24h new: ${esc(snowFromCm(om.past24Cm))}${om.upcomingQuality && om.snow48Cm >= 1 ? ` · SLR 48h ~${esc(snowFromCm(om.slrSnow48Cm))}` : ""}</div>
          </div>
        </div>
        ${resortHtml}

        <div class="spark-wrap">
          <div class="spark-head">
            <span>${om.isEnsemble ? "10d Ensemble (Median)" : "10-Day Snowfall Forecast"}</span>
            <strong>${esc(snow10Summary)}</strong>
          </div>
          ${renderSparkBars(om.days, 280, 44)}
        </div>

        <div class="card-foot">
          <span>${wmoIconSvg(om.current.code, { size: 15 })} ${esc(tempFromC(om.current.tempC))} · Wind ${esc(windFromKmh(om.current.windKmh))} ${esc(U.compass(om.current.windDir))} (g ${esc(windFromKmh(om.current.gustKmh))})</span>
          <span>${today?.sunrise ? `${esc(U.fmtTime(today.sunrise))}–${esc(U.fmtTime(today.sunset))}` : ""}</span>
        </div>
      </article>`;
    }).join("");

    tbody.innerHTML = sorted.map(p => {
      const d = state.dataById[p.id];
      const distKm = getPlaceDistanceKm(p);
      const distCell = distKm != null ? esc(distFromKm(distKm)) : `<span class="meta-line">—</span>`;
      if (!d) return `<tr><td><strong>${esc(p.name)}</strong></td><td class="num">${distCell}</td><td colspan="10" class="meta-line">Loading…</td></tr>`;
      const om = d.om;
      const sn = d.snodas;
      const rp = d.resort;
      const rpBase = rp ? depthRangeFromIn(rp.baseMinIn, rp.baseMaxIn) : null;
      const rpCell = !rp
        ? `<span class="meta-line">—</span>`
        : rp.loading
          ? `<span class="meta-line">…</span>`
          : rpBase
            ? `<strong style="color:var(--good);">${esc(rpBase)}</strong>`
            : `<span class="meta-line">${rp.error ? "N/A" : (rp.isOpen ? "—" : "Closed")}</span>`;
      const peakText = om.peakDay && om.peakDay.snowfallCm > 0.1
        ? `${U.fmtDayShort(om.peakDay.date)} (${snowFromCm(om.peakDay.snowfallCm)})`
        : "—";
      const nwsTag = d.nwsAlerts?.length ? ` <span class="pill pill-bad" title="${esc(d.nwsAlerts[0].event)}">${weatherGlyphSvg("warning", { size: 11 })}</span>` : "";
      const snow10Txt = om.isEnsemble
        ? `${snowFromCm(om.totalSnow10Cm)} <span class="meta-line">(${snowRangeFromCm(om.totalSnow10MinCm, om.totalSnow10MaxCm, 0)})</span>`
        : esc(snowFromCm(om.totalSnow10Cm));
      return `<tr data-id="${esc(p.id)}">
        <td><div class="table-loc-cell"><button type="button" class="table-map-btn" data-show-map="${esc(p.id)}" title="Show ${esc(p.name)} on map" aria-label="Show ${esc(p.name)} on map">${PIN_ICON_SVG}</button><div><strong>${esc(p.name)}</strong>${nwsTag}<div class="meta-line">${esc(elevFromM(om.elevM))}</div></div></div></td>
        <td class="num">${distCell}</td>
        <td class="num"><strong>${esc(depthFromM(sn?.depthM))}</strong>${sn?.stale ? ` <span class="meta-line">*</span>` : ""}</td>
        <td class="num">${esc(depthFromM(om.current.snowDepthM))}</td>
        <td class="num">${rpCell}</td>
        <td class="num">${esc(snowFromCm(om.past24Cm))}</td>
        <td class="num">${esc(snowFromCm(om.snow48Cm))}</td>
        <td class="num" style="color:var(--accent); font-weight:600;">${snow10Txt}</td>
        <td class="num"><strong>${esc(depthFromM(projectedEndDepthM(om, sn)))}</strong></td>
        <td class="num">${esc(peakText)}</td>
        <td class="num">${om.rainRiskDays > 0 ? `<span class="pill pill-warn">${om.rainRiskDays}d</span>` : `<span class="meta-line">0d</span>`}</td>
        <td style="width:150px;">${renderSparkBars(om.days, 140, 34)}</td>
      </tr>`;
    }).join("");

    grid.querySelectorAll(".cam-chip").forEach(link => {
      link.addEventListener("click", e => e.stopPropagation());
      link.addEventListener("keydown", e => e.stopPropagation());
    });
    grid.querySelectorAll("[data-show-map]").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        showSiteOnMap(btn.dataset.showMap);
      });
      btn.addEventListener("keydown", e => e.stopPropagation());
    });
    grid.querySelectorAll(".card").forEach(card => {
      const open = () => openDetail(card.dataset.id);
      card.addEventListener("click", open);
      card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    });
    tbody.querySelectorAll("[data-show-map]").forEach(btn => {
      btn.addEventListener("click", e => {
        e.stopPropagation();
        showSiteOnMap(btn.dataset.showMap);
      });
      btn.addEventListener("keydown", e => e.stopPropagation());
    });
    tbody.querySelectorAll("tr[data-id]").forEach(tr => {
      tr.addEventListener("click", () => openDetail(tr.dataset.id));
    });
  }

  // Detail SVG chart — UNIFIED Y-axis scale for snowfall & projected base
  // Supports optional { tourProj, route } to overlay aspect-adjusted & unadjusted bases in one plot.
  function renderSnowAndBaseChart(om, snodas, opts = {}) {
    const days = om?.days || [];
    if (!days.length) return "";
    const { tourProj = null, route = null } = opts && typeof opts === "object" ? opts : {};
    const hasTourProj = Boolean(tourProj && tourProj.hasForecast && Array.isArray(tourProj.days) && tourProj.days.length > 0);
    const W = 820, H = 260;
    const pad = { top: 26, right: 24, bottom: 38, left: 60 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;

    const snowVals = days.map(d => snowNumFromCm(d.snowfallCm));
    const snowMaxVals = days.map(d => Number.isFinite(d.snowfallMaxCm) ? snowNumFromCm(d.snowfallMaxCm) : 0);
    const hasSnodasAnchor = Number.isFinite(snodas?.depthM);
    const depthMs = days.map(d => projectedDayDepthM(d, snodas));
    const depthVals = depthMs.map(v => depthNumFromM(v));
    const depthMinVals = days.map(d => {
      const m = M.resolveProjectedBaseM(snodas?.depthM, d.deltaFromStartMinM, d.endDepthMinM);
      return Number.isFinite(m) ? depthNumFromM(m) : null;
    });
    const depthMaxVals = days.map(d => {
      const m = M.resolveProjectedBaseM(snodas?.depthM, d.deltaFromStartMaxM, d.endDepthMaxM);
      return Number.isFinite(m) ? depthNumFromM(m) : null;
    });
    const snVal = depthNumFromM(snodas?.depthM);

    const tourRawVals = hasTourProj ? days.map((_, i) => depthNumFromM(tourProj.days[i]?.rawBaseM)) : [];
    const tourAdjVals = hasTourProj ? days.map((_, i) => depthNumFromM(tourProj.days[i]?.adjBaseM)) : [];
    const tourStartRaw = hasTourProj ? depthNumFromM(tourProj.rawStartM) : null;
    const tourStartAdj = hasTourProj ? depthNumFromM(tourProj.adjStartM) : null;

    // Unified scale across daily snowfall, projected base, ensemble envelope, and optional tour projection
    const unifiedMax = Math.max(
      isImp() ? 6 : 15,
      ...snowVals,
      ...snowMaxVals,
      ...depthVals.filter(v => v != null),
      ...depthMaxVals.filter(v => v != null),
      ...tourRawVals.filter(v => v != null),
      ...tourAdjVals.filter(v => v != null),
      tourStartRaw ?? 0,
      tourStartAdj ?? 0,
      snVal ?? 0
    ) * 1.15;

    const yOf = (val) => pad.top + ih - (Math.max(0, val) / unifiedMax) * ih;
    const slotW = iw / days.length;
    const barW = Math.max(14, slotW * 0.56);

    // Horizontal grid lines (single unified left axis)
    let gridSvg = "";
    for (let t = 0; t <= 4; t++) {
      const frac = t / 4;
      const y = pad.top + ih - frac * ih;
      const lbl = (unifiedMax * frac).toFixed(unifiedMax < 8 ? 1 : 0);
      gridSvg += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="#1e2e3b" stroke-width="1"/>
        <text x="${pad.left - 9}" y="${(y + 4.5).toFixed(1)}" text-anchor="end" font-size="12.5" fill="#98aec0">${lbl}</text>`;
    }

    // Optional ensemble min–max shaded band for projected base depth
    let bandSvg = "";
    if (om.isEnsemble) {
      const bandPts = days.map((d, i) => {
        if (depthMinVals[i] == null || depthMaxVals[i] == null) return null;
        return { x: pad.left + i * slotW + slotW / 2, yLo: yOf(depthMinVals[i]), yHi: yOf(depthMaxVals[i]) };
      }).filter(Boolean);
      if (bandPts.length >= 2) {
        const top = bandPts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.yHi.toFixed(1)}`).join(" ");
        const bot = [...bandPts].reverse().map(pt => `L${pt.x.toFixed(1)},${pt.yLo.toFixed(1)}`).join(" ");
        bandSvg = `<path d="${top} ${bot} Z" fill="#4de0b2" fill-opacity="0.14" stroke="none"/>`;
      }
    }

    // Daily snowfall bars + optional ensemble whisker
    const bars = days.map((d, i) => {
      const v = snowVals[i];
      const bh = Math.max(0, (v / unifiedMax) * ih);
      const x = pad.left + i * slotW + (slotW - barW) / 2;
      const cx = x + barW / 2;
      const y = pad.top + ih - bh;
      const fill = d.rainRisk ? "#f5a623" : "#7ec8f2";
      const valLabel = v >= (isImp() ? 0.15 : 0.35)
        ? `<text x="${cx.toFixed(1)}" y="${Math.max(pad.top + 12, y - 6).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="600" fill="${fill}">${v.toFixed(1)}</text>`
        : "";
      let whisker = "";
      if (om.isEnsemble && Number.isFinite(d.snowfallMinCm) && Number.isFinite(d.snowfallMaxCm) && d.snowfallMaxCm > d.snowfallMinCm + 0.1) {
        const wLo = yOf(snowNumFromCm(d.snowfallMinCm));
        const wHi = yOf(snowNumFromCm(d.snowfallMaxCm));
        whisker = `<line x1="${cx.toFixed(1)}" y1="${wHi.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${wLo.toFixed(1)}" stroke="#e8f1f8" stroke-width="1.4" opacity="0.65"/>`;
      }
      const rangeTitle = (Number.isFinite(d.snowfallMinCm) && Number.isFinite(d.snowfallMaxCm))
        ? ` (range ${snowRangeFromCm(d.snowfallMinCm, d.snowfallMaxCm)})`
        : "";
      const tipBase = hasTourProj && Number.isFinite(tourAdjVals[i])
        ? `Adj. base ${tourAdjVals[i].toFixed(1)} ${depthUnit()}`
        : `End base ${depthFromM(depthMs[i])}`;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${fill}" fill-opacity="0.86"><title>${esc(U.fmtDayShort(d.date))}: ${esc(snowFromCm(d.snowfallCm))} snow${esc(rangeTitle)} · ${esc(tipBase)}${d.rainRisk ? " · Rain risk" : ""}</title></rect>
        ${whisker}
        ${valLabel}
        <text x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="12.5" fill="#98aec0">${esc(U.fmtDayShort(d.date))}</text>`;
    }).join("");

    // Base depth line(s)
    let baseLinesSvg = "";
    if (hasTourProj) {
      const adjTone = tourProj.aspect?.tone === "good" ? "#4de0b2" : (tourProj.aspect?.tone === "warn" ? "#f5a623" : "#4baae2");
      const rawPts = days.map((d, i) => {
        const rv = tourRawVals[i];
        if (rv == null) return null;
        return { x: pad.left + i * slotW + slotW / 2, y: yOf(rv), rv, date: d.date };
      }).filter(Boolean);
      const adjPts = days.map((d, i) => {
        const av = tourAdjVals[i];
        if (av == null) return null;
        return { x: pad.left + i * slotW + slotW / 2, y: yOf(av), av, rv: tourRawVals[i], date: d.date, pd: tourProj.days[i] };
      }).filter(Boolean);

      const rawPath = rawPts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
      const adjPath = adjPts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
      const areaPts = adjPts.length >= 2
        ? [
            `${adjPts[0].x.toFixed(1)},${(pad.top + ih).toFixed(1)}`,
            ...adjPts.map(pt => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`),
            `${adjPts[adjPts.length - 1].x.toFixed(1)},${(pad.top + ih).toFixed(1)}`
          ].join(" ")
        : "";
      const dots = adjPts.map(pt => {
        const pd = pt.pd;
        let col = adjTone;
        if (pd?.rainRisk) col = "#ef6f6c";
        else if (pd && pd.snowfallCm >= 1) col = "#7ec8f2";
        const deltaTxt = pd ? ` · ${signedDepthFromM(pd.adjDeltaM, 1)}` : "";
        const rawTxt = pt.rv != null ? ` (unadj. ${pt.rv.toFixed(1)} ${depthUnit()})` : "";
        return `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.2" fill="${col}" stroke="var(--bg)" stroke-width="1.4"><title>${esc(U.fmtDayShort(pt.date))}: aspect-adj. ${pt.av.toFixed(1)} ${depthUnit()}${esc(rawTxt)}${esc(deltaTxt)}${pd?.rainRisk ? " · rain risk" : ""}</title></circle>`;
      }).join("");

      baseLinesSvg = `
        ${areaPts ? `<polygon points="${areaPts}" fill="${adjTone}" fill-opacity="0.10"/>` : ""}
        ${rawPath ? `<path d="${rawPath}" fill="none" stroke="var(--muted)" stroke-width="1.8" stroke-dasharray="6 4" opacity="0.88"/>` : ""}
        ${adjPath ? `<path d="${adjPath}" fill="none" stroke="${adjTone}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>` : ""}
        ${dots}`;
    } else {
      const pts = days.map((d, i) => {
        const dv = depthVals[i];
        if (dv == null) return null;
        const rawTip = Number.isFinite(d.rawEndDepthM) ? ` (raw OM: ${depthFromM(d.rawEndDepthM)})` : "";
        return { x: pad.left + i * slotW + slotW / 2, y: yOf(dv), dv, date: d.date, rawTip };
      }).filter(Boolean);

      const linePath = pts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
      const dots = pts.map(pt => `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="var(--bg)" stroke="var(--snodas)" stroke-width="2.2"><title>${esc(U.fmtDayShort(pt.date))} projected base: ${pt.dv.toFixed(1)} ${depthUnit()}${esc(pt.rawTip)}</title></circle>`).join("");
      baseLinesSvg = `${linePath ? `<path d="${linePath}" fill="none" stroke="#4de0b2" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>` : ""}${dots}`;
    }

    // SNODAS baseline dashed line
    let snLine = "";
    if (snVal != null) {
      const sy = yOf(snVal);
      snLine = `<line x1="${pad.left}" y1="${sy.toFixed(1)}" x2="${W - pad.right}" y2="${sy.toFixed(1)}" stroke="#4de0b2" stroke-width="1.4" stroke-dasharray="4 4" opacity="0.78"/>
        <text x="${pad.left + 6}" y="${Math.max(pad.top + 13, sy - 5).toFixed(1)}" font-size="12.5" fill="#4de0b2">SNODAS today: ${snVal.toFixed(1)} ${depthUnit()}${snodas?.stale ? " (stale)" : ""}</text>`;
    }

    const modeNote = [hasTourProj ? "aspect-adjusted" : "", hasSnodasAnchor ? "SNODAS-anchored" : "OM base", (om.seamCount || 0) > 0 ? "seam-filtered" : ""].filter(Boolean).join(" · ");
    const ariaName = route?.name ? ` for ${route.name}` : "";
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="10-day snowfall and projected base chart${esc(ariaName)} (unified scale, ${esc(modeNote)})">
      ${gridSvg}
      ${bandSvg}
      ${snLine}
      ${bars}
      ${baseLinesSvg}
      <text x="${pad.left}" y="${pad.top - 9}" text-anchor="start" font-size="12.5" fill="#98aec0">${depthUnit()} (shared)</text>
    </svg>`;
  }

  function renderFreezeChart(om) {
    const days = om.days;
    if (!days.length || om.elevM == null) return `<div class="meta-line">Elevation data unavailable for freezing-level chart.</div>`;
    const W = 820, H = 170;
    const pad = { top: 24, right: 24, bottom: 34, left: 68 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;

    const elev = elevNumFromM(om.elevM);
    const avgs = days.map(d => elevNumFromM(d.avgFreezeM));
    const allVals = [elev, ...avgs.filter(v => v != null)];
    const minV = Math.max(0, Math.min(...allVals) - (isImp() ? 500 : 150));
    const maxV = Math.max(...allVals) + (isImp() ? 700 : 200);
    const range = Math.max(100, maxV - minV);
    const yOf = v => pad.top + ih - ((v - minV) / range) * ih;
    const slotW = iw / days.length;

    const ey = yOf(elev);
    const pts = days.map((d, i) => avgs[i] == null ? null : ({ x: pad.left + i * slotW + slotW / 2, y: yOf(avgs[i]), v: avgs[i], date: d.date })).filter(Boolean);
    const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const dots = pts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${p.v > elev ? "#f5a623" : "#7ec8f2"}"><title>${esc(U.fmtDayShort(p.date))}: avg freeze ${Math.round(p.v).toLocaleString()} ${elevUnit()}</title></circle>`).join("");
    const xLbls = days.map((d, i) => `<text x="${(pad.left + i * slotW + slotW / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="12.5" fill="#98aec0">${esc(U.fmtDayShort(d.date))}</text>`).join("");

    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="10-day freezing level vs spot elevation">
      <line x1="${pad.left}" y1="${pad.top}" x2="${W - pad.right}" y2="${pad.top}" stroke="#1e2e3b"/>
      <line x1="${pad.left}" y1="${pad.top + ih}" x2="${W - pad.right}" y2="${pad.top + ih}" stroke="#1e2e3b"/>
      <text x="${pad.left - 9}" y="${pad.top + 4.5}" text-anchor="end" font-size="12.5" fill="#98aec0">${Math.round(maxV).toLocaleString()}</text>
      <text x="${pad.left - 9}" y="${pad.top + ih + 4.5}" text-anchor="end" font-size="12.5" fill="#98aec0">${Math.round(minV).toLocaleString()}</text>
      <text x="${pad.left}" y="${pad.top - 8}" text-anchor="start" font-size="12.5" fill="#98aec0">${elevUnit()}</text>
      <line x1="${pad.left}" y1="${ey.toFixed(1)}" x2="${W - pad.right}" y2="${ey.toFixed(1)}" stroke="#56c596" stroke-width="1.6" stroke-dasharray="5 4"/>
      <text x="${W - pad.right - 4}" y="${Math.max(pad.top + 13, ey - 6).toFixed(1)}" text-anchor="end" font-size="12.5" fill="#56c596">Spot elev: ${Math.round(elev).toLocaleString()} ${elevUnit()}</text>
      <path d="${path}" fill="none" stroke="#b9a4ff" stroke-width="2.4" stroke-linejoin="round"/>
      ${dots}
      ${xLbls}
    </svg>`;
  }

  // Background scroll lock for dedicated full-screen detail pages
  let savedDetailScrollY = null;

  function isDetailPageOpen() {
    return document.getElementById("detailBackdrop").classList.contains("open")
      || document.getElementById("tourDetailBackdrop").classList.contains("open");
  }

  function syncDetailScrollLock() {
    const shouldLock = isDetailPageOpen();
    if (shouldLock && savedDetailScrollY === null) {
      savedDetailScrollY = window.scrollY || window.pageYOffset || document.documentElement.scrollTop || 0;
      document.body.style.top = `-${savedDetailScrollY}px`;
      document.documentElement.classList.add("detail-scroll-locked");
      document.body.classList.add("detail-page-open");
    } else if (!shouldLock && savedDetailScrollY !== null) {
      const restoreY = savedDetailScrollY;
      savedDetailScrollY = null;
      document.body.classList.remove("detail-page-open");
      document.documentElement.classList.remove("detail-scroll-locked");
      document.body.style.top = "";
      window.scrollTo(0, restoreY);
    }
  }

  function renderDayHourlyPanel(day, om) {
    const hrs = Array.isArray(day?.hourly) ? day.hourly : [];
    const dayLabel = U.fmtDayShort(day.date);
    if (!hrs.length) {
      return `<div class="day-hourly-panel">
        <div class="day-hourly-head">
          <span class="day-hourly-title">${esc(dayLabel)} — Hourly Forecast</span>
          <button type="button" class="btn btn-sm" data-close-day-hourly="1" aria-label="Close hourly forecast">Close</button>
        </div>
        <div class="meta-line">Hourly breakdown unavailable for this cached forecast. Tap Refresh to load full hourly wind &amp; temp data.</div>
      </div>`;
    }
    const peakWind = hrs.reduce((m, h) => (Number.isFinite(h.windKmh) && h.windKmh > m ? h.windKmh : m), -1);
    const peakGust = hrs.reduce((m, h) => (Number.isFinite(h.gustKmh) && h.gustKmh > m ? h.gustKmh : m), -1);
    const hasWindData = hrs.some(h => Number.isFinite(h.windKmh) || Number.isFinite(h.gustKmh) || Number.isFinite(h.windDirDeg));
    const windSummary = peakWind >= 0
      ? `Peak wind ${windFromKmh(peakWind)}${peakGust >= 0 ? ` (g ${windFromKmh(peakGust)})` : ""}`
      : "";
    const summaryParts = [
      `${tempFromC(day.tMinC)} / ${tempFromC(day.tMaxC)}`,
      windSummary,
      day.snowfallCm > 0.05 ? `Snow ${snowFromCm(day.snowfallCm)}` : ""
    ].filter(Boolean);

    const cells = hrs.map(h => {
      const isRain = (h.rainMm != null ? h.rainMm > 0.2 : (h.precipMm > 0.2 && h.snowfallCm < 0.05 && (h.tempC ?? 0) > 1));
      const isSnow = h.snowfallCm >= 0.05;
      const flWarm = om.elevM != null && h.freezeM != null && h.freezeM > om.elevM + 100;
      const gusty = Number.isFinite(h.gustKmh) && h.gustKmh >= 40;
      const hasDir = Number.isFinite(h.windDirDeg);
      const dirLbl = hasDir ? U.compass(h.windDirDeg) : "—";
      const dirTitle = hasDir ? `Wind from ${dirLbl} (${Math.round(h.windDirDeg)}°)` : "Wind direction unavailable";
      const arrowSvg = hasDir && typeof M.windDirArrowSvg === "function"
        ? M.windDirArrowSvg(h.windDirDeg, { size: 12, color: gusty ? "#f5a623" : "#7ec8f2" })
        : "";
      const windTxt = Number.isFinite(h.windKmh) ? windFromKmh(h.windKmh) : "—";
      const gustTxt = Number.isFinite(h.gustKmh) ? `g ${windFromKmh(h.gustKmh)}` : "—";
      const snowTxt = isSnow ? snowFromCm(h.snowfallCm, 1) : "";
      const rainTxt = isRain ? precipFromMm(h.rainMm ?? h.precipMm) : "";
      const probTxt = !isSnow && !isRain && h.precipProb != null && h.precipProb >= 20 ? `${h.precipProb}%` : "";
      const flTxt = h.freezeM != null ? `${Math.round(elevNumFromM(h.freezeM)).toLocaleString()}${elevUnit()}` : "—";
      return `<div class="day-hour-cell${isSnow ? " is-snow" : isRain ? " is-rain" : ""}" title="${esc(`${h.time} · ${tempFromC(h.tempC)} · Wind ${windTxt} ${gustTxt} ${dirLbl} · Freeze ${elevFromM(h.freezeM)}`)}">
        <div class="hour-time">${esc(U.fmtHourShort(h.time))}</div>
        <div class="hour-icon">${wmoIconSvg(h.code ?? day.code ?? 0, { size: 17 })}</div>
        <div class="day-hour-temp">${esc(tempFromC(h.tempC))}</div>
        <div class="day-hour-wind">${esc(windTxt)}</div>
        <div class="day-hour-gust${gusty ? " is-gusty" : ""}">${esc(gustTxt)}</div>
        <div class="day-hour-dir" title="${esc(dirTitle)}">${arrowSvg}<span>${esc(dirLbl)}</span></div>
        ${snowTxt ? `<div class="hour-snow">${esc(snowTxt)}</div>` : rainTxt ? `<div class="hour-rain">${weatherGlyphSvg("droplet", { size: 10 })}${esc(rainTxt)}</div>` : `<div class="hour-fl">${esc(probTxt || "—")}</div>`}
        <div class="hour-fl${flWarm ? " is-warm" : ""}">${esc(flTxt)}</div>
      </div>`;
    }).join("");

    return `<div class="day-hourly-panel">
      <div class="day-hourly-head">
        <div>
          <span class="day-hourly-title">${esc(dayLabel)} — Hourly Forecast</span>
          <span class="day-hourly-summary"> · ${esc(summaryParts.join(" · "))}</span>
        </div>
        <button type="button" class="btn btn-sm" data-close-day-hourly="1" aria-label="Close hourly forecast">Close</button>
      </div>
      ${!hasWindData ? `<div class="meta-line">Hourly wind data missing from cached forecast — tap Refresh to fetch wind speed, gusts &amp; direction.</div>` : ""}
      <div class="day-hourly-scroll">${cells}</div>
    </div>`;
  }

  function bindDayHourlyInteractions(body, key, onRerender = null) {
    const rerender = typeof onRerender === "function" ? onRerender : () => openDetail(key, true);
    const toggleDay = (date) => {
      if (state.expandedForecastDay.placeId === key && state.expandedForecastDay.date === date) {
        state.expandedForecastDay = { placeId: null, date: null };
      } else {
        state.expandedForecastDay = { placeId: key, date };
      }
      rerender();
    };
    body.querySelectorAll("tr.day-row[data-day-date]").forEach(row => {
      row.addEventListener("click", () => toggleDay(row.dataset.dayDate));
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleDay(row.dataset.dayDate);
        }
      });
    });
    body.querySelectorAll("[data-close-day-hourly]").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        state.expandedForecastDay = { placeId: null, date: null };
        rerender();
      });
    });
  }

  function renderNwsDetailPanelHtml(nwsAlerts) {
    if (!Array.isArray(nwsAlerts) || !nwsAlerts.length) return "";
    return `<div class="nws-detail-panel">
      <div class="chart-title" style="margin-bottom:0;">
        <h3 style="color:var(--md-on-error-container);">${weatherGlyphSvg("warning", { size: 15, color: "var(--md-on-error-container)" })} Active NWS Winter Alerts (${nwsAlerts.length})</h3>
        <span class="pill pill-bad">${esc(nwsAlerts[0].severity)}</span>
      </div>
      ${nwsAlerts.map(al => `
        <div class="nws-detail-item">
          <div style="font-weight:600; color:var(--md-on-error-container);">${esc(al.event)}${al.expires ? ` <span class="meta-line" style="color:var(--md-on-error-container); opacity:0.85;">· Expires ${esc(new Date(al.expires).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</span>` : ""}</div>
          <div class="meta-line" style="color:var(--md-on-error-container);">${esc(al.headline)}</div>
          ${al.description ? `<div class="nws-detail-desc">${esc(al.description)}</div>` : ""}
        </div>`).join("")}
    </div>`;
  }

  function renderResortDetailPanelHtml(rp) {
    if (!rp) return "";
    const baseTxt = depthRangeFromIn(rp.baseMinIn, rp.baseMaxIn) || (rp.isOpen ? "Not posted" : "Pre-season");
    const liftsTxt = rp.liftsOpen != null && rp.liftsTotal != null ? `${rp.liftsOpen} / ${rp.liftsTotal}` : "—";
    const trailsTxt = rp.trailsOpen != null && rp.trailsTotal != null ? `${rp.trailsOpen} / ${rp.trailsTotal}` : "—";
    const snowTxt = rp.past24In != null ? depthFromIn(rp.past24In, 0) : (rp.seasonIn != null ? depthFromIn(rp.seasonIn, 0) : "—");
    const snowLbl = rp.past24In != null ? "Past 24h" : "Season Total";
    const closedCls = rp.isOpen ? "" : " is-closed";
    const badgeCls = rp.isOpen ? "pill-fresh" : "pill-muted";
    return `
      <div class="resort-panel${closedCls}">
        <div class="chart-title" style="margin-bottom:0;">
          <h3>Official Resort Snow Report</h3>
          <span class="pill ${badgeCls}">${esc(rp.loading ? "Loading…" : rp.error ? "Unavailable" : (rp.statusText || "Official"))}</span>
        </div>
        <div class="resort-panel-stats">
          <div class="resort-panel-stat"><div class="lbl">Reported Base</div><div class="val">${esc(rp.loading ? "…" : rp.error ? "—" : baseTxt)}</div></div>
          <div class="resort-panel-stat"><div class="lbl">Lifts Open</div><div class="val">${esc(liftsTxt)}</div></div>
          <div class="resort-panel-stat"><div class="lbl">Trails Open</div><div class="val">${esc(trailsTxt)}</div></div>
          <div class="resort-panel-stat"><div class="lbl">${esc(snowLbl)}</div><div class="val">${esc(snowTxt)}</div></div>
        </div>
        ${rp.note ? `<div class="meta-line" style="color:var(--text);">${esc(rp.note)}</div>` : ""}
        ${(rp.updated || rp.seasonIn != null) ? `<div class="meta-line">${esc([rp.seasonIn != null && rp.past24In != null ? `Season total: ${depthFromIn(rp.seasonIn, 0)}` : "", rp.updated ? `Last updated: ${rp.updated}` : ""].filter(Boolean).join(" · "))}</div>` : ""}
      </div>`;
  }

  function renderWebcamsPanelHtml(cams) {
    if (!Array.isArray(cams) || !cams.length) return "";
    return `<div class="cam-panel">
      <div class="cam-panel-head">${CAM_ICON_SVG}<span>Nearby Webcams</span></div>
      <div class="cam-list">
        ${cams.map(c => `<a class="cam-btn" href="${esc(c.url)}" target="_blank" rel="noopener"><span>${esc(c.label)}</span>${c.dist ? `<span class="cam-dist">${esc(c.dist)}</span>` : ""}<span>↗</span></a>`).join("")}
      </div>
    </div>`;
  }

  function renderDayForecastTableHtml(om, sn, expandedDate) {
    if (!om?.days?.length) return "";
    const chevronSvg = `<svg class="day-chevron" width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5"/></svg>`;
    const daysRows = om.days.map(day => {
      const [wText] = wmoInfo(day.code);
      const isExpanded = expandedDate === day.date;
      const flText = day.avgFreezeM != null ? elevFromM(day.avgFreezeM) : "—";
      const flWarn = om.elevM != null && day.avgFreezeM != null && day.avgFreezeM > om.elevM + 100;
      const spreadTxt = (Number.isFinite(day.snowfallMinCm) && Number.isFinite(day.snowfallMaxCm))
        ? `<div class="meta-line">${esc(snowRangeFromCm(day.snowfallMinCm, day.snowfallMaxCm, 1))}</div>`
        : "";
      const slrTxt = day.snowfallCm > 0.05
        ? `<span title="${esc(`Temp-adjusted ~${day.slrRatio}:1: ${snowFromCm(day.slrSnowCm)} (${day.snowQuality})`)}">${day.slrRatio}:1 <span class="meta-line">${esc(snowFromCm(day.slrSnowCm, 1))}</span></span>`
        : `<span class="meta-line">—</span>`;
      const totalMembers = Array.isArray(om.ensembleModels) ? om.ensembleModels.length : 0;
      const memberTag = (om.isEnsemble && totalMembers > 0 && Number.isFinite(day.endDepthMemberCount) && day.endDepthMemberCount < totalMembers)
        ? ` <span class="meta-line" title="${esc(`Only ${day.endDepthMemberCount} of ${totalMembers} ensemble models report snow depth on this day`)}">(${day.endDepthMemberCount}/${totalMembers})</span>`
        : "";
      const rowHtml = `<tr class="day-row${isExpanded ? " is-expanded" : ""}" data-day-date="${esc(day.date)}" tabindex="0" role="button" aria-expanded="${isExpanded}" aria-label="${esc(`${U.fmtDayShort(day.date)} hourly forecast`)}">
        <td><span class="day-cell-inner">${chevronSvg}<strong>${esc(U.fmtDayShort(day.date))}</strong></span></td>
        <td>${wmoIconSvg(day.code, { size: 15 })} ${esc(wText)}</td>
        <td class="num">${esc(tempFromC(day.tMinC))} / ${esc(tempFromC(day.tMaxC))}</td>
        <td class="num" style="color:${day.rainRisk ? "var(--warn)" : day.snowfallCm > 0.25 ? "var(--accent)" : "var(--muted)"}; font-weight:600;">${esc(snowFromCm(day.snowfallCm))}${spreadTxt}</td>
        <td class="num">${slrTxt}</td>
        <td class="num" title="${esc(Number.isFinite(day.rawEndDepthM) ? `Raw OM depth: ${depthFromM(day.rawEndDepthM)}` : "")}">${esc(depthFromM(projectedDayDepthM(day, sn)))}${memberTag}</td>
        <td class="num">${esc(precipFromMm(day.precipMm))}${day.precipProb != null ? ` <span class="meta-line">${day.precipProb}%</span>` : ""}</td>
        <td class="num">${esc(windFromKmh(day.windMaxKmh))} <span class="meta-line">g ${esc(windFromKmh(day.gustMaxKmh))}</span></td>
        <td class="num" style="color:${flWarn ? "var(--warn)" : "var(--good)"};">${esc(flText)}</td>
        <td>${day.rainRisk ? `<span class="pill pill-warn">Rain risk</span>` : `<span class="meta-line">OK</span>`}</td>
      </tr>`;
      return isExpanded
        ? `${rowHtml}<tr class="day-hourly-row"><td colspan="10">${renderDayHourlyPanel(day, om)}</td></tr>`
        : rowHtml;
    }).join("");
    return `<div class="day-table-section">
      <div class="day-table-hint">Tap a day for hourly temp &amp; wind.</div>
      <div class="day-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Day</th>
              <th>Sky</th>
              <th class="num">Low / High</th>
              <th class="num">Snow (OM)</th>
              <th class="num">SLR Est.</th>
              <th class="num">End Base</th>
              <th class="num">Precip</th>
              <th class="num">Wind</th>
              <th class="num">Freeze Lvl</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>${daysRows}</tbody>
        </table>
      </div>
    </div>`;
  }

  // Open Detail Page
  async function openDetail(id, preserveScroll = false) {
    const place = state.places.find(p => p.id === id);
    const d = state.dataById[id];
    if (!place || !d) return;

    const backdrop = document.getElementById("detailBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    const prevDetailId = state.openDetailId;
    state.openDetailId = id;
    const om = d.om;
    const sn = d.snodas;
    const rp = d.resort;
    const nwsAlerts = d.nwsAlerts || [];
    const body = document.getElementById("detailBody");
    const distKm = getPlaceDistanceKm(place);
    const distSuffix = distKm != null ? ` · ${distFromKm(distKm)} away` : "";

    document.getElementById("detailTitle").textContent = place.name;
    document.getElementById("detailSubtitle").textContent = `${place.note ? place.note + " · " : ""}${place.lat.toFixed(4)}, ${place.lon.toFixed(4)} · ${elevFromM(om.elevM)}${distSuffix} · Model: ${MODEL_META[d.model]?.label || d.model}`;

    const expandedDate = state.expandedForecastDay.placeId === id ? state.expandedForecastDay.date : null;
    const spotWxUrl = `https://spotwx.com/products/grib_index.php?model=hrrr&lat=${place.lat.toFixed(4)}&lon=${place.lon.toFixed(4)}&tz=America/New_York`;
    const gmapsUrl = `https://www.google.com/maps?q=${place.lat.toFixed(5)},${place.lon.toFixed(5)}`;
    const nohrscUrl = `https://www.nohrsc.noaa.gov/interactive/html/map.html?var=ssm_depth&point=${place.lat.toFixed(4)},${place.lon.toFixed(4)}`;

    const nwsDetailHtml = renderNwsDetailPanelHtml(nwsAlerts);
    const resortDetailHtml = renderResortDetailPanelHtml(rp);
    const resortLinkHtml = (rp && rp.sourceUrl)
      ? `<a class="btn btn-sm" href="${esc(rp.sourceUrl)}" target="_blank" rel="noopener">Official Snow Report ↗</a>`
      : "";
    const camPanelHtml = renderWebcamsPanelHtml(getWebcams(place));
    const dayTableHtml = renderDayForecastTableHtml(om, sn, expandedDate);
    const al = evaluateAlertRule(place, d);
    const alertDetailHtml = `
      <div class="alert-status-card" style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px;">
        <div>
          <div class="kpi-label">Snow Alert</div>
          <div class="meta-line" style="color:var(--text); margin-top:2px;">
            ${al.enabled
              ? `Notify when <strong>48h &gt; ${esc(depthFromIn(al.rule.minSnow48In, 1))}</strong> and <strong>base &ge; ${esc(depthFromIn(al.rule.minBaseIn, 1))}</strong> (${esc(BASE_SOURCE_LABELS[al.rule.baseSource])}) · Currently ${esc(depthFromIn(al.baseIn, 1))} base / ${esc(depthFromIn(al.snow48In, 1))} 48h`
              : "Opt-in alert is currently off for this site."}
          </div>
        </div>
        <div class="controls">
          <span class="pill ${al.triggered ? "pill-alert" : al.enabled ? "pill-alert-idle" : "pill-muted"}">${esc(al.statusText)}</span>
          <button type="button" class="btn btn-sm" id="detailAlertEditBtn">${al.enabled ? "Edit Alert" : "Enable Alert"}</button>
        </div>
      </div>`;

    const snodasChipSub = formatSnodasSub(sn) + (sn?.sweMm != null ? ` · SWE ${precipFromMm(sn.sweMm)}` : "");
    const spotIntel = computeSpotIntel(place, d);
    const snodasIn = Number.isFinite(sn?.depthM) ? sn.depthM * 39.3700787 : null;
    const intelBarHtml = renderIntelSummaryBarHtml(spotIntel, null);
    const fieldLogHtml = renderFieldLogPanelHtml(`pin:${id}`, snodasIn);
    const scrollY = (preserveScroll && prevDetailId === id) ? backdrop.scrollTop : 0;
    body.innerHTML = `
      ${nwsDetailHtml}
      ${intelBarHtml}
      ${resortDetailHtml}
      ${alertDetailHtml}
      <div class="model-grid" id="modelCompareGrid">
        <div class="model-chip">
          <div class="mname"><span class="dot" style="background:var(--snodas)"></span>SNODAS (~1 km)</div>
          <div class="mval">${esc(depthFromM(sn?.depthM))}</div>
          <div class="msub">${esc(snodasChipSub)}</div>
        </div>
        <div class="model-chip"><div class="mname"><span class="dot" style="background:var(--gfs)"></span>GFS</div><div class="mval">…</div><div class="msub">Loading…</div></div>
        <div class="model-chip"><div class="mname"><span class="dot" style="background:var(--ecmwf)"></span>ECMWF IFS</div><div class="mval">…</div><div class="msub">Loading…</div></div>
        <div class="model-chip"><div class="mname"><span class="dot" style="background:var(--icon)"></span>ICON</div><div class="mval">…</div><div class="msub">Loading…</div></div>
        <div class="model-chip"><div class="mname"><span class="dot" style="background:var(--gem)"></span>GEM</div><div class="mval">…</div><div class="msub">Loading…</div></div>
      </div>

      <div class="chart-panel">
        <div class="chart-title">
          <h3>10-Day Snowfall &amp; Projected Base (${esc(MODEL_META[d.model]?.label || d.model)})</h3>
          <div class="legend-inline">
            <span><i class="swatch-bar" style="background:#7ec8f2"></i>Daily snow</span>
            <span><i class="swatch-bar" style="background:#f5a623"></i>Rain-risk day</span>
            <span><i class="swatch-line" style="background:#4de0b2"></i>Projected base</span>
            ${Number.isFinite(sn?.depthM) ? `<span><i class="swatch-line-dashed" style="color:#4de0b2"></i>SNODAS today</span>` : ""}
            ${om.isEnsemble ? `<span><i class="swatch-band" style="color:#4de0b2; background:rgba(77,224,178,0.18)"></i>Ensemble min–max</span>` : ""}
          </div>
        </div>
        ${renderSnowAndBaseChart(om, sn)}
      </div>

      <div class="chart-panel">
        <div class="chart-title">
          <h3>Freezing Level vs. Spot Elevation</h3>
          <div class="legend-inline">
            <span><i class="swatch-line" style="background:#b9a4ff"></i>Freeze level</span>
            <span><i class="swatch-line-dashed" style="color:#56c596"></i>Spot elev</span>
            <span><i class="dot" style="background:#7ec8f2"></i>Snow (&le; elev)</span>
            <span><i class="dot" style="background:#f5a623"></i>Rain / melt (&gt; elev)</span>
          </div>
        </div>
        ${renderFreezeChart(om)}
      </div>

      ${dayTableHtml}

      ${fieldLogHtml}

      ${camPanelHtml}

      <div class="links-row">
        ${resortLinkHtml}
        <a class="btn btn-sm" href="${spotWxUrl}" target="_blank" rel="noopener">Open in SpotWx ↗</a>
        <a class="btn btn-sm" href="${nohrscUrl}" target="_blank" rel="noopener">NOAA NOHRSC Map ↗</a>
        <a class="btn btn-sm" href="${gmapsUrl}" target="_blank" rel="noopener">Google Maps ↗</a>
        <a class="btn btn-sm" href="https://511ny.org/" target="_blank" rel="noopener">511NY Traffic Cams ↗</a>
        <a class="btn btn-sm" href="https://snow.huntgrid.net/today" target="_blank" rel="noopener">HuntGrid Today ↗</a>
      </div>
    `;

    backdrop.classList.add("open");
    syncDetailScrollLock();
    if (!wasOpen) pushOverlayHistory("detail");
    backdrop.scrollTop = scrollY;
    const editAlertBtn = document.getElementById("detailAlertEditBtn");
    if (editAlertBtn) editAlertBtn.addEventListener("click", () => openPlaceModal(place));
    bindFieldLogInteractions(body, `pin:${id}`, snodasIn, () => {
      renderPlaces();
      openDetail(id, true);
    });
    bindDayHourlyInteractions(body, id);

    try {
      const models = await fetchModelComparison(place, om.current?.time || null);
      if (state.openDetailId !== id) return;
      const mGrid = document.getElementById("modelCompareGrid");
      if (!mGrid) return;
      mGrid.innerHTML = `
        <div class="model-chip">
          <div class="mname"><span class="dot" style="background:var(--snodas)"></span>SNODAS (~1 km)</div>
          <div class="mval">${esc(depthFromM(sn?.depthM))}</div>
          <div class="msub">${esc(snodasChipSub)}</div>
        </div>
        ${models.map(m => `
          <div class="model-chip">
            <div class="mname"><span class="dot" style="background:${m.color}"></span>${esc(m.label)}</div>
            <div class="mval">${esc(depthFromM(m.currentDepthM))}</div>
            <div class="msub">10d snow: ${esc(snowFromCm(m.totalSnowCm))}</div>
          </div>
        `).join("")}
      `;
    } catch (err) {
      console.warn("Model compare failed:", err);
    }
  }

  function closeDetail({ fromPop = false } = {}) {
    const backdrop = document.getElementById("detailBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    state.openDetailId = null;
    backdrop.classList.remove("open");
    syncDetailScrollLock();
    if (wasOpen && !fromPop) popOverlayHistory();
  }

  // Place add/edit modal
  function syncAlertFieldLabels() {
    const u = depthUnit();
    document.getElementById("placeAlertSnow48Lbl").textContent = `Next 48h snow > (${u})`;
    document.getElementById("placeAlertMinBaseLbl").textContent = `Current base ≥ (${u})`;
  }

  function syncAlertFieldsVisibility() {
    const on = document.getElementById("placeAlertEnabled").checked;
    document.getElementById("placeAlertFields").classList.toggle("hidden", !on);
  }

  function openPlaceModal(existing = null, prefillCoords = null, { replaceHistory = false } = {}) {
    const backdrop = document.getElementById("placeBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    const isEdit = Boolean(existing);
    const rule = normalizeAlertRule(existing?.alert);
    document.getElementById("placeModalTitle").textContent = isEdit ? "Edit Place" : "Add Place";
    document.getElementById("placeId").value = isEdit ? existing.id : "";
    document.getElementById("placeName").value = isEdit ? existing.name : "";
    document.getElementById("placeNote").value = isEdit ? (existing.note || "") : "";
    document.getElementById("placeLat").value = isEdit ? existing.lat.toFixed(4) : (prefillCoords ? prefillCoords.lat.toFixed(4) : "");
    document.getElementById("placeLon").value = isEdit ? existing.lon.toFixed(4) : (prefillCoords ? prefillCoords.lon.toFixed(4) : "");
    document.getElementById("placeWebcam").setCustomValidity("");
    document.getElementById("placeWebcam").value = isEdit ? (existing.webcamUrl || "") : "";
    document.getElementById("placeAlertEnabled").checked = rule.enabled;
    syncAlertFieldLabels();
    document.getElementById("placeAlertSnow48").value = isImp() ? rule.minSnow48In : Number((rule.minSnow48In * 2.54).toFixed(1));
    document.getElementById("placeAlertMinBase").value = isImp() ? rule.minBaseIn : Number((rule.minBaseIn * 2.54).toFixed(1));
    document.getElementById("placeAlertBaseSrc").value = rule.baseSource;
    document.getElementById("placeAlertCooldown").value = String(rule.cooldownHours);
    syncAlertFieldsVisibility();
    document.getElementById("deletePlaceBtn").classList.toggle("hidden", !isEdit);
    backdrop.classList.add("open");
    if (!wasOpen) pushOverlayHistory("place", { replace: replaceHistory });
    document.getElementById("placeName").focus();
  }

  function closePlaceModal({ fromPop = false } = {}) {
    const backdrop = document.getElementById("placeBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    backdrop.classList.remove("open");
    if (wasOpen && !fromPop) popOverlayHistory();
  }

  // Alerts modal
  function updateAlertsBadge() {
    const badge = document.getElementById("alertsCount");
    if (!badge) return;
    const evals = state.places.map(p => evaluateAlertRule(p, state.dataById[p.id]));
    const enabledCount = evals.filter(e => e.enabled).length;
    const triggeredCount = evals.filter(e => e.triggered).length;
    badge.classList.toggle("hidden", enabledCount === 0);
    badge.classList.toggle("is-triggered", triggeredCount > 0);
    badge.textContent = triggeredCount > 0 ? `${triggeredCount}!` : String(enabledCount);
  }

  async function refreshAlertStatus() {
    if (!nativeBridge || typeof nativeBridge.getAlertStatus !== "function") return;
    try {
      state.alertStatus = await nativeBridge.getAlertStatus();
    } catch (err) {
      console.warn("getAlertStatus failed:", err);
    }
  }

  function renderAlertsModal() {
    const body = document.getElementById("alertsBody");
    const isNative = Boolean(nativeBridge);
    const st = state.alertStatus;
    const permText = !isNative
      ? "Web mode (saves with pins)"
      : st?.notificationPermission === "granted"
        ? "Granted"
        : st?.notificationPermission === "denied"
          ? "Blocked — enable in Android Settings"
          : "Not requested yet";
    const lastRunText = st?.lastCheckTs
      ? new Date(st.lastCheckTs).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
      : "Never yet";

    const optedIn = state.places.filter(p => normalizeAlertRule(p.alert).enabled);
    const optedOut = state.places.filter(p => !normalizeAlertRule(p.alert).enabled);

    const statusControls = isNative
      ? `<div class="controls">
          ${st?.notificationPermission !== "granted" ? `<button type="button" class="btn btn-primary btn-sm" id="grantNotifBtn">Enable Notifications</button>` : ""}
          <button type="button" class="btn btn-sm" id="checkAlertsNowBtn">Check Alerts Now</button>
          <button type="button" class="btn btn-sm" id="testAlertBtn">Send Test Alert</button>
        </div>`
      : `<div class="meta-line">Background Android notifications run automatically every 3 hours in the SnowBase Android app. Rules configured here are preserved in <strong>Export / Import Pins</strong>.</div>`;

    const optedInRows = optedIn.length
      ? optedIn.map(p => {
          const al = evaluateAlertRule(p, state.dataById[p.id]);
          return `<div class="alert-row${al.triggered ? " is-triggered" : ""}">
            <div>
              <div class="alert-row-title">${esc(p.name)} <span class="pill ${al.triggered ? "pill-alert" : "pill-alert-idle"}">${esc(al.statusText)}</span></div>
              <div class="meta-line">Rule: 48h &gt; ${esc(depthFromIn(al.rule.minSnow48In, 1))} &amp; base &ge; ${esc(depthFromIn(al.rule.minBaseIn, 1))} (${esc(BASE_SOURCE_LABELS[al.rule.baseSource])}) · Cooldown ${al.rule.cooldownHours}h</div>
              <div class="meta-line">Now: Base ${esc(depthFromIn(al.baseIn, 1))} (${esc(al.baseSourceLabel)}) · 48h ${esc(depthFromIn(al.snow48In, 1))}${al.rainRisk48 ? ` · ${weatherGlyphSvg("warning", { size: 11, color: "#f5a623" })} Rain risk` : ""}</div>
            </div>
            <button type="button" class="btn btn-sm" data-edit-alert="${esc(p.id)}">Edit</button>
          </div>`;
        }).join("")
      : `<div class="meta-line" style="padding:8px 0;">No sites have alerts enabled yet. Tap <strong>Enable</strong> on any site below (or edit any pin).</div>`;

    const quickAddRows = optedOut.map(p => `<button type="button" class="btn btn-sm" data-enable-alert="${esc(p.id)}">+ ${esc(p.name)}</button>`).join("");

    const historyRows = (st?.history && st.history.length)
      ? `<div class="alert-list">${st.history.slice(0, 6).map(h => `
          <div class="alert-row">
            <div>
              <div class="alert-row-title">${esc(h.title || h.placeName || "Alert")}</div>
              <div class="meta-line">${esc(h.body || "")}</div>
            </div>
            <div class="meta-line">${h.ts ? esc(new Date(h.ts).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })) : ""}</div>
          </div>`).join("")}</div>`
      : "";

    body.innerHTML = `
      <div class="alert-status-card">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px;">
          <div>
            <div class="kpi-label">Background Checker</div>
            <div class="meta-line" style="color:var(--text); margin-top:2px;">Notifications: <strong>${esc(permText)}</strong> · Last check: <strong>${esc(lastRunText)}</strong></div>
            ${st?.lastCheckSummary ? `<div class="meta-line" style="margin-top:2px;">${esc(st.lastCheckSummary)}</div>` : ""}
          </div>
          <span class="pill ${isNative ? "pill-fresh" : "pill-muted"}">${isNative ? "Android Native" : "Web Browser"}</span>
        </div>
        ${statusControls}
      </div>

      <div>
        <h3 style="font-size:1.15rem; margin-bottom:8px;">Opted-In Sites (${optedIn.length})</h3>
        <div class="alert-list">${optedInRows}</div>
      </div>

      ${optedOut.length ? `
      <div>
        <h3 style="font-size:1.15rem; margin-bottom:8px;">Quick Enable (6" / 6" default)</h3>
        <div class="links-row">${quickAddRows}</div>
      </div>` : ""}

      ${historyRows ? `<div><h3 style="font-size:1.15rem; margin-bottom:8px;">Recent Alerts</h3>${historyRows}</div>` : ""}
    `;

    body.querySelectorAll("[data-edit-alert]").forEach(btn => {
      btn.addEventListener("click", () => {
        const p = state.places.find(x => x.id === btn.dataset.editAlert);
        if (p) { closeAlertsModal({ fromPop: true }); openPlaceModal(p, null, { replaceHistory: true }); }
      });
    });
    body.querySelectorAll("[data-enable-alert]").forEach(btn => {
      btn.addEventListener("click", () => {
        const p = state.places.find(x => x.id === btn.dataset.enableAlert);
        if (!p) return;
        p.alert = { ...DEFAULT_ALERT_RULE, enabled: true };
        savePlaces();
        renderAll();
        renderAlertsModal();
      });
    });

    const grantBtn = document.getElementById("grantNotifBtn");
    if (grantBtn && nativeBridge) {
      grantBtn.addEventListener("click", async () => {
        await nativeBridge.requestNotificationPermission().catch(() => {});
        await refreshAlertStatus();
        renderAlertsModal();
      });
    }
    const checkBtn = document.getElementById("checkAlertsNowBtn");
    if (checkBtn && nativeBridge) {
      checkBtn.addEventListener("click", async () => {
        checkBtn.disabled = true;
        checkBtn.textContent = "Checking…";
        try {
          await nativeBridge.checkAlertsNow({ ignoreCooldown: false });
          await refreshAlertStatus();
        } catch (err) {
          setNotice(`Alert check failed: ${err.message || err}`);
        } finally {
          renderAlertsModal();
        }
      });
    }
    const testBtn = document.getElementById("testAlertBtn");
    if (testBtn && nativeBridge) {
      testBtn.addEventListener("click", async () => {
        try {
          await nativeBridge.requestNotificationPermission().catch(() => {});
          await nativeBridge.sendTestAlert();
          await refreshAlertStatus();
        } catch (err) {
          setNotice(`Could not send test alert: ${err.message || err}`);
        } finally {
          renderAlertsModal();
        }
      });
    }
  }

  async function openAlertsModal() {
    await refreshAlertStatus();
    renderAlertsModal();
    const backdrop = document.getElementById("alertsBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    backdrop.classList.add("open");
    if (!wasOpen) pushOverlayHistory("alerts");
  }

  function closeAlertsModal({ fromPop = false } = {}) {
    const backdrop = document.getElementById("alertsBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    backdrop.classList.remove("open");
    if (wasOpen && !fromPop) popOverlayHistory();
  }

  // Fullscreen / pop-out map
  function setMapFullscreen(enable, { fromPop = false, replaceHistory = false } = {}) {
    const card = document.getElementById("mapCard");
    const btn = document.getElementById("expandMapBtn");
    if (!card || !btn) return;
    const next = Boolean(enable);
    if (next === state.mapFullscreen) return;

    state.mapFullscreen = next;
    card.classList.toggle("is-fullscreen", next);
    document.body.classList.toggle("map-fullscreen-open", next);
    btn.textContent = next ? "✕ Exit Full Screen" : "⛶ Expand";
    btn.setAttribute("aria-pressed", String(next));
    btn.setAttribute("aria-label", next ? "Exit full screen map" : "Expand map full screen");

    if (next) {
      pushOverlayHistory("map", { replace: replaceHistory });
    } else if (!fromPop) {
      popOverlayHistory();
    }

    if (state.map) {
      setTimeout(() => {
        state.map.invalidateSize();
        if (typeof state.updateSnodasOverlay === "function") state.updateSnodasOverlay();
      }, 60);
    }
  }

  // ---- Snow Intel, Field Log, Share & Deep Links ----
  function computeSpotIntel(place, d) {
    if (!d?.om || !SI) return null;
    const om = d.om;
    const sn = d.snodas;
    const baseM = sn?.depthM ?? om.current?.snowDepthM ?? null;
    const baseIn = baseM != null ? baseM * 39.3700787 : null;
    const snow48In = (om.snow48Cm || 0) * 0.393700787;
    const snow24In = (om.days?.[0]?.snowfallCm || 0) * 0.393700787;
    const rainRisk48 = Boolean(om.days?.slice(0, 2).some(x => x.rainRisk));
    const maxTempC = om.days?.[0]?.tMaxC ?? om.days?.[0]?.maxTempC ?? om.current?.tempC ?? null;
    const minTempC = om.days?.[0]?.tMinC ?? om.days?.[0]?.minTempC ?? om.current?.tempC ?? null;
    const pastRainEvents = Array.isArray(d.aspectHistory)
      ? d.aspectHistory.filter(h => (h.precipMm || 0) >= 2 && (h.tMaxC ?? h.maxTempC ?? -99) > 1.5).length
      : 0;
    const slr = SI.estimateSlr({
      tempC: Number.isFinite(om.upcomingQualityTempC) ? om.upcomingQualityTempC : om.current?.tempC,
      minTempC,
      maxTempC,
      precipMm: om.days?.[0]?.precipMm ?? null,
      snowCm: om.days?.[0]?.snowfallCm ?? null
    });
    const surface = SI.classifySurfaceState({
      baseIn,
      minCoverIn: 6,
      snow24In,
      snow48In,
      rainRisk48,
      maxTempC,
      minTempC,
      pastRainEvents,
      windSpeedKmh: om.current?.windKmh ?? null,
      slr
    });
    const hKey = place ? `${place.lat.toFixed(3)},${place.lon.toFixed(3)}` : "";
    const snodasHist = hKey ? SI.summarizeSnodasHistory(state.snodasHistory, hKey, Date.now()) : null;
    const biasCal = (FL && place) ? FL.computeBiasCalibration(FL.getObservations(state.fieldLog, `pin:${place.id}`)) : null;
    return { slr, surface, wind: null, score: null, snodasHist, biasCal };
  }

  function computeTourIntel(route) {
    if (!route || !SI) return null;
    const link = getTourLinkedPlace(route);
    const ld = link.isNear && link.place ? state.dataById[link.place.id] : null;
    const sampled = state.tourSamplesById[route.id];
    const proj = getTourProjection(route);
    const om = ld?.om || sampled?.om || null;
    const baseM = proj?.adjStartM ?? sampled?.snodas?.range?.maxM ?? ld?.snodas?.depthM ?? om?.current?.snowDepthM ?? null;
    const baseIn = baseM != null ? baseM * 39.3700787 : null;
    const snow48In = om ? (om.snow48Cm || 0) * 0.393700787 : 0;
    const snow24In = om ? (om.days?.[0]?.snowfallCm || 0) * 0.393700787 : 0;
    const rainRisk48 = Boolean(om?.days?.slice(0, 2).some(x => x.rainRisk));
    const maxTempC = om?.days?.[0]?.tMaxC ?? om?.days?.[0]?.maxTempC ?? om?.current?.tempC ?? null;
    const minTempC = om?.days?.[0]?.tMinC ?? om?.days?.[0]?.minTempC ?? om?.current?.tempC ?? null;
    const windSpeedKmh = om?.current?.windKmh ?? null;
    const windFromDeg = om?.current?.windDir ?? null;
    const slr = om ? SI.estimateSlr({
      tempC: Number.isFinite(om.upcomingQualityTempC) ? om.upcomingQualityTempC : om.current?.tempC,
      minTempC,
      maxTempC,
      precipMm: om.days?.[0]?.precipMm ?? null,
      snowCm: om.days?.[0]?.snowfallCm ?? null
    }) : null;
    const wind = SI.classifyWindExposure(route.aspectDeg ?? route.aspectLabel ?? null, windFromDeg, windSpeedKmh);
    const minCoverIn = (route.p90SlopeDeg || 0) >= 22 ? 10 : 8;
    const histForRain = (Array.isArray(sampled?.aspectHistory) && sampled.aspectHistory.length ? sampled.aspectHistory : null) || ld?.aspectHistory;
    const pastRainEvents = Array.isArray(histForRain)
      ? histForRain.filter(h => (h.precipMm || 0) >= 2 && (h.tMaxC ?? h.maxTempC ?? -99) > 1.5).length
      : 0;
    const surface = om ? SI.classifySurfaceState({
      baseIn,
      minCoverIn,
      snow24In,
      snow48In,
      rainRisk48,
      maxTempC,
      minTempC,
      pastRainEvents,
      windSpeedKmh,
      slopeAspect: route.aspectDeg ?? route.aspectLabel ?? null,
      windFromDeg,
      slr
    }) : null;
    const gpsDistKm = state.userLocation && typeof T.getRouteDistanceKm === "function"
      ? T.getRouteDistanceKm(route, state.userLocation)
      : null;
    const distanceMi = gpsDistKm != null ? gpsDistKm * 0.621371 : null;
    const nwsCount = (ld?.nwsAlerts || sampled?.nwsAlerts || []).length;
    const score = (baseIn != null || om) ? SI.computeTourScore({
      baseIn,
      snow48In,
      snow24In,
      rainRisk48,
      windSpeedKmh,
      distanceMi,
      slopeP90: route.p90SlopeDeg ?? null,
      minCoverIn,
      surface,
      nwsAlertCount: nwsCount
    }) : null;
    const biasCal = FL ? FL.computeBiasCalibration(FL.getObservations(state.fieldLog, `tour:${route.id}`)) : null;
    return { score, surface, wind, slr, biasCal, snodasHist: null };
  }

  function renderIntelSummaryBarHtml(intel, tourScoreOnly) {
    if (!intel) return "";
    const parts = [];
    if (intel.score) {
      parts.push(`<span class="score-pill tone-${esc(intel.score.tone)}" title="${esc(intel.score.reason)}">${intel.score.score} · ${esc(intel.score.tier)}</span>`);
    }
    if (intel.surface) {
      parts.push(`<span class="pill ${intel.surface.tone === "good" ? "pill-ok" : intel.surface.tone === "bad" ? "pill-bad" : intel.surface.tone === "warn" ? "pill-warn" : "pill-intel"}" title="${esc(intel.surface.note || "")}">${esc(intel.surface.label)}</span>`);
    }
    if (intel.wind && intel.wind.state !== "sheltered") {
      parts.push(`<span class="pill ${intel.wind.impact === "warn" ? "pill-warn" : intel.wind.impact === "caution" ? "pill-powder" : "pill-intel"}">${esc(intel.wind.label)}</span>`);
    }
    if (intel.slr && intel.slr.ratio != null) {
      parts.push(`<span class="pill pill-intel" title="Estimated Snow-to-Liquid Ratio">${esc(intel.slr.shortLabel)}</span>`);
    }
    if (intel.snodasHist && Number.isFinite(intel.snodasHist.delta48M)) {
      const d48 = signedDepthFromM(intel.snodasHist.delta48M, 1);
      const d7 = Number.isFinite(intel.snodasHist.delta7dM) ? ` · 7d ${signedDepthFromM(intel.snodasHist.delta7dM, 1)}` : "";
      parts.push(`<span class="meta-line">SNODAS Δ 48h <strong>${esc(d48)}</strong>${esc(d7)}</span>`);
    }
    if (intel.score?.reason && !tourScoreOnly) {
      parts.push(`<span class="meta-line">${esc(intel.score.reason)}</span>`);
    }
    if (!parts.length) return "";
    return `<div class="intel-summary-bar">${parts.join("")}</div>`;
  }

  function renderFieldLogPanelHtml(targetKey, currentSnodasIn) {
    if (!FL) return "";
    const obsList = FL.getObservations(state.fieldLog, targetKey);
    const cal = FL.computeBiasCalibration(obsList);
    const unitLbl = depthUnit();
    const surfOpts = FL.SURFACE_OPTIONS.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("");
    const brushOpts = FL.BRUSH_OPTIONS.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("");
    const rowsHtml = obsList.length
      ? obsList.slice(0, 8).map(o => {
        const dt = new Date(o.ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
        const bits = [];
        if (o.poleDepthIn != null) bits.push(`Pole ${depthFromIn(o.poleDepthIn, 1)}`);
        if (o.bootPenIn != null) bits.push(`Pen ${depthFromIn(o.bootPenIn, 1)}`);
        if (o.snodasAtLogIn != null) bits.push(`SNODAS ${depthFromIn(o.snodasAtLogIn, 1)}`);
        bits.push(o.surface.replace("_", " "));
        bits.push(o.brush);
        return `<div class="field-log-row">
          <div>
            <strong>${esc(dt)}</strong> · ${esc(bits.join(" · "))}
            ${o.note ? `<div class="meta-line">${esc(o.note)}</div>` : ""}
          </div>
          <button type="button" class="btn btn-sm" style="min-height:24px; padding:2px 7px; font-size:11px;" data-del-obs="${esc(o.id)}">×</button>
        </div>`;
      }).join("")
      : `<div class="meta-line">No field logs yet. Record a pole depth to calibrate SNODAS at this spot.</div>`;

    return `<section class="field-log-panel" data-field-log-key="${esc(targetKey)}">
      <div class="field-log-head">
        <div>
          <strong style="font-size:13px;">Field Log &amp; SNODAS Calibration</strong>
          <div class="meta-line">${esc(cal.label)}${currentSnodasIn != null ? ` · Live SNODAS: ${esc(depthFromIn(currentSnodasIn, 1))}` : ""}</div>
        </div>
        ${cal.ready ? `<span class="pill ${cal.pctDiff >= 10 ? "pill-ok" : cal.pctDiff <= -10 ? "pill-warn" : "pill-muted"}">${cal.pctDiff > 0 ? "+" : ""}${cal.pctDiff}% (${esc(cal.ratio.toFixed(2))}×)</span>` : ""}
      </div>
      <form class="field-log-form" data-field-log-form="1">
        <div class="field"><label>Pole (${esc(unitLbl)})</label><input class="input" name="pole" type="number" step="0.5" min="0" max="300" placeholder="${isImp() ? "14" : "35"}"></div>
        <div class="field"><label>Boot pen (${esc(unitLbl)})</label><input class="input" name="pen" type="number" step="0.5" min="0" max="150" placeholder="${isImp() ? "4" : "10"}"></div>
        <div class="field"><label>Surface</label><select class="input" name="surface">${surfOpts}</select></div>
        <div class="field"><label>Brush</label><select class="input" name="brush">${brushOpts}</select></div>
        <div class="field" style="grid-column: span 2;"><label>Note (optional)</label><input class="input" name="note" type="text" maxlength="280" placeholder="Breakable crust on SW aspect…"></div>
        <button type="submit" class="btn btn-sm btn-primary" style="min-height:32px;">+ Log</button>
      </form>
      <div class="field-log-list">${rowsHtml}</div>
    </section>`;
  }

  function saveFieldLog() {
    try { localStorage.setItem(FIELD_LOG_KEY, JSON.stringify(state.fieldLog)); } catch {}
  }

  function bindFieldLogInteractions(container, targetKey, currentSnodasIn, onUpdate) {
    if (!FL || !container) return;
    const panel = container.querySelector(`[data-field-log-key="${CSS.escape ? CSS.escape(targetKey) : targetKey}"]`);
    if (!panel) return;
    const form = panel.querySelector("[data-field-log-form]");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const rawPole = parseFloat(fd.get("pole"));
      const rawPen = parseFloat(fd.get("pen"));
      const toIn = (v) => (Number.isFinite(v) && v >= 0) ? (isImp() ? v : v / 2.54) : null;
      const poleDepthIn = toIn(rawPole);
      const bootPenIn = toIn(rawPen);
      const note = String(fd.get("note") || "").trim();
      if (poleDepthIn == null && bootPenIn == null && !note) {
        showToast("Enter a pole depth, boot pen, or note.");
        return;
      }
      state.fieldLog = FL.addObservation(state.fieldLog, targetKey, {
        poleDepthIn,
        bootPenIn,
        snodasAtLogIn: currentSnodasIn,
        surface: String(fd.get("surface") || "packed"),
        brush: String(fd.get("brush") || "manageable"),
        note
      });
      saveFieldLog();
      showToast("Field observation logged.");
      if (typeof onUpdate === "function") onUpdate();
    });
    panel.querySelectorAll("[data-del-obs]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.fieldLog = FL.deleteObservation(state.fieldLog, targetKey, btn.dataset.delObs);
        saveFieldLog();
        if (typeof onUpdate === "function") onUpdate();
      });
    });
  }

  async function shareTripPlan(text, title = "SnowBase Trip Plan") {
    if (!text) return;
    if (nativeBridge && typeof nativeBridge.shareText === "function") {
      try {
        await nativeBridge.shareText({ title, text, fileName: "snowbase-trip-plan.txt", mimeType: "text/plain" });
        return;
      } catch {}
    }
    if (navigator.share) {
      try {
        await navigator.share({ title, text });
        return;
      } catch {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        showToast("Trip plan copied to clipboard.");
        return;
      } catch {}
    }
    showToast("Copy failed — share unsupported in this browser.");
  }

  function tileCoordsFromLatLon(lat, lon, z) {
    const n = Math.pow(2, z);
    const x = Math.floor(((lon + 180) / 360) * n);
    const latRad = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
    return { x, y };
  }

  async function cacheTourOffline(route) {
    if (!route || !("serviceWorker" in navigator) || !navigator.serviceWorker.controller) {
      showToast("Offline caching requires HTTPS & active Service Worker.");
      return;
    }
    const mid = getTourMidpoint(route);
    const urls = [];
    for (const z of [11, 12, 13]) {
      const c = tileCoordsFromLatLon(mid.lat, mid.lon, z);
      const r = 1;
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          const x = c.x + dx;
          const y = c.y + dy;
          urls.push(`https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/${z}/${y}/${x}`);
          if (ML) urls.push(ML.terrariumTileUrl(x, y, z));
        }
      }
    }
    const validUrls = urls.filter(Boolean);
    showToast(`Caching ${validUrls.length} tiles for ${route.name}…`);
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => {
      const { saved = 0, total = validUrls.length } = ev.data || {};
      showToast(`Cached ${saved}/${total} tiles offline for ${route.name}.`);
    };
    navigator.serviceWorker.controller.postMessage({ type: "CACHE_TILES", urls: validUrls }, [ch.port2]);
  }

  function updateMapControlsDrawerUi() {
    const drawer = document.getElementById("mapControlsDrawer");
    const btn = document.getElementById("mapControlsToggleBtn");
    const caret = document.getElementById("mapLayersCaret");
    const sumEl = document.getElementById("mapLayersSummary");
    const collapsed = Boolean(state.mapControlsCollapsed);
    if (drawer) drawer.classList.toggle("is-collapsed", collapsed);
    if (btn) btn.setAttribute("aria-expanded", String(!collapsed));
    if (caret) caret.textContent = collapsed ? "▾" : "▴";
    if (sumEl) {
      const ovLabel = state.activeOverlay === "snodas" ? "SNODAS"
        : state.activeOverlay === "radar" ? "Radar"
        : state.activeOverlay === "future" ? "HRRR"
        : "Clean";
      const baseLabel = state.activeBasemap === "sat_winter" ? "Sat-W"
        : state.activeBasemap === "sat_summer" ? "Sat-S"
        : state.activeBasemap === "osm" ? "OSM"
        : state.activeBasemap === "dark" ? "Dark"
        : "Topo";
      const extraCount =
        (document.getElementById("toggleSlope")?.checked ? 1 : 0) +
        (document.getElementById("toggleContours")?.checked ? 1 : 0) +
        (document.getElementById("toggleTrails")?.checked ? 1 : 0) +
        (document.getElementById("togglePublicLands")?.checked ? 1 : 0) +
        state.activeScoutingIds.size;
      sumEl.textContent = `${ovLabel} · ${baseLabel}${extraCount > 0 ? ` · +${extraCount}` : ""}`;
    }
  }

  // Map
  function updateMapLegend() {
    const rampEl = document.getElementById("mapLegendRamp");
    const noteEl = document.getElementById("snodasTimeNote");
    const overlay = state.activeOverlay || "snodas";
    const slopeOn = Boolean(document.getElementById("toggleSlope")?.checked);
    const contoursOn = Boolean(document.getElementById("toggleContours")?.checked);
    const trailsOn = Boolean(document.getElementById("toggleTrails")?.checked);
    const landsOn = Boolean(document.getElementById("togglePublicLands")?.checked);

    if (rampEl) {
      const parts = [];
      if (overlay === "none") {
        if (!slopeOn && !contoursOn && !trailsOn && !landsOn && state.activeScoutingIds.size === 0) {
          parts.push(`<span>No overlay active</span>`);
        }
      } else if (overlay === "snodas") {
        parts.push(`<span class="legend-ramp"><span>NOAA Snow Depth:</span><span>0</span><span class="ramp-bar" aria-hidden="true"></span><span id="rampMax">${isImp() ? "20+ in" : "50+ cm"}</span></span>`);
      } else if (overlay === "radar") {
        parts.push(`<span class="legend-ramp"><span>NEXRAD Reflectivity:</span><span>Light</span><span class="ramp-bar ramp-bar-radar" aria-hidden="true"></span><span>Extreme (dBZ)</span></span>`);
      } else if (overlay === "future") {
        if (state.futureRadar.product === "refd") {
          parts.push(`<span class="legend-ramp"><span>HRRR Reflectivity:</span><span>Light</span><span class="ramp-bar ramp-bar-radar" aria-hidden="true"></span><span>Heavy</span></span>`);
        } else {
          parts.push(`<span class="legend-ramp"><span>HRRR Precip Type:</span><span class="precip-chip"><i class="precip-dot precip-rain" aria-hidden="true"></i>Rain</span><span class="precip-chip"><i class="precip-dot precip-mix" aria-hidden="true"></i>Mix</span><span class="precip-chip"><i class="precip-dot precip-snow" aria-hidden="true"></i>Snow</span></span>`);
        }
      }
      if (slopeOn && ML?.SLOPE_LEGEND) {
        const chips = ML.SLOPE_LEGEND.map(s => `<span class="legend-cat-chip"><i class="legend-swatch" style="background:${esc(s.color)}" aria-hidden="true"></i>${esc(s.label)}</span>`).join("");
        parts.push(`<span class="legend-cat-group"><strong>Slope:</strong>${chips}</span>`);
      }
      if (landsOn) {
        parts.push(`<span class="legend-cat-group"><strong>Public Lands:</strong><span class="legend-cat-chip"><i class="legend-swatch" style="background:#10b981"></i>Open</span><span class="legend-cat-chip"><i class="legend-swatch" style="background:#f59e0b"></i>Restricted</span><span class="legend-cat-chip"><i class="legend-swatch" style="background:#ef4444"></i>Closed</span></span>`);
      }
      const terrainApi = getTerrainOverlaysApi();
      const activeScouting = terrainApi && typeof terrainApi.getOverlayById === "function"
        ? [...state.activeScoutingIds].map(id => terrainApi.getOverlayById(id)).filter(Boolean)
        : [];
      for (const cfg of activeScouting) {
        if (cfg.legendType === "categories" && Array.isArray(cfg.legendCategories)) {
          const chips = cfg.legendCategories.map(cat => {
            const extra = cat.hint ? ` (${cat.hint})` : (cat.range ? ` ${cat.range}` : "");
            return `<span class="legend-cat-chip"><i class="legend-swatch" style="background:${esc(cat.color)}" aria-hidden="true"></i>${esc(cat.label)}${esc(extra)}</span>`;
          }).join("");
          parts.push(`<span class="legend-cat-group" title="${esc(cfg.skiHint || cfg.description || "")}"><strong>${esc(cfg.legendLabel || cfg.shortLabel)}:</strong>${chips}</span>`);
        } else {
          const rampCls = cfg.legendClass ? ` ${esc(cfg.legendClass)}` : "";
          const nfChip = cfg.nonForestedColor && cfg.nonForestedLabel
            ? `<span class="legend-cat-chip" style="margin-left:4px;"><i class="legend-swatch" style="background:${esc(cfg.nonForestedColor)}" aria-hidden="true"></i>${esc(cfg.nonForestedLabel)}</span>`
            : "";
          parts.push(`<span class="legend-ramp" title="${esc(cfg.skiHint || cfg.description || "")}"><span>${esc(cfg.legendLabel || cfg.shortLabel || cfg.label)}:</span><span>${esc(cfg.legendLow || "Low")}</span><span class="ramp-bar${rampCls}" aria-hidden="true"></span><span>${esc(cfg.legendHigh || "High")}</span>${nfChip}</span>`);
        }
      }
      rampEl.className = "legend-multi";
      rampEl.innerHTML = parts.join("");
    }

    if (noteEl) {
      const notes = [];
      if (overlay === "snodas") {
        notes.push(state.snodasValidUtc
          ? `NOAA SNODAS valid ${state.snodasValidUtc} UTC (~1 km grid, cached 1h)`
          : "Tap any point on the map to inspect pixel data or save a spot.");
      } else if (overlay === "radar") {
        notes.push("Live IEM NEXRAD composite reflectivity");
      } else if (overlay === "future") {
        notes.push("HRRR simulated future radar (IEM)");
      } else {
        notes.push("Tap any point on the map to inspect pixel data or save a spot.");
      }
      if (state.activeBasemap === "sat_winter") {
        notes.push("Winter sat: HLS Sentinel-2 (30m, Jan 22, 2025) over VIIRS (Feb 2, 2026)");
      } else if (state.activeBasemap === "sat_summer") {
        notes.push("Summer sat: USGS National Map orthoimagery");
      }
      if (slopeOn) notes.push("Slope: AWS Terrarium DEM");
      if (contoursOn) notes.push("Contours: USGS National Map");
      if (trailsOn) notes.push("Trails: OpenSnowMap / Waymarked Trails");
      if (landsOn) notes.push("Public Lands: USGS PAD-US v3.0 (zoom ≥ 9)");
      const terrainApi = getTerrainOverlaysApi();
      if (terrainApi && typeof terrainApi.getOverlayById === "function" && state.activeScoutingIds.size > 0) {
        const attrSet = new Set();
        const hints = [];
        for (const id of state.activeScoutingIds) {
          const cfg = terrainApi.getOverlayById(id);
          if (!cfg) continue;
          if (cfg.skiHint) hints.push(`${cfg.shortLabel || cfg.label}: ${cfg.skiHint}`);
          if (cfg.attribution) attrSet.add(cfg.attribution.replace(/<[^>]+>/g, ""));
        }
        if (hints.length) notes.push(hints.join(" · "));
        if (attrSet.size) notes.push([...attrSet].join(" · "));
      }
      noteEl.textContent = notes.join(" · ");
    }
    updateMapControlsDrawerUi();
  }

  const BASEMAP_KEYS = ["topo", "osm", "dark", "sat_summer", "sat_winter"];
  const BASEMAP_BTNS = {
    topo: "baseTopo",
    osm: "baseOsm",
    dark: "baseDark",
    sat_summer: "baseSatSummer",
    sat_winter: "baseSatWinter"
  };

  function setBasemap(key) {
    if (!state.map) return;
    const target = BASEMAP_KEYS.includes(key) ? key : "topo";
    if (target === state.activeBasemap && state.baseLayers[target] && state.map.hasLayer(state.baseLayers[target])) {
      return;
    }
    BASEMAP_KEYS.forEach(k => {
      const layer = state.baseLayers[k];
      if (layer && state.map.hasLayer(layer)) state.map.removeLayer(layer);
    });
    if (target === "dark") {
      state.baseLayers.dark = state.addDarkBase();
    } else if (state.baseLayers[target]) {
      state.baseLayers[target].addTo(state.map);
    }
    state.activeBasemap = target;
    Object.entries(BASEMAP_BTNS).forEach(([k, id]) => {
      const el = document.getElementById(id);
      if (!el) return;
      const active = k === target;
      el.classList.toggle("active", active);
      el.setAttribute("aria-pressed", String(active));
    });
    updateMapLegend();
  }

  function initMap() {
    if (!window.L) return;
    const map = L.map("map", { scrollWheelZoom: false }).setView([42.68, -77.55], 7);
    state.map = map;

    const makeDarkFallback = () => L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}", {
      attribution: 'Tiles courtesy of the <a href="https://usgs.gov/" target="_blank" rel="noopener">U.S. Geological Survey</a>',
      className: "dark-raster-tiles",
      maxZoom: 16
    });

    const hasWebGL = () => {
      try {
        const c = document.createElement("canvas");
        return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl")));
      } catch {
        return false;
      }
    };

    const addDarkBase = () => {
      if (typeof L.maplibreGL === "function" && hasWebGL()) {
        try {
          const gl = L.maplibreGL({
            style: "https://tiles.openfreemap.org/styles/dark",
            interactive: false,
            pane: "tilePane",
            attribution: '<a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap contributors</a>'
          });
          gl.addTo(map);
          return gl;
        } catch (err) {
          console.warn("MapLibre dark layer unavailable, falling back to USGS Topo (dark filter):", err);
        }
      }
      const fb = makeDarkFallback();
      fb.addTo(map);
      return fb;
    };

    state.addDarkBase = addDarkBase;

    state.baseLayers.topo = L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}", {
      attribution: 'Tiles courtesy of the <a href="https://usgs.gov/" target="_blank" rel="noopener">U.S. Geological Survey</a>',
      maxZoom: 16
    });

    const osmBaseLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      maxZoom: 19
    });
    const hikingTrailsLayer = L.tileLayer("https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png", {
      attribution: 'Trails: <a href="https://hiking.waymarkedtrails.org/" target="_blank" rel="noopener">Waymarked Trails</a>',
      maxZoom: 18,
      opacity: 0.72
    });
    state.baseLayers.osm = L.layerGroup([osmBaseLayer, hikingTrailsLayer]);

    const makeSatLabelsLayer = () => L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
      attribution: 'Labels: Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      minZoom: 0,
      maxZoom: 18,
      opacity: 0.92
    });

    const satSummerBase = L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}", {
      attribution: 'USDA, <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">USGS The National Map</a>: Orthoimagery',
      minZoom: 0,
      maxNativeZoom: 16,
      maxZoom: 18
    });
    state.baseLayers.sat_summer = L.layerGroup([satSummerBase, makeSatLabelsLayer()]);

    const satWinterViirs = L.tileLayer("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/2026-02-02/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg", {
      attribution: 'VIIRS: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a> (2026-02-02)',
      minZoom: 0,
      maxNativeZoom: 9,
      maxZoom: 18
    });
    const satWinterHls = L.tileLayer("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/HLS_S30_Nadir_BRDF_Adjusted_Reflectance/default/2025-01-22/GoogleMapsCompatible_Level12/{z}/{y}/{x}.png", {
      attribution: 'HLS Sentinel-2: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a> (30m, 2025-01-22)',
      minZoom: 0,
      maxNativeZoom: 12,
      maxZoom: 18
    });
    state.baseLayers.sat_winter = L.layerGroup([satWinterViirs, satWinterHls, makeSatLabelsLayer()]);

    // Toggleable raster overlays (usable over any basemap including Sat Summer / Sat Winter)
    if (ML && typeof ML.computeSlopeAspect === "function") {
      const SlopeAngleLayer = L.GridLayer.extend({
        createTile(coords, done) {
          const tile = document.createElement("canvas");
          const size = this.getTileSize();
          tile.width = size.x;
          tile.height = size.y;
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            try {
              const off = document.createElement("canvas");
              off.width = size.x;
              off.height = size.y;
              const octx = off.getContext("2d");
              octx.drawImage(img, 0, 0, size.x, size.y);
              const px = octx.getImageData(0, 0, size.x, size.y).data;
              const elev = new Float32Array(size.x * size.y);
              for (let i = 0, p = 0; i < elev.length; i++, p += 4) {
                elev[i] = ML.decodeTerrariumElevation(px[p], px[p + 1], px[p + 2]);
              }
              const n = Math.pow(2, coords.z);
              const latRad = Math.atan(Math.sinh(Math.PI * (1 - 2 * (coords.y + 0.5) / n)));
              const latDeg = latRad * 180 / Math.PI;
              const mpp = ML.metersPerPixelAtLat(latDeg, coords.z);
              const { slopes } = ML.computeSlopeAspect(elev, size.x, size.y, mpp);
              const ctx = tile.getContext("2d");
              const out = ctx.createImageData(size.x, size.y);
              for (let i = 0, p = 0; i < slopes.length; i++, p += 4) {
                const rgba = ML.slopeAngleToRgba(slopes[i]);
                out.data[p] = rgba[0];
                out.data[p + 1] = rgba[1];
                out.data[p + 2] = rgba[2];
                out.data[p + 3] = rgba[3];
              }
              ctx.putImageData(out, 0, 0);
            } catch {}
            done(null, tile);
          };
          img.onerror = () => done(null, tile);
          const url = ML.terrariumTileUrl(coords.x, coords.y, coords.z);
          if (!url) { done(null, tile); return tile; }
          img.src = url;
          return tile;
        }
      });
      state.slopeLayer = new SlopeAngleLayer({
        maxNativeZoom: ML.TERRARIUM_MAX_ZOOM || 14,
        maxZoom: 18,
        pane: "overlayPane",
        opacity: 0.72,
        attribution: "Slope: AWS Terrarium DEM"
      });
    }

    state.publicLandsLayer = L.geoJSON(null, {
      style(feature) {
        const st = ML ? ML.padusStyleForAccess(feature?.properties?.Pub_Access) : { color: "#10b981", fillColor: "#10b981", fillOpacity: 0.14, weight: 1.5 };
        return { color: st.color, fillColor: st.fillColor, fillOpacity: st.fillOpacity, weight: st.weight };
      },
      onEachFeature(feature, layer) {
        const p = feature?.properties || {};
        const st = ML ? ML.padusStyleForAccess(p.Pub_Access) : { label: p.Pub_Access || "Unknown" };
        const name = p.Unit_Nm || p.Mang_Name || "Protected Area";
        layer.bindTooltip(`<strong>${esc(name)}</strong><br>${esc(st.label)}${p.Mang_Name ? ` · ${esc(p.Mang_Name)}` : ""}`, { sticky: true });
      }
    });

    const refreshPublicLands = async () => {
      const cb = document.getElementById("togglePublicLands");
      if (!cb?.checked || !state.publicLandsLayer || !ML) return;
      if (map.getZoom() < 9) {
        state.publicLandsLayer.clearLayers();
        return;
      }
      const b = map.getBounds();
      const url = ML.buildPadusQueryUrl({
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth()
      }, { limit: 180 });
      if (!url) return;
      if (state.padusAbort) state.padusAbort.abort();
      const ctrl = new AbortController();
      state.padusAbort = ctrl;
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) return;
        const geo = await res.json();
        if (ctrl.signal.aborted || !cb.checked) return;
        state.publicLandsLayer.clearLayers();
        if (geo && Array.isArray(geo.features)) state.publicLandsLayer.addData(geo);
      } catch {}
    };

    const UsgsContoursLayer = L.TileLayer.extend({
      getTileUrl(coords) {
        const tileSize = this.getTileSize();
        const nwPoint = coords.scaleBy(tileSize);
        const sePoint = nwPoint.add(tileSize);
        const nw = L.CRS.EPSG3857.project(this._map.unproject(nwPoint, coords.z));
        const se = L.CRS.EPSG3857.project(this._map.unproject(sePoint, coords.z));
        return `https://carto.nationalmap.gov/arcgis/rest/services/contours/MapServer/export?bbox=${nw.x},${se.y},${se.x},${nw.y}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image`;
      }
    });
    state.contoursLayer = new UsgsContoursLayer("", {
      opacity: 0.85,
      maxZoom: 18,
      pane: "overlayPane",
      attribution: 'Contours: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">USGS National Map</a>'
    });

    const openSnowPistes = L.tileLayer("https://tiles.opensnowmap.org/pistes/{z}/{x}/{y}.png", {
      maxZoom: 18,
      opacity: 0.9,
      pane: "overlayPane",
      attribution: 'Pistes: <a href="https://www.opensnowmap.org/" target="_blank" rel="noopener">OpenSnowMap</a>'
    });
    const waymarkedHikingOverlay = L.tileLayer("https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png", {
      maxZoom: 17,
      opacity: 0.85,
      pane: "overlayPane",
      attribution: 'Trails: <a href="https://hiking.waymarkedtrails.org/" target="_blank" rel="noopener">Waymarked Trails</a>'
    });
    state.trailsOverlayLayer = L.layerGroup([openSnowPistes, waymarkedHikingOverlay]);

    setBasemap("topo");

    state.markersLayer = L.layerGroup().addTo(map);
    state.toursLayer = L.layerGroup();
    if (document.getElementById("toggleTours")?.checked) state.toursLayer.addTo(map);
    renderMapTourRoutes();

    const bindRasterOverlayToggle = (checkboxId, layerProp) => {
      const cb = document.getElementById(checkboxId);
      if (!cb) return;
      const sync = () => {
        const layer = state[layerProp];
        if (!layer) return;
        if (cb.checked) {
          if (!map.hasLayer(layer)) layer.addTo(map);
        } else {
          if (map.hasLayer(layer)) map.removeLayer(layer);
        }
        updateMapLegend();
      };
      sync();
      cb.addEventListener("change", sync);
    };
    bindRasterOverlayToggle("toggleSlope", "slopeLayer");
    bindRasterOverlayToggle("toggleContours", "contoursLayer");
    bindRasterOverlayToggle("toggleTrails", "trailsOverlayLayer");
    const landsCb = document.getElementById("togglePublicLands");
    landsCb?.addEventListener("change", () => {
      if (landsCb.checked) {
        if (!map.hasLayer(state.publicLandsLayer)) state.publicLandsLayer.addTo(map);
        refreshPublicLands();
      } else {
        if (state.padusAbort) state.padusAbort.abort();
        state.publicLandsLayer.clearLayers();
        if (map.hasLayer(state.publicLandsLayer)) map.removeLayer(state.publicLandsLayer);
      }
      updateMapLegend();
    });
    map.on("moveend", () => {
      clearTimeout(state.padusTimer);
      state.padusTimer = setTimeout(refreshPublicLands, 260);
    });

    // LANDFIRE LF2025 Forest Scouting / TreeMap overlays
    initScoutingOverlays(map);

    const updateToursOverlay = () => {
      if (!state.toursLayer) return;
      const enabled = document.getElementById("toggleTours")?.checked;
      if (enabled) {
        if (!map.hasLayer(state.toursLayer)) state.toursLayer.addTo(map);
      } else {
        if (map.hasLayer(state.toursLayer)) map.removeLayer(state.toursLayer);
      }
    };
    document.getElementById("toggleTours")?.addEventListener("change", updateToursOverlay);

    let overlayTimer = null;
    const updateSnodasOverlay = () => {
      const enabled = state.activeOverlay === "snodas";
      if (state.snodasOverlay) {
        map.removeLayer(state.snodasOverlay);
        state.snodasOverlay = null;
      }
      if (!enabled) return;
      const b = map.getBounds();
      const size = map.getSize();
      const w = Math.min(1200, Math.max(256, Math.round(size.x)));
      const h = Math.min(1200, Math.max(256, Math.round(size.y)));
      const bbox = `${b.getWest().toFixed(4)},${b.getSouth().toFixed(4)},${b.getEast().toFixed(4)},${b.getNorth().toFixed(4)}`;
      const url = `${NOAA_BASE}/export?bbox=${bbox}&bboxSR=4326&imageSR=3857&size=${w},${h}&format=png32&transparent=true&layers=show:0&f=image`;
      state.snodasOverlay = L.imageOverlay(url, b, { opacity: 0.52, interactive: false }).addTo(map);
    };
    state.updateSnodasOverlay = updateSnodasOverlay;

    // Dedicated pane above SNODAS/overlayPane (400) and below markers (600) so radar is never obscured
    const radarPane = map.createPane("radarPane");
    radarPane.style.zIndex = "450";
    radarPane.style.pointerEvents = "none";

    const updateRadarOverlay = () => {
      const enabled = state.activeOverlay === "radar";
      if (state.radarOverlay) {
        map.removeLayer(state.radarOverlay);
        state.radarOverlay = null;
      }
      if (!enabled) return;
      state.radarOverlay = L.tileLayer(NEXRAD_TILE_URL, {
        pane: "radarPane",
        opacity: 0.62,
        maxNativeZoom: 12,
        maxZoom: 16,
        attribution: '<a href="https://mesonet.agron.iastate.edu/" target="_blank" rel="noopener">IEM NEXRAD</a>'
      }).addTo(map);
    };

    // Opt-in Future Radar overlay (IEM HRRR simulated reflectivity via cached TMS, lazy-loaded)
    const frBar = document.getElementById("futureRadarBar");
    const frPlayBtn = document.getElementById("futureRadarPlayBtn");
    const frSlider = document.getElementById("futureRadarSlider");
    const frTicks = document.getElementById("futureRadarTicks");
    const frLabel = document.getElementById("futureRadarLabel");
    const frValid = document.getElementById("futureRadarValid");
    const frStatus = document.getElementById("futureRadarStatus");
    const frLegend = document.getElementById("futureRadarLegend");
    const frProdRefp = document.getElementById("frProdRefp");
    const frProdRefd = document.getElementById("frProdRefd");
    const frState = state.futureRadar;
    const playIconSvg = `<svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M2.5 1.5l7.5 4.5-7.5 4.5z"/></svg>`;
    const pauseIconSvg = `<svg width="10" height="10" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><rect x="2" y="1.5" width="3" height="9" rx="0.6"/><rect x="7" y="1.5" width="3" height="9" rx="0.6"/></svg>`;

    const syncFutureRadarLegend = () => {
      if (frProdRefp) frProdRefp.classList.toggle("active", frState.product === "refp");
      if (frProdRefd) frProdRefd.classList.toggle("active", frState.product === "refd");
      if (!frLegend) return;
      if (frState.product === "refd") {
        frLegend.setAttribute("aria-label", "Reflectivity scale");
        frLegend.innerHTML = `<span class="precip-chip">Light</span><i class="precip-dot precip-dbz" aria-hidden="true"></i><span class="precip-chip">Heavy</span>`;
      } else {
        frLegend.setAttribute("aria-label", "Precipitation type legend");
        frLegend.innerHTML = `<span class="precip-chip"><i class="precip-dot precip-rain" aria-hidden="true"></i>Rain</span><span class="precip-chip"><i class="precip-dot precip-mix" aria-hidden="true"></i>Mix</span><span class="precip-chip"><i class="precip-dot precip-snow" aria-hidden="true"></i>Snow</span>`;
      }
    };

    const syncFutureRadarTicks = () => {
      if (!frTicks || !frState.frames.length) return;
      const maxH = frState.frames[frState.frames.length - 1].hour;
      const q1 = Math.max(2, Math.round(maxH / 3));
      const q2 = Math.max(q1 + 1, Math.round((2 * maxH) / 3));
      const vals = maxH >= 6 ? [1, q1, q2, maxH] : [1, maxH];
      frTicks.innerHTML = vals.map(v => `<span>+${v}h</span>`).join("");
    };

    const updateFutureRadarUi = () => {
      const frame = frState.frames[frState.index] || null;
      const meta = frState.initMetaByProduct[frState.product] || null;
      if (frSlider && frame) {
        frSlider.value = String(frame.hour);
      }
      if (frLabel) {
        frLabel.textContent = frame ? frame.label : "+1h";
      }
      if (frValid) {
        frValid.textContent = frame?.validLabel ? `~${frame.validLabel}` : "\u00a0";
      }
      if (frPlayBtn) {
        frPlayBtn.innerHTML = frState.playing ? `${pauseIconSvg} Pause` : `${playIconSvg} Play`;
        frPlayBtn.setAttribute("aria-pressed", String(frState.playing));
        frPlayBtn.setAttribute("aria-label", frState.playing ? "Pause future radar loop" : "Play future radar loop");
      }
      if (frStatus && FR) {
        const txt = FR.formatRadarStatus({
          hour: frame?.hour,
          forecastHour: frame?.forecastHour,
          validLabel: frame?.validLabel,
          initLabel: meta?.initLabel,
          product: frState.product,
          loading: frState.loading,
          errorState: frState.errorState,
          frameCount: frState.frames.length
        });
        // Always populate single-line fixed-height status row so bar elements never shift/bounce
        frStatus.textContent = txt;
        frStatus.title = txt;
        frStatus.classList.toggle("is-loading", frState.loading && frState.errorState === "ok");
        frStatus.classList.toggle("is-degraded", frState.errorState === "degraded");
        frStatus.classList.toggle("is-unavailable", frState.errorState === "unavailable");
      }
      syncFutureRadarLegend();
    };

    const clearFutureRadarTimers = () => {
      if (frState.timer != null) {
        clearTimeout(frState.timer);
        frState.timer = null;
      }
      if (frState.frameTimeout != null) {
        clearTimeout(frState.frameTimeout);
        frState.frameTimeout = null;
      }
    };

    const pauseFutureRadar = () => {
      frState.playing = false;
      if (frState.timer != null) {
        clearTimeout(frState.timer);
        frState.timer = null;
      }
      updateFutureRadarUi();
    };

    const removeFutureRadarLayers = () => {
      if (frState.pendingLayer) {
        map.removeLayer(frState.pendingLayer);
        frState.pendingLayer = null;
      }
      if (frState.activeLayer) {
        map.removeLayer(frState.activeLayer);
        frState.activeLayer = null;
      }
    };

    const scheduleNextFutureFrame = (delayMs) => {
      if (!frState.enabled || !frState.playing || !FR) return;
      if (frState.timer != null) clearTimeout(frState.timer);
      const wait = Math.max(150, Number.isFinite(delayMs) ? delayMs : FR.DEFAULT_FRAME_MS);
      frState.timer = setTimeout(() => {
        frState.timer = null;
        if (!frState.enabled || !frState.playing || !frState.frames.length) return;
        const nextIdx = FR.nextFrameIndex(frState.index, frState.frames.length);
        showFutureRadarFrame(nextIdx);
      }, wait);
    };

    const showFutureRadarFrame = (idx) => {
      if (!FR || !frState.enabled || !frState.frames.length) return;
      const safeIdx = Math.max(0, Math.min(frState.frames.length - 1, idx));
      const frame = frState.frames[safeIdx];
      const prodMeta = FR.PRODUCTS[FR.normalizeProduct(frState.product)];
      frState.index = safeIdx;
      const seq = ++frState.seq;
      const startedAt = Date.now();

      if (frState.frameTimeout != null) {
        clearTimeout(frState.frameTimeout);
        frState.frameTimeout = null;
      }
      if (frState.timer != null) {
        clearTimeout(frState.timer);
        frState.timer = null;
      }
      if (frState.pendingLayer) {
        map.removeLayer(frState.pendingLayer);
        frState.pendingLayer = null;
      }

      frState.loading = true;
      frState.errorState = "ok";
      updateFutureRadarUi();

      let tileLoaded = 0;
      let tileErrors = 0;
      let settled = false;

      const tileUrl = frame.tileUrl || FR.getTileUrlTemplate(prodMeta.key, frame.minutes);
      const nextLayer = L.tileLayer(tileUrl, {
        pane: "radarPane",
        opacity: 0.68,
        maxNativeZoom: 8,
        maxZoom: 14,
        attribution: prodMeta.attribution
      });

      const finishFrame = (fromTimeout = false) => {
        if (settled || seq !== frState.seq || !frState.enabled) return;
        settled = true;
        if (frState.frameTimeout != null) {
          clearTimeout(frState.frameTimeout);
          frState.frameTimeout = null;
        }
        const totalTiles = tileLoaded + tileErrors;
        const errState = fromTimeout && totalTiles === 0
          ? "unavailable"
          : FR.classifyErrorStatus(tileErrors, totalTiles);

        frState.loading = false;
        frState.errorState = errState;

        if (errState === "unavailable") {
          if (frState.pendingLayer === nextLayer) {
            map.removeLayer(nextLayer);
            frState.pendingLayer = null;
          }
          pauseFutureRadar();
          return;
        }

        const prev = frState.activeLayer;
        frState.activeLayer = nextLayer;
        frState.pendingLayer = null;
        if (prev && prev !== nextLayer) {
          map.removeLayer(prev);
        }
        updateFutureRadarUi();

        if (frState.playing) {
          const elapsed = Date.now() - startedAt;
          scheduleNextFutureFrame(Math.max(200, FR.DEFAULT_FRAME_MS - elapsed));
        }
      };

      nextLayer.on("tileload", () => {
        if (seq !== frState.seq || !frState.enabled) return;
        tileLoaded++;
      });

      nextLayer.on("tileerror", () => {
        if (seq !== frState.seq || !frState.enabled) return;
        tileErrors++;
        const errState = FR.classifyErrorStatus(tileErrors, tileLoaded + tileErrors);
        if (errState === "unavailable" && tileLoaded === 0 && tileErrors >= 2) {
          finishFrame(false);
        } else if (errState !== "ok" && frState.errorState !== errState) {
          frState.errorState = errState;
          updateFutureRadarUi();
        }
      });

      nextLayer.on("load", () => finishFrame(false));

      frState.pendingLayer = nextLayer;
      nextLayer.addTo(map);

      frState.frameTimeout = setTimeout(() => finishFrame(true), FR.FRAME_TIMEOUT_MS);
    };

    const rebuildFutureRadarFrames = () => {
      if (!FR) return;
      const meta = frState.initMetaByProduct[frState.product] || null;
      frState.frames = FR.buildFrames(FR.DEFAULT_MAX_HOUR, new Date(), {
        product: frState.product,
        initDate: meta?.initDate || null
      });
      frState.index = Math.max(0, Math.min(frState.frames.length - 1, frState.index));
      if (frSlider && frState.frames.length) {
        frSlider.min = String(frState.frames[0].hour);
        frSlider.max = String(frState.frames[frState.frames.length - 1].hour);
      }
      syncFutureRadarTicks();
    };

    const fetchFutureRadarMeta = async (product) => {
      if (!FR) return null;
      const prod = FR.PRODUCTS[FR.normalizeProduct(product)];
      try {
        const text = await httpGetText(prod.metaUrl, 8000);
        const parsed = FR.parseModelInitMeta(JSON.parse(text));
        if (parsed) frState.initMetaByProduct[prod.key] = parsed;
        return parsed;
      } catch {
        return null;
      }
    };

    const setFutureRadarProduct = async (product) => {
      if (!FR) return;
      const nextProd = FR.normalizeProduct(product);
      if (nextProd === frState.product) return;
      frState.product = nextProd;
      syncFutureRadarLegend();
      updateMapLegend();
      if (!frState.enabled) return;
      if (frState.playing) pauseFutureRadar();
      if (!frState.initMetaByProduct[nextProd]) {
        await fetchFutureRadarMeta(nextProd);
        if (!frState.enabled || frState.product !== nextProd) return;
      }
      rebuildFutureRadarFrames();
      showFutureRadarFrame(frState.index);
    };

    const setFutureRadarEnabled = async (enabled) => {
      if (!FR || !frBar) return;
      if (!enabled) {
        frState.seq++;
        frState.enabled = false;
        frState.playing = false;
        frState.loading = false;
        frState.errorState = "ok";
        clearFutureRadarTimers();
        removeFutureRadarLayers();
        frBar.classList.add("hidden");
        updateFutureRadarUi();
        return;
      }

      frState.enabled = true;
      frState.errorState = "ok";
      frBar.classList.remove("hidden");
      if (state.mapFullscreen) {
        setTimeout(() => map.invalidateSize(), 30);
      }
      // Show frames immediately if metadata is cached, or align with latest HRRR run first
      if (!frState.initMetaByProduct[frState.product]) {
        frState.loading = true;
        rebuildFutureRadarFrames();
        updateFutureRadarUi();
        await fetchFutureRadarMeta(frState.product);
        if (!frState.enabled) return;
      }
      rebuildFutureRadarFrames();
      showFutureRadarFrame(frState.index);
    };

    const overlayButtons = [
      { id: "overlayNone", overlay: "none" },
      { id: "overlaySnodas", overlay: "snodas" },
      { id: "overlayRadar", overlay: "radar" },
      { id: "overlayFutureRadar", overlay: "future" }
    ];

    const setActiveOverlay = (next) => {
      const target = ["none", "snodas", "radar", "future"].includes(next) ? next : "none";
      state.activeOverlay = target;

      overlayButtons.forEach(({ id, overlay }) => {
        const el = document.getElementById(id);
        if (!el) return;
        const active = overlay === target;
        el.classList.toggle("active", active);
        el.setAttribute("aria-checked", String(active));
      });

      if (target !== "snodas") {
        clearTimeout(overlayTimer);
        updateSnodasOverlay();
      }
      if (target !== "radar") {
        updateRadarOverlay();
      }
      if (target !== "future") {
        setFutureRadarEnabled(false);
      }

      if (target === "snodas") {
        updateSnodasOverlay();
      } else if (target === "radar") {
        updateRadarOverlay();
      } else if (target === "future") {
        setFutureRadarEnabled(true);
      }

      updateMapLegend();
    };

    overlayButtons.forEach(({ id, overlay }) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", () => setActiveOverlay(overlay));
    });
    if (frProdRefp) frProdRefp.addEventListener("click", () => setFutureRadarProduct("refp"));
    if (frProdRefd) frProdRefd.addEventListener("click", () => setFutureRadarProduct("refd"));
    if (frSlider) {
      frSlider.addEventListener("input", () => {
        if (!frState.enabled || !FR) return;
        const hour = FR.clampHour(frSlider.value);
        const idx = frState.frames.findIndex(f => f.hour === hour);
        if (idx >= 0) {
          if (frState.playing) pauseFutureRadar();
          showFutureRadarFrame(idx);
        }
      });
    }
    if (frPlayBtn) {
      frPlayBtn.addEventListener("click", () => {
        if (!frState.enabled || !FR || !frState.frames.length) return;
        if (frState.playing) {
          pauseFutureRadar();
          return;
        }
        frState.playing = true;
        if (frState.errorState === "unavailable") {
          showFutureRadarFrame(frState.index);
        } else {
          updateFutureRadarUi();
          if (!frState.loading) scheduleNextFutureFrame(200);
        }
      });
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && frState.playing) {
        pauseFutureRadar();
      }
    });

    map.on("moveend", () => {
      clearTimeout(overlayTimer);
      overlayTimer = setTimeout(updateSnodasOverlay, 220);
    });
    setActiveOverlay(state.activeOverlay);

    // Tap anywhere to drop an unsaved pin (with on-demand X-Ray pixel inspection + Save)
    const openProbePopupAt = (lat, lng, labelText = null) => {
      if (state.probeMarker) {
        map.removeLayer(state.probeMarker);
        state.probeMarker = null;
      }
      const marker = L.circleMarker([lat, lng], {
        radius: 7, color: "#fff", weight: 2, fillColor: "#f5a623", fillOpacity: 0.9
      }).addTo(map);
      state.probeMarker = marker;

      const wrap = document.createElement("div");
      wrap.style.minWidth = "225px";
      wrap.innerHTML = `
        <div style="font-weight:700; font-size:13px;">${esc(labelText || `${lat.toFixed(4)}, ${lng.toFixed(4)}`)}</div>
        <div class="meta-line" style="margin:3px 0 7px;">${labelText ? `${lat.toFixed(4)}, ${lng.toFixed(4)} · ` : ""}Unsaved point</div>
        <div data-xray-out="1"></div>
        <div style="display:flex; gap:6px; margin-top:8px;">
          <button type="button" class="btn btn-sm" style="flex:1; justify-content:center;" data-xray-btn="1">Inspect Pixel</button>
          <button type="button" class="btn btn-primary btn-sm" style="flex:1; justify-content:center;" data-save-pin="1">+ Save Spot</button>
        </div>
      `;
      wrap.querySelector("[data-save-pin]").addEventListener("click", () => {
        map.closePopup();
        openPlaceModal(null, { lat, lon: lng });
      });
      const xrayBtn = wrap.querySelector("[data-xray-btn]");
      const xrayOut = wrap.querySelector("[data-xray-out]");
      xrayBtn.addEventListener("click", async () => {
        xrayBtn.disabled = true;
        xrayBtn.textContent = "Inspecting…";
        xrayOut.innerHTML = `<div class="meta-line">Querying SNODAS, elevation &amp; LANDFIRE…</div>`;
        const terrainApi = getTerrainOverlaysApi();
        const jobs = {
          snodas: fetchSnodasPoint(lat, lng).catch(() => null),
          elev: fetchElevationsForPoints([[lat, lng]]).catch(() => null),
          cc: terrainApi?.buildIdentifyUrl ? fetch(terrainApi.buildIdentifyUrl("cc", lat, lng)).then(r => r.json()).catch(() => null) : Promise.resolve(null),
          cbh: terrainApi?.buildIdentifyUrl ? fetch(terrainApi.buildIdentifyUrl("cbh", lat, lng)).then(r => r.json()).catch(() => null) : Promise.resolve(null),
          evc: terrainApi?.buildIdentifyUrl ? fetch(terrainApi.buildIdentifyUrl("evc", lat, lng)).then(r => r.json()).catch(() => null) : Promise.resolve(null),
          fbfm40: terrainApi?.buildIdentifyUrl ? fetch(terrainApi.buildIdentifyUrl("fbfm40", lat, lng)).then(r => r.json()).catch(() => null) : Promise.resolve(null)
        };
        const [sn, elevArr, ccJ, cbhJ, evcJ, fbfmJ] = await Promise.all([jobs.snodas, jobs.elev, jobs.cc, jobs.cbh, jobs.evc, jobs.fbfm40]);
        const elevVal = Array.isArray(elevArr) && Number.isFinite(elevArr[0]) ? elevFromM(elevArr[0]) : "—";
        const snVal = sn?.depthM != null ? `${depthFromM(sn.depthM, 1)}${sn.sweMm != null ? ` (SWE ${precipFromMm(sn.sweMm)})` : ""}` : "—";
        const fmtLf = (id, j) => terrainApi?.formatIdentifyValue ? terrainApi.formatIdentifyValue(id, j?.value) : (j?.value ?? "—");
        xrayOut.innerHTML = `<dl class="xray-grid">
          <dt>Elev</dt><dd>${esc(elevVal)}</dd>
          <dt>SNODAS</dt><dd>${esc(snVal)}</dd>
          <dt>Canopy</dt><dd>${esc(fmtLf("cc", ccJ))}</dd>
          <dt>Base Ht</dt><dd>${esc(fmtLf("cbh", cbhJ))}</dd>
          <dt>Veg</dt><dd>${esc(fmtLf("evc", evcJ))}</dd>
          <dt>Fuels</dt><dd>${esc(fmtLf("fbfm40", fbfmJ))}</dd>
        </dl>`;
        xrayBtn.textContent = "Re-inspect";
        xrayBtn.disabled = false;
      });

      const popup = L.popup({ closeButton: true, maxWidth: 280 })
        .setLatLng([lat, lng])
        .setContent(wrap)
        .openOn(map);

      popup.on("remove", () => {
        if (state.probeMarker === marker) {
          map.removeLayer(marker);
          state.probeMarker = null;
        }
      });
    };
    state.openProbePopupAt = openProbePopupAt;

    map.on("click", (e) => {
      const { lat, lng } = e.latlng;
      if (state.tourDraw.active) {
        if (!state.recordingGps) appendTourDrawPoint(lat, lng);
        return;
      }
      openProbePopupAt(lat, lng);
    });

    // Live GPS button & Search bar (3A) & Layers drawer toggle (2A)
    initMapSearch(map);
    updateMapControlsDrawerUi();
    document.getElementById("mapControlsToggleBtn")?.addEventListener("click", () => {
      state.mapControlsCollapsed = !state.mapControlsCollapsed;
      try { localStorage.setItem(MAP_CONTROLS_COLLAPSED_KEY, state.mapControlsCollapsed ? "1" : "0"); } catch {}
      updateMapControlsDrawerUi();
      setTimeout(() => map.invalidateSize(), 60);
    });
    document.getElementById("mapGpsBtn")?.addEventListener("click", async () => {
      const loc = await requestUserLocation().catch(() => null);
      if (!loc) { showToast("GPS location unavailable."); return; }
      const icon = L.divIcon({ className: "", html: `<div class="gps-pulse-dot"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] });
      if (state.gpsMarker) state.gpsMarker.setLatLng([loc.lat, loc.lon]);
      else state.gpsMarker = L.marker([loc.lat, loc.lon], { icon, interactive: false }).addTo(map);
      map.flyTo([loc.lat, loc.lon], Math.max(map.getZoom(), 13), { duration: 0.6 });
    });

    renderMapMarkers();
  }

  function initMapSearch(map) {
    const input = document.getElementById("mapSearchInput");
    const clearBtn = document.getElementById("mapSearchClearBtn");
    const resultsEl = document.getElementById("mapSearchResults");
    if (!input || !resultsEl || !ML) return;

    const closeResults = () => {
      resultsEl.classList.add("hidden");
      input.setAttribute("aria-expanded", "false");
    };

    const renderResults = (items) => {
      if (!items.length) {
        resultsEl.innerHTML = `<div class="meta-line" style="padding:8px 10px;">No matches found.</div>`;
        resultsEl.classList.remove("hidden");
        input.setAttribute("aria-expanded", "true");
        return;
      }
      resultsEl.innerHTML = items.map((it, i) => `
        <button type="button" class="map-search-item" role="option" data-search-idx="${i}">
          <span style="min-width:0;">
            <div style="font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(it.label)}</div>
            ${it.sublabel ? `<div class="map-search-item-sub">${esc(it.sublabel)}</div>` : ""}
          </span>
          <span class="map-search-kind">${esc(it.kind)}</span>
        </button>`).join("");
      resultsEl.classList.remove("hidden");
      input.setAttribute("aria-expanded", "true");
      resultsEl.querySelectorAll("[data-search-idx]").forEach(btn => {
        btn.addEventListener("click", () => {
          const item = items[Number(btn.dataset.searchIdx)];
          if (!item) return;
          closeResults();
          input.value = item.label;
          if (clearBtn) clearBtn.classList.remove("hidden");
          if (item.kind === "pin" && item.id) {
            showSiteOnMap(item.id);
          } else if (item.kind === "tour" && item.id) {
            focusTourOnMap(item.id);
          } else {
            map.flyTo([item.lat, item.lon], item.zoom || 13, { duration: 0.6 });
            setTimeout(() => {
              if (typeof state.openProbePopupAt === "function") {
                state.openProbePopupAt(item.lat, item.lon, item.label);
              }
            }, 620);
          }
        });
      });
    };

    const runSearch = async () => {
      const q = input.value.trim();
      if (clearBtn) clearBtn.classList.toggle("hidden", !q);
      if (q.length < 2) { closeResults(); return; }

      const coords = ML.parseLatLonQuery(q);
      if (coords) {
        renderResults([{ kind: "coords", label: `${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`, sublabel: "Jump to coordinates", lat: coords.lat, lon: coords.lon, zoom: 13 }]);
        return;
      }

      const local = ML.searchLocalItems(q, state.places, getAllTours(), 5);
      if (local.length) renderResults(local);

      const seq = ++state.searchSeq;
      const center = map.getCenter();
      const url = ML.buildPhotonUrl(q, { limit: 6, lat: center.lat, lon: center.lng });
      if (!url) return;
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const geo = await res.json();
        if (seq !== state.searchSeq) return;
        const remote = ML.normalizePhotonResults(geo, 6);
        renderResults([...local, ...remote]);
      } catch {
        if (!local.length) renderResults([]);
      }
    };

    input.addEventListener("input", () => {
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(runSearch, 240);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { closeResults(); input.blur(); }
      else if (e.key === "Enter") {
        e.preventDefault();
        const first = resultsEl.querySelector("[data-search-idx]");
        if (first) first.click();
        else runSearch();
      }
    });
    clearBtn?.addEventListener("click", () => {
      input.value = "";
      clearBtn.classList.add("hidden");
      closeResults();
      input.focus();
    });
    document.addEventListener("click", (e) => {
      if (!resultsEl.contains(e.target) && e.target !== input) closeResults();
    });
  }

  function initScoutingOverlays(map) {
    const listEl = document.getElementById("scoutingLayerList");
    const countEl = document.getElementById("scoutingActiveCount");
    const menuEl = document.getElementById("scoutingMenu");
    const clearBtn = document.getElementById("scoutingClearBtn");
    const treeLink = document.getElementById("treemapExplorerLink");
    const terrainApi = getTerrainOverlaysApi();

    if (treeLink && terrainApi?.TREEMAP_EXPLORER_URL) {
      treeLink.href = terrainApi.TREEMAP_EXPLORER_URL;
    }

    const syncScoutingBadge = () => {
      const n = state.activeScoutingIds.size;
      if (countEl) {
        countEl.textContent = String(n);
        countEl.classList.toggle("hidden", n === 0);
      }
      if (menuEl) menuEl.classList.toggle("has-active", n > 0);
      if (clearBtn) clearBtn.disabled = n === 0;
    };

    if (!listEl) return;
    const overlays = (terrainApi && typeof terrainApi.listOverlays === "function")
      ? terrainApi.listOverlays()
      : [];

    if (!overlays.length || typeof terrainApi?.buildTileUrl !== "function") {
      listEl.innerHTML = `<div class="meta-line">LANDFIRE LF2025 overlays unavailable (<code>js/terrain-overlays.js</code> not loaded).</div>`;
      syncScoutingBadge();
      return;
    }

    const LandfireLayer = L.TileLayer.extend({
      getTileUrl(coords) {
        const api = getTerrainOverlaysApi();
        if (!api || typeof api.buildTileUrl !== "function") return "";
        return api.buildTileUrl(this.options.overlayId, coords.x, coords.y, coords.z);
      }
    });

    state.scoutingLayers.clear();
    listEl.innerHTML = overlays.map(cfg => {
      const layer = new LandfireLayer("", {
        overlayId: cfg.id,
        maxNativeZoom: 14,
        maxZoom: 18,
        pane: "overlayPane",
        opacity: Number.isFinite(cfg.defaultOpacity) ? cfg.defaultOpacity : 0.62,
        attribution: cfg.attribution || ""
      });
      state.scoutingLayers.set(cfg.id, layer);
      const checked = state.activeScoutingIds.has(cfg.id) ? " checked" : "";
      return `<label class="scouting-layer-item">
        <input type="checkbox" data-scouting-id="${esc(cfg.id)}"${checked}>
        <span class="scouting-layer-copy">
          <span class="scouting-layer-title">${esc(cfg.label || cfg.shortLabel || cfg.id)}</span>
          <span class="scouting-layer-hint">${esc(cfg.skiHint || cfg.description || "")}</span>
        </span>
      </label>`;
    }).join("");

    listEl.querySelectorAll("input[data-scouting-id]").forEach(cb => {
      cb.addEventListener("change", () => {
        const id = cb.dataset.scoutingId;
        const layer = state.scoutingLayers.get(id);
        if (!layer) return;
        if (cb.checked) {
          state.activeScoutingIds.add(id);
          if (!map.hasLayer(layer)) layer.addTo(map);
        } else {
          state.activeScoutingIds.delete(id);
          if (map.hasLayer(layer)) map.removeLayer(layer);
        }
        syncScoutingBadge();
        updateMapLegend();
      });
    });

    clearBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      for (const id of [...state.activeScoutingIds]) {
        const layer = state.scoutingLayers.get(id);
        if (layer && map.hasLayer(layer)) map.removeLayer(layer);
      }
      state.activeScoutingIds.clear();
      listEl.querySelectorAll("input[data-scouting-id]").forEach(cb => { cb.checked = false; });
      syncScoutingBadge();
      updateMapLegend();
    });

    const positionScoutingPopover = () => {
      const pop = menuEl?.querySelector(".scouting-popover");
      const mapHead = menuEl?.closest(".map-head");
      if (!pop || !menuEl?.open || !mapHead) return;
      pop.style.left = "";
      pop.style.right = "";
      pop.style.transform = "";
      if (window.matchMedia("(max-width: 768px)").matches) return;
      const headRect = mapHead.getBoundingClientRect();
      const popRect = pop.getBoundingClientRect();
      const pad = 10;
      if (popRect.left < headRect.left + pad) {
        const shift = (headRect.left + pad) - popRect.left;
        pop.style.transform = `translateX(${Math.round(shift)}px)`;
      } else if (popRect.right > headRect.right - pad) {
        const shift = popRect.right - (headRect.right - pad);
        pop.style.transform = `translateX(${-Math.round(shift)}px)`;
      }
    };
    menuEl?.addEventListener("toggle", () => {
      if (menuEl.open) requestAnimationFrame(positionScoutingPopover);
    });
    window.addEventListener("resize", () => {
      if (menuEl?.open) positionScoutingPopover();
    });

    document.addEventListener("click", (e) => {
      if (menuEl && menuEl.open && !menuEl.contains(e.target)) {
        menuEl.open = false;
      }
    });

    syncScoutingBadge();
  }

  function clearSiteHighlight() {
    if (state.siteHighlightTimer != null) {
      clearTimeout(state.siteHighlightTimer);
      state.siteHighlightTimer = null;
    }
    if (state.sitePanTimer != null) {
      clearTimeout(state.sitePanTimer);
      state.sitePanTimer = null;
    }
    if (state.siteHighlightLayer && state.map) {
      state.map.removeLayer(state.siteHighlightLayer);
    }
    state.siteHighlightLayer = null;
    const prevId = state.highlightedSiteId;
    state.highlightedSiteId = null;
    if (prevId && state.markerById.has(prevId)) {
      const prevMarker = state.markerById.get(prevId);
      prevMarker.setStyle({ radius: 8, color: "#0c141b", weight: 2 });
      const tt = prevMarker.getTooltip();
      if (tt) {
        tt.options.className = "pin-label";
        const ttEl = tt.getElement();
        if (ttEl) ttEl.classList.remove("is-highlighted");
      }
    }
  }

  function applySiteHighlightVisuals(place) {
    if (!state.map || !place) return;
    if (state.siteHighlightLayer) {
      state.map.removeLayer(state.siteHighlightLayer);
      state.siteHighlightLayer = null;
    }
    state.siteHighlightLayer = L.marker([place.lat, place.lon], {
      icon: L.divIcon({
        className: "site-pulse-icon",
        html: `<div class="site-pulse"></div>`,
        iconSize: [48, 48],
        iconAnchor: [24, 24]
      }),
      interactive: false,
      keyboard: false
    }).addTo(state.map);

    const marker = state.markerById.get(place.id);
    if (marker) {
      marker.setStyle({ radius: 10, color: "#ffffff", weight: 3 });
      marker.bringToFront();
      const tt = marker.getTooltip();
      if (tt) {
        tt.options.className = "pin-label is-highlighted";
        marker.openTooltip();
        const ttEl = tt.getElement();
        if (ttEl) ttEl.classList.add("is-highlighted");
      }
    }
  }

  function closeOverlayAndOpenMapFullscreen(backdropId, closeFn) {
    const wasOpen = Boolean(document.getElementById(backdropId)?.classList.contains("open"));
    if (wasOpen) {
      closeFn({ fromPop: !state.mapFullscreen && Boolean(state.map) });
    }
    if (!state.map) return false;
    if (!state.mapFullscreen) {
      setMapFullscreen(true, { replaceHistory: wasOpen });
    }
    return true;
  }

  function showSiteOnMap(id) {
    const place = state.places.find(p => p.id === id);
    if (!place) return;

    const mapReady = closeOverlayAndOpenMapFullscreen("detailBackdrop", closeDetail);

    if (state.prefs.view === "tours" || state.prefs.view === "tracks") {
      state.prefs.view = "cards";
      savePrefs();
      renderAll();
    }

    if (!mapReady) return;

    clearSiteHighlight();
    state.highlightedSiteId = place.id;
    state.hasFitBounds = true;
    applySiteHighlightVisuals(place);

    if (!state.mapFullscreen) {
      document.getElementById("mapCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    const reducedMotion = typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const targetZoom = Math.max(state.map.getZoom(), 11);

    state.sitePanTimer = setTimeout(() => {
      state.sitePanTimer = null;
      if (!state.map || state.highlightedSiteId !== place.id) return;
      state.map.invalidateSize();
      if (reducedMotion) {
        state.map.setView([place.lat, place.lon], targetZoom, { animate: false });
      } else {
        state.map.flyTo([place.lat, place.lon], targetZoom, { duration: 0.7 });
      }
      applySiteHighlightVisuals(place);
    }, 120);

    state.siteHighlightTimer = setTimeout(() => {
      clearSiteHighlight();
    }, 6000);
  }

  function renderMapMarkers() {
    if (!state.map || !state.markersLayer) return;
    state.markersLayer.clearLayers();
    state.markerById.clear();
    const bounds = [];

    // Color scale calibrated from 0 to 20+ in (0.508 m)
    const colorForDepthM = (m) => {
      if (m == null) return "#98aec0";
      if (m >= 0.508) return "#c80032"; // 20+ in
      if (m >= 0.356) return "#ff6a00"; // 14+ in
      if (m >= 0.254) return "#fede00"; // 10+ in
      if (m >= 0.127) return "#4de0b2"; // 5+ in
      if (m >= 0.025) return "#7ec8f2"; // 1+ in
      return "#5e7487";
    };

    state.places.forEach(p => {
      const d = state.dataById[p.id];
      const primaryDepth = d?.snodas?.depthM != null ? d.snodas.depthM : d?.om?.current?.snowDepthM;
      const isHighlighted = state.highlightedSiteId === p.id;
      const marker = L.circleMarker([p.lat, p.lon], {
        radius: isHighlighted ? 10 : 8,
        color: isHighlighted ? "#ffffff" : "#0c141b",
        weight: isHighlighted ? 3 : 2,
        fillColor: colorForDepthM(primaryDepth),
        fillOpacity: 0.95
      }).addTo(state.markersLayer);

      const labelTxt = d ? `${p.name} · ${depthFromM(primaryDepth, 1)}` : p.name;
      marker.bindTooltip(labelTxt, {
        permanent: true,
        direction: "top",
        offset: [0, -8],
        className: isHighlighted ? "pin-label is-highlighted" : "pin-label"
      });
      marker.on("click", () => openDetail(p.id));
      state.markerById.set(p.id, marker);
      if (isHighlighted) {
        marker.bringToFront();
        marker.openTooltip();
      }
      bounds.push([p.lat, p.lon]);
    });

    if (bounds.length && !state.hasFitBounds) {
      state.map.fitBounds(bounds, { padding: [36, 36], maxZoom: 9 });
      state.hasFitBounds = true;
    }
  }

  function renderAll() {
    document.getElementById("unitImp").classList.toggle("active", isImp());
    document.getElementById("unitMet").classList.toggle("active", !isImp());
    document.getElementById("viewCards").classList.toggle("active", state.prefs.view === "cards");
    document.getElementById("viewTable").classList.toggle("active", state.prefs.view === "table");
    document.getElementById("viewTours").classList.toggle("active", state.prefs.view === "tours");
    document.getElementById("viewTracks")?.classList.toggle("active", state.prefs.view === "tracks");
    document.getElementById("modelSelect").value = state.prefs.model;
    document.getElementById("sortSelect").value = state.prefs.sort;
    updateMapLegend();

    const cacheBadge = document.getElementById("cacheBadge");
    if (cacheBadge) {
      if (state.omCachedTs) {
        cacheBadge.classList.remove("hidden");
        cacheBadge.textContent = `Cached ${U.fmtAge(state.omCachedTs)}`;
      } else if (state.snodasStaleCount > 0) {
        cacheBadge.classList.remove("hidden");
        cacheBadge.textContent = `SNODAS stale (${state.snodasStaleCount})`;
      } else {
        cacheBadge.classList.add("hidden");
        cacheBadge.textContent = "";
      }
    }

    if (state.lastUpdated) {
      const prefix = state.omCachedTs ? "Offline cache from" : "Updated";
      document.getElementById("updatedMeta").textContent =
        `${prefix} ${state.lastUpdated.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ${state.places.length} saved spots · Model: ${MODEL_META[state.prefs.model]?.label || state.prefs.model}`;
    }

    renderNwsBanner();
    renderKpis();
    renderPlaces();
    renderTours();
    renderTracks();
    renderMapMarkers();
    updateAlertsBadge();
  }

  // ---- Ski Tour Routes ----
  function getTracksApi() {
    return window.SnowBaseTracks || TR || null;
  }

  function getAllTours() {
    const deleted = new Set((state.deletedTourIds || []).map(String));
    const builtIn = (R.routes || []).filter(r => r && !deleted.has(String(r.id)));
    return [...builtIn, ...(state.customTours || [])];
  }

  function getExistingZoneNames({ excludeCustom = false } = {}) {
    const names = [];
    const seen = new Set();
    for (const r of getAllTours()) {
      const z = String(r?.zone || "").trim();
      if (!z || seen.has(z)) continue;
      if (excludeCustom && z === "Custom") continue;
      seen.add(z);
      names.push(z);
    }
    return names.sort((a, b) => a.localeCompare(b));
  }

  function getTrackMidpointFromLatLngs(pts) {
    if (!Array.isArray(pts) || !pts.length) return { lat: 0, lon: 0 };
    let sumLat = 0, sumLon = 0, n = 0;
    for (const p of pts) {
      const lat = Number(p?.[0]);
      const lon = Number(p?.[1]);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        sumLat += lat;
        sumLon += lon;
        n++;
      }
    }
    return n > 0 ? { lat: sumLat / n, lon: sumLon / n } : { lat: 0, lon: 0 };
  }

  function resolveNearestZoneInfo(lat, lon) {
    if (!T || typeof T.findNearestZone !== "function" || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return null;
    }
    try {
      return T.findNearestZone(lat, lon, getAllTours(), { excludeZones: ["Custom"] }) || null;
    } catch {
      return null;
    }
  }

  function deleteTourById(routeId) {
    if (routeId == null) return false;
    const key = String(routeId);
    const route = getTourById(key);
    if (!route) return false;
    const isCustom = Boolean(route.isCustom);
    const msg = isCustom
      ? `Delete custom tour "${route.name}" permanently?`
      : `Remove default tour "${route.name}"? You can restore it anytime from the Tracks tab.`;
    if (!window.confirm(msg)) return false;

    if (isCustom) {
      state.customTours = state.customTours.filter(r => String(r.id) !== key);
      saveCustomTours();
    } else {
      if (!state.deletedTourIds.includes(key)) {
        state.deletedTourIds.push(key);
        saveDeletedTourIds();
      }
    }
    delete state.tourSamplesById[key];
    if (String(state.highlightedTourId) === key) state.highlightedTourId = null;
    invalidateTourCaches();
    renderMapTourRoutes();
    renderTours();
    renderTracks();
    if (String(state.openTourId) === key) closeTourDetail();
    showToast(isCustom ? `Deleted "${route.name}"` : `Removed "${route.name}" (restorable in Tracks)`);
    return true;
  }

  function restoreDefaultTours() {
    if (!state.deletedTourIds.length) return;
    const count = state.deletedTourIds.length;
    state.deletedTourIds = [];
    saveDeletedTourIds();
    invalidateTourCaches();
    renderMapTourRoutes();
    renderTours();
    renderTracks();
    showToast(`Restored ${count} default ${count === 1 ? "tour" : "tours"}`);
  }

  function deletePlaceById(id) {
    if (!id) return false;
    const place = state.places.find(p => p.id === id);
    if (!place) return false;
    if (!window.confirm(`Delete "${place.name}"?`)) return false;
    if (state.highlightedSiteId === id) clearSiteHighlight();
    state.places = state.places.filter(p => p.id !== id);
    delete state.dataById[id];
    savePlaces();
    const openCount = (document.getElementById("placeBackdrop").classList.contains("open") ? 1 : 0)
      + (document.getElementById("detailBackdrop").classList.contains("open") ? 1 : 0);
    closePlaceModal({ fromPop: true });
    closeDetail({ fromPop: true });
    if (openCount > 0) popOverlayHistory(openCount);
    state.hasFitBounds = false;
    renderAll();
    showToast(`Deleted "${place.name}"`);
    return true;
  }

  function renderTracks() {
    const wrap = document.getElementById("tracksWrap");
    if (!wrap) return;

    // Restore deleted built-in tours banner
    const banner = document.getElementById("deletedToursBanner");
    const bannerTxt = document.getElementById("deletedToursText");
    const delCount = state.deletedTourIds.length;
    if (banner) banner.classList.toggle("hidden", delCount === 0);
    if (bannerTxt && delCount > 0) {
      bannerTxt.textContent = `${delCount} default ${delCount === 1 ? "tour" : "tours"} deleted`;
    }

    // Populate import zone assignment mode selector while preserving choice
    const importSel = document.getElementById("importZoneMode");
    const existingZones = getExistingZoneNames({ excludeCustom: false });
    if (importSel) {
      const prev = importSel.value || "__auto__";
      const opts = [
        `<option value="__auto__">Auto (nearest existing zone)</option>`,
        `<option value="__keep__">Keep file zone / Custom</option>`,
        ...existingZones.filter(z => z !== "Custom").map(z => `<option value="${esc(z)}">Assign: ${esc(z)}</option>`)
      ];
      importSel.innerHTML = opts.join("");
      const hasPrev = [...importSel.options].some(o => o.value === prev);
      importSel.value = hasPrev ? prev : "__auto__";
    }

    // Custom tracks management list
    const countEl = document.getElementById("customTracksCount");
    const listEl = document.getElementById("customTracksList");
    const custom = state.customTours || [];
    if (countEl) {
      countEl.textContent = `${custom.length} ${custom.length === 1 ? "track" : "tracks"}`;
    }
    if (!listEl) return;
    if (!custom.length) {
      listEl.innerHTML = `<div class="meta-line" style="padding:8px 2px;">No custom tracks yet. Draw a track on the map or import a GPX/GeoJSON/JSON file above.</div>`;
      return;
    }

    const assignableZones = ["Custom", ...existingZones.filter(z => z !== "Custom")];
    listEl.innerHTML = custom.map(r => {
      const distTxt = isImp() ? `${Number(r.distanceMi || 0).toFixed(2)} mi` : `${Number(r.distanceKm || 0).toFixed(2)} km`;
      const curZone = r.zone || "Custom";
      const zoneOptions = assignableZones.includes(curZone)
        ? assignableZones
        : [curZone, ...assignableZones];
      const optsHtml = zoneOptions.map(z => `<option value="${esc(z)}"${z === curZone ? " selected" : ""}>${esc(z)}</option>`).join("");
      return `<div class="track-row" data-track-row="${esc(r.id)}">
        <div class="track-row-main">
          <div class="track-row-name">${esc(r.name)}</div>
          <div class="track-row-meta">${esc(distTxt)} · ${esc(elevFromM(r.reliefM))} relief · ${r.points || (r.latlngs?.length || 0)} pts${r.roundTrip ? " · RT" : ""}</div>
        </div>
        <div class="track-row-controls">
          <select class="ctrl-select track-zone-select" data-track-zone="${esc(r.id)}" aria-label="Zone for ${esc(r.name)}">${optsHtml}</select>
          <button type="button" class="btn btn-sm" data-track-open="${esc(r.id)}">Open</button>
          <button type="button" class="btn btn-sm" data-track-export="${esc(r.id)}">Export</button>
          <button type="button" class="btn btn-sm btn-danger" data-track-delete="${esc(r.id)}">Delete</button>
        </div>
      </div>`;
    }).join("");

    listEl.querySelectorAll("select[data-track-zone]").forEach(sel => {
      sel.addEventListener("change", () => {
        const key = String(sel.dataset.trackZone);
        const track = state.customTours.find(r => String(r.id) === key);
        if (!track) return;
        track.zone = sel.value || "Custom";
        saveCustomTours();
        invalidateTourCaches();
        renderMapTourRoutes();
        renderTours();
        renderTracks();
        showToast(`Moved "${track.name}" to ${track.zone}`);
      });
    });
    listEl.querySelectorAll("button[data-track-open]").forEach(btn => {
      btn.addEventListener("click", () => openTourDetail(btn.dataset.trackOpen));
    });
    listEl.querySelectorAll("button[data-track-export]").forEach(btn => {
      btn.addEventListener("click", () => openExportTracksModal({ mode: "single", routeId: btn.dataset.trackExport }));
    });
    listEl.querySelectorAll("button[data-track-delete]").forEach(btn => {
      btn.addEventListener("click", () => deleteTourById(btn.dataset.trackDelete));
    });
  }

  function getAllTourZones() {
    const map = new Map();
    const fallbackColors = ["#7bd8bc", "#93ccff", "#f7c36a", "#b9a4ff", "#f28482"];
    let colorIdx = 0;
    const activeRoutes = getAllTours();
    const counts = new Map();
    for (const r of activeRoutes) {
      const zName = r.zone || "Custom";
      counts.set(zName, (counts.get(zName) || 0) + 1);
    }
    for (const z of (R.zones || [])) {
      if (counts.has(z.name)) {
        map.set(z.name, { ...z, routeCount: counts.get(z.name) });
      }
    }
    for (const r of (state.customTours || [])) {
      const zName = r.zone || "Custom";
      if (!map.has(zName)) {
        map.set(zName, {
          name: zName,
          color: r.zoneColor || fallbackColors[colorIdx++ % fallbackColors.length],
          routeCount: counts.get(zName) || 0,
          isCustom: true
        });
      }
    }
    return [...map.values()];
  }

  function invalidateTourCaches() {
    state.tourZoneCentroids = null;
    state.toursZonesReady = false;
  }

  function getTourById(id) {
    if (id == null) return null;
    const key = String(id);
    return getAllTours().find(r => String(r.id) === key) || null;
  }

  // Fallback-safe track builders & serializers (uses window.SnowBaseTracks when loaded)
  function buildTrackFromPointsSafe(points, meta = {}) {
    const api = getTracksApi();
    if (api && typeof api.buildTrackFromPoints === "function") {
      const built = api.buildTrackFromPoints(points, meta);
      if (built) return { ...built, isCustom: true, note: meta.note || built.note || "" };
    }
    const cleanPts = (points || []).map(p => [Number(p[0]), Number(p[1]), Number.isFinite(p[2]) ? Number(p[2]) : null])
      .filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    const eles = (Array.isArray(meta.elevationsM) && meta.elevationsM.length === cleanPts.length)
      ? meta.elevationsM.map(v => Number.isFinite(Number(v)) ? Number(v) : 0)
      : cleanPts.map(p => Number.isFinite(p[2]) ? p[2] : 0);
    const hasEle = eles.some(v => v !== 0);
    let distKm = 0, vertGainM = 0, vertLossM = 0;
    const profile = [[0, eles[0] || 0, 0]];
    const slopes = [];
    for (let i = 1; i < cleanPts.length; i++) {
      const segKm = U.haversineKm(cleanPts[i - 1][0], cleanPts[i - 1][1], cleanPts[i][0], cleanPts[i][1]);
      distKm += segKm;
      const dE = (eles[i] || 0) - (eles[i - 1] || 0);
      if (dE > 0) vertGainM += dE;
      else vertLossM += Math.abs(dE);
      const deg = segKm > 0.001 ? Math.round(Math.atan2(Math.abs(dE), segKm * 1000) * 180 / Math.PI) : 0;
      slopes.push(deg);
      profile.push([Number(distKm.toFixed(4)), Math.round(eles[i] || 0), deg]);
    }
    slopes.sort((a, b) => a - b);
    const p90 = slopes.length ? slopes[Math.floor(slopes.length * 0.9)] : 0;
    const maxS = slopes.length ? slopes[slopes.length - 1] : 0;
    const avgS = slopes.length ? Math.round(slopes.reduce((a, b) => a + b, 0) / slopes.length) : 0;
    let minIdx = 0, maxIdx = 0;
    for (let i = 1; i < eles.length; i++) {
      if (eles[i] < eles[minIdx]) minIdx = i;
      if (eles[i] > eles[maxIdx]) maxIdx = i;
    }
    const minEleM = Math.round(eles[minIdx] || 0);
    const maxEleM = Math.round(eles[maxIdx] || 0);
    const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const zone = String(meta.zone || "Custom").trim() || "Custom";
    return {
      id,
      name: String(meta.name || "Custom Track").trim() || "Custom Track",
      zone,
      zoneColor: "#7bd8bc",
      note: String(meta.note || "").trim(),
      roundTrip: Boolean(meta.roundTrip),
      isCustom: true,
      points: cleanPts.length,
      distanceKm: Number(distKm.toFixed(3)),
      distanceMi: Number((distKm * 0.621371).toFixed(3)),
      minEleM,
      maxEleM,
      reliefM: Math.max(0, maxEleM - minEleM),
      vertGainM: Math.round(vertGainM),
      vertLossM: Math.round(vertLossM),
      p90SlopeDeg: p90,
      maxSlopeDeg: maxS,
      avgSlopeDeg: avgS,
      aspectLabel: "",
      elevSource: hasEle ? "open-meteo" : "flat",
      flags: ["custom"],
      basePt: [cleanPts[minIdx][0], cleanPts[minIdx][1]],
      topPt: [cleanPts[maxIdx][0], cleanPts[maxIdx][1]],
      latlngs: cleanPts.map((p, i) => [Number(p[0].toFixed(5)), Number(p[1].toFixed(5)), hasEle ? Math.round(eles[i]) : 0]),
      profile
    };
  }

  function serializeTracksForExport(routes, format) {
    const api = getTracksApi();
    const list = Array.isArray(routes) ? routes : [];
    const fmt = String(format || "gpx").toLowerCase();
    if (fmt === "gpx") {
      if (api && typeof api.tracksToGpx === "function") {
        return { text: api.tracksToGpx(list, "SnowBase Tours"), ext: "gpx", mime: "application/gpx+xml" };
      }
      const xmlEsc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      const trks = list.map(r => {
        const pts = (r.latlngs || []).map(p => {
          const ele = Number.isFinite(p[2]) ? `<ele>${Number(p[2]).toFixed(1)}</ele>` : "";
          return `      <trkpt lat="${Number(p[0]).toFixed(6)}" lon="${Number(p[1]).toFixed(6)}">${ele}</trkpt>`;
        }).join("\n");
        return `  <trk>\n    <name>${xmlEsc(r.name)}</name>\n    <type>${xmlEsc(r.zone || "Custom")}</type>\n    <trkseg>\n${pts}\n    </trkseg>\n  </trk>`;
      }).join("\n");
      return {
        text: `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="SnowBase" xmlns="http://www.topografix.com/GPX/1/1">\n${trks}\n</gpx>\n`,
        ext: "gpx",
        mime: "application/gpx+xml"
      };
    }
    if (fmt === "geojson") {
      if (api && typeof api.tracksToGeoJson === "function") {
        return { text: JSON.stringify(api.tracksToGeoJson(list), null, 2), ext: "geojson", mime: "application/geo+json" };
      }
      const fc = {
        type: "FeatureCollection",
        features: list.map(r => ({
          type: "Feature",
          properties: {
            id: r.id, name: r.name, zone: r.zone || "Custom", roundTrip: Boolean(r.roundTrip),
            distanceKm: r.distanceKm, reliefM: r.reliefM, note: r.note || "", isCustom: Boolean(r.isCustom)
          },
          geometry: {
            type: "LineString",
            coordinates: (r.latlngs || []).map(p => Number.isFinite(p[2]) ? [p[1], p[0], p[2]] : [p[1], p[0]])
          }
        }))
      };
      return { text: JSON.stringify(fc, null, 2), ext: "geojson", mime: "application/geo+json" };
    }
    if (api && typeof api.exportTracksJson === "function") {
      return { text: JSON.stringify(api.exportTracksJson(list), null, 2), ext: "json", mime: "application/json" };
    }
    return { text: JSON.stringify(list, null, 2), ext: "json", mime: "application/json" };
  }

  function updateTourDrawBar() {
    const bar = document.getElementById("tourDrawBar");
    const countEl = document.getElementById("drawPointCount");
    const distEl = document.getElementById("drawDistance");
    const undoBtn = document.getElementById("drawUndoBtn");
    const clearBtn = document.getElementById("drawClearBtn");
    const saveBtn = document.getElementById("drawSaveBtn");
    const mapCard = document.getElementById("mapCard");

    const pts = state.tourDraw.points;
    let distKm = 0;
    for (let i = 1; i < pts.length; i++) {
      distKm += U.haversineKm(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    }
    if (bar) bar.classList.toggle("hidden", !state.tourDraw.active);
    if (mapCard) mapCard.classList.toggle("is-drawing", state.tourDraw.active);
    if (countEl) countEl.textContent = `${pts.length} ${pts.length === 1 ? "pt" : "pts"}`;
    if (distEl) distEl.textContent = distFromKm(distKm);
    if (undoBtn) undoBtn.disabled = pts.length === 0;
    if (clearBtn) clearBtn.disabled = pts.length === 0;
    if (saveBtn) saveBtn.disabled = pts.length < 2;
  }

  function updateTourDrawGraphics() {
    if (!state.map) return;
    if (!state.tourDraw.group) {
      state.tourDraw.group = L.layerGroup().addTo(state.map);
    }
    state.tourDraw.group.clearLayers();
    state.tourDraw.markers = [];
    const pts = state.tourDraw.points;
    if (pts.length >= 2) {
      state.tourDraw.polyline = L.polyline(pts, {
        color: "#93ccff",
        weight: 4,
        opacity: 0.95,
        dashArray: "6 5",
        interactive: false
      }).addTo(state.tourDraw.group);
    } else {
      state.tourDraw.polyline = null;
    }
    pts.forEach((pt, idx) => {
      const m = L.marker(pt, {
        icon: L.divIcon({
          className: "",
          html: `<div class="draw-vertex-icon${idx === 0 ? " is-start" : ""}"></div>`,
          iconSize: idx === 0 ? [14, 14] : [12, 12],
          iconAnchor: idx === 0 ? [7, 7] : [6, 6]
        }),
        interactive: false,
        keyboard: false
      }).addTo(state.tourDraw.group);
      state.tourDraw.markers.push(m);
    });
    updateTourDrawBar();
  }

  function startTourDraw() {
    if (!state.map) {
      setNotice("Map is not initialized yet.");
      return;
    }
    if (state.map.closePopup) state.map.closePopup();
    document.getElementById("mapCard")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!state.mapFullscreen) setMapFullscreen(true);
    state.tourDraw.active = true;
    state.tourDraw.points = [];
    updateTourDrawGraphics();
    setTimeout(() => state.map && state.map.invalidateSize(), 80);
  }

  function stopTourDraw() {
    if (state.gpsWatchId != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(state.gpsWatchId);
      state.gpsWatchId = null;
    }
    state.recordingGps = false;
    const recBtn = document.getElementById("drawRecordBtn");
    if (recBtn) { recBtn.classList.remove("is-recording"); recBtn.textContent = "● Record GPS"; }
    const titleEl = document.getElementById("drawModeTitle");
    if (titleEl) titleEl.textContent = "Drawing Tour Track";
    const hintEl = document.getElementById("drawModeHint");
    if (hintEl) hintEl.textContent = "Tap map to add points";
    state.tourDraw.active = false;
    state.tourDraw.points = [];
    if (state.tourDraw.group && state.map) {
      state.tourDraw.group.clearLayers();
    }
    state.tourDraw.polyline = null;
    state.tourDraw.markers = [];
    updateTourDrawBar();
  }

  function toggleGpsTrackRecording() {
    const recBtn = document.getElementById("drawRecordBtn");
    const titleEl = document.getElementById("drawModeTitle");
    const hintEl = document.getElementById("drawModeHint");
    if (state.recordingGps) {
      if (state.gpsWatchId != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(state.gpsWatchId);
        state.gpsWatchId = null;
      }
      state.recordingGps = false;
      if (recBtn) { recBtn.classList.remove("is-recording"); recBtn.textContent = "● Record GPS"; }
      if (titleEl) titleEl.textContent = "Drawing Tour Track";
      if (hintEl) hintEl.textContent = "Recording paused — tap map or Save Track";
      return;
    }
    if (!navigator.geolocation) {
      showToast("GPS geolocation not supported on this device.");
      return;
    }
    state.recordingGps = true;
    if (recBtn) { recBtn.classList.add("is-recording"); recBtn.textContent = "■ Stop GPS"; }
    if (titleEl) titleEl.textContent = "Recording GPS Track";
    if (hintEl) hintEl.textContent = "Auto-adding points every >12 m";
    state.gpsWatchId = navigator.geolocation.watchPosition((pos) => {
      const { latitude, longitude } = pos.coords;
      const pts = state.tourDraw.points;
      if (pts.length > 0) {
        const prev = pts[pts.length - 1];
        const distKm = U.haversineKm(prev[0], prev[1], latitude, longitude);
        if (distKm < 0.012) return;
      }
      appendTourDrawPoint(latitude, longitude);
      if (state.map) {
        const icon = L.divIcon({ className: "", html: `<div class="gps-pulse-dot"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] });
        if (state.gpsMarker) state.gpsMarker.setLatLng([latitude, longitude]);
        else state.gpsMarker = L.marker([latitude, longitude], { icon, interactive: false }).addTo(state.map);
        state.map.panTo([latitude, longitude]);
      }
    }, () => {
      showToast("GPS signal lost or permission denied.");
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
  }

  function appendTourDrawPoint(lat, lng) {
    state.tourDraw.points.push([lat, lng]);
    updateTourDrawGraphics();
  }

  function undoTourDrawPoint() {
    if (!state.tourDraw.points.length) return;
    state.tourDraw.points.pop();
    updateTourDrawGraphics();
  }

  function clearTourDrawPoints() {
    state.tourDraw.points = [];
    updateTourDrawGraphics();
  }

  async function fetchElevationsForPoints(points) {
    if (!Array.isArray(points) || !points.length) return null;
    const chunkSize = 80;
    const out = [];
    for (let i = 0; i < points.length; i += chunkSize) {
      const chunk = points.slice(i, i + chunkSize);
      const lats = chunk.map(p => Number(p[0]).toFixed(5)).join(",");
      const lons = chunk.map(p => Number(p[1]).toFixed(5)).join(",");
      const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`;
      const text = await httpGetText(url, 8000);
      const json = JSON.parse(text);
      if (!Array.isArray(json?.elevation) || json.elevation.length !== chunk.length) return null;
      for (const v of json.elevation) {
        out.push(Number.isFinite(Number(v)) ? Number(v) : 0);
      }
    }
    return out;
  }

  function syncTrackSaveZoneUi(mid) {
    const sel = document.getElementById("trackSaveZoneSelect");
    const customInput = document.getElementById("trackSaveZoneCustom");
    const hintEl = document.getElementById("trackSaveZoneHint");
    if (!sel) return;
    const val = sel.value;
    if (customInput) customInput.classList.toggle("hidden", val !== "__new__");
    if (!hintEl) return;
    if (val === "__auto__") {
      const nearest = mid ? resolveNearestZoneInfo(mid.lat, mid.lon) : null;
      hintEl.textContent = nearest && nearest.zone
        ? `Will assign to ${nearest.zone} (${distFromKm(nearest.distKm)} away)`
        : `No existing zone found nearby — will assign to "Custom".`;
    } else if (val === "__new__") {
      hintEl.textContent = "Leave blank to use \"Custom\".";
    } else {
      hintEl.textContent = `Will assign to existing zone "${val}".`;
    }
  }

  function openTrackSaveModal() {
    if (state.tourDraw.points.length < 2) {
      showToast("Tap at least 2 points on the map first.");
      return;
    }
    const pts = state.tourDraw.points;
    let distKm = 0;
    for (let i = 1; i < pts.length; i++) {
      distKm += U.haversineKm(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    }
    const mid = getTrackMidpointFromLatLngs(pts);
    state.trackSaveMidpoint = mid;

    document.getElementById("trackSaveName").value = "";
    const sel = document.getElementById("trackSaveZoneSelect");
    const customInput = document.getElementById("trackSaveZoneCustom");
    if (customInput) customInput.value = "";
    if (sel) {
      const nearest = resolveNearestZoneInfo(mid.lat, mid.lon);
      const autoLbl = nearest && nearest.zone
        ? `Auto: ${nearest.zone} (${distFromKm(nearest.distKm)})`
        : "Auto (nearest zone)";
      const opts = [`<option value="__auto__">${esc(autoLbl)}</option>`];

      const allTours = getAllTours();
      if (T && typeof T.listZonesWithDistances === "function") {
        let zonesDist = [];
        try {
          zonesDist = T.listZonesWithDistances(mid.lat, mid.lon, allTours, { excludeZones: ["Custom"] }) || [];
        } catch {
          zonesDist = [];
        }
        if (zonesDist.length) {
          for (const z of zonesDist) {
            const dTxt = Number.isFinite(z.distKm) ? ` (${distFromKm(z.distKm)})` : "";
            opts.push(`<option value="${esc(z.zone)}">${esc(z.zone)}${esc(dTxt)}</option>`);
          }
        } else {
          for (const z of getExistingZoneNames({ excludeCustom: true })) {
            opts.push(`<option value="${esc(z)}">${esc(z)}</option>`);
          }
        }
      } else {
        for (const z of getExistingZoneNames({ excludeCustom: true })) {
          opts.push(`<option value="${esc(z)}">${esc(z)}</option>`);
        }
      }
      opts.push(`<option value="__new__">New / custom zone…</option>`);
      sel.innerHTML = opts.join("");
      sel.value = "__auto__";
    }
    syncTrackSaveZoneUi(mid);

    document.getElementById("trackSaveRT").checked = false;
    document.getElementById("trackSaveNote").value = "";
    document.getElementById("trackSaveMeta").textContent = `${pts.length} points · ${distFromKm(distKm)} · Will fetch elevation from Open-Meteo (falls back to flat if offline).`;
    const btn = document.getElementById("submitTrackSaveBtn");
    if (btn) { btn.disabled = false; btn.textContent = "Save Track"; }
    const backdrop = document.getElementById("trackSaveBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    backdrop.classList.add("open");
    if (!wasOpen) pushOverlayHistory("trackSave");
    document.getElementById("trackSaveName").focus();
  }

  function closeTrackSaveModal({ fromPop = false } = {}) {
    const backdrop = document.getElementById("trackSaveBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    backdrop.classList.remove("open");
    if (wasOpen && !fromPop) popOverlayHistory();
  }

  function syncExportScopeUi() {
    const isBulk = state.exportModalTarget.mode === "bulk";
    document.getElementById("exportTracksScopeWrap")?.classList.toggle("hidden", !isBulk);
    document.getElementById("exportScopeCustom")?.classList.toggle("active", state.exportModalTarget.scope === "custom");
    document.getElementById("exportScopeAll")?.classList.toggle("active", state.exportModalTarget.scope === "all");
    const subEl = document.getElementById("exportTracksSub");
    if (!subEl) return;
    if (!isBulk) {
      const r = getTourById(state.exportModalTarget.routeId);
      subEl.textContent = r ? `Exporting "${r.name}"` : "Choose format";
    } else {
      const n = state.exportModalTarget.scope === "custom" ? state.customTours.length : getAllTours().length;
      subEl.textContent = `${n} ${n === 1 ? "route" : "routes"} selected`;
    }
  }

  function openExportTracksModal({ mode = "bulk", routeId = null } = {}) {
    state.exportModalTarget = {
      mode,
      routeId,
      scope: state.customTours.length > 0 ? "custom" : "all"
    };
    syncExportScopeUi();
    const backdrop = document.getElementById("exportTracksBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    backdrop.classList.add("open");
    if (!wasOpen) pushOverlayHistory("exportTracks");
  }

  function closeExportTracksModal({ fromPop = false } = {}) {
    const backdrop = document.getElementById("exportTracksBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    backdrop.classList.remove("open");
    if (wasOpen && !fromPop) popOverlayHistory();
  }

  async function runTrackExport(format) {
    const tgt = state.exportModalTarget;
    let routes = [];
    let baseName = "snowbase-tracks";
    if (tgt.mode === "single") {
      const r = getTourById(tgt.routeId);
      if (!r) return;
      routes = [r];
      baseName = slugify(r.name || "tour-track");
    } else if (tgt.scope === "custom") {
      routes = state.customTours;
      baseName = "snowbase-custom-tours";
    } else {
      routes = getAllTours();
      baseName = "snowbase-all-tours";
    }
    if (!routes.length) {
      showToast("No routes available to export.");
      return;
    }
    const { text, ext, mime } = serializeTracksForExport(routes, format);
    const filename = `${baseName}.${ext}`;
    await exportTextFile(filename, text, mime);
    closeExportTracksModal();
    showToast(`Exported ${routes.length} ${routes.length === 1 ? "route" : "routes"} as ${ext.toUpperCase()}`);
  }

  function getTourLinkedPlace(route) {
    if (!T || !route) return { place: null, distKm: null, isNear: false };
    const found = T.findNearestPlace(route, state.places);
    if (!found) return { place: null, distKm: null, isNear: false };
    return {
      place: found.place,
      distKm: found.distKm,
      isNear: T.isNearSavedPlace(route, T.NEAR_PLACE_MAX_KM, found.distKm)
    };
  }

  function slopeColor(deg) {
    if (deg < 12) return "#7ec8f2";
    if (deg < 20) return "#56c596";
    if (deg < 27) return "#f5a623";
    return "#ef6f6c";
  }

  function getTourProjection(route) {
    if (!route || !T || typeof T.projectTourBase10d !== "function") return null;
    const link = getTourLinkedPlace(route);
    const ld = link.isNear && link.place ? state.dataById[link.place.id] : null;
    const sampled = state.tourSamplesById[route.id];
    const om = ld?.om || sampled?.om || null;

    let baseDepthM = null;
    let baseSource = "";
    const samples = sampled?.snodas?.samples;
    if (Array.isArray(samples) && samples.length) {
      const vals = samples.map(s => s?.snodas?.depthM).filter(v => Number.isFinite(v));
      if (vals.length) {
        baseDepthM = vals.reduce((a, b) => a + b, 0) / vals.length;
        baseSource = vals.length > 1 ? "Sampled SNODAS avg" : "Sampled SNODAS";
      }
    }
    if (baseDepthM == null && Number.isFinite(ld?.snodas?.depthM)) {
      baseDepthM = ld.snodas.depthM;
      baseSource = `${link.place.name} SNODAS`;
    }
    if (baseDepthM == null && Number.isFinite(om?.current?.snowDepthM)) {
      baseDepthM = om.current.snowDepthM;
      baseSource = ld?.om ? `${link.place.name} Open-Meteo` : "Route Open-Meteo";
    }
    if (baseDepthM == null) return null;

    const mid = getTourMidpoint(route);
    const pastDays = (Array.isArray(sampled?.aspectHistory) && sampled.aspectHistory.length ? sampled.aspectHistory : null)
      || (Array.isArray(ld?.aspectHistory) && ld.aspectHistory.length ? ld.aspectHistory : null)
      || getCachedAspectHistory(mid.lat, mid.lon, { allowStale: true })?.days
      || null;

    const proj = T.projectTourBase10d({ baseDepthM, om, route, pastDays });
    if (!proj) return null;
    return {
      ...proj,
      baseSource,
      forecastSource: om ? (ld?.om ? link.place.name : "route midpoint") : null,
      hasForecast: proj.days.length > 0
    };
  }

  function signedDepthFromM(m, digits = 1) {
    if (!Number.isFinite(m)) return "—";
    const eps = isImp() ? 0.00127 : 0.0005;
    if (Math.abs(m) < eps) return depthFromM(0, digits);
    return `${m > 0 ? "+" : ""}${depthFromM(m, digits)}`;
  }

  function renderTourBaseSparkline(proj) {
    if (!proj || !proj.hasForecast) return "";
    const W = 88, H = 24, pad = 2.5;
    const rawPts = [proj.rawStartM, ...proj.days.map(d => d.rawBaseM)];
    const adjPts = [proj.adjStartM, ...proj.days.map(d => d.adjBaseM)];
    const maxV = Math.max(0.05, ...rawPts, ...adjPts);
    const iw = W - pad * 2;
    const ih = H - pad * 2;
    const xOf = i => pad + (i / Math.max(1, adjPts.length - 1)) * iw;
    const yOf = v => pad + ih - (Math.max(0, v) / maxV) * ih;

    const rawPath = rawPts.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");
    const adjPath = adjPts.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");
    const areaPts = [
      `${xOf(0).toFixed(1)},${(pad + ih).toFixed(1)}`,
      ...adjPts.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`),
      `${xOf(adjPts.length - 1).toFixed(1)},${(pad + ih).toFixed(1)}`
    ].join(" ");
    const strokeCol = proj.aspect.tone === "good" ? "#4de0b2" : (proj.aspect.tone === "warn" ? "#f5a623" : "#7ec8f2");
    const lastX = xOf(adjPts.length - 1).toFixed(1);
    const lastY = yOf(adjPts[adjPts.length - 1]).toFixed(1);

    return `<svg class="tour-base-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <polygon points="${areaPts}" fill="${strokeCol}" fill-opacity="0.16"/>
      <path d="${rawPath}" fill="none" stroke="var(--muted)" stroke-width="1" stroke-dasharray="2 2" opacity="0.65"/>
      <path d="${adjPath}" fill="none" stroke="${strokeCol}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${lastX}" cy="${lastY}" r="2.1" fill="${strokeCol}"/>
    </svg>`;
  }

  function renderTourElevationChart(route) {
    const prof = route?.profile || [];
    if (prof.length < 2) return `<div class="meta-line">Elevation profile unavailable.</div>`;
    const W = 820, H = 185;
    const pad = { top: 24, right: 24, bottom: 34, left: 68 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;

    const maxDistKm = Math.max(0.05, prof[prof.length - 1][0]);
    const eles = prof.map(p => elevNumFromM(p[1]));
    const minE = Math.min(...eles);
    const maxE = Math.max(...eles);
    const ePad = Math.max(isImp() ? 60 : 20, (maxE - minE) * 0.1);
    const lo = Math.max(0, minE - ePad);
    const hi = maxE + ePad;
    const span = Math.max(10, hi - lo);

    const xOf = km => pad.left + (km / maxDistKm) * iw;
    const yOf = e => pad.top + ih - ((e - lo) / span) * ih;

    const areaPts = [
      `${xOf(prof[0][0]).toFixed(1)},${(pad.top + ih).toFixed(1)}`,
      ...prof.map((p, i) => `${xOf(p[0]).toFixed(1)},${yOf(eles[i]).toFixed(1)}`),
      `${xOf(prof[prof.length - 1][0]).toFixed(1)},${(pad.top + ih).toFixed(1)}`
    ].join(" ");

    let segs = "";
    for (let i = 0; i < prof.length - 1; i++) {
      const col = slopeColor(prof[i + 1][2] ?? prof[i][2] ?? 0);
      segs += `<line x1="${xOf(prof[i][0]).toFixed(1)}" y1="${yOf(eles[i]).toFixed(1)}" x2="${xOf(prof[i + 1][0]).toFixed(1)}" y2="${yOf(eles[i + 1]).toFixed(1)}" stroke="${col}" stroke-width="3.2" stroke-linecap="round"><title>${isImp() ? (prof[i + 1][0] * 0.621371).toFixed(2) + " mi" : prof[i + 1][0].toFixed(2) + " km"} · ${Math.round(eles[i + 1]).toLocaleString()} ${elevUnit()} · ${prof[i + 1][2]}°</title></line>`;
    }

    const ticks = 4;
    let xTicks = "";
    for (let i = 0; i <= ticks; i++) {
      const km = (maxDistKm * i) / ticks;
      const lbl = isImp() ? `${(km * 0.621371).toFixed(1)} mi` : `${km.toFixed(1)} km`;
      xTicks += `<text x="${xOf(km).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="12.5" fill="#98aec0">${lbl}</text>`;
    }

    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Route elevation and slope profile">
      <line x1="${pad.left}" y1="${pad.top}" x2="${W - pad.right}" y2="${pad.top}" stroke="#1e2e3b"/>
      <line x1="${pad.left}" y1="${pad.top + ih}" x2="${W - pad.right}" y2="${pad.top + ih}" stroke="#1e2e3b"/>
      <text x="${pad.left - 9}" y="${pad.top + 4.5}" text-anchor="end" font-size="12.5" fill="#98aec0">${Math.round(hi).toLocaleString()}</text>
      <text x="${pad.left - 9}" y="${pad.top + ih + 4.5}" text-anchor="end" font-size="12.5" fill="#98aec0">${Math.round(lo).toLocaleString()}</text>
      <text x="${pad.left}" y="${pad.top - 8}" text-anchor="start" font-size="12.5" fill="#98aec0">${elevUnit()}</text>
      <polygon points="${areaPts}" fill="rgba(75,170,226,0.12)"/>
      ${segs}
      ${xTicks}
    </svg>`;
  }

  function renderTourFreezeBandChart(om, route) {
    const days = om?.days || [];
    if (!days.length || !route) return `<div class="meta-line">Load live forecast data to compare freezing level against this route's elevation band.</div>`;
    const W = 820, H = 180;
    const pad = { top: 24, right: 24, bottom: 34, left: 68 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;

    const minE = elevNumFromM(route.minEleM);
    const maxE = elevNumFromM(route.maxEleM);
    const avgs = days.map(d => elevNumFromM(d.avgFreezeM));
    const allVals = [minE, maxE, ...avgs.filter(v => v != null)];
    const minV = Math.max(0, Math.min(...allVals) - (isImp() ? 450 : 140));
    const maxV = Math.max(...allVals) + (isImp() ? 650 : 200);
    const range = Math.max(100, maxV - minV);
    const yOf = v => pad.top + ih - ((v - minV) / range) * ih;
    const slotW = iw / days.length;

    const yTop = yOf(maxE);
    const yBot = yOf(minE);
    const bandH = Math.max(4, yBot - yTop);

    const pts = days.map((d, i) => avgs[i] == null ? null : ({
      x: pad.left + i * slotW + slotW / 2,
      y: yOf(avgs[i]),
      v: avgs[i],
      rawM: d.avgFreezeM,
      date: d.date
    })).filter(Boolean);
    const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const dots = pts.map(p => {
      const band = T.evaluateFreezeBand(p.rawM, route.minEleM, route.maxEleM);
      const col = band === "all_rain" ? "#ef6f6c" : (band === "mixed" ? "#f5a623" : "#7ec8f2");
      const tag = band === "all_rain" ? "above summit (thaw/rain)" : (band === "mixed" ? "inside route band (mixed)" : "below base (all snow)");
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.2" fill="${col}"><title>${esc(U.fmtDayShort(p.date))}: avg freeze ${Math.round(p.v).toLocaleString()} ${elevUnit()} — ${tag}</title></circle>`;
    }).join("");
    const xLbls = days.map((d, i) => `<text x="${(pad.left + i * slotW + slotW / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="12.5" fill="#98aec0">${esc(U.fmtDayShort(d.date))}</text>`).join("");

    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="10-day freezing level vs route elevation band">
      <line x1="${pad.left}" y1="${pad.top}" x2="${W - pad.right}" y2="${pad.top}" stroke="#1e2e3b"/>
      <line x1="${pad.left}" y1="${pad.top + ih}" x2="${W - pad.right}" y2="${pad.top + ih}" stroke="#1e2e3b"/>
      <rect x="${pad.left}" y="${yTop.toFixed(1)}" width="${iw}" height="${bandH.toFixed(1)}" fill="rgba(86,197,150,0.18)" stroke="rgba(86,197,150,0.55)" stroke-dasharray="4 3"/>
      <text x="${W - pad.right - 4}" y="${Math.max(pad.top + 13, yTop - 6).toFixed(1)}" text-anchor="end" font-size="12.5" fill="#56c596">Route band: ${Math.round(minE).toLocaleString()}–${Math.round(maxE).toLocaleString()} ${elevUnit()}</text>
      <text x="${pad.left - 9}" y="${pad.top + 4.5}" text-anchor="end" font-size="12.5" fill="#98aec0">${Math.round(maxV).toLocaleString()}</text>
      <text x="${pad.left - 9}" y="${pad.top + ih + 4.5}" text-anchor="end" font-size="12.5" fill="#98aec0">${Math.round(minV).toLocaleString()}</text>
      <text x="${pad.left}" y="${pad.top - 8}" text-anchor="start" font-size="12.5" fill="#98aec0">${elevUnit()}</text>
      <path d="${path}" fill="none" stroke="#b9a4ff" stroke-width="2.4" stroke-linejoin="round"/>
      ${dots}
      ${xLbls}
    </svg>`;
  }

  function ensureToursGpsIfNeeded() {
    if (state.toursFilters.sortBy !== "gps_asc" || state.gpsLoading) return;
    const stale = !state.userLocation || (Date.now() - (state.userLocation.ts || 0)) > GPS_MAX_AGE_MS;
    if (stale) {
      requestUserLocation({ silent: true }).catch(() => {}).finally(() => renderTours());
      if (state.gpsLoading) renderTours();
    }
  }

  function renderTours() {
    const wrap = document.getElementById("toursWrap");
    if (!wrap || !T) return;

    const allRoutes = getAllTours();
    const allZones = getAllTourZones();

    if (!state.tourZoneCentroids && typeof T.computeZoneCentroids === "function") {
      state.tourZoneCentroids = T.computeZoneCentroids(allRoutes);
    }
    const zoneCentroids = state.tourZoneCentroids || {};

    // Populate/update zone selector (preserving selected value so GPS/unit updates refresh distances)
    const zoneSel = document.getElementById("toursZone");
    if (zoneSel) {
      const prevZone = state.toursFilters.zone || zoneSel.value || "";
      const opts = [`<option value="">All Zones (${allRoutes.length})</option>`];
      for (const z of allZones) {
        const dKm = state.userLocation && typeof T.getZoneDistanceKm === "function"
          ? T.getZoneDistanceKm(zoneCentroids[z.name], state.userLocation)
          : null;
        const dTxt = dKm != null ? ` · ${distFromKm(dKm)}` : "";
        opts.push(`<option value="${esc(z.name)}">${esc(z.name)} (${z.routeCount})${esc(dTxt)}</option>`);
      }
      zoneSel.innerHTML = opts.join("");
      zoneSel.value = prevZone;
      state.toursZonesReady = true;
    }

    const gpsBtn = document.getElementById("toursGpsBtn");
    if (gpsBtn) {
      if (state.gpsLoading) {
        gpsBtn.textContent = "Locating…";
        gpsBtn.disabled = true;
      } else if (state.userLocation) {
        gpsBtn.textContent = "Update GPS";
        gpsBtn.disabled = false;
      } else {
        gpsBtn.textContent = "GPS Distance";
        gpsBtn.disabled = false;
      }
    }

    const sortSel = document.getElementById("toursSort");
    if (sortSel) sortSel.value = state.toursFilters.sortBy;

    const minReliefM = state.toursFilters.minReliefFt * 0.3048;
    const minLbl = document.getElementById("toursMinReliefLbl");
    if (minLbl) {
      minLbl.textContent = isImp()
        ? `${state.toursFilters.minReliefFt} ft`
        : `${Math.round(minReliefM)} m`;
    }

    const projByRouteId = new Map();
    const baseDepthByRouteId = new Map();
    for (const r of allRoutes) {
      const proj = getTourProjection(r);
      if (proj) {
        projByRouteId.set(r.id, proj);
        if (Number.isFinite(proj.adjStartM)) {
          baseDepthByRouteId.set(r.id, proj.adjStartM);
        }
      }
    }

    const filtered = T.filterAndSortRoutes(allRoutes, {
      query: state.toursFilters.query,
      zone: state.toursFilters.zone,
      sortBy: state.toursFilters.sortBy,
      onlyRoundTrip: state.toursFilters.onlyRoundTrip,
      minReliefM,
      userLocation: state.userLocation,
      baseDepthByRouteId
    });
    const groups = T.groupRoutesByZone(filtered, allZones, {
      centroidsByZone: zoneCentroids,
      userLocation: state.userLocation,
      sortBy: state.toursFilters.sortBy,
      baseDepthByRouteId
    });

    const summary = document.getElementById("toursSummary");
    if (summary) {
      const gpsNote = state.toursFilters.sortBy === "gps_asc" && !state.userLocation
        ? (state.gpsLoading ? " · Getting GPS location to sort by distance…" : " · Enable GPS Distance to sort nearest-first")
        : "";
      const maxBaseNote = state.toursFilters.sortBy === "max_base" && !filtered.some(r => baseDepthByRouteId.has(r.id))
        ? " · Snow depth loading or tap routes to sample"
        : "";
      const customNote = state.customTours.length > 0 ? ` · ${state.customTours.length} custom` : "";
      summary.textContent = `Showing ${filtered.length} of ${allRoutes.length} routes across ${groups.length} zones${customNote}${gpsNote}${maxBaseNote}`;
    }

    const list = document.getElementById("toursList");
    if (!list) return;
    if (!groups.length) {
      list.innerHTML = `<div class="tours-zone" style="padding:18px; text-align:center; color:var(--muted);">No tour routes match your filters.</div>`;
      return;
    }

    list.innerHTML = groups.map(g => {
      const collapsed = state.tourZoneCollapsed.has(g.name);
      const maxRelM = Math.max(...g.routes.map(r => r.reliefM || 0));
      const cards = collapsed ? "" : `<div class="tours-zone-grid">${g.routes.map(r => {
        const ctx = T.routeBaseContext(r);
        const link = getTourLinkedPlace(r);
        const ld = link.isNear && link.place ? state.dataById[link.place.id] : null;
        const sampled = state.tourSamplesById[r.id];
        const proj = projByRouteId.get(r.id) || null;
        const intel = computeTourIntel(r);
        const gpsDistKm = state.userLocation && typeof T.getRouteDistanceKm === "function"
          ? T.getRouteDistanceKm(r, state.userLocation)
          : null;

        let liveHtml = `<span style="color:var(--dim);">${link.place ? `${esc(distFromKm(link.distKm))} from ${esc(link.place.name)}` : "Standalone"} · tap to sample</span>`;
        if (sampled?.snodas?.range) {
          const rg = sampled.snodas.range;
          const rngTxt = rg.sameValue
            ? depthFromM(rg.maxM, 1)
            : `${depthFromM(rg.minM, 1)}–${depthFromM(rg.maxM, 1)}`;
          liveHtml = `<span style="color:var(--snow);"><strong>Sampled: ${esc(rngTxt)}</strong></span>`;
        } else if (ld) {
          const baseM = ld.snodas?.depthM ?? ld.om?.current?.snowDepthM ?? null;
          const todayFreezeM = ld.om?.days?.[0]?.avgFreezeM ?? null;
          const band = T.evaluateFreezeBand(todayFreezeM, r.minEleM, r.maxEleM);
          const bandBadge = band === "all_rain"
            ? `<span class="pill pill-rain">Thaw/rain</span>`
            : (band === "mixed" ? `<span class="pill pill-warn">Mixed band</span>` : "");
          liveHtml = `<span>${esc(link.place.name)}: <strong style="color:var(--snow);">${baseM != null ? esc(depthFromM(baseM, 1)) : "—"}</strong> · +${esc(snowFromCm(ld.om?.snow48Cm ?? 0))}/48h</span>${bandBadge}`;
        }

        let base10Html = "";
        if (proj && proj.hasForecast) {
          const deltaCls = proj.adjDelta10M >= 0.005 ? "delta-up" : (proj.adjDelta10M <= -0.005 ? "delta-down" : "");
          const deltaTxt = signedDepthFromM(proj.adjDelta10M, 1);
          const aspPct = Math.round((proj.aspect.baselineMult - 1) * 100);
          const aspTag = aspPct === 0 ? `${proj.aspect.aspect || "Neutral"}` : `${proj.aspect.aspect} ${aspPct > 0 ? "+" : ""}${aspPct}%`;
          const isDyn = proj.aspect.mode === "dynamic";
          const tip = [proj.aspect.summary, isDyn && proj.aspect.reason ? proj.aspect.reason : "", `Baseline: ${proj.baseSource}`].filter(Boolean).join(" · ");
          base10Html = `<div class="tour-card-base" title="${esc(tip)}">
            <div class="tour-card-base-copy">
              <div class="tour-card-base-val">${esc(depthFromM(proj.adjStartM, 1))} → ${esc(depthFromM(proj.adjEndM, 1))} <span class="${deltaCls}">(${esc(deltaTxt)})</span></div>
              <div class="tour-card-base-meta">Est. 10d base · ${esc(aspTag)}${isDyn ? " · 14d" : ""}</div>
            </div>
            ${renderTourBaseSparkline(proj)}
          </div>`;
        } else if (proj) {
          const aspPct = Math.round((proj.aspect.baselineMult - 1) * 100);
          const aspTag = aspPct === 0 ? `${proj.aspect.aspect || "Neutral"}` : `${proj.aspect.aspect} ${aspPct > 0 ? "+" : ""}${aspPct}%`;
          const isDyn = proj.aspect.mode === "dynamic";
          const tip = [proj.aspect.summary, isDyn && proj.aspect.reason ? proj.aspect.reason : "", `Baseline: ${proj.baseSource}`].filter(Boolean).join(" · ");
          base10Html = `<div class="tour-card-base" title="${esc(tip)}">
            <div class="tour-card-base-copy">
              <div class="tour-card-base-val">Est. base: ${esc(depthFromM(proj.adjStartM, 1))}</div>
              <div class="tour-card-base-meta">${esc(aspTag)}${isDyn ? " · 14d" : ""} · tap for 10d forecast</div>
            </div>
          </div>`;
        }

        const badges = [
          intel?.score ? `<span class="score-pill tone-${esc(intel.score.tone)}" title="${esc(intel.score.reason)}">${intel.score.score} · ${esc(intel.score.tier)}</span>` : "",
          intel?.surface ? `<span class="pill ${intel.surface.tone === "good" ? "pill-ok" : intel.surface.tone === "bad" ? "pill-bad" : intel.surface.tone === "warn" ? "pill-warn" : "pill-intel"}">${esc(intel.surface.label)}</span>` : "",
          (intel?.wind && intel.wind.state !== "sheltered") ? `<span class="pill ${intel.wind.impact === "warn" ? "pill-warn" : intel.wind.impact === "caution" ? "pill-powder" : "pill-intel"}">${esc(intel.wind.badge)}</span>` : "",
          r.isCustom ? `<span class="pill pill-custom">Custom</span>` : "",
          r.roundTrip ? `<span class="pill pill-ok">RT</span>` : `<span class="pill pill-muted">1-way</span>`,
          r.aspectLabel ? `<span class="pill pill-muted">${esc(r.aspectLabel)}</span>` : "",
          ctx.pitchTone === "warn" || ctx.pitchTone === "alert" ? `<span class="pill pill-warn">${esc(ctx.pitchLabel)}</span>` : "",
          ...(r.flags || []).filter(fl => !fl.startsWith("one-way") && fl !== "custom").map(fl => `<span class="pill pill-muted">${esc(fl)}</span>`)
        ].filter(Boolean).join("");

        const distTxt = isImp() ? `${r.distanceMi.toFixed(2)} mi` : `${r.distanceKm.toFixed(2)} km`;
        const gpsTag = gpsDistKm != null ? ` · ${distFromKm(gpsDistKm)} away` : "";
        return `<article class="tour-card" data-tour-id="${esc(r.id)}">
          <div class="tour-card-top">
            <div class="tour-card-name">${esc(r.name)}</div>
            <div class="tour-card-relief">${esc(elevFromM(r.reliefM))}</div>
          </div>
          <div class="tour-card-stats">${esc(distTxt)} · ${Math.round(elevNumFromM(r.minEleM)).toLocaleString()}–${Math.round(elevNumFromM(r.maxEleM)).toLocaleString()} ${elevUnit()} · p90 ${r.p90SlopeDeg}°${esc(gpsTag)}</div>
          <div class="tour-badges">${badges}</div>
          ${base10Html}
          <div class="tour-card-link">${liveHtml}</div>
        </article>`;
      }).join("")}</div>`;

      const zoneDistTxt = Number.isFinite(g.distanceKm)
        ? `${distFromKm(g.distanceKm)} · `
        : "";
      const zoneMaxBaseTxt = state.toursFilters.sortBy === "max_base" && Number.isFinite(g.maxBaseM)
        ? `base ${depthFromM(g.maxBaseM, 1)} · `
        : "";
      const zoneDistTitle = g.centroid
        ? `Zone centroid: ${g.centroid.lat.toFixed(4)}, ${g.centroid.lon.toFixed(4)}`
        : "";
      return `<div class="tours-zone">
        <div class="tours-zone-head" data-zone-toggle="${esc(g.name)}"${zoneDistTitle ? ` title="${esc(zoneDistTitle)}"` : ""}>
          <span class="tours-swatch" style="background:${esc(g.color)}"></span>
          <span class="tours-zone-title">${esc(g.name)}</span>
          <span class="tours-zone-meta">${esc(zoneDistTxt)}${esc(zoneMaxBaseTxt)}${g.routes.length} ${g.routes.length === 1 ? "route" : "routes"} · max ${esc(elevFromM(maxRelM))} ${collapsed ? "▸" : "▾"}</span>
        </div>
        ${cards}
      </div>`;
    }).join("");

    list.querySelectorAll("[data-zone-toggle]").forEach(el => {
      el.addEventListener("click", () => {
        const name = el.dataset.zoneToggle;
        if (state.tourZoneCollapsed.has(name)) state.tourZoneCollapsed.delete(name);
        else state.tourZoneCollapsed.add(name);
        renderTours();
      });
    });
    list.querySelectorAll("[data-tour-id]").forEach(el => {
      el.addEventListener("click", () => openTourDetail(el.dataset.tourId));
    });
  }

  function renderMapTourRoutes() {
    if (!state.map || !state.toursLayer) return;
    state.toursLayer.clearLayers();
    state.tourLayerById.clear();

    for (const r of getAllTours()) {
      const lls = (r.latlngs || []).map(p => [p[0], p[1]]);
      if (lls.length < 2) continue;
      const halo = L.polyline(lls, { color: "#091119", weight: 5, opacity: 0.65 });
      const line = L.polyline(lls, { color: r.zoneColor || (r.isCustom ? "#7bd8bc" : "#4baae2"), weight: 2.8, opacity: 0.92 });
      const grp = L.featureGroup([halo, line]).addTo(state.toursLayer);
      const distTxt = isImp() ? `${r.distanceMi.toFixed(2)} mi` : `${r.distanceKm.toFixed(2)} km`;
      const tip = `${r.name} (${elevFromM(r.reliefM)} · ${distTxt} · p90 ${r.p90SlopeDeg}°)`;
      line.bindTooltip(tip, { sticky: true });
      line.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        if (state.tourDraw.active) {
          appendTourDrawPoint(e.latlng.lat, e.latlng.lng);
          return;
        }
        openTourDetail(r.id);
      });
      state.tourLayerById.set(String(r.id), { grp, halo, line, route: r });
    }
  }

  function focusTourOnMap(routeId) {
    const route = getTourById(routeId);
    if (!route || !state.map) return;
    const key = String(route.id);
    const toggle = document.getElementById("toggleTours");
    if (toggle && !toggle.checked) {
      toggle.checked = true;
      if (state.toursLayer && !state.map.hasLayer(state.toursLayer)) state.toursLayer.addTo(state.map);
    }
    if (state.highlightedTourId != null && state.tourLayerById.has(String(state.highlightedTourId))) {
      const prev = state.tourLayerById.get(String(state.highlightedTourId));
      prev.halo.setStyle({ color: "#091119", weight: 5, opacity: 0.65 });
      prev.line.setStyle({ color: prev.route.zoneColor || (prev.route.isCustom ? "#7bd8bc" : "#4baae2"), weight: 2.8 });
    }
    state.highlightedTourId = key;
    const entry = state.tourLayerById.get(key);
    if (entry) {
      entry.halo.setStyle({ color: "#4baae2", weight: 9, opacity: 0.85 });
      entry.line.setStyle({ color: "#ffffff", weight: 3.6 });
      entry.grp.bringToFront();
      closeOverlayAndOpenMapFullscreen("tourDetailBackdrop", closeTourDetail);
      if (!state.mapFullscreen) {
        document.getElementById("mapCard")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      setTimeout(() => {
        state.map.invalidateSize();
        state.map.fitBounds(entry.grp.getBounds().pad(0.35), { maxZoom: 14 });
      }, 150);
    }
  }

  function getTourMidpoint(route) {
    if (!route) return { lat: 0, lon: 0, eleM: 0 };
    const lat = (Array.isArray(route.basePt) && Array.isArray(route.topPt))
      ? 0.5 * (route.basePt[0] + route.topPt[0])
      : (route.latlngs?.[0]?.[0] ?? 0);
    const lon = (Array.isArray(route.basePt) && Array.isArray(route.topPt))
      ? 0.5 * (route.basePt[1] + route.topPt[1])
      : (route.latlngs?.[0]?.[1] ?? 0);
    const eleM = Number.isFinite(route.minEleM) && Number.isFinite(route.maxEleM)
      ? 0.5 * (route.minEleM + route.maxEleM)
      : (route.minEleM ?? route.maxEleM ?? 0);
    return { lat, lon, eleM };
  }

  async function sampleTourSnodas(routeId, { force = false, skipSnodas = false } = {}) {
    const route = getTourById(routeId);
    if (!route || !T) return;
    const key = String(route.id);
    const plan = T.getSnodasSamplePoints(route);
    const link = getTourLinkedPlace(route);
    const mid = getTourMidpoint(route);
    const needOm = !link.isNear;
    const prev = state.tourSamplesById[key] || {};

    state.tourSamplesById[key] = {
      ...prev,
      loading: true,
      error: null
    };
    if (String(state.openTourId) === key) renderTourDetailBody(route);

    try {
      const snodasPromises = skipSnodas && prev.snodas?.samples
        ? Promise.resolve(prev.snodas.samples)
        : Promise.all(plan.points.map(async pt => {
            const sn = await fetchSnodasPoint(pt.lat, pt.lon, { force })
              .catch(() => getCachedSnodas(pt.lat, pt.lon, { allowStale: true }) || { depthM: null, sweMm: null, validTime: null });
            return { ...pt, snodas: sn };
          }));
      const omPromise = needOm
        ? fetchOpenMeteoBatch([{ lat: mid.lat, lon: mid.lon }], state.prefs.model)
            .then(arr => processOmPayload(arr[0], state.prefs.model))
            .catch(() => null)
        : Promise.resolve(null);
      const aspectHistPromise = needOm
        ? fetchAspectHistoryBatch([{ lat: mid.lat, lon: mid.lon }], { force })
            .then(map => map.get(aspectHistCacheKey(mid.lat, mid.lon))?.days || null)
            .catch(() => null)
        : Promise.resolve(null);
      const nwsPromise = fetchNwsAlerts(mid.lat, mid.lon, { force }).catch(() => []);

      const [samples, remoteOm, remoteAspectHist, nwsAlerts] = await Promise.all([snodasPromises, omPromise, aspectHistPromise, nwsPromise]);
      const baseSample = samples.find(s => s.key === "base") || samples[0] || null;
      const topSample = samples.find(s => s.key === "top") || samples[0] || null;
      const range = T.snodasRangeSummary(baseSample?.snodas?.depthM, topSample?.snodas?.depthM);

      state.tourSamplesById[key] = {
        loading: false,
        error: null,
        ts: Date.now(),
        model: needOm ? state.prefs.model : (prev.model || state.prefs.model),
        snodas: { multiPixel: plan.multiPixel, spanKm: plan.spanKm, samples, range },
        om: remoteOm || prev.om || null,
        aspectHistory: (Array.isArray(remoteAspectHist) && remoteAspectHist.length ? remoteAspectHist : null) || prev.aspectHistory || null,
        nwsAlerts: Array.isArray(nwsAlerts) ? nwsAlerts : (prev.nwsAlerts || [])
      };
    } catch (err) {
      state.tourSamplesById[key] = {
        ...(state.tourSamplesById[key] || {}),
        loading: false,
        error: err?.message || String(err)
      };
    }

    renderTours();
    if (String(state.openTourId) === key) renderTourDetailBody(route);
  }

  function renderTourDetailBody(route) {
    const body = document.getElementById("tourDetailBody");
    const backdrop = document.getElementById("tourDetailBackdrop");
    if (!body || !backdrop || !route || !T) return;

    const key = String(route.id);
    const preserveScroll = backdrop.classList.contains("open") && state.lastRenderedTourId === key;
    const savedScrollTop = preserveScroll ? backdrop.scrollTop : 0;
    state.lastRenderedTourId = key;

    const ctx = T.routeBaseContext(route);
    const link = getTourLinkedPlace(route);
    const linkedData = link.isNear && link.place ? state.dataById[link.place.id] : null;
    const sampled = state.tourSamplesById[key];
    const om = linkedData?.om || sampled?.om || null;
    const activeModel = linkedData ? (linkedData.model || state.prefs.model) : (sampled?.model || state.prefs.model);
    const plan = T.getSnodasSamplePoints(route);
    const distTxt = isImp() ? `${route.distanceMi.toFixed(2)} mi` : `${route.distanceKm.toFixed(2)} km`;
    const mid = getTourMidpoint(route);
    const synthPlace = { id: `tour-${key}`, name: route.name, lat: mid.lat, lon: mid.lon, elevM: om?.elevM ?? mid.eleM };
    const gpsDistKm = getPlaceDistanceKm(synthPlace);
    const gpsSuffix = gpsDistKm != null ? ` · ${distFromKm(gpsDistKm)} away` : "";

    const subtitleEl = document.getElementById("tourDetailSubtitle");
    if (subtitleEl) {
      subtitleEl.textContent = `${route.zone}${route.isCustom ? " (Custom)" : ""} · ${route.roundTrip ? "Round trip" : "One-way"}${route.aspectLabel ? ` · ${route.aspectLabel}-facing` : ""} · ${mid.lat.toFixed(4)}, ${mid.lon.toFixed(4)} · ${elevFromM(synthPlace.elevM)}${gpsSuffix} · Model: ${MODEL_META[activeModel]?.label || activeModel}`;
    }

    const delBtn = document.getElementById("tourDeleteBtn");
    if (delBtn) {
      delBtn.classList.remove("hidden");
      delBtn.title = route.isCustom
        ? "Delete custom tour track permanently"
        : "Remove default tour (can be restored in Tracks)";
    }

    // Best representative SNODAS reading for tour charts & multi-model card
    const sampleSnodasList = (sampled?.snodas?.samples || []).map(s => s?.snodas).filter(Boolean);
    const primarySn = sampleSnodasList.find(s => Number.isFinite(s?.depthM)) || linkedData?.snodas || sampleSnodasList[0] || null;
    const snodasRange = sampled?.snodas?.range;
    const snodasChipSub = [
      snodasRange && !snodasRange.sameValue ? `${depthFromM(snodasRange.minM, 1)}–${depthFromM(snodasRange.maxM, 1)} range` : "",
      formatSnodasSub(primarySn)
    ].filter(Boolean).join(" · ");

    // NWS active winter alerts (near pin or fetched for route midpoint)
    const nwsAlerts = (linkedData?.nwsAlerts?.length ? linkedData.nwsAlerts : sampled?.nwsAlerts) || [];
    const nwsDetailHtml = renderNwsDetailPanelHtml(nwsAlerts);

    // Official Resort Report (when near a saved resort pin)
    const rp = (link.isNear && linkedData?.resort) ? linkedData.resort : null;
    const resortDetailHtml = renderResortDetailPanelHtml(rp);
    const resortLinkHtml = (rp && rp.sourceUrl)
      ? `<a class="btn btn-sm" href="${esc(rp.sourceUrl)}" target="_blank" rel="noopener">Official Snow Report ↗</a>`
      : "";

    // Sampled SNODAS readout
    let sampleContent = "";
    if (sampled?.loading) {
      sampleContent = `<div class="meta-line">Sampling NOAA SNODAS (~1 km)${!link.isNear ? " &amp; Open-Meteo forecast" : ""}…</div>`;
    } else if (sampled?.snodas?.samples?.length) {
      const rg = sampled.snodas.range;
      const cells = sampled.snodas.samples.map(s => {
        const sn = s.snodas;
        const val = sn?.depthM != null ? depthFromM(sn.depthM, 1) : "—";
        const sub = formatSnodasSub(sn) + (sn?.sweMm != null ? ` · SWE ${precipFromMm(sn.sweMm)}` : "");
        return `<div class="tour-metric">
          <div class="k">${esc(s.label)} (${Math.round(elevNumFromM(s.eleM)).toLocaleString()} ${elevUnit()})</div>
          <div class="v">${esc(val)}</div>
          <div class="meta-line">${esc(sub)}</div>
        </div>`;
      }).join("");
      const deltaTxt = rg && sampled.snodas.multiPixel
        ? (rg.sameValue
          ? `<div class="meta-line">Base and top read essentially the same depth across this ${esc(distFromKm(plan.spanKm))} span.</div>`
          : `<div class="meta-line">Top vs. base difference: <strong>${rg.deltaM >= 0 ? "+" : ""}${esc(depthFromM(rg.deltaM, 1))}</strong> (${esc(distFromKm(plan.spanKm))} span).</div>`)
        : `<div class="meta-line">Compact route (${esc(distFromKm(plan.spanKm))} base-to-top span) falls within ~1 SNODAS grid cell (~1 km).</div>`;
      sampleContent = `<div class="tour-sample-grid">${cells}</div>${deltaTxt}`;
    } else if (linkedData?.snodas?.depthM != null) {
      sampleContent = `<div class="meta-line">Showing nearest pin <strong>${esc(link.place.name)}</strong> (${esc(distFromKm(link.distKm))}): <strong>${esc(depthFromM(linkedData.snodas.depthM, 1))}</strong> SNODAS (${esc(formatSnodasSub(linkedData.snodas))}) · +${esc(snowFromCm(linkedData.om?.snow48Cm ?? 0))} next 48h.</div>`;
    } else {
      sampleContent = `<div class="meta-line">${link.isNear ? "Click Sample to check SNODAS right on the route." : `Far from saved pins (${link.place ? `${esc(distFromKm(link.distKm))} from ${esc(link.place.name)}` : "standalone"}) — click Sample to fetch live SNODAS &amp; 10-day forecast for this route.`}</div>`;
    }

    const sampleBtnLbl = sampled?.loading
      ? "Sampling…"
      : (plan.multiPixel ? "Sample Base vs. Top" : "Sample Route SNODAS");

    // Multi-model comparison grid
    const modelCompareHtml = `<div class="model-grid" id="tourModelCompareGrid">
      <div class="model-chip">
        <div class="mname"><span class="dot" style="background:var(--snodas)"></span>SNODAS (~1 km)</div>
        <div class="mval">${esc(depthFromM(primarySn?.depthM))}</div>
        <div class="msub">${esc(snodasChipSub || "~1 km US model")}</div>
      </div>
      <div class="model-chip"><div class="mname"><span class="dot" style="background:var(--gfs)"></span>GFS</div><div class="mval">…</div><div class="msub">Loading…</div></div>
      <div class="model-chip"><div class="mname"><span class="dot" style="background:var(--ecmwf)"></span>ECMWF IFS</div><div class="mval">…</div><div class="msub">Loading…</div></div>
      <div class="model-chip"><div class="mname"><span class="dot" style="background:var(--icon)"></span>ICON</div><div class="mval">…</div><div class="msub">Loading…</div></div>
      <div class="model-chip"><div class="mname"><span class="dot" style="background:var(--gem)"></span>GEM</div><div class="mval">…</div><div class="msub">Loading…</div></div>
    </div>`;

    const proj = getTourProjection(route);
    const hasTourProj = Boolean(proj && proj.hasForecast);
    const isDynAspect = proj?.aspect?.mode === "dynamic";
    const aspectModeBadge = proj
      ? ` <span class="pill ${isDynAspect ? "pill-ok" : "pill-muted"}">${isDynAspect ? "14d dynamic" : "static"}</span>`
      : "";
    const aspectStatsHtml = isDynAspect
      ? `<div class="meta-line" style="margin-top:-2px; margin-bottom:8px;">${esc(proj.aspect.thawDays ?? 0)} thaw d (${esc(proj.aspect.sunnyThawDays ?? 0)} sunny) · ${esc(snowFromCm(proj.aspect.recentSnowCm ?? 0))} recent snow</div>`
      : "";
    const aspectKpisHtml = hasTourProj
      ? `<div class="tour-base-kpis">
          <div class="tour-base-kpi"><div class="k">Est. Now</div><div class="v">${esc(depthFromM(proj.adjStartM, 1))}</div><div class="sub">Raw: ${esc(depthFromM(proj.rawStartM, 1))}</div></div>
          <div class="tour-base-kpi"><div class="k">Day 10 Est.</div><div class="v">${esc(depthFromM(proj.adjEndM, 1))}</div><div class="sub">Raw: ${esc(depthFromM(proj.rawEndM, 1))}</div></div>
          <div class="tour-base-kpi"><div class="k">10-Day Change</div><div class="v">${esc(signedDepthFromM(proj.adjDelta10M, 1))}</div><div class="sub">Raw: ${esc(signedDepthFromM(proj.rawDelta10M, 1))}</div></div>
          <div class="tour-base-kpi"><div class="k">Peak / Low</div><div class="v">${esc(depthFromM(proj.adjPeakM, 1))}</div><div class="sub">Low: ${esc(depthFromM(proj.adjMinM, 1))}</div></div>
        </div>`
      : "";
    const adjStrokeCol = hasTourProj
      ? (proj.aspect?.tone === "good" ? "#4de0b2" : (proj.aspect?.tone === "warn" ? "#f5a623" : "#4baae2"))
      : "#4de0b2";

    const snowAndBaseChartHtml = om
      ? `<div class="chart-panel">
          <div class="chart-title">
            <h3>10-Day Snowfall &amp; Projected Base (${esc(MODEL_META[activeModel]?.label || activeModel)})${aspectModeBadge}</h3>
            <div class="legend-inline">
              <span><i class="swatch-bar" style="background:#7ec8f2"></i>Daily snow</span>
              <span><i class="swatch-bar" style="background:#f5a623"></i>Rain-risk day</span>
              <span><i class="swatch-line" style="background:${adjStrokeCol}"></i>${hasTourProj ? "Aspect-adj. base" : "Projected base"}</span>
              ${hasTourProj ? `<span><i class="swatch-line-dashed" style="color:var(--muted)"></i>Unadjusted base</span>` : ""}
              ${Number.isFinite(primarySn?.depthM) ? `<span><i class="swatch-line-dashed" style="color:#4de0b2"></i>SNODAS today</span>` : ""}
              ${om.isEnsemble ? `<span><i class="swatch-band" style="color:#4de0b2; background:rgba(77,224,178,0.18)"></i>Ensemble min–max</span>` : ""}
            </div>
          </div>
          ${proj?.aspect?.summary ? `<div class="meta-line" style="margin-bottom:6px;">${esc(proj.aspect.summary)}</div>` : ""}
          ${aspectStatsHtml}
          ${aspectKpisHtml}
          ${renderSnowAndBaseChart(om, primarySn, { tourProj: proj, route })}
          <div class="meta-line" style="margin-top:4px;">Forecast source: ${esc(proj?.forecastSource || (linkedData ? link.place.name : "route midpoint"))} · Baseline: ${esc(proj?.baseSource || (Number.isFinite(primarySn?.depthM) ? "SNODAS" : "Open-Meteo"))}</div>
        </div>`
      : `<div class="chart-panel">
          <h3>10-Day Snowfall &amp; Projected Base</h3>
          <div class="meta-line">Click <strong>${esc(sampleBtnLbl)}</strong> above to load live SNODAS &amp; 10-day forecast for this route's snowfall and aspect-adjusted base projection.</div>
        </div>`;

    const freezeChartHtml = om
      ? `<div class="chart-panel">
          <div class="chart-title">
            <h3>Freezing Level vs. Route Elevation Band</h3>
            <div class="legend-inline">
              <span><i class="swatch-line" style="background:#b9a4ff"></i>Freeze level</span>
              <span><i class="swatch-band" style="color:#56c596; background:rgba(86,197,150,0.2)"></i>Route band (${Math.round(elevNumFromM(route.minEleM)).toLocaleString()}–${Math.round(elevNumFromM(route.maxEleM)).toLocaleString()} ${elevUnit()})</span>
              <span><i class="dot" style="background:#7ec8f2"></i>All snow</span>
              <span><i class="dot" style="background:#f5a623"></i>Mixed</span>
              <span><i class="dot" style="background:#ef6f6c"></i>Above top</span>
            </div>
          </div>
          ${renderTourFreezeBandChart(om, route)}
          ${linkedData ? `<div class="meta-line" style="margin-top:4px;">Forecast source: ${esc(link.place.name)} (${esc(distFromKm(link.distKm))} away) · ${esc(MODEL_META[activeModel]?.label || activeModel)}</div>` : `<div class="meta-line" style="margin-top:4px;">Forecast source: route midpoint · ${esc(MODEL_META[activeModel]?.label || activeModel)}</div>`}
        </div>`
      : `<div class="chart-panel">
          <h3>Freezing Level vs. Route Elevation Band</h3>
          <div class="meta-line">No linked forecast loaded yet. Click <strong>${esc(sampleBtnLbl)}</strong> above to load live 10-day freezing level for this route.</div>
        </div>`;

    const expandedDate = state.expandedForecastDay.placeId === synthPlace.id ? state.expandedForecastDay.date : null;
    const dayTableHtml = om ? renderDayForecastTableHtml(om, primarySn, expandedDate) : "";
    const camPanelHtml = renderWebcamsPanelHtml(getWebcams(link.isNear && link.place ? link.place : synthPlace));
    const tourIntel = computeTourIntel(route);
    const tourIntelBarHtml = renderIntelSummaryBarHtml(tourIntel, false);
    const tourSnodasIn = Number.isFinite(primarySn?.depthM) ? primarySn.depthM * 39.3700787 : null;
    const tourFieldLogHtml = renderFieldLogPanelHtml(`tour:${route.id}`, tourSnodasIn);

    const flagsHtml = (route.flags || []).map(fl => `<span class="pill ${fl === "custom" ? "pill-custom" : "pill-muted"}">${esc(fl)}</span>`).join(" ");
    const skimomapLink = route.url
      ? `<a href="${esc(safeHttpUrl(route.url) || "#")}" target="_blank" rel="noopener" class="btn btn-sm">Skimomap ↗</a>`
      : "";
    const spotWxUrl = `https://spotwx.com/products/grib_index.php?model=hrrr&lat=${mid.lat.toFixed(4)}&lon=${mid.lon.toFixed(4)}&tz=America/New_York`;
    const gmapsUrl = `https://www.google.com/maps?q=${mid.lat.toFixed(5)},${mid.lon.toFixed(5)}`;
    const nohrscUrl = `https://www.nohrsc.noaa.gov/interactive/html/map.html?var=ssm_depth&point=${mid.lat.toFixed(4)},${mid.lon.toFixed(4)}`;

    body.innerHTML = `
      ${nwsDetailHtml}
      ${tourIntelBarHtml}
      ${resortDetailHtml}

      <div class="tour-metrics">
        <div class="tour-metric"><div class="k">Relief</div><div class="v">${esc(elevFromM(route.reliefM))}</div><div class="meta-line">+${esc(elevFromM(route.vertGainM))} / -${esc(elevFromM(route.vertLossM))}</div></div>
        <div class="tour-metric"><div class="k">Elevation Band</div><div class="v">${Math.round(elevNumFromM(route.minEleM)).toLocaleString()}–${Math.round(elevNumFromM(route.maxEleM)).toLocaleString()} ${elevUnit()}</div><div class="meta-line">Elev source: ${esc((route.elevSource || "flat").toUpperCase())}</div></div>
        <div class="tour-metric"><div class="k">Distance</div><div class="v">${esc(distTxt)}</div><div class="meta-line">${route.roundTrip ? "Round trip" : "One-way / open"} · ${route.points} pts</div></div>
        <div class="tour-metric"><div class="k">Slope (p90 / Max)</div><div class="v">${route.p90SlopeDeg}° / ${route.maxSlopeDeg}°</div><div class="meta-line">Avg ${route.avgSlopeDeg}° · Aspect ${esc(ctx.aspectLabel)}</div></div>
      </div>

      ${route.note ? `<div class="tour-context-item"><strong>Notes:</strong> ${esc(route.note)}</div>` : ""}

      <div class="tour-sample-box">
        <div class="tour-sample-row">
          <div>
            <strong>Base Depth (NOAA SNODAS ~1 km)</strong>
            <div class="meta-line">${plan.multiPixel ? `Base-to-top span is ${esc(distFromKm(plan.spanKm))} — worth comparing base vs. summit.` : `Base-to-top span is ${esc(distFromKm(plan.spanKm))} — fits in ~1 SNODAS cell.`}</div>
          </div>
          <button type="button" class="btn btn-sm btn-primary" id="tourSampleBtn" ${sampled?.loading ? "disabled" : ""}>${esc(sampleBtnLbl)}</button>
        </div>
        ${sampleContent}
        ${sampled?.error ? `<div class="meta-line" style="color:var(--rain);">Sample error: ${esc(sampled.error)}</div>` : ""}
      </div>

      ${modelCompareHtml}

      <div class="chart-panel">
        <div class="chart-title">
          <h3>Elevation &amp; Slope Profile</h3>
          <div class="legend-inline">
            <span><i class="swatch-line" style="background:#7ec8f2"></i>&lt;12°</span>
            <span><i class="swatch-line" style="background:#56c596"></i>12–20°</span>
            <span><i class="swatch-line" style="background:#f5a623"></i>20–27°</span>
            <span><i class="swatch-line" style="background:#ef6f6c"></i>27°+</span>
          </div>
        </div>
        ${renderTourElevationChart(route)}
      </div>

      ${snowAndBaseChartHtml}

      ${freezeChartHtml}

      ${dayTableHtml}

      ${tourFieldLogHtml}

      <div class="tour-context-grid">
        <div class="tour-context-item"><strong>Pitch &amp; Cover Context (${esc(ctx.pitchLabel)}):</strong> ${esc(ctx.coverNote)}</div>
        <div class="tour-context-item"><strong>Aspect &amp; Retention (${esc(ctx.aspectLabel)}):</strong> ${esc(ctx.aspectNote)}</div>
      </div>

      ${camPanelHtml}

      ${flagsHtml ? `<div class="tour-badges">${flagsHtml}</div>` : ""}

      <div class="links-row">
        ${skimomapLink}
        ${resortLinkHtml}
        <a class="btn btn-sm" href="${spotWxUrl}" target="_blank" rel="noopener">Open in SpotWx ↗</a>
        <a class="btn btn-sm" href="${nohrscUrl}" target="_blank" rel="noopener">NOAA NOHRSC Map ↗</a>
        <a class="btn btn-sm" href="${gmapsUrl}" target="_blank" rel="noopener">Google Maps ↗</a>
        <a class="btn btn-sm" href="https://511ny.org/" target="_blank" rel="noopener">511NY Traffic Cams ↗</a>
        <a class="btn btn-sm" href="https://snow.huntgrid.net/today" target="_blank" rel="noopener">HuntGrid Today ↗</a>
      </div>
    `;

    backdrop.scrollTop = savedScrollTop;

    document.getElementById("tourSampleBtn")?.addEventListener("click", () => sampleTourSnodas(route.id, { force: true }));
    bindFieldLogInteractions(body, `tour:${route.id}`, tourSnodasIn, () => {
      renderTours();
      renderTourDetailBody(route);
    });
    if (om) bindDayHourlyInteractions(body, synthPlace.id, () => renderTourDetailBody(route));

    // Populate multi-model comparison asynchronously (guarded against stale open tour ID)
    fetchModelComparison(synthPlace, om?.current?.time || null)
      .then(models => {
        if (String(state.openTourId) !== key) return;
        const mGrid = document.getElementById("tourModelCompareGrid");
        if (!mGrid) return;
        mGrid.innerHTML = `
          <div class="model-chip">
            <div class="mname"><span class="dot" style="background:var(--snodas)"></span>SNODAS (~1 km)</div>
            <div class="mval">${esc(depthFromM(primarySn?.depthM))}</div>
            <div class="msub">${esc(snodasChipSub || "~1 km US model")}</div>
          </div>
          ${models.map(m => `
            <div class="model-chip">
              <div class="mname"><span class="dot" style="background:${m.color}"></span>${esc(m.label)}</div>
              <div class="mval">${esc(depthFromM(m.currentDepthM))}</div>
              <div class="msub">10d snow: ${esc(snowFromCm(m.totalSnowCm))}</div>
            </div>
          `).join("")}
        `;
      })
      .catch(err => console.warn("Tour model compare failed:", err));
  }

  function openTourDetail(routeId) {
    const route = getTourById(routeId);
    if (!route) return;
    const key = String(route.id);
    const prevTourId = state.openTourId != null ? String(state.openTourId) : null;
    state.openTourId = key;
    document.getElementById("tourDetailTitle").textContent = route.name;
    renderTourDetailBody(route);
    const backdrop = document.getElementById("tourDetailBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    backdrop.classList.add("open");
    syncDetailScrollLock();
    if (!wasOpen || prevTourId !== key) backdrop.scrollTop = 0;
    if (!wasOpen) pushOverlayHistory("tourDetail");

    // Auto-fetch once (or when model changed) for routes far from saved pins
    const link = getTourLinkedPlace(route);
    const cached = state.tourSamplesById[key];
    if (!link.isNear && (!cached || (cached.model && cached.model !== state.prefs.model))) {
      sampleTourSnodas(key, { skipSnodas: Boolean(cached?.snodas?.samples) });
    }
  }

  function closeTourDetail({ fromPop = false } = {}) {
    const backdrop = document.getElementById("tourDetailBackdrop");
    const wasOpen = backdrop.classList.contains("open");
    backdrop.classList.remove("open");
    state.openTourId = null;
    state.lastRenderedTourId = null;
    syncDetailScrollLock();
    if (wasOpen && !fromPop) popOverlayHistory();
  }

  // Wire events
  document.getElementById("unitImp").addEventListener("click", () => {
    state.prefs.unit = "imp"; savePrefs(); renderAll();
    if (state.openDetailId) openDetail(state.openDetailId, true);
    if (state.openTourId) renderTourDetailBody(getTourById(state.openTourId));
    if (state.tourDraw.active) updateTourDrawBar();
    renderMapTourRoutes();
  });
  document.getElementById("unitMet").addEventListener("click", () => {
    state.prefs.unit = "met"; savePrefs(); renderAll();
    if (state.openDetailId) openDetail(state.openDetailId, true);
    if (state.openTourId) renderTourDetailBody(getTourById(state.openTourId));
    if (state.tourDraw.active) updateTourDrawBar();
    renderMapTourRoutes();
  });
  document.getElementById("viewCards").addEventListener("click", () => { state.prefs.view = "cards"; savePrefs(); renderAll(); });
  document.getElementById("viewTable").addEventListener("click", () => { state.prefs.view = "table"; savePrefs(); renderAll(); });
  document.getElementById("viewTours").addEventListener("click", () => { state.prefs.view = "tours"; savePrefs(); renderAll(); ensureToursGpsIfNeeded(); });
  document.getElementById("viewTracks")?.addEventListener("click", () => { state.prefs.view = "tracks"; savePrefs(); renderAll(); });
  document.getElementById("restoreDefaultToursBtn")?.addEventListener("click", restoreDefaultTours);

  document.getElementById("toursSearch").addEventListener("input", (e) => { state.toursFilters.query = e.target.value; renderTours(); });
  document.getElementById("toursZone").addEventListener("change", (e) => { state.toursFilters.zone = e.target.value; renderTours(); });
  document.getElementById("toursSort").addEventListener("change", async (e) => {
    state.toursFilters.sortBy = e.target.value;
    renderTours();
    if (e.target.value === "gps_asc") {
      const stale = !state.userLocation || (Date.now() - (state.userLocation.ts || 0)) > GPS_MAX_AGE_MS;
      if (stale) {
        await requestUserLocation().catch(() => {});
        renderTours();
      }
    }
  });
  document.getElementById("toursOnlyRT").addEventListener("change", (e) => { state.toursFilters.onlyRoundTrip = e.target.checked; renderTours(); });
  document.getElementById("toursMinRelief").addEventListener("input", (e) => { state.toursFilters.minReliefFt = Number(e.target.value) || 0; renderTours(); });
  document.getElementById("toursGpsBtn")?.addEventListener("click", async () => {
    renderTours();
    await requestUserLocation().catch(() => {});
    renderTours();
  });
  document.getElementById("closeTourDetailBtn").addEventListener("click", () => closeTourDetail());
  document.getElementById("tourShowOnMapBtn").addEventListener("click", () => { if (state.openTourId) focusTourOnMap(state.openTourId); });
  document.getElementById("tourExportBtn")?.addEventListener("click", () => {
    if (state.openTourId) openExportTracksModal({ mode: "single", routeId: state.openTourId });
  });
  document.getElementById("tourDeleteBtn")?.addEventListener("click", () => {
    if (!state.openTourId) return;
    deleteTourById(state.openTourId);
  });

  // Draw Tour Track UI
  document.getElementById("drawTourBtn")?.addEventListener("click", startTourDraw);
  document.getElementById("drawUndoBtn")?.addEventListener("click", undoTourDrawPoint);
  document.getElementById("drawClearBtn")?.addEventListener("click", clearTourDrawPoints);
  document.getElementById("drawSaveBtn")?.addEventListener("click", openTrackSaveModal);
  document.getElementById("drawCancelBtn")?.addEventListener("click", stopTourDraw);

  document.getElementById("closeTrackSaveBtn")?.addEventListener("click", () => closeTrackSaveModal());
  document.getElementById("cancelTrackSaveBtn")?.addEventListener("click", () => closeTrackSaveModal());
  document.getElementById("trackSaveBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "trackSaveBackdrop") closeTrackSaveModal();
  });

  document.getElementById("trackSaveZoneSelect")?.addEventListener("change", () => {
    syncTrackSaveZoneUi(state.trackSaveMidpoint || getTrackMidpointFromLatLngs(state.tourDraw.points));
  });

  document.getElementById("trackSaveForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pts = [...state.tourDraw.points];
    if (pts.length < 2) return;
    const name = document.getElementById("trackSaveName").value.trim();
    const selVal = document.getElementById("trackSaveZoneSelect")?.value || "__auto__";
    const mid = state.trackSaveMidpoint || getTrackMidpointFromLatLngs(pts);
    let zone = "Custom";
    if (selVal === "__auto__") {
      const nearest = resolveNearestZoneInfo(mid.lat, mid.lon);
      zone = nearest?.zone || "Custom";
    } else if (selVal === "__new__") {
      zone = (document.getElementById("trackSaveZoneCustom")?.value || "").trim() || "Custom";
    } else {
      zone = selVal.trim() || "Custom";
    }
    const roundTrip = document.getElementById("trackSaveRT").checked;
    const note = document.getElementById("trackSaveNote").value.trim();
    if (!name) return;

    const btn = document.getElementById("submitTrackSaveBtn");
    const metaEl = document.getElementById("trackSaveMeta");
    if (btn) { btn.disabled = true; btn.textContent = "Saving…"; }
    if (metaEl) metaEl.textContent = "Fetching elevations from Open-Meteo…";

    let elevationsM = null;
    try {
      elevationsM = await fetchElevationsForPoints(pts);
    } catch {
      elevationsM = null;
    }

    const ptsWithEle = pts.map((p, i) => elevationsM && Number.isFinite(elevationsM[i]) ? [p[0], p[1], elevationsM[i]] : [p[0], p[1]]);
    const elevSource = elevationsM ? "dem" : "flat";
    const newRoute = buildTrackFromPointsSafe(ptsWithEle, { name, zone, roundTrip, note, elevSource, elevationsM });
    state.customTours.push(newRoute);
    saveCustomTours();
    invalidateTourCaches();
    renderMapTourRoutes();
    renderTours();
    renderTracks();
    closeTrackSaveModal();
    stopTourDraw();
    if (state.mapFullscreen) setMapFullscreen(false);
    state.prefs.view = "tours";
    savePrefs();
    renderAll();
    openTourDetail(newRoute.id);
    showToast(`Saved "${newRoute.name}" to ${zone}${elevationsM ? "" : " (flat elevation)"}`);
  });

  // Import / Export Tracks
  document.getElementById("exportAllTracksBtn")?.addEventListener("click", () => openExportTracksModal({ mode: "bulk" }));
  document.getElementById("closeExportTracksBtn")?.addEventListener("click", () => closeExportTracksModal());
  document.getElementById("cancelExportTracksBtn")?.addEventListener("click", () => closeExportTracksModal());
  document.getElementById("exportTracksBackdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "exportTracksBackdrop") closeExportTracksModal();
  });
  document.getElementById("exportScopeCustom")?.addEventListener("click", () => {
    state.exportModalTarget.scope = "custom";
    syncExportScopeUi();
  });
  document.getElementById("exportScopeAll")?.addEventListener("click", () => {
    state.exportModalTarget.scope = "all";
    syncExportScopeUi();
  });
  document.getElementById("exportFmtGpx")?.addEventListener("click", () => runTrackExport("gpx"));
  document.getElementById("exportFmtGeojson")?.addEventListener("click", () => runTrackExport("geojson"));
  document.getElementById("exportFmtJson")?.addEventListener("click", () => runTrackExport("json"));

  document.getElementById("importTracksInput")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const api = getTracksApi();
      if (!api || typeof api.parseTracksImport !== "function") {
        throw new Error("Track importer (js/tracks.js) is not loaded.");
      }
      const imported = api.parseTracksImport(text, file.name);
      const list = Array.isArray(imported?.tracks) ? imported.tracks : (Array.isArray(imported) ? imported : []);
      const warnings = Array.isArray(imported?.warnings) ? imported.warnings : [];
      if (!list.length) throw new Error("No valid tracks found in file.");
      const zoneMode = document.getElementById("importZoneMode")?.value || "__auto__";
      const existingIds = new Set(getAllTours().map(r => String(r.id)));
      let added = 0;
      let skipped = 0;
      for (const raw of list) {
        if (!raw || !Array.isArray(raw.latlngs) || raw.latlngs.length < 2) continue;
        let id = raw.id != null ? String(raw.id) : (api.generateTrackId ? api.generateTrackId() : `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
        if (existingIds.has(id)) {
          skipped++;
          continue;
        }
        existingIds.add(id);
        let resolvedZone = raw.zone || "Custom";
        if (zoneMode === "__auto__") {
          if (!raw.zone || raw.zone === "Custom") {
            const mid = getTrackMidpointFromLatLngs(raw.latlngs);
            const nearest = resolveNearestZoneInfo(mid.lat, mid.lon);
            resolvedZone = nearest?.zone || "Custom";
          }
        } else if (zoneMode === "__keep__") {
          resolvedZone = raw.zone || "Custom";
        } else {
          resolvedZone = zoneMode;
        }
        state.customTours.push({ ...raw, id, isCustom: true, zone: resolvedZone });
        added++;
      }
      if (!added) {
        showToast(skipped ? `All ${skipped} track(s) already exist.` : "No valid tracks imported.");
        return;
      }
      saveCustomTours();
      invalidateTourCaches();
      renderMapTourRoutes();
      renderTours();
      renderTracks();
      const warnSuffix = warnings.length ? ` · ${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : "";
      showToast(`Imported ${added} track${added === 1 ? "" : "s"}${skipped ? ` (${skipped} duplicate${skipped === 1 ? "" : "s"} skipped)` : ""}${warnSuffix}`);
    } catch (err) {
      setNotice(`Track import failed: ${err.message || err}`);
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("sortSelect").addEventListener("change", async (e) => {
    state.prefs.sort = e.target.value;
    savePrefs();
    renderPlaces();
    if (e.target.value === "dist_asc") {
      const stale = !state.userLocation || (Date.now() - (state.userLocation.ts || 0)) > GPS_MAX_AGE_MS;
      if (stale) {
        await requestUserLocation().catch(() => {});
      }
    }
  });

  document.getElementById("modelSelect").addEventListener("change", (e) => {
    state.prefs.model = e.target.value;
    savePrefs();
    refreshAll({ skipSnodas: true });
    if (state.openTourId != null) {
      const route = getTourById(state.openTourId);
      if (route) {
        const key = String(route.id);
        const link = getTourLinkedPlace(route);
        const cached = state.tourSamplesById[key];
        if (!link.isNear && (!cached || cached.model !== state.prefs.model)) {
          sampleTourSnodas(key, { skipSnodas: Boolean(cached?.snodas?.samples) });
        } else {
          renderTourDetailBody(route);
          renderTours();
        }
      }
    }
  });
  document.getElementById("alertsBtn").addEventListener("click", openAlertsModal);
  document.getElementById("closeAlertsBtn").addEventListener("click", () => closeAlertsModal());
  document.getElementById("alertsBackdrop").addEventListener("click", (e) => { if (e.target.id === "alertsBackdrop") closeAlertsModal(); });
  document.getElementById("placeAlertEnabled").addEventListener("change", syncAlertFieldsVisibility);
  document.getElementById("refreshBtn").addEventListener("click", () => refreshAll({ forceSnodas: true }));
  document.getElementById("addPlaceBtn").addEventListener("click", () => openPlaceModal(null));
  document.getElementById("expandMapBtn").addEventListener("click", () => setMapFullscreen(!state.mapFullscreen));

  document.querySelectorAll("th[data-sort]").forEach(th => {
    th.addEventListener("click", async () => {
      state.prefs.sort = th.dataset.sort;
      savePrefs();
      renderAll();
      if (th.dataset.sort === "dist_asc" && (!state.userLocation || (Date.now() - (state.userLocation.ts || 0)) > GPS_MAX_AGE_MS)) {
        await requestUserLocation().catch(() => {});
      }
    });
  });

  document.getElementById("baseTopo").addEventListener("click", () => setBasemap("topo"));
  document.getElementById("baseOsm").addEventListener("click", () => setBasemap("osm"));
  document.getElementById("baseDark").addEventListener("click", () => setBasemap("dark"));
  document.getElementById("baseSatSummer").addEventListener("click", () => setBasemap("sat_summer"));
  document.getElementById("baseSatWinter").addEventListener("click", () => setBasemap("sat_winter"));

  document.getElementById("closeDetailBtn").addEventListener("click", () => closeDetail());
  document.getElementById("detailShowOnMapBtn").addEventListener("click", () => {
    if (state.openDetailId) showSiteOnMap(state.openDetailId);
  });
  document.getElementById("editFromDetailBtn").addEventListener("click", () => {
    const p = state.places.find(x => x.id === state.openDetailId);
    if (p) openPlaceModal(p);
  });
  document.getElementById("drawRecordBtn")?.addEventListener("click", toggleGpsTrackRecording);
  document.getElementById("detailShareBtn")?.addEventListener("click", () => {
    const place = state.places.find(p => p.id === state.openDetailId);
    const d = place ? state.dataById[place.id] : null;
    if (!place || !FL) return;
    const intel = d ? computeSpotIntel(place, d) : null;
    const baseM = d?.snodas?.depthM ?? d?.om?.current?.snowDepthM ?? null;
    const link = FL.encodeDeepLink({ type: "pin", id: place.id });
    const url = location.protocol.startsWith("http") ? `${location.origin}${location.pathname}${link}` : "";
    const txt = FL.formatTripPlanText({
      name: place.name,
      zone: place.note || "",
      lat: place.lat,
      lon: place.lon,
      baseIn: baseM != null ? baseM * 39.3700787 : null,
      surfaceLabel: intel?.surface?.label || "",
      slrLabel: intel?.slr?.shortLabel || "",
      snow48In: d?.om ? (d.om.snow48Cm || 0) * 0.393700787 : null,
      snow10In: d?.om ? (d.om.totalSnow10Cm || 0) * 0.393700787 : null,
      nwsEvents: (d?.nwsAlerts || []).map(a => a.event),
      url
    }, isImp());
    shareTripPlan(txt, `${place.name} Snow Report`);
  });
  document.getElementById("tourShareBtn")?.addEventListener("click", () => {
    const route = getTourById(state.openTourId);
    if (!route || !FL) return;
    const mid = getTourMidpoint(route);
    const proj = getTourProjection(route);
    const intel = computeTourIntel(route);
    const link = getTourLinkedPlace(route);
    const ld = link.isNear && link.place ? state.dataById[link.place.id] : null;
    const om = ld?.om || state.tourSamplesById[route.id]?.om || null;
    const hash = FL.encodeDeepLink({ type: "tour", id: route.id });
    const url = location.protocol.startsWith("http") ? `${location.origin}${location.pathname}${hash}` : "";
    const txt = FL.formatTripPlanText({
      name: route.name,
      zone: route.zone || "",
      lat: mid.lat,
      lon: mid.lon,
      baseIn: proj?.adjStartM != null ? proj.adjStartM * 39.3700787 : null,
      adjNote: proj?.aspect?.aspect ? `${proj.aspect.aspect} aspect-adj.` : "",
      score: intel?.score?.score ?? null,
      scoreTier: intel?.score?.tier || "",
      scoreReason: intel?.score?.reason || "",
      surfaceLabel: intel?.surface?.label || "",
      windLabel: intel?.wind?.label || "",
      slrLabel: intel?.slr?.shortLabel || "",
      snow48In: om ? (om.snow48Cm || 0) * 0.393700787 : null,
      snow10In: om ? (om.totalSnow10Cm || 0) * 0.393700787 : null,
      nwsEvents: (ld?.nwsAlerts || []).map(a => a.event),
      url
    }, isImp());
    shareTripPlan(txt, `${route.name} Trip Plan`);
  });
  document.getElementById("tourOfflineBtn")?.addEventListener("click", () => {
    const route = getTourById(state.openTourId);
    if (route) cacheTourOffline(route);
  });
  document.getElementById("deleteFromDetailBtn")?.addEventListener("click", () => {
    if (state.openDetailId) deletePlaceById(state.openDetailId);
  });

  document.getElementById("closePlaceBtn").addEventListener("click", () => closePlaceModal());
  document.getElementById("cancelPlaceBtn").addEventListener("click", () => closePlaceModal());
  document.getElementById("placeBackdrop").addEventListener("click", (e) => { if (e.target.id === "placeBackdrop") closePlaceModal(); });

  document.getElementById("placeWebcam").addEventListener("input", (e) => e.target.setCustomValidity(""));
  document.getElementById("placeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("placeId").value.trim();
    const name = document.getElementById("placeName").value.trim();
    const note = document.getElementById("placeNote").value.trim();
    const lat = parseFloat(document.getElementById("placeLat").value);
    const lon = parseFloat(document.getElementById("placeLon").value);
    const rawWebcam = document.getElementById("placeWebcam").value.trim();
    const webcamInput = document.getElementById("placeWebcam");
    const webcamUrl = rawWebcam ? safeHttpUrl(rawWebcam) : null;
    if (rawWebcam && !webcamUrl) {
      webcamInput.setCustomValidity("Please enter a valid http:// or https:// URL.");
      webcamInput.reportValidity();
      return;
    }
    webcamInput.setCustomValidity("");
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return;

    const rawSnow48 = parseFloat(document.getElementById("placeAlertSnow48").value);
    const rawMinBase = parseFloat(document.getElementById("placeAlertMinBase").value);
    const alertEnabled = document.getElementById("placeAlertEnabled").checked;
    const alertRule = normalizeAlertRule({
      enabled: alertEnabled,
      minSnow48In: isImp() ? rawSnow48 : (Number.isFinite(rawSnow48) ? rawSnow48 / 2.54 : 6),
      minBaseIn: isImp() ? rawMinBase : (Number.isFinite(rawMinBase) ? rawMinBase / 2.54 : 6),
      baseSource: document.getElementById("placeAlertBaseSrc").value,
      cooldownHours: parseInt(document.getElementById("placeAlertCooldown").value, 10)
    });

    let coordsChanged = true;
    if (id) {
      const idx = state.places.findIndex(p => p.id === id);
      if (idx >= 0) {
        const prev = state.places[idx];
        coordsChanged = Math.abs(prev.lat - lat) > 1e-6 || Math.abs(prev.lon - lon) > 1e-6;
        const next = { ...prev, id, name, note, lat, lon, alert: alertRule };
        if (webcamUrl) next.webcamUrl = webcamUrl;
        else delete next.webcamUrl;
        state.places[idx] = next;
      }
    } else {
      const entry = { id: slugify(name), name, note, lat, lon, alert: alertRule };
      if (webcamUrl) entry.webcamUrl = webcamUrl;
      state.places.push(entry);
    }
    savePlaces();
    if (alertRule.enabled && nativeBridge && typeof nativeBridge.requestNotificationPermission === "function") {
      nativeBridge.requestNotificationPermission().catch(() => {});
    }
    closePlaceModal();
    if (id && !coordsChanged) {
      renderAll();
      if (state.openDetailId === id) openDetail(id, true);
      if (state.openTourId != null) renderTourDetailBody(getTourById(state.openTourId));
    } else {
      state.hasFitBounds = false;
      await refreshAll();
    }
  });

  document.getElementById("deletePlaceBtn").addEventListener("click", () => {
    const id = document.getElementById("placeId").value;
    if (id) deletePlaceById(id);
  });

  document.getElementById("exportBtn").addEventListener("click", () => {
    exportTextFile("snowbase-places.json", JSON.stringify(state.places, null, 2), "application/json");
  });

  document.getElementById("importInput").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error("Expected a JSON array of places.");
      const clean = parsed.filter(p => p && typeof p.name === "string" && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)))
        .map(p => {
          const entry = { id: p.id || slugify(p.name), name: p.name.trim(), note: p.note || "", lat: Number(p.lat), lon: Number(p.lon) };
          if (p.reportKey && RESORT_SOURCES[p.reportKey]) entry.reportKey = p.reportKey;
          const wc = safeHttpUrl(p.webcamUrl);
          if (wc) entry.webcamUrl = wc;
          if (p.alert && typeof p.alert === "object") entry.alert = normalizeAlertRule(p.alert);
          return entry;
        });
      if (!clean.length) throw new Error("No valid places found.");
      state.places = clean;
      savePlaces();
      state.hasFitBounds = false;
      await refreshAll();
    } catch (err) {
      setNotice(`Import failed: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("resetBtn").addEventListener("click", async () => {
    state.places = DEFAULT_PLACES.map(p => ({ ...p }));
    savePlaces();
    state.hasFitBounds = false;
    await refreshAll();
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (document.getElementById("trackSaveBackdrop")?.classList.contains("open")) closeTrackSaveModal();
      else if (document.getElementById("exportTracksBackdrop")?.classList.contains("open")) closeExportTracksModal();
      else if (document.getElementById("placeBackdrop").classList.contains("open")) closePlaceModal();
      else if (document.getElementById("alertsBackdrop").classList.contains("open")) closeAlertsModal();
      else if (document.getElementById("tourDetailBackdrop").classList.contains("open")) closeTourDetail();
      else if (document.getElementById("detailBackdrop").classList.contains("open")) closeDetail();
      else if (state.tourDraw.active) stopTourDraw();
      else if (document.getElementById("scoutingMenu")?.open) document.getElementById("scoutingMenu").open = false;
      else if (state.mapFullscreen) setMapFullscreen(false);
    }
  });

  // Foreground auto-refresh when returning to the app after OM_TTL_MS
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.lastUpdated && (Date.now() - state.lastUpdated.getTime()) > OM_TTL_MS) {
      refreshAll();
    }
  });

  function hydrateFreshOmFromCache() {
    if (!state.places.length) return false;
    const now = Date.now();
    const entries = state.places.map(p => getCachedOmSpot(p.lat, p.lon, state.prefs.model));
    if (entries.some(e => !e || (now - e.ts) > OM_TTL_MS)) return false;
    let oldestTs = Infinity;
    for (let i = 0; i < state.places.length; i++) {
      const p = state.places[i];
      const e = entries[i];
      const om = processOmPayload(e.raw, state.prefs.model);
      if (!om) return false;
      if (e.ts < oldestTs) oldestTs = e.ts;
      const reportKey = getReportKey(p);
      state.dataById[p.id] = {
        om,
        snodas: getCachedSnodas(p.lat, p.lon, { allowStale: true }) || { depthM: null, sweMm: null, validTime: null },
        resort: reportKey ? getCachedResort(reportKey, { maxAgeMs: Infinity }) : null,
        nwsAlerts: getCachedNws(p.lat, p.lon, { allowStale: true }) || [],
        aspectHistory: getCachedAspectHistory(p.lat, p.lon, { allowStale: true })?.days || null,
        model: state.prefs.model,
        omCachedTs: null
      };
    }
    state.lastUpdated = new Date(oldestTs);
    return true;
  }

  // Boot — hydrate from Android SharedPreferences when running inside Capacitor
  async function boot() {
    if (nativeBridge && typeof nativeBridge.loadState === "function") {
      try {
        const st = await nativeBridge.loadState();
        if (Array.isArray(st?.places) && st.places.length > 0) {
          state.places = st.places;
          writeJsonStorage(STORAGE_KEY, state.places);
        } else {
          await nativeBridge.savePlaces({ places: state.places }).catch(() => {});
        }
        if (st?.prefs && typeof st.prefs === "object") {
          state.prefs = { unit: "imp", model: "best_match", view: "cards", sort: "custom", ...st.prefs };
          if (!MODEL_META[state.prefs.model]) state.prefs.model = "best_match";
          writeJsonStorage(PREFS_KEY, state.prefs);
        } else {
          await nativeBridge.savePrefs({ prefs: state.prefs }).catch(() => {});
        }
        if (st?.alertStatus) state.alertStatus = st.alertStatus;
      } catch (err) {
        console.warn("Native loadState failed, using localStorage:", err);
      }
    }
    renderAll();
    if (state.prefs.sort === "dist_asc" && (!state.userLocation || (Date.now() - (state.userLocation.ts || 0)) > GPS_MAX_AGE_MS)) {
      requestUserLocation({ silent: true }).catch(() => {});
    }
    if (state.prefs.view === "tours") {
      ensureToursGpsIfNeeded();
    }
    let hydrated = false;
    try {
      hydrated = hydrateFreshOmFromCache();
    } catch (err) {
      console.warn("Cache hydration failed:", err);
    }
    if (hydrated) {
      renderAll();
      refreshAspectHistoryInBackground(state.places);
    } else {
      refreshAll();
    }
    try {
      initMap();
    } catch (err) {
      console.warn("Map failed to initialize:", err);
    }

    // Service Worker for offline shell + tile cache (HTTPS / localhost only)
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    // Deep link handling (#tour=..., #pin=..., #ll=lat,lon,z)
    if (FL && location.hash) {
      const target = FL.decodeDeepLink(location.hash);
      if (target?.type === "tour" && target.id) {
        setTimeout(() => openTourDetail(target.id), 150);
      } else if (target?.type === "pin" && target.id) {
        setTimeout(() => openDetail(target.id), 350);
      } else if (target?.type === "ll" && state.map) {
        state.map.setView([target.lat, target.lon], target.zoom || 13);
        if (typeof state.openProbePopupAt === "function") {
          setTimeout(() => state.openProbePopupAt(target.lat, target.lon), 250);
        }
      }
    }
  }

  // Material Design 3 Light/Dark theme toggle
  const THEME_KEY = "snowbase_theme_v1";
  function applyTheme(theme) {
    const next = theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", next === "light" ? "#f6fafe" : "#0f1418");
    const lbl = document.getElementById("themeToggleLabel");
    if (lbl) lbl.textContent = next === "light" ? "Dark" : "Light";
    try { localStorage.setItem(THEME_KEY, next); } catch {}
  }
  const savedTheme = (() => { try { return localStorage.getItem(THEME_KEY); } catch { return null; } })();
  applyTheme(savedTheme || "dark");
  document.getElementById("themeToggleBtn")?.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
    applyTheme(cur === "light" ? "dark" : "light");
  });

  boot();
})();
