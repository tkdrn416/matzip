/* 마스터와 파생 파일이 같은 가게·같은 가격을 가리키는지.
   build.py --offline 다음에 돌린다. 어긋나면 종료 코드 1. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const sandbox = {};
sandbox.window = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(root, "assets/trip-lib.js"), "utf8"), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(root, "data/restaurants.js"), "utf8"), sandbox);
const master = JSON.parse(fs.readFileSync(path.join(root, "data/restaurants.json"), "utf8"));
const js = (sandbox.MATZIP && sandbox.MATZIP.restaurants) || [];
assert.strictEqual(js.length, master.length, "restaurants.js count");
const byJs = new Map(js.map((r) => [r.id, r]));
for (const r of master) {
  const o = byJs.get(r.id);
  assert.ok(o, "missing in js " + r.id);
  assert.strictEqual(o.price_note || "", r.price_note || "", "price " + r.id);
  assert.strictEqual(o.dish || "", r.dish || "", "dish " + r.id);
}
const csv = fs.readFileSync(path.join(root, "data/restaurants.csv"), "utf8").trim().split("\n");
assert.strictEqual(csv.length - 1, master.length, "csv rows");
const geo = JSON.parse(fs.readFileSync(path.join(root, "data/restaurants.geojson"), "utf8"));
assert.strictEqual(geo.features.length, master.length, "geojson");
let cards = 0;
for (const r of master) {
  const file = path.join(root, "data/place", r.id + ".js");
  assert.ok(fs.existsSync(file), "place " + r.id);
  const card = {};
  card.window = card;
  vm.runInNewContext(fs.readFileSync(file, "utf8"), card);
  const yen = sandbox.TripLib.glance(r).yen;
  assert.strictEqual(card.MATZIP_CARD.price_note || "", yen || "", "place price " + r.id);
  cards += 1;
}
const reviewPath = path.join(root, "data/review_photos.js");
if (fs.existsSync(reviewPath)) {
  const box = {};
  box.window = box;
  vm.runInNewContext(fs.readFileSync(reviewPath, "utf8"), box);
  const listed = box.MATZIP_REVIEW || {};
  for (const [id, row] of Object.entries(listed)) {
    for (const rel of row.files || []) {
      assert.ok(fs.existsSync(path.join(root, rel)), "missing photo " + rel);
    }
  }
  const dir = path.join(root, "data/review-photos");
  if (fs.existsSync(dir)) {
    for (const id of fs.readdirSync(dir)) {
      const files = fs.readdirSync(path.join(dir, id)).filter((n) => /^\d+\.webp$/.test(n));
      if (!files.length) continue;
      assert.ok(listed[id], "unindexed " + id);
      assert.strictEqual((listed[id].files || []).length, files.length, "count " + id);
    }
  }
}
console.log("derived ok", master.length, "cards", cards);
