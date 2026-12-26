/* 여행 날짜 영업·전화 문장·다음 끼니. 브라우저의 assets/trip-lib.js 를 그대로 불러 검사한다. */
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const window = {};
vm.runInNewContext(fs.readFileSync("assets/trip-lib.js", "utf8"), { window, console, URLSearchParams });
const T = window.TripLib;

const tueOff = {
  hours_week: { sun: [["11:00", "21:00"]], mon: [["11:00", "21:00"]], tue: [], wed: [["11:00", "21:00"]], thu: [["11:00", "21:00"]], fri: [["11:00", "21:00"]], sat: [["11:00", "21:00"]] },
  reservation: "가능", booking_type: "현장방문", phone: "06-0000-0000", price_level: 2,
  wait: { level: 2 }, dish: "규카츠", dish_ja: "牛カツ",
};
const yearEnd = { hours_week: { sun: [["17:00", "23:00"]], mon: [["17:00", "23:00"]], tue: [["17:00", "23:00"]], wed: [["17:00", "23:00"]], thu: [["17:00", "23:00"]], fri: [["17:00", "23:00"]], sat: [["17:00", "23:00"]] }, closed: "연말연시 휴무", phone: "06-1111-1111", reservation: "가능", booking_type: "전화예약만" };
const must = { hours_week: tueOff.hours_week, reservation: "필수", phone: "06-2222-2222", booking_type: "전화예약만", dish: "오마카세 스시", dish_ja: "おまかせ" };
const closedRange = { hours_week: yearEnd.hours_week, closed: "12/31~1/3 휴무", phone: "06-3333-3333", reservation: "가능" };
const noPhone = { hours_week: yearEnd.hours_week, reservation: "필수", booking_type: "앱예약" };

const marks = T.tripMarks(tueOff);
assert.strictEqual(marks.map((m) => m.day).join(","), "27,28,29,30,31");
assert.strictEqual(marks.find((m) => m.date === "2026-12-29").kind, "closed");
assert.strictEqual(marks.find((m) => m.date === "2026-12-27").kind, "open");
assert.strictEqual(T.tripMarks(yearEnd).find((m) => m.date === "2026-12-29").kind, "check");
assert.strictEqual(T.tripMarks(yearEnd).find((m) => m.date === "2026-12-27").kind, "open");
assert.strictEqual(T.tripMarks(closedRange).find((m) => m.date === "2026-12-31").kind, "closed");

assert.strictEqual(T.pointLine(tueOff), "규카츠 / 牛カツ");
assert.strictEqual(T.pointLine({ dish: "시오소바 (塩そば)", dish_ja: "塩そば" }), "시오소바 (塩そば)");
assert.strictEqual(T.pointLine({ dish: "라멘" }), "라멘");

assert.strictEqual(T.callTargets([tueOff, yearEnd, must, noPhone]).length, 2);
assert.ok(T.callSentence(must, 2).includes("19時、2名"));
assert.ok(T.callSentence(yearEnd, 3).includes("3名"));
assert.ok(T.callSentence(yearEnd, 2).includes("営業していますか"));
assert.strictEqual(T.factsLine(tueOff), "휴무 화");

assert.strictEqual(T.nextMeal({ date: "2026-11-30", min: 12 * 60 }).hotel, "kyoto");
assert.strictEqual(T.nextMeal({ date: "2026-11-30", min: 12 * 60 }).label, "12/27 점심");
assert.strictEqual(T.nextMeal({ date: "2026-12-27", min: 13 * 60 }).label, "12/27 저녁");
assert.strictEqual(T.nextMeal({ date: "2026-12-28", min: 15 * 60 }).label, "12/28 저녁");
assert.strictEqual(T.nextMeal({ date: "2026-12-31", min: 20 * 60 }).label, "12/31 저녁");
assert.ok(T.CLOCK.some((c) => c[2] === "12/27 저녁"));
assert.ok(T.CLOCK.some((c) => c[2] === "12/31 저녁"));

assert.strictEqual(T.openingCue(tueOff, "2026-12-27", 10 * 60), "영업 시작에 도착 · 11:00");
assert.strictEqual(T.openingCue(tueOff, "2026-12-27", 19 * 60), "");
assert.strictEqual(T.openingCue(tueOff, "2026-12-27"), "");
assert.strictEqual(T.openingCue(must, "2026-12-27", 10 * 60), "");
assert.strictEqual(T.openingCue({ ...tueOff, wait: { level: 0 } }, "2026-12-27", 10 * 60), "");

const short = { hours_week: { sun: [["11:00", "22:00"]], mon: [], tue: [["11:00", "22:00"]], wed: [["11:00", "22:00"]], thu: [["11:00", "22:00"]], fri: [["11:00", "22:00"]], sat: [["11:00", "22:00"]] }, closed: "월요일, 1/1", hours_note: "12/28(월) 임시영업 11:00-22:00, 12/29~31 단축 11:00-18:00, 1/1 휴무, 1/2~3 11:00-18:00" };
assert.strictEqual(T.dayStatus(short, "2026-12-29").s, "o");
assert.ok(T.dayStatus(short, "2026-12-29").t.includes("11:00~18:00"));
assert.strictEqual(T.dayStatus(short, "2026-12-31", 19 * 60).s, "x");
assert.strictEqual(T.dayStatus(short, "2026-12-28").s, "o");
assert.strictEqual(T.dayStatus(short, "2027-01-01").s, "x");
const bare = { hours_week: yearEnd.hours_week, closed: "12/31~1/3" };
assert.strictEqual(T.dayStatus(bare, "2026-12-31").s, "x");
assert.strictEqual(T.dayStatus(bare, "2026-12-30").s, "o");
const stays = { hours_week: yearEnd.hours_week, hours_note: "무휴, 연말연시도 영업" };
assert.strictEqual(T.dayStatus(stays, "2026-12-29").s, "o");
assert.strictEqual(T.dayStatus(yearEnd, "2026-12-29").s, "w");
assert.strictEqual(T.dayStatus(yearEnd, "2026-12-29").t, "연말 휴무일 수도");
// 연말(12/29~)에 연다는 근거가 있을 때만 확인된 영업(u 없음), 아니면 '평소 시간'(u)
{
  const wk = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((k) => [k, [["11:00", "22:00"]]]));
  const u = (x, d) => { const st = T.dayStatus(Object.assign({ hours_week: wk }, x), d); return st.s + (st.u ? "?" : ""); };
  assert.strictEqual(u({}, "2026-12-28"), "o");
  assert.strictEqual(u({}, "2026-12-29"), "o?");
  assert.strictEqual(u({ closed: "연중무휴" }, "2026-12-30"), "o?");
  assert.strictEqual(u({ closed: "1/1만 휴무" }, "2026-12-31"), "o");
  assert.strictEqual(u({ closed: "부정기(1월 1일 휴무)" }, "2026-12-31"), "o?");
  assert.strictEqual(u({ closed: "12/31~1/3" }, "2026-12-30"), "o");
  assert.strictEqual(u({ closed: "12/31~1/3" }, "2026-12-31"), "x");
  assert.strictEqual(u({ notice: "연말 영업 정보 없음 (12/27–12/31 공지를 찾지 못함)" }, "2026-12-29"), "o?");
  assert.strictEqual(u({ notice: "12/30(수)은 정기휴무" }, "2026-12-31"), "o?");
  assert.strictEqual(u({ notice: "12/31(목)까지 영업" }, "2026-12-29"), "o");
  // openNow: 연말 특별 시간, 그리고 휴무일 새벽에도 전날 밤 영업이 이어지는 곳
  const sp = { hours_week: wk, hours_note: "12/31 단축 영업 11:00~18:00" };
  assert.strictEqual(T.openNow(sp, "2026-12-31", 17 * 60).t, "곧 마감 · 18:00");
  assert.strictEqual(T.openNow(sp, "2026-12-31", 19 * 60).s, "closed");
  const late = { hours_week: Object.assign({}, wk, { mon: [["18:00", "26:00"]], tue: [] }) };
  assert.strictEqual(T.openNow(late, "2026-12-29", 60).s, "open");
  assert.strictEqual(T.openNow(late, "2026-12-29", 180).s, "closed");
}

