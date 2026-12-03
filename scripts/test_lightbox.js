/* 핀 팝업과 폰 카드에서 사진 크게 보기.
   넘긴 뒤 Esc 와 뒤로 가기로 닫히고, 그 가게 화면은 그대로인지 본다.
   로컬 정적 서버와 크롬이 필요하다. CHROME_PATH 로 크롬을 지정한다.
   SHOT_DIR 이 있으면 그 폴더에 화면을 남긴다. */
const assert = require("assert");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const plan = fs.readFileSync(path.join(ROOT, "assets/plan.js"), "utf8");
const cache = sw.match(/const CACHE = "([^"]+)"/)[1];
assert.strictEqual(cache, "matzip-v53");
assert.ok(plan.includes('caches.open("' + cache + '")'), "plan.js cache");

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
  if (p.endsWith(".webp")) return "image/webp";
  if (p.endsWith(".webmanifest")) return "application/manifest+json";
  return "application/octet-stream";
}
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  const rel = url === "/" ? "/index.html" : url;
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end("no"); return;
  }
  res.writeHead(200, { "content-type": mime(file), "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
});

function dark(bg) {
  const n = String(bg).match(/[\d.]+/g);
  assert.ok(n && n.length >= 3, bg);
  assert.ok(+n[0] < 30 && +n[1] < 30 && +n[2] < 30, bg);
  if (n[3] != null) assert.ok(+n[3] > 0.85, bg);
}

async function shot(page, name) {
  if (!process.env.SHOT_DIR) return;
  const file = path.join(process.env.SHOT_DIR, name);
  await page.screenshot({ path: file });
  console.log("shot", file);
}

