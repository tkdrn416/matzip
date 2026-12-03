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
  return kata(nameCore(s).replace(/専門店/g, "").replace(/[（）()「」『』・･\-－−—~〜/／ー]/g, ""))
    .replace(/[A-Za-z]/g, (ch) => ch.toLowerCase());
}

function latinKey(s) {
  return norm(s).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function placeTitle(s) {
  return norm(s).replace(/\s*-\s*Google マップ.*$/, "").split(/[|｜]/)[0];
}

// 본점·총본점·지점·점, 그리고 ○○점은 가게 이름과 따로 둔다.
function branchClass(s) {
  const compact = placeTitle(s).replace(/[\s・･]/g, "");
  if (/別館$/.test(compact)) return "別館";
  if (/本館$/.test(compact)) return "本館";
  if (/分店$/.test(compact)) return "分店";
  if (/総本店$/.test(compact)) return "総本店";
  if (/本店$/.test(compact)) return "本店";
  if (/支店$/.test(compact)) return "支店";
  if (/専門店$/.test(compact)) return "";
  if (/店$/.test(compact)) return "店";
  return "";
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

// 앞의 업종·지명을 떼면 가게 이름이 된다. 음식 이름 한가운데(そばしき)는 떼지 않는다.
const JP_PREFIX = [
  "自家焙煎珈琲工房", "生ホルモン処", "ホルモン処", "炭火焼鳥", "お好み焼き", "お好み焼",
  "本格手打ち", "本格手打", "手打ち蕎麦", "手打ちそば", "手打ち", "手打",
  "メインダイニングルーム", "ダイニングルーム", "ステーキハウス", "玉子焼き", "玉子焼",
  "オステリア", "つけ麺", "ツケ麺", "居酒屋", "焼鳥", "焼き鳥", "喫茶", "料亭", "割烹", "食堂", "甘味処", "甘味",
  "ホルモン", "焼肉", "すき焼き", "しゃぶしゃぶ", "懐石", "串カツ", "串かつ", "串揚げ", "串揚",
  "とんかつ", "トンカツ", "たこ焼き", "たこ焼", "野菜", "ホテル", "名物", "本家", "パン",
  "黒門市場", "天満宮", "新幹線", "たかばし", "タカバシ",
  "嵐山", "京都", "大阪", "梅田", "難波", "なんば", "祇園", "ぎおん", "四条", "明石", "奈良", "神戸", "黒門",
];
const JP_SUFFIX = [
  "お好み焼き", "お好み焼", "ホルモン", "ラーメン", "らーめん", "コーヒー", "コーヒ", "珈琲",
  "天ぷら", "てんぷら", "天麩羅", "天婦羅", "うどん", "そば", "ソバ", "カフェ", "寿司", "すし", "鮨",
  "焼肉", "焼鳥", "焼き鳥", "ステーキ", "すき焼き", "しゃぶしゃぶ", "懐石", "割烹", "料亭", "甘味",
  "串カツ", "串かつ", "串揚げ", "串揚", "とんかつ", "トンカツ", "たこ焼き", "たこ焼", "パン",
  "市場", "駅",
  "嵐山", "京都", "大阪", "梅田", "難波", "なんば", "祇園", "ぎおん",
];

function kataWord(s) {
  return kata(norm(s));
}

function peelJp(run) {
  let s = kataWord(run).replace(/(総本店|本店|支店|本舗)$/g, "");
  if (/専門店$/.test(s)) s = s.replace(/専門店$/, "");
  else s = s.replace(/店$/g, "");
  const prefixes = JP_PREFIX.map(kataWord).sort((a, b) => b.length - a.length);
  const suffixes = JP_SUFFIX.map(kataWord).sort((a, b) => b.length - a.length);
  for (let guard = 0; guard < 6; guard++) {
    const whole = prefixes.concat(suffixes);
    if (whole.includes(s)) return "";
    let next = s;
    for (const g of suffixes) {
      if (g.length >= 2 && next.endsWith(g) && next.length - g.length >= 2) {
        next = next.slice(0, -g.length);
        break;
      }
    }
    if (next === s) {
      for (const g of prefixes) {
        if (g.length >= 2 && next.startsWith(g) && next.length - g.length >= 1) {
          next = next.slice(g.length);
          break;
        }
      }
    }
    if (next === s) break;
    s = next;
  }
  if (/^[ノト]$/.test(s)) return "";
  return s;
}

function distinctiveParts(s) {
  let text = kataWord(placeTitle(s));
  text = text.replace(/[A-Za-z]/g, (ch) => ch.toLowerCase());
  text = text.replace(/[（）()「」『』・･\-－−—~〜/／]/g, " ");
  text = text.replace(/\d+\s*(?:階|f)/gi, " ");
  const runs = text.split(/[^0-9a-z\u30A0-\u30FF\u4E00-\u9FFF]+/i).filter(Boolean);
  const out = [];
  for (const run of runs) {
    if (/^[a-z0-9]+$/i.test(run)) {
      const token = run.toLowerCase();
      if (token.length >= 3 && !/^\d+$/.test(token) && !GENERIC_LATIN.has(token)) out.push(token);
      continue;
    }
    const peeled = peelJp(run);
    if (peeled.length >= 1) out.push(peeled);
  }
  return out;
}

function sameParts(a, b) {
  if (a.length !== b.length) return false;
  const bag = new Set(b);
  return a.every((t) => bag.has(t));
}

function hasDistinctive(parts) {
  return parts.some((p) => p.length >= 2);
}

function kanaTail(shop, title) {
  if (!shop.length || title.length !== shop.length + 1) return false;
  const extra = title.filter((t) => !shop.includes(t));
  if (extra.length !== 1 || !/^[\u30A0-\u30FFー]+$/.test(extra[0])) return false;
  return sameParts(shop, title.filter((t) => t !== extra[0]));
}

function nearName(name, title, extras) {
  const raw = placeTitle(title);
  const titleD = distinctiveParts(raw);
  // 제목에 커피·우동·지명만 남으면 이름이 아니다. 한 글자만 남은 것도 이름이 아니다.
  if (!hasDistinctive(titleD)) return false;
  const shopD = distinctiveParts(name);
  if (shopD.length && (sameParts(shopD, titleD) || kanaTail(shopD, titleD))) return true;
  for (const extra of extras || []) {
    const aliasD = distinctiveParts(extra);
    if (aliasD.length && (sameParts(aliasD, titleD) || kanaTail(aliasD, titleD))) return true;
  }
  const n = squeeze(name);
  const t = squeeze(raw);
  if (!n || !t) return false;
  if (n === t) return true;
  // 제목이 업종 말을 앞에 붙인 가게 이름 전체일 때만. 가게 이름이 짧은 제목으로 끝나면 받지 않는다.
  if (n.length >= 2 && t.endsWith(n)) return true;
  if (n.length >= 4 && t.startsWith(n) && !otherShop(t.slice(n.length))) return true;
  if (n.length >= 3 && t.startsWith(n) && /^[\u30A1-\u30F6ー]+$/.test(t.slice(n.length))) return true;
  // 제목 뒤에 괄호 설명만 더 있는 경우. 제목이 보통 말이면 위에서 이미 거절한다.
  if (t.length >= 4 && n.startsWith(t) && !otherShop(n.slice(t.length))) return true;
  if (oneGap(n, t)) return true;
  return tokenSetMatch(name, title);
}

// 伊勢丹과 JR처럼 글자 순서만 다른 같은 가게. 글자 주머니가 같아야 한다.
function tokenSetMatch(name, title) {
  const bag = (s) => [...placeTitle(s).replace(/\d+\s*(?:階|F|Ｆ)/gi, "").replace(/[\s・･\-－−—~〜/／]/g, "").toLowerCase()].sort().join("");
  const a = bag(name);
  const b = bag(title);
  if (a.length < 4 || a !== b) return false;
  return /[\u3040-\u30ff\u4e00-\u9fff]|[a-z]{3,}/.test(a);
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

// 지번이 같으면 지점 말이 달라도 그 가게다.
// 지번이 다르거나 숫자가 없으면, 지점 말(本店·総本店·支店·店)이 같을 때만 60m 안을 본다.
// 별관·한 글자 차이·다른 가게 이름은 좌표가 가까워도 받지 않는다.
function baseName(name, title) {
  const n = squeeze(name);
  const raw = placeTitle(title);
  const t = squeeze(raw);
  if (!n || !t) return false;
  const mark = (s) => (norm(s).match(/別館|本館|分店/g) || []).join(",");
  if (mark(name) !== mark(raw)) return false;
  const shopD = distinctiveParts(name);
  const titleD = distinctiveParts(raw);
  if (!hasDistinctive(titleD)) return false;
  if (shopD.length && (sameParts(shopD, titleD) || kanaTail(shopD, titleD))) return true;
  if (n === t) return true;
  if (n.length >= 2 && t.endsWith(n)) return true;
  if (n.length >= 4 && t.startsWith(n) && !otherShop(t.slice(n.length))) return true;
  if (n.length >= 3 && t.startsWith(n) && /^[\u30A1-\u30F6ー]+$/.test(t.slice(n.length))) return true;
  const strip = (s) => s.replace(/(総本店|本店|支店|本舗)$/g, "").replace(/店$/g, "");
  const a = strip(n);
  const b = strip(t);
  return a.length >= 2 && a === b;
}

function nameForPlace(name, title) {
  if (branchClass(name) !== branchClass(title)) return false;
  return baseName(name, title);
}

const KANA_ROMA = {
  ア: "a", イ: "i", ウ: "u", エ: "e", オ: "o",
  カ: "ka", キ: "ki", ク: "ku", ケ: "ke", コ: "ko",
  サ: "sa", シ: "shi", ス: "su", セ: "se", ソ: "so",
  タ: "ta", チ: "chi", ツ: "tsu", テ: "te", ト: "to",
  ナ: "na", ニ: "ni", ヌ: "nu", ネ: "ne", ノ: "no",
  ハ: "ha", ヒ: "hi", フ: "fu", ヘ: "he", ホ: "ho",
  マ: "ma", ミ: "mi", ム: "mu", メ: "me", モ: "mo",
  ヤ: "ya", ユ: "yu", ヨ: "yo", ラ: "ra", リ: "ri", ル: "ru", レ: "re", ロ: "ro",
  ワ: "wa", ヲ: "o", ン: "n", ガ: "ga", ギ: "gi", グ: "gu", ゲ: "ge", ゴ: "go",
  ザ: "za", ジ: "ji", ズ: "zu", ゼ: "ze", ゾ: "zo",
  ダ: "da", ヂ: "ji", ヅ: "zu", デ: "de", ド: "do",
  バ: "ba", ビ: "bi", ブ: "bu", ベ: "be", ボ: "bo",
  パ: "pa", ピ: "pi", プ: "pu", ペ: "pe", ポ: "po", ヴ: "vu",
};

function kanaToRomaji(s) {
  const src = kata(norm(s)).replace(/[\s・･]/g, "");
  if (/[\u4E00-\u9FFF]/.test(src)) return "";
  let out = "";
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "ッ") {
      const tail = KANA_ROMA[next];
      if (!tail) return "";
      out += tail[0];
      continue;
    }
    if (next && "ャュョァィゥェォ".includes(next) && KANA_ROMA[ch]) {
      const head = KANA_ROMA[ch];
      const small = { ャ: "ya", ュ: "yu", ョ: "yo", ァ: "a", ィ: "i", ゥ: "u", ェ: "e", ォ: "o" }[next];
      if (!/[aiueo]$/.test(head)) return "";
      out += head.slice(0, -1) + small;
      i += 1;
      continue;
    }
    if (KANA_ROMA[ch]) {
      out += KANA_ROMA[ch];
      continue;
    }
    if (ch === "ー") {
      const vow = out.match(/[aeiou]/g);
      if (vow) out += vow[vow.length - 1];
      continue;
    }
    if (/[0-9a-z]/i.test(ch)) {
      out += ch.toLowerCase();
      continue;
    }
    return "";
  }
  return out;
}

function aliasesOf(place) {
  const out = [];
  const en = (place && place.name_en || "").trim();
  if (en) out.push(en);
  const roma = kanaToRomaji(place && place.name_ja || "");
  if (roma && roma !== latinKey(en)) out.push(roma);
  return out;
}

function latinTokens(s) {
  return folded(s).match(/[a-z0-9]+/g) || [];
}

// 음식 종류와 지명은 그 말만으로 가게를 가리지 못한다.
const GENERIC_LATIN = new Set(`
  coffee cafe cafes kissaten tea matcha bar restaurant dining shop store
  tempura tenpura sushi ramen udon soba sakura
  izakaya yakiniku yakitori wagyu unagi tofu yuba
  okonomiyaki takoyaki katsu tonkatsu kushikatsu kushiage kaiseki
  sukiyaki shabushabu kappo
  curry gyoza steak bakery noodle noodles wagashi dessert sweets
  kyoto osaka kobe nara gion namba nanba umeda arashiyama
  kitahama sennichimae shinsaibashi dotonbori doutonbori kuromon ichiba
  nishiki kawaramachi pontocho tennoji honmachi shijo vegan osteria hotel
`.split(/\s+/).filter(Boolean));

function distinctiveTokens(tokens) {
  return tokens.filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !GENERIC_LATIN.has(t));
}

