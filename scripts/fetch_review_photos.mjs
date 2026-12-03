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
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const progressPath = path.join(root, "data/review_photo_progress.json");
const restaurantsPath = path.join(root, "data/restaurants.json");
const photoRoot = path.join(root, "data/review-photos");
const indexPath = path.join(root, "data/review_photos.js");
const require = createRequire(import.meta.url);

const VAR = { 曾: "曽", 髙: "高", 﨑: "崎", ヶ: "ケ", ヵ: "カ", を: "お", ゑ: "え", ゐ: "い", 處: "処", 麸: "麩" };

function norm(s) {
  return (s || "").normalize("NFKC").replace(/[曾髙﨑ヶヵをゑゐ處麸]/g, (ch) => VAR[ch] || ch);
}

function nameCore(s) {
  return norm(s).replace(/[\s・･]/g, "").replace(/(総本店|本店|本舗)$/g, "");
}

function kata(s) {
  return s.replace(/[\u3041-\u3096]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) + 0x60));
}

function squeeze(s) {
  return kata(nameCore(s).replace(/専門店/g, "").replace(/[（）()「」『』・･\-－−—~〜/／ー]/g, ""));
}

function oneGap(a, b) {
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 4) return false;
  const [long, short] = a.length >= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i += 1;
  const rest = short.slice(i);
  const gap = long.length - rest.length - i;
  return rest.length >= 2 && gap >= 1 && gap <= 4 && long.endsWith(rest);
}

// 이름 전체가 같거나, 한쪽이 다른 쪽의 끝이다(앞의 업종 말만 다른 경우).
// 두 글자 조각을 잘라 다른 가게에 들어 있는지만 보지 않는다.
function otherShop(extra) {
  return /(別館|本館|支店|分店|ホルモン)/.test(extra);
}

