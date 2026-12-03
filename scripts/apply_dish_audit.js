#!/usr/bin/env node
/* data/fixes/dish-audit.json 을 마스터에 반영하고 파생 파일을 다시 만든다.
   가게 JSON 전체는 다시 쓰지 않고, 고친 id 의 객체만 바꾼다.
   #23 위에 리베이스한 뒤 `node scripts/apply_dish_audit.js` 로 같은 패치를 다시 적용한다.

   node scripts/apply_dish_audit.js           적용 + build.py --offline
   node scripts/apply_dish_audit.js --check   패치 형식만 검사
   node scripts/apply_dish_audit.js --no-build 마스터만 반영
*/
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const AUDIT = path.join(ROOT, "data", "fixes", "dish-audit.json");
const MASTER = path.join(ROOT, "data", "restaurants.json");
const OVERRIDES = path.join(ROOT, "data", "dish_overrides.json");

const CATS = new Set([
  "라멘", "스시·해산물", "오코노미야키", "타코야키", "쿠시카츠", "야키니쿠·호르몬", "와규·스테이크",
  "우동·소바", "튀김·돈카츠·규카츠", "카레", "경양식·오므라이스", "일식·카이세키", "프렌치·이노베이티브",
  "장어", "야키토리·닭요리", "이자카야·다치노미", "중화·교자", "두부·쇼진요리", "화과자·디저트",
  "카페·킷사텐", "베이커리", "시장·길거리음식", "기타",
]);
const SET_KEYS = new Set(["category", "signature", "dish", "dish_ja", "dish_confidence", "price_level", "price_note", "why", "serves"]);
const ALIGN_KEYS = new Set(["signature", "why", "serves"]);
const STATUS = {
  correct: "correct", fix: "fix",
  unverified: "unverified", "can't verify": "unverified", cant_verify: "unverified",
  // 장르만 맞거나 메뉴에서 음식이 확인되지 않은 행. 마스터는 고치지 않는다.
  genre_only: "genre_only", unconfirmed: "unconfirmed",
};

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function formatBlock(obj) {
  return "  " + JSON.stringify(obj, null, 2).split("\n").map((line, i) => (i ? "  " + line : line)).join("\n");
}

function findBlock(text, id) {
  const needle = `\n    "id": "${id}"`;
  const at = text.indexOf(needle);
  if (at < 0) fail("마스터에 없는 id " + id);
  const startNl = text.lastIndexOf("\n  {", at);
  if (startNl < 0) fail("객체 시작을 못 찾음 " + id);
  const start = startNl + 1;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === "\"") inStr = false;
      continue;
    }
    if (c === "\"") inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return { start, end: i + 1 };
    }
  }
  fail("객체가 닫히지 않음 " + id);
}

function loadAudit() {
  if (!fs.existsSync(AUDIT)) fail("패치 없음 " + AUDIT);
  const audit = JSON.parse(fs.readFileSync(AUDIT, "utf8"));
  if (!audit || typeof audit.places !== "object" || Array.isArray(audit.places)) fail("places 가 객체가 아님");
  return audit;
}

function checkSet(id, set, allowed) {
  if (!set || typeof set !== "object" || Array.isArray(set) || !Object.keys(set).length) fail(id + ": set 이 비었음");
  for (const [k, v] of Object.entries(set)) {
    if (!allowed.has(k)) fail(id + ": 허용되지 않은 칸 " + k);
    if (k === "category" && !CATS.has(v)) fail(id + ": category " + v);
    if (k === "price_level" && !(v === 1 || v === 2 || v === 3 || v === 4)) fail(id + ": price_level " + v);
    if (k === "dish_confidence" && !["high", "medium", "low"].includes(v)) fail(id + ": dish_confidence " + v);
    if (k !== "price_level" && v != null && typeof v !== "string") fail(id + ": " + k + " 는 문자열");
  }
}