// 별칭만으로 맞출 때는 별칭의 토큰이 통째로 있어야 한다. 이어 붙인 글자의 부분 일치는 받지 않는다.
// 커피·덴푸라·사쿠라·아라시야마처럼 어디서나 나오는 말이 이름의 전부이거나 그것만 남으면 거른다.
function aliasMatch(title, extras) {
  const titleTokens = latinTokens(title);
  if (!titleTokens.length) return false;
  const titleSet = new Set(titleTokens);
  const titleKey = titleTokens.join("");
  for (const extra of extras || []) {
    const aliasTokens = latinTokens(extra);
    const distinct = distinctiveTokens(aliasTokens);
    if (!distinct.length) continue;
    const aliasKey = aliasTokens.join("");
    const glued = titleKey.length >= 3 && titleKey === aliasKey;
    const full = distinct.every((t) => titleSet.has(t));
    if (glued || full) return true;
  }
  return false;
}

function metersBetween(a, b) {
  if (!a || !b || !Number.isFinite(+a.lat) || !Number.isFinite(+b.lat) || !Number.isFinite(+a.lng) || !Number.isFinite(+b.lng)) return Infinity;
  const R = 6371000;
  const p1 = (+a.lat) * Math.PI / 180;
  const p2 = (+b.lat) * Math.PI / 180;
  const dphi = (+b.lat - +a.lat) * Math.PI / 180;
  const dl = (+b.lng - +a.lng) * Math.PI / 180;
  const h = Math.sin(dphi / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const COORD_M = 60;

// 지명·업종은 가게 이름에서 떼지 않는다. 60m에서는 제목이 그 이름 전체, 또는 별칭 하나를 통째로 품어야 한다.
// 가나 탁점·반탁점은 남긴다. 라틴 글자의 악센트만 떼서 SÉN을 SEN으로 맞춘다.
function folded(s) {
  const base = norm(placeTitle(s)).replace(/\p{Script=Latin}\p{M}*/gu, (chunk) => chunk.normalize("NFKD").replace(/\p{M}/gu, ""));
  return kata(base).replace(/[A-Za-z]/g, (ch) => ch.toLowerCase());
}

function flatName(s) {
  return folded(s).replace(/[（）()「」『』・･\-－−—~〜/／ー\s.．]/g, "");
}

function titleSide(s) {
  let t = flatName(s);
  t = t.replace(/(総本店|本店|支店|分店|本館|別館|本舗)$/g, "");
  if (t.endsWith("専門店")) t = t.replace(/専門店$/, "");
  else t = t.replace(/店$/g, "");
  return t;
}

function aliasStandsAlone(extra) {
  const tokens = latinTokens(extra);
  if (tokens.length && distinctiveTokens(tokens).length) return true;
  return hasDistinctive(distinctiveParts(extra));
}

function nameTokens(s) {
  return folded(s).split(/[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}0-9a-z]+/u).filter(Boolean);
}

function bareToken(token) {
  let t = token.replace(/(総本店|本店|支店|分店|本館|別館|本舗)$/g, "");
  if (t.endsWith("専門店")) t = t.replace(/専門店$/, "");
  else t = t.replace(/店$/g, "");
  return t;
}

// 세 글자보다 짧은 이름, 그리고 다섯 글자 이하의 라틴 이름·별칭은 통째 토큰으로만 맞는다.
function holdsNeedle(needle, title) {
  if (!needle) return false;
  const raw = flatName(title);
  const side = titleSide(title);
  const latin = /^[a-z0-9]+$/.test(needle);
  if (needle.length < 3 || (latin && needle.length <= 5)) {
    if (raw === needle || side === needle) return true;
    return nameTokens(title).some((token) => token === needle || bareToken(token) === needle);
  }
  return raw.includes(needle) || side.includes(needle);
}

function titleHoldsShop(name, title, extras) {
  if (holdsNeedle(flatName(name), title)) return true;
  for (const extra of extras || []) {
    if (!aliasStandsAlone(extra)) continue;
    if (holdsNeedle(flatName(extra), title)) return true;
  }
  return false;
}

function decide(name, shopAddr, title, googleAddr, shopLL, googleLL, extras) {
  const named = nearName(name, title || "", extras) || aliasMatch(title || "", extras, name);
  const base = baseName(name, title || "") || named;
  const street = fullStreet(shopAddr, googleAddr);
  const shopHasNums = nums(shopAddr).length > 0;
  const googleHasNums = nums(googleAddr || "").length > 0;
  const close = metersBetween(shopLL, googleLL) <= COORD_M;
  const branchOk = branchClass(name) === branchClass(title || "");
  const holds = titleHoldsShop(name, title || "", extras);
  // 떼고 나면 두 글자가 안 남아도, 제목이 가게 이름 전체면 60m 안에서 받는다.
  if (holds && close && branchOk) return "photos";
  // 제목에 고유한 이름이 없으면 지번이 같을 때만 받는다. 60m는 쓰지 않는다.
  if (!hasDistinctive(distinctiveParts(title || ""))) return street ? "photos" : "address";
  if (street && (named || base)) return "photos";
  if (!shopHasNums || !googleHasNums) {
    if (branchOk && (named || base) && close && holds) return "photos";
    if (!(named || base)) return "name";
    return "address";
  }
  if (branchOk && base && close && holds) return "photos";
  if (!street) return "address";
  if (!(named || base)) return "name";
  return "address";
}

function llFromHref(href) {
  const at = String(href || "").match(/@(-?\d+\.\d+),(-?\d+\.\d+),(\d+(?:\.\d+)?)z/);
  if (at && +at[3] >= 15) return { lat: +at[1], lng: +at[2] };
  const d = String(href || "").match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (d) return { lat: +d[1], lng: +d[2] };
  return null;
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
    ["大番", "大阪府大阪市北区曽根崎新地1-5-4", "焼肉 大番別館 - Google マップ", "住所: 日本、〒530-0002 大阪府大阪市北区曾根崎新地１丁目５−９", "address", { lat: 34.6970, lng: 135.4980 }, { lat: 34.6971, lng: 135.4981 }],
    ["空 鶴橋総本店", "大阪府大阪市天王寺区下味原町1-10", "鶴橋ホルモン - Google マップ", "住所: 日本、〒543-0025 大阪府大阪市天王寺区下味原町１−１０", "name", { lat: 34.6640, lng: 135.5280 }, { lat: 34.6641, lng: 135.5281 }],
    ["芳汕", "京都府京都市西京区嵐山中尾下町27-4-1", "手打ち蕎麦 芳汕 - Google マップ", "住所: 日本、〒616-0004 京都府京都市西京区嵐山中尾下町２７−４", "photos", { lat: 35.010445, lng: 135.679123 }, { lat: 35.01060, lng: 135.67920 }],
    ["芳汕", "京都府京都市西京区嵐山中尾下町27-4-1", "手打ち蕎麦 芳汕 - Google マップ", "住所: 日本、〒616-0004 京都府京都市西京区嵐山中尾下町２７−４", "address", { lat: 35.010445, lng: 135.679123 }, { lat: 35.01400, lng: 135.679123 }],
    ["空 鶴橋総本店", "大阪府大阪市天王寺区下味原町1-10", "空 鶴橋支店 - Google マップ", "住所: 日本、〒543-0025 大阪府大阪市天王寺区下味原町２−３", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["無鉄砲 大阪店", "大阪府大阪市浪速区戎本町1-5-21", "無鉄砲 大阪支店 - Google マップ", "住所: 日本、〒556-0013 大阪府大阪市浪速区戎本町２−１", "address", { lat: 34.65900, lng: 135.50500 }, { lat: 34.659216, lng: 135.50500 }],
    ["空 鶴橋総本店", "大阪府大阪市天王寺区下味原町1-10", "空 鶴橋支店 - Google マップ", "住所: 日本、〒543-0025 大阪府大阪市天王寺区下味原町１−１０", "photos"],
    ["芳汕", "京都府京都市西京区嵐山中尾下町", "手打ち蕎麦 芳汕 - Google マップ", "住所: 日本、〒616-0004 京都府京都市西京区嵐山中尾下町", "address", { lat: 35.010445, lng: 135.679123 }, { lat: 35.014792, lng: 135.679123 }],
    ["芳汕", "京都府京都市西京区嵐山中尾下町", "手打ち蕎麦 芳汕 - Google マップ", "住所: 日本、〒616-0004 京都府京都市西京区嵐山中尾下町", "address", { lat: 35.010445, lng: 135.679123 }, null],
    ["芳汕", "京都府京都市西京区嵐山中尾下町", "手打ち蕎麦 芳汕 - Google マップ", "住所: 日本、〒616-0004 京都府京都市西京区嵐山中尾下町", "photos", { lat: 35.010445, lng: 135.679123 }, { lat: 35.01060, lng: 135.67920 }],
    ["アラビヤコーヒー", "大阪府大阪市中央区難波1-6-7", "Coffee - Google マップ", "住所: 日本、〒542-0076 大阪府大阪市中央区難波２−３", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Arabiya Coffee"]],
    ["天婦羅処 京林泉", "京都府京都市下京区烏丸通塩小路下ル東塩小路町901", "Tempura - Google マップ", "住所: 日本、〒600-8216 京都府京都市下京区東塩小路町５", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Tempura-dokoro Kyorinsen"]],
    ["嵐山よしむら", "京都府京都市右京区嵯峨天龍寺芒ノ馬場町3", "Arashiyama - Google マップ", "住所: 日本、〒616-8385 京都府京都市右京区嵯峨天龍寺芒ノ馬場町５", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Arashiyama Yoshimura"]],
    ["櫻バー", "京都府京都市東山区大和大路通五条上ル山崎町376", "Sakura - Google マップ", "住所: 日本、〒605-0811 京都府京都市東山区山崎町３８０", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Sakura Bar"]],
    ["アラビカ京都 嵐山", "京都府京都市右京区嵯峨天龍寺芒ノ馬場町3-47", "% ARABICA Kyoto Arashiyama - Google マップ", "住所: 日本、〒616-8385 京都府京都市右京区嵯峨天龍寺芒ノ馬場町３−４７", "photos", null, null, ["% Arabica Kyoto Arashiyama"]],
    ["ELEPHANT FACTORY COFFEE", "京都府京都市中京区堀川通1-2-3", "Coffee - Google マップ", "住所: 日本、〒604-0000 京都府京都市中京区堀川通２−３", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["ELEPHANT FACTORY COFFEE", "京都府京都市中京区堀川通1-2-3", "Factory Coffee - Google マップ", "住所: 日本、〒604-0000 京都府京都市中京区堀川通２−３", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["出汁と米 MUKU ARASHIYAMA", "京都府京都市右京区嵯峨天龍寺芒ノ馬場町3-25", "Arashiyama - Google マップ", "住所: 日本、〒616-8385 京都府京都市右京区嵯峨天龍寺芒ノ馬場町５", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["梅田 釜たけうどん", "大阪府大阪市北区梅田1-5-21", "うどん - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区梅田２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["き田たけうどん", "大阪府大阪市北区梅田1-5-21", "うどん - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区梅田２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["日の出うどん", "京都府京都市下京区五条通1-5-21", "うどん - Google マップ", "住所: 日本、〒600-0000 京都府京都市下京区五条通２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["ゼンカフェ", "京都府京都市東山区大和大路1-5-21", "カフェ - Google マップ", "住所: 日本、〒605-0000 京都府京都市東山区大和大路２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["ELEPHANT FACTORY COFFEE", "京都府京都市中京区堀川通1-2-3", "Coffee - Google マップ", "住所: 日本、〒604-0000 京都府京都市中京区堀川通１−２−３", "photos"],
    ["大阪たこ焼き", "大阪府大阪市中央区道頓堀1-5-21", "たこ焼き - Google マップ", "住所: 日本、〒542-0071 大阪府大阪市中央区道頓堀２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["難波たこ焼き", "大阪府大阪市中央区難波1-5-21", "たこ焼き - Google マップ", "住所: 日本、〒542-0076 大阪府大阪市中央区難波２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["くくるたこ焼き", "大阪府大阪市中央区難波1-5-21", "たこ焼き - Google マップ", "住所: 日本、〒542-0076 大阪府大阪市中央区難波２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["とんかつ 康四郎", "大阪府大阪市中央区西心斎橋1-5-21", "とんかつ - Google マップ", "住所: 日本、〒542-0086 大阪府大阪市中央区西心斎橋２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["とんかつ KATSU華", "大阪府大阪市中央区北浜1-5-21", "とんかつ - Google マップ", "住所: 日本、〒541-0041 大阪府大阪市中央区北浜２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["とんかつ みな斗", "大阪府大阪市浪速区日本橋1-5-21", "とんかつ - Google マップ", "住所: 日本、〒556-0005 大阪府大阪市浪速区日本橋２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["とんかつ ふじ井", "大阪府大阪市旭区千林1-5-21", "とんかつ - Google マップ", "住所: 日本、〒535-0012 大阪府大阪市旭区千林２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["とんかつ マンジェ", "大阪府八尾市1-5-21", "とんかつ - Google マップ", "住所: 日本、〒581-0000 大阪府八尾市２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["大阪餃子", "大阪府大阪市中央区難波1-5-21", "餃子 - Google マップ", "住所: 日本、〒542-0076 大阪府大阪市中央区難波２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["京都餃子", "京都府京都市下京区四条通1-5-21", "餃子 - Google マップ", "住所: 日本、〒600-0000 京都府京都市下京区四条通２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["梅田餃子", "大阪府大阪市北区梅田1-5-21", "餃子 - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区梅田２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["京都おでん", "京都府京都市下京区四条通1-5-21", "おでん - Google マップ", "住所: 日本、〒600-0000 京都府京都市下京区四条通２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["大阪おでん", "大阪府大阪市中央区難波1-5-21", "おでん - Google マップ", "住所: 日本、〒542-0076 大阪府大阪市中央区難波２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["梅田おでん", "大阪府大阪市北区梅田1-5-21", "おでん - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区梅田２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["京都天丼", "京都府京都市下京区四条通1-5-21", "天丼 - Google マップ", "住所: 日本、〒600-0000 京都府京都市下京区四条通２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["梅田パフェ", "大阪府大阪市北区梅田1-5-21", "パフェ - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区梅田２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["焼鳥 京都橘", "京都府京都市中京区橘町1-5-21", "焼鳥 京都橘 - Google マップ", "住所: 日本、〒604-0000 京都府京都市中京区橘町２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["焼き鳥 龍", "兵庫県西宮市門戸荘1-5-21", "焼き鳥 龍 - Google マップ", "住所: 日本、〒662-0000 兵庫県西宮市門戸荘２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["祇園鮨 琢", "京都府京都市東山区清本町1-5-21", "祇園鮨 琢 - Google マップ", "住所: 日本、〒605-0000 京都府京都市東山区清本町２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["食堂 燈", "大阪府大阪市北区曽根崎新地1-5-21", "食堂 燈 - Google マップ", "住所: 日本、〒530-0002 大阪府大阪市北区曽根崎新地２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["Ramen 辻", "大阪府大阪市中央区鎗屋町1-5-21", "Ramen 辻 - Google マップ", "住所: 日本、〒540-0000 大阪府大阪市中央区鎗屋町２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["ラ・ベ", "大阪府大阪市北区梅田1-5-21", "ラ・ベ - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区梅田２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["美々卯 本店", "大阪府大阪市中央区平野町1-5-21", "美々卯 本店 - Google マップ", "住所: 日本、〒541-0000 大阪府大阪市中央区平野町２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["SÉN", "奈良県吉野郡天川村1-5-21", "SÉN - Google マップ", "住所: 日本、〒638-0000 奈良県吉野郡天川村２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["SÉN", "奈良県吉野郡天川村1-5-21", "SEN - Google マップ", "住所: 日本、〒638-0000 奈良県吉野郡天川村２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["丹", "京都府京都市東山区五軒町1-5-21", "丹 - Google マップ", "住所: 日本、〒605-0000 京都府京都市東山区五軒町２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["玄", "奈良県奈良市福智院町1-5-21", "玄 - Google マップ", "住所: 日本、〒630-0000 奈良県奈良市福智院町２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["丹", "京都府京都市東山区五軒町1-5-21", "丹波屋 - Google マップ", "住所: 日本、〒605-0000 京都府京都市東山区五軒町２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["玄", "奈良県奈良市福智院町1-5-21", "玄米 - Google マップ", "住所: 日本、〒630-0000 奈良県奈良市福智院町２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["おがわ", "大阪府大阪市北区1-5-21", "おかわ - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["ごはん", "大阪府大阪市北区1-5-21", "こはん - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["ラ・ベ", "大阪府大阪市北区梅田1-5-21", "ラヘ - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区梅田２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["友野", "大阪府大阪市北区1-5-21", "TOMONO - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Ono"]],
    ["杦", "京都府京都市下京区1-5-21", "Sento - Google マップ", "住所: 日本、〒600-0000 京都府京都市下京区２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Sen"]],
    ["杦", "京都府京都市下京区1-5-21", "Sento - Google マップ", "住所: 日本、〒600-0000 京都府京都市下京区２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["SEN"]],
    ["丹", "京都府京都市東山区1-5-21", "Tango - Google マップ", "住所: 日本、〒605-0000 京都府京都市東山区２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Tan"]],
    ["玄", "奈良県奈良市1-5-21", "General - Google マップ", "住所: 日本、〒630-0000 奈良県奈良市２−１", "address", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Gen"]],
    ["おがわ", "大阪府大阪市北区1-5-21", "おがわ - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["ごはん", "大阪府大阪市北区1-5-21", "ごはん - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }],
    ["友野", "大阪府大阪市北区1-5-21", "Ono - Google マップ", "住所: 日本、〒530-0001 大阪府大阪市北区２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Ono"]],
    ["杦", "京都府京都市下京区1-5-21", "Sen - Google マップ", "住所: 日本、〒600-0000 京都府京都市下京区２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Sen"]],
    ["丹", "京都府京都市東山区1-5-21", "Tan - Google マップ", "住所: 日本、〒605-0000 京都府京都市東山区２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Tan"]],
    ["玄", "奈良県奈良市1-5-21", "Gen - Google マップ", "住所: 日本、〒630-0000 奈良県奈良市２−１", "photos", { lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 }, ["Gen"]],
  ];
  let bad = 0;
  for (const [name, addr, title, gaddr, want, shopLL, googleLL, extras] of cases) {
    const got = decide(name, addr, title, gaddr, shopLL, googleLL, extras);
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
  const ext = orderPhotos([{ url: "m", score: 0.1, exterior: true }, { url: "n", score: 0.05 }]);
  if (ext.map((r) => r.url).join(",") !== "m" || ext.lead !== "exterior") {
    bad++;
    console.error("FAIL exterior", ext.map((r) => r.url).join(","), ext.lead);
  }
  const rikuro = { name_ja: "りくろーおじさんの店 なんば本店", name_en: "Rikuro Ojisan no Mise Namba Honten" };
  const maru = { name_ja: "丸福珈琲店 千日前本店", name_en: "Marufuku Coffee Sennichimae Honten" };
  if (captionProblem("KAHVE 180 TL", maru) !== "foreign-currency") {
    bad++;
    console.error("FAIL tl");
  }
  if (captionProblem("Momo With Cream Cheese", rikuro) !== "other-brand") {
    bad++;
    console.error("FAIL momo");
  }
  if (captionProblem("チーズケーキ りくろー", rikuro) !== "") {
    bad++;
    console.error("FAIL rikuro food");
  }
  if (captionProblem("丸福珈琲店", maru) !== "") {
    bad++;
    console.error("FAIL marufuku sign");
  }
  if (captionProblem("¥1,490", { name_ja: "NEXT□", name_en: "NEXT Shikaku" }) !== "") {
    bad++;
    console.error("FAIL yen");
  }
  if (captionProblem("Mais oO he 2 gee ae", rikuro) !== "") {
    bad++;
    console.error("FAIL ocr noise");
  }
  if (captionProblem("an £ be", rikuro) !== "" || captionProblem("£4", rikuro) !== "" || captionProblem("OXFORD", rikuro) !== "" || captionProblem("GEREEM Maen", rikuro) !== "") {
    bad++;
    console.error("FAIL symbol noise");
  }
  const shiten = metersBetween({ lat: 34.66400, lng: 135.52800 }, { lat: 34.664153, lng: 135.52800 });
  const shiten2 = metersBetween({ lat: 34.65900, lng: 135.50500 }, { lat: 34.659216, lng: 135.50500 });
  const far = metersBetween({ lat: 35.010445, lng: 135.679123 }, { lat: 35.014792, lng: 135.679123 });
  if (shiten < 16 || shiten > 18 || shiten2 < 23 || shiten2 > 25 || far < 470 || far > 500) {
    bad++;
    console.error("FAIL distances", shiten, shiten2, far);
  }
  if (kanaToRomaji("フクナガ901") !== "fukunaga901") {
    bad++;
    console.error("FAIL romaji", kanaToRomaji("フクナガ901"));
  }
  const arabica = decide(
    "アラビカ京都 嵐山", "京都府京都市右京区嵯峨天龍寺芒ノ馬場町3-47",
    "% ARABICA Kyoto Arashiyama - Google マップ",
    "住所: 日本、〒616-8385 京都府京都市右京区嵯峨天龍寺芒ノ馬場町３−４７",
    null, null, ["% Arabica Kyoto Arashiyama"],
  );
  const fuku = decide(
    "フクナガ901", "京都府京都市下京区烏丸通塩小路下る東塩小路町901",
    "FUKUNAGA901 - Google マップ",
    "住所: 日本、〒600-8216 京都府京都市下京区東塩小路町９０１番地",
    null, null, ["Fukunaga 901"],
  );
  const sen = decide(
    "杦", "京都府京都市下京区五条通柳馬場上ル塩竈町379",
    "杦-SEN- - Google マップ",
    "住所: 日本、〒600-8103 京都府京都市下京区柳馬場上ル塩竈町３７９",
    null, null, ["Sen"],
  );
  const morita = decide(
    "モリタ屋 JR京都伊勢丹店", "京都府京都市下京区烏丸通塩小路下る東塩小路町901",
    "モリタ屋 伊勢丹 JR京都店 11F - Google マップ",
    "住所: 日本、〒600-8711 京都府京都市下京区東塩小路町９０１",
    null, null,
  );
  const arabicaFar = decide(
    "アラビカ京都 嵐山", "京都府京都市右京区嵯峨天龍寺芒ノ馬場町3-47",
    "% ARABICA Kyoto Arashiyama - Google マップ",
    "住所: 日本、〒616-8385 京都府京都市右京区嵯峨天龍寺芒ノ馬場町９９",
    { lat: 35.010445, lng: 135.679123 }, { lat: 35.014792, lng: 135.679123 },
    ["% Arabica Kyoto Arashiyama"],
  );
  if (arabica !== "photos" || fuku !== "photos" || sen !== "photos" || morita !== "photos" || arabicaFar !== "address") {
    bad++;
    console.error("FAIL alias", arabica, fuku, sen, morita, arabicaFar);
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

// 첫 장은 음식. 음식이 없으면, 간판·노렌에서 가게 이름이 읽힌 외관 한 장만.
function orderPhotos(rows) {
  const foods = rows.filter((r) => r.score >= MIN_FOOD).sort((a, b) => b.score - a.score);
  const fronts = rows.filter((r) => r.exterior && r.score < MIN_FOOD);
  if (!foods.length) {
    const out = fronts.slice(0, 1);
    out.lead = out.length ? "exterior" : "";
    return out;
  }
  const used = new Set(foods.map((r) => r.url || r.path));
  const one = fronts.find((r) => !used.has(r.url || r.path)) || rows.find((r) => !used.has(r.url || r.path) && r.score < MIN_FOOD);
  const out = foods.concat(one ? [one] : []).slice(0, 3);
  out.lead = "food";
  return out;
}

function scoreFiles(paths) {
  if (!paths.length) return [];
  const py = `
import json, sys
sys.path.insert(0, ${JSON.stringify(path.join(root, "scripts"))})
from PIL import Image
from google_photos import food_score
paths = json.loads(sys.stdin.read())
print(json.dumps([food_score(Image.open(p)) for p in paths]))
`;
  const run = spawnSync("python3", ["-c", py], { input: JSON.stringify(paths), encoding: "utf8" });
  if (run.status !== 0) return paths.map(() => -1);
  try {
    const nums = JSON.parse(run.stdout.trim().split("\n").pop());
    return paths.map((_, i) => Number.isFinite(+nums[i]) ? +nums[i] : -1);
  } catch {
    return paths.map(() => -1);
  }
}

const GENERIC_SIGN = new Set(["京都", "大阪", "神戸", "奈良", "本店", "支店", "食堂", "料理", "ラーメン", "カフェ"]);

function signMatches(name, text) {
  const blob = norm(text).replace(/\s+/g, "");
  if (!blob) return false;
  const bits = (norm(name).match(/[\u3040-\u30ff\u4e00-\u9fff]{2,}/g) || []).filter((b) => !GENERIC_SIGN.has(b) && !/^(総本店|本店|支店|本舗)$/.test(b));
  return bits.some((b) => {
    if (b.length <= 3) return blob.includes(b);
    for (let i = 0; i <= b.length - 3; i++) {
      const slice = b.slice(i, i + 3);
      if (!GENERIC_SIGN.has(slice) && blob.includes(slice)) return true;
    }
    return false;
  });
}

function readSign(file) {
  const run = spawnSync("tesseract", [file, "stdout", "-l", "jpn+eng", "--psm", "6"], { encoding: "utf8" });
  if (run.status !== 0) return "";
  return run.stdout || "";
}

const FOOD_WORDS = new Set("coffee cafe cake cheese ramen sushi pork beef matcha tea cream sauce menu lunch dinner osaka kyoto kobe nara japan inshot iphone pasta bread rice soup noodle egg milk sugar cheesecake sandwich with from and the this that have here there photo image best very good fresh original special limited single side set".split(" "));

// 다른 나라 돈, 다른 가게 이름, 다른 언어 안내가 보이면 그 장은 버린다.
// 글자 인식이 흘린 짧은 영어 조각은 브랜드로 보지 않는다.
function captionProblem(text, place) {
  const raw = String(text || "");
  if (/\d[\d.,]*\s*(?:TL|TRY|EUR|USD|THB|SGD|MYR|KRW|GBP|AUD|CAD|CNY|NTD|INR)\b/i.test(raw)) return "foreign-currency";
  if (/\b(?:TL|TRY|EUR|USD|THB|SGD|MYR|KRW|GBP)\s*\d/i.test(raw)) return "foreign-currency";
  if (/\d{2,}[\d.,]*\s*[€₩£฿₹]|[€₩£฿₹]\s*\d{2,}/.test(raw)) return "foreign-currency";
  if (/[ğüşöçıĞÜŞÖÇİ]|[\u0600-\u06FF]|[\u0E00-\u0E7F]|[\u0400-\u04FF]/.test(raw)) return "other-language";
  const shopEn = norm(place && place.name_en || "").toLowerCase();
  const shopJa = norm(place && place.name_ja || "");
  const blob = norm(raw).replace(/\s+/g, "");
  const shopInPhoto = !!(shopJa && signMatches(shopJa, raw));
  if (!shopInPhoto) {
    for (const line of raw.split(/\n/)) {
      const trimmed = line.trim();
      const junk = (trimmed.match(/[^A-Za-z0-9\s.,'"!?:-]/g) || []).length;
      const letters = (trimmed.match(/[A-Za-z]/g) || []).length;
      if (letters < 8 || junk / trimmed.length > 0.05) continue;
      const words = line.match(/\b[A-Za-z]{4,16}\b/g) || [];
      const real = words.filter((w) => FOOD_WORDS.has(w.toLowerCase()) || shopEn.includes(w.toLowerCase()));
      const brand = words.find((w) => /^[A-Z]/.test(w) && !FOOD_WORDS.has(w.toLowerCase()) && !shopEn.includes(w.toLowerCase()));
      if (brand && real.length >= 1) return "other-brand";
    }
  }
  const hits = blob.match(/[\u4e00-\u9fff]{2,8}(?:店|館|亭|庵|家|屋)/g) || [];
  for (const h of hits) {
    if (shopJa.includes(h)) continue;
    if (place && nameForPlace(place.name_ja || "", h)) continue;
    return "other-shop";
  }
  return "";
}

function searchQueries(place) {
  const addr = place.address_ja || "";
  const area = (addr.match(/^.+?[市区町村]/) || [""])[0];
  const name = (place.name_ja || "").trim();
  const bare = name.replace(/\s*(総本店|本店|支店|本舗)$/g, "").trim();
  const en = (place.name_en || "").trim();
  const qs = [`${name} ${addr}`, `${name} ${area}`];
  if (en && latinKey(en) !== latinKey(name)) qs.push(`${en} ${area}`);
  const roma = kanaToRomaji(name);
  if (roma && latinKey(roma) !== latinKey(en)) qs.push(`${roma} ${area}`);
  if (bare && bare !== name) qs.push(`${bare} ${area}`);
  if (bare && !/(本店|支店)/.test(name)) qs.push(`${bare} 本店 ${area}`);
  return [...new Set(qs.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 4);
}

async function shot(page, place) {
  let last = { blocked: false, why: "name", title: "", address: "", href: "", photos: [], files: [] };
  for (const q of searchQueries(place)) {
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
    const readPin = () => page.evaluate(() => {
      const html = document.documentElement.innerHTML;
      const m = html.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
      return m ? { lat: +m[1], lng: +m[2] } : null;
    });
    let pin = await readPin();
    if (!pin && first.address) {
      await new Promise((r) => setTimeout(r, 2000));
      first = await readPlace();
      pin = await readPin();
    }
    const blocked = /captcha|異常なトラフィック|アクセスが集中|sorry\/index/i.test(first.title + first.text);
    const onPlace = !!first.address || /\/maps\/place\//.test(first.href);
    const googleLL = onPlace ? (pin || llFromHref(first.href)) : null;
    last = {
      blocked: blocked || status === 429, status, title: first.title, address: first.address, href: first.href,
      glat: googleLL && googleLL.lat, glng: googleLL && googleLL.lng, query: q,
    };
    if (last.blocked) return { ...last, photos: [], files: [] };
    const why = decide(place.name_ja, place.address_ja, first.title, first.address, { lat: place.lat, lng: place.lng }, googleLL, aliasesOf(place));
    last.why = why;
    if (why !== "photos") continue;
    const collectPhotos = () => page.evaluate(() => {
      const html = document.body.innerHTML.replace(/\\\//g, "/");
      const take = (re) => [...html.matchAll(re)].map((m) => m[0].split("=")[0]);
      const cs = take(/https:\/\/lh3\.googleusercontent\.com\/gps-cs[^"'\\\s]+/g);
      const other = take(/https:\/\/lh3\.googleusercontent\.com\/(?:gps-proxy|grass-proxy)\/[^"'\\\s]+/g);
      const imgs = [...document.querySelectorAll("img")].map((img) => img.src || "").filter((src) => /lh3\.googleusercontent\.com\/(?:gps-cs|gps-proxy\/|grass-proxy\/)/.test(src)).map((src) => src.split("=")[0]);
      const csImgs = imgs.filter((src) => src.includes("/gps-cs"));
      const picked = cs.length || csImgs.length ? cs.concat(csImgs) : other.concat(imgs);
      return [...new Set(picked)].slice(0, 8);
    });
    let photoUrls = [];
    for (let attempt = 0; attempt < 3 && photoUrls.filter((u) => u.includes("/gps-cs")).length < 4; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      await page.evaluate(() => {
        const box = document.querySelector('[role="main"]') || document.scrollingElement;
        if (box) box.scrollTop += 700;
      });
      photoUrls = [...new Set(photoUrls.concat(await collectPhotos()))].slice(0, 8);
    }
    if (photoUrls.filter((u) => u.includes("/gps-cs")).length < 3) {
      await page.evaluate(() => {
        const buttons = [...document.querySelectorAll("button")];
        const label = (el) => el.getAttribute("aria-label") || "";
        const btn = buttons.find((el) => label(el).startsWith("写真:")) || buttons.find((el) => label(el).startsWith("写真"));
        if (btn) btn.click();
      });
      for (let attempt = 0; attempt < 3 && photoUrls.length < 3; attempt++) {
        await new Promise((r) => setTimeout(r, 1500));
        await page.evaluate(() => {
          const box = document.querySelector('[role="main"]') || document.scrollingElement;
          if (box) box.scrollTop += 800;
        });
        const more = await collectPhotos();
        photoUrls = [...new Set(photoUrls.concat(more))].slice(0, 8);
      }
    }
    photoUrls = photoUrls.filter((u) => u.includes("/gps-cs"));
    return { ...last, why: photoUrls.length ? "photos" : "no-photo", photos: photoUrls, files: [] };
  }
  return { ...last, photos: [], files: [] };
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
  const got = [];
  let n = 0;
  for (const remote of urls) {
    n += 1;
    const jpg = path.join(tmp, `${n}.jpg`);
    try {
      if (await downloadJpg(remote, jpg)) got.push({ url: remote, path: jpg });
    } catch {
      /* 한 장이 실패해도 다음 장을 본다 */
    }
  }
  const scores = scoreFiles(got.map((row) => row.path));
  const scored = [];
  got.forEach((row, i) => {
    const text = readSign(row.path);
    const problem = captionProblem(text, place);
    if (problem) {
      console.log("skip", place.id, problem);
      return;
    }
    const score = scores[i];
    scored.push({ ...row, score, exterior: score < MIN_FOOD && signMatches(place.name_ja, text) });
  });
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
  files.lead = picked.lead || "";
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
    const card = { files, maps: mapsHref(byId.get(place.id), row) };
    if (row.lead === "exterior") card.lead = "exterior";
    out[place.id] = card;
  }
  const body = "/* 가게별 로컬 사진. 첫 화면 뒤에 불러 온다. lh3 주소는 두지 않는다. */\nwindow.MATZIP_REVIEW = "
    + JSON.stringify(out)
    + ";\n";
  writeFileSync(indexPath, body);
  return Object.keys(out).length;
}

function recheck() {
  const restaurants = JSON.parse(readFileSync(restaurantsPath, "utf8"));
  const byId = new Map(restaurants.map((r) => [r.id, r]));
  const data = loadProgress();
  const drops = [];
  for (const place of restaurants) {
    if (!localFiles(place.id).length) continue;
    const row = data.places[place.id] || {};
    const googleLL = row.glat != null ? { lat: row.glat, lng: row.glng } : null;
    const why = decide(place.name_ja, place.address_ja, row.title || "", row.address || "", { lat: place.lat, lng: place.lng }, googleLL, aliasesOf(place));
    const dist = Math.round(metersBetween({ lat: place.lat, lng: place.lng }, googleLL));
    if (row.source === "official-site") {
      console.log("official", place.id, why, dist);
      continue;
    }
    if (why !== "photos") {
      drops.push(place.id);
      console.log("drop", place.id, why, dist, (row.title || "").slice(0, 60));
    }
  }
  console.log("would drop", drops.length, drops.join(","));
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
    const why = decide(
      place.name_ja, place.address_ja, row.title || "", row.address || "",
      { lat: place.lat, lng: place.lng },
      row.glat != null ? { lat: row.glat, lng: row.glng } : null,
      aliasesOf(place),
    );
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

async function commonsUrls(place) {
  const name = place.name_ja || "";
  if (name.length < 2) return [];
  const q = new URLSearchParams({
    action: "query", format: "json", list: "search", srnamespace: "6", srlimit: "3",
    srsearch: `"${name}"`,
  });
  try {
    const resp = await fetch("https://commons.wikimedia.org/w/api.php?" + q, {
      headers: { "User-Agent": "matzip-photos/1.0 (personal restaurant map)" },
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    const titles = ((data.query || {}).search || []).map((h) => h.title);
    const found = [];
    for (const title of titles) {
      const iq = new URLSearchParams({
        action: "query", format: "json", titles: title, prop: "imageinfo",
        iiprop: "url|extmetadata|mime", iiurlwidth: "800",
      });
      const info = await fetch("https://commons.wikimedia.org/w/api.php?" + iq, {
        headers: { "User-Agent": "matzip-photos/1.0 (personal restaurant map)" },
      });
      if (!info.ok) continue;
      const body = await info.json();
      const page = Object.values((body.query || {}).pages || {})[0] || {};
      const row = (page.imageinfo || [])[0];
      if (!row || !String(row.mime || "").startsWith("image/")) continue;
      const meta = row.extmetadata || {};
      const license = ((meta.LicenseShortName || {}).value || "");
      if (!/^(CC0|CC BY|CC BY-SA|Public domain|PD)/i.test(license)) continue;
      const blob = [meta.ImageDescription, meta.ObjectName].map((x) => ((x || {}).value || "").replace(/<[^>]+>/g, " ")).join(" ");
      if (!blob.includes(name)) continue;
      if (row.thumburl) found.push(row.thumburl);
    }
    return found;
  } catch {
    return [];
  }
}

async function fallbackUrls(place) {
  const found = [];
  for (const pageUrl of officialPages(place)) {
    try {
      const resp = await fetch(pageUrl, { headers: { "User-Agent": "Mozilla/5.0" }, redirect: "follow" });
      if (!resp.ok) continue;
      const html = await resp.text();
      const title = (html.match(/<title[^>]*>([^<]+)/i) || [])[1] || "";
      if (!nearName(place.name_ja, title) && !html.includes(place.name_ja) && !aliasMatch(title, aliasesOf(place), place.name_ja)) continue;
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
  if (!found.length) found.push(...await commonsUrls(place));
  return [...new Set(found)].slice(0, 4);
}

function parseArgs(argv) {
  const out = { selfTest: false, ids: null, limit: Infinity, listRetry: false, audit: false, index: false, scan: false, recheck: false, empty: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--self-test") out.selfTest = true;
    else if (a === "--list-retry") out.listRetry = true;
    else if (a === "--audit") out.audit = true;
    else if (a === "--index") out.index = true;
    else if (a === "--scan") out.scan = true;
    else if (a === "--recheck") out.recheck = true;
    else if (a === "--empty") out.empty = true;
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
  if (args.recheck) {
    recheck();
    return;
  }
  if (args.audit) {
    audit();
    return;
  }
  if (args.scan) {
    const restaurants = JSON.parse(readFileSync(restaurantsPath, "utf8"));
    let n = 0;
    for (const place of restaurants) {
      for (const file of localFiles(place.id)) {
        const text = readSign(path.join(root, file));
        const problem = captionProblem(text, place);
        if (!problem) continue;
        n += 1;
        console.log(problem, file, text.replace(/\s+/g, " ").trim().slice(0, 80));
      }
    }
    console.log("flagged", n);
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
      if (decide(place.name_ja, place.address_ja, prev.title || "", prev.address, { lat: place.lat, lng: place.lng }, prev.glat != null ? { lat: prev.glat, lng: prev.glng } : null, aliasesOf(place)) === "photos" && !localFiles(place.id).length) ids.push(place.id);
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
    if (args.empty) return !localFiles(r.id).length;
    if (!args.ids && localFiles(r.id).length) return false;
    if (!args.ids && prev && Object.prototype.hasOwnProperty.call(prev, "glat")) return false;
    return true;
  });
  const p1 = new Set("kyoto-009 kyoto-010 kyoto-045 kyoto-046 kyoto-047 kyoto-152 kyoto-034 kyoto-056 kyoto-057 kyoto-058 kyoto-059 kyoto-139 kyoto-165 osaka-029 osaka-030 osaka-037 osaka-114 osaka-042".split(" "));
  const p2 = new Set("kyoto-048 kyoto-049 kyoto-166 kyoto-169 kyoto-171 kyoto-168 kyoto-174 kyoto-170 kyoto-120 kyoto-124 kyoto-035 kyoto-179 kyoto-182 kyoto-185 kyoto-187 kyoto-189 kyoto-190 osaka-291 osaka-278 osaka-280 osaka-281 osaka-022 osaka-094 osaka-283 osaka-025 osaka-026 osaka-027 osaka-028 osaka-031 osaka-032 osaka-033 osaka-034 osaka-035 osaka-036 osaka-095 osaka-115 osaka-248 osaka-249 osaka-250 osaka-275 osaka-282 osaka-290 osaka-279 osaka-288 osaka-289 osaka-284 osaka-285 osaka-041 osaka-044 osaka-100 osaka-251 osaka-252 osaka-253 osaka-255 osaka-277 osaka-286 osaka-287".split(" "));
  const foci = [[34.988735, 135.759003], [34.66573, 135.497574], [35.0037, 135.7758], [34.66616, 135.50027], [34.6851, 135.843], [35.01287, 135.67776]];
  const rank = (r) => {
    if (p1.has(r.id)) return 0;
    if (p2.has(r.id)) return 1;
    if (r.legend_level === 3) return 2;
    const near = foci.some(([lat, lng]) => metersBetween({ lat: r.lat, lng: r.lng }, { lat, lng }) <= 800);
    return near ? 3 : 4;
  };
  todo.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  console.log("todo", Math.min(todo.length, args.limit), "of", todo.length);
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: false,
    protocolTimeout: 30000,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--lang=ja", "--window-size=1400,1000"],
  });
  const pages = [];
  for (let i = 0; i < 2; i++) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1400, height: 1000 });
    pages.push(page);
  }
  let blockedRun = 0;
  let googleOff = false;
  let done = 0;
  let next = 0;
  let writing = Promise.resolve();
  const note = (place, result, files, fromOfficial) => {
    writing = writing.then(() => {
      data.places[place.id] = {
        id: place.id,
        region: place.region,
        name_ja: place.name_ja,
        source: fromOfficial ? "official-site" : (files.length ? "local-webp" : "google-public"),
        files,
        lead: files.lead || "",
        photo_urls: "stripped",
        ok: files.length > 0,
        why: files.length ? (fromOfficial ? "official" : (result.blocked ? "blocked" : "photos")) : (result.blocked ? "blocked" : (result.photos && result.photos.length ? "no-food" : result.why)),
        title: result.title || "",
        address: result.address || "",
        href: result.href || "",
        glat: result.glat ?? null,
        glng: result.glng ?? null,
      };
      if (result.blocked) data.blocked = "google-public";
      saveProgress(data);
      done += 1;
      console.log(done, place.id, data.places[place.id].why, (result.photos || []).length, files.length, files.lead || "", result.title || "");
    });
    return writing;
  };
  try {
    await Promise.all(pages.map(async (page) => {
      for (;;) {
        if (done >= args.limit || googleOff && done >= args.limit) break;
        const i = next++;
        if (i >= todo.length || done >= args.limit) return;
        const place = todo[i];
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
          if (blockedRun >= 2) googleOff = true;
          const extra = await fallbackUrls(place);
          const files = extra.length ? await pack(place, extra) : [];
          await note(place, result, files, files.length > 0);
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
        await note(place, result, files, fromOfficial);
        await new Promise((r) => setTimeout(r, 800));
      }
    }));
    await writing;
  } finally {
    await browser.close();
  }
  console.log("indexed", writeIndex(data, restaurants));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