const lunchOnly = { hours_week: { sun: [["11:00", "15:00"]], mon: [["11:00", "15:00"]], tue: [["11:00", "15:00"]], wed: [["11:00", "15:00"]], thu: [["11:00", "15:00"]], fri: [["11:00", "15:00"]], sat: [["11:00", "15:00"]] } };
assert.strictEqual(T.tripMarks(lunchOnly, 19 * 60).every((m) => m.kind === "closed"), true);
assert.strictEqual(T.tripMarks(lunchOnly).find((m) => m.date === "2026-12-27").kind, "open");
assert.strictEqual(T.tripMarks(tueOff).find((m) => m.date === "2026-12-29").name, "12/29 휴무");

const breakfast = { hours_week: { sun: [["07:30", "14:00"]], mon: [["07:30", "14:00"]], tue: [["07:30", "14:00"]], wed: [["07:30", "14:00"]], thu: [["07:30", "14:00"]], fri: [["07:30", "14:00"]], sat: [["07:30", "14:00"]] }, reservation: "필수", phone: "+81-75-525-8500", dish: "모닝", dish_ja: "モーニング" };
assert.ok(!T.callSentence(breakfast, 2).includes("19時"));
assert.ok(T.callSentence(breakfast, 2).includes("7時30分"));
assert.ok(T.callSentence(breakfast, 2).includes("予約"));
assert.strictEqual(T.localPhone("+81-75-525-8500"), "075-525-8500");
assert.strictEqual(T.localPhone("+81-742-27-6868"), "0742-27-6868");
assert.strictEqual(T.localPhone("06-6211-0000"), "06-6211-0000");
assert.strictEqual(T.callSlot(breakfast).meal, "아침");
const noHours = { reservation: "필수", phone: "+81-6-0000-0000", dish: "코스" };
assert.ok(!T.callSentence(noHours, 2).includes("19時"));
assert.strictEqual(T.callSlot(noHours).meal, "시간 확인");

assert.strictEqual(T.pointJa({ dish: "사바 스가타즈시", signature: "사바 스가타즈시 (다시마로 감싼 고등어 봉초밥)", name_ja: "いづう" }), "");
assert.strictEqual(T.pointJa({ dish: "명물 사바 샌드", signature: "명물 사바 샌드(鯖サンド, 고등어 샌드위치)", name_ja: "志津屋" }), "鯖サンド");
assert.strictEqual(T.pointLine({ dish: "파인애플 오코노미야키", dish_ja: "パイナップル入りお好み焼き" }), "파인애플 오코노미야키 / パイナップル入りお好み焼き");

assert.strictEqual(T.callTargets([breakfast, yearEnd, tueOff], { saved: [], near: [], tier: 3 }).length, 0);
assert.strictEqual(T.callTargets([{ ...breakfast, id: "a", legend_level: 3 }, yearEnd], { saved: ["b"], near: [], tier: 3 }).length, 1);

const streets = {};
vm.runInNewContext(fs.readFileSync("data/streets.js", "utf8"), { window: streets });
const S = streets.MATZIP_STREETS;
assert.ok(S.length >= 20 && S.length <= 35, "streets " + S.length);
const need = ["도톤보리", "신사이바시스지", "하나미코지", "시조", "기온", "폰토초", "산조", "나라마치"];
need.forEach((n) => assert.ok(S.some((s) => s.n === n), n));
S.forEach((s) => {
  assert.ok(s.lat > 34.4 && s.lat < 35.8 && s.lng > 135.1 && s.lng < 136.0, s.n);
});

function mem0() {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
}
const choose = T.chooseSlots();
assert.strictEqual(choose.length, 9);
assert.strictEqual(choose[0].label, "12/27 점심");
assert.strictEqual(choose[choose.length - 1].label, "12/31 점심");
assert.ok(!choose.some((s) => s.date === "2026-12-31" && s.meal === "dinner"));
assert.strictEqual(T.CLOCK.length, T.MEAL_SLOTS.length);
assert.ok(T.CLOCK.some((c) => c[2] === "12/28 점심"));

