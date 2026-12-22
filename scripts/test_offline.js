/* 오프라인과 업데이트 검사.
   새 버전이 올라온 직후 파일 하나가 멈춰도 옛 파일과 섞이지 않는지, 서버가 옛 파일을 섞어 줘도 설치하지 않는지,
   신호만 있고 데이터가 안 올 때와 아예 끊겼을 때 모든 페이지가 바로 열리는지,
   글꼴 서버만 답하지 않아도 설치되고 지도가 뜨는지, 새 버전이 와도 쓰던 글이 남는지를 본다.
   로컬 정적 서버와 크롬이 필요하다. CHROME_PATH 로 크롬을 지정한다. */
const assert = require("assert");
const crypto = require("crypto");
const http = require("http");
const net = require("net");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const which = (bin) => { try { return execFileSync("which", [bin], { encoding: "utf8" }).trim(); } catch (e) { return ""; } };
const CHROME = process.env.CHROME_PATH || which("google-chrome") || which("google-chrome-stable") || which("chromium") || which("chromium-browser");
if (!CHROME) { console.error("chrome not found"); process.exit(1); }
const TYPES = { ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex").slice(0, 12);

// 같은 사이트의 두 버전: 모든 앱 스크립트 끝에 버전 이름을 남긴다
const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const SHELL = [...swSrc.matchAll(/"(\.\/[^"]*)": "[0-9a-f]+"/g)].map((m) => m[1]);
const APP = swSrc.match(/const CACHE = "([^"]+)"/)[1];
const marked = new Set(SHELL.filter((u) => /^\.\/(assets\/[^/]+|data\/[^/]+)\.js$/.test(u)));
function file(tag, rel) {
  if (rel === "sw.js") {
    return Buffer.from(swSrc.replace(APP, APP + tag).replace(/"(\.\/[^"]*)": "[0-9a-f]+"/g, (m, u) => `"${u}": "${sha(file(tag, u.slice(2) || "index.html"))}"`));
  }
  const p = path.normalize(path.join(ROOT, rel));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return null;
  let b = fs.readFileSync(p);
  if (rel === "assets/pwa.js") b = Buffer.from(b.toString().replace('location.protocol !== "https:"', "!window.__pwa")); // http 서버에서는 검사할 때만 켠다
  if (/\.html$/.test(rel)) b = Buffer.from(b.toString().replace(APP, APP + tag));
  if (marked.has("./" + rel)) b = Buffer.from(b.toString().replace(APP, APP + tag) + `\n;(window.__ver = window.__ver || {})["${rel}"] = "${tag}";`);
  return b;
}
async function site() {
  const st = { tag: "a", mode: "ok", stall: "", stale: "", asked: 0, app: [] };
  const held = [];
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url || "/").split("?")[0]).slice(1) || "index.html";
    st.asked += 1;
    if (rel !== "sw.js" && SHELL.includes("./" + rel)) st.app.push(rel);
    if (st.mode === "down") { req.socket.destroy(); return; }
    if (st.mode === "hang" || rel === st.stall) { held.push(req.socket); return; } // 답하지 않는다
    const b = file(rel === st.stale ? "a" : st.tag, rel);
    if (!b) { res.writeHead(404); res.end("no"); return; }
    res.writeHead(200, { "content-type": TYPES[path.extname(rel)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(b);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { st, drop: () => held.splice(0).forEach((c) => c.destroy()), base: "http://127.0.0.1:" + server.address().port, close: () => { server.closeAllConnections(); server.close(); } };
}
const ROWS = ".stop, .grp .rows li, #list .item, #main li, #main .card, #main .row";
const PAGES = ["trip.html", "route.html", "near.html", "plan.html", "index.html", "list.html"];

async function main() {
  // 글꼴 서버: 연결은 받고 답은 하지 않는다. 그 밖의 바깥 주소는 바로 실패한다
  const mute = net.createServer((c) => c.on("error", () => {}));
  await new Promise((ok) => mute.listen(0, "127.0.0.1", ok));
  const launch = (rules) => require("puppeteer-core").launch({ executablePath: CHROME, headless: "new", args: ["--no-sandbox", "--disable-dev-shm-usage", "--no-proxy-server", "--host-resolver-rules=" + rules + "MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] });
  const [browser, slowFont] = await Promise.all([launch(""), launch("MAP cdn.jsdelivr.net 127.0.0.1:" + mute.address().port + ", ")]);
  // 페이지를 열어 내용이 그려졌는지, 오류, 실제로 돈 스크립트 버전
  async function visit(ctx, url, ms, pwa) {
    const p = await ctx.newPage(), errs = [];
    if (pwa) await p.evaluateOnNewDocument(() => { window.__pwa = true; });
    p.navs = 0; p.on("domcontentloaded", () => { if (p.url().startsWith("http")) p.navs += 1; });
    p.on("pageerror", (e) => errs.push(String(e)));
    await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await p.goto(url, { waitUntil: "domcontentloaded", timeout: ms }).catch(() => {});
    const ok = await p.waitForFunction((s) => document.querySelectorAll(s).length > 2, { timeout: ms }, ROWS).then(() => true, () => false);
    await wait(300);
    const ver = await p.evaluate(() => [...new Set(Object.values(window.__ver || {}))].join("")).catch(() => "?");
    return { p, ok, errs, ver };
  }
  async function install(ctx, s) {
    const p = await ctx.newPage();
    await p.goto(s.base + "/trip.html", { waitUntil: "domcontentloaded" });
    await p.evaluate(() => navigator.serviceWorker.register("sw.js"));
    await p.waitForFunction(() => navigator.serviceWorker.controller, { timeout: 20000 });
    await p.close();
  }
  const caches = (p) => p.evaluate(async () => (await window.caches.keys()).filter((k) => /^matzip-[0-9a-f]{10}/.test(k)));
  try {
    await Promise.all([
      (async () => { // 업데이트
        const s = await site(), ctx = await browser.createBrowserContext();
        await install(ctx, s);
        s.st.tag = "b"; s.st.stall = "assets/trip-lib.js";
        await Promise.all(PAGES.map(async (u) => { // 새 버전 배포 직후, 파일 하나가 멈춘 상태
          const r = await visit(ctx, s.base + "/" + u, 25000);
          assert.ok(r.ok, "배포 직후 빈 화면 " + u + " " + r.errs);
          assert.strictEqual(r.ver, "a", "배포 직후 버전 섞임 " + u);
          await r.p.close();
        }));
        // 서버가 한 파일만 옛것을 주면 설치하지 않는다
        s.st.stall = ""; s.st.stale = "assets/route.js"; s.drop(); // 멈춘 연결은 끊긴다
        let r = await visit(ctx, s.base + "/trip.html", 25000);
        await r.p.evaluate(async () => { const g = await navigator.serviceWorker.getRegistration(); await g.update().catch(() => {}); const w = g.installing; if (w) await new Promise((ok) => { w.onstatechange = () => { if (w.state !== "installing") ok(); }; }); });
        assert.ok((await caches(r.p)).includes(APP + "a"), "섞인 파일로 바뀌었다");
        // 다 갖춰지면 다음에 열 때 통째로 새 버전. 바뀌지 않은 파일은 다시 받지 않는다
        s.st.stale = ""; s.st.asked = 0;
        await r.p.evaluate(async () => { const g = await navigator.serviceWorker.getRegistration(); await new Promise((ok) => { navigator.serviceWorker.addEventListener("controllerchange", ok); g.update(); }); });
        assert.ok(s.st.asked < marked.size + 6, "안 바뀐 파일까지 받음 " + s.st.asked);
        for (let i = 0; i < 20 && (await caches(r.p)).length > 1; i++) await wait(150); // 옛 캐시는 바뀐 뒤에 지워진다
        assert.deepStrictEqual(await caches(r.p), [APP + "b"]);
        await r.p.close();
        for (const u of ["trip.html", "route.html"]) { r = await visit(ctx, s.base + "/" + u, 25000); assert.ok(r.ok && r.ver === "b", "새 버전 " + u + " " + r.ver); await r.p.close(); }
        s.close();
      })(),
      ...["hang", "down"].map(async (mode) => { // 신호만 있거나 아예 끊긴 폰
        const s = await site(), ctx = await browser.createBrowserContext();
        await install(ctx, s);
        s.st.mode = mode; s.st.app.length = 0;
        for (const u of PAGES) {
          const r = await visit(ctx, s.base + "/" + u, 25000);
          assert.ok(r.ok && !r.errs.length, mode + " " + u + " " + r.errs);
          assert.deepStrictEqual(s.st.app, [], mode + " " + u + ": 저장된 파일을 네트워크에서 기다림");
          await r.p.close();
        }
        const r = await visit(ctx, s.base + "/index.html?at=2026-12-27T19:00#kyoto-059", 25000);
        const open = await r.p.waitForFunction(() => { const c = document.getElementById("pcard"); return c && !c.hidden && c.dataset.id === "kyoto-059"; }, { timeout: 6000 }).then(() => true, () => false);
        assert.ok(open, mode + " 가게 카드가 안 열림");
        s.close();
      }),
      (async () => { // 글꼴 서버가 멈춘 첫 방문: 그래도 설치되고, 호텔 근처 지도가 뜨고, 숙소 페이지가 그려진다
        const s = await site(), ctx = await slowFont.createBrowserContext();
        const r = await visit(ctx, s.base + "/near.html", 25000, true);
        assert.ok(await r.p.evaluate(() => document.readyState !== "complete"), "글꼴이 멈춘 상태가 아니다");
        await r.p.waitForFunction(() => document.querySelector("#emap .leaflet-marker-icon"), { timeout: 9000 }).catch(() => { throw new Error("글꼴이 멈추면 지도가 안 뜬다"); });
        await r.p.waitForFunction(() => navigator.serviceWorker.controller, { timeout: 20000 }).catch(() => { throw new Error("글꼴이 멈추면 설치가 안 된다"); });
        const h = await ctx.newPage();
        await h.goto(s.base + "/hotels.html", { waitUntil: "domcontentloaded", timeout: 9000 }).catch(() => {});
        await h.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length && document.querySelectorAll("#hlist li").length > 2, { timeout: 9000 }).catch(() => { throw new Error("글꼴이 멈추면 숙소 페이지가 안 그려진다"); });
        // '이 기기에 저장'은 신호가 없으면 끝까지 기다리지 않고 멈춘다
        s.st.mode = "hang";
        const t = await r.p.evaluate(() => Promise.race([TripLib.saveForTrip({ photos: ["data/plan-photos/kiyomizu.webp?a", "data/plan-photos/kiyomizu.webp?b", "data/plan-photos/kiyomizu.webp?c"], timeout: 300 }).then((x) => TripLib.saveSummary(x, "사진")), new Promise((ok) => setTimeout(ok, 25000, "안 끝남"))]));
        assert.ok(t.includes("신호가 약해서 중간에 멈췄어요"), t);
        s.close();
      })(),
      (async () => { // 새 버전이 왔을 때: 손대지 않은 화면은 한 번만 새로 열고, 글을 쓰던 화면은 다른 앱에 다녀와도 그대로
        const s = await site(), ctx = await browser.createBrowserContext();
        await install(ctx, s);
        const idle = await visit(ctx, s.base + "/trip.html", 25000, true), typing = await visit(ctx, s.base + "/index.html", 25000, true);
        await typing.p.evaluate(() => { dispatchEvent(new Event("pointerdown")); document.getElementById("q").value = "스시"; });
        const read = await visit(ctx, s.base + "/route.html", 25000, true);
        await read.p.evaluate(() => { dispatchEvent(new Event("pointerdown")); });
        for (const x of [idle, typing, read]) x.p.navs = 0;
        s.st.tag = "b";
        await typing.p.evaluate(async () => { const g = await navigator.serviceWorker.getRegistration(); await new Promise((ok) => { navigator.serviceWorker.addEventListener("controllerchange", ok); g.update(); }); });
        for (let i = 0; i < 40 && !idle.p.navs; i++) await wait(150);
        await wait(700);
        assert.deepStrictEqual([idle.p.navs, typing.p.navs, read.p.navs], [1, 0, 0], "보고 있는 동안");
        for (const x of [typing, read]) await x.p.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); }).catch(() => {});
        await wait(1500);
        assert.deepStrictEqual([typing.p.navs, read.p.navs], [0, 1], "다른 앱에 다녀온 뒤");
        assert.strictEqual(await typing.p.$eval("#q", (e) => e.value), "스시");
        // 옛 HTML에 새 스크립트가 붙으면 새로 열되, 그래도 안 맞으면 되풀이하지 않는다
        const put = (tag) => read.p.evaluate(async (name, html) => (await caches.open(name)).put("./plan.html", new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } })), APP + "b", file(tag, "plan.html").toString());
        await put("a");
        let r = await visit(ctx, s.base + "/plan.html", 25000, true); await wait(2500);
        const how = (p) => p.evaluate(() => performance.getEntriesByType("navigation")[0].type);
        assert.deepStrictEqual([await how(r.p), r.p.navs], ["reload", 1], "섞인 화면을 한 번 새로 열기"); // 첫 화면은 다 읽기 전에 새로 열려 세지 않는다
        await put("b");
        r = await visit(ctx, s.base + "/plan.html", 25000, true); await wait(800);
        assert.deepStrictEqual([await how(r.p), r.p.navs, r.ver, r.ok], ["navigate", 1, "b", true]);
        s.close();
      })(),
    ]);
    console.log("offline ok");
  } finally { await Promise.all([browser.close(), slowFont.close()]); }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
