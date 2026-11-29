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
assert.strictEqual(T.factsLine(tueOff), "¥¥ · 현장 · 휴무 화");

assert.strictEqual(T.nextMeal({ date: "2026-11-30", min: 12 * 60 }).hotel, "kyoto");
assert.strictEqual(T.nextMeal({ date: "2026-11-30", min: 12 * 60 }).label, "12/27 저녁");
assert.strictEqual(T.nextMeal({ date: "2026-12-28", min: 15 * 60 }).label, "12/28 저녁");
assert.strictEqual(T.nextMeal({ date: "2026-12-31", min: 20 * 60 }).label, "12/31 저녁");
assert.ok(T.CLOCK.some((c) => c[2] === "12/27 저녁"));
assert.ok(T.CLOCK.some((c) => c[2] === "12/31 저녁"));

assert.strictEqual(T.openingCue(tueOff, "2026-12-27"), "영업 시작에 도착 · 11:00");
assert.strictEqual(T.openingCue(must, "2026-12-27"), "");
assert.strictEqual(T.openingCue({ ...tueOff, wait: { level: 0 } }, "2026-12-27"), "");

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