function mem() {
  const m = {};
  return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
}
const store = mem();
assert.strictEqual(T.readMeal(store).kind, "unset");
store.setItem(T.MEAL_LS, "%%%");
assert.strictEqual(T.readMeal(store).kind, "unset");
assert.strictEqual(T.ensureMeal(store, { date: "2026-11-30", min: 12 * 60 }).label, "12/27 점심");
assert.strictEqual(T.nextMeal({ date: "2026-12-28", min: 15 * 60 }).label, "12/28 저녁");
assert.strictEqual(T.ensureMeal(mem(), { date: "2026-12-28", min: 15 * 60 }).label, "12/28 저녁");
const hourStore = mem();
T.writeMeal(hourStore, { date: "2026-11-30", time: "19:00" });
assert.strictEqual(T.readMeal(hourStore).kind, "hour");
assert.strictEqual(T.readMeal(hourStore).slot.time, "19:00");
assert.strictEqual(T.ensureMeal(hourStore, { date: "2026-11-30", min: 20 * 60 }).label, "11/30 저녁 19:00");
assert.strictEqual(T.pickSlot("2026-12-31", "dinner").label, "12/31 점심");
assert.strictEqual(T.pickSlot("2026-12-29", "lunch").label, "12/29 점심");
assert.deepStrictEqual(T.missingUrls(["a", "b", "c"], ["b"]), ["a", "c"]);
assert.ok(T.saveLine(72, 42).includes("72장") && T.saveLine(72, 42).includes("42장 실패") && T.saveLine(72, 42).includes("길은"));
assert.ok(!T.saveLine(114, 0, true).includes("실패"));
assert.ok(T.saveLine(114, 0, false).includes("길은 온라인을 한 번 본 뒤에야 남습니다"));
assert.ok(!T.saveLine(114, 0, true).includes("길은"));
// 12/22 최종 일정: 화요일 점심은 가이유칸·덴포잔, 저녁은 신세카이, 수요일 점심은 오사카역, 일요일 저녁은 가모가와.
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-29", "lunch")).n, "가이유칸·덴포잔");
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-29", "lunch")).region, "osaka");
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-29", "dinner")).n, "신세카이");
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-30", "lunch")).n, "오사카역");
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-27", "dinner")).n, "가모가와·폰토초");
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-27", "lunch")).n, "교토역");
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-28", "lunch")).region, "kyoto");
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-28", "lunch")).n, "토롯코 사가");
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-28", "dinner")).n, "오사카 호텔");
assert.strictEqual(T.slotFocus(T.slotOn("2026-12-31", "lunch")).n, "오사카 호텔");
// 식사 시각은 바뀌어도 저장 이름(key)은 그대로라 이미 고른 가게가 남는다.
assert.strictEqual(T.slotOn("2026-12-28", "lunch").time, "14:00");
assert.strictEqual(T.slotKey(T.slotOn("2026-12-28", "lunch")), "2026-12-28|12:30");
assert.strictEqual(T.slotByKey("2026-12-28|12:30").label, "12/28 점심");
assert.strictEqual(T.slotByKey("2026-12-28|14:00").label, "12/28 점심");
assert.strictEqual(T.slotKey(T.slotOn("2026-12-27", "lunch")), "2026-12-27|12:40");
const oldMeal = mem0();
oldMeal.setItem(T.MEAL_LS, JSON.stringify({ date: "2026-12-29", time: "12:30" }));
assert.strictEqual(T.readMeal(oldMeal).kind, "slot");
assert.strictEqual(T.readMeal(oldMeal).slot.time, "12:45");
const bayLunchPlace = { id: "L", name_ko: "점심집", region: "osaka", lat: 34.6553, lng: 135.4296, legend_level: 2, tabelog_score: 3.5, hours_week: "all:11:00-15:00" };
const dinnerOnly = { id: "D", name_ko: "저녁집", region: "osaka", lat: 34.655, lng: 135.4293, legend_level: 3, tabelog_score: 4.5, hours_week: "all:17:00-22:00" };
const filledLunch = T.fillSlots([dinnerOnly, bayLunchPlace], {}).chosen.find((c) => c.slot.date === "2026-12-29" && c.slot.meal === "lunch");
assert.strictEqual(filledLunch.place.id, "L");
// 난바 호텔 기준 칸(12/28·12/30 저녁, 12/31 점심)이 셋이어도 한 가게는 한 칸에만 들어간다.
const one = { id: "only", name_ko: "하나", region: "osaka", lat: 34.6659, lng: 135.4978, legend_level: 3, tabelog_score: 4, hours_week: "all:10:00-22:00" };
assert.strictEqual(T.fillSlots([one], {}).chosen.filter((c) => c.place.id === "only").length, 1);
const sen = { id: "sen", name_ko: "센", region: "kyoto", lat: 34.99, lng: 135.76, legend_level: 3, tabelog_score: 4.1, hours_week: "all:17:00-22:00", reservation: "필수", why: "7석 남짓한 카운터" };
const walkin = { id: "walkin", name_ko: "야마로쿠", region: "kyoto", lat: 34.989, lng: 135.76, legend_level: 2, tabelog_score: 3.5, hours_week: "all:14:00-22:00", reservation: "불가" };
const kaiseki = { id: "kai", name_ko: "와쿠덴", region: "kyoto", lat: 34.99, lng: 135.76, legend_level: 3, tabelog_score: 4.5, hours_week: "all:11:00-21:00", reservation: "필수" };
const ramen = { id: "ramen1", name_ko: "라멘", region: "kyoto", lat: 34.99, lng: 135.76, legend_level: 2, tabelog_score: 3.6, hours_week: "all:06:00-23:00", reservation: "불가" };
const hotels = [{ id: "kyoto", sections: [{ k: "dinner", items: [{ id: "sen" }, { id: "walkin" }] }, { k: "ramen", items: [{ id: "ramen1" }] }] }];
const listed = T.fillSlots([sen, walkin, kaiseki, ramen], {}, hotels).chosen;
// 12/27 저녁은 가모가와에서 먹는 일정이라 교토역 호텔 목록을 쓰지 않는다.
assert.strictEqual(listed.find((c) => c.slot.date === "2026-12-27" && c.slot.meal === "dinner"), undefined);
assert.strictEqual(listed.find((c) => c.slot.date === "2026-12-28" && c.slot.meal === "lunch"), undefined);
// 난바 호텔 기준 저녁은 호텔 목록에서, 예약 필수·7석 카운터는 건너뛴다.
const at = (r) => ({ ...r, region: "osaka", lat: 34.6662, lng: 135.4985 });
const osakaHotels = [{ id: "osaka", sections: [{ k: "dinner", items: [{ id: "sen" }, { id: "walkin" }] }, { k: "lunch", items: [{ id: "ramen1" }] }] }];
const listedOsaka = T.fillSlots([at(sen), at(walkin), at(kaiseki), at(ramen)], {}, osakaHotels).chosen;
assert.strictEqual(listedOsaka.find((c) => c.slot.date === "2026-12-28" && c.slot.meal === "dinner").place.id, "walkin");
assert.strictEqual(listedOsaka.find((c) => c.slot.date === "2026-12-31" && c.slot.meal === "lunch").place.id, "ramen1");
const daizen = { id: "kyoto-059", name_ko: "다이젠", region: "kyoto", lat: 35.014, lng: 135.683, hours_week: "all:10:00-19:00", reservation: "가능" };
const shigetsu = { id: "kyoto-139", name_ko: "시게츠", region: "kyoto", lat: 35.015, lng: 135.674, hours_week: "all:11:00-14:00", reservation: "가능" };
const boruta = { id: "kyoto-056", name_ko: "보루타", region: "kyoto", lat: 35.019, lng: 135.679, hours_week: "all:12:00-14:00", reservation: "권장" };
const namedFill = T.fillSlots([ramen, daizen, boruta, shigetsu], {}, hotels).chosen.find((c) => c.slot.date === "2026-12-28" && c.slot.meal === "lunch");
assert.strictEqual(namedFill.place.id, "kyoto-059");
const monOff = { sun: [["10:00", "19:00"]], mon: [], tue: [["10:00", "19:00"]], wed: [["10:00", "19:00"]], thu: [["10:00", "19:00"]], fri: [["10:00", "19:00"]], sat: [["10:00", "19:00"]] };
const closedDaizen = { ...daizen, hours_week: monOff };
// 14시 점심이라 시게츠(14시 마감)·보루타(점심 14시까지)는 이름 목록에도 없다. 다음은 사가 토후 이네.
const ina = { id: "kyoto-179", name_ko: "사가 토후 이네", region: "kyoto", lat: 35.0187, lng: 135.6788, hours_week: "all:11:00-19:00", reservation: "가능" };
const nextNamed = T.fillSlots([closedDaizen, shigetsu, boruta, ina, ramen], {}, hotels).chosen.find((c) => c.slot.date === "2026-12-28" && c.slot.meal === "lunch");
assert.strictEqual(nextNamed.place.id, "kyoto-179");
assert.strictEqual(T.fillSlots([closedDaizen, shigetsu, boruta, ramen], {}, hotels).chosen.find((c) => c.slot.date === "2026-12-28" && c.slot.meal === "lunch"), undefined);
const sweet = { id: "kashi", name_ko: "가시야", region: "osaka", category: "화과자·디저트", lat: 34.6552, lng: 135.4297, legend_level: 3, tabelog_score: 4.2, hours_week: "all:10:00-18:00", reservation: "가능", dish: "여름 빙수" };
const mustBay = { id: "accord", name_ko: "코스집", region: "osaka", category: "프렌치·이노베이티브", lat: 34.6556, lng: 135.4299, legend_level: 3, tabelog_score: 4.4, hours_week: "all:11:00-15:00", reservation: "필수" };
const savory = { id: "udon", name_ko: "우동집", region: "osaka", category: "우동·소바", lat: 34.6559, lng: 135.4335, legend_level: 2, tabelog_score: 3.4, hours_week: "all:11:00-16:00", reservation: "불가" };
const farSavory = { id: "far", name_ko: "먼 집", region: "osaka", category: "라멘", lat: 34.6666, lng: 135.4500, legend_level: 3, tabelog_score: 3.9, hours_week: "all:11:00-16:00", reservation: "불가" };
const bayPick = T.fillSlots([sweet, mustBay, savory, farSavory], {}).chosen.find((c) => c.slot.date === "2026-12-29" && c.slot.meal === "lunch");
assert.strictEqual(bayPick.place.id, "udon");
assert.strictEqual(T.sweetShop(sweet), true);
assert.strictEqual(T.sweetShop(savory), false);
const niku = { id: "niku", name_ko: "니쿠쇼", region: "osaka", lat: 34.666, lng: 135.5, legend_level: 3, tabelog_score: 4.5, hours_week: "all:17:00-23:00", reservation: "권장", closed: "연말연시 휴무" };
const fuku = { id: "fuku", name_ko: "후쿠", region: "osaka", lat: 34.667, lng: 135.501, legend_level: 2, tabelog_score: 3.4, hours_week: "all:17:00-23:00", reservation: "가능" };
const yearFill = T.fillSlots([niku, fuku], {}).chosen;
assert.ok(!yearFill.some((c) => c.slot.date === "2026-12-29" && c.place.id === "niku"));
assert.ok(yearFill.some((c) => c.place.id === "fuku"));
const pastMeal = mem();
T.writeMeal(pastMeal, T.slotOn("2026-12-30", "dinner"));
assert.strictEqual(T.activeMeal(pastMeal, { date: "2026-12-31", min: 10 * 60 }).label, "12/31 점심");
assert.strictEqual(T.ensureMeal(pastMeal, { date: "2026-12-31", min: 10 * 60 }).label, "12/31 점심");
assert.strictEqual(T.readMeal(pastMeal).slot.label, "12/31 점심");
const atMinute = mem();
T.writeMeal(atMinute, T.slotOn("2026-12-31", "lunch"));
assert.strictEqual(T.ensureMeal(atMinute, { date: "2026-12-31", min: 11 * 60 + 45 }).label, "12/31 점심");
const afterMinute = mem();
T.writeMeal(afterMinute, T.slotOn("2026-12-31", "lunch"));
// 12/31 점심 시각이 지나면 난바에서 저녁은 없다(14:05 라피트). 저녁 칸 대신 '지금 여는 곳'
assert.strictEqual(T.ensureMeal(afterMinute, { date: "2026-12-31", min: 11 * 60 + 46 }), null);
assert.strictEqual(T.activeMeal(mem(), { date: "2026-12-31", min: 12 * 60 }), null);
assert.strictEqual(T.activeMeal(mem(), { date: "2027-01-01", min: 10 * 60 }), null);
// 날짜가 적힌 특별 시간에 마지막 주문이 있으면 그 시각까지만 '영업 중'
{
  const wk = Object.fromEntries("mon tue wed thu fri sat sun".split(" ").map((d) => [d, [["08:00", "22:00"]]]));
  const r = { hours_week: wk, notice: "12/31 08:00-15:00 영업(입장은 13:30까지). 1/1 휴무" };
  assert.strictEqual(T.openNow(r, "2026-12-31", 13 * 60).t, "곧 주문 마감 · 13:30");
  assert.strictEqual(T.openNow(r, "2026-12-31", 14 * 60).s, "closed");
}
const daizenCard = { id: "kyoto-059", name_ko: "다이젠", lat: 35.014313, lng: 135.683463 };
const kyotoHotel = { lat: 34.988735, lng: 135.759003 };
const araSlot = T.slotOn("2026-12-28", "lunch");
const araCard = T.slotCard(daizenCard, kyotoHotel, araSlot);
assert.strictEqual(araCard.walk, T.walkMin(T.dist(T.slotFocus(araSlot), daizenCard)));
assert.strictEqual(araCard.where, "토롯코 사가");
assert.ok(araCard.walk < T.walkMin(T.dist(kyotoHotel, daizenCard)));
const chikoCard = { id: "osaka-099", name_ko: "치코 멘코보", lat: 34.6559, lng: 135.4335 };
const nambaHotel = { lat: 34.66573, lng: 135.497574 };
const bayLunchSlot = T.slotOn("2026-12-29", "lunch");
const bayCard = T.slotCard(chikoCard, nambaHotel, bayLunchSlot);
assert.strictEqual(bayCard.walk, T.walkMin(T.dist(T.slotFocus(bayLunchSlot), chikoCard)));
assert.strictEqual(bayCard.where, "가이유칸·덴포잔");
assert.ok(bayCard.walk < 15);
const hotelDinnerCard = T.slotCard(chikoCard, nambaHotel, T.slotOn("2026-12-28", "dinner"));
assert.strictEqual(hotelDinnerCard.walk, T.walkMin(T.dist(nambaHotel, chikoCard)));
const keepFuture = mem();
T.writeMeal(keepFuture, T.slotOn("2026-12-28", "lunch"));
assert.strictEqual(T.ensureMeal(keepFuture, { date: "2026-12-27", min: 21 * 60 }).label, "12/28 점심");
const kobeCall = { id: "kobe-1", phone: "078-000-0000", reservation: "필수", legend_level: 3 };
const pickedCall = { id: "kyoto-152", phone: "075-000-0000", reservation: "필수", legend_level: 2 };
assert.strictEqual(Array.from(T.callTargets([kobeCall, pickedCall], { chosen: true, saved: ["kyoto-152"] }), (r) => r.id).join(","), "kyoto-152");
const shared = T.sharePicks({ "2026-12-27|19:00": "kyoto-152", nope: "x", "2026-12-31|19:00": "osaka-1" });
assert.strictEqual(shared["2026-12-27|19:00"], "kyoto-152");
assert.strictEqual(shared.nope, undefined);
assert.strictEqual(shared["2026-12-31|19:00"], undefined);
const shareStore = mem();
T.applySharePicks(shareStore, { p: shared });
assert.strictEqual(T.loadPicks(shareStore)["2026-12-27|19:00"], "kyoto-152");
const lunchRule = T.hereFilter(T.slotOn("2026-12-29", "lunch"), { date: "2026-12-29", min: 11 * 60 + 50 });
assert.strictEqual(lunchRule.open, true);
assert.strictEqual(lunchRule.savory, true);
assert.strictEqual(lunchRule.meters, 1000);
assert.strictEqual(lunchRule.label, "가이유칸·덴포잔");
const gionRule = T.hereFilter(T.slotOn("2026-12-27", "dinner"), { date: "2026-11-30", min: 0 });
assert.strictEqual(gionRule.meters, 1000);
assert.strictEqual(gionRule.label, "가모가와·폰토초");
assert.strictEqual(T.hereFilter(T.slotOn("2026-12-28", "dinner"), { date: "2026-11-30", min: 0 }), null);
assert.strictEqual(T.hereFilter(T.slotOn("2026-12-28", "dinner"), { date: "2026-12-28", min: 18 * 60 }).meters, 1200);
assert.strictEqual(T.hereFilter(T.slotOn("2026-12-28", "lunch"), { date: "2026-11-30", min: 0 }).ids.join(","), "kyoto-059,kyoto-179,kyoto-181,kyoto-180,kyoto-183,kyoto-177,kyoto-178,kyoto-227,kyoto-387,kyoto-386,kyoto-388,kyoto-209,kyoto-407");
assert.strictEqual(T.hereFilter(T.slotOn("2026-12-27", "lunch"), { date: "2026-11-30", min: 0 }).label, "교토역");
assert.ok(!T.hereFilter(T.slotOn("2026-12-27", "lunch"), { date: "2026-11-30", min: 0 }).ids.includes("kyoto-010"));
assert.strictEqual(T.chooseSlots().some((s) => s.date === "2026-12-31" && s.meal === "dinner"), false);
const mealsFirst = [
  { n: "점심집", lat: 34.6852, lng: 135.8432, id: "nara-1", kind: "meal", slot: "2026-12-29|12:30" },
  { n: "니쿠쇼", lat: 34.666, lng: 135.5, id: "osaka-030", kind: "meal", slot: "2026-12-29|19:00" },
  { n: "나라공원(사슴)", lat: 34.6851, lng: 135.843 },
  { n: "도다이지 대불전", lat: 34.689, lng: 135.8398 },
  { n: "가스가 타이샤", lat: 34.68051, lng: 135.84607 },
];
assert.deepStrictEqual(Array.from(T.orderStops(mealsFirst), (s) => s.n), ["나라공원(사슴)", "도다이지 대불전", "점심집", "가스가 타이샤", "니쿠쇼"]);
const tinyStyle = { glyphs: "https://x/{fontstack}/{range}.pbf", sprite: "https://x/s", layers: [{ layout: { "text-font": ["Noto Sans Regular"] } }] };
assert.strictEqual(T.styleExtras(tinyStyle, 1000).streets, true);
assert.ok(T.styleExtras(tinyStyle, 1000).urls.some((u) => u.includes("0-255")));
assert.ok(!T.styleExtras(tinyStyle, 1000).urls.some((u) => u.includes("44032-44287")), "한글은 지도 라이브러리가 기기 글꼴로 그린다");
{ // 넓은 배율부터 담고, 스타일 파일까지 넣어도 상한 안
  const z = new Set(T.tripTiles().map((t) => t.z));
  for (let k = 5; k <= 14; k++) assert.ok(z.has(k), "저장 배율 " + k);
  assert.ok(T.tripTiles().length < T.TILE_CAP - 40, "타일 " + T.tripTiles().length);
}
assert.strictEqual(T.styleExtras(tinyStyle, 2).streets, false);
assert.ok(T.SHORTLIST.some((u) => u.endsWith("maplibre-gl.js")));
assert.ok(T.SHORTLIST.some((u) => u.endsWith("maplibre-gl.css")));
assert.strictEqual(T.readMeal(store).kind, "slot");
T.writeMeal(store, null);
assert.strictEqual(T.activeMeal(store, { date: "2026-11-30", min: 0 }), null);
const lunch = T.slotOn("2026-12-29", "lunch");
T.writeMeal(store, lunch);
assert.strictEqual(T.activeMeal(store).label, "12/29 점심");
assert.strictEqual(T.slotOn("2026-12-31", "dinner").meal, "dinner");
assert.strictEqual(T.setPick({}, T.slotOn("2026-12-31", "dinner"), "x")["2026-12-31|19:00"], undefined);
const picks = T.setPick({}, lunch, "osaka-1");
assert.strictEqual(picks["2026-12-29|12:30"], "osaka-1");
assert.strictEqual(T.setPick(picks, lunch, "")["2026-12-29|12:30"], undefined);

