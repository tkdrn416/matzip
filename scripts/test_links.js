/* 페이지를 오가는 링크와 저장 검사.
   일정의 가게 링크를 열면 폰에서도 그 가게 핀이 보이는지, 링크가 건 필터가 남지 않는지,
   카드가 ✕ 한 번에 닫히는지, 다른 탭의 메모를 지우지 않는지를 본다.
   로컬 정적 서버와 크롬이 필요하다. CHROME_PATH 로 크롬을 지정한다. */
const assert = require("assert");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const which = (bin) => { try { return execFileSync("which", [bin], { encoding: "utf8" }).trim(); } catch (e) { return ""; } };
const CHROME = process.env.CHROME_PATH || which("google-chrome") || which("google-chrome-stable") || which("chromium") || which("chromium-browser");
if (!CHROME) { console.error("chrome not found"); process.exit(1); }
const TYPES = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  const file = path.normalize(path.join(ROOT, url === "/" ? "/index.html" : url));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("no"); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
});
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function main() {
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await require("puppeteer-core").launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  const errors = [];
  async function open(ctx, w, h, url, at) {
    const page = await ctx.newPage();
    if (at) await page.evaluateOnNewDocument((t) => { const D = Date, off = new D(t).getTime() - D.now(); window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off); } static now() { return D.now() + off; } }; }, at);
    page.on("pageerror", (e) => errors.push(url + " " + e));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, hasTouch: w < 900, isMobile: w < 900 });
    await page.evaluateOnNewDocument(() => {
      if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {});
      localStorage.setItem("matzip:helped", "1");
    });
    await page.setRequestInterception(true);
    page.on("request", (r) => (r.url().startsWith(base) ? r.continue() : r.abort()));
    await page.goto(base + url, { waitUntil: "load", timeout: 60000 });
    return page;
  }
  // 그 가게 카드(또는 말풍선)가 열리고 핀이 지도 안, 카드에 가리지 않은 곳에 있는지
  const shown = (id) => {
    const r = window.MATZIP.restaurants.find((x) => x.id === id), card = document.getElementById("pcard"), onCard = !!(card && !card.hidden && card.dataset.id === id);
    const pop = document.querySelector(".leaflet-popup"), pin = [...document.querySelectorAll(".leaflet-marker-icon")].find((e) => e.title === r.name_ko);
    const b = pin && pin.getBoundingClientRect(), top = onCard ? card.getBoundingClientRect().top : innerHeight;
    return (onCard || (pop && pop.textContent.includes(r.name_ko))) && b && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.top + b.height / 2 < top;
  };
  const LUNCH = "/?at=2026-12-27T12:40&meal=lunch#kyoto-169"; // 등급은 높지만 점심은 적당한 값: 1만엔 이하 필터에 가려지던 곳
  const see = async (page, id) => { await page.waitForFunction(shown, { timeout: 12000 }, id).catch(() => { throw new Error("가게가 안 보임 " + id + " " + page.url()); }); };
  try {
    await Promise.all([
      (async () => { // 폰
        const ctx = await browser.createBrowserContext();
        for (const url of [LUNCH, "/?at=2026-12-28T17:00#osaka-033", "/?at=2026-12-29T08:00#osaka-292", "/?at=2026-12-28T19:40&meal=dinner#osaka-026"]) {
          const p = await open(ctx, 390, 844, url), id = url.split("#")[1];
          await see(p, id);
          if (id === "osaka-026") {
            await wait(500);
            // 다른 핀을 이어서 눌러도 ✕ 한 번에 닫히고 이 페이지에 남는다
            for (const n of ["osaka-028", "osaka-032"]) {
              await p.evaluate((x) => { const r = window.MATZIP.restaurants.find((y) => y.id === x); window.MATZIP_VIEW(r.lat, r.lng, 18); }, n);
              await wait(500);
              await p.evaluate((x) => { const r = window.MATZIP.restaurants.find((y) => y.id === x); [...document.querySelectorAll(".leaflet-marker-icon")].find((e) => e.title === r.name_ko).click(); }, n);
              await p.waitForFunction((x) => document.getElementById("pcard").dataset.id === x, { timeout: 5000 }, n);
            }
            await p.evaluate(() => document.querySelector('#pcard [data-pc="close"]').click());
            await wait(700);
            assert.deepStrictEqual(await p.evaluate(() => [document.getElementById("pcard").hidden, location.pathname, location.hash]), [true, "/", ""], "✕ 한 번에 닫기");
          } else if (id === "osaka-292") {
            await p.evaluate(() => document.querySelector('#pcard [data-pc="more"]').click());
            await p.waitForFunction((x) => document.querySelector(`.item[data-id="${x}"] .more`), { timeout: 5000 }, id).catch(() => { throw new Error("자세히를 눌러도 목록에 없음"); });
          }
          await p.close();
        }
        await ctx.close();
      })(),
      (async () => { // PC: 말풍선이 열리고, 접어도 이 페이지에 남는다
        const ctx = await browser.createBrowserContext();
        for (const url of [LUNCH, "/?at=2026-12-29T18:15&meal=dinner#osaka-102"]) {
          const p = await open(ctx, 1280, 900, url);
          await see(p, url.split("#")[1]);
          await p.close();
        }
        const p = await open(ctx, 1280, 900, "/list.html#kyoto-175");
        await p.waitForSelector('.item[data-id="kyoto-175"] .more', { timeout: 12000 });
        await p.evaluate(() => document.querySelector('.item[data-id="kyoto-175"] .nmb').click());
        await wait(700);
        assert.deepStrictEqual(await p.evaluate(() => [location.pathname, document.querySelectorAll('.item[data-id="kyoto-175"] .more').length]), ["/list.html", 0], "접기");
        await ctx.close();
      })(),
      (async () => { // 일행이 보낸 찜 링크는 그 가게만
        const ctx = await browser.createBrowserContext();
        const p = await open(ctx, 390, 844, "/list.html#fav=osaka-026,kyoto-010");
        await p.waitForFunction(() => document.querySelectorAll(".item").length === 2, { timeout: 12000 }).catch(() => { throw new Error("찜 링크 가게 수"); });
        await ctx.close();
      })(),
      (async () => { // 새벽 교토 숙소 앞(난바에는 새벽 5시까지 여는 집이 있다): 여는 곳이 없다고 알리고, 누르면 닫은 곳까지 보인다
        const ctx = await browser.createBrowserContext();
        const p = await open(ctx, 390, 844, "/", "2026-12-28T02:20:00+09:00");
        await p.waitForFunction(() => { const b = document.getElementById("mapEmpty"); return b && !b.hidden; }, { timeout: 12000 }).catch(() => { throw new Error("빈 지도 안내 없음"); });
        await p.evaluate(() => document.querySelector('#mapEmpty [data-me="open"]').click());
        await p.waitForFunction(() => document.getElementById("mapEmpty").hidden && document.querySelectorAll(".leaflet-marker-icon").length > 5, { timeout: 5000 });
        await ctx.close();
      })(),
      (async () => { // 메모: 탭 두 개에서 적어도 둘 다 남는다
        const ctx = await browser.createBrowserContext();
        const a = await open(ctx, 390, 844, "/plan.html#2026-12-27"), b = await open(ctx, 390, 844, "/plan.html#2026-12-28");
        const write = async (p, d, t) => {
          await p.waitForFunction((k) => { if (document.querySelector(`[data-memo="${k}"]`)) return true; const t = document.querySelector(`[data-day="${k}"]`); if (t) t.click(); return false; }, { timeout: 12000, polling: 200 }, d);
          await p.evaluate((k, v) => { const e = document.querySelector(`[data-memo="${k}"]`); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, d, t);
          await wait(800);
        };
        await write(b, "2026-12-28", "둘째 날"); await write(a, "2026-12-27", "첫날");
        assert.deepStrictEqual(await a.evaluate(() => JSON.parse(localStorage.getItem("matzip:plan-memo"))), { "2026-12-28": "둘째 날", "2026-12-27": "첫날" });
        await ctx.close();
      })(),
      ...[["2026-12-29T09:20", "다음"], ["2026-12-29T11:00", "지금"], ["2026-12-28T20:00", "지금"], ["2026-12-28T23:30", null]].map(async ([t, want]) => { // 동선 맛집의 '지금'
        const ctx = await browser.createBrowserContext();
        const p = await open(ctx, 390, 844, "/route.html?now=" + t);
        await p.waitForFunction(() => document.querySelectorAll(".rows li[id]").length > 5, { timeout: 12000 });
        assert.strictEqual(await p.evaluate(() => { const n = document.querySelector(".nowb"); return n && n.textContent; }), want, "동선 표시 " + t);
        const dup = await p.evaluate(() => { const i = [...document.querySelectorAll("[id]")].map((e) => e.id); return i.filter((x, k) => i.indexOf(x) !== k); });
        assert.deepStrictEqual(dup, []);
        await ctx.close();
      }),
    ]);
    assert.deepStrictEqual(errors, []);
    console.log("links ok");
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
