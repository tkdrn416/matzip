/* 여행 일정(trip.html) 데이터 검사. 브라우저 없이 돈다.
   data/itinerary.js 가 상세계획(data/trip_plan.js)·식사 칸(TripLib.MEAL_SLOTS)·맛집 DB·관광 사진과 맞는지 본다. */
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");

const box = {};
box.window = box;
["data/our_hotels.js", "data/trip_plan.js", "data/itinerary.js", "assets/trip-lib.js", "data/plan_photos.js", "data/restaurants.js"]
  .forEach((f) => vm.runInNewContext(fs.readFileSync(f, "utf8"), box));
const IT = box.MATZIP_ITINERARY;
const PLAN = box.MATZIP_TRIP_PLAN;
const T = box.TripLib;
const PHOTOS = box.MATZIP_PLAN_PHOTOS;
const BY = new Map(box.MATZIP.restaurants.map((r) => [r.id, r]));
const HOTELS = new Set(box.MATZIP_OUR_HOTELS.map((h) => h.id));
const mins = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const MODES = new Set(["walk", "train", "metro", "bus", "boat", "air", "taxi"]);
const KINDS = new Set(["air", "station", "hotel", "sight", "walk", "shop", "meal", "boat", "task"]);

// 같은 묶음에 같은 키를 두 번 쓰면 앞의 것이 조용히 사라진다(유람선 결항 안내가 그렇게 빠져 있었다)
function dupKeys(src) {
  const out = [], stack = [];
  const re = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|[{}[\]]|([A-Za-z_$][\w$]*)\s*:/g;
  for (let m; (m = re.exec(src));) {
    if (m[0] === "{" || m[0] === "[") stack.push(new Set());
    else if (m[0] === "}" || m[0] === "]") stack.pop();
    else if (m[1] && stack.length) {
      const top = stack[stack.length - 1];
      if (top.has(m[1])) out.push(`${m[1]} (${src.slice(0, m.index).split("\n").length}번째 줄)`);
      top.add(m[1]);
    }
  }
  return out;
}
assert.deepStrictEqual(dupKeys('({a:1, b:{a:2}, a:3})').length, 1);
["data/itinerary.js", "data/our_hotels.js"].forEach((f) => assert.deepStrictEqual(dupKeys(fs.readFileSync(f, "utf8")), [], f + "에 겹친 키"));
// 급할 때 전화: 번호 모양이 맞고, 묵는 호텔마다 전화가 있다
IT.sos.forEach((x) => assert.match(x.tel, /^(11[09]|0\d{1,3}-\d{4}-\d{4}|0\d-\d{4}-\d{4})$/, x.n));
box.MATZIP_OUR_HOTELS.forEach((h) => assert.match(h.tel || "", /^0\d{1,2}-\d{3,4}-\d{4}$/, h.id + " 전화"));

// 날짜는 상세계획과 같다
assert.deepStrictEqual([...IT.days.map((d) => d.d)], [...PLAN.days.map((d) => d.d)]);
assert.strictEqual(IT.start, IT.days[0].d);
assert.strictEqual(IT.end, IT.days[IT.days.length - 1].d);

