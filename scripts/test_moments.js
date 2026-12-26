/* 여행 중 순간 검사: 계획보다 늦거나 이른 시각에 열어도 지금 기준으로 맞게 보이는지.
   주문이 끝난 집, 나설 시각, 아침의 호텔 근처, 일정에서 피하라고 한 집, 연말 공지가 없는 집, 고른 식사가 있는 날의 지도를 본다.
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
  const on = async (w, url, at, fn) => { const ctx = await browser.createBrowserContext(); try { await fn(await open(ctx, w, 844, url, at)); } catch (e) { e.message = url + " " + (at || "") + ": " + e.message; throw e; } finally { await ctx.close(); } };
  const ready = (p, sel) => p.waitForFunction((s) => document.querySelector(s), { timeout: 12000 }, sel);
  const bar = (p) => ready(p, ".now-bar .now-t").then(() => p.$eval(".now-bar .now-t", (e) => e.textContent));
  const phone = (url, at, fn) => on(390, url, at, fn);
  try {
    await Promise.all([
      // 주문이 끝난 집은 '주문 끝'으로, 뒤에. 링크는 지금 시각으로
      phone("/route.html?now=2026-12-27T20:10", "", async (p) => {
        await ready(p, "#r-9-kyoto-003, [id$='-kyoto-003']");
        const v = await p.evaluate(() => { const li = document.querySelector("[id$='-kyoto-003']"), g = li.closest(".grp"); return { t: li.querySelector(".st").textContent, href: li.querySelector("a").getAttribute("href"), sub: g.querySelector(".sub").textContent, opts: [...g.querySelectorAll(".rows")[0].children].filter((x) => /일정 후보/.test(x.textContent)).map((x) => x.querySelector(".st").className) }; });
        assert.strictEqual(v.t, "주문 끝"); assert.ok(v.href.includes("T20:10&meal=dinner"), v.href); assert.ok(v.sub.includes("20:10"), v.sub);
        assert.strictEqual(v.opts[v.opts.length - 1], "st x", v.opts.join());
      }),
      phone("/trip.html?now=2026-12-27T20:10", "", async (p) => {
        await p.waitForFunction(() => [...document.querySelectorAll('.opt a[href*="kyoto-003"] .st')].some((e) => e.textContent === "주문 끝"), { timeout: 12000 });
      }),
      // 저녁까지 끝난 밤에는 호텔 근처로 안내
      phone("/route.html?now=2026-12-28T21:30", "", async (p) => { await ready(p, "[id$='-osaka-026'] .st, .grp"); await ready(p, '.late-link[href="near.html"]'); }),
      phone("/route.html?now=2026-12-28T19:50", "", async (p) => { await ready(p, ".grp .rows li[id]"); assert.strictEqual(await p.$(".late-link"), null); }),
      // 위쪽 띠: 도착 시각이 아니라 나설 시각
      phone("/trip.html?now=2026-12-31T13:05", "", async (p) => { const t = await bar(p); assert.ok(t.includes("13:15에는 나서요 · 10분 뒤") && t.includes("14:05 라피트"), t); }),
      phone("/trip.html?now=2026-12-31T13:18", "", async (p) => { const t = await bar(p); assert.ok(t.includes("나설 시간이에요"), t); }),
      // 첫날 청수사: 택시 시각을 세고, 기사님께 보여 줄 행선지를 바로 연다
      phone("/trip.html?now=2026-12-27T13:46", "", async (p) => {
        const t = await bar(p); assert.ok(t.includes("14:00 호텔 앞 택시 → ") && t.includes("13:50에는 나서요 · 4분 뒤"), t);
        await p.evaluate(() => document.querySelector(".now-bar .now-taxi").click()); await ready(p, "#taxiCard[open]");
        assert.ok((await p.$eval("#taxiCard", (e) => e.textContent)).includes("五条坂"));
      }),
      phone("/trip.html?now=2026-12-29T13:32", "", async (p) => { const t = await bar(p); assert.ok(t.includes("13:35에는 나서요 · 3분 뒤"), t); }),
      // 아침에 연 호텔 근처는 아침 목록, 끼니를 골라 두었으면 그 끼니
      ...["2026-12-28T07:10:00+09:00", "2026-12-30T07:45:00+09:00"].map((at) => phone("/near.html", at, async (p) => {
        await ready(p, "#cats [aria-pressed=true]");
        assert.deepStrictEqual(await p.evaluate(() => [document.querySelector("#cats [aria-pressed=true]").dataset.cat, !!document.querySelector(".mealnow")]), ["morning", false]);
      })),
      // 지도: 일정에서 피하라고 한 집은 끼니 목록에서 빠지고, 카드에는 까닭이 나온다
      phone("/#kyoto-005", "2026-12-27T18:40:00+09:00", async (p) => { await ready(p, "#pcard .avoidwhy"); }),
      phone("/", "2026-12-27T18:40:00+09:00", async (p) => { await ready(p, "#list .item"); assert.strictEqual(await p.$('#list .item[data-id="kyoto-005"]'), null); assert.ok(await p.$('#list .item[data-id="kyoto-003"]')); }),
      // 줄인 점심 목록에도 영업과 현금만이 보이고, 가이유칸 옆 푸드코트를 알려 준다
      phone("/", "2026-12-29T12:40:00+09:00", async (p) => {
        await ready(p, "#list .item"); await p.evaluate(() => document.querySelector('#viewSeg [data-view="list"]').click()); await wait(300);
        const v = await p.evaluate(() => ({ note: document.querySelector("#list .note").textContent, cst: [...document.querySelectorAll("#list .cst")].map((e) => [e.offsetHeight > 0, e.textContent]) }));
        assert.ok(v.note.includes("푸드코트") && v.cst.length && v.cst.every((x) => x[0]) && v.cst.every((x) => /평소|연말 휴무일 수도/.test(x[1])) && v.cst.some((x) => x[1].includes("현금만")), JSON.stringify(v));
      }),
      // 고른 시각의 영업 구간과 마지막 주문, 그 끼니의 가격
      phone("/?at=2026-12-27T12:40&meal=lunch#kyoto-169", "", async (p) => { await ready(p, "#pcard .menuyen"); const t = await p.$eval("#pcard", (e) => e.textContent); assert.ok(t.includes("점심 2,000~3,000엔") && t.includes("영업 11:00~22:00 · 주문 ~21:00") && !t.includes("15,000엔"), t); }),
      // 연말 공지가 없는 점심을 고르면 상세계획에도 테두리 칩과 안내, 그날 관광지 지도는 그대로
      phone("/?at=2026-12-31T11:45&meal=lunch#osaka-095", "2026-12-31T11:00:00+09:00", async (p) => {
        await ready(p, "#pcard [data-act=pick]"); await p.evaluate(() => document.querySelector("#pcard [data-act=pick]").click()); await wait(200);
        await p.goto(base + "/plan.html#d-2026-12-31", { waitUntil: "load" });
        await ready(p, "#dayMeals .td"); await ready(p, "#mini .ms.eat");
        const v = await p.evaluate(() => ({ u: [...document.querySelectorAll("#dayMeals .td.u")].map((e) => e.textContent).join(), t: document.getElementById("dayMeals").textContent, pins: document.querySelectorAll("#mini .mp").length }));
        assert.strictEqual(v.u, "29,30,31"); assert.ok(v.t.includes("연말 공지는 못 찾았어요")); assert.ok(v.pins >= 3, "관광지 핀 " + v.pins);
      }),
      // 비 오는 날 링크는 실내 코스로, 바꾸면 여행 일정에 알린다
      phone("/plan.html#d-2026-12-30", "2026-12-30T09:00:00+09:00", async (p) => {
        await ready(p, "[data-variant=indoor]"); await p.evaluate(() => document.querySelector("[data-variant=indoor]").click());
        await ready(p, "[data-save-course]"); assert.ok((await p.$eval(".course-overview", (e) => e.textContent)).includes("실내"));
        await p.evaluate(() => document.querySelector("[data-save-course]").click()); await wait(200);
        for (const u of ["/trip.html", "/route.html"]) { await p.goto(base + u, { waitUntil: "load" }); await ready(p, '.swapped a[href="plan.html#d-2026-12-30"]'); }
      }),
      // 일정에서 온 끼니 추천 안에서 다른 집을 찾으면 조건을 풀고 찾는다
      phone("/index.html?at=2026-12-29T19:45&meal=dinner", "2026-12-29T19:20:00+09:00", async (p) => {
        await ready(p, "#list .item");
        await p.evaluate(() => { const q = document.getElementById("q"); q.value = "아카가"; q.dispatchEvent(new Event("input", { bubbles: true })); });
        await p.waitForFunction(() => { const x = document.querySelectorAll("#list .item"); return x.length >= 1 && x.length < 5 && /아카가/.test(x[0].textContent); }, { timeout: 8000 });
      }),
      // 고른 가게가 있으면 여는 즉시 그 가게로 길을 안내하고, 메뉴 이름은 잘리지 않는다
      phone("/trip.html", "2026-12-29T19:20:00+09:00", async (p) => {
        await p.evaluate(() => localStorage.setItem("matzip:picks", JSON.stringify({ "2026-12-29|19:00": "osaka-052" })));
        await p.reload({ waitUntil: "load" });
        await p.waitForFunction(() => { const a = document.querySelector(".now-bar .now-go"); return a && decodeURIComponent(a.href).includes("だるま"); }, { timeout: 8000 });
        const cut = await p.evaluate(() => [...document.querySelectorAll(".opt .dish")].filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2).map((e) => e.textContent));
        assert.ok(cut.length <= 1, "잘린 메뉴 " + cut.join(" / "));
      }),
      // 오후에 장소를 찾거나 '이 근처 보기'로 오면 다음 저녁이 아니라 지금 여는 곳
      ...[["2026-12-27T15:50:00+09:00", "청수사", "kyoto-194"], ["2026-12-29T18:20:00+09:00", "잔잔요코초", ""], ["2026-12-30T14:20:00+09:00", "루쿠아 사우스", ""], ["2026-12-28T14:10:00+09:00", "토롯코역", ""]].map(([at, word, id]) => phone("/", at, async (p) => {
        await ready(p, "#list .item"); await wait(500);
        await p.evaluate((w) => { const q = document.getElementById("q"); q.value = w; q.dispatchEvent(new Event("input", { bubbles: true })); q.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); q.dispatchEvent(new Event("change", { bubbles: true })); }, word);
        // 첫 화면 이름도 '○○ 근처 추천순'이라 옮긴 표시(📍 핀)까지 기다린다
        await p.waitForFunction(() => document.querySelector(".ref-pin") && /근처 추천순/.test(document.querySelector("#sort option").textContent), { timeout: 8000 });
        const v = await p.evaluate(() => ({ n: document.querySelectorAll("#list .item").length, ids: [...document.querySelectorAll("#list .item")].slice(0, 40).map((e) => e.dataset.id), sort: document.querySelector("#sort option").textContent, first: (document.querySelector("#list .item") || {}).textContent, when: document.getElementById("when").value }));
        assert.ok(v.n >= 5 && v.sort.includes("근처 추천순"), word + JSON.stringify(v));
        if (id) assert.ok(v.ids.includes(id) && v.when === "", word + v.ids.join());
        assert.ok(!v.first.includes("내 위치에서"), v.first);
      })),
      phone("/?at=2026-12-30T14:00#near=34.7069,135.5051,%EB%82%98%EC%B9%B4%EC%9E%90%ED%82%A4%EC%B4%88", "2026-12-30T14:20:00+09:00", async (p) => {
        await p.waitForFunction(() => /나카자키초 근처/.test(document.querySelector("#sort option").textContent), { timeout: 8000 }); await wait(300);
        const v = await p.$$eval("#list .item", (e) => e.slice(0, 8).map((x) => x.textContent)); assert.ok(v.length >= 5 && !v.some((t) => /(17|18):\d\d 오픈/.test(t)), v.join("|"));
      }),
      // 가게 이름을 그대로 치면 그 자리 근처가 아니라 그 가게
      phone("/", "2026-12-28T18:00:00+09:00", async (p) => {
        await ready(p, "#list .item"); await p.evaluate(() => { const q = document.getElementById("q"); q.value = "도톤보리 이마이 본점"; q.dispatchEvent(new Event("input", { bubbles: true })); });
        await p.waitForFunction(() => /이마이/.test((document.querySelector("#list .item") || {}).textContent || "") && document.querySelectorAll("#list .item").length < 5, { timeout: 8000 });
      }),
      // 13시 배를 먼저 탔으면 배 → 점심
      phone("/trip.html?now=2026-12-29T13:50", "", async (p) => {
        await ready(p, "[data-boat13]"); await Promise.all([p.waitForNavigation({ waitUntil: "load" }), p.evaluate(() => document.querySelector("[data-boat13]").click())]);
        const t = await bar(p); assert.ok(!t.includes("유람선"), t);
        const v = await p.$$eval("#day-2026-12-29 .stop", (e) => e.map((x) => x.textContent).map((x) => (/유람선/.test(x) && /13:00/.test(x) ? "배" : /덴포잔 마켓플레이스/.test(x) && /13:50/.test(x) ? "밥" : "")).filter(Boolean)); assert.strictEqual(v.slice(-2).join(), "배,밥");
      }),
      // 상세계획의 가게 링크는 그 일정의 날짜·시각을 들고 간다
      phone("/plan.html#d-2026-12-28", "2026-12-27T21:30:00+09:00", async (p) => { await ready(p, '.tl a[href="./?at=2026-12-28T14:00&meal=lunch#kyoto-059"]'); }),
      // 사진을 못 받아도 깨진 그림을 보여 주지 않는다
      phone("/trip.html", "2026-12-29T12:50:00+09:00", async (p) => {
        await ready(p, ".stop .ph img");
        await p.evaluate(() => {
          window.gone = [document.querySelector(".stop .ph img"), document.querySelector(".day-hero img")];
          window.gone.forEach((x) => { x.loading = "eager"; x.src = "data/plan-photos/none.webp"; });
        });
        await p.waitForFunction(() => window.gone.every((x) => x.isConnected && !x.offsetHeight), { timeout: 12000 });
      }),
    ]);
    assert.deepStrictEqual(errors, []);
    console.log("moments ok");
  } finally {
    await browser.close();
    server.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });

// '지금' 추천 판단: 연말 특별 시간의 마지막 주문, 줄 서다 주문이 끝나는 집, 24시간 집, 카드 안 되는 집
{
  const vm = { window: {} }; new Function("window", fs.readFileSync(path.join(ROOT, "assets/trip-lib.js"), "utf8"))(vm.window);
  const T = vm.window.TripLib, wk = { sun: [["11:00", "22:00"]], mon: [], tue: [["11:00", "22:00"]], wed: [["11:00", "22:00"]], thu: [["11:00", "22:00"]], fri: [["11:00", "22:00"]], sat: [["11:00", "22:00"]] };
  const x = { hours_week: wk, wait: { level: 3 }, category: "오코노미야키", hours_note: "12/28 11:00-22:00 임시영업(L.O. 21:30), 12/29~31 11:00-18:00(L.O. 17:30)" };
  const ok = (v, m) => { if (!v) throw new Error("지금 추천: " + m); };
  ok(T.openNow(x, "2026-12-28", 21 * 60 + 30).s === "closed", "특별 시간의 L.O.가 지나면 닫힌 곳");
  ok(T.timeLeft(x, "2026-12-29", 17 * 60) === 30, "남은 주문 시간");
  ok(T.tooLate(x, "2026-12-28", 21 * 60, 200) && !T.tooLate(x, "2026-12-28", 18 * 60, 200), "45분 줄이면 21시에는 늦다");
  const all = Object.fromEntries(Object.keys(wk).map((k) => [k, [["00:00", "24:00"]]]));
  ok(T.openNow({ hours_week: all }, "2026-12-28", 1430).s === "open", "24시간 집은 자정 전에 곧 마감이 아니다");
  ok(T.payBrief({ tags: ["현금만"] }) === "현금만" && T.payBrief({ tips: "카드는 안 되고 QR 결제는 돼요." }) && !T.payBrief({ tips: "카드·QR은 되고 교통카드는 안 돼요." }), "결제 표시");
}