assert.deepStrictEqual(T.toggleCmp(["a", "b", "c"], "d"), ["a", "b", "c"]);
assert.deepStrictEqual(T.toggleCmp(["a", "b"], "a"), ["b"]);
assert.strictEqual(T.cmpFull(["a", "b", "c"], "d"), true);
assert.strictEqual(T.cmpFull(["a", "b", "c"], "a"), false);
const cmpStore = mem();
const cmpDinner = T.chooseSlots().find((s) => s.date === "2026-12-27" && s.meal === "dinner");
const cmpOther = T.chooseSlots().find((s) => s.date === "2026-12-28" && s.meal === "dinner");
assert.strictEqual(T.commitCmp(cmpStore, "a", cmpDinner).on, true);
assert.strictEqual(T.commitCmp(cmpStore, "b", cmpDinner).list.length, 2);
assert.strictEqual(T.loadCmp(cmpStore, cmpOther).length, 0);
assert.strictEqual(T.commitCmp(cmpStore, "a", cmpDinner).on, false);

const hotel = { lat: 34.66573, lng: 135.497574 };
const dinners = [
  { id: "d1", name_ko: "하나", dish: "야키니쿠", dish_ja: "焼肉", price_level: 3, booking_type: "전화예약만", lat: 34.668, lng: 135.501, hours_week: tueOff.hours_week },
  { id: "d2", name_ko: "둘", dish: "라멘", price_level: 1, booking_type: "현장방문", lat: 34.67, lng: 135.5, hours_week: tueOff.hours_week },
  { id: "d3", name_ko: "셋", dish: "스시", signature: "스시 (寿司)", price_level: 4, booking_type: "앱예약", lat: 34.66, lng: 135.49, hours_week: tueOff.hours_week },
  { id: "d4", name_ko: "넷", dish: "우동", lat: 34.66, lng: 135.49, hours_week: tueOff.hours_week },
];
const dinner = T.chooseSlots().find((s) => s.date === "2026-12-29" && s.meal === "dinner");
const rows = T.compareRows(dinners, hotel, dinner);
assert.strictEqual(rows.length, 3);
assert.strictEqual(rows[0].dish, "야키니쿠 / 焼肉");
assert.strictEqual(rows[1].dish, "라멘");
assert.strictEqual(rows[2].dish, "스시 / 寿司");
assert.strictEqual(rows[0].price, "¥¥¥");
assert.strictEqual(rows[0].book, "전화");
assert.strictEqual(rows[1].book, "현장");
assert.ok(rows[0].walk >= 1);
assert.strictEqual(rows[0].marks.length, 5);
assert.strictEqual(T.slotCard({ id: "z", name_ko: "이즈우", dish: "사바 스가타즈시", signature: "사바 스가타즈시 (다시마로 감싼 고등어 봉초밥)", name_ja: "いづう", lat: 35, lng: 135.7 }, hotel, dinner).dish, "사바 스가타즈시");

