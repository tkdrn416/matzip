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
  async function open(w, h, query) {
    const page = await browser.newPage();
    page.on("pageerror", (err) => errors.push(String(err)));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, hasTouch: w < 900, isMobile: w < 900 });
    await page.evaluateOnNewDocument(() => {
      if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {});
    });
    // 바깥 주소(지도 타일·웹폰트)는 받지 않는다
    await page.setRequestInterception(true);
    page.on("request", (r) => (r.url().startsWith(base) ? r.continue() : r.abort()));
    await page.goto(base + "/trip.html" + query, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForSelector(".day");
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
    assert.strictEqual(basic.stops, STOPS);
    assert.strictEqual(basic.now, "s-2026-12-29-9");
    assert.strictEqual(basic.next, 0, "마지막 일정 뒤엔 다음이 없다");
    assert.ok(basic.bar.includes("저녁 · 신세카이") && basic.bar.includes("19:50"), basic.bar);
    assert.ok(basic.overflow <= 0, "가로 넘침 " + basic.overflow);
    assert.deepStrictEqual(basic.nav, ["맛집지도", "호텔 근처", "여행 일정", "상세계획"]);
    // 맛집 DB를 불러오면 영업 표시와 사진이 채워진다
    await page.waitForFunction(() => document.querySelectorAll(".opt .st").length >= 30, { timeout: 20000 });
    const meal = await page.evaluate(() => {
      const opts = [...document.querySelectorAll("#s-2026-12-29-9 .opt")];
      return {
        first: opts[0].querySelector(".st").textContent,
        firstCls: opts[0].querySelector(".st").className,
        last: opts[2].querySelector(".st").className,
        walk: opts[0].querySelector(".meta").textContent,
        thumbs: document.querySelectorAll(".opt img.th").length,
        href: opts[2].querySelector("a").getAttribute("href"),
      };
    });
    assert.strictEqual(meal.first, "~20:00");
    assert.ok(/\bw\b/.test(meal.firstCls), "곧 닫는 집은 노란색 " + meal.firstCls);
    assert.ok(/\bo\b/.test(meal.last), meal.last);
    assert.ok(/걸어서 \d+분/.test(meal.walk), meal.walk);
    assert.ok(meal.thumbs >= 25, "사진 " + meal.thumbs);
    assert.strictEqual(meal.href, "./#osaka-052");
    await shot(page, "trip-now.png");
    // 큰 지도: 열고 뒤로 가기로 닫는다
    await page.evaluate(() => document.querySelector('[data-map="2026-12-29"]').scrollIntoView());
    await page.waitForFunction(() => document.querySelectorAll('[data-map="2026-12-29"] .mk').length > 0, { timeout: 20000 });
    await page.click('[data-map="2026-12-29"] [data-big]');
    await page.waitForSelector(".mapcard.is-big");
    const big = await page.evaluate(() => { const r = document.querySelector(".mapcard.is-big").getBoundingClientRect(); return [r.width, r.height, innerWidth, innerHeight]; });
    assert.strictEqual(big[0], big[2]); assert.strictEqual(big[1], big[3]);
    await page.click('[data-map="2026-12-29"] [data-area="오사카항"]');
    await shot(page, "trip-bigmap.png");
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector(".mapcard.is-big"));
    // 핀을 누르면 그 일정으로
    await page.evaluate(() => document.querySelector('[data-map="2026-12-29"] .mk').click());
    await page.waitForSelector(".stop.flash");
    // 준비 체크는 상세계획과 같은 칸에 저장
    await page.evaluate(() => document.querySelector("#prep").scrollIntoView());
    await page.click('#prep input[data-check="5"]');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("matzip:plan-check3"))["5"]);
    assert.strictEqual(saved, true);
    await page.close();

    // 여행 전: 표지에 D-day, 지금 표시 없음
    const before = await open(390, 800, "?now=2026-12-22T21:00");
    const pre = await before.evaluate(() => ({ dday: document.querySelector(".dday").textContent, bar: !!document.querySelector(".now-bar") }));
    assert.ok(pre.dday.includes("D-5"), pre.dday);
    assert.strictEqual(pre.bar, false);
    await before.close();

    // PC: 지도는 오른쪽에 붙어 있다
    const pc = await open(1280, 900, "#day-2026-12-30");
    const side = await pc.evaluate(() => {
      const d = document.querySelector("#day-2026-12-30");
      const main = d.querySelector(".day-main").getBoundingClientRect(), aside = d.querySelector(".day-side").getBoundingClientRect();
      return { right: aside.left > main.right - 1, sticky: getComputedStyle(d.querySelector(".day-side")).position };
    });
    assert.ok(side.right, "지도 오른쪽");
    assert.strictEqual(side.sticky, "sticky");
    await shot(pc, "trip-pc.png");
    await pc.close();

    assert.deepStrictEqual(errors, []);
    console.log("trip page ok");
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
