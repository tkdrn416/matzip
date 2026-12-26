/* 마우스 휠을 여러 칸 굴린 뒤 핀이 지도 칸 안·좌표 위에 있는지.
   로컬 정적 서버와 크롬이 필요하다. CHROME_PATH 로 크롬을 지정한다. */
const assert = require("assert");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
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
if (!CHROME) {
  console.error("chrome not found");
  process.exit(1);
}

function mime(p) {
  if (p.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (p.endsWith(".css")) return "text/css; charset=utf-8";
  if (p.endsWith(".html")) return "text/html; charset=utf-8";
  if (p.endsWith(".json")) return "application/json";
  if (p.endsWith(".svg")) return "image/svg+xml";
  if (p.endsWith(".png")) return "image/png";
  return "application/octet-stream";
}
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  let rel = url === "/" ? "/index.html" : url;
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end("no"); return;
  }
  res.writeHead(200, { "content-type": mime(file), "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
});

async function main() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteer = require("puppeteer-core");
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.setViewport({ width: 1400, height: 900, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem("matzip:helped", "1");
    localStorage.setItem("matzip:meal", JSON.stringify({ now: true }));
    if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {});
  });
  await page.goto("http://127.0.0.1:" + port + "/index.html?pinzoom=1", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.MATZIP_MARKERS && document.querySelector(".leaflet-marker-icon.pin-wrap"), { timeout: 45000 })
    .catch(err => { throw new Error(errors[0] || err.message); });
  await new Promise((r) => setTimeout(r, 600));

  const measure = () => page.evaluate(() => {
    const map = document.getElementById("map");
    const mr = map.getBoundingClientRect();
    const info = window.MATZIP_FRAME();
    const byId = new Map(window.MATZIP_MARKERS().map((m) => [m.id, m]));
    const scale = 256 * 2 ** info.zoom;
    const project = (lat, lng) => {
      const x = ((lng + 180) / 360) * scale;
      const s = Math.sin((lat * Math.PI) / 180);
      const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale;
      return { x, y };
    };
    const c = project(info.lat, info.lng);
    let max = 0, n = 0, outside = 0, worst = "";
    for (const icon of map.querySelectorAll(".leaflet-marker-icon.pin-wrap")) {
      if (parseFloat(getComputedStyle(icon).opacity) < 0.5) continue;
      const id = icon.querySelector(".plabel").dataset.id;
      const m = byId.get(id);
      if (!m) continue;
      const pin = icon.querySelector(".pin").getBoundingClientRect();
      const x = pin.left + pin.width / 2;
      const y = pin.top + pin.height / 2;
      const p = project(m.lat, m.lng);
      const ex = mr.left + (p.x - c.x) + mr.width / 2;
      const ey = mr.top + (p.y - c.y) + mr.height / 2;
      const d = Math.hypot(x - ex, y - ey);
      n++;
      if (d > max) { max = d; worst = id; }
      const expectIn = ex >= mr.left - 1 && ex <= mr.right + 1 && ey >= mr.top - 1 && ey <= mr.bottom + 1;
      const onMap = x >= mr.left - 2 && x <= mr.right + 2 && y >= mr.top - 2 && y <= mr.bottom + 2;
      if (expectIn && !onMap) outside++;
    }
    const text = document.getElementById("count").textContent;
    const hit = text.match(/화면 안 (\d+)곳/);
    const rows = document.querySelectorAll("#list .item[data-id]").length;
    const places = new Map(window.MATZIP.restaurants.map((r) => [r.id, r]));
    let rowOut = 0;
    document.querySelectorAll("#list .item[data-id]").forEach((el) => {
      const r = places.get(el.dataset.id);
      if (!r) return;
      const p = project(r.lat, r.lng);
      const ex = (p.x - c.x) + mr.width / 2;
      const ey = (p.y - c.y) + mr.height / 2;
      if (ex < -2 || ex > mr.width + 2 || ey < -2 || ey > mr.height + 2) rowOut++;
    });
    return { zoom: info.zoom, n, max: Math.round(max * 10) / 10, worst, outside, text, rows, rowOut, counted: hit ? +hit[1] : null };
  });

  async function settled() {
    await page.evaluate(() => window.MATZIP_SETTLE());
    // 긴 목록은 앞쪽부터 나눠 그리므로, 다 그려질 때까지 기다렸다가 센다
    await page.waitForFunction(() => {
      const hit = document.getElementById("count").textContent.match(/화면 안 (\d+)곳/);
      return !hit || +hit[1] === document.querySelectorAll("#list .item[data-id]").length;
    }, { timeout: 10000 });
    let snap = await measure();
    if (snap.rowOut) {
      await page.evaluate(() => window.MATZIP_SETTLE());
      snap = await measure();
    }
    return snap;
  }

  const labelSnap = () => page.evaluate(() => {
    const map = document.getElementById("map");
    const zoom = window.MATZIP_FRAME().zoom;
    let visible = 0, detached = 0, far = 0, blocked = 0, badFont = 0, named = 0;
    let sample = "", font = 0;
    map.querySelectorAll(".plabel").forEach((el) => {
      const icon = el.closest(".leaflet-marker-icon");
      const pin = icon && icon.querySelector(".pin");
      if (!icon || !pin || icon.querySelector(".plabel") !== el) { detached++; return; }
      const hidden = el.classList.contains("pl-hide") || getComputedStyle(el).display === "none";
      if (hidden) return;
      visible++;
      const pr = pin.getBoundingClientRect();
      const lr = el.getBoundingClientRect();
      const d = Math.hypot((lr.left + lr.width / 2) - (pr.left + pr.width / 2), (lr.top + lr.height / 2) - (pr.top + pr.height / 2));
      if (d > 200) far++;
      const cs = getComputedStyle(el);
      if (cs.pointerEvents !== "none") blocked++;
      font = parseFloat(cs.fontSize);
      if (font < 11 || font > 12.5) badFont++;
      const text = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!sample) sample = text;
      const dish = text.includes("(") ? /\([^)]+\)/.test(text) && text.indexOf("(") > 0 : text.length > 0 && text.length <= 12;
      if (dish) named++;
    });
    return { zoom, shown: map.classList.contains("show-labels"), visible, detached, far, blocked, badFont, named, font, sample };
  });

  function assertLabels(info, tag) {
    if (info.zoom < 14) {
      assert.ok(!info.shown, tag + " labels on while zoomed out " + JSON.stringify(info));
      return;
    }
    assert.ok(info.shown, tag + " labels off " + JSON.stringify(info));
    assert.ok(info.visible > 0, tag + " no label " + JSON.stringify(info));
    assert.strictEqual(info.detached, 0, tag + " detached " + JSON.stringify(info));
    assert.strictEqual(info.far, 0, tag + " label left its pin " + JSON.stringify(info));
    assert.strictEqual(info.blocked, 0, tag + " label catches taps " + JSON.stringify(info));
    assert.strictEqual(info.badFont, 0, tag + " font " + JSON.stringify(info));
    assert.strictEqual(info.named, info.visible, tag + " label text " + JSON.stringify(info));
  }

  async function wheels(dy) {
    let mid = null;
    for (let i = 0; i < 6; i++) {
      await page.evaluate((dy) => {
        const map = document.getElementById("map");
        const r = map.getBoundingClientRect();
        map.dispatchEvent(new WheelEvent("wheel", {
          deltaY: dy, bubbles: true, cancelable: true,
          clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
        }));
      }, dy);
      await new Promise((r) => setTimeout(r, 40));
      if (i === 2) mid = await labelSnap();
    }
    return { settled: await settled(), mid };
  }

  const centers = [[34.67, 135.5, 12], [35.011, 135.768, 14], [34.685, 135.843, 14]];
  for (const [lat, lng, z] of centers) {
    await page.evaluate((lat, lng, z) => window.MATZIP_VIEW(lat, lng, z), lat, lng, z);
    const before = await settled();
    assertLabels(await labelSnap(), "before");
    const innW = await wheels(-100);
    const outW = await wheels(100);
    const inn = innW.settled;
    const out = outW.settled;
    for (const mid of [innW.mid, outW.mid]) {
      if (!mid) continue;
      assert.strictEqual(mid.detached, 0, "mid detached " + JSON.stringify(mid));
      assert.strictEqual(mid.far, 0, "mid label left its pin " + JSON.stringify(mid));
      if (mid.visible) assert.strictEqual(mid.blocked, 0, "mid taps " + JSON.stringify(mid));
    }
    assertLabels(await labelSnap(), "after");
    for (const snap of [inn, out]) {
      assert.ok(snap.n > 0, "pins " + JSON.stringify(snap));
      assert.ok(snap.max <= 2, "drift " + JSON.stringify(snap));
      assert.strictEqual(snap.outside, 0, JSON.stringify(snap));
      assert.ok(snap.counted != null, snap.text);
      assert.strictEqual(snap.counted, snap.rows, snap.text);
      assert.strictEqual(snap.rowOut, 0, JSON.stringify(snap));
    }
    assert.ok(inn.counted < before.counted, "count did not follow the zoom " + before.counted + " → " + inn.counted);
    console.log("center", lat, lng, "zoom", before.zoom, "→", inn.zoom, "→", out.zoom, "count", before.counted, "→", inn.counted, "drift", inn.max, out.max);
  }

  // 지도 위쪽(위에서 약 12%) 핀을 열어도 가게 이름·메뉴·금액이 화면 안에 있어야 한다.
  await page.evaluate(() => window.MATZIP_ZOOM("kyoto-059", 16));
  await page.evaluate(() => window.MATZIP_SETTLE());
  const placed = await page.evaluate(() => {
    const id = "kyoto-059";
    const frame = window.MATZIP_FRAME();
    const mapBox = document.getElementById("map").getBoundingClientRect();
    const icon = document.querySelector('.plabel[data-id="' + id + '"]').closest(".leaflet-marker-icon");
    const b = icon.getBoundingClientRect();
    const pinY = b.y + b.height / 2;
    const targetY = mapBox.top + mapBox.height * 0.12;
    const dLat = -(156543.03392 * Math.cos(frame.lat * Math.PI / 180) / 2 ** frame.zoom) / 111320;
    window.MATZIP_VIEW(frame.lat - (targetY - pinY) * dLat, frame.lng, frame.zoom);
    return { targetY };
  });
  await page.evaluate(() => window.MATZIP_SETTLE());
  const pin = await page.evaluate(() => {
    const icon = document.querySelector('.plabel[data-id="kyoto-059"]').closest(".leaflet-marker-icon");
    const b = icon.getBoundingClientRect();
    const mapBox = document.getElementById("map").getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, frac: (b.y + b.height / 2 - mapBox.top) / mapBox.height };
  });
  assert.ok(pin.frac > 0.06 && pin.frac < 0.2, "top pin not at 12% " + JSON.stringify(pin));
  await page.mouse.click(pin.x, pin.y);
  await page.waitForSelector(".leaflet-popup .menuname", { timeout: 5000 });
  await new Promise((r) => setTimeout(r, 80));
  const card = await page.evaluate(() => {
    const mapBox = document.getElementById("map").getBoundingClientRect();
    const box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, h: b.height, text: el.innerText.replace(/\s+/g, " ").trim() };
    };
    const shop = box(".leaflet-popup h3");
    const dish = box(".leaflet-popup .menuname");
    const yen = box(".leaflet-popup .menuyen");
    const inside = (b) => !!b && b.h > 8 && b.top >= mapBox.top - 1 && b.bottom <= mapBox.bottom + 1;
    return { shop, dish, yen, mapTop: mapBox.top, mapBot: mapBox.bottom, ok: inside(shop) && inside(dish) && inside(yen) };
  });
  assert.ok(card.ok, "top-edge popup off screen " + JSON.stringify(card) + " placed " + JSON.stringify(placed));
  console.log("top pin", pin.frac.toFixed(2), card.shop.text, card.dish.top.toFixed(0), card.yen.top.toFixed(0));

  await page.evaluate(() => window.MATZIP_ZOOM("kyoto-009", 17));
  await page.evaluate(() => window.MATZIP_SETTLE());
  const shopLabel = await page.evaluate(() => {
    const el = document.querySelector('.plabel[data-id="kyoto-009"]');
    if (!el) return null;
    const pin = el.parentElement.querySelector(".pin").getBoundingClientRect();
    const lr = el.getBoundingClientRect();
    return {
      text: (el.textContent || "").replace(/\s+/g, " ").trim(),
      hide: el.classList.contains("pl-hide"),
      d: Math.hypot((lr.left + lr.width / 2) - (pin.left + pin.width / 2), (lr.top + lr.height / 2) - (pin.top + pin.height / 2)),
    };
  });
  assert.ok(shopLabel, "kyoto-009 label missing");
  assert.strictEqual(shopLabel.text, "신푸쿠사이칸 (간장 라멘)");
  assert.strictEqual(shopLabel.hide, false, JSON.stringify(shopLabel));
  assert.ok(shopLabel.d < 160, JSON.stringify(shopLabel));
  console.log("label", shopLabel.text, "offset", shopLabel.d.toFixed(0));

  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.evaluate(() => window.MATZIP_VIEW(35.0036, 135.768, 16));
  await page.evaluate(() => window.MATZIP_SETTLE());
  const phone = await labelSnap();
  assert.ok(phone.zoom >= 14 && phone.visible > 0, JSON.stringify(phone));
  assert.strictEqual(phone.font, 11, JSON.stringify(phone));
  assert.strictEqual(phone.blocked, 0, JSON.stringify(phone));
  console.log("phone labels", phone.visible, "font", phone.font, phone.sample);

  // WebGL 2가 없는 기기에서도 저장한 시내 코스의 방문 순서가 지도에 표시되어야 한다.
  await page.evaluateOnNewDocument(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type, ...args) {
      return type === "webgl2" ? null : original.call(this, type, ...args);
    };
    localStorage.setItem("matzip:course-days-v2", JSON.stringify({"2026-12-30":"east"}));
  });
  await page.goto("http://127.0.0.1:" + port + "/plan.html#d=2026-12-30", { waitUntil:"domcontentloaded" });
  await page.waitForSelector(".saved-route .ms", { timeout:10000 });
  const route = await page.evaluate(() => ({
    pins: document.querySelectorAll(".saved-route .ms").length,
    raster: !!document.querySelector('.saved-route img.leaflet-tile[src*="openstreetmap.org"]'),
  }));
  assert.deepStrictEqual(route, {pins:4, raster:true});
  assert.deepStrictEqual(errors, []);
  console.log("saved course without WebGL ok");

  await browser.close();
  server.close();
  console.log("pinzoom ok");
}

main().catch(require("./browser_test_failure"));