const park = { n: "나라공원(사슴)", lat: 34.6851, lng: 135.843 };
const todai = { n: "도다이지 대불전", lat: 34.689, lng: 135.8398 };
const kasuga = { n: "가스가 타이샤", lat: 34.68051, lng: 135.84607 };
const naraLunch = { n: "점심집", lat: 34.6868, lng: 135.8415, id: "nara-1" };
const naraSlot = T.chooseSlots().find((s) => s.date === "2026-12-29" && s.meal === "lunch");
let walked = T.withMealStop({ days: [{ id: "n", date: "2026-12-29", stops: [park, todai, kasuga] }] }, naraSlot, naraLunch);
const names = (stops) => Array.from(stops, (s) => s.n);
assert.deepStrictEqual(names(walked.days[0].stops), ["나라공원(사슴)", "점심집", "도다이지 대불전", "가스가 타이샤"]);
const osakaDinner = { n: "니쿠쇼", lat: 34.666, lng: 135.5, id: "osaka-030" };
const dinnerSlot = T.chooseSlots().find((s) => s.date === "2026-12-29" && s.meal === "dinner");
const withDinner = T.withMealStop(walked, dinnerSlot, osakaDinner);
assert.deepStrictEqual(names(withDinner.days[0].stops), ["나라공원(사슴)", "점심집", "도다이지 대불전", "가스가 타이샤", "니쿠쇼"]);
const lateLunch = T.withMealStop(withDinner, naraSlot, naraLunch);
assert.ok(lateLunch.days[0].stops.findIndex((s) => s.n === "점심집") < lateLunch.days[0].stops.findIndex((s) => s.n === "니쿠쇼"));
const legs = T.legMinutes(walked.days[0].stops);
assert.strictEqual(legs.length, 3);
assert.ok(legs.every((l) => l.min >= 1));
walked = T.withMealStop(walked, naraSlot, { n: "다른집", lat: 34.6869, lng: 135.8416, id: "nara-2" });
assert.strictEqual(walked.days[0].stops.filter((s) => s.kind === "meal").length, 1);
assert.strictEqual(walked.days[0].stops.find((s) => s.kind === "meal").n, "다른집");
const cleared = T.commitPick(store, walked, naraSlot, null);
assert.strictEqual(cleared.ok, true);
assert.ok(!cleared.trip.days[0].stops.some((s) => s.kind === "meal"));
assert.strictEqual(cleared.picks[T.slotKey(naraSlot)], undefined);
const filled = T.commitPick(store, cleared.trip, naraSlot, naraLunch);
assert.strictEqual(filled.picks[T.slotKey(naraSlot)], "nara-1");
assert.strictEqual(T.commitPick(store, filled.trip, T.slotOn("2026-12-31", "dinner"), naraLunch).ok, false);

// 여행용 저장은 스타일이 실제로 쓰는 벡터 소스의 TileJSON 에서 타일 주소를 읽는다
assert.deepStrictEqual([...T.tileJsonUrls({ sources: { openmaptiles: { type: "vector", url: "https://tiles.openfreemap.org/planet" }, ne: { type: "raster", url: "https://x/y" } } })], ["https://tiles.openfreemap.org/planet"]);
assert.deepStrictEqual([...T.tileJsonUrls({})], []);
const tiles = T.tripTiles();
assert.ok(tiles.length > 20 && tiles.length <= T.TILE_CAP);
assert.strictEqual(T.tripTiles({ cap: 5 }).length, 5);
function hasPoint(lat, lng) {
  const z = 14;
  const x = Math.floor(((lng + 180) / 360) * 2 ** z);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
  return tiles.some((t) => t.z === z && t.x === x && t.y === y);
}
T.SAVE_AREAS.forEach((a) => assert.ok(hasPoint(a.lat, a.lng), a.n));
assert.ok(tiles.every((t) => t.url.includes("/" + t.z + "/" + t.x + "/" + t.y + ".pbf")));
const ids = new Set(tiles.map((t) => t.z + "/" + t.x + "/" + t.y));
assert.strictEqual(ids.size, tiles.length);

