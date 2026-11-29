/* 여행 날짜 영업·전화 문장·다음 끼니. 브라우저의 assets/trip-lib.js 를 그대로 불러 검사한다. */
const assert = require("assert");
const fs = require("fs");
const vm = require("vm");
const window = {};
vm.runInNewContext(fs.readFileSync("assets/trip-lib.js", "utf8"), { window, console });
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
assert.strictEqual(T.nextMeal({ date: "2026-11-30", min: 12 * 60 }).label, "12/27 저녁");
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
assert.strictEqual(T.dayStatus(yearEnd, "2026-12-29").t, "연말 확인");

const lunchOnly = { hours_week: { sun: [["11:00", "15:00"]], mon: [["11:00", "15:00"]], tue: [["11:00", "15:00"]], wed: [["11:00", "15:00"]], thu: [["11:00", "15:00"]], fri: [["11:00", "15:00"]], sat: [["11:00", "15:00"]] } };
assert.strictEqual(T.tripMarks(lunchOnly, 19 * 60).every((m) => m.kind === "closed"), true);
assert.strictEqual(T.tripMarks(lunchOnly).find((m) => m.date === "2026-12-27").kind, "open");
assert.strictEqual(T.tripMarks(tueOff).find((m) => m.date === "2026-12-29").name, "12/29 휴무");

const breakfast = { hours_week: { sun: [["07:30", "14:00"]], mon: [["07:30", "14:00"]], tue: [["07:30", "14:00"]], wed: [["07:30", "14:00"]], thu: [["07:30", "14:00"]], fri: [["07:30", "14:00"]], sat: [["07:30", "14:00"]] }, reservation: "필수", phone: "+81-75-525-8500", dish: "모닝", dish_ja: "モーニング" };
assert.ok(!T.callSentence(breakfast, 2).includes("19時"));
assert.ok(T.callSentence(breakfast, 2).includes("7時30分"));
assert.ok(T.callSentence(breakfast, 2).includes("モーニングの予約"));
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

console.log("tripmeal ok", S.length, "streets");
