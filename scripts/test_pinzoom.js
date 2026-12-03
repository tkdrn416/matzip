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
  await page.setViewport({ width: 1400, height: 900, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem("matzip:helped", "1");
    localStorage.setItem("matzip:meal", JSON.stringify({ now: true }));
    if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {});
  });
  await page.goto("http://127.0.0.1:" + port + "/index.html?pinzoom=1", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.MATZIP_MARKERS && document.querySelector(".leaflet-marker-icon.pin-wrap"), { timeout: 45000 });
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
    let snap = await measure();
    if (snap.rowOut) {
      await page.evaluate(() => window.MATZIP_SETTLE());
      snap = await measure();
    }
    return snap;
  }

  async function wheels(dy) {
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
    }
    return settled();
  }

  const centers = [[34.67, 135.5, 12], [35.011, 135.768, 14], [34.685, 135.843, 14]];
  for (const [lat, lng, z] of centers) {
    await page.evaluate((lat, lng, z) => window.MATZIP_VIEW(lat, lng, z), lat, lng, z);
    const before = await settled();
    const inn = await wheels(-100);
    const out = await wheels(100);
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

  await browser.close();
  server.close();
  console.log("pinzoom ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