const clock28 = T.hereFilter(T.slotOn("2026-12-28", "lunch"), { date: "2026-12-28", min: 12 * 60 + 30 });
const clock29 = T.hereFilter(T.slotOn("2026-12-29", "lunch"), { date: "2026-12-29", min: 12 * 60 + 30 });
assert.ok(clock28.ids.indexOf("kyoto-059") >= 0);
assert.strictEqual(clock29.ids, null);
assert.strictEqual(clock29.savory, true);
assert.strictEqual(T.namedSlot(T.slotOn("2026-12-28", "lunch")).names.join(" · "), "아라시야마 다이젠 · 사가 토후 이네 · 아라시야마 요시다 · 아라시야마 우동 오즈루");
assert.strictEqual(T.namedSlot(T.slotOn("2026-12-27", "lunch")).names[0], "츠쿠모 우동");
assert.strictEqual(T.namedSlot(T.slotOn("2026-12-27", "dinner")), null);
assert.strictEqual(T.dayStatus({ hours_week: { mon: [["11:00", "16:00"]] }, open_1228_lunch: "unknown" }, "2026-12-28", 12 * 60).s, "q");
assert.strictEqual(T.dayStatus({ hours_week: { mon: [["11:00", "15:00"]] }, open_1228_lunch: "closed" }, "2026-12-28", 12 * 60).s, "x");
assert.strictEqual(T.dayStatus({ hours_week: { mon: [["10:30", "19:30"]] }, open_1228_lunch: "open" }, "2026-12-28", 12 * 60).s, "o");
assert.strictEqual(T.dayStatus({ hours_week: { mon: [["11:00", "16:00"]] } }, "2026-12-28", 12 * 60).s, "o");
assert.strictEqual(T.glance({ price_note: "unknown", dish: "마메사라" }).yen, "확인 필요");
assert.strictEqual(T.glance({ price_note: "", dish: "마메사라" }).yen, "확인 필요");
assert.strictEqual(T.glance({ price_note: "unknown" }).yen, "확인 필요");
const cutRange = T.glance({
  dish: "일본요리 코스",
  serves: "생선 요리 중심의 일본요리 코스(4,400·6,600엔)와 사케",
  signature: "생선 요리 중심의 일본요리 코스(4,400·6,600엔)와 사케",
  price_note: "5,000~5,999엔 (타베로그) / 코스 4,400·6,600엔",
});
assert.ok(cutRange.yen.includes("6,600"), cutRange.yen);
assert.ok(cutRange.yen.includes("4,400·6,600"), cutRange.yen);
const cutCourse = T.glance({
  dish: "유키",
  serves: "사찰 정진요리 코스 3,800엔·6,500엔·9,000엔",
  signature: "사찰 정진요리 코스 3,800엔·6,500엔·9,000엔",
  price_note: "점심 3,000~3,999엔 (타베로그) / 코스 3,800엔·6,500엔·9,000엔, 별도 관람료 500엔",
});
assert.ok(cutCourse.yen.includes("6,500"), cutCourse.yen);
assert.ok(cutCourse.yen.includes("9,000"), cutCourse.yen);
const midRange = T.glance({
  dish: "코스",
  serves: "코스(12,000엔·15,000엔)",
  signature: "코스(12,000엔·15,000엔)",
  price_note: "저녁 15,000~19,999엔 (타베로그) · 코스 12,000·14,000·15,000엔",
});
assert.ok(midRange.yen.includes("14,000"), midRange.yen);
assert.ok(midRange.yen.includes("15,000~20,000"), midRange.yen);
assert.strictEqual(T.priceText("저녁 5,000~5,999엔 (타베로그), 후기 집계 10,000~14,999엔"), "저녁 5,000~6,000엔 · 후기 평균 10,000~15,000엔");
assert.strictEqual(T.priceText("~999엔 (가게 기준) · 시오소바 1,200엔"), "~1,000엔 · 시오소바 1,200엔");
assert.strictEqual(T.priceText("저녁 6,000~7,999엔 (타베로그, 리뷰 집계 8,000~9,999엔)"), "저녁 6,000~8,000엔 · 후기 평균 8,000~10,000엔");
assert.strictEqual(T.priceText("에비텐 우동 1,400엔 · 가케 우동 850엔"), "에비텐 우동 1,400엔 · 가케 우동 850엔");
assert.ok(T.dayNote(T.slotOn("2026-12-31", "lunch")).includes("오미소카"));
assert.strictEqual(T.dayNote(T.slotOn("2026-12-28", "lunch")), "");
assert.ok(T.dayNote(T.slotOn("2026-12-29", "lunch")).includes("푸드코트"));
{ // 가격: 구간이 없으면 적힌 메뉴 값에서, 고른 끼니 값이 따로 있으면 그것만
  const p = (price_note, price_level, kind) => T.priceRange({ price_note, price_level }, kind);
  assert.strictEqual(p("크로켓 250엔 · 멘치카츠 500엔 (2026년 3월)", 1, "lunch"), "250~500엔");
  assert.strictEqual(p("1,000엔 이하", 1, "lunch"), "~1,000엔");
  assert.strictEqual(p("~999엔 (가게 기준) · 시오소바 1,200엔, 특선 1,680엔", 1), "~1,680엔");
  assert.strictEqual(p("1,000엔 안팎", 1), "약 1,000엔");
  assert.strictEqual(p("세트 약 1,600엔대~", 2), "약 1,600엔~");
  assert.strictEqual(p("22,000엔~ (코스)", 4, "dinner"), "10,000엔~");
  assert.strictEqual(p("포장 과자 (가격은 현장 확인)", 1), "~2,000엔");
  const two = { price_note: "점심 2,000~2,999엔 / 저녁 10,000~14,999엔", price_level: 4 };
  assert.strictEqual(T.mealPrice(two, "lunch"), "점심 2,000~3,000엔");
  assert.strictEqual(T.mealPrice(two, "dinner"), "저녁 10,000~15,000엔");
  assert.strictEqual(T.mealPrice({ price_note: "1,000~1,999엔", price_level: 1 }, "lunch"), "");
}
{ // 나설 시각과 '지금' 기준 영업
  assert.strictEqual(T.leaveAt({ t: "13:40", go: { m: "walk", min: 10, leave: "13:15" } }), 795);
  assert.strictEqual(T.leaveAt({ t: "13:40", go: { m: "walk", min: 10 } }), 810);
  assert.strictEqual(T.leaveAt({ t: "13:40", go: { m: "train", t: "13:05", min: 35 } }), null);
  assert.strictEqual(T.judgeMin({ d: "2026-12-27" }, "19:00", { date: "2026-12-27", min: 1210 }), 1210);
  assert.strictEqual(T.judgeMin({ d: "2026-12-27" }, "19:00", { date: "2026-12-27", min: 600 }), 1140);
  assert.strictEqual(T.judgeMin({ d: "2026-12-28" }, "19:00", { date: "2026-12-27", min: 1210 }), 1140);
}
const hintCall = { id: "kyoto-152", phone: "075-746-5556", reservation: "권장", name_ko: "주라쿠다이" };
assert.strictEqual(Array.from(T.callTargets([kobeCall, hintCall], { chosen: true, saved: ["kyoto-152"] }), (r) => r.id).join(","), "kyoto-152");
assert.strictEqual(T.callTargets([hintCall]).length, 0);
assert.ok(T.callSentence(hintCall, 2, T.slotOn("2026-12-27", "dinner")).includes("予約"));

