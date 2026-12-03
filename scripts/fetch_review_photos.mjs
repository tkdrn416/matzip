#!/usr/bin/env node
/**
 * 공개 페이지에서만 가게 사진을 이어 받는다.
 * Google 지도의 공개 장소 화면만 연다. 로그인·캡차 우회는 하지 않는다.
 * Tabelog·Retty 가 막히면 그 출처는 건너뛴다.
 *
 *   node scripts/fetch_review_photos.mjs --self-test
 *   node scripts/fetch_review_photos.mjs --ids osaka-006,kyoto-177
 *   node scripts/fetch_review_photos.mjs
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const progressPath = path.join(root, "data/review_photo_progress.json");
const restaurantsPath = path.join(root, "data/restaurants.json");
const photoRoot = path.join(root, "data/review-photos");
const require = createRequire(import.meta.url);
const puppeteer = require("/tmp/puppeteer-run/node_modules/puppeteer-core");

const VAR = { 曾: "曽", 髙: "高", 﨑: "崎", ヶ: "ケ", ヵ: "カ" };

function norm(s) {
  return (s || "").normalize("NFKC").replace(/[曾髙﨑ヶヵ]/g, (ch) => VAR[ch] || ch);
}

function core(s) {
  return norm(s).replace(/[\s・･]/g, "").replace(/(総本店|本店|本舗)$/g, "");
}

function nameHit(name, title) {
  const t = core(title.replace(/ - Google マップ$/, ""));
  const n = core(name);
  if (n.length >= 2 && (t.includes(n) || n.includes(t))) return true;
  return norm(name)
    .split(/[\s・･]+/)
    .map(core)
    .filter((tok) => tok.length >= 2)
    .some((tok) => t.includes(tok));
}

function nums(s) {
  let text = norm(s).replace(/〒\s*\d{3}-\d{4}/g, " ");
  text = text.replace(/\d+\s*(?:階|F|Ｆ)/gi, " ");
  return [...text.matchAll(/\d+/g)].map((m) => Number(m[0])).filter((n) => n < 100000);
}

function hasSeq(hay, needle) {
  if (needle.length < 1) return false;
  for (let i = 0; i <= hay.length - needle.length; i++) {
    if (needle.every((n, k) => hay[i + k] === n)) return true;
  }
  return false;
}

function streetHit(shop, google) {
  const shopNums = nums(shop);
  const g = nums(google);
  const street = shopNums.length >= 3 ? shopNums.slice(-3) : shopNums;
  const gtext = norm(google).replace(/\s/g, "");
  if (street.length >= 2) {
    if (hasSeq(g, street)) return true;
    return street.length >= 3 && hasSeq(g, street.slice(0, 2));
  }
  if (street.length === 1) {
    const marks = [...norm(shop).matchAll(/([^\d]{2,8})(?=\d)/g)];
    const town = marks.length ? marks[marks.length - 1][1].replace(/\s/g, "").slice(-4) : "";
    return town.length >= 3 && gtext.includes(town) && g.includes(street[0]);
  }
  const town = norm(shop)
    .replace(/京都府|大阪府|兵庫県|奈良県|京都市|大阪市|神戸市|奈良市|右京区|西京区|北区|中央区/g, "")
    .replace(/\s/g, "");
  return town.length >= 4 && gtext.includes(town);
}

function decide(name, shopAddr, title, googleAddr) {
  const street = streetHit(shopAddr, googleAddr);
  const named = nameHit(name, title || "");
  if (street && named) return "photos";
  if (street) return "name";
  return "address";
}

function selfTest() {
  const cases = [
    ["大番", "大阪府大阪市北区曽根崎新地1-5-4", "焼肉 大番 - Google マップ", "住所: 日本、〒530-0002 大阪府大阪市北区曾根崎新地１丁目５−４", "photos"],
    ["コロンビア エイト 北浜本店", "大阪府大阪市中央区道修町1-3-3", "Columbia8 北浜本店 - Google マップ", "住所: 日本、〒541-0045 大阪府大阪市中央区道修町１丁目３−３", "photos"],
    ["空 鶴橋総本店", "大阪府大阪市天王寺区下味原町1-10", "焼肉ホルモン 空 鶴橋本店 - Google マップ", "住所: 日本、〒543-0025 大阪府大阪市天王寺区下味原町１−１０", "photos"],
    ["別の店", "大阪府大阪市中央区難波1-1-1", "全然違う店 - Google マップ", "住所: 日本、〒542-0076 大阪府大阪市中央区心斎橋筋１丁目５", "address"],
    ["嵐山よしむら", "京都府京都市右京区嵯峨天龍寺芒ノ馬場町3", "嵐山よしむら - Google マップ", "住所: 日本、〒616-8385 京都府京都市右京区嵯峨天龍寺芒ノ馬場町３", "photos"],
    ["芳汕", "京都府京都市西京区嵐山中尾下町27-4-1", "手打ち蕎麦 芳汕 - Google マップ", "住所: 日本、〒616-0004 京都府京都市西京区嵐山中尾下町２７−４", "photos"],
    ["手打ちそば そばしき 嵐山総本店", "京都府京都市右京区嵯峨天龍寺芒ノ馬場町3-25-2 嵐山スクエア 1F", "手打ちそば そばしき 嵐山総本店 - Google マップ", "住所: 日本、〒616-8385 京都府京都市右京区嵯峨天龍寺芒ノ馬場町３−２５ ２", "photos"],
    ["団ぷ鈴", "京都府京都市西京区嵐山宮町3 松尾大社境内", "甘味処 団ぷ鈴 - Google マップ", "住所: 日本、〒616-0024 京都府京都市西京区嵐山宮町３ 松尾大社 境内", "photos"],
    ["京料理 遊月", "京都府京都市右京区嵯峨中ノ島町官有地", "あらし山 遊月 - Google マップ", "住所: 日本、〒616-8383 京都府京都市右京区嵯峨中ノ島町 官有地", "photos"],
  ];
  let bad = 0;
  for (const [name, addr, title, gaddr, want] of cases) {
    const got = decide(name, addr, title, gaddr);
    if (got !== want) {
      bad++;
      console.error("FAIL", name, got, "want", want);
    }
  }
  if (bad) process.exit(1);
  console.log("self-test ok", cases.length);
}

function loadProgress() {
  const data = JSON.parse(readFileSync(progressPath, "utf8"));
  if (!data.places) data.places = {};
  if (!data.sources) data.sources = {};
  return data;
}

function saveProgress(data) {
  writeFileSync(progressPath, JSON.stringify(data));
}

function toWebp(src, dest) {
  const py = `
from PIL import Image
im = Image.open(${JSON.stringify(src)}).convert("RGB")
im.thumbnail((720, 720))
im.save(${JSON.stringify(dest)}, "WEBP", quality=68, method=4)
print(im.size[0], im.size[1])
`;
  const run = spawnSync("python3", ["-c", py], { encoding: "utf8" });
  return run.status === 0;
}

async function shot(page, place) {
  const q = `${place.name_ja} ${place.address_ja}`;
  const url = "https://www.google.com/maps/search/?api=1&hl=ja&query=" + encodeURIComponent(q);
  const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  await new Promise((r) => setTimeout(r, 2500));
  const status = resp ? resp.status() : 0;
  const readPlace = () => page.evaluate(() => {
    const title = document.title || "";
    const text = document.body ? document.body.innerText.slice(0, 400) : "";
    const addrBtn = [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || "").startsWith("住所"));
    return { title, text, address: addrBtn ? addrBtn.getAttribute("aria-label") : "", href: location.href };
  });
  let first = await readPlace();
  if (!first.address) {
    await new Promise((r) => setTimeout(r, 3000));
    first = await readPlace();
  }
  const blocked = /captcha|異常なトラフィック|アクセスが集中|sorry\/index/i.test(first.title + first.text);
  if (blocked || status === 429) {
    return { blocked: true, status, title: first.title, address: first.address, href: first.href };
  }
  const why = decide(place.name_ja, place.address_ja, first.title, first.address);
  if (why !== "photos") {
    return { blocked: false, why, title: first.title, address: first.address, href: first.href, photos: [], files: [] };
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((el) => (el.getAttribute("aria-label") || "").startsWith("写真"));
    if (btn) btn.click();
  });
  await new Promise((r) => setTimeout(r, 3000));
  const urls = await page.evaluate(() => {
    const html = document.body.innerHTML;
    const found = [...html.matchAll(/https:\/\/lh3\.googleusercontent\.com\/gps-cs[^"'\\ ]+/g)].map((m) => m[0].split("=")[0]);
    return [...new Set(found)].slice(0, 6);
  });
  return { blocked: false, why: urls.length ? "photos" : "no-photo", title: first.title, address: first.address, href: first.href, photos: urls, files: [] };
}

async function pack(place, urls) {
  const dir = path.join(photoRoot, place.id);
  mkdirSync(dir, { recursive: true });
  const files = [];
  let n = 0;
  for (const remote of urls) {
    if (files.length >= 3) break;
    n += 1;
    const jpg = path.join(dir, `${n}.jpg`);
    const webp = path.join(dir, `${n}.webp`);
    try {
      const resp = await fetch(remote + "=w800-h800-k-no", { headers: { "User-Agent": "Mozilla/5.0" } });
      if (!resp.ok) continue;
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 8000) continue;
      writeFileSync(jpg, buf);
      if (toWebp(jpg, webp)) files.push(path.relative(root, webp));
      try { unlinkSync(jpg); } catch { /* 중간 파일 */ }
    } catch {
      /* 한 장이 실패해도 다음 장을 본다 */
    }
  }
  return files;
}