function nearName(name, title) {
  const n = squeeze(name);
  const raw = norm(title).replace(/\s*-\s*Google マップ.*$/, "").split(/[|｜]/)[0];
  const t = squeeze(raw);
  if (!n || !t) return false;
  if (n === t) return true;
  if (n.length >= 2 && t.endsWith(n)) return true;
  if (t.length >= 3 && n.endsWith(t)) return true;
  if (n.length >= 4 && t.startsWith(n) && !otherShop(t.slice(n.length))) return true;
  if (t.length >= 4 && n.startsWith(t) && !otherShop(n.slice(t.length))) return true;
  if (n.length >= 3 && t.startsWith(n) && /^[\u30A1-\u30F6ー]+$/.test(t.slice(n.length))) return true;
  return oneGap(n, t);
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

function fullStreet(shop, google) {
  const shopNums = nums(shop);
  if (!shopNums.length) return false;
  const street = shopNums.length >= 3 ? shopNums.slice(-3) : shopNums;
  return hasSeq(nums(google), street);
}

function decide(name, shopAddr, title, googleAddr) {
  const named = nearName(name, title || "");
  const street = fullStreet(shopAddr, googleAddr);
  const shopHasNums = nums(shopAddr).length > 0;
  if (named && (street || !shopHasNums)) return "photos";
  if (shopHasNums && !street) return "address";
  if (!named) return "name";
  return "address";
}

function selfTest() {
  const cases = [
    ["大番", "大阪府大阪市北区曽根崎新地1-5-4", "焼肉 大番 - Google マップ", "住所: 日本、〒530-0002 大阪府大阪市北区曾根崎新地１丁目５−４", "photos"],
    ["コロンビア エイト 北浜本店", "大阪府大阪市中央区道修町1-3-3", "Columbia8 北浜本店 - Google マップ", "住所: 日本、〒541-0045 大阪府大阪市中央区道修町１丁目３−３", "name"],
    ["空 鶴橋総本店", "大阪府大阪市天王寺区下味原町1-10", "焼肉ホルモン 空 鶴橋本店 - Google マップ", "住所: 日本、〒543-0025 大阪府大阪市天王寺区下味原町１−１０", "photos"],
    ["大番", "大阪府大阪市北区曽根崎新地1-5-4", "焼肉 大番別館 - Google マップ", "住所: 日本、〒530-0002 大阪府大阪市北区曾根崎新地１丁目５−９", "address"],
    ["空 鶴橋総本店", "大阪府大阪市天王寺区下味原町1-10", "鶴橋ホルモン - Google マップ", "住所: 日本、〒543-0025 大阪府大阪市天王寺区下味原町１−１０", "name"],
    ["別の店", "大阪府大阪市中央区難波1-1-1", "全然違う店 - Google マップ", "住所: 日本、〒542-0076 大阪府大阪市中央区心斎橋筋１丁目５", "address"],
    ["嵐山よしむら", "京都府京都市右京区嵯峨天龍寺芒ノ馬場町3", "嵐山よしむら - Google マップ", "住所: 日本、〒616-8385 京都府京都市右京区嵯峨天龍寺芒ノ馬場町３", "photos"],
    ["芳汕", "京都府京都市西京区嵐山中尾下町27-4-1", "手打ち蕎麦 芳汕 - Google マップ", "住所: 日本、〒616-0004 京都府京都市西京区嵐山中尾下町２７−４", "address"],
    ["手打ちそば そばしき 嵐山総本店", "京都府京都市右京区嵯峨天龍寺芒ノ馬場町3-25-2 嵐山スクエア 1F", "手打ちそば そばしき 嵐山総本店 - Google マップ", "住所: 日本、〒616-8385 京都府京都市右京区嵯峨天龍寺芒ノ馬場町３−２５ ２", "photos"],
    ["団ぷ鈴", "京都府京都市西京区嵐山宮町3 松尾大社境内", "甘味処 団ぷ鈴 - Google マップ", "住所: 日本、〒616-0024 京都府京都市西京区嵐山宮町３ 松尾大社 境内", "photos"],
    ["京料理 遊月", "京都府京都市右京区嵯峨中ノ島町官有地", "あらし山 遊月 - Google マップ", "住所: 日本、〒616-8383 京都府京都市右京区嵯峨中ノ島町 官有地", "name"],
    ["お好み焼き ちとせ", "大阪府大阪市中央区心斎橋筋1-4-10", "ちとせ - Google マップ", "住所: 日本、〒542-0085 大阪府大阪市中央区心斎橋筋１丁目４−１０", "photos"],
    ["無鉄砲 大阪店", "大阪府大阪市浪速区戎本町1-5-21", "無鉄砲 大阪本店 - Google マップ", "住所: 日本、〒556-0013 大阪府大阪市浪速区戎本町１丁目５−２１", "photos"],
    ["お好み焼 きじ 梅田スカイビル店", "大阪府大阪市北区大淀中1-1-90", "お好み焼 きじ スカイビル店 - Google マップ", "住所: 日本、〒531-0076 大阪府大阪市北区大淀中１丁目１−９０", "photos"],
    ["食堂 燈", "大阪府大阪市北区堂島1-3-4", "食堂 燈 あかり - Google マップ", "住所: 日本、〒530-0003 大阪府大阪市北区堂島１丁目３−４", "photos"],
  ];
  let bad = 0;
  for (const [name, addr, title, gaddr, want] of cases) {
    const got = decide(name, addr, title, gaddr);
    if (got !== want) {
      bad++;
      console.error("FAIL", name, got, "want", want);
    }
  }
  const ordered = orderPhotos([
    { url: "a", score: 0.2 },
    { url: "b", score: 0.9 },
    { url: "c", score: 0.1 },
    { url: "d", score: 0.8 },
    { url: "e", score: 0.4 },
  ]);
  const orderIds = ordered.map((r) => r.url).join(",");
  if (orderIds !== "b,d,e") {
    bad++;
    console.error("FAIL order", orderIds);
  }
  if (orderPhotos([{ url: "x", score: 0.29 }, { url: "y", score: 0.1 }]).length) {
    bad++;
    console.error("FAIL no-food kept");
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
import os
for q in (68, 58, 48, 40):
    im.save(${JSON.stringify(dest)}, "WEBP", quality=q, method=4)
    if os.path.getsize(${JSON.stringify(dest)}) <= 42 * 1024:
        break
print(im.size[0], im.size[1])
`;
  const run = spawnSync("python3", ["-c", py], { encoding: "utf8" });
  return run.status === 0;
}

const MIN_FOOD = 0.30;

function foodScore(file) {
  const py = `
import sys
sys.path.insert(0, ${JSON.stringify(path.join(root, "scripts"))})
from PIL import Image
from google_photos import food_score
print(food_score(Image.open(${JSON.stringify(file)})))
`;
  const run = spawnSync("python3", ["-c", py], { encoding: "utf8" });
  if (run.status !== 0) return -1;
  const n = Number(String(run.stdout || "").trim().split("\n").pop());
  return Number.isFinite(n) ? n : -1;
}

// 음식 점수가 있는 장만 남긴다. 첫 장은 음식. 외관은 한 장까지, 전부 합쳐 3장.
function orderPhotos(rows) {
  const foods = rows.filter((r) => r.score >= MIN_FOOD).sort((a, b) => b.score - a.score);
  if (!foods.length) return [];
  const used = new Set(foods.map((r) => r.url || r.path));
  const rest = rows.filter((r) => !used.has(r.url || r.path));
  return foods.concat(rest.slice(0, 1)).slice(0, 3);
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

async function downloadJpg(remote, dest) {
  const url = remote.includes("googleusercontent.com") && !/=w\d+/.test(remote) ? remote + "=w800-h800-k-no" : remote;
  const resp = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!resp.ok) return false;
  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.length < 8000) return false;
  writeFileSync(dest, buf);
  return true;
}

async function pack(place, urls) {
  const dir = path.join(photoRoot, place.id);
  mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, "_tmp");
  mkdirSync(tmp, { recursive: true });
  const scored = [];
  let n = 0;
  for (const remote of urls) {
    n += 1;
    const jpg = path.join(tmp, `${n}.jpg`);
    try {
      if (!(await downloadJpg(remote, jpg))) continue;
      scored.push({ url: remote, path: jpg, score: foodScore(jpg) });
    } catch {
      /* 한 장이 실패해도 다음 장을 본다 */
    }
  }
  const picked = orderPhotos(scored);
  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    if (/^\d+\.webp$/.test(name)) unlinkSync(path.join(dir, name));
  }
  const files = [];
  picked.forEach((row, i) => {
    const webp = path.join(dir, `${i + 1}.webp`);
    if (toWebp(row.path, webp)) files.push(path.relative(root, webp));
  });
  try { rmSync(tmp, { recursive: true, force: true }); } catch { /* 임시 */ }
  if (!files.length && existsSync(dir)) {
    const left = readdirSync(dir).filter((name) => name !== "." && name !== "..");
    if (!left.length) rmSync(dir, { recursive: true, force: true });
  }
  return files;
}

function localFiles(id) {
  const dir = path.join(photoRoot, id);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /^\d+\.webp$/.test(name))
    .sort((a, b) => Number(a) - Number(b))
    .map((name) => path.posix.join("data/review-photos", id, name));
}

function mapsHref(place, row) {
  const href = row && typeof row.href === "string" ? row.href : "";
  if (/^https:\/\/(www\.)?google\.com\/maps\/place\//.test(href)) return href;
  if (/^https:\/\/(www\.)?google\.com\/maps\/search\//.test(href) && /[?&](query|q)=/.test(href)) return href;
  const q = `${place.name_ja} ${place.address_ja}`;
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
}

function writeIndex(data, restaurants) {
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  const out = {};
  for (const place of restaurants) {
    const files = localFiles(place.id);
    if (!files.length) continue;
    const row = data.places[place.id] || {};
    out[place.id] = { files, maps: mapsHref(byId.get(place.id), row) };
  }
  const body = "/* 가게별 로컬 사진. 첫 화면 뒤에 불러 온다. lh3 주소는 두지 않는다. */\nwindow.MATZIP_REVIEW = "
    + JSON.stringify(out)
    + ";\n";
  writeFileSync(indexPath, body);
  return Object.keys(out).length;
}

function audit() {
  const restaurants = JSON.parse(readFileSync(restaurantsPath, "utf8"));
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  const data = loadProgress();
  let kept = 0;
  let dropped = 0;
  for (const [id, row] of Object.entries(data.places)) {
    delete row.photos;
    row.photo_urls = "stripped";
    const place = byId.get(id);
    const wasPhotos = row.why === "photos" || localFiles(id).length > 0;
    if (!place || !wasPhotos) {
      row.files = localFiles(id);
      continue;
    }
    if (row.source === "official-site") {
      row.files = localFiles(id);
      row.ok = row.files.length > 0;
      row.why = row.files.length ? "official" : "no-photo";
      if (row.files.length) kept += 1;
      continue;
    }
    const why = decide(place.name_ja, place.address_ja, row.title || "", row.address || "");
    if (why !== "photos") {
      const dir = path.join(photoRoot, id);
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
      row.files = [];
      row.ok = false;
      row.why = why;
      dropped += 1;
      console.log("drop", id, why, row.title || "");
      continue;
    }
    row.files = localFiles(id);
    row.ok = row.files.length > 0;
    row.why = row.files.length ? "photos" : "no-photo";
    if (row.files.length) kept += 1;
  }
  data.photo_urls = "non-authoritative; stripped. The app uses data/review-photos WebP only.";
  saveProgress(data);
  const indexed = writeIndex(data, restaurants);
  console.log("audit kept", kept, "dropped", dropped, "indexed", indexed);
}

const SKIP_HOST = /tabelog|retty|google|goo\.gl|maps\.|gsi\.go|instagram|youtube|youtu\.be|hitosara|jalan\.net|hotpepper|gurunavi|gnavi\.|tripadvisor|facebook|twitter\.com|(^|\.)x\.com|navitime|rurubu|gltjp|watch\.impress|goguynet|hamoni|wikipedia|wikimedia|macaro-ni|kyotopi|lemon8/;

function officialPages(place) {
  const urls = [];
  for (const s of place.sources || []) if (typeof s === "string") urls.push(s);
  for (const v of Object.values(place.field_sources || {})) {
    if (typeof v === "string" && v.startsWith("http")) urls.push(v);
  }
  const out = [];
  for (const u of urls) {
    let host = "";
    try { host = new URL(u).hostname.replace(/^www\./, ""); } catch { continue; }
    if (SKIP_HOST.test(host)) continue;
    if (!out.includes(u)) out.push(u);
  }
  return out.slice(0, 3);
}

async function fallbackUrls(place) {
  const found = [];
  for (const pageUrl of officialPages(place)) {
    try {
      const resp = await fetch(pageUrl, { headers: { "User-Agent": "Mozilla/5.0" }, redirect: "follow" });
      if (!resp.ok) continue;
      const html = await resp.text();
      const title = (html.match(/<title[^>]*>([^<]+)/i) || [])[1] || "";
      if (!nearName(place.name_ja, title) && !html.includes(place.name_ja)) continue;
      const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
      for (const tag of metas) {
        if (!/property=["']og:image["']/i.test(tag)) continue;
        const content = (tag.match(/content=["']([^"']+)["']/i) || [])[1];
        if (!content) continue;
        try {
          const abs = new URL(content, pageUrl).href;
          if (abs.startsWith("https://")) found.push(abs);
        } catch { /* 잘못된 주소 */ }
      }
    } catch { /* 공식 페이지를 열지 못하면 다음 */ }
  }
  return [...new Set(found)].slice(0, 4);
}

function parseArgs(argv) {
  const out = { selfTest: false, ids: null, limit: Infinity, listRetry: false, audit: false, index: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--self-test") out.selfTest = true;
    else if (a === "--list-retry") out.listRetry = true;
    else if (a === "--audit") out.audit = true;
    else if (a === "--index") out.index = true;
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
  if (args.audit) {
    audit();
    return;
  }
  if (args.index) {
    const restaurants = JSON.parse(readFileSync(restaurantsPath, "utf8"));
    const data = loadProgress();
    console.log("indexed", writeIndex(data, restaurants));
    return;
  }
  if (args.listRetry) {
    const restaurants = JSON.parse(readFileSync(restaurantsPath, "utf8"));
    const data = loadProgress();
    const ids = [];
    for (const place of restaurants) {
      const prev = data.places[place.id];
      if (!prev || localFiles(place.id).length) continue;
      if (!prev.address) {
        ids.push(place.id);
        continue;
      }
      if (decide(place.name_ja, place.address_ja, prev.title || "", prev.address) === "photos" && !localFiles(place.id).length) ids.push(place.id);
    }
    console.log(ids.join(","));
    return;
  }
  const puppeteer = require("/tmp/puppeteer-run/node_modules/puppeteer-core");
  const restaurants = JSON.parse(readFileSync(restaurantsPath, "utf8"));
  const data = loadProgress();
  data.sources.tabelog = data.sources.tabelog || "blocked: アクセスが集中";
  data.sources.retty = data.sources.retty || "blocked: HTTP 418";
  data.sources.hotpepper = data.sources.hotpepper || "open, few known shop links";
  const todo = restaurants.filter((r) => {
    if (args.ids && !args.ids.has(r.id)) return false;
    const prev = data.places[r.id];
    if (!args.ids && prev && decide(r.name_ja, r.address_ja, prev.title || "", prev.address || "") === "photos" && localFiles(r.id).length) return false;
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
  let googleOff = false;
  let done = 0;
  try {
    for (const place of todo) {
      if (done >= args.limit) break;
      let result = { blocked: googleOff, why: googleOff ? "blocked" : "", photos: [], title: "", address: "", href: "" };
      if (!googleOff) {
        try {
          result = await shot(page, place);
        } catch (err) {
          console.log("ERR", place.id, err.message);
          continue;
        }
      }
      if (result.blocked) {
        blockedRun += 1;
        data.blocked = "google-public";
        const extra = await fallbackUrls(place);
        const files = extra.length ? await pack(place, extra) : [];
        data.places[place.id] = {
          id: place.id, region: place.region, name_ja: place.name_ja,
          source: files.length ? "official-site" : "google-public",
          files, photo_urls: "stripped", ok: files.length > 0,
          why: files.length ? "official" : "blocked",
          title: result.title || "", address: result.address || "", href: result.href || "",
        };
        saveProgress(data);
        console.log(files.length ? "OFFICIAL" : "BLOCKED", place.id, files.length, result.title || "");
        done += 1;
        if (blockedRun >= 2) googleOff = true;
        continue;
      }
      blockedRun = 0;
      const googleFiles = result.photos.length ? await pack(place, result.photos) : [];
      let files = googleFiles;
      let fromOfficial = false;
      if (!files.length) {
        const extra = await fallbackUrls(place);
        if (extra.length) {
          files = await pack(place, extra);
          fromOfficial = files.length > 0;
        }
      }
      data.places[place.id] = {
        id: place.id,
        region: place.region,
        name_ja: place.name_ja,
        source: fromOfficial ? "official-site" : (files.length ? "local-webp" : "google-public"),
        files,
        photo_urls: "stripped",
        ok: files.length > 0,
        why: files.length ? (fromOfficial ? "official" : "photos") : (result.photos.length ? "no-food" : result.why),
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
  console.log("indexed", writeIndex(data, restaurants));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