function loadPlace(id) {
  const box = {};
  vm.runInNewContext(fs.readFileSync("data/place/" + id + ".js", "utf8"), { window: box });
  return box.MATZIP_CARD;
}
const slimDaizen = loadPlace("kyoto-059");
const fullBox = {};
fullBox.window = fullBox;
vm.runInNewContext(fs.readFileSync("data/restaurants.js", "utf8"), fullBox);
const fullDaizen = fullBox.MATZIP.restaurants.find((r) => r.id === "kyoto-059");
assert.strictEqual(slimDaizen.name_ko, fullDaizen.name_ko);
assert.strictEqual(slimDaizen.dish, fullDaizen.dish);
assert.strictEqual(T.dayStatus(slimDaizen, "2026-12-28", 12 * 60 + 30).t, T.dayStatus(fullDaizen, "2026-12-28", 12 * 60 + 30).t);
assert.strictEqual(T.earlyCard(slimDaizen, T.slotOn("2026-12-28", "lunch")).name, "아라시야마 다이젠");
assert.ok(T.earlyCard(slimDaizen, T.slotOn("2026-12-28", "lunch")).when.includes("10:00~17:00"));
const daizenGlance = T.glance(fullDaizen);
assert.ok(daizenGlance.gloss.includes("고등어 봉초밥"), daizenGlance.gloss);
assert.strictEqual(daizenGlance.gloss.split("고등어 봉초밥").length, 2);
assert.ok(daizenGlance.yen.includes("엔"), daizenGlance.yen);
const earlyDaizen = T.earlyCard(fullDaizen, null);
assert.ok(earlyDaizen.gloss.includes("고등어 봉초밥"));
assert.ok(!earlyDaizen.dish.includes("사바즈시"), earlyDaizen.dish); // 같은 말이 두 줄에 나오지 않게
assert.strictEqual(earlyDaizen.gloss.split("사바즈시").length, 2);
const slimCard = T.earlyCard(slimDaizen, null);
assert.ok(!slimCard.dish.includes("사바즈시"), slimCard.dish);
assert.strictEqual(slimCard.gloss.split("사바즈시").length, 2);
assert.ok(slimDaizen.gloss.includes("고등어 봉초밥"), slimDaizen.gloss);
assert.ok(String(slimDaizen.price_note).includes("엔"));
["kyoto-177", "kyoto-179", "kyoto-188"].forEach((id) => {
  const slim = loadPlace(id);
  const full = fullBox.MATZIP.restaurants.find((r) => r.id === id);
  const when = "2026-12-28";
  assert.strictEqual(slim.open_1228_lunch, full.open_1228_lunch, id);
  assert.strictEqual(T.dayStatus(slim, when, 12 * 60).t, T.dayStatus(full, when, 12 * 60).t, id);
  assert.strictEqual(T.earlyCard(slim, T.slotOn(when, "lunch")).when, T.earlyCard(full, T.slotOn(when, "lunch")).when, id);
});
assert.ok(T.earlyCard(loadPlace("kyoto-188"), T.slotOn("2026-12-28", "lunch")).when.includes("휴무"));
assert.ok(/1[1-9]:\d\d/.test(T.earlyCard(loadPlace("kyoto-177"), T.slotOn("2026-12-28", "lunch")).when), "평소 여는 월요일이면 영업시간을 보여 준다"); 
assert.ok(/1[1-9]:\d\d/.test(T.earlyCard(loadPlace("kyoto-179"), T.slotOn("2026-12-28", "lunch")).when), "평소 여는 월요일이면 영업시간을 보여 준다"); 
assert.ok(!T.earlyCard(loadPlace("kyoto-179"), T.slotOn("2026-12-28", "lunch")).when.includes("연말 휴무"));
const byId = (id) => fullBox.MATZIP.restaurants.find((r) => r.id === id);
["osaka-014", "kyoto-119", "kyoto-188"].forEach((id) => {
  ["2026-12-27", "2026-12-28"].forEach((ds) => {
    const st = T.dayStatus(byId(id), ds, 19 * 60);
    assert.strictEqual(st.s, "x", id + " " + ds + " " + st.t);
    const card = T.earlyCard(byId(id), T.slotOn(ds, ds === "2026-12-27" ? "dinner" : "lunch"));
    assert.strictEqual(card.closed, true, id + " card " + ds);
    assert.ok(/휴무/.test(card.when), id + " " + card.when);
  });
});
const hiroshige = byId("kobe-034");
assert.strictEqual(hiroshige.google_status, "CLOSED_TEMPORARILY");
assert.notStrictEqual(T.dayStatus(hiroshige, "2026-12-28", 12 * 60).s, "x");
const dan = byId("kyoto-184");
const ozuru = byId("kyoto-180");
const tori = byId("kyoto-188");
const sui = byId("kyoto-186");
assert.ok(T.sagaWalk(dan) >= 30, T.sagaNote(dan));
assert.strictEqual(T.sagaLunchTight(dan), true);
assert.ok(T.sagaNote(dan).includes("15시 JR 전 어려움"));
assert.strictEqual(T.sagaLunchTight(ozuru), false);
assert.strictEqual(T.sagaLunchOrder(tori).tier, 2);
assert.strictEqual(T.sagaLunchOrder(ozuru).tier, 0);
assert.ok(T.sagaLunchOrder(ozuru).walk < T.sagaLunchOrder(dan).walk);
assert.strictEqual(sui.booking_type, "앱예약");
assert.strictEqual(sui.reservation, "필수");
assert.ok(/전날/.test(sui.booking_note));
// 사가노 10호가 13:56 토롯코 사가에 도착한 뒤라, 이름 목록은 15시 JR 전에 다녀올 수 있는 곳만.
const namedIds = T.namedSlot(T.slotOn("2026-12-28", "lunch")).ids;
namedIds.forEach((id) => assert.strictEqual(T.sagaLunchTight(byId(id)), false, id));
assert.ok(!namedIds.includes("kyoto-139") && !namedIds.includes("kyoto-056") && !namedIds.includes("kyoto-188"));
namedIds.forEach((id) => assert.notStrictEqual(T.dayStatus(byId(id), "2026-12-28", 14 * 60).s, "x", id));
const stationIds = T.namedSlot(T.slotOn("2026-12-27", "lunch")).ids;
stationIds.forEach((id) => {
  assert.ok(T.walkMin(T.dist({ lat: 34.98535, lng: 135.75877 }, byId(id))) <= 8, id);
  assert.strictEqual(T.dayStatus(byId(id), "2026-12-27", 12 * 60 + 40).s, "o", id);
});
const nina = fullBox.MATZIP.restaurants.find((r) => r.id === "nara-006");
assert.ok(T.glance(nina).gloss.includes("죽"), T.glance(nina).gloss);
assert.ok(T.glance(nina).gloss.indexOf("죽") < 16, T.glance(nina).gloss);
assert.ok(!T.glance(nina).gloss.includes("죽(죽)"));
const shuhari = fullBox.MATZIP.restaurants.find((r) => r.id === "osaka-093");
assert.ok(T.glance(shuhari).gloss.includes("니하치(메밀 8·밀가루 2)"), T.glance(shuhari).gloss);
assert.ok(T.glance(shuhari).gloss.includes("주와리(메밀만 쓴 면)"));
const izu = fullBox.MATZIP.restaurants.find((r) => r.id === "kyoto-021");
assert.ok(T.glance(izu).gloss.includes("하코즈시(눌러 만든 초밥)"), T.glance(izu).gloss);
const yuba = fullBox.MATZIP.restaurants.find((r) => r.id === "kyoto-025");
assert.ok(T.glance(yuba).gloss.includes("유바(두부 껍질)"), T.glance(yuba).gloss);
const naga = fullBox.MATZIP.restaurants.find((r) => r.id === "osaka-259");
assert.ok(T.glance(naga).gloss.includes("게 내장"), T.glance(naga).gloss);
assert.ok(!T.glance(naga).gloss.includes("단풍도미"));
assert.ok(!T.glance(naga).gloss.includes("밀리언셀러"), T.glance(naga).gloss);
assert.ok((naga.reasons || []).some((x) => String(x.url || "").includes("amakaratecho.jp")));
const vic = fullBox.MATZIP.restaurants.find((r) => r.id === "osaka-249");
const vicGlance = T.glance(vic);
assert.ok(vicGlance.gloss.includes("1,380엔"), vicGlance.gloss);
assert.ok(!String(vicGlance.yen).includes("1,380"), vicGlance.yen);
const shizuka = fullBox.MATZIP.restaurants.find((r) => r.id === "nara-004");
assert.ok(T.glance(shizuka).gloss.includes("솥밥"), T.glance(shizuka).gloss);
const accord = fullBox.MATZIP.restaurants.find((r) => r.id === "nara-005");
assert.ok(T.glance(accord).gloss.includes("이노베이티브"), T.glance(accord).gloss);
const maru = fullBox.MATZIP.restaurants.find((r) => r.id === "kobe-019");
assert.ok(!/수프|육수|국물/.test(T.glance(maru).gloss || ""), T.glance(maru).gloss);
let duplicated = 0;
fullBox.MATZIP.restaurants.forEach((r) => {
  if ((r.serves || "") && r.serves === r.signature) {
    const g = T.glance(r).gloss;
    if (g && g.split(r.serves).length > 2) duplicated += 1;
  }
});
assert.strictEqual(duplicated, 0);
assert.strictEqual(T.showMealListFirst(4), true);
assert.strictEqual(T.showMealListFirst(8), true);
assert.strictEqual(T.showMealListFirst(9), false);
assert.strictEqual(T.showMealListFirst(0), false);
assert.strictEqual(T.slotClosed(loadPlace("nara-004"), T.slotOn("2026-12-29", "lunch")), true);
assert.strictEqual(T.slotClosed(loadPlace("nara-006"), T.slotOn("2026-12-29", "lunch")), false);
assert.ok(T.SHORTLIST.some((u) => u.endsWith("early-card.js")));
assert.ok(T.SHORTLIST.some((u) => u.endsWith("restaurants.js")));

console.log("tripmeal ok", S.length, "streets", tiles.length, "tiles");