function parseArgs(argv) {
  const out = { selfTest: false, ids: null, limit: Infinity, listRetry: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--self-test") out.selfTest = true;
    else if (a === "--list-retry") out.listRetry = true;
    else if (a === "--ids") out.ids = new Set(argv[++i].split(","));
    else if (a === "--limit") out.limit = Number(argv[++i]);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.selfTest) {
    selfTest();
    return;
  }
  if (args.listRetry) {
    const restaurants = JSON.parse(readFileSync(restaurantsPath, "utf8"));
    const data = loadProgress();
    const ids = [];
    for (const place of restaurants) {
      const prev = data.places[place.id];
      if (!prev || (prev.photos || []).length) continue;
      if (!prev.address) {
        ids.push(place.id);
        continue;
      }
      if (decide(place.name_ja, place.address_ja, prev.title || "", prev.address) === "photos") ids.push(place.id);
    }
    console.log(ids.join(","));
    return;
  }
  const restaurants = JSON.parse(readFileSync(restaurantsPath, "utf8"));
  const data = loadProgress();
  data.sources.tabelog = data.sources.tabelog || "blocked: アクセスが集中";
  data.sources.retty = data.sources.retty || "blocked: HTTP 418";
  data.sources.hotpepper = data.sources.hotpepper || "open, few known shop links";
  const todo = restaurants.filter((r) => {
    if (args.ids && !args.ids.has(r.id)) return false;
    const prev = data.places[r.id];
    if (!args.ids && prev && prev.why === "photos" && (prev.photos || []).length) return false;
    return true;
  });
  console.log("todo", Math.min(todo.length, args.limit), "of", todo.length);
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: false,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--lang=ja", "--window-size=1400,1000"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 1000 });
  let blockedRun = 0;
  let done = 0;
  try {
    for (const place of todo) {
      if (done >= args.limit) break;
      let result;
      try {
        result = await shot(page, place);
      } catch (err) {
        console.log("ERR", place.id, err.message);
        continue;
      }
      if (result.blocked) {
        blockedRun += 1;
        data.blocked = "google-public";
        data.places[place.id] = {
          id: place.id, region: place.region, name_ja: place.name_ja,
          source: "google-public", photos: [], files: [], ok: false, why: "blocked",
          title: result.title || "", address: result.address || "", href: result.href || "",
        };
        saveProgress(data);
        console.log("BLOCKED", place.id, result.title);
        if (blockedRun >= 2) break;
        continue;
      }
      blockedRun = 0;
      const files = result.photos.length ? await pack(place, result.photos) : [];
      data.places[place.id] = {
        id: place.id,
        region: place.region,
        name_ja: place.name_ja,
        source: "google-public",
        photos: result.photos,
        files,
        ok: result.why === "photos" && result.photos.length > 0,
        why: result.photos.length ? "photos" : result.why,
        title: result.title,
        address: result.address,
        href: result.href,
      };
      saveProgress(data);
      done += 1;
      console.log(done, place.id, data.places[place.id].why, result.photos.length, files.length, result.title);
      await new Promise((r) => setTimeout(r, 1200));
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
