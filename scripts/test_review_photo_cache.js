/* 가게 사진 60장을 한꺼번에 받아도 캐시가 48장을 넘지 않는지.
   로컬 정적 서버와 크롬이 필요하다. CHROME_PATH 로 크롬을 지정한다. */
const assert = require("assert");
const http = require("http");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
const PHOTO_CACHE = sw.match(/const PHOTO_CACHE = "([^"]+)"/)[1];
const SHELL_CACHE = sw.match(/const CACHE = "([^"]+)"/)[1];
const PHOTO_MAX = +sw.match(/const PHOTO_MAX = (\d+)/)[1];
const plan = fs.readFileSync(path.join(ROOT, "assets/plan.js"), "utf8");
assert.ok(plan.includes('caches.open("' + SHELL_CACHE + '")'), "plan.js cache " + SHELL_CACHE);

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
  if (p.endsWith(".html")) return "text/html; charset=utf-8";
  if (p.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  const rel = url === "/" ? "/list.html" : url;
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
  await page.goto("http://127.0.0.1:" + port + "/list.html", { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
  });
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.evaluate(() => navigator.serviceWorker.ready);
  }
  const burst = await page.evaluate(async (names) => {
    const stamp = Date.now();
    const urls = Array.from({ length: 60 }, (_, i) => "data/review-photos/osaka-006/1.webp?burst=" + stamp + "&n=" + i);
    await Promise.all(urls.map(async (u) => {
      const res = await fetch(u);
      if (!res.ok) throw new Error(res.status + " " + u);
    }));
    const photo = await caches.open(names.photo);
    const shell = await caches.open(names.shell);
    const keys = await photo.keys();
    const shellHits = (await Promise.all(urls.map((u) => shell.match(u)))).filter(Boolean).length;
    return { photo: keys.length, shell: shellHits };
  }, { photo: PHOTO_CACHE, shell: SHELL_CACHE });
  assert.ok(burst.photo > 0 && burst.photo <= PHOTO_MAX, "60장 동시 수신 후 캐시 " + burst.photo);
  assert.strictEqual(burst.shell, 0, "셸 캐시에 가게 사진이 들어갔다");
  const more = await page.evaluate(async (name) => {
    const stamp = Date.now();
    const urls = Array.from({ length: 10 }, (_, i) => "data/review-photos/osaka-006/2.webp?more=" + stamp + "&n=" + i);
    await Promise.all(urls.map((u) => fetch(u)));
    const photo = await caches.open(name);
    return (await photo.keys()).length;
  }, PHOTO_CACHE);
  assert.ok(more <= PHOTO_MAX, "이어서 받아도 캐시 " + more);
  console.log("review photo cache", burst.photo, "then", more);
  await browser.close();
  server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
