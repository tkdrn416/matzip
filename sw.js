// 오프라인 지원: 한 번 열어 두면 로밍이 끊겨도 목록·상세가 열리도록 앱 파일과 데이터를 저장.
// 한국어 지도(OpenFreeMap) 타일은 본 적 있는 구역만 따로 저장(최대 TILE_MAX개) → 로밍이 끊겨도 가 본 동네 지도는 보임.
// 구글 지도 타일과 Places 음식 사진(lh3.googleusercontent.com, 짧은 주소)은 약관상 저장하지 않음. GitHub Pages 등 https 에서만 동작.
const CACHE = "matzip-c50f5ffb3e"; // 파일이 바뀌면 이름도 바뀐다. scripts/stamp_sw.py 가 채운다(TripLib.APP_CACHE 와 같음)
// 앱 파일과 내용 해시(stamp_sw.py 가 채운다). 이 목록의 파일은 늘 설치된 한 벌만 쓴다.
const SHELL = {
  "./": "9d7d929b6a27",
  "./index.html": "9d7d929b6a27",
  "./list.html": "dccb2bf2ed18",
  "./manifest.webmanifest": "008dfa8154aa",
  "./assets/style.css": "d45f1234cde8",
  "./assets/app.js": "c8794f73759f",
  "./assets/nomap.js": "72a7e5434ec8",
  "./assets/early-card.js": "a89d7b6b2b6a",
  "./assets/early-paint.js": "d44ff3a7e0b9",
  "./data/commons.js": "a1d5506cb520",
  "./hotels.html": "ac12a80fe2fa",
  "./assets/hotels.js": "a00453a751f9",
  "./assets/hotels.css": "1fcaf2b084f1",
  "./data/hotels.js": "4a38466ad5bb",
  "./near.html": "4ea055b0212b",
  "./assets/near.js": "25265a41df3d",
  "./plan.html": "aef1979090fd",
  "./assets/plan.js": "2e0491667c11",
  "./trip.html": "ae43e40f4335",
  "./trip.webmanifest": "a6794bcc7d12",
  "./assets/trip.css": "1e0504bfc9eb",
  "./assets/trip.js": "24f239f7bae2",
  "./data/itinerary.js": "eb07bfe04223",
  "./data/review_photos.js": "e97a56afe74a",
  "./route.html": "39da7ce7bb9f",
  "./assets/route.js": "54f153824816",
  "./assets/route.css": "01fe9ed5448d",
  "./data/courses.js": "5cca64ca1cbe",
  "./data/plan_photos.js": "298e4de76438",
  "./assets/plan-photos.js": "643ab1b5e2e4",
  "./assets/course-time.js": "e4d56504cf28",
  "./assets/courses.js": "d91e7df2da97",
  "./assets/courses.css": "21798ac1a2d0",
  "./assets/page.css": "c3cc0f5f4a35",
  "./assets/nav.css": "6dba02d3fa76",
  "./assets/trip-lib.js": "884905a18ffe",
  "./data/our_hotels.js": "1346d01ec011",
  "./data/trip_plan.js": "ee85746b6057",
  "./data/streets.js": "f4fb201424fc",
  "./assets/config.js": "252bae1f9254",
  "./data/restaurants.js": "a942c5c7a994",
  "./data/landmarks.js": "8db155176e45",
  "./assets/icons/icon-192.png": "edf01324c452",
  "./assets/vendor/leaflet/leaflet.css": "a78371028241",
  "./assets/vendor/leaflet/images/layers.png": "1dbbe9d028e2",
  "./assets/vendor/leaflet/images/layers-2x.png": "066daca850d8",
  "./assets/vendor/leaflet/MarkerCluster.css": "614dea0a98ff",
  "./assets/vendor/leaflet/MarkerCluster.Default.css": "61258232d98d",
  "./assets/vendor/leaflet/leaflet.js": "db49d009c841",
  "./assets/vendor/leaflet/leaflet.markercluster.js": "1e4e1d22972a",
  "./assets/vendor/maplibre/maplibre-gl.css": "ab1e70d59ec4",
  "./assets/vendor/maplibre/maplibre-gl.js": "a9c9e2aa36d4",
  "./assets/vendor/maplibre/leaflet-maplibre-gl.js": "98373197b41a",
  "./assets/pwa.js": "f0930bdc9974",
  "./data/plan-photos/s/kiyomizu.webp": "8bc4cfb82247",
  "./data/plan-photos/s/bamboo.webp": "74f86aaf7de0",
  "./data/plan-photos/s/aquarium.webp": "afadcc082b00",
  "./data/plan-photos/s/shinsaibashi.webp": "31f49ed95004",
  "./data/plan-photos/s/lion.webp": "d3576ed2634e",
  "./data/plan-photos/g/kiyomizu.webp": "4eb5d407dabe",
  "./data/plan-photos/g/bamboo.webp": "32352f692645",
  "./data/plan-photos/g/aquarium.webp": "1b4794cd6ae8",
  "./data/plan-photos/g/shinsaibashi.webp": "8b2451a3ffd2",
  "./data/plan-photos/g/lion.webp": "7b4faed6ad15",
};
const TILE_CACHE = "matzip-tiles-v1";
const PHOTO_CACHE = "matzip-review-photos-v1";
const SAVED_CACHE = "matzip-saved-v1"; // '여행용으로 저장'으로 받은 사진. 앱을 고쳐도 지우지 않는다(TripLib.SAVED_CACHE)
const PHOTO_MAX = 48;
const TILE_MAX = 1500;
const TILE_HOSTS = ["tiles.openfreemap.org", "cdn.jsdelivr.net"]; // 지도 타일 + 웹폰트(Pretendard)
const FIXED = [TILE_CACHE, PHOTO_CACHE, SAVED_CACHE];
async function sha(buf) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
  return [...d.subarray(0, 6)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
// 새 버전 한 벌을 담는다. 해시가 맞는 파일만 받으므로 배포 직후 서버가 옛 파일을 섞어 줘도 걸러진다.
// 바뀌지 않은 파일은 이전 버전에서 옮겨 오고, 도중에 끊기면 다음에 이어서 받는다.
async function installShell() {
  const c = await caches.open(CACHE);
  const olds = await Promise.all((await caches.keys()).filter((k) => k !== CACHE && !FIXED.includes(k) && /^matzip-/.test(k)).map((k) => caches.open(k)));
  const good = async (res, h) => {
    if (!res || !res.ok) return null;
    const buf = await res.arrayBuffer();
    return (await sha(buf)) === h ? new Response(buf, { headers: { "content-type": res.headers.get("content-type") || "application/octet-stream" } }) : null;
  };
  const queue = Object.entries(SHELL);
  const work = async () => {
    while (queue.length) {
      const [u, h] = queue.shift();
      if (await good(await c.match(u), h)) continue;
      let res = null;
      for (const o of olds) if (!res) res = await good(await o.match(u), h);
      if (!res) res = await good(await fetch(u + "?v=" + h, { cache: "no-cache" }), h) || await good(await fetch(u, { cache: "reload" }), h);
      if (!res) throw new Error("다른 버전 파일 " + u);
      await c.put(u, res);
    }
  };
  await Promise.all([work(), work(), work(), work(), work(), work()]);
}
self.addEventListener("install", (e) => { e.waitUntil(installShell().then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && !FIXED.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
let putCount = 0;
async function trimTiles() {
  const c = await caches.open(TILE_CACHE);
  const keys = await c.keys();
  if (keys.length > TILE_MAX) spots = null;
  if (keys.length > TILE_MAX) await Promise.all(keys.slice(0, keys.length - TILE_MAX).map((k) => c.delete(k)));
}
// 타일 주소에는 지도 판 날짜가 들어 있다(/planet/20260101_…/14/x/y.pbf). 판이 바뀌면 저장해 둔 타일이 모두 어긋나므로
// 같은 자리(z/x/y)의 저장본을 찾아 쓴다.
const spot = (url) => (/\/planet\/[^/]+(\/\d+\/\d+\/\d+\.pbf)$/.exec(url) || [])[1] || "";
let spots = null; // 자리 → 저장된 주소
async function otherBuild(c, url) {
  const at = spot(url);
  if (!at) return null;
  if (!spots) spots = c.keys().then((ks) => new Map(ks.map((k) => [spot(k.url), k.url]).filter(([z]) => z)));
  const u = (await spots).get(at);
  return u ? c.match(u) : null;
}
async function tileFetch(req) {
  // 저장본이 있으면 바로 쓰고 뒤에서 갱신(stale-while-revalidate), 없으면 네트워크
  const c = await caches.open(TILE_CACHE);
  const hit = await c.match(req), old = hit ? null : await otherBuild(c, req.url);
  if (old) return old;
  const net = fetch(req).then((res) => {
    if (res && res.ok && (res.type === "cors" || res.type === "basic")) {
      c.put(req, res.clone()).then(() => { if (spots && spot(req.url)) spots.then((m) => m.set(spot(req.url), req.url)); }).catch(() => {});
      if (++putCount % 100 === 0) trimTiles();
    }
    return res;
  });
  if (hit) { net.catch(() => {}); return hit; }
  return net;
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
  e.respondWith(appFetch(e));
});
// 앱 파일은 설치된 한 벌에서만 꺼낸다(새 파일과 옛 파일이 섞이면 화면이 빈다. 새 버전은 뒤에서 통째로 받아 다음에 바뀐다).
async function appFetch(e) {
  const req = e.request, path = new URL(req.url).pathname;
  const hit = await caches.match(req, { cacheName: CACHE, ignoreSearch: true });
  if (hit) return hit;
  // 여행 사진은 바뀌지 않으니 저장본이 있으면 그대로 쓴다
  const kept = () => caches.match(req, { ignoreSearch: true });
  if (/\/data\/plan-photos\//.test(path)) { const p = await kept(); if (p) return p; }
  // 나머지는 네트워크 우선. 로밍처럼 느리면 3초 뒤 저장본을 먼저 보여 준다.
  // 가게 하나짜리 파일(data/place)은 없어도 전체 목록이 카드를 여니 3초만 기다린다.
  // 여행 사진(장당 100~180KB)은 앱을 고쳐도 지우지 않는 저장 캐시에 둔다. 앱 캐시에 두면 새 버전마다 지워져, 본 사진도 신호가 끊기면 안 나온다
  const into = /\/data\/plan-photos\//.test(path) ? SAVED_CACHE : CACHE;
  const net = fetch(req.url, { cache: "no-cache", credentials: "same-origin" }).then((res) => {
    if (res && res.ok) {
      const copy = res.clone(), put = () => caches.open(into).then((c) => c.put(req, copy));
      (into === CACHE ? caches.has(CACHE).then((on) => on && put()) : put()).catch(() => {}); // 새 버전이 지운 앱 캐시를 되살리지 않게
    }
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  const slow = new Promise((resolve) => setTimeout(() => kept().then((m) => { if (m) resolve(m); else if (/\/data\/place\//.test(path)) resolve(Response.error()); }), 3000));
  return Promise.race([net, slow]).catch(() => kept().then((m) => m || (req.mode === "navigate" ? caches.match("./index.html") : Response.error())));
}
