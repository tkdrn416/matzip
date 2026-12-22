// node scripts/test_courses.js — 별도 패키지, 네트워크, 브라우저 없이 실행
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = name => fs.readFileSync(path.join(__dirname, "..", name));
const ctx = vm.createContext({URLSearchParams});
ctx.window = ctx;
const html = read("plan.html").toString();
const sw = read("sw.js").toString();
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
for (const file of scripts) {
  if (file === "assets/plan.js") break;
  vm.runInContext(read(file).toString(),ctx,{filename:file});
}
const { MATZIP_TRIP_PLAN:plan,MATZIP_COURSES:courses,MATZIP_PLAN_PHOTOS:photos,CourseTime,TripLib,PlanPhotos } = ctx;
const { timetable,canAdjust,dayVariants,courseVariant,airportAdvice,clock } = CourseTime;
const asMinutes = value => {
  assert.match(value,/^\d\d:\d\d$/);
  const [h,m] = value.split(":").map(Number);
  assert(h < 24 && m < 60);
  return h * 60 + m;
};
for (const file of [...scripts,"assets/courses.css"]) {
  assert(TripLib.SHORTLIST.includes("./" + file),file);
  assert(sw.includes('"./' + file + '"'),file);
}
const ids = new Set(plan.days.flatMap(d => d.photos));
const variants = new Map();
let count = 0, trials = 0;
function checkLinks(link) {
  if (!link) return;
  assert(["walking","transit"].includes(link.mode));
  assert(link.points.every(p => typeof p === "string" && p.trim()));
  assert(link.points.length >= 2 && link.points.length <= (link.mode === "walking" ? 5 : 2));
  assert.doesNotMatch(link.points.join(" "),/グリコ|戎橋|글리코/);
}
function checkTimes(d) {
  const original = JSON.stringify(d);
  const base = timetable(d);
  if (!base) {
    assert(["late","airport"].includes(d.id));
    assert(!canAdjust(d));
    return;
  }
  assert.equal(clock(base.start)+"~"+clock(base.end),d.duration);
  assert(base.start <= base.stops[0].at);
  for (const s of base.stops) {
    assert(s.gap >= 0 && s.mins > 0, d.id+" "+s.name);
    if (s.min != null) assert(s.min >= 0 && s.min <= s.mins);
  }
  for (const from of d.stops.keys()) {
    for (const delay of [0,30,60,90]) {
      const t = timetable(d,{from,delay});
      assert.equal(t.delay,canAdjust(d) ? delay : 0);
      assert(t.end >= base.end && t.end <= base.end+t.delay);
      assert.equal(t.travel,base.travel);
      assert.equal(t.meals,base.meals);
      assert.equal(t.luggage,base.luggage);
      assert.equal(t.end-t.start,t.visits+t.travel+t.luggage+t.meals+t.delay);
      let next = base.stops[0].at;
      let warnings = 0;
      t.stops.forEach((s,i) => {
        const old = base.stops[i];
        if (i === from) next += t.delay;
        assert.equal(asMinutes(s.time),next);
        if (s.anchor && next > old.at) warnings++;
        assert(s.mins >= (old.min ?? old.mins) && s.mins <= old.mins);
        if (i < from || s.meal || s.luggage) assert.equal(s.mins,old.mins);
        assert.equal(s.gap,old.gap);
        next += s.mins;
        assert.equal(asMinutes(s.finish),next);
        next += s.gap;
      });
      assert.equal(t.warnings.length,warnings);
      assert.equal(next,t.end);
      trials++;
    }
  }
  assert.equal(JSON.stringify(d),original);
}
for (const course of courses) {
  assert.deepEqual(course.days.map(d=>d.date),plan.days.slice(1).map(d=>d.d));
  for (const day of course.days) {
    for (const variant of dayVariants(day)) {
      const opts = new Set(variant === day ? [] : [variant.id]);
      const d = courseVariant(day,opts);
      assert.equal(d.id,variant.id);
      assert.equal(d.date,day.date);
      const view = ctx.renderCourses(course,day,opts,{}, {[day.date]:d.id});
      assert(view.includes(d.title) && view.includes("원래 일정으로") && view.includes("정해진 일정이 아니에요"));
      assert.doesNotMatch(view,/undefined|NaN|near\.html|data-fill|data-pick/);
      assert(d.photos.includes(d.hero),d.id + " 대표 사진");
      assert.equal((view.match(/data-course-day=/g) || []).length,4);
      const buttons = [...view.matchAll(/data-course="(\w+)" data-course-option="(\d)" aria-pressed="(true|false)">([^<]+)/g)];
      assert.equal(buttons.length,[2,8,6,2][course.days.indexOf(day)]);
      const rows = [...view.matchAll(/data-compare="(\w+)" data-course="(\w+)" data-alt="(\d)" aria-pressed="(true|false)"/g)];
      assert.deepEqual(rows.map(row=>row.slice(2)),buttons.map(button=>button.slice(1,4)));
      assert.equal(rows.filter(row=>row[4]==="true")[0][1],d.id);
      assert(d.match && view.includes(d.match));
      assert.equal(new Set(rows.map(row=>row[1])).size,rows.length);
      assert.deepEqual(buttons.filter(b=>b[3]==="true").map(b=>b[4]),[d.label]);
      assert.equal((view.match(/data-stop="/g) || []).length,d.stops.length);
      assert.equal((view.match(/class="stop-photo"/g) || []).length,d.stops.filter(s=>s.shot).length);
      if (variants.has(d.id)) assert.deepEqual(variants.get(d.id),d);
      variants.set(d.id,d);
      d.photos.forEach(id=>ids.add(id));
      if (!d.airport) {
        assert(d.pins.length >= 2);
        for (const p of d.pins) assert(p.n && Number.isFinite(p.lat) && Number.isFinite(p.lng));
      }
      for (const s of d.stops) {
        if (s.official) {
          assert.equal(new URL(s.official).protocol,"https:");
          assert(view.includes(s.official));
        }
        if (s.shot) assert(d.photos.includes(s.shot),s.name + " 사진 순서");
        checkLinks(s.train);
        checkLinks(s.walk);
        checkLinks(s.bypass);
        if (s.meal) assert(!s.id && !s.train && !s.walk);
      }
      checkLinks(d.outbound?.link);
      checkLinks(d.inbound?.link);
      count++;
    }
  }
}
for (const d of variants.values()) checkTimes(d);
assert.equal(variants.size,18);
for (const id of ["airport","market"]) {
  assert(variants.get(id).airport);
  assert.equal(variants.get(id).inbound.link.points.at(-1),"関西空港駅");
}
const [mon,tue,wed,thu] = courses[0].days;
for (const t of dayVariants(tue)) for (const w of dayVariants(wed)) {
  const pair = new Set(["late",t.id,w.id,"market"]);
  assert.deepEqual([mon,tue,wed,thu].map(d=>courseVariant(d,pair).id),["late",t.id,w.id,"market"]);
}
for (const id of ["port","usj","east","west","workshop","docks","garden","architecture"]) {
  const day = variants.get(id);
  assert.deepEqual(Array.from(day.stops.filter(s=>s.meal),s=>s.name),["점심","저녁"]);
  assert(day.inbound && day.outbound && day.pins.length >= 3);
  assert(timetable(day).end - timetable(day).start >= 10*60);
}
const adjusted = (id,from,delay) => timetable(variants.get(id),{from,delay});
const south = adjusted("south",0,0);
assert.equal(CourseTime.activeStop(south,479),null);
assert.equal(CourseTime.activeStop(south,480).label,"다음");
assert.equal(CourseTime.activeStop(south,520).label,"지금");
assert.equal(CourseTime.activeStop(south,570).index,1);
assert.equal(CourseTime.activeStop(south,21*60),null);
const late = adjusted("south",0,60);
assert.equal(CourseTime.activeStop(late,16*60+50).index,7);
assert.equal(CourseTime.activeStop(late,16*60+50).label,"다음");
assert.equal(late.stops[6].mins,0);
assert.equal(late.stops[7].mins,55);
assert.equal(clock(late.end),"21:00");
assert.match(adjusted("south",0,90).stops[7].name,/리듬 게임/);
assert.equal(clock(adjusted("south",8,60).end),"21:25");
assert.match(adjusted("bay",1,30).warnings[0],/입장권/);
assert.match(adjusted("port",3,60).warnings[0],/출항/);
assert.match(adjusted("port",0,90).warnings[0],/입장권/);
assert.match(adjusted("usj",3,30).warnings[0],/구역/);
assert.match(adjusted("east",6,30).warnings[0],/일몰/);
assert.match(adjusted("workshop",3,30).warnings[0],/공연/);
assert.equal(adjusted("docks",0,60).stops[3].mins,0);
assert.match(adjusted("garden",6,30).warnings[0],/팀랩/);
assert.equal(adjusted("west",0,30).stops[5].mins,20);
assert.match(adjusted("north",7,30).warnings[0],/일몰/);
assert.match(adjusted("kobe",5,30).warnings[0],/일몰/);
assert.match(airportAdvice("04:00","2"),/전날 23:00/);
assert.match(airportAdvice("14:29","2"),/직행/);
assert.match(airportAdvice("14:30","2"),/신사만/);
assert.match(airportAdvice("16:00","2"),/11:00.*신사만/);
assert.match(airportAdvice("16:00","2",true),/3시간 코스는 어려워요/);
assert.doesNotMatch(airportAdvice("16:00","1",true),/어려워요/);
assert.match(airportAdvice("16:00","1"),/11:30.*시장/);
assert.match(airportAdvice("18:30","2"),/난바 시티/);
assert.deepEqual([...ids].sort(),Object.keys(photos).sort());
for (const id of ids) {
  const p = photos[id];
  assert(p.title && p.action && p.alt && p.author && p.license);
  assert.equal(new URL(p.source).hostname,"commons.wikimedia.org");
  const data = read(PlanPhotos.url(id));
  assert.equal(data.toString("ascii",0,4),"RIFF");
  assert.equal(data.toString("ascii",8,12),"WEBP");
}
console.log("PASS · 코스 화면 %d개 · 시간표 %d건 · 사진 %d장",count,trials,ids.size);
