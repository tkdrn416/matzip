/* 상세계획 — 앱 스타일: [일정 · 추천 코스 · 찜 · 준비] 탭, 일정은 하루씩(날짜 칩·옆으로 넘기기)
   데이터: data/trip_plan.js(기본 일정) + our_hotels.js(숙소·추천) + 맛집 지도에 저장한 내 동선·찜(localStorage) */
(function () {
  "use strict";
  const P = window.MATZIP_TRIP_PLAN;
  const HOTELS = window.MATZIP_OUR_HOTELS || [];
  const HB = Object.fromEntries(HOTELS.map((h) => [h.id, h]));
  let D = window.MATZIP || { restaurants: [], categories: [], regions: {} };
  let BY = new Map();
  let CAT = {};
  let dataReady = false;
  function indexPlaces() {
    D = window.MATZIP || { restaurants: [], categories: [], regions: {} };
    BY = new Map((D.restaurants || []).map((r) => [r.id, r]));
    (window.MATZIP_OUR_EXTRAS || []).forEach((x) => BY.set(x.id, { ...x, extra: true }));
    CAT = Object.fromEntries((D.categories || []).map((c) => [c.name, c]));
    dataReady = (D.restaurants || []).length > 0;
  }
  indexPlaces();

  function loadScript(src) {
    return new Promise((resolve,reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.body.appendChild(script);
    });
  }
  const { esc, md, dLabel, dayStatus, icon, iconFor } = window.TripLib;
  const $ = (id) => document.getElementById(id);
  const ls = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); const same = d == null || (typeof v === typeof d && Array.isArray(v) === Array.isArray(d)); return v == null || !same ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };
  // 출발 전 체크 목록이 12/22 최종 일정으로 바뀌어 순번이 달라졌다. 예전 체크 상태는 새 목록에 맞지 않아 새 이름으로 저장한다.
  const MEMO = "matzip:plan-memo", CHECK = "matzip:plan-check3";
  const nowJ = new Date(Date.now() + 9 * 3600e3);
  const jst = nowJ.toISOString().slice(0, 10);
  const minNow = nowJ.getUTCHours() * 60 + nowJ.getUTCMinutes();
  const first = P.days[0].d, last = P.days[P.days.length - 1].d;
  const WK = "일월화수목금토";

  let trip = TripLib.readTrip(localStorage);
  let fav = new Set(TripLib.readIds(localStorage, "matzip:fav"));
  let memo = ls.get(MEMO, {});
  // 체크 상태: 사용자가 바꾼 것만 저장, 나머지는 데이터의 done 값
  const ckSaved = ls.get(CHECK, {});
  const ckOn = (i) => (i in ckSaved ? ckSaved[i] : !!(P.checks[i] && P.checks[i].done));
  const ckText = (c) => (typeof c === "string" ? c : c.t);
  const bootMeal = window.TripLib.activeMeal(localStorage, { date: jst, min: minNow });
  const inPlan = (d) => P.days.some((x) => x.d === d);
  const S = { tab: "day", day: bootMeal && inPlan(bootMeal.date) ? bootMeal.date : (inPlan(jst) ? jst : first) };
  function setDay(date) {
    if (!P.days.some((d) => d.d === date)) return;
    S.day = date;
  }
  const courses = window.MATZIP_COURSES;
  // v1은 최종 일정(12/22) 전에 고른 코스. 그대로 두면 최종 일정 대신 옛 코스가 보여서 새 이름으로 바꿨다.
  const selectionKey = "matzip:course-days-v2";
  function readSaved() {
    const value = ls.get(selectionKey, {});
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }
  let saved = readSaved();
  const { dayVariants, courseVariant, airportAdvice, timetable, clock } = window.CourseTime;
  const params = new URLSearchParams(location.hash.slice(1));
  const options = new Set();
  // 같은 탭에서 길찾기를 다녀오거나 새로고침해도 입력을 유지한다.
  // 예행 연습 때 넣은 지연은 다음 날 일정에 반영하지 않는다.
  const sessionKey = "matzip:course-tab-v1";
  const adjustments = Object.create(null);
  const flight = {time:"", terminal:"2"};
  try {
    const view = JSON.parse(sessionStorage.getItem(sessionKey) || "{}");
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(view.flight?.time)) flight.time = view.flight.time;
    if (view.flight?.terminal === "1") flight.terminal = "1";
    if (view.date === jst) {
      for (const [id,value] of Object.entries(view.adjustments || {})) {
        if (Number.isInteger(value?.from) && [30,60,90].includes(value.delay)) adjustments[id] = value;
      }
    }
  } catch { /* 탭 저장소를 쓸 수 없으면 현재 화면에서만 유지 */ }
  function saveView() {
    try { sessionStorage.setItem(sessionKey,JSON.stringify({date:jst,flight,adjustments})); }
    catch { /* 개인정보 보호 모드 */ }
  }
  function selectCourse(id, date) {
    S.course = courses.find(c => c.id === id) || courses[0];
    S.courseDay = S.course.days.find(d => d.date === date) || S.course.days[1];
  }
  function savedDay(date) {
    for (const course of courses) {
      const d = course.days.find(d => d.date === date);
      if (!d) continue;
      const day = dayVariants(d).find(v => v.id === saved[date]);
      if (day) return {course, day};
    }
  }
  // 하루에 한 코스만 선택한다. 다른 날짜의 선택은 공유 링크와 탭 이동 시에도 유지한다.
  function selectVariant(date, id) {
    const base = courses[0].days.find(d => d.date === date);
    for (const v of base.alternatives || []) {
      if (v.id === id) options.add(v.id); else options.delete(v.id);
    }
  }
  for (const d of courses[0].days) {
    const variants = d.alternatives || [];
    const fromLink = params.get("courses") || variants.some(v => params.has(v.id));
    selectVariant(d.date, fromLink ? variants.find(v => params.get(v.id) === "1")?.id : saved[d.date]);
  }
  selectCourse(params.get("courses") || savedDay(courses[0].days[1].date)?.course.id, params.get("day") || jst);

  function openDayCourse(date) {
    const choice = savedDay(date);
    const tuesday = date === courses[0].days[1].date;
    selectCourse(tuesday && choice ? choice.course.id : S.course.id, date);
    if (choice) selectVariant(date, choice.day.id);
  }

  function shortcut(date) {
    const base = S.course.days.find(d => d.date === date);
    if (!base) return "";
    const choice = savedDay(date);
    const d = choice?.day || courseVariant(base,options);
    const t = timetable(d,adjustments[d.id]);
    const duration = t ? clock(t.start)+" – "+clock(t.end) : d.duration;
    const title = d.airport ? "숙소 출발 시각 계산" : duration;
    // 담은 코스가 없으면 아래 타임라인(최종 일정)이 그날 일정이다. 다른 경로를 내세우지 않고 비교로만 안내한다.
    const head = choice ? `저장한 코스 · ${esc(title)}<b>${esc(d.route)}</b>`
      : d.airport ? `공항 · ${esc(title)}<b>항공편 시각을 넣어 호텔 출발 시각 확인</b>`
      : `다른 코스 비교<b>일정을 바꾸고 싶을 때 · 추천 코스 탭</b>`;
    const rain = !choice && (base.alternatives || []).find((v) => v.id === "indoor");
    return `<section class="day-link card">
      <button type="button" class="course-shortcut" data-tab="courses">${icon("route")}
        <span>${head}</span>
        <span class="live-stop" hidden></span><i aria-hidden="true">›</i></button>
      ${rain ? `<button type="button" class="course-shortcut" data-tab="courses" data-variant="${rain.id}">${icon("warn")}<span>비가 오면<b>${esc(rain.route)}</b></span><i aria-hidden="true">›</i></button>` : ""}
      ${choice ? `<details class="day-schedule"><summary>${t?.delay ? "조정한 시간표 · +"+t.delay+"분" : "시간표 보기"}</summary>
        <ol>${(t?.stops || d.stops).map((s,i)=>`<li><button type="button" data-go-stop="${i}">
          <b>${esc(s.time)}</b>${t && !s.mins ? `<s>${esc(s.name)} 생략</s>` : esc(s.name)}<i aria-hidden="true">›</i>
        </button></li>`).join("")}</ol></details>` : ""}
    </section>`;
  }

  // 저장한 코스의 당일 시간표만 갱신한다. 열린 상세, 포커스, 스크롤은 그대로 둔다.
  function markCurrentStop() {
    if (S.tab !== "day" && S.tab !== "courses") return;
    const now = new Date(Date.now() + 9 * 3600e3);
    const date = now.toISOString().slice(0,10);
    const selected = S.tab === "day" ? savedDay(S.day)?.day : courseVariant(S.courseDay,options);
    const today = selected?.date === date && saved[date] === selected.id;
    const minute = now.getUTCHours()*60 + now.getUTCMinutes();
    const active = today && window.CourseTime.activeStop(timetable(selected,adjustments[selected.id]), minute);
    const shortcut = document.querySelector(".course-shortcut");
    if (shortcut) {
      const label = shortcut.querySelector(".live-stop");
      shortcut.querySelector("span").hidden = !!active;
      label.hidden = !active;
      if (active) {
        label.innerHTML = `일정상 ${active.label} · ${active.stop.time}<b>${esc(active.stop.name)}</b>`;
        shortcut.dataset.goStop = active.index;
      } else delete shortcut.dataset.goStop;
    }
    const last = document.querySelector(".stop-time[data-now]");
    if (last) delete last.dataset.now;
    const current = active && document.querySelector(`[data-stop="${active.index}"] .stop-time`);
    if (current) current.dataset.now = active.label;
  }
  const cityOf = (day) => (day.city === "kyoto" && day.sleep === "osaka" ? "move" : day.city);
  const cityKo = (day) => (cityOf(day) === "move" ? "교토 → 오사카" : day.sleep ? (HB[day.city] || {}).city : "귀국");

  // 장소 데이터를 쓰는 화면에서만 읽는다. 로딩이 끝나도 사용 중인 메모와 시간표는 유지한다.
  let placesLoading = false;
  let placesFailed = false;
  function needsPlaces() {
    if (S.tab === "courses") return false;
    if (S.tab === "fav") return fav.size > 0;
    const picks = TripLib.loadPicks(localStorage);
    if (S.tab === "prep") return Object.values(picks).some(Boolean);
    return TripLib.chooseSlots().some(slot => slot.date === S.day &&
      (picks[TripLib.slotKey(slot)] || (slot.meal === "dinner" && TripLib.loadCmp(localStorage,slot).length)));
  }
  async function loadPlacesIfNeeded() {
    if (dataReady || placesLoading || !needsPlaces()) return;
    placesLoading = true;
    placesFailed = false;
    try {
      await loadScript("data/restaurants.js");
      indexPlaces();
    } catch {
      placesFailed = true;
      toast("저장한 가게를 불러오지 못했어요");
    } finally {
      placesLoading = false;
    }
    renderBar();
    if (S.tab === "day") {
      const day = P.days.find(d=>d.d===S.day);
      $("dayMeals").innerHTML = renderChosen(day) + renderCompare(day);
    } else if (S.tab === "fav") renderFav();
    else if (S.tab === "prep") renderPrep();
  }

  // ---------- 바
  function renderBar() {
    const nf = dataReady ? [...fav].filter((id) => BY.has(id)).length : fav.size;
    $("tabs").innerHTML = [["day", "일정"], ["courses", "추천 코스"], ["fav", `찜${nf ? " " + nf : ""}`], ["prep", "준비"]].map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${esc(t)}</button>`).join("");
    $("dayRow").hidden = S.tab !== "day";
    if (S.tab !== "day") return;
    $("dpills").innerHTML = P.days.map((d, i) => {
      const x = md(d.d);
      const place = cityOf(d) === "move" ? "이동" : savedDay(d.d)?.day.name || cityKo(d);
      return `<button type="button" class="dpill${d.d === jst ? " today" : ""}" role="tab" data-day="${d.d}" aria-selected="${S.day === d.d}" aria-label="${i+1}일차 · ${dLabel(d.d)} · ${esc(place)}">
        <b>${x.d} ${WK[x.w]}</b><span>${esc(place)}</span></button>`;
    }).join("");
  }

  // ---------- 일정: 하루
  // ---------- 커버: 여행 제목 · D-day · 도시 경로
  function renderCover() {
    const dd = Math.round((new Date(first + "T00:00:00") - new Date(jst + "T00:00:00")) / 864e5);
    const di = P.days.findIndex((d) => d.d === jst);
    const badge = dd > 0 ? `D-${dd}` : di >= 0 ? `여행 ${di + 1}일차` : "여행 끝";
    $("cover").innerHTML = `<div class="cv-in">
      <h1>${esc(P.title)}</h1>
      <span>${dLabel(first)} – ${dLabel(last)}</span><b>${badge}</b>
    </div>`;
  }

  // ---------- 그날 동선 미니 지도 (숙소 → 내 동선 → 숙소)
  let mini = null;
  let mapScripts;
  function loadMapScripts() {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "assets/vendor/maplibre/maplibre-gl.css";
    document.head.appendChild(css);
    return Promise.all([
      loadScript("assets/vendor/leaflet/leaflet.js"),
      loadScript("assets/vendor/maplibre/maplibre-gl.js"),
    ]).then(()=>loadScript("assets/vendor/maplibre/leaflet-maplibre-gl.js"));
  }
  async function drawMini(day, stops, courseMap = false, meals = []) {
    if (mini) { mini.remove(); mini = null; }
    const el = $("mini");
    if (!el) return;
    if (!mapScripts) mapScripts = loadMapScripts();
    try { await mapScripts; } catch { mapScripts = null; }
    if (el !== $("mini")) return;
    if (!window.L) { el.hidden = true; return; }
    const hs = courseMap ? [] : [...new Set([day.city, day.sleep].filter(Boolean))].map((k) => HB[k]).filter(Boolean);
    const pins = stops.length ? [] : day.pins || [];
    const pts = [...hs.map((h) => ({ lat: h.lat, lng: h.lng, h })), ...stops, ...pins, ...meals];
    if (!pts.length) return;
    mini = L.map(el, { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false, attributionControl: false });
    // 지도 위치를 먼저 정해야 벡터 지도 레이어가 붙음
    const b = L.latLngBounds(pts.map((p) => [p.lat, p.lng]));
    pts.length === 1 ? mini.setView(b.getCenter(), 15) : mini.fitBounds(b, { padding:[18,18], maxZoom: 15 });
    const DARK = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const glOK = window.TripLib.canUseVectorMap();
    if (glOK) {
      const gl = L.maplibreGL({ style: `https://tiles.openfreemap.org/styles/${DARK ? "dark" : "liberty"}`, interactive: false, keyboard: false }).addTo(mini).getMaplibreMap();
      gl.on("styledata", () => { try { (gl.getStyle().layers || []).forEach((ly) => { if (ly.type === "symbol" && ly.layout && ly.layout["text-field"] && JSON.stringify(ly.layout["text-field"]).includes("name")) gl.setLayoutProperty(ly.id, "text-field", ["coalesce", ["get", "name:ko"], ["get", "name:ja"], ["get", "name"], ["get", "name:en"]]); }); } catch (e) { /* */ } });
    } else L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png").addTo(mini);
    if (courseMap) {
      L.control.attribution({prefix:false}).addAttribution("© OpenStreetMap" + (glOK ? " · OpenFreeMap" : "")).addTo(mini);
    }
    hs.forEach((h) => L.marker([h.lat, h.lng], { icon: L.divIcon({ className: "", html: `<div class="mh ${h.id}">${icon("bed")}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }), interactive: false, keyboard: false }).addTo(mini));
    pins.forEach((s) => L.marker([s.lat, s.lng], { icon: L.divIcon({ className: "", html: `<div class="mp"></div><span class="mpl">${esc(s.n)}</span>`, iconSize: [14, 14], iconAnchor: [7, 7] }), interactive: false, keyboard: false }).addTo(mini));
    if (pins.length > 1) L.polyline(pins.map((s) => [s.lat, s.lng]), { color: "#c23a4b", weight: 3, opacity: .6, dashArray: "2 6" }).addTo(mini);
    stops.forEach((s, i) => L.marker([s.lat, s.lng], { icon: L.divIcon({ className: "", html: `<div class="ms">${i + 1}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] }), interactive: false, keyboard: false }).addTo(mini));
    meals.forEach((s) => L.marker([s.lat, s.lng], { icon: L.divIcon({ className: "", html: '<div class="ms eat">🍽</div>', iconSize: [24, 24], iconAnchor: [12, 12] }), interactive: false, keyboard: false, zIndexOffset: 400 }).addTo(mini));
    const home = hs[hs.length - 1];
    if (stops.length) L.polyline([...(home ? [[home.lat, home.lng]] : []), ...stops.map((s) => [s.lat, s.lng]), ...(home ? [[home.lat, home.lng]] : [])], { color: "#1a5fd0", weight: 3, opacity: .75, dashArray: "6 7" }).addTo(mini);
    // 이름표가 겹치면 왼쪽으로 옮겨 보고, 그래도 겹치면 숨긴다(이름은 아래 줄에 다 있다)
    requestAnimationFrame(() => {
      const box = el.getBoundingClientRect(), kept = [];
      const bad = (l) => { const r = l.getBoundingClientRect(); return r.left < box.left || r.right > box.right || kept.some((k) => r.left < k.right && r.right > k.left && r.top < k.bottom && r.bottom > k.top); };
      el.querySelectorAll(".mpl").forEach((l) => {
        if (bad(l)) l.classList.add("left");
        if (bad(l)) l.classList.add("off"); else kept.push(l.getBoundingClientRect());
      });
    });
    if (hs.length === 2 && !stops.length && !pins.length) L.polyline(hs.map((h) => [h.lat, h.lng]), { color: "#c23a4b", weight: 3, opacity: .7, dashArray: "6 7" }).addTo(mini);
  }

  function dotsHtml(marks) {
    return `<span class="tdots">${(marks || []).map((m) => `<i class="td ${m.kind}${m.u ? " u" : ""}" role="img" aria-label="${esc(m.name)}" title="${esc(m.name)}">${m.day}</i>`).join("")}</span>`;
  }
  const dotsKey = '<p class="note-s">초록 = 영업 · 테두리만 = 평소엔 여는 날(연말 공지는 못 찾음) · 회색 줄 = 휴무 · 노랑 = 확인 필요</p>';
  function savedMealName(slot) {
    const key = TripLib.slotKey(slot);
    const days = (trip && trip.days) || [];
    for (let i = 0; i < days.length; i++) {
      const hit = (days[i].stops || []).find((s) => s && s.kind === "meal" && s.slot === key && s.n);
      if (hit) return hit.n;
    }
    return "";
  }
  function currentSlot() {
    const r = TripLib.readMeal(localStorage);
    return r.kind === "slot" ? r.slot : null;
  }
  function renderChosen(day) {
    const picks = TripLib.loadPicks(localStorage);
    const slots = TripLib.chooseSlots().filter(s => s.date === day.d && picks[TripLib.slotKey(s)]);
    if (!slots.length) return "";
    const cur = currentSlot();
    const cards = slots.map((slot) => {
      const id = picks[TripLib.slotKey(slot)];
      const r = id && BY.get(id);
      const h = HB[slot.hotel];
      const on = cur && TripLib.slotKey(cur) === TripLib.slotKey(slot) ? " on" : "";
      if (!r && id && !dataReady) {
        const saved = savedMealName(slot) || "고른 곳";
        return `<div class="slot${on}"><div class="slot-h"><b>${esc(slot.label)}</b><span>${esc(saved)}</span></div><span class="slot-b">${placesFailed ? "연결 후 일정을 다시 열어 주세요" : "가게 목록을 받는 중"}</span></div>`;
      }
      if (!r) return "";
      const card = TripLib.slotCard(r, h, slot);
      const mustTxt = r.reservation === "필수" ? "예약 필수" + (/전날/.test(String(r.booking_note || "")) ? "(전날까지)" : "") : "";
      const reserve = mustTxt ? `<span class="rdish">${esc(mustTxt)}</span>` : r.reservation === "권장" ? `<span class="rdish">예약 권장</span>` : "";
      return `<div class="slot${on}"><button type="button" class="slot-h" data-slot="${esc(TripLib.slotKey(slot))}"><b>${esc(slot.label)}${mustTxt ? " · " + mustTxt : r.reservation === "권장" ? " · 예약 권장" : ""}</b><span>${esc(r.name_ko)}</span></button>
        <a class="slot-b" href="./#${encodeURIComponent(r.id)}">${card.dish ? `<span class="rdish">🍴 ${esc(card.dish)}</span>` : ""}${reserve}${dotsHtml(card.marks)}${(card.marks.find((m) => m.date === slot.date) || {}).u ? `<span class="rdish ye">이날 연말 공지는 못 찾았어요. 가기 전에 전화해 보세요${r.phone ? ` · ${esc(TripLib.localPhone(r.phone))}` : ""}</span>` : ""}</a>
        <button type="button" class="linkbtn slot-x" data-clear="${esc(TripLib.slotKey(slot))}">빼기</button></div>`;
    }).join("");
    return cards ? `<div class="sec-h"><h2>내가 고른 식사</h2></div><div class="slots">${cards}</div>${dataReady ? dotsKey : ""}` : "";
  }
  function renderCompare(day) {
    const slot = TripLib.chooseSlots().find((s) => s.date === day.d && s.meal === "dinner");
    const ids = TripLib.loadCmp(localStorage, slot);
    if (!slot || !ids.length) return "";
    const rows = TripLib.compareRows(ids.map((id) => BY.get(id)).filter(Boolean), HB[slot.hotel], slot);
    if (!rows.length) return "";
    return `<div class="sec-h"><h2>내가 담은 저녁 후보</h2><small>${esc(slot.label)} · 도보 · 가격 · 예약 · 날짜 · 시킬 것</small></div><div class="cmp">${rows.map((c) => `<article class="card pad cmpc">
      <b>${esc(c.name)}</b>
      <div>🚶 ${c.walk == null ? "–" : c.walk + "분"} · ${esc(c.price || "가격 확인")} · ${esc(c.book || "예약 확인")}</div>
      ${dotsHtml(c.marks)}
      <div class="rdish">${c.dish ? "🍴 " + esc(c.dish) : ""}</div>
      <button type="button" class="btn pri sm" data-fill="${esc(c.id)}" data-slot="${esc(TripLib.slotKey(slot))}">이걸로</button>
    </article>`).join("")}</div>${dotsKey}`;
  }
  function stopsHtml(stops) {
    const legs = TripLib.legMinutes(stops);
    return `<ol class="stops">${stops.map((s, i) => `<li><span>${esc(s.n)}${s.kind === "meal" ? " · 식사" : ""}</span>${legs[i] ? `<small class="leg">다음까지 ${legs[i].min}분</small>` : ""}</li>`).join("")}</ol>`;
  }
  // 일정 글 속 가게 링크: 가게 카드가 오늘이 아니라 그 일정의 날짜·시각으로 영업을 보게 한다
  const dated = (it) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(it.t || ""), ds = P.days.find((d) => d.d === S.day)?.d;
    if (!m || !ds) return it.h;
    const h = +m[1], kind = h >= 11 && h < 16 ? "lunch" : h >= 18 ? "dinner" : "";
    return it.h.replace(/href="\.\/#((?:kyoto|osaka|kobe|nara)-\d+)"/g, (_, id) => `href="${TripLib.placeHref(id, ds, m[1].padStart(2, "0") + ":" + m[2], kind)}"`);
  };
  function renderDay() {
    const idx = P.days.findIndex((d) => d.d === S.day), day = P.days[idx];
    const tdays = (trip.days || []).filter((t) => t.date === day.d);
    const mine = tdays.flatMap((t) => t.stops || []);
    // 직접 넣은 장소가 있으면 내 동선, 고른 식사뿐이면 그날 일정 위에 식사를 얹는다
    const own = mine.some((s) => s.kind !== "meal"), stops = own ? mine : [], meals = own ? [] : mine;
    const sleep = day.sleep ? HB[day.sleep] : null;
    const prev = P.days[idx - 1], next = P.days[idx + 1];
    const picked = savedDay(day.d)?.day;
    // 12/28은 저녁 코스만 고른다. 다른 날은 추천 코스 탭에서 담은 코스가 그날 일정을 대신한다(비 오는 날 등).
    const swap = !!(picked && day.city !== "kyoto");
    const showRoute = !stops.length && picked?.pins?.length;
    const showMap = stops.length || day.pins?.length;
    let notes = day.items.map(it => {
      if (picked && day.city === "kyoto" && it.i === "🗺️") return {...it,h:esc(picked.route)};
      return it;
    });
    if (swap && !picked.airport) {
      notes = [{i:"⚠️",h:esc(picked.limit)},{i:"📸",h:esc(picked.tip)}];
    }
    // 일정 화면에서 '13시 배를 먼저'로 바꿔 뒀으면 여기에도 알려 준다
    if (day.d === "2026-12-29" && !picked && ls.get("matzip:boat13", 0) === 1) notes = [{ i: "🚢", h: "<b>일정에서 13시 배를 먼저 타는 순서로 바꿔 뒀어요</b> — 배 13:00~13:45 → 점심 13:50~14:40. 아래 12:45 점심·14:00 유람선 대신 이 순서로 보세요" }].concat(notes);
    if (picked?.id === "airport") notes = notes.filter(it => it.i !== "🎍");
    $("main").innerHTML = `
      <section class="dayhero ${cityOf(day)}">
        <div class="k">${idx + 1}일차 · ${dLabel(day.d)}${day.d === jst ? " · 오늘" : ""}</div>
        <h2>${esc(swap ? picked.title : day.title)}</h2>
        ${sleep ? `<span class="sl">${icon("bed")} ${esc(sleep.short)}</span>` : `<span class="sl">${icon("plane")} 귀국일</span>`}
      </section>
      ${shortcut(day.d)}
      ${PlanPhotos.gallery(swap ? picked.photos : day.photos, swap ? "동선 사진" : day.photoTitle || "사진으로 보는 일정")}
      <div id="dayMeals">${renderChosen(day)}${renderCompare(day)}</div>
      ${showRoute ? `<section class="minicard card saved-route">
        <div class="mini-cap"><strong>${icon("route")} ${day.city === "kyoto" ? "오사카 저녁" : "저장한 코스"} · 주요 지점</strong><small>점선은 방문 순서예요</small></div>
        <div id="mini" class="mini" aria-hidden="true"></div>
        <ol>${picked.pins.map((p,i)=>`<li><b aria-hidden="true">${i+1}</b>${esc(p.n)}</li>`).join("")}</ol>
      </section>` : showMap ? `<a class="minicard card" href="./#plan-go=${day.d}" aria-label="지도에서 이날 동선 보기">
        <div id="mini" class="mini" aria-hidden="true"></div>
        <div class="mini-cap"><span>${icon("route")} ${(stops.length ? stops : day.pins).map(s=>esc(s.n)).join(" → ")}${meals.length ? ` · 🍽 ${meals.map((s) => esc(s.n)).join(", ")}` : ""}</span><b>지도 보기 ›</b></div>
      </a>` : ""}
      <div class="sec-h"><h2>${swap && !picked.airport ? "동선 팁" : "타임라인"}</h2></div>
      <ol class="tl card">${notes.map((it) => `<li><span class="ti">${iconFor(it.i)}</span><div class="tc">${it.t ? `<span class="tt">${esc(it.t)}</span>` : ""}${dated(it)}</div></li>`).join("")}</ol>
      ${mine.length ? `<div class="sec-h"><h2>내 동선</h2><small>맛집 지도에서 추가한 장소</small></div>
        <div class="card pad">${stopsHtml(mine)}
          <div class="btnrow"><a class="btn sec sm" href="./#plan-trip=${day.d}">${icon("edit")} 편집</a><a class="btn pri sm" href="./#plan-go=${day.d}">${icon("map")} 지도 보기</a></div>
        </div>` : `<div class="btnrow"><a class="btn sec sm" href="./#plan-trip=${day.d}">${icon("map")} 지도에서 갈 곳 추가</a></div>`}
      <div class="sec-h"><h2>메모</h2><small>이 기기에 저장</small></div>
      <div class="card pad" style="padding-top:6px"><textarea class="memo" data-memo="${day.d}" placeholder="예약 시간, 일행 의견, 꼭 살 것…">${esc(memo[day.d] || "")}</textarea></div>
      <div class="pager">
        <button type="button" data-day="${prev ? prev.d : ""}" ${prev ? "" : "disabled"}>‹ ${prev ? `${idx}일차 ${md(prev.d).m}/${md(prev.d).d}` : "처음"}</button>
        <button type="button" data-day="${next ? next.d : ""}" ${next ? "" : "disabled"}>${next ? `${idx + 2}일차 ${md(next.d).m}/${md(next.d).d}` : "마지막"} ›</button>
      </div>`;
    drawMini(day, showRoute ? picked.pins : stops, !!showRoute, meals);
  }

  // ---------- 찜
  function renderFav() {
    if (fav.size && !dataReady) {
      $("main").innerHTML = `<p class="hint" role="status">${placesFailed ? "연결 후 찜을 다시 열어 주세요." : "찜한 가게를 불러오는 중…"}</p>`;
      return;
    }
    const list = [...fav].map((id) => BY.get(id)).filter(Boolean);
    if (!list.length) { $("main").innerHTML = `<div class="empty card" style="margin-top:10px">아직 찜한 가게가 없어요.<br>맛집 지도나 호텔 근처에서 ♡ 를 누르면 여기에 모여요.<div class="btnrow"><a class="btn sec sm" href="near.html">호텔 근처 보기</a><a class="btn sec sm" href="./">맛집 지도</a></div></div>`; return; }
    const regs = D.regions || {}, groups = {};
    list.forEach((r) => { (groups[r.region] = groups[r.region] || []).push(r); });
    const ourHotel = (r) => HOTELS.find((h) => h.region === r.region && h.sections.some((s) => s.items.some((it) => it.id === r.id)));
    $("main").innerHTML = Object.entries(groups).map(([k, rs]) => {
      const days = P.days.filter((d) => d.city === k || d.sleep === k);
      return `<div class="sec-h"><h2>${esc((regs[k] || {}).ko || k)}</h2><small>${rs.length}곳${days.length ? " · 칸 = 우리 날짜 영업" : ""}</small></div>
      <ul class="list card">${rs.sort((a, b) => (b.tabelog_score || 0) - (a.tabelog_score || 0)).map((r) => {
        const oh = ourHotel(r);
        const href = oh ? `near.html#${oh.id}/${encodeURIComponent(r.id)}` : `./#${encodeURIComponent(r.id)}`;
        return `<li><a class="row compact" href="${href}"><span class="av">${esc((CAT[r.category] || {}).emoji || "📍")}</span>
          <span class="rb"><span class="rt"><b>${esc(r.name_ko)}</b></span><span class="rm">${r.dish ? "🍴 " + esc(r.dish) : esc(r.category)}${r.area ? " · " + esc(r.area) : ""}${r.tabelog_score ? " · 타베로그 " + r.tabelog_score.toFixed(2) : ""}${r.google_rating ? " · 구글 " + Number(r.google_rating).toFixed(1) : ""}</span></span>
          <span class="dds">${days.map((d) => { const st = dayStatus(r, d.d); return `<i class="dd ${st.u ? "u" : st.s}" role="img" aria-label="${dLabel(d.d)} ${st.u ? "평소 " : ""}${esc(st.t)}" title="${dLabel(d.d)} ${st.u ? "평소 " : ""}${esc(st.t)}">${md(d.d).d}</i>`; }).join("")}</span></a></li>`;
      }).join("")}</ul>`;
    }).join("") + '<p class="note-s">초록 = 영업 · 테두리만 = 평소엔 여는 날(연말 공지는 못 찾음) · 회색 줄 = 휴무 · 노랑 = 확인 필요. 누르면 호텔 근처(우리 추천 가게) 또는 맛집 지도에서 열려요.</p>';
  }

  // ---------- 준비
  function renderPrep() {
    const checks = P.checks.map((c, key) => ({key, text:ckText(c)}));
    for (const {date} of courses[0].days) {
      const picked = savedDay(date)?.day;
      if (picked) checks.push({key:"route-" + picked.id, text:dLabel(date) + " " + picked.check});
    }
    const party = Math.min(6, Math.max(1, +ls.get("matzip:party", 2) || 2));
    const picks = TripLib.loadPicks(localStorage);
    const pickIds = Object.values(picks);
    const calls = (window.TripLib ? TripLib.callTargets(D.restaurants, { chosen: true, saved: pickIds }) : []).slice().sort((a, b) => String(a.name_ko).localeCompare(b.name_ko, "ko"));
    const callGroups = [];
    calls.forEach((r) => {
      const pickedKey = Object.keys(picks).find((k) => picks[k] === r.id);
      const slot = (pickedKey && TripLib.slotByKey(pickedKey)) || TripLib.callSlot(r);
      const key = slot.date + slot.meal;
      let g = callGroups.find((x) => x.key === key);
      if (!g) { g = { key, slot, rows: [] }; callGroups.push(g); }
      g.rows.push(r);
    });
    callGroups.sort((a, b) => a.slot.date.localeCompare(b.slot.date) || String(a.slot.time).localeCompare(String(b.slot.time)));
    const extraDays = (trip.days || []).filter((t) => (t.stops || []).length && (!t.date || t.date < first || t.date > last));
    $("main").innerHTML = `
      <div class="alert warn" style="margin-top:10px"><b>연말 운영 확인</b> · 시간 지정권, 연말 휴관과 교통편을 먼저 확인하세요.</div>
      <div class="sec-h"><h2>우리 숙소</h2></div>
      <div class="hrow">${HOTELS.map(h=>`<div class="hc ${h.id}"><span>${esc(h.city)} · ${esc(h.when)}</span><b>${esc(h.name)}</b><em>체크아웃 ${esc(h.checkout)}</em></div>`).join("")}</div>
      <div class="sec-h"><h2>출발 전 체크</h2><small>${checks.filter(c => ckOn(c.key)).length}/${checks.length}</small></div>
      <ul class="list card ck">${checks.map(({key,text}) => `<li class="${ckOn(key) ? "done" : ""}"><label><input type="checkbox" data-check="${key}" ${ckOn(key) ? "checked" : ""}><span>${esc(text)}</span></label></li>`).join("")}</ul>
      ${callGroups.length ? `<div class="sec-h"><h2>고른 칸에 걸 전화</h2><small>예약 필수 · 예약 권장 · 연말에 여는지 확인</small></div>
      <div class="card pad partyline"><label>인원 <select id="party" aria-label="인원">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}"${n === party ? " selected" : ""}>${n}</option>`).join("")}</select>명</label><span>호텔 프런트에 이 화면을 보여 주고 전화를 부탁하는 게 가장 확실해요. 문장에는 그 집이 여는 시각과 인원이 들어 있어요.</span></div>
      ${callGroups.map((g) => `<div class="sec-h"><h2>${esc(g.slot.label)}</h2><small>${g.rows.length}곳</small></div><ul class="list card calls">${g.rows.map((r) => {
        const why = r.reservation === "필수" ? "예약 필수" : r.reservation === "권장" ? "예약 권장" : "연말에 여는지 확인";
        const pickedKey = Object.keys(picks).find((k) => picks[k] === r.id);
        const sent = window.TripLib.callSentence(r, party, pickedKey ? TripLib.slotByKey(pickedKey) : null);
        const ja = window.TripLib.pointJa(r);
        return `<li><div class="call"><div><b>${esc(r.name_ko)}</b><span class="rm">${why}${r.dish ? " · 🍴 " + esc(r.dish) : ""}${ja ? " · " + esc(ja) : ""}</span><p class="sent" lang="ja">${esc(sent)}</p></div><a href="tel:${esc(String(r.phone).replace(/[^\d+]/g, ""))}">📞 ${esc(window.TripLib.localPhone(r.phone))}</a></div></li>`;
      }).join("")}</ul>`).join("")}` : ""}
      <div class="sec-h"><h2>이동 요약</h2></div>
      <ul class="list card mv">${P.moves.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join("")}</ul>
      ${extraDays.length ? `<div class="sec-h"><h2>날짜 안 정한 내 동선</h2></div><div class="card pad">${extraDays.map((t) => `<div style="font-size:14px;line-height:1.6">${esc((t.stops || []).map((s) => s.n).join(" → "))}</div>`).join("")}<div class="btnrow"><a class="btn sec sm" href="./#plan-trip">✏️ 맛집 지도에서 날짜 정하기</a></div></div>` : ""}
      <p class="note-s">숙소를 어떻게 골랐는지(권역 추천·가격 비교)는 <a href="hotels.html">숙소 비교 기록</a>에 남겨 뒀어요.</p>`;
  }

  function keepFocus(draw) {
    const el = document.activeElement, d = el && el !== document.body && el.dataset;
    const key = d && Object.keys(d)[0], sel = key && `[data-${key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}="${CSS.escape(d[key])}"]`;
    draw();
    if (sel && !el.isConnected) { const next = document.querySelector(sel); if (next) next.focus({ preventScroll: true }); }
  }
  function render(scrollTop) { keepFocus(() => paint(scrollTop)); }
  function paint(scrollTop) {
    document.body.classList.toggle("browsing-courses", S.tab === "courses");
    loadPlacesIfNeeded();
    renderBar();
    if (S.tab !== "day" && mini) { mini.remove(); mini = null; }
    if (S.tab === "courses") {
      setDay(S.courseDay.date);
      $("main").innerHTML = window.renderCourses(S.course,S.courseDay,options,flight,saved,adjustments);
      const hash = new URLSearchParams({courses:S.course.id,day:S.courseDay.date});
      for (const key of options) hash.set(key,"1");
      history.replaceState(null,"","#"+hash);
    } else {
      ({ day: renderDay, fav: renderFav, prep: renderPrep })[S.tab]();
      history.replaceState(null, "", S.tab === "day" ? "#d=" + S.day : "#" + S.tab);
    }
    markCurrentStop();
    if (scrollTop) window.scrollTo({ top: Math.min(window.scrollY, document.querySelector(".cover").offsetHeight) });
  }

  function toast(text, undo) {
    const el = $("toast");
    clearTimeout(toast.t);
    el.textContent = text;
    if (undo) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "되돌리기";
      button.onclick = undo;
      el.append(button);
    }
    el.hidden = false;
    toast.t = setTimeout(() => { el.hidden = true; }, undo ? 6000 : 1600);
  }

  function writeCourse(date, id) {
    const next = readSaved();
    if (id) next[date] = id; else delete next[date];
    try { localStorage.setItem(selectionKey, JSON.stringify(next)); }
    catch { toast("기기 저장 공간을 확인해 주세요."); return false; }
    saved = next;
    return true;
  }

  function toggleCourse(button) {
    const day = courseVariant(S.courseDay, options);
    const previous = readSaved()[day.date];
    const next = previous === day.id ? undefined : day.id;
    if (next && button.dataset.fixed && !confirm(`${dLabel(day.date)}에는 ${button.dataset.fixed} 예약이 있어요.\n상세계획의 이날을 "${day.name}" 코스로 바꿀까요? (여행 일정 페이지는 그대로예요)`)) return;
    if (!writeCourse(day.date, next)) return;
    setDay(day.date);
    refreshCourse(button, "[data-save-course]");
    if (!previous) {
      toast(dLabel(day.date) + " · " + day.name + " 코스로 바꿨어요. 이 폰의 상세계획에만 적용되고 여행 일정은 그대로예요");
      return;
    }
    toast(next ? day.name + " 코스로 변경" : "원래 일정으로 돌렸어요", () => {
      if (readSaved()[day.date] !== next) { toast("이미 다른 코스를 저장했어요."); return; }
      if (!writeCourse(day.date, previous)) return;
      if (S.tab === "courses" && S.courseDay.date === day.date) openDayCourse(day.date);
      render();
      toast(dLabel(day.date) + " 일정을 되돌렸어요");
    });
  }
  function jump(id) {
    $(id).focus({preventScroll:true});
    $(id).scrollIntoView({block:"start"});
  }
  function changeDelay(field,value,control) {
    const day = courseVariant(S.courseDay, options);
    adjustments[day.id] = {from:0,...adjustments[day.id],[field]:value};
    saveView();
    refreshCourse(control, field === "from" ? "#adjustFrom" : `[data-delay="${value}"]`);
  }
  // 다시 그린 후에도 펼친 경로, 키보드 포커스와 화면 위치를 유지한다.
  function refreshCourse(control, selector) {
    const opened = [...document.querySelectorAll(".course-detail details")].map(el=>el.open);
    const before = control.getBoundingClientRect().top;
    render();
    document.querySelectorAll(".course-detail details").forEach((el,i)=>{ el.open=opened[i]; });
    const current = document.querySelector(selector);
    current.focus({preventScroll:true});
    window.scrollBy(0,current.getBoundingClientRect().top-before);
  }
  $("main").addEventListener("input", e => {
    if (!e.target.matches("#flightTime, #flightTerminal")) return;
    flight.time = $("flightTime").value;
    flight.terminal = $("flightTerminal").value;
    saveView();
    $("flightAdvice").textContent = airportAdvice(flight.time, flight.terminal, options.has("market"));
  });
  $("main").addEventListener("change", e => {
    if (e.target.id === "adjustFrom") changeDelay("from",Number(e.target.value),e.target);
  });
  document.addEventListener("click", (e) => {
    const review = e.target.closest(".course-review summary");
    if (review) {
      requestAnimationFrame(() => {
        if (!review.parentElement?.open) return;
        const rows = review.nextElementSibling;
        const nav = document.querySelector(".gnav");
        const bottom = getComputedStyle(nav).position === "fixed" ? nav.getBoundingClientRect().top : window.innerHeight;
        if (rows.getBoundingClientRect().bottom > bottom) review.scrollIntoView({block:"start"});
      });
      return;
    }
    const delay = e.target.closest("[data-delay]");
    if (delay) { changeDelay("delay", Number(delay.dataset.delay), delay); return; }
    if (e.target.closest("[data-timeline]")) { jump("courseTimeline"); return; }
    const save = e.target.closest("[data-save-course]");
    if (save) { toggleCourse(save); return; }
    const option = e.target.closest("[data-course]");
    if (option) {
      selectCourse(option.dataset.course, S.courseDay.date);
      const index = Number(option.dataset.courseOption ?? option.dataset.alt);
      selectVariant(S.courseDay.date, dayVariants(S.courseDay)[index].id);
      render();
      const active = $("courseChoices").querySelector('[aria-pressed="true"]');
      active.focus({preventScroll:true});
      if (option.hasAttribute("data-compare")) active.scrollIntoView({block:"start"});
      return;
    }
    const dayButton = e.target.closest("[data-course-day]");
    if (dayButton || e.target.closest("[data-back-to-courses]")) {
      if (dayButton) {
        selectCourse(S.course.id,dayButton.dataset.courseDay);
        render();
      }
      const active = document.querySelector('.course-days [aria-pressed="true"]');
      active.focus({preventScroll:true});
      if (!dayButton) active.scrollIntoView({block:"start"});
      return;
    }
    const go = e.target.closest("[data-go-stop]");
    const tb = e.target.closest("[data-tab]");
    if (tb || go) {
      const fromDay = S.tab === "day";
      S.tab = go ? "courses" : tb.dataset.tab;
      fav = new Set(TripLib.readIds(localStorage, "matzip:fav"));
      if (fromDay && S.tab === "courses" && S.course.days.some(d=>d.date===S.day)) {
        openDayCourse(S.day);
        if (tb && tb.dataset.variant) selectVariant(S.day, tb.dataset.variant);
      }
      render(true);
      if (go) {
        const stop = document.querySelector(`[data-stop="${go.dataset.goStop}"]`);
        stop.open = true;
        stop.querySelector("summary").focus({preventScroll:true});
        stop.scrollIntoView({block:"start"});
      }
      return;
    }
    const fill = e.target.closest("[data-fill]");
    if (fill) {
      const slot = TripLib.slotByKey(fill.dataset.slot);
      const r = BY.get(fill.dataset.fill);
      if (slot && r) {
        const res = TripLib.commitPick(localStorage, TripLib.readTrip(localStorage), slot, { n: r.name_ko, lat: r.lat, lng: r.lng, id: r.id });
        if (res.ok) { trip = res.trip; ls.set("matzip:trip", trip); TripLib.writeMeal(localStorage, slot); toast(`${slot.label} · ${r.name_ko}`); }
      }
      render(true); return;
    }
    const clr = e.target.closest("[data-clear]");
    if (clr) {
      const slot = TripLib.slotByKey(clr.dataset.clear);
      if (slot) {
        const res = TripLib.commitPick(localStorage, TripLib.readTrip(localStorage), slot, null);
        if (res.ok) { trip = res.trip; ls.set("matzip:trip", trip); toast(`${slot.label}에서 뺐어요`); }
      }
      render(true); return;
    }
    const sl = e.target.closest("[data-slot]");
    if (sl) {
      const slot = TripLib.slotByKey(sl.dataset.slot);
      if (slot) TripLib.writeMeal(localStorage, slot);
      render(true); return;
    }
    const dy = e.target.closest("[data-day]"); if (dy && dy.dataset.day) { setDay(dy.dataset.day); render(true); }
  });
  // 뒤로 가기로 되살아난 화면이거나 다른 탭에서 바꿨으면 찜·고른 끼니·체크를 다시 읽는다
  function resync() {
    trip = TripLib.readTrip(localStorage);
    fav = new Set(TripLib.readIds(localStorage, "matzip:fav"));
    const mine = {}; dirty.forEach((k) => { mine[k] = memo[k] || ""; });
    memo = Object.assign(ls.get(MEMO, {}), mine);
    const saved = ls.get(CHECK, {});
    Object.keys(ckSaved).forEach((k) => delete ckSaved[k]); Object.assign(ckSaved, saved);
    if (!/^(TEXTAREA|INPUT|SELECT)$/.test((document.activeElement || {}).tagName || "")) render();
  }
  window.addEventListener("pageshow", (e) => { if (e.persisted) resync(); });
  window.addEventListener("storage", (e) => { if (!e.key || ["matzip:trip", "matzip:fav", "matzip:picks", CHECK, MEMO].includes(e.key)) resync(); });
  let mT;
  const dirty = new Set(); // 이 탭에서 고친 날짜만 저장한다. 다른 탭에서 적은 메모를 덮어쓰지 않게
  function saveMemo() {
    clearTimeout(mT);
    if (!dirty.size) return;
    const m = ls.get(MEMO, {});
    dirty.forEach((k) => { if (memo[k]) m[k] = memo[k]; else delete m[k]; });
    dirty.clear(); memo = m;
    toast(ls.set(MEMO, m) ? "메모 저장됨" : "메모를 저장하지 못했어요. 폰 저장 공간을 확인해 주세요");
  }
  window.addEventListener("pagehide", saveMemo);
  document.addEventListener("input", (e) => {
    const k = e.target.dataset && e.target.dataset.memo;
    if (!k) return;
    memo[k] = e.target.value; if (!memo[k]) delete memo[k]; dirty.add(k);
    clearTimeout(mT); mT = setTimeout(saveMemo, 600);
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "party") { ls.set("matzip:party", +e.target.value || 2); if (S.tab === "prep") renderPrep(); return; }
    const k = e.target.dataset && e.target.dataset.check;
    if (k == null) return;
    const before = ckSaved[k];
    ckSaved[k] = e.target.checked;
    if (!ls.set(CHECK, ckSaved)) { if (before === undefined) delete ckSaved[k]; else ckSaved[k] = before; e.target.checked = !e.target.checked; toast("저장하지 못했어요. 폰 저장 공간을 확인해 주세요"); return; }
    e.target.closest("li").classList.toggle("done", e.target.checked);
    if (S.tab === "prep") { renderPrep(); const box = document.querySelector(`[data-check="${CSS.escape(k)}"]`); if (box) box.focus({ preventScroll: true }); }
  });
  // 일정: 옆으로 넘겨 날짜 이동
  (() => {
    let x0 = null, y0 = null;
    $("main").addEventListener("touchstart", (e) => { if (S.tab !== "day" || e.target.closest("textarea, .dpills, .trip-shots")) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    $("main").addEventListener("touchend", (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const i = P.days.findIndex((d) => d.d === S.day), n = P.days[i + (dx < 0 ? 1 : -1)];
      if (n) { setDay(n.d); render(true); }
    }, { passive: true });
  })();
  window.addEventListener("scroll", () => $("bar").classList.toggle("scrolled", window.scrollY > 40), { passive: true });

  // 시작: #d=2026-12-29 / #fav / #prep (예전 링크 #d-2026-12-29 도)
  const h = location.hash.slice(1), m = h.match(/^d[=-](\d{4}-\d{2}-\d{2})$/);
  if (m && P.days.some((d) => d.d === m[1])) setDay(m[1]);
  else if (params.has("courses")) S.tab = "courses";
  else if (h === "fav" || h === "prep") S.tab = h;
  renderCover();
  setInterval(markCurrentStop,60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) markCurrentStop(); });
  window.PlanPhotos.init($("photoViewer"));
  if ($("saveTrip")) $("saveTrip").addEventListener("click", saveForTrip);
  render();
  async function saveForTrip() {
    const prog = $("saveProg"), btn = $("saveTrip");
    if (!window.caches) { prog.textContent = "https로 열어야 이 기기에 저장됩니다."; return; }
    btn.disabled = true;
    try { await downloadTrip(prog); }
    catch { prog.textContent = "저장을 끝내지 못했어요. 기기 저장 공간과 연결을 확인한 뒤 다시 시도해 주세요."; }
    finally { btn.disabled = false; }
  }
  async function downloadTrip(prog) {
    prog.textContent = "준비하는 중 · 신호가 약하면 1분쯤 걸려요";
    const r = await TripLib.saveForTrip({ photos: window.PlanPhotos.files, onTick: (done, total) => { prog.textContent = `저장 ${done}/${total} · 타일 상한 ${TripLib.TILE_CAP}`; } });
    prog.textContent = TripLib.saveSummary(r, "일정 사진");
  }
})();