let stops = 0, opts = 0;
const mealSlots = new Set(), snacks = new Set();
IT.days.forEach((day) => {
  const where = (s) => `${day.d} ${s.t} ${s.n}`;
  assert.ok(PHOTOS[day.hero], day.d + " hero");
  assert.ok(/^#[0-9a-f]{6}$/i.test(day.tone), day.d + " tone");
  assert.ok(day.sleep === null || HOTELS.has(day.sleep), day.d + " sleep");
  assert.ok(day.title && day.route && day.highlights.length >= 2, day.d);
  const areas = new Set(day.stops.filter((s) => s.lat).map((s) => s.a));
  assert.ok(day.view === "all" || areas.has(day.view), day.d + " view " + day.view);
  let last = 0;
  day.stops.forEach((s, i) => {
    stops++;
    assert.ok(TIME.test(s.t), where(s));
    assert.ok(KINDS.has(s.k), where(s) + " kind " + s.k);
    assert.ok(mins(s.t) >= last, where(s) + " 시간 순서");
    last = mins(s.t);
    if (s.e) { assert.ok(TIME.test(s.e) && mins(s.e) > mins(s.t), where(s) + " 끝"); }
    if (s.lat != null) {
      assert.ok(s.lat > 34.3 && s.lat < 35.2 && s.lng > 135.1 && s.lng < 135.9, where(s) + " 좌표");
      assert.ok(s.a && areas.has(s.a), where(s) + " 구역");
    }
    (s.ph || []).forEach((k) => assert.ok(PHOTOS[k], where(s) + " 사진 " + k));
    if (s.go) {
      assert.ok(MODES.has(s.go.m), where(s) + " 이동 " + s.go.m);
      assert.ok(s.go.txt, where(s));
      if (s.go.t) assert.ok(TIME.test(s.go.t) && mins(s.go.t) <= mins(s.t), where(s) + " 출발");
      // 길찾기 버튼이 실제로 그려지도록: 앞 일정과 이 일정 모두 일본어 이름이 있어야 한다
      if (s.go.dir !== false) assert.ok(i > 0 && day.stops[i - 1].ja && s.ja, where(s) + " 길찾기 이름");
    }
    if (s.eat) {
      assert.ok(!s.meal && s.lat != null && mins(s.eat.at) >= mins(s.t) && mins(s.eat.at) <= mins(s.e || s.t), where(s) + " 먼저 먹기");
      s.eat.opts.forEach((o) => {
        const r = BY.get(o.id);
        assert.ok(r && r.name_ko === o.n, o.id);
        assert.ok(T.walkMin(T.dist(s, r)) <= 10, o.n + " 도보");
        assert.notStrictEqual(T.dayStatus(r, day.d, mins(s.eat.at)).s, "x", o.n + " 휴무");
      });
    }
    if (s.snack) {
      const at = mins(s.snack.at), next = day.stops[i + 1], list = s.snack.opts || [], extra = s.snack.extra || [];
      assert.ok((!s.meal || at < mins(s.meal.at)) && s.lat != null && at >= mins(s.t) && at < mins(s.e || (next && next.t) || "24:00"), where(s) + " 간식 시각");
      assert.ok(list.length + extra.length && list.length + extra.length <= 4, where(s) + " 간식 수");
      extra.forEach((x) => assert.ok(x.n && x.w && /[\u3040-\u30ff\u4e00-\u9fffA-Z]/.test(x.ja || ""), where(s) + " 간식 " + x.n));
      list.forEach((o) => {
        const r = BY.get(o.id);
        assert.ok(r && r.name_ko === o.n && o.w, o.id + " 이름");
        assert.ok(T.walkMin(T.dist(s, r)) <= 10, `${where(s)} ${o.n} 도보 ${T.walkMin(T.dist(s, r))}분`);
        assert.notStrictEqual(T.openChip(r, day.d, at).c, "x", `${where(s)} ${o.n} 휴무`);
        assert.ok(!snacks.has(o.id), o.n + " 간식 두 번"); snacks.add(o.id);
        assert.ok(!day.stops.some((x) => T.stopOpts(x).some((y) => y.id === o.id)), o.n + " 같은 날 끼니 후보와 겹침");
      });
    }
    if (s.meal && s.meal.kind !== "breakfast") {
      const why = T.AVOID[day.d + "|" + s.meal.kind] || {};
      assert.deepStrictEqual(Object.keys(why).sort(), [...(s.meal.avoidIds || [])].sort(), "trip-lib AVOID 와 다름 " + day.d + " " + s.n);
      const listed = [...new Set([...(s.meal.opts || []), ...(s.meal.extra || [])].map((o) => o.id).filter(Boolean))].sort();
      assert.deepStrictEqual([...(T.PLANNED[day.d + "|" + s.meal.kind] || [])].sort(), listed, "trip-lib PLANNED 와 다름 " + day.d + " " + s.n);
      const spot = T.spotAt(day.d, +s.meal.at.slice(0, 2) * 60 + +s.meal.at.slice(3));
      assert.ok(spot && T.dist(spot, s) < 1200, "trip-lib SPOTS 가 일정과 멀다 " + day.d + " " + s.n);
    }
    ((s.meal && s.meal.avoidIds) || []).forEach((id) => {
      assert.ok(BY.get(id), where(s) + " 피할 곳 " + id);
      assert.ok(!(s.meal.opts || []).some((o) => o.id === id), where(s) + " 피하라면서 후보에 넣음 " + id);
    });
    if (s.meal) {
      const m = s.meal;
      assert.ok(["breakfast", "lunch", "dinner"].includes(m.kind), where(s));
      assert.ok(TIME.test(m.at) && mins(m.at) >= mins(s.t) && mins(m.at) <= mins(s.e || s.t), where(s) + " 식사 시각");
      assert.ok(s.lat != null, where(s) + " 식사 기준 위치");
      if (m.kind !== "breakfast") {
        // 맛집 지도·상세계획의 식사 칸 시각과 같아야 고른 가게가 이 카드에 붙는다
        const slot = T.slotOn(day.d, m.kind);
        assert.ok(slot, where(s) + " 식사 칸");
        assert.strictEqual(slot.time, m.at, where(s) + " 식사 칸 시각");
        mealSlots.add(T.slotKey(slot));
      }
      (m.opts || []).forEach((o) => {
        opts++;
        const r = BY.get(o.id);
        assert.ok(r, where(s) + " " + o.id);
        assert.strictEqual(o.n, r.name_ko, o.id + " 이름");
        const walk = T.walkMin(T.dist(s, r));
        assert.ok(walk <= 15, `${where(s)} ${r.name_ko} 도보 ${walk}분`);
        assert.notStrictEqual(T.dayStatus(r, day.d, mins(m.at)).s, "x", `${where(s)} ${r.name_ko} 휴무`);
      });
      assert.ok((m.opts || []).length + (m.extra || []).length >= 1, where(s) + " 후보");
    }
  });
  (day.links || []).forEach(([t, u]) => assert.ok(t && /^https:\/\//.test(u), day.d + " 링크 " + t));
});

// 점심·저녁 칸은 귀국편 시각인 12/31 저녁 말고 모두 일정에 있다
const want = T.MEAL_SLOTS.filter((s) => s.date >= IT.start && s.date <= IT.end && !(s.date === "2026-12-31" && s.meal === "dinner")).map((s) => T.slotKey(s));
assert.deepStrictEqual([...mealSlots].sort(), [...want].sort()); // vm 안 배열이라 펼쳐서 비교

// 상세계획 타임라인의 시각은 일정 페이지에도 있다(일정 하나만 고치고 다른 쪽을 잊지 않도록)
IT.days.forEach((day, i) => {
  const have = new Set();
  day.stops.forEach((s) => {
    have.add(s.t); if (s.e) have.add(s.e); if (s.go && s.go.t) have.add(s.go.t); if (s.go) (s.go.txt.match(/\d\d:\d\d/g) || []).forEach((t) => have.add(t));
    (String(s.book || "").match(/\d\d:\d\d/g) || []).forEach((t) => have.add(t));
  });
  PLAN.days[i].items.filter((it) => it.t).forEach((it) => assert.ok(have.has(it.t), `${day.d} ${it.t} 상세계획에만 있음`));
});

// 예약 완료는 상세계획 준비 체크와 같다
const doneChecks = PLAN.checks.filter((c) => c.done);
const rides = IT.booked.filter((b) => !/인천/.test(b.n));
assert.strictEqual(rides.length, doneChecks.length);
// 체크 상태는 순서 번호로 폰에 저장된다. 중간에 넣거나 빼면 이미 한 체크가 다른 항목으로 밀리니, 새 항목은 맨 뒤에만 붙인다
const CHECK_ORDER = ["하루카", "사가노 9호", "가이유칸", "라피트", "터미널", "교토 호텔", "모리타야", "토롯코 왕복 QR", "다이젠", "지하철 1일권", "루쿠아", "12/31에 여는지", "면세품", "택시 앱 GO", "일기예보", "현금 준비", "예비 택시 앱", "입국 QR", "보조배터리", "숙박세", "타코우메"];
CHECK_ORDER.forEach((w, i) => assert.ok(PLAN.checks[i] && PLAN.checks[i].t.includes(w), `준비 체크 ${i}번 순서가 바뀜: ${w}`));
rides.forEach((b) => assert.ok(doneChecks.some((c) => c.t.includes(b.n.split(" ")[0])), b.n));

// 일본어 한마디: 있는 일정에만 붙고, 보여 줄 글과 뜻이 있다
const at = new Set(IT.days.flatMap((d) => d.stops.map((s) => d.d + "|" + s.t)));
Object.keys(IT.say.at).forEach((k) => assert.ok(at.has(k), "일본어 한마디가 붙을 일정 없음 " + k));
Object.values(IT.say.at).concat(IT.say.all.map((g) => g.items)).flat().forEach((p) => assert.ok(p.ja && p.ko && /[\u3040-\u30ff\u4e00-\u9fff]/.test(p.ja), "일본어 한마디 " + p.ko));

// 날씨: 실시간 예보가 없을 때 보여 줄 출처·팁
assert.ok(IT.weather.src && IT.weather.tip && IT.weather.links.length, "weather");

// 공개 페이지: 항공편명·개인 노트 주소를 넣지 않는다
const src = fs.readFileSync("data/itinerary.js", "utf8") + fs.readFileSync("assets/trip.js", "utf8") + fs.readFileSync("trip.html", "utf8");
assert.ok(!/\b(RS|BX)\s?\d{3}\b/.test(src), "항공편명");
assert.ok(!/chatgpt\.site/.test(src), "개인 노트 주소");

// 오프라인: 일정 페이지 파일을 앱 셸에 담는다
const sw = fs.readFileSync("sw.js", "utf8");
["./trip.html", "./trip.webmanifest", "./assets/trip.css", "./assets/trip.js", "./data/itinerary.js"].forEach((f) => assert.ok(sw.includes(`"${f}"`), "sw " + f));
JSON.parse(fs.readFileSync("trip.webmanifest", "utf8"));
// 링크 미리보기 그림이 있고 주소가 맞다
const og = (fs.readFileSync("trip.html", "utf8").match(/og:image" content="https:\/\/tkdrn416\.github\.io\/matzip\/([^"]+)"/) || [])[1];
assert.ok(og && fs.existsSync(og), "og:image " + og);
// 모든 페이지 하단 탭에 여행 일정이 있다
["index.html", "near.html", "plan.html", "list.html", "hotels.html", "trip.html"].forEach((f) => assert.ok(fs.readFileSync(f, "utf8").includes('href="trip.html" class="gn-trip"'), f));

{ // 아침·먼저 먹을 곳·간식 후보도 trip-lib 과 같아야 자리 가점과 📌 이 붙는다
  const all = IT.days.flatMap((d) => d.stops), uniq = (xs) => [...new Set(xs.map((o) => o.id).filter(Boolean))].sort();
  const of = (k) => all.filter((s) => s.meal && s.meal.kind === k).flatMap((s) => [...(s.meal.opts || []), ...(s.meal.extra || [])]);
  assert.deepStrictEqual([...T.PLANNED_LIGHT.breakfast].sort(), uniq(of("breakfast")), "PLANNED_LIGHT 아침");
  assert.deepStrictEqual([...T.PLANNED_LIGHT.eat].sort(), uniq(all.flatMap((s) => (s.eat || {}).opts || [])), "PLANNED_LIGHT eat");
  assert.deepStrictEqual([...T.PLANNED_LIGHT.snack].sort(), uniq(all.flatMap((s) => [...((s.snack || {}).opts || []), ...((s.snack || {}).extra || [])])), "PLANNED_LIGHT 간식");
}
console.log(`itinerary ok ${IT.days.length} days ${stops} stops ${opts} options ${snacks.size} snacks ${mealSlots.size} meal slots`);
