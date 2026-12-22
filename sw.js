// 오프라인 지원: 한 번 열어 두면 로밍이 끊겨도 목록·상세가 열리도록 앱 파일과 데이터를 저장.
// 한국어 지도(OpenFreeMap) 타일은 본 적 있는 구역만 따로 저장(최대 TILE_MAX개) → 로밍이 끊겨도 가 본 동네 지도는 보임.
// 구글 지도 타일과 Places 음식 사진(lh3.googleusercontent.com, 짧은 주소)은 약관상 저장하지 않음. GitHub Pages 등 https 에서만 동작.
const CACHE = "matzip-v66";
const MAP_SHELL = [
  "./assets/vendor/leaflet/leaflet.css",
  "./assets/vendor/leaflet/MarkerCluster.css",
  "./assets/vendor/leaflet/MarkerCluster.Default.css",
  "./assets/vendor/leaflet/leaflet.js",
  "./assets/vendor/leaflet/leaflet.markercluster.js",
  "./assets/vendor/maplibre/maplibre-gl.css",
  "./assets/vendor/maplibre/maplibre-gl.js",
  "./assets/vendor/maplibre/leaflet-maplibre-gl.js",
];
const TILE_CACHE = "matzip-tiles-v1";
const PHOTO_CACHE = "matzip-review-photos-v1";
const SAVED_CACHE = "matzip-saved-v1"; // '여행용으로 저장'으로 받은 사진. 앱을 고쳐도 지우지 않는다(TripLib.SAVED_CACHE)
const PHOTO_MAX = 48;
const TILE_MAX = 1500;
const TILE_HOSTS = ["tiles.openfreemap.org", "cdn.jsdelivr.net"]; // 지도 타일 + 웹폰트(Pretendard)
const SHELL = [
  "./", "./index.html", "./list.html", "./manifest.webmanifest",
  "./assets/style.css", "./assets/app.js", "./assets/nomap.js", "./assets/early-card.js", "./assets/early-paint.js", "./data/commons.js", "./hotels.html", "./assets/hotels.js", "./assets/hotels.css", "./data/hotels.js", "./near.html", "./assets/near.js", "./plan.html", "./assets/plan.js",
  "./trip.html", "./trip.webmanifest", "./assets/trip.css", "./assets/trip.js", "./data/itinerary.js", "./data/review_photos.js", "./route.html", "./assets/route.js", "./assets/route.css",
  "./data/courses.js", "./data/plan_photos.js", "./assets/plan-photos.js", "./assets/course-time.js", "./assets/courses.js", "./assets/courses.css",
  "./assets/page.css", "./assets/nav.css", "./assets/trip-lib.js", "./data/our_hotels.js", "./data/trip_plan.js", "./data/streets.js", "./assets/config.js", "./data/restaurants.js", "./data/landmarks.js",
  "./assets/icons/icon-192.png",
];
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL);
    // 지도나 일정 페이지에서 설치할 때만 지도 라이브러리를 미리 담는다. 목록 설치는 그대로 가볍게.
    let onMap = false;
    try {
      const cs = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
      onMap = cs.some((cl) => {
        const p = new URL(cl.url).pathname;
        return /\/((index|plan|trip|route|near)\.html)?$/.test(p);
      });
    } catch (err) { /* */ }
    // 여행용으로 저장한 적이 있으면(저장 캐시가 있으면) 업데이트 때도 지도 라이브러리를 잃지 않게 담는다
    if (!onMap) onMap = await caches.has(SAVED_CACHE).catch(() => false);
    if (onMap) await c.addAll(MAP_SHELL);
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== TILE_CACHE && k !== PHOTO_CACHE && k !== SAVED_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
let putCount = 0;
async function trimTiles() {
  const c = await caches.open(TILE_CACHE);
  const keys = await c.keys();
  if (keys.length > TILE_MAX) await Promise.all(keys.slice(0, keys.length - TILE_MAX).map((k) => c.delete(k)));
}
function tileFetch(req) {
  // 저장본이 있으면 바로 쓰고 뒤에서 갱신(stale-while-revalidate), 없으면 네트워크
  return caches.open(TILE_CACHE).then((c) => c.match(req).then((hit) => {
    const net = fetch(req).then((res) => {
      if (res && res.ok && (res.type === "cors" || res.type === "basic")) {
        c.put(req, res.clone());
        if (++putCount % 100 === 0) trimTiles();
      }
      return res;
    });
    if (hit) { net.catch(() => {}); return hit; }
    return net;
  }));
}
function isReviewPhoto(url) {
  return url.pathname.indexOf("/data/review-photos/") >= 0;
}
let photoWrite = Promise.resolve();
function saveReviewPhoto(cache, req, res) {
  const job = photoWrite.then(async () => {
    await cache.put(req, res);
    const keys = await cache.keys();
    if (keys.length > PHOTO_MAX) await Promise.all(keys.slice(0, keys.length - PHOTO_MAX).map((key) => cache.delete(key)));
  });
  photoWrite = job.then(() => {}, () => {});
  return job;
}
function reviewPhotoFetch(req) {
  return caches.open(PHOTO_CACHE).then((cache) => cache.match(req).then((h) => h || caches.open(SAVED_CACHE).then((s) => s.match(req))).then((hit) => {
    const net = fetch(req).then(async (res) => {
      if (res && res.ok) await saveReviewPhoto(cache, req, res.clone()).catch(() => {});
      return res;
    });
    if (hit) { net.catch(() => {}); return hit; }
    return net;
  }));
}
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  if (TILE_HOSTS.includes(url.hostname)) { e.respondWith(tileFetch(e.request)); return; }
  if (url.origin === location.origin && isReviewPhoto(url)) { e.respondWith(reviewPhotoFetch(e.request)); return; }
  // Places 사진 프록시와 lh3 짧은 주소는 캐시하지 않는다. 워커가 다른 출처여도, 같은 출처에 붙어 있어도 저장하지 않는다.
  if (url.hostname === "lh3.googleusercontent.com" || url.pathname.indexOf("/photo/") === 0) return;
  if (url.origin !== location.origin) return;
  // 네트워크 우선(최신 데이터). 단, 로밍처럼 느리면 3초 뒤 저장본을 먼저 보여 주고 네트워크 응답은 다음을 위해 저장
  // 브라우저 HTTP 캐시(깃허브 페이지 10분)에 묵은 파일이 있어도 서버에 새 버전이 있는지 확인(no-cache = 바뀐 것만 받음)
  const net = fetch(url.href, { cache: "no-cache", credentials: "same-origin" }).then((res) => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  });
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  const slow = new Promise((resolve) => setTimeout(() => cached().then((m) => m && resolve(m)), 3000));
  e.respondWith(
    Promise.race([net, slow])
      .catch(() => cached().then((m) => m || (e.request.mode === "navigate" ? caches.match("./index.html") : Response.error())))
  );
  e.waitUntil(net.catch(() => {}));
});
