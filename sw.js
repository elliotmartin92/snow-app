/* SnowBase Service Worker — lightweight offline app-shell & tile caching */
const SHELL_CACHE = "snowbase-shell-v1";
const TILE_CACHE = "snowbase-tiles-v1";
const MAX_TILE_ENTRIES = 1200;

const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./js/units.js",
  "./js/snow-math.js",
  "./js/alerts.js",
  "./js/routes-data.js",
  "./js/tours.js",
  "./js/future-radar.js",
  "./js/tracks.js",
  "./js/terrain-overlays.js",
  "./js/snow-intel.js",
  "./js/map-layers.js",
  "./js/field-log.js",
  "./js/app.js"
];

const CACHEABLE_TILE_HOSTS = [
  "basemap.nationalmap.gov",
  "carto.nationalmap.gov",
  "tile.openstreetmap.org",
  "tiles.opensnowmap.org",
  "tile.waymarkedtrails.org",
  "s3.amazonaws.com",
  "gibs.earthdata.nasa.gov",
  "lfps.usgs.gov"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== TILE_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

function isTileRequest(url) {
  if (!CACHEABLE_TILE_HOSTS.some((h) => url.hostname.endsWith(h))) return false;
  return /tile|exportImage|contours|terrarium|wmts/i.test(url.pathname + url.search);
}

async function trimTileCache() {
  try {
    const cache = await caches.open(TILE_CACHE);
    const keys = await cache.keys();
    if (keys.length > MAX_TILE_ENTRIES) {
      const toDelete = keys.slice(0, keys.length - MAX_TILE_ENTRIES);
      await Promise.all(toDelete.map((req) => cache.delete(req)));
    }
  } catch { /* ignore */ }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  let url;
  try { url = new URL(req.url); } catch { return; }

  // Same-origin app shell: network-first with offline cache fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match("./index.html")))
    );
    return;
  }

  // Map/elevation/scouting tiles: cache-first with background refresh cap
  if (isTileRequest(url)) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res && (res.ok || res.type === "opaque")) {
          cache.put(req, res.clone()).then(trimTileCache).catch(() => {});
        }
        return res;
      })
    );
  }
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_TILES" || !Array.isArray(data.urls)) return;
  const replyPort = event.ports && event.ports[0];
  event.waitUntil((async () => {
    const cache = await caches.open(TILE_CACHE);
    let saved = 0;
    const urls = data.urls.slice(0, 250);
    for (const u of urls) {
      try {
        const existing = await cache.match(u);
        if (existing) { saved++; continue; }
        const res = await fetch(u, { mode: "cors" });
        if (res && res.ok) {
          await cache.put(u, res);
          saved++;
        }
      } catch { /* skip individual failed tiles */ }
    }
    await trimTileCache();
    if (replyPort) replyPort.postMessage({ saved, total: urls.length });
  })());
});