async function main() {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteer = require("puppeteer-core");
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    async function openApp(w, h) {
      const page = await browser.newPage();
      page.on("pageerror", (err) => console.error("pageerror", err));
      await page.setViewport({ width: w, height: h, deviceScaleFactor: 1, hasTouch: w < 900 });
      await page.evaluateOnNewDocument(() => {
        localStorage.setItem("matzip:helped", "1");
        localStorage.setItem("matzip:meal", JSON.stringify({ now: true }));
        if (navigator.serviceWorker) navigator.serviceWorker.register = () => new Promise(() => {});
      });
      await page.goto("http://127.0.0.1:" + port + "/index.html#osaka-006", { waitUntil: "domcontentloaded", timeout: 60000 });
      return page;
    }
    async function shown(page) {
      await page.waitForFunction(() => {
        const img = document.querySelector(".lb-img");
        return img && img.complete && img.naturalWidth > 0 && !document.querySelector(".lb").hidden;
      }, { timeout: 8000 });
    }
    async function readLb(page) {
      return page.evaluate(() => {
        const lb = document.querySelector(".lb");
        const img = document.querySelector(".lb-img");
        const box = (el) => {
          const b = el.getBoundingClientRect();
          return { w: b.width, h: b.height, top: b.top, left: b.left, right: b.right, bottom: b.bottom };
        };
        const link = document.querySelector(".lb-src");
        return {
          role: lb.getAttribute("role"),
          modal: lb.getAttribute("aria-modal"),
          label: lb.getAttribute("aria-label"),
          fit: getComputedStyle(img).objectFit,
          src: img.getAttribute("src"),
          count: document.querySelector(".lb-count").textContent,
          name: document.querySelector(".lb-name").textContent,
          link: !link.hidden && link.getClientRects().length > 0 ? link.textContent : "",
          href: link.href,
          x: box(document.querySelector(".lb-x")),
          img: box(img),
          linkBox: box(link),
          countBox: box(document.querySelector(".lb-count")),
          nameBox: box(document.querySelector(".lb-name")),
          prevOff: document.querySelector(".lb-nav.prev").disabled,
          nextOff: document.querySelector(".lb-nav.next").disabled,
          bg: getComputedStyle(lb).backgroundColor,
          vw: window.innerWidth,
          vh: window.innerHeight,
        };
      });
    }
    function inside(view, b, name) {
      assert.ok(b.w > 2 && b.h > 2, name + " " + JSON.stringify(b));
      assert.ok(b.left >= -1 && b.top >= -1 && b.right <= view.vw + 1 && b.bottom <= view.vh + 1, name + " off " + JSON.stringify(b) + " " + view.vw + "x" + view.vh);
    }
    async function frame(page) {
      return page.evaluate(() => window.MATZIP_FRAME());
    }
    function sameFrame(a, b, msg) {
      assert.strictEqual(b.zoom, a.zoom, msg + " zoom");
      assert.strictEqual(b.lat, a.lat, msg + " lat " + a.lat + " -> " + b.lat);
      assert.strictEqual(b.lng, a.lng, msg + " lng " + a.lng + " -> " + b.lng);
    }
    async function pointOf(page, sel) {
      const h = await page.$(sel);
      const b = await h.boundingBox();
      assert.ok(b && b.width > 2 && b.height > 2, sel + " " + JSON.stringify(b));
      return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
    }
    async function realClick(page, sel) {
      const p = await pointOf(page, sel);
      if (page.viewport().hasTouch) await page.touchscreen.tap(p.x, p.y);
      else await page.mouse.click(p.x, p.y);
    }
    async function dragLightbox(page) {
      const before = await frame(page);
      const p = await pointOf(page, ".lb-img");
      const x = p.x;
      const y = p.b.y + Math.min(36, p.b.height / 3);
      if (page.viewport().hasTouch) {
        await page.touchscreen.touchStart(x, y);
        for (let i = 1; i <= 10; i++) await page.touchscreen.touchMove(x + 3, y + i * 16);
        await page.touchscreen.touchEnd();
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 3, y + 170, { steps: 14 });
        await page.mouse.up();
      }
      await new Promise((r) => setTimeout(r, 300));
      sameFrame(before, await frame(page), "lightbox drag");
      const still = await page.evaluate(() => ({
        hidden: document.querySelector(".lb").hidden,
        count: document.querySelector(".lb-count").textContent,
      }));
      assert.strictEqual(still.hidden, false, "drag closed the lightbox");
      return still.count;
    }

    const desk = await openApp(1400, 900);
    await desk.waitForSelector(".leaflet-popup .pshot", { timeout: 20000 });
    const before = await desk.evaluate(() => window.MATZIP_INFO());
    await realClick(desk, ".leaflet-popup .pshot");
    await desk.waitForSelector(".lb:not([hidden])", { timeout: 5000 });
    await shown(desk);
    await desk.keyboard.down("Shift");
    await desk.keyboard.press("Tab");
    await desk.keyboard.up("Shift");
    const trapped = await desk.evaluate(() => {
      const lb = document.querySelector(".lb");
      const a = document.activeElement;
      return { inside: !!(a && (a === lb || lb.contains(a))), tag: a && a.tagName, cls: a && a.className };
    });
    assert.ok(trapped.inside, "shift+tab left the dialog " + JSON.stringify(trapped));
    await desk.keyboard.press("Tab");
    const trappedTab = await desk.evaluate(() => {
      const lb = document.querySelector(".lb");
      const a = document.activeElement;
      return { inside: !!(a && (a === lb || lb.contains(a))), cls: a && a.className };
    });
    assert.ok(trappedTab.inside, "tab left the dialog " + JSON.stringify(trappedTab));
    let view = await readLb(desk);
    assert.strictEqual(view.role, "dialog");
    assert.strictEqual(view.modal, "true");
    assert.ok(view.label.includes("오반"), view.label);
    assert.strictEqual(view.fit, "contain");
    assert.strictEqual(view.count, "1/3");
    assert.strictEqual(view.name, "오반");
    assert.ok(view.src.endsWith("/1.webp"), view.src);
    assert.ok(view.link.includes("Google"), view.link);
    assert.ok(view.href.includes("google.com/maps"), view.href);
    assert.ok(view.x.w >= 44 && view.x.h >= 44, JSON.stringify(view.x));
    assert.strictEqual(view.prevOff, true);
    assert.strictEqual(view.nextOff, false);
    dark(view.bg);
    inside(view, view.img, "img");
    inside(view, view.x, "x");
    inside(view, view.linkBox, "link");
    inside(view, view.countBox, "count");
    inside(view, view.nameBox, "name");
    const stayed = await desk.evaluate(() => ({
      popup: !!document.querySelector(".leaflet-popup"),
      strip: !!document.querySelector(".leaflet-popup .psrc"),
      card: document.getElementById("pcard").hidden,
    }));
    assert.ok(stayed.popup, "popup closed");
    assert.ok(stayed.strip, "source link missing in popup");
    assert.strictEqual(stayed.card, true);
    const anchored = await frame(desk);
    await realClick(desk, ".lb-nav.next");
    await desk.waitForFunction(() => !document.querySelector(".lb").hidden && document.querySelector(".lb-count").textContent === "2/3");
    await shown(desk);
    await realClick(desk, ".lb-img");
    assert.strictEqual(await desk.evaluate(() => document.querySelector(".lb").hidden), false, "image tap closed");
    assert.strictEqual(await desk.evaluate(() => document.querySelector(".lb-count").textContent), "2/3");
    assert.strictEqual(await dragLightbox(desk), "2/3", "drag changed the photo");
    sameFrame(anchored, await frame(desk), "after next");
    view = await readLb(desk);
    assert.ok(view.src.endsWith("/2.webp"), view.src);
    assert.strictEqual(view.prevOff, false);
    await shot(desk, "lightbox_desktop_1400.png");
    await desk.keyboard.press("ArrowRight");
    await desk.waitForFunction(() => document.querySelector(".lb-count").textContent === "3/3");
    await desk.keyboard.press("ArrowLeft");
    await desk.waitForFunction(() => document.querySelector(".lb-count").textContent === "2/3");
    const held = await desk.evaluate(() => {
      const info = window.MATZIP_INFO();
      const map = document.getElementById("map");
      const r = map.getBoundingClientRect();
      const x = r.left + 40, y = r.top + 80;
      const ev = (type, cx, buttons) => map.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: y, button: 0, buttons }));
      map.dispatchEvent(new WheelEvent("wheel", { deltaY: -500, bubbles: true, cancelable: true, clientX: x, clientY: y }));
      document.querySelector(".lb").dispatchEvent(new WheelEvent("wheel", { deltaY: -500, bubbles: true, cancelable: true }));
      ev("mousedown", x, 1);
      ev("mousemove", x + 140, 1);
      ev("mouseup", x + 140, 0);
      return info;
    });
    await new Promise((r) => setTimeout(r, 200));
    const still = await desk.evaluate(() => window.MATZIP_INFO());
    assert.strictEqual(still.zoom, held.zoom, "map zoomed while open");
    assert.strictEqual(still.lat, held.lat, "map panned while open");
    assert.strictEqual(still.lng, held.lng, "map panned while open");
    assert.strictEqual(await desk.evaluate(() => document.querySelector(".lb-count").textContent), "2/3");
    await desk.evaluate(() => {
      const fire = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      fire();
      fire();
    });
    await desk.waitForFunction(() => document.querySelector(".lb").hidden);
    const closed = await desk.evaluate(() => ({
      popup: !!document.querySelector(".leaflet-popup"),
      hash: location.hash,
      photo: !!(history.state && history.state.photo),
      focus: !!(document.activeElement && document.activeElement.classList.contains("pshot")),
    }));
    assert.ok(closed.popup, "esc closed the popup");
    assert.ok(closed.hash.includes("osaka-006"), closed.hash);
    assert.strictEqual(closed.photo, false);
    assert.ok(closed.focus, "focus not restored");
    await realClick(desk, ".leaflet-popup .pshot");
    await desk.waitForSelector(".lb:not([hidden])");
    await desk.evaluate(() => {
      const x = document.querySelector(".lb-x");
      const b = x.getBoundingClientRect();
      const ev = () => x.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 }));
      ev();
      ev();
    });
    await desk.waitForFunction(() => document.querySelector(".lb").hidden);
    assert.ok((await desk.evaluate(() => location.href)).includes("index.html"), "double close left the page");
    assert.ok((await desk.evaluate(() => location.hash)).includes("osaka-006"));
    await realClick(desk, ".leaflet-popup .pshot");
    await desk.waitForSelector(".lb:not([hidden])");
    await desk.evaluate(() => history.back());
    await desk.waitForFunction(() => document.querySelector(".lb").hidden);
    const zoomed = await desk.evaluate(() => {
      const z = window.MATZIP_INFO().zoom;
      const map = document.getElementById("map");
      const r = map.getBoundingClientRect();
      map.dispatchEvent(new WheelEvent("wheel", { deltaY: -400, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
      return z;
    });
    await desk.waitForFunction((z) => window.MATZIP_INFO().zoom !== z, { timeout: 3000 }, zoomed);
    const backed = await desk.evaluate(() => ({
      popup: !!document.querySelector(".leaflet-popup"),
      hash: location.hash,
      path: location.pathname,
      photo: !!(history.state && history.state.photo),
    }));
    assert.ok(backed.popup, "back closed the popup");
    assert.ok(backed.hash.includes("osaka-006"), backed.hash);
    assert.ok(backed.path.endsWith("index.html"), backed.path);
    assert.strictEqual(backed.photo, false);
    console.log("desktop popup ok", before.zoom);
    await desk.close();
    const ghostDesk = await openApp(1400, 900);
    await ghostDesk.waitForSelector(".leaflet-popup .pshot", { timeout: 20000 });
    await ghostClick(ghostDesk, 140);
    await ghostClick(ghostDesk, 300);
    await ghostDesk.close();

    async function phone(w, h, file) {
      const page = await openApp(w, h);
      await page.waitForSelector("#pcard:not([hidden]) .pshot", { timeout: 20000 });
      const openSel = file ? "#pcard .pshot[data-i='1']" : "#pcard .pshot";
      await realClick(page, openSel);
      await page.waitForSelector(".lb:not([hidden])");
      await shown(page);
      const card = await page.evaluate(() => {
        const el = document.getElementById("pcard");
        return { hidden: el.hidden, id: el.dataset.id, popup: !!document.querySelector(".leaflet-popup") };
      });
      assert.strictEqual(card.hidden, false);
      assert.strictEqual(card.id, "osaka-006");
      assert.strictEqual(card.popup, false);
      let info = await readLb(page);
      assert.strictEqual(info.role, "dialog");
      assert.ok(info.label.includes("오반"), info.label);
      assert.strictEqual(info.fit, "contain");
      assert.strictEqual(info.name, "오반");
      assert.ok(info.link.includes("Google"), info.link);
      assert.ok(info.href.includes("google.com/maps"), info.href);
      assert.ok(info.x.w >= 44 && info.x.h >= 44, JSON.stringify(info.x));
      dark(info.bg);
      const z0 = await page.evaluate(() => window.MATZIP_INFO().zoom);
      await page.evaluate(() => {
        const map = document.getElementById("map");
        const r = map.getBoundingClientRect();
        const x = r.left + 20, y = r.top + 20;
        map.dispatchEvent(new WheelEvent("wheel", { deltaY: -400, bubbles: true, cancelable: true, clientX: x, clientY: y }));
        const ev = (type, cx, buttons) => map.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: y, button: 0, buttons }));
        ev("mousedown", x, 1);
        ev("mousemove", x + 80, 1);
        ev("mouseup", x + 80, 0);
      });
      await new Promise((r) => setTimeout(r, 180));
      assert.strictEqual(await page.evaluate(() => window.MATZIP_INFO().zoom), z0, "phone map zoomed");
      inside(info, info.img, "img");
      inside(info, info.x, "x");
      inside(info, info.linkBox, "link");
      inside(info, info.countBox, "count");
      inside(info, info.nameBox, "name");
      assert.ok(info.img.w >= info.vw - 8, "photo " + info.img.w + " of " + info.vw);
      const navBg = await page.evaluate(() => getComputedStyle(document.querySelector(".lb-nav.next")).backgroundColor);
      assert.ok(/rgba\(0,\s*0,\s*0,\s*0\.[0-9]+\)/.test(navBg), navBg);
      const dragged = await dragLightbox(page);
      assert.strictEqual(dragged, info.count, "phone drag changed photo");
      if (file) {
        assert.strictEqual(info.count, "2/3");
        assert.ok(info.src.endsWith("/2.webp"), info.src);
        await realClick(page, ".lb-nav.next");
        await page.waitForFunction(() => !document.querySelector(".lb").hidden && document.querySelector(".lb-count").textContent === "3/3");
        await realClick(page, ".lb-nav.prev");
        await page.waitForFunction(() => !document.querySelector(".lb").hidden && document.querySelector(".lb-count").textContent === "2/3");
        await shot(page, file);
        await page.evaluate(() => history.back());
        await page.waitForFunction(() => document.querySelector(".lb").hidden);
      } else {
        assert.strictEqual(info.count, "1/3");
        await realClick(page, ".lb-nav.next");
        await page.waitForFunction(() => !document.querySelector(".lb").hidden && document.querySelector(".lb-count").textContent === "2/3");
        await shown(page);
        await shot(page, "lightbox_phone_390.png");
        const img = await pointOf(page, ".lb-img");
        const x1 = img.b.x + img.b.width * 0.82;
        const x2 = img.b.x + img.b.width * 0.18;
        const y = img.y;
        await page.touchscreen.touchStart(x1, y);
        for (let i = 1; i <= 8; i++) await page.touchscreen.touchMove(x1 + (x2 - x1) * i / 8, y);
        await page.touchscreen.touchEnd();
        await page.waitForFunction(() => !document.querySelector(".lb").hidden && document.querySelector(".lb-count").textContent === "3/3");
        await page.keyboard.press("ArrowLeft");
        await page.waitForFunction(() => document.querySelector(".lb-count").textContent === "2/3");
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => document.querySelector(".lb").hidden);
        await realClick(page, "#pcard .pshot");
        await page.waitForSelector(".lb:not([hidden])");
        await page.evaluate(() => history.back());
        await page.waitForFunction(() => document.querySelector(".lb").hidden);
      }
      const left = await page.evaluate(() => {
        const el = document.getElementById("pcard");
        return { hidden: el.hidden, id: el.dataset.id, hash: location.hash, path: location.pathname, photo: !!(history.state && history.state.photo) };
      });
      assert.strictEqual(left.hidden, false, w + " card closed");
      assert.strictEqual(left.id, "osaka-006");
      assert.ok(left.hash.includes("osaka-006"), left.hash);
      assert.ok(left.path.endsWith("index.html"), left.path);
      assert.strictEqual(left.photo, false);
      console.log("phone", w, "ok");
      if (w <= 360) {
        await ghostClick(page, 140);
        await ghostClick(page, 300);
      }
      await page.close();
    }
    async function shopState(page) {
      return page.evaluate(() => {
        const card = document.getElementById("pcard");
        return {
          href: location.href,
          hash: location.hash,
          path: location.pathname,
          place: (history.state && history.state.place) || "",
          photo: !!(history.state && history.state.photo),
          popup: (() => {
            const el = document.querySelector(".leaflet-popup");
            if (!el) return false;
            const b = el.getBoundingClientRect();
            return b.width > 2 && b.height > 2 && getComputedStyle(el).display !== "none";
          })(),
          cardHidden: !card || card.hidden,
          cardId: (card && card.dataset.id) || "",
        };
      });
    }
    async function ghostClick(page, waitMs) {
      const openSel = page.viewport().width < 900 ? "#pcard:not([hidden]) .pshot" : ".leaflet-popup .pshot";
      await realClick(page, openSel);
      await page.waitForSelector(".lb:not([hidden])");
      const spot = await pointOf(page, ".lb-x");
      const before = await shopState(page);
      await realClick(page, ".lb-x");
      await page.waitForFunction(() => document.querySelector(".lb").hidden);
      await new Promise((r) => setTimeout(r, waitMs));
      if (page.viewport().hasTouch) await page.touchscreen.tap(spot.x, spot.y);
      else await page.mouse.click(spot.x, spot.y);
      await new Promise((r) => setTimeout(r, 250));
      const after = await shopState(page);
      const tag = waitMs + "px" + page.viewport().width;
      assert.strictEqual(after.href, before.href, tag + " url " + after.href);
      assert.strictEqual(after.hash, before.hash, tag + " hash");
      assert.ok(after.hash.includes("osaka-006"), tag + " " + after.hash);
      assert.ok(after.path.endsWith("index.html"), tag + " " + after.path);
      assert.ok(!after.href.includes("plan.html"), tag + " " + after.href);
      assert.strictEqual(after.photo, false, tag + " photo state");
      assert.strictEqual(after.place, "osaka-006", tag + " place " + after.place);
      if (page.viewport().width < 900) {
        assert.strictEqual(after.cardHidden, false, tag + " card closed");
        assert.strictEqual(after.cardId, "osaka-006", tag + " card");
      } else {
        assert.strictEqual(after.popup, true, tag + " popup closed");
      }
      console.log("ghost", tag, "ok");
    }
    await phone(390, 844, "");
    await phone(360, 640, "lightbox_phone_360.png");
    console.log("lightbox ok");
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