function checkRow(id, row, known) {
  if (!known.has(id)) fail("알 수 없는 id " + id);
  if (!row || typeof row !== "object") fail(id + ": 항목이 객체가 아님");
  const status = STATUS[row.status];
  if (!status) fail(id + ": status 는 correct / fix / unverified / genre_only / unconfirmed");
  const note = String(row.note || "");
  if ((status === "unverified" || status === "genre_only" || status === "unconfirmed") && !note.includes("확인 필요")) {
    fail(id + ": 확인 필요 표시가 없음");
  }
  if (status === "fix") {
    if (!/^https:\/\//.test(String(row.source || ""))) fail(id + ": fix 에는 https 출처가 필요");
    checkSet(id, row.set, SET_KEYS);
  } else if (row.set && Object.keys(row.set).length) {
    // 확인 필요는 음식 이름을 확정하지 않는다. 서로 다른 문장만 맞출 수 있다.
    if (status === "correct") fail(id + ": correct 에는 set 을 넣지 않음");
    checkSet(id, row.set, ALIGN_KEYS);
  }
  if (row.source && !/^https:\/\//.test(String(row.source))) fail(id + ": source 는 https");
  return status;
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const noBuild = process.argv.includes("--no-build");
  const audit = loadAudit();
  const items = JSON.parse(fs.readFileSync(MASTER, "utf8"));
  const known = new Set(items.map((r) => r.id));
  const seen = new Set();
  const counts = { correct: 0, fix: 0, unverified: 0, genre_only: 0, unconfirmed: 0 };
  for (const [id, row] of Object.entries(audit.places)) {
    if (seen.has(id)) fail("중복 id " + id);
    seen.add(id);
    counts[checkRow(id, row, known)]++;
  }
  const missing = [...known].filter((id) => !seen.has(id));
  console.log(`audit ${seen.size}/${known.size} · correct ${counts.correct} · fix ${counts.fix} · genre_only ${counts.genre_only} · unconfirmed ${counts.unconfirmed} · unverified ${counts.unverified}`);
  if (missing.length) console.log("마스터에만 있고 패치에 없음 " + missing.length + "곳 (예: " + missing.slice(0, 8).join(", ") + ")");
  if (checkOnly) return;

  const byId = new Map(items.map((r) => [r.id, r]));
  let text = fs.readFileSync(MASTER, "utf8");
  const overrides = JSON.parse(fs.readFileSync(OVERRIDES, "utf8"));
  overrides.places = overrides.places || {};
  let overrideDirty = false;
  const fixes = [];
  function writeRow(id, r) {
    const block = findBlock(text, id);
    const next = formatBlock(r);
    if (text.slice(block.start, block.end) !== next) {
      text = text.slice(0, block.start) + next + text.slice(block.end);
      fixes.push(id);
    }
  }
  for (const [id, row] of Object.entries(audit.places)) {
    const kind = STATUS[row.status];
    const r = byId.get(id);
    if (kind === "unverified" || kind === "genre_only" || kind === "unconfirmed") {
      const beforeDish = r.dish;
      if (row.set) {
        for (const [k, v] of Object.entries(row.set)) {
          if (v == null) delete r[k];
          else r[k] = v;
        }
      }
      if (r.dish !== beforeDish) fail(id + ": 확인 필요가 음식 이름을 바꿈");
      r.dish_confidence = "low";
      r.dish_unverified = true;
      writeRow(id, r);
      continue;
    }
    if (r.dish_unverified) {
      delete r.dish_unverified;
      writeRow(id, r);
    }
    if (kind !== "fix") continue;
    const set = row.set;
    for (const [k, v] of Object.entries(set)) {
      if (v == null) delete r[k];
      else r[k] = v;
    }
    if (set.dish || set.dish_ja || set.signature) {
      r.dish_locked = true;
      if (!r.dish_confidence) r.dish_confidence = set.dish_confidence || "high";
    }
    r.dish_source = row.source;
    delete r.dish_unverified;
    const block = findBlock(text, id);
    const next = formatBlock(r);
    if (text.slice(block.start, block.end) !== next) {
      text = text.slice(0, block.start) + next + text.slice(block.end);
      fixes.push(id);
    }
    if (overrides.places[id]) {
      const o = overrides.places[id];
      if (set.dish) o.dish = set.dish;
      if ("dish_ja" in set) {
        if (set.dish_ja) o.dish_ja = set.dish_ja;
        else delete o.dish_ja;
      }
      if (set.dish_confidence) o.dish_confidence = set.dish_confidence;
      else if (set.dish) o.dish_confidence = o.dish_confidence || "high";
      if ("serves" in set) {
        if (set.serves) o.serves = set.serves;
        else delete o.serves;
      }
      overrideDirty = true;
    }
  }
  JSON.parse(text);
  fs.writeFileSync(MASTER, text.endsWith("\n") ? text : text + "\n");
  if (overrideDirty) fs.writeFileSync(OVERRIDES, JSON.stringify(overrides, null, 2) + "\n");
  console.log("master updated", fixes.length);
  if (noBuild) return;
  const run = spawnSync("python3", ["scripts/build.py", "--offline"], { cwd: ROOT, stdio: "inherit" });
  if (run.status !== 0) fail("build.py 실패");
}

main();