// 동선 맛집(routeNear): 식사 칸 먼저, 걸어서 N분 안, 그 시각 영업·닫기까지 여유, 일정 후보는 빼기
{
  const all = { sun: [["11:00", "23:00"]], mon: [["11:00", "23:00"]], tue: [["11:00", "23:00"]], wed: [["11:00", "23:00"]], thu: [["11:00", "23:00"]], fri: [["11:00", "23:00"]], sat: [["11:00", "23:00"]] };
  const day = { d: "2026-12-29", stops: [
    { t: "09:00", k: "air", n: "공항", lat: 34.43, lng: 135.23 },
    { t: "17:00", k: "sight", n: "통천각", lat: 34.6525, lng: 135.5063 },
    { t: "19:45", k: "meal", n: "저녁", lat: 34.6527, lng: 135.5065, meal: { at: "19:45", kind: "dinner", opts: [{ id: "x-opt" }] } },
  ] };
  const R = (id, dLat, hw, extra) => Object.assign({ id, lat: 34.6525 + dLat, lng: 135.5063, legend_level: 1, hours_week: hw }, extra);
  const list = [
    R("near-open", 0.001, all), // 걸어서 2분 → 식사 칸으로
    R("x-opt", 0.001, all), // 일정 후보 → 빠짐
    R("far", 0.02, all), // 30분 넘게
    R("close-soon", 0.001, Object.fromEntries(Object.keys(all).map((k) => [k, [["11:00", "20:15"]]]))), // 저녁엔 30분 남음 → 저녁 칸 X, 17시 칸 O
    R("lunch-only", 0.001, Object.fromEntries(Object.keys(all).map((k) => [k, [["11:00", "15:00"]]]))), // 둘 다 닫힘
    R("unknown", 0.001, null, { legend_level: 3 }), // 시간 모름 → 맨 뒤
    R("top", 0.003, all, { legend_level: 3 }),
  ];
  const g = T.routeNear(day, list, { walk: 10 });
  assert.deepStrictEqual([...(g.get(2) || []).map((x) => x.r.id)], ["top", "near-open", "unknown"]);
  // 둘러보는 곳에 밥집뿐이면 칸을 만들지 않고, 간식이 하나라도 있으면 간식 먼저 + 밥집 뒤
  assert.strictEqual(g.get(1), undefined);
  const g1 = T.routeNear(day, list.concat(R("cafe", 0.002, all, { category: "카페·킷사텐", dish: "핫케이크" })), { walk: 10 });
  assert.deepStrictEqual([...g1.get(1).map((x) => [x.r.id, x.snack].join())], ["cafe,true", "close-soon,false"]);
  assert.ok(!g1.get(2).some((x) => x.r.id === "cafe"), "저녁 칸에 카페 없음");
  // 저녁 칸: 식사가 되는 킷사는 남고, 예약제·1만 엔대는 맨 뒤(book), 주문 마감이 30분 안이면 빠지고, avoidIds도 빠진다
  const lo = (t) => ({ lo_week: Object.fromEntries(Object.keys(all).map((k) => [k, [t]])) });
  const rich = [
    R("napolitan", 0.001, all, { category: "카페·킷사텐", dish: "나폴리탄" }),
    R("omakase", 0.001, all, { legend_level: 3, reservation: "필수" }),
    R("counter", 0.001, all, { legend_level: 3, price_level: 4, reservation: "가능" }),
    R("lo-passed", 0.001, all, lo("20:00")),
    R("lo-ok", 0.001, all, lo("21:30")),
    R("skip-me", 0.001, all),
  ];
  const day2 = { d: day.d, stops: [Object.assign({}, day.stops[2], { meal: { at: "19:45", kind: "dinner", avoidIds: ["skip-me"] } })] };
  const g3 = T.routeNear(day2, rich).get(0);
  assert.deepStrictEqual([...g3.map((x) => x.r.id + (x.book ? "*" : ""))], ["napolitan", "lo-ok", "omakase*"]); // 1만 엔대 코스집(counter)은 아예 빠진다
  assert.ok(T.pricey({ price_level: 4, price_note: "저녁 10,000~14,999엔 / 낮 2,000~2,999엔" }, "dinner"));
  assert.ok(!T.pricey({ price_level: 4, price_note: "저녁 10,000~14,999엔 / 낮 2,000~2,999엔" }, "lunch"));
  assert.ok(T.pricey({ price_level: 4, price_note: "점심 6,000~8,000엔 / 저녁 10,000~15,000엔" }, "lunch"));
  assert.ok(!T.pricey({ price_level: 3 }, "dinner"));
  // 가게 링크는 그 일정의 날짜·시각·끼니를 싣는다
  assert.strictEqual(T.placeHref("osaka-055", "2026-12-29", "18:15", "dinner"), "./?at=2026-12-29T18:15&meal=dinner#osaka-055");
  const lk = T.linkAt("?at=2026-12-29T18:15&meal=dinner");
  assert.strictEqual(lk.label + " " + lk.slot.label, "12/29 18:15 12/29 저녁");
  assert.strictEqual(T.linkAt("?at=2026-12-30T14:00").slot, null);
  assert.strictEqual(T.linkAt("?at=2026-11-01T14:00"), null);
  assert.strictEqual(T.linkAt("?at=2026-12-29T99:00"), null);
  assert.strictEqual(g3[1].lo, "21:30");
  assert.deepStrictEqual({ ...T.openChip(rich[4], "2026-12-28", 19 * 60 + 45) }.t, "주문 ~21:30");
  assert.strictEqual(T.openChip(rich[4], "2026-12-29", 19 * 60 + 45).t, "평소 주문 ~21:30");
  assert.strictEqual(T.openChip(rich[4], "2026-12-28", 21 * 60).c, "w");
  assert.deepStrictEqual([T.openChip(rich[4], "2026-12-28", 21 * 60 + 30).t, T.openChip(rich[4], "2026-12-28", 21 * 60 + 30).c], ["주문 끝", "x"]);
  // '연말 휴무 미공지'는 휴무가 아니다. 휴무 칸의 '연말연시'는 휴무다
  assert.strictEqual(T.dayStatus({ hours_week: all, hours_note: "연말 휴무 미공지" }, "2026-12-30").s, "o");
  assert.strictEqual(T.dayStatus({ hours_week: all, closed: "일요일·연말연시" }, "2026-12-30").s, "w");
  assert.strictEqual(T.dayStatus({ hours_week: all, closed: "연말연시는 통상 영업" }, "2026-12-30").s, "o");
  assert.strictEqual(g.get(0), undefined);
  assert.strictEqual(T.routeNear(day, list, { walk: 2 }).get(2).length, 2);
  assert.strictEqual(T.stopTime(day.stops[2]), "19:45");
  // 식사 칸이 둘이면 둘 다에 나온다
  const two = { d: "2026-12-29", stops: [day.stops[2], Object.assign({}, day.stops[2], { t: "12:00", meal: { at: "12:00", kind: "lunch" } })] };
  const g2 = T.routeNear(two, [R("both", 0.001, all)]);
  assert.deepStrictEqual([g2.get(0).length, g2.get(1).length], [1, 1]);
  console.log("routeNear ok");
}

// 저녁 시각이 지나면 내일 점심이 아니라 '지금' — 1시간 반까지는 저녁 먹기로 한 곳, 그 뒤와 자정 넘어서는 숙소
{
  const none = { getItem: () => null, setItem: () => {} };
  const at = (date, hm) => ({ date, min: +hm.slice(0, 2) * 60 + +hm.slice(3) });
  assert.strictEqual(T.activeMeal(none, at("2026-12-29", "20:30")), null);
  assert.strictEqual(T.hungryPlace(none, at("2026-12-29", "20:30")).n, "신세카이");
  assert.ok(T.hungryPlace(none, at("2026-12-29", "21:30")).n.startsWith("오사카"));
  assert.ok(T.hungryPlace(none, at("2026-12-28", "00:20")).n.startsWith("교토"));
  assert.strictEqual(T.hungryPlace(none, at("2026-12-29", "19:45")).n, "신세카이"); // 정각에도 다음 날로 넘어가지 않는다
  assert.strictEqual(T.activeMeal(none, at("2026-12-29", "19:44")).label, "12/29 저녁");
  assert.strictEqual(T.hungryPlace(none, at("2026-12-29", "19:44")), null);
  assert.strictEqual(T.activeMeal(none, at("2026-12-28", "15:30")).label, "12/28 저녁");
  assert.strictEqual(T.hungryPlace({ getItem: () => '{"now":true}' }, at("2026-12-29", "20:30")), null);
  // 깨진 저장값
  assert.strictEqual(T.readTrip({ getItem: () => '{"days":[null,{"id":"a","stops":[null]}]}' }).days.length, 1);
  assert.strictEqual(T.readTrip({ getItem: () => "5" }).days.length, 0);
  assert.strictEqual(T.readIds({ getItem: () => "{}" }, "x").length, 0);
  console.log("late meal ok");
}
