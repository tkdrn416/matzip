/* restaurants.js 에서 가게 카드에 필요한 칸만 data/place/<id>.js 로 나눈다.
   지도 전체 목록은 그대로 두고, #kyoto-059 같은 링크가 2MB를 기다리지 않게 한다.
   시간·휴무·메뉴는 원본 값을 그대로 복사한다. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const sandbox = {};
sandbox.window = sandbox;
vm.runInNewContext(fs.readFileSync(path.join("assets", "trip-lib.js"), "utf8"), sandbox);
vm.runInNewContext(fs.readFileSync(path.join("data", "restaurants.js"), "utf8"), sandbox);
const list = (sandbox.MATZIP && sandbox.MATZIP.restaurants) || [];
const glance = sandbox.TripLib && sandbox.TripLib.glance;
const KEYS = ["id", "name_ko", "name_ja", "category", "area", "region", "dish", "dish_ja", "hours_week", "closed", "hours_note", "notice", "lo_week", "closed_rule", "reservation", "booking_type", "phone", "lat", "lng", "price_level", "open_1228_lunch"];
const dir = path.join("data", "place");
fs.mkdirSync(dir, { recursive: true });
const keep = new Set();
list.forEach((r) => {
  if (!r || !/^[a-z]+-\d+$/.test(r.id)) throw new Error("bad id " + (r && r.id));
  const o = {};
  KEYS.forEach((k) => { if (r[k] != null && r[k] !== "") o[k] = r[k]; });
  const g = glance ? glance(r) : { gloss: "", yen: "" };
  if (g.gloss) o.gloss = g.gloss;
  if (g.yen) o.price_note = g.yen;
  const file = path.join(dir, r.id + ".js");
  fs.writeFileSync(file, "window.MATZIP_CARD=" + JSON.stringify(o) + ";\n");
  keep.add(r.id + ".js");
});
fs.readdirSync(dir).forEach((name) => { if (!keep.has(name)) fs.unlinkSync(path.join(dir, name)); });
console.log("places", keep.size);
