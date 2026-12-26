/* 여행 일정(trip.html) 브라우저 검사.
   여행 중 시각(?now=)으로 열어 지금 일정 표시, 식당 영업 채우기, 큰 지도 열고 닫기, 체크 저장, 폰 가로 넘침을 본다.
   로컬 정적 서버와 크롬이 필요하다. CHROME_PATH 로 크롬을 지정한다. SHOT_DIR 이 있으면 화면을 남긴다. */
const assert = require("assert");
const http = require("http");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const box = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "data/itinerary.js"), "utf8"), { window: box });
const IT = box.MATZIP_ITINERARY;
const STOPS = IT.days.reduce((n, d) => n + d.stops.length, 0);
// 한국어 벡터 지도(OpenFreeMap) 흉내: 스타일 → 벡터 소스 TileJSON → 날짜가 붙은 타일 주소
const OFM = "https://tiles.openfreemap.org";
function ofm(url) {
  if (/\/styles\/(liberty|dark)$/.test(url)) return { type: "application/json", body: JSON.stringify({ version: 8, sources: { openmaptiles: { type: "vector", url: OFM + "/planet" } }, layers: [{ id: "bg", type: "background", paint: { "background-color": "#eee" } }] }) };
  if (url === OFM + "/planet") return { type: "application/json", body: JSON.stringify({ tilejson: "3.0.0", tiles: [OFM + "/planet/20260101_001001_pt/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14 }) };
  if (/\/planet\/20260101_001001_pt\/\d+\/\d+\/\d+\.pbf$/.test(url)) return { type: "application/x-protobuf", body: "" };
  return null;
}
// 날씨 예보 응답(Open-Meteo, 위치 다섯 곳). 12/29 14~15시만 비 70%
function forecast() {
  const dates = IT.days.map((d) => d.d);
  return IT.days.map((_, i) => ({
    latitude: 35, longitude: 135.5, timezone: "Asia/Tokyo",
    daily: { time: dates, weather_code: [3, 1, 61, 0, 2], temperature_2m_max: [8.4, 9, 10.6, 11, 12], temperature_2m_min: [0.6, 1, 4.2, 5, 6], precipitation_probability_max: [20, 10, 70, 0, 10] },
    hourly: {
      time: dates.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`)),
      precipitation_probability: dates.flatMap((d) => Array.from({ length: 24 }, (_, h) => (d === "2026-12-29" && (h === 14 || h === 15) ? 70 : 10))),
    },
  }));
}

function which(bin) {
  try { return execFileSync("which", [bin], { encoding: "utf8" }).trim(); } catch (e) { return ""; }
}
function puppeteerChrome() {
  const root = path.join(process.env.HOME || "", ".cache", "puppeteer", "chrome");
  if (!fs.existsSync(root)) return "";
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) stack.push(p);
      else if (name === "chrome" || name === "google-chrome") return p;
    }
  }
  return "";
}
const CHROME = process.env.CHROME_PATH || which("google-chrome") || which("google-chrome-stable") || which("chromium") || which("chromium-browser") || puppeteerChrome();
if (!CHROME) { console.error("chrome not found"); process.exit(1); }

const TYPES = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".webmanifest": "application/manifest+json" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  const file = path.normalize(path.join(ROOT, url === "/" ? "/index.html" : url));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("no"); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
});

async function main() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const puppeteer = require("puppeteer-core");
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const errors = [];
  const weatherAsked = [];
  const mapAsked = [];
  async function open(w, h, query, opt) {
    const page = await browser.newPage();
    page.on("pageerror", (err) => errors.push(String(err)));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, hasTouch: w < 900, isMobile: w < 900 });
    await page.evaluateOnNewDocument(() => {
      if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {});
    });
    // 바깥 주소(지도 타일·웹폰트)는 받지 않는다
    if (opt && opt.noWx) await page.evaluateOnNewDocument(() => localStorage.removeItem("matzip:trip-wx"));
    if (opt && opt.noGL) await page.evaluateOnNewDocument(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { return /webgl/.test(k) ? null : get.call(this, k, o); }; });
    await page.setRequestInterception(true);
    page.on("request", (r) => {
      if (r.url().startsWith(base)) r.continue();
      else if (r.url().startsWith("https://api.open-meteo.com/") && !(opt && opt.noWx)) { weatherAsked.push(r.url()); r.respond({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(forecast()) }); }
      else if (r.url().startsWith(OFM) && ofm(r.url())) { const o = ofm(r.url()); mapAsked.push(r.url()); r.respond({ status: 200, contentType: o.type, headers: { "access-control-allow-origin": "*" }, body: o.body }); }
      else { if (/tile\.openstreetmap\.org/.test(r.url())) mapAsked.push(r.url()); r.abort(); }
    });
    const path = (opt && opt.path) || "/trip.html";
    await page.goto(base + path + query, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector((opt && opt.sel) || (path === "/trip.html" ? ".day" : ".grp"));
    return page;
  }
  async function shot(page, name) {
    if (!process.env.SHOT_DIR) return;
    await page.screenshot({ path: path.join(process.env.SHOT_DIR, name) });
  }
  try {
    // 폰 · 화요일 19:50 (신세카이 저녁)
    const page = await open(360, 760, "?now=2026-12-29T19:50");
    const basic = await page.evaluate(() => ({
      days: document.querySelectorAll(".day").length,
      stops: document.querySelectorAll(".stop").length,
      now: document.querySelector(".stop.is-now")?.id,
      next: document.querySelectorAll(".stop.is-next").length,
      bar: document.querySelector(".now-bar")?.textContent || "",
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      nav: [...document.querySelectorAll(".gnav a")].map((a) => a.textContent.trim()),
    }));
    assert.strictEqual(basic.days, IT.days.length);
    // 표지 띠와 한눈에 보기 사진: 실제로 그려지고, 섬네일은 글 왼쪽에 있다
    await page.waitForFunction(() => [...document.querySelectorAll(".cover-strip img, .glance img")].every((i) => i.complete && i.naturalWidth), { timeout: 10000 });
    const pics = await page.evaluate(() => [...document.querySelectorAll(".glance > a")].map((a) => { const i = a.querySelector("img").getBoundingClientRect(), t = a.querySelector("b").getBoundingClientRect(); return i.width > 60 && i.height > 60 && i.right <= t.left; }).concat([...document.querySelectorAll(".cover-strip img")].map((i) => { const b = i.getBoundingClientRect(); return b.width > 40 && b.height > 300; })));
    assert.ok(pics.length === IT.days.length * 2 && pics.every(Boolean), "표지·섬네일 사진 " + pics);
    assert.strictEqual(basic.stops, STOPS);
    assert.strictEqual(basic.now, "s-2026-12-29-9");
    assert.strictEqual(basic.next, 0, "마지막 일정 뒤엔 다음이 없다");
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll("#day-2026-12-29 .stop.past").length), 9, "지난 일정 흐리게");
    assert.strictEqual(await page.evaluate(() => document.querySelectorAll(".stop.past").length), 9, "다른 날은 그대로");
    assert.ok(basic.bar.includes("저녁 · 신세카이") && basic.bar.includes("19:50"), basic.bar);
    assert.ok(basic.overflow <= 0, "가로 넘침 " + basic.overflow);
    // 좁은 폰에서도 시각 글자가 번호 동그라미에 가리지 않는다
    const clip = await page.evaluate(() => [...document.querySelectorAll(".stop")].filter((li) => {
      const b = li.querySelector(".when b"), d = li.querySelector(".dot");
      if (!b || !d || getComputedStyle(d).display === "none") return false;
      const r = document.createRange(); r.selectNodeContents(b);
      return r.getBoundingClientRect().right > d.getBoundingClientRect().left - 4;
    }).map((li) => li.id));
    assert.deepStrictEqual(clip, []);
    assert.deepStrictEqual(basic.nav, ["맛집지도", "동선 맛집", "호텔 근처", "여행 일정", "상세계획"]);
    // 맛집 DB를 불러오면 영업 표시와 사진이 채워진다
    await page.waitForFunction(() => document.querySelectorAll(".opt .st").length >= 30, { timeout: 20000 });
    const meal = await page.evaluate(() => {
      const opts = [...document.querySelectorAll("#s-2026-12-29-9 .opt")];
      return {
        n: opts.length,
        first: opts[0].querySelector(".st").textContent,
        unsure: document.querySelector('#s-2026-12-29-9 .opt a[href*="osaka-052"] .st').textContent,
        unsureCls: document.querySelector('#s-2026-12-29-9 .opt a[href*="osaka-052"] .st').className,
        ask: document.querySelector('.opt a[href*="osaka-643"] .st').className,
        prices: [...document.querySelectorAll(".opt .meta")].filter((m) => /\d,\d{3}엔/.test(m.textContent)).length,
        ways: [...document.querySelectorAll(".leg .ways li")].map((li) => li.textContent.trim()),
        icons: [...document.querySelectorAll(".leg .ways li svg")].length,
        walk: opts[0].querySelector(".meta").textContent,
        thumbs: document.querySelectorAll(".opt img.th").length,
        href: opts[0].querySelector("a").getAttribute("href"),
      };
    });
    assert.strictEqual(meal.n, 6); // 쿠시카츠 셋·중국집, 다 붐빌 때 갈 큰 가게, 비 올 때 하루카스 식당가
    // 연말에 여는지 공지를 못 찾은 집은 초록이 아니라 '평소 …'로 (평소 영업시간일 뿐)
    assert.strictEqual(meal.first, "주문 ~22:00"); // 첫 후보는 연말에도 연다고 확인한 큰 가게
    assert.strictEqual(meal.unsure, "평소 주문 ~22:00");
    assert.ok(/\bu\b/.test(meal.unsureCls), "평소 영업은 테두리만 " + meal.unsureCls);
    assert.ok(/\bw\b/.test(meal.ask), "연말에 쉴 수도 있는 집은 노란색 " + meal.ask);
    assert.ok(meal.prices >= 36, "가격 표시 " + meal.prices);
    // 덜 기다리고 타는 법: 청수사 택시·버스, 기온 → 호텔, 교토 → 난바
    assert.ok(meal.ways.length >= 5 && meal.ways.some((t) => t.includes("요루버스")) && meal.ways.some((t) => t.includes("니시우메다")), meal.ways.join(" / "));
    assert.strictEqual(meal.icons, meal.ways.length);
    // 노란 영업 칩은 글자 폭만큼(설명 줄과 클래스가 섞이지 않게)
    const chipW = await page.evaluate(() => { const o = document.querySelector("#s-2026-12-29-9 .opt"); return [o.querySelector(".st").getBoundingClientRect().width, o.querySelector(".ot").getBoundingClientRect().width]; });
    assert.ok(chipW[0] < chipW[1] * 0.8, "칩 폭 " + chipW);
    assert.ok(/걸어서 \d+분/.test(meal.walk), meal.walk);
    assert.ok(meal.thumbs >= 25, "사진 " + meal.thumbs);
    assert.strictEqual(meal.href, "./?at=2026-12-29T19:50&meal=dinner#osaka-672"); // 지도에서도 그 시각 영업으로
    // 후보 밖 근처 맛집은 동선 맛집 탭으로: 개수는 그 탭과 같은 계산
    const more = await page.evaluate(() => {
      const a = document.querySelector("#s-2026-12-27-9 .more-link");
      const day = window.MATZIP_ITINERARY.days[0];
      const g = (window.TripLib.routeNear(day, window.MATZIP.restaurants).get(9) || []).filter((x) => !x.book);
      return { href: a.getAttribute("href"), txt: a.textContent.replace(/\s+/g, " "), n: g.length };
    });
    assert.strictEqual(more.href, "route.html#2026-12-27/9");
    assert.ok(more.n >= 3 && more.txt.includes(`${more.n}곳`), more.txt + " " + more.n);
    // 실시간 예보: 날짜 요약·카드·비 올 때 바깥 일정
    await page.waitForFunction(() => /11°/.test(document.querySelector('[data-wx="2026-12-29"]').textContent), { timeout: 8000 });
    const wx = await page.evaluate(() => ({
      chip: document.querySelector('[data-wx="2026-12-29"]').textContent,
      list: document.getElementById("wxList").textContent,
      src: document.getElementById("wxSrc").textContent,
      rain: [...document.querySelectorAll(".badge.rain")].map((b) => b.closest(".stop").id + " " + b.textContent),
      saved: !!localStorage.getItem("matzip:trip-wx"),
    }));
    assert.ok(wx.chip.includes("11°/4° 비 · 강수 70%") && wx.chip.includes("14~16시"), wx.chip);
    assert.ok(wx.list.includes("8° / 1°") && wx.list.includes("14~16시"), wx.list);
    assert.ok(wx.src.includes("Open-Meteo"), wx.src);
    assert.deepStrictEqual(wx.rain, ["s-2026-12-29-5 ☔ 70%"]);
    assert.ok(wx.saved);
    assert.strictEqual(weatherAsked.length, 1);
    assert.ok(/start_date=2026-12-27/.test(weatherAsked[0]) && /latitude=[\d.]+(%2C[\d.]+){4}/.test(weatherAsked[0]), weatherAsked[0]);
    // 택시 카드
    await page.evaluate(() => document.querySelector('#days [data-taxi="osaka"]').click());
    const taxi = await page.evaluate(() => { const d = document.getElementById("taxiCard"); return { open: d.open, text: d.textContent }; });
    assert.ok(taxi.open && taxi.text.includes("大阪府大阪市浪速区元町1-4-4") && taxi.text.includes("このホテルまでお願いします"), JSON.stringify(taxi));
    await shot(page, "trip-taxi.png");
    await page.click("#taxiCard [data-close]");
    assert.strictEqual(await page.evaluate(() => document.getElementById("taxiCard").open), false);
    assert.ok(await page.evaluate(() => document.querySelectorAll('.stop [data-taxi]').length) >= 4, "호텔 일정 택시 버튼");
    assert.ok(taxi.text.includes("四つ橋線なんば駅32番出口"), "호텔 택시 카드에 위치 설명");
    // 일본어로 보여 주기: 일정 카드와 준비·전화 탭
    await page.evaluate(() => document.querySelector('.stop [data-say="2026-12-29|12:35"]').click());
    const said = await page.evaluate(() => { const d = document.getElementById("taxiCard"); return { open: d.open, text: d.textContent, w: d.scrollWidth <= d.clientWidth }; });
    assert.ok(said.open && said.w && said.text.includes("サンタマリアは出航しますか") && said.text.includes("오늘 14시"), JSON.stringify(said));
    await page.click("#taxiCard [data-close]");
    await page.evaluate(() => document.querySelector('#sos [data-say="1"]').click());
    assert.ok((await page.$eval("#taxiCard", (d) => d.open && d.textContent)).includes("救急車を呼んでください"));
    await page.click("#taxiCard [data-close]");
    await shot(page, "trip-now.png");
    // 접근성(axe-core): 라이트·다크 모두 위반 없음
    async function axeRun(pg) {
      await pg.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
      return pg.evaluate(async () => (await window.axe.run(document, { resultTypes: ["violations"] })).violations.map((v) => `${v.id} ${v.nodes.length} ${v.nodes[0].target.join(" ")}`));
    }
    assert.deepStrictEqual(await axeRun(page), [], "axe light");
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
    assert.deepStrictEqual(await axeRun(page), [], "axe dark");
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
    // 큰 지도: 열고 뒤로 가기로 닫는다
    await page.browserContext().overridePermissions(base, ["geolocation"]);
    await page.setGeolocation({ latitude: 34.6525, longitude: 135.5063 });
    await page.evaluate(() => document.querySelector('[data-map="2026-12-29"]').scrollIntoView());
    await page.waitForFunction(() => document.querySelectorAll('[data-map="2026-12-29"] .mk').length > 0, { timeout: 20000 });
    // WebGL2가 되면 한국어 벡터 지도(오프라인 저장되는 타일), 안 되면 OSM 래스터
    const gl2 = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
    await page.waitForFunction(() => document.querySelector('[data-map="2026-12-29"] .leaflet-control-attribution'), { timeout: 20000 });
    if (gl2) {
      await page.waitForFunction(() => !!window.maplibregl, { timeout: 20000 });
      assert.ok(mapAsked.some((u) => u.endsWith("/styles/liberty")), "벡터 스타일 " + mapAsked.slice(0, 3));
      assert.ok(!mapAsked.some((u) => /tile\.openstreetmap\.org/.test(u)), "래스터 타일을 받지 않는다");
    } else assert.ok(mapAsked.some((u) => /tile\.openstreetmap\.org/.test(u)), "WebGL2 없으면 래스터");
    console.log("map", gl2 ? "vector" : "raster");
    await page.evaluate(() => document.querySelector('[data-map="2026-12-29"] [data-big]').scrollIntoView({ block: "center" }));
    const yOpen = await page.evaluate(() => window.scrollY);
    await page.click('[data-map="2026-12-29"] [data-big]');
    await page.waitForSelector(".mapcard.is-big");
    const big = await page.evaluate(() => { const r = document.querySelector(".mapcard.is-big").getBoundingClientRect(); return [r.width, r.height, innerWidth, innerHeight]; });
    assert.strictEqual(big[0], big[2]); assert.strictEqual(big[1], big[3]);
    // 내 위치: 누르면 파란 점과 정확도 원
    const paths = () => page.evaluate(() => document.querySelectorAll('[data-map="2026-12-29"] .leaflet-overlay-pane path').length);
    const pathsBefore = await paths();
    await page.click('[data-map="2026-12-29"] [data-locate]');
    await page.waitForFunction((n) => document.querySelectorAll('[data-map="2026-12-29"] .leaflet-overlay-pane path').length === n + 2, { timeout: 8000 }, pathsBefore);
    await page.click('[data-map="2026-12-29"] [data-area="오사카항"]');
    await new Promise((r) => setTimeout(r, 600));
    // 이름표는 서로·다른 핀과 겹치지 않고 지도 안에만
    const labels = await page.evaluate(() => {
      const box = document.querySelector('[data-map="2026-12-29"] .mapbox').getBoundingClientRect();
      const shown = [...document.querySelectorAll('[data-map="2026-12-29"] .leaflet-tooltip.mkl')].filter((el) => !el.classList.contains("off") && getComputedStyle(el).visibility === "visible").map((el) => el.getBoundingClientRect());
      const pairs = shown.flatMap((a, i) => shown.slice(i + 1).filter((b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)));
      const names = [...document.querySelectorAll('[data-map="2026-12-29"] .leaflet-tooltip.mkl:not(.off)')].map((el) => el.textContent).join("|");
      return { n: shown.length, names, overlap: pairs.length, outside: shown.filter((r) => r.left < box.left || r.right > box.right).length };
    });
    assert.ok(labels.n >= 2, "이름표 " + labels.n);
    // 큰 지도를 열자마자 구역을 눌러도 그 구역으로 간다
    assert.ok(labels.names.includes("가이유칸"), labels.names);
    assert.strictEqual(labels.overlap, 0);
    assert.strictEqual(labels.outside, 0);
    await shot(page, "trip-bigmap.png");
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector(".mapcard.is-big"));
    await new Promise((r) => setTimeout(r, 300));
    assert.strictEqual(await page.evaluate(() => window.scrollY), yOpen, "닫으면 연 자리로");
    await page.click('[data-map="2026-12-29"] [data-big]');
    await page.waitForSelector(".mapcard.is-big");
    await page.evaluate(() => [...document.querySelectorAll('[data-map="2026-12-29"] .mk')].find((m) => m.textContent === "10").click());
    await page.waitForFunction(() => !document.querySelector(".mapcard.is-big") && document.querySelector("#s-2026-12-29-9.flash"), { timeout: 8000 });
    await new Promise((r) => setTimeout(r, 900));
    const seen = await page.evaluate(() => { const r = document.getElementById("s-2026-12-29-9").getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
    assert.ok(seen, "큰 지도 핀을 누르면 그 일정이 화면에");
    // 핀을 누르면 그 일정으로
    await page.evaluate(() => document.querySelector('[data-map="2026-12-29"] .mk').click());
    await page.waitForSelector(".stop.flash");
    // 준비 체크는 상세계획과 같은 칸에 저장
    await page.evaluate(() => document.querySelector("#prep").scrollIntoView());
    await page.click('#prep input[data-check="5"]');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("matzip:plan-check3"))["5"]);
    assert.strictEqual(saved, true);
    // 여행용으로 저장: 사진은 앱을 고쳐도 남는 저장 캐시에
    await page.click("#tripSave");
    await page.waitForFunction(() => /저장 완료|저장\. 연결/.test(document.getElementById("tripSaveProg").textContent), { timeout: 120000 });
    const kept = await page.evaluate(async () => {
      const c = await caches.open("matzip-saved-v1");
      const keys = (await c.keys()).map((r) => new URL(r.url).pathname);
      return { n: keys.length, plan: keys.some((k) => k.includes("/data/plan-photos/aquarium.webp")), thumb: keys.some((k) => k.includes("/data/review-photos/")), want: window.TripPage.tripPhotos().length, msg: document.getElementById("tripSaveProg").textContent };
    });
    assert.ok(kept.plan && kept.thumb && kept.n === kept.want, JSON.stringify(kept));
    assert.ok(kept.msg.includes("사진 " + kept.want + "장 저장 완료"), kept.msg);
    const saveMore = await page.evaluate(async () => {
      const keys = (await (await caches.open("matzip-tiles-v1")).keys()).map((r) => r.url);
      return { planet: keys.filter((u) => u.includes("/planet/20260101_001001_pt/")).length, json: keys.some((u) => u.endsWith("/planet")), db: document.querySelectorAll('script[src="data/restaurants.js"]').length };
    });
    assert.ok(saveMore.planet > 100 && saveMore.json, "지도가 읽는 타일 주소로 저장 " + JSON.stringify(saveMore));
    assert.strictEqual(saveMore.db, 1, "맛집 DB는 한 번만");
    await page.close();

    // 지금 띠: 다음까지 남은 시간과 가는 길. 정해진 출발이 있으면 출발 시각 기준
    const p2 = await open(390, 800, "?now=2026-12-28T10:00");
    const bar2 = await p2.evaluate(() => ({ t: document.querySelector(".now-bar .now-t").textContent, go: document.querySelector(".now-bar .now-go")?.href || "", top: getComputedStyle(document.querySelector(".daynav")).top, h: document.querySelector(".now-bar").offsetHeight }));
    assert.ok(bar2.t.startsWith("지금 텐류지") && bar2.t.includes("다음 10:50 대나무숲 · 50분 뒤"), bar2.t);
    assert.ok(bar2.go.includes("destination=") && bar2.go.includes("travelmode=walking") && !bar2.go.includes("origin="), bar2.go);
    assert.strictEqual(bar2.top, bar2.h + "px", "날짜 탭이 지금 띠 바로 아래");
    await p2.close();
    let dep = null;
    IT.days.forEach((d) => d.stops.forEach((s, i) => {
      if (dep || !s.go || !s.go.t || !i) return;
      const m = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
      const at = m(s.go.t) - 14;
      if (m(d.stops[i - 1].t) <= at && at >= 0) dep = { d: d.d, t: `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`, go: s.go.t };
    }));
    assert.ok(dep, "출발 시각이 있는 이동");
    const p3 = await open(390, 800, `?now=${dep.d}T${dep.t}`);
    const t3 = await p3.evaluate(() => document.querySelector(".now-bar .now-t").textContent);
    assert.ok(t3.includes(`다음 ${dep.go} 하루카 16호 → 교토역`) && t3.includes("14분 뒤"), t3); // 예약한 열차는 이름으로
    await p3.close();

    // 이동 중·일정이 끝난 밤·자정 넘어: 떠난 곳이 아니라 타고 있는 열차, 그날 밤 숙소를 보여 준다
    const barAt = async (at) => {
      const p = await open(390, 800, "?now=" + at);
      const v = await p.evaluate(() => ({ t: document.querySelector(".now-bar .now-t").textContent, href: document.querySelector(".now-main").getAttribute("href"), go: document.querySelector(".now-go")?.href || "", taxi: document.querySelector(".now-taxi")?.dataset.taxi || "" }));
      await p.close();
      return v;
    };
    const [ride, night, past0, bye] = await Promise.all(["2026-12-28T08:40", "2026-12-29T21:30", "2026-12-28T00:20", "2026-12-31T16:00"].map(barAt));
    assert.ok(ride.t.startsWith("이동 중") && ride.t.includes("사가아라시야마") && ride.t.includes("09:10 도착") && ride.href === "#s-2026-12-28-2", JSON.stringify(ride));
    assert.ok(night.t.startsWith("숙소로 그레이스리") && night.t.includes("내일 08:00") && night.taxi === "osaka" && night.href === "#s-2026-12-30-0" && night.go.includes("travelmode=transit"), JSON.stringify(night));
    assert.ok(past0.t.startsWith("숙소로 다이와") && past0.t.includes("오늘 07:20") && past0.taxi === "kyoto", JSON.stringify(past0));
    assert.ok(!bye.taxi && bye.t.includes("간사이공항"), JSON.stringify(bye));

    // 그날 마지막 저녁을 먹는 중에도 숙소로 가는 버튼이 있다
    const supper = await barAt("2026-12-29T20:00");
    assert.ok(supper.t.startsWith("지금 저녁") && supper.taxi === "osaka" && supper.go.includes("travelmode=transit"), JSON.stringify(supper));
    // 떠나기 전에 열면 도착지 카드가 아니라 타는 곳·요금이 적힌 '가는 길'부터 보인다
    const pLeg = await open(390, 800, "?now=2026-12-27T13:57");
    await pLeg.waitForFunction(() => document.querySelectorAll(".opt .st").length >= 30, { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 400));
    const leg = await pLeg.evaluate(() => { const r = document.getElementById("leg-2026-12-27-5").getBoundingClientRect(), h = Math.max(...[...document.querySelectorAll(".daynav, .now-bar")].map((x) => x.getBoundingClientRect().bottom)); return { top: r.top, h, tel: [...document.querySelectorAll("#sos a[href^='tel:']")].length, near: [...document.querySelectorAll('.info a[href^="near.html"]')].map((a) => a.getAttribute("href")) }; });
    assert.ok(leg.top >= leg.h - 2 && leg.top < leg.h + 60, "가는 길이 가려짐 " + JSON.stringify(leg));
    assert.ok(leg.tel >= 6, "급할 때 전화 " + leg.tel);
    assert.deepStrictEqual(leg.near, ["near.html#kyoto", "near.html#osaka"]);
    await pLeg.close();

    // 지도에서 가게를 보고 뒤로 오면 보던 자리 그대로(맛집 카드가 나중에 채워져 길어져도)
    const seat = await open(390, 800, "?now=2026-12-22T10:00");
    const seen0 = () => seat.evaluate(() => { const e = [...document.querySelectorAll(".stop")].find((x) => x.getBoundingClientRect().bottom > 130); return [e.id, Math.round(e.getBoundingClientRect().top)]; });
    await seat.waitForFunction(() => document.querySelectorAll(".opt .st").length >= 30, { timeout: 20000 });
    await seat.evaluate(() => document.querySelector("#s-2026-12-30-11 .opt").scrollIntoView({ block: "center", behavior: "instant" }));
    const from = await seen0();
    await Promise.all([seat.waitForNavigation({ waitUntil: "domcontentloaded" }), seat.evaluate(() => document.querySelector("#s-2026-12-30-11 .opt a").click())]);
    assert.ok(seat.url().includes("?at=2026-12-30T20:00&meal=dinner#"), seat.url());
    await seat.goBack({ waitUntil: "domcontentloaded" });
    await seat.waitForFunction(() => document.querySelectorAll(".opt .st").length >= 30, { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 500));
    const to = await seen0();
    assert.ok(from[0] === to[0] && Math.abs(from[1] - to[1]) <= 4, from + " → " + to);
    // 저장값이 깨져 있어도 화면이 뜬다
    await seat.evaluate(() => { localStorage.setItem("matzip:plan-check3", "5"); localStorage.setItem("matzip:picks", "[]"); });
    await seat.reload({ waitUntil: "domcontentloaded" });
    await seat.waitForSelector("#prep input");
    await seat.evaluate(() => { localStorage.removeItem("matzip:plan-check3"); localStorage.removeItem("matzip:picks"); });
    await seat.close();

    // 같은 시각에 시작하는 두 일정(12/30 08:00 정리권 신청·아침)은 둘 다 지금
    const p4 = await open(390, 800, "?now=2026-12-30T08:05");
    const same = await p4.evaluate(() => ({ t: document.querySelector(".now-bar .now-t").textContent, now: [...document.querySelectorAll(".stop.is-now")].map((e) => e.id) }));
    assert.ok(same.t.includes("번호표(정리권)") && same.t.includes("아침"), same.t);
    assert.deepStrictEqual(same.now, ["s-2026-12-30-0", "s-2026-12-30-1"]);
    await p4.close();

    // WebGL2가 없는 기기: 래스터 지도로 핀이 그려진다
    const nogl = await open(390, 800, "#day-2026-12-28", { noGL: true });
    await nogl.evaluate(() => document.querySelector('[data-map="2026-12-28"]').scrollIntoView());
    await nogl.waitForFunction(() => document.querySelectorAll('[data-map="2026-12-28"] .mk').length > 0 && document.querySelector('[data-map="2026-12-28"] .leaflet-tile-pane img, [data-map="2026-12-28"] .leaflet-tile'), { timeout: 20000 });
    await nogl.close();

    // 여행 전: 표지에 D-day, 지금 표시 없음
    const before = await open(390, 800, "?now=2026-12-22T21:00");
    const pre = await before.evaluate(() => ({ dday: document.querySelector(".dday").textContent, bar: !!document.querySelector(".now-bar") }));
    assert.ok(pre.dday.includes("D-5"), pre.dday);
    assert.strictEqual(pre.bar, false);
    await before.close();

    // PC: 지도는 오른쪽에 붙어 있다
    const pc = await open(1280, 900, "#day-2026-12-30", { noWx: true });
    // 예보를 못 받으면 기상청 문구가 있는 날만 날씨 칸, 없는 날은 빈 칸 없이
    const wxOff = await pc.evaluate(() => [...document.querySelectorAll(".facts li.wx")].map((li) => getComputedStyle(li).display === "none" ? "-" : li.textContent.trim()));
    assert.deepStrictEqual(wxOff.map((t) => (t === "-" ? "-" : "on")), ["on", "on", "on", "-", "on"], JSON.stringify(wxOff));
    const side = await pc.evaluate(() => {
      const d = document.querySelector("#day-2026-12-30");
      const main = d.querySelector(".day-main").getBoundingClientRect(), aside = d.querySelector(".day-side").getBoundingClientRect();
      return { right: aside.left > main.right - 1, sticky: getComputedStyle(d.querySelector(".day-side")).position };
    });
    assert.ok(side.right, "지도 오른쪽");
    assert.strictEqual(side.sticky, "sticky");
    await pc.evaluate(() => document.querySelector('[data-map="2026-12-30"]').scrollIntoView());
    await pc.waitForFunction(() => document.querySelectorAll('[data-map="2026-12-30"] .mk').length > 0, { timeout: 20000 });
    await pc.click('[data-map="2026-12-30"] [data-big]');
    await pc.waitForSelector(".mapcard.is-big");
    const top = await pc.evaluate(() => [[640, 60], [200, 300], [900, 600]].every(([x, y]) => document.elementFromPoint(x, y).closest(".mapcard.is-big")));
    assert.ok(top, "PC 큰 지도가 본문·탭 위에");
    await pc.keyboard.press("Escape");
    await shot(pc, "trip-pc.png");
    await pc.close();

    // 동선 맛집 탭: 일정 카드 링크(#날짜/일정 번호)로 들어오면 그 칸으로, 목록은 걸어서 N분 안·그 시각 영업
    const rt = await open(390, 844, "#2026-12-27/9", { path: "/route.html" });
    await rt.waitForFunction(() => document.querySelectorAll(".grp .rows li").length > 20 && window.scrollY > 300, { timeout: 20000 });
    const rtInfo = await rt.evaluate(() => {
      const T = window.TripLib, by = new Map(window.MATZIP.restaurants.map((r) => [r.id, r]));
      const day = window.MATZIP_ITINERARY.days[0];
      const bad = [];
      document.querySelectorAll(".grp").forEach((g) => {
        const s = day.stops[+g.dataset.i], at = T.stopTime(s).split(":").map(Number);
        g.querySelectorAll(".rows li[id]").forEach((li) => {
          if (li.querySelector(".tag")) return; // 일정 후보·내가 고른 곳은 일정 카드와 같은 목록
          const r = by.get(li.id.replace(/^r-\d+-/, ""));
          if (!r || T.walkMin(T.dist(s, r)) > 10 || T.dayStatus(r, day.d, at[0] * 60 + at[1]).s === "x") bad.push(li.id);
        });
      });
      const box = document.getElementById("g-2026-12-27-9").getBoundingClientRect();
      return {
        nav: [...document.querySelectorAll(".gnav a")].map((a) => a.textContent.trim()),
        cur: document.querySelector(".gnav a[aria-current=page]").textContent.trim(),
        tabs: [...document.querySelectorAll(".rt-days [role=tab]")].map((b) => b.getAttribute("aria-selected")),
        bad, top: Math.round(box.top),
        dupSight: (() => { const meal = new Set([...document.querySelectorAll(".grp.meal .rows li[id]")].map((li) => li.id.replace(/^r-\d+-/, ""))); const seen = new Set(), dup = []; document.querySelectorAll(".grp:not(.meal) .rows li[id]").forEach((li) => { const id = li.id.replace(/^r-\d+-/, ""); if (meal.has(id) || seen.has(id)) dup.push(id); seen.add(id); }); return dup; })(),
        n10: document.querySelector('[data-day="2026-12-27"] small').textContent,
      };
    });
    assert.deepStrictEqual(rtInfo.nav, basic.nav);
    assert.strictEqual(rtInfo.cur, "동선 맛집");
    assert.deepStrictEqual(rtInfo.tabs, ["true", "false", "false", "false", "false"]);
    assert.deepStrictEqual(rtInfo.bad, []);
    assert.deepStrictEqual(rtInfo.dupSight, [], "둘러보는 곳 칸엔 식사 칸·다른 칸에 없는 가게만");
    assert.ok(rtInfo.top >= 0 && rtInfo.top < 400, "저녁 칸으로 " + rtInfo.top);
    // 지도의 맛집 핀을 누르면 목록의 그 줄로
    await rt.waitForFunction(() => document.querySelectorAll("#rtMap .fd").length > 20, { timeout: 20000 });
    await rt.evaluate(() => scrollTo(0, 0));
    const pinTo = await rt.evaluate(() => { const m = document.querySelectorAll("#rtMap .fdw")[5]; return m.title || m.getAttribute("title"); });
    await rt.evaluate(() => document.querySelectorAll("#rtMap .fdw")[5].dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await rt.waitForFunction(() => document.querySelector(".rows li.flash"), { timeout: 5000 });
    await new Promise((r) => setTimeout(r, 900));
    const flashed = await rt.evaluate(() => { const li = document.querySelector(".rows li.flash"); const b = li.getBoundingClientRect(); return { name: li.querySelector("b").textContent, inView: b.top > 0 && b.bottom < innerHeight }; });
    assert.ok(flashed.inView, "핀 → 목록 줄 " + JSON.stringify(flashed));
    assert.ok(!pinTo || pinTo === flashed.name, pinTo + " / " + flashed.name);
    // 걸어서 15분: 더 많아지고 이 기기에 기억, 날짜 탭 바꾸기
    await rt.click('.seg [data-walk="15"]');
    const n15 = await rt.evaluate(() => [document.querySelector('[data-day="2026-12-27"] small').textContent, localStorage.getItem("matzip:route-walk")]);
    assert.ok(parseInt(n15[0], 10) > parseInt(rtInfo.n10, 10), n15[0] + " > " + rtInfo.n10);
    assert.strictEqual(n15[1], "15");
    await rt.click('.seg [data-walk="10"]');
    await rt.click('[data-day="2026-12-30"]');
    const d30 = await rt.evaluate(() => [location.hash, document.querySelector('[aria-selected="true"]').dataset.day, document.querySelectorAll(".grp").length]);
    assert.deepStrictEqual(d30.slice(0, 2), ["#2026-12-30", "2026-12-30"]);
    assert.ok(d30[2] >= 3, "12/30 칸 " + d30[2]);
    assert.deepStrictEqual(await axeRun(rt), [], "axe route light");
    await rt.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
    assert.deepStrictEqual(await axeRun(rt), [], "axe route dark");
    await shot(rt, "route-phone.png");
    await rt.close();

    // 떠나기 전: 첫 화면에 할 일이 보이고, 체크하면 줄어든다
    const early = await open(390, 844, "?now=2026-12-24T10:00");
    const todo = () => early.evaluate(() => [+document.getElementById("todoN").textContent, document.querySelectorAll("#todo li").length, document.getElementById("todo").getBoundingClientRect().top + scrollY]);
    const [n0, li0, top0] = await todo();
    assert.ok(n0 > 0 && n0 === li0 && top0 < 700, "떠나기 전 할 일 " + [n0, li0, top0]);
    await early.evaluate(() => [...document.querySelectorAll("#prep input[data-check]")].find((b) => !b.checked).click());
    assert.deepStrictEqual((await todo()).slice(0, 2), [n0 - 1, li0 - 1]);
    // 위쪽 띠: 비행 중에는 '나서요'가 없고, 택시·열차 안에서는 이동 중, 열차 앞에는 나설 시각
    for (const [t, want, no] of [["2026-12-27T08:00", "지금 인천", "나서요"], ["2026-12-27T14:10", "이동 중", "나설"], ["2026-12-28T08:05", "08:12에는 나서요", "이동 중"], ["2026-12-28T16:20", "이동 중", "나설"], ["2026-12-29T08:57", "지금 난바역", "이동 중"]]) {
      const b = await open(390, 844, "?now=" + t), txt = await b.$eval(".now-bar", (e) => e.textContent);
      assert.ok(txt.includes(want) && !txt.includes(no), t + " " + txt);
      await b.close();
    }
    // 끼니 추천 몇 곳만 보일 때 찾아도 전체에서 찾는다
    await early.close();
    const all = await open(390, 844, "?at=2026-12-27T12:40&meal=lunch", { path: "/index.html", sel: ".item" });
    const few = await all.$$eval(".item", (x) => x.length);
    await all.evaluate(() => { const q = document.getElementById("q"); q.value = "텐동"; q.dispatchEvent(new Event("input", { bubbles: true })); });
    await all.waitForFunction(() => /텐동|누마타/.test((document.querySelector(".item") || {}).textContent || ""), { timeout: 8000 });
    assert.ok(few <= 12, "끼니 추천 " + few);
    // 호텔 근처: 그 끼니에 피하라고 한 집은 첫 줄에 오지 않는다
    await all.close();
    const nr = await open(390, 844, "?at=2026-12-27T12:40", { path: "/near.html", sel: "#lists .row" });
    assert.ok(await nr.evaluate(() => [...document.querySelectorAll("#lists ul")].every((u) => u.children.length < 2 || !u.children[0].querySelector(".ravoid"))), "피할 집이 맨 위");
    await nr.close();

    assert.deepStrictEqual(errors, []);
    console.log("trip page ok");
  } catch (e) {
    console.error("page errors", errors);
    throw e;
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
