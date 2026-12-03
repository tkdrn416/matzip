/* 상세계획 — 앱 스타일: [일정 · 찜 · 준비] 탭, 일정은 하루씩(날짜 칩·옆으로 넘기기)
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
  const { esc, md, dLabel, dayStatus, dist, walkMin, icon, iconFor } = window.TripLib;
  const $ = (id) => document.getElementById(id);
  const ls = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 개인정보 보호 모드 */ } },
  };
  const MEMO = "matzip:plan-memo", CHECK = "matzip:plan-check2";
  const nowJ = new Date(Date.now() + 9 * 3600e3);
  const jst = nowJ.toISOString().slice(0, 10);
  const minNow = nowJ.getUTCHours() * 60 + nowJ.getUTCMinutes();
  const first = P.days[0].d, last = P.days[P.days.length - 1].d;
  const WK = "일월화수목금토";

  let trip = ls.get("matzip:trip", { days: [] });
  let fav = new Set(ls.get("matzip:fav", []));
  const memo = ls.get(MEMO, {});
  // 체크 상태: 사용자가 바꾼 것만 저장, 나머지는 데이터의 done 값
  const ckSaved = ls.get(CHECK, {});
  const ckOn = (i) => (i in ckSaved ? ckSaved[i] : !!(P.checks[i] && P.checks[i].done));
  const ckText = (c) => (typeof c === "string" ? c : c.t);
  const bootMeal = window.TripLib.ensureMeal(localStorage, { date: jst, min: minNow });
  const inPlan = (d) => P.days.some((x) => x.d === d);
  const S = { tab: "day", day: bootMeal && inPlan(bootMeal.date) ? bootMeal.date : (inPlan(jst) ? jst : first) };
  function setDay(date) {
    if (!P.days.some((d) => d.d === date)) return;
    S.day = date;
  }
  function slotHref(slot) {
    const focus = TripLib.slotFocus(slot);
    if (TripLib.namedSlot(slot) || (focus && focus.region === "nara")) return "./#slot=" + encodeURIComponent(TripLib.slotKey(slot));
    return "near.html#" + slot.hotel;
  }

  // 호텔 근처 추천 가게 중 그날 쉬는 곳 / 연말 확인 필요한 곳 (체크아웃 날엔 아침·라멘·카페만)
  function closedPicks(hid, ds) {
    const h = HB[hid]; if (!h) return { x: [], w: [] };
    const x = [], w = [];
    const secs = ds === h.co ? h.sections.filter((s) => ["morning", "ramen", "cafe"].includes(s.k)) : h.sections;
    secs.forEach((s) => s.items.forEach((it) => {
      const r = BY.get(it.id); if (!r || r.extra) return;
      const st = dayStatus(r, ds);
      if (st.s === "x") x.push(r); else if (st.s === "w") w.push(r);
    }));
    return { x, w };
  }
  const pickLink = (hid, r) => `<a href="near.html#${hid}/${encodeURIComponent(r.id)}">${esc(r.name_ko)}</a>`;
  const cityOf = (day) => (day.city === "kyoto" && day.sleep === "osaka" ? "move" : day.city);
  const cityKo = (day) => (cityOf(day) === "move" ? "교토 → 오사카" : day.sleep ? (HB[day.city] || {}).city : "귀국");

  // ---------- 바
  function renderBar() {
    const nf = [...fav].filter((id) => BY.has(id)).length;
    $("tabs").innerHTML = [["day", "일정"], ["fav", `찜${nf ? " " + nf : ""}`], ["prep", "준비"]].map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${esc(t)}</button>`).join("");
    $("dayRow").hidden = S.tab !== "day";
    $("dpills").innerHTML = P.days.map((d, i) => { const x = md(d.d); return `<button type="button" class="dpill${d.d === jst ? " today" : ""}" role="tab" data-day="${d.d}" aria-selected="${S.day === d.d}"><span>${i + 1}일차</span><b>${x.m}/${x.d}</b><span>${WK[x.w]} · ${esc(cityKo(d))}</span></button>`; }).join("");
    const on = $("dpills").querySelector('[aria-selected="true"]');
    const row = $("dpills");
    if (on && row && row.clientWidth) {
      const pad = 12;
      const left = on.offsetLeft - pad;
      const right = on.offsetLeft + on.offsetWidth + pad;
      if (left < row.scrollLeft) row.scrollLeft = Math.max(0, left);
      else if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
    }
  }

  // ---------- 일정: 하루
  // ---------- 커버: 여행 제목 · D-day · 도시 경로
  function renderCover() {
    const dd = Math.round((new Date(first + "T00:00:00") - new Date(jst + "T00:00:00")) / 864e5);
    const di = P.days.findIndex((d) => d.d === jst);
    const badge = dd > 0 ? `D-${dd}` : di >= 0 ? `여행 ${di + 1}일차` : "여행 끝";
    const nights = HOTELS.reduce((a, h) => a + (h.nights || Math.round((new Date(h.co) - new Date(h.ci)) / 864e5)), 0);
    const stops = [...HOTELS.map((h) => `<span><i class="${h.id}"></i>${esc(h.city)} ${Math.round((new Date(h.co) - new Date(h.ci)) / 864e5)}박</span>`), '<span><i class="home"></i>귀국</span>'];
    $("cover").innerHTML = `<div class="cv-in">
      <div class="cv-top"><span class="cv-k">간사이 여행</span><span class="cv-d">${badge}</span></div>
      <h1>${esc(P.title)}</h1>
      <p>${dLabel(first)} – ${dLabel(last)} · ${nights}박 ${nights + 1}일</p>
      <div class="cv-route">${stops.join('<b aria-hidden="true"></b>')}</div></div>`;
  }

  // ---------- 그날 동선 미니 지도 (숙소 → 내 동선 → 숙소)
  let mini = null;
  function drawMini(day, stops) {
    if (mini) { mini.remove(); mini = null; }
    const el = $("mini"); if (!el || !window.L) return;
    const hs = [...new Set([day.city, day.sleep].filter(Boolean))].map((k) => HB[k]).filter(Boolean);
    const pins = stops.length ? [] : day.pins || [];
    const pts = [...hs.map((h) => ({ lat: h.lat, lng: h.lng, h })), ...stops, ...pins];
    if (!pts.length) return;
    mini = L.map(el, { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tap: false, attributionControl: false });
    // 지도 위치를 먼저 정해야 벡터 지도 레이어가 붙음
    const b = L.latLngBounds(pts.map((p) => [p.lat, p.lng]));
    pts.length === 1 ? mini.setView(b.getCenter(), 15) : mini.fitBounds(b.pad(0.25), { maxZoom: 15 });
    const DARK = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const glOK = !!(window.maplibregl && L.maplibreGL && (!maplibregl.supported || maplibregl.supported()));
    if (glOK) {
      const gl = L.maplibreGL({ style: `https://tiles.openfreemap.org/styles/${DARK ? "dark" : "liberty"}`, interactive: false }).addTo(mini).getMaplibreMap();
      gl.on("styledata", () => { try { (gl.getStyle().layers || []).forEach((ly) => { if (ly.type === "symbol" && ly.layout && ly.layout["text-field"] && JSON.stringify(ly.layout["text-field"]).includes("name")) gl.setLayoutProperty(ly.id, "text-field", ["coalesce", ["get", "name:ko"], ["get", "name:ja"], ["get", "name"], ["get", "name:en"]]); }); } catch (e) { /* */ } });
    } else L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png").addTo(mini);
    hs.forEach((h) => L.marker([h.lat, h.lng], { icon: L.divIcon({ className: "", html: `<div class="mh ${h.id}">${icon("bed")}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }), interactive: false }).addTo(mini));
    pins.forEach((s) => L.marker([s.lat, s.lng], { icon: L.divIcon({ className: "", html: `<div class="mp"></div><span class="mpl">${esc(s.n)}</span>`, iconSize: [14, 14], iconAnchor: [7, 7] }), interactive: false }).addTo(mini));
    if (pins.length > 1) L.polyline(pins.map((s) => [s.lat, s.lng]), { color: "#c23a4b", weight: 3, opacity: .6, dashArray: "2 6" }).addTo(mini);
    stops.forEach((s, i) => L.marker([s.lat, s.lng], { icon: L.divIcon({ className: "", html: `<div class="ms">${i + 1}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] }), interactive: false }).addTo(mini));
    const home = hs[hs.length - 1];
    if (stops.length) L.polyline([...(home ? [[home.lat, home.lng]] : []), ...stops.map((s) => [s.lat, s.lng]), ...(home ? [[home.lat, home.lng]] : [])], { color: "#1a5fd0", weight: 3, opacity: .75, dashArray: "6 7" }).addTo(mini);
    if (hs.length === 2 && !stops.length && !pins.length) L.polyline(hs.map((h) => [h.lat, h.lng]), { color: "#c23a4b", weight: 3, opacity: .7, dashArray: "6 7" }).addTo(mini);
  }

  // ---------- 이날 먹을 곳: 그날 묵는/머무는 호텔 근처 추천 중 그날 여는 곳
  const MEAL = { morning: "아침", ramen: "라멘", lunch: "점심", dinner: "저녁", bar: "한잔", cafe: "카페" };
  const MEAL_ORDER = ["morning", "lunch", "ramen", "dinner", "bar", "cafe"];
  const SEC_COLOR = { dinner: "#d1495b", ramen: "#c2410c", lunch: "#c2410c", morning: "#1a73e8", cafe: "#8a5a2b", bar: "#6a4fb0" };
  function mealsFor(day) {
    const out = [], seen = new Set();
    // 이동일: 아침은 떠나는 호텔, 저녁은 새 호텔
    const plan = day.city !== day.sleep && day.sleep ? [[day.city, ["morning", "ramen", "cafe"]], [day.sleep, ["dinner", "bar", "lunch"]]] : [[day.city, day.sleep ? MEAL_ORDER : ["morning", "lunch", "ramen", "cafe"]]];
    plan.forEach(([hid, keys]) => {
      const h = HB[hid]; if (!h) return;
      h.sections.filter((s) => keys.includes(s.k)).sort((a, b) => MEAL_ORDER.indexOf(a.k) - MEAL_ORDER.indexOf(b.k)).forEach((s) => s.items.forEach((it) => {
        const r = BY.get(it.id); if (!r || seen.has(r.id)) return;
        const st = dayStatus(r, day.d); if (st.s === "x") return;
        if (out.filter((m) => m.h === h && m.k === s.k).length >= 2) return; // 종류마다 2곳까지 (나머지는 호텔 근처에서)
        seen.add(r.id); out.push({ r, h, k: s.k, st });
      }));
    });
    return out;
  }
  function dotsHtml(marks) {
    return `<span class="tdots">${(marks || []).map((m) => `<i class="td ${m.kind}" role="img" aria-label="${esc(m.name)}">${m.day}</i>`).join("")}</span>`;
  }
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
    const slots = TripLib.chooseSlots().filter((s) => s.date === day.d);
    if (!slots.length) return "";
    const picks = TripLib.loadPicks(localStorage);
    const cur = currentSlot();
    const cards = slots.map((slot) => {
      const id = picks[TripLib.slotKey(slot)];
      const r = id && BY.get(id);
      const h = HB[slot.hotel];
      const focus = TripLib.slotFocus(slot);
      const where = TripLib.namedSlot(slot) || (focus && focus.region === "nara") ? focus.n : ((h && h.short) || "호텔");
      const on = cur && TripLib.slotKey(cur) === TripLib.slotKey(slot) ? " on" : "";
      const named = TripLib.namedSlot(slot);
      const hint = named && named.names && named.names.length ? named.names.join(" · ") : `${where} 근처에서 고르기`;
      const note = TripLib.dayNote(slot);
      const noteHtml = note ? `<span class="rdish">${esc(note)}</span>` : "";
      if (!r && id && !dataReady) {
        const saved = savedMealName(slot) || "고른 곳";
        return `<div class="slot${on}"><div class="slot-h"><b>${esc(slot.label)}</b><span>${esc(saved)}</span></div><span class="slot-b">가게 목록을 받는 중</span>${noteHtml}</div>`;
      }
      if (!r) return `<button type="button" class="slot empty${on}" data-slot="${esc(TripLib.slotKey(slot))}"><b>${esc(slot.label)}</b><span>아직 없음 · ${esc(hint)}</span>${noteHtml}</button>`;
      const card = TripLib.slotCard(r, h, slot);
      const mustTxt = r.reservation === "필수" ? "예약 필수" + (/전날/.test(String(r.booking_note || "")) ? "(전날까지)" : "") : "";
      const reserve = mustTxt ? `<span class="rdish">${esc(mustTxt)}</span>` : r.reservation === "권장" ? `<span class="rdish">예약 권장</span>` : "";
      return `<div class="slot${on}"><button type="button" class="slot-h" data-slot="${esc(TripLib.slotKey(slot))}"><b>${esc(slot.label)}${mustTxt ? " · " + mustTxt : r.reservation === "권장" ? " · 예약 권장" : ""}</b><span>${esc(r.name_ko)}</span></button>
        <a class="slot-b" href="near.html#${esc(slot.hotel)}/${encodeURIComponent(r.id)}">${card.dish ? `<span class="rdish">🍴 ${esc(card.dish)}</span>` : ""}${reserve}<span>🚶 ${card.walk == null ? "" : card.walk + "분 · "}${esc(card.where || (h && h.short) || "")}</span>${noteHtml}${dotsHtml(card.marks)}</a>
        <button type="button" class="linkbtn slot-x" data-clear="${esc(TripLib.slotKey(slot))}">빼기</button></div>`;
    }).join("");
    return `<div class="sec-h"><h2>이 날의 한 끼</h2><small>지도·목록·호텔 근처의 ‘이걸로’가 이 칸을 채워요</small></div><div class="slots">${cards}</div><button type="button" class="linkbtn slot-x" data-fillall>빈 칸 채우기</button>`;
  }
  function renderCompare(day) {
    const slot = TripLib.chooseSlots().find((s) => s.date === day.d && s.meal === "dinner");
    const ids = TripLib.loadCmp(localStorage, slot);
    if (!slot || !ids.length) return "";
    const rows = TripLib.compareRows(ids.map((id) => BY.get(id)).filter(Boolean), HB[slot.hotel], slot);
    if (!rows.length) return "";
    return `<div class="sec-h"><h2>저녁 비교</h2><small>${esc(slot.label)} · 도보 · 가격 · 예약 · 날짜 · 시킬 것</small></div><div class="cmp">${rows.map((c) => `<article class="card pad cmpc">
      <b>${esc(c.name)}</b>
      <div>🚶 ${c.walk == null ? "–" : c.walk + "분"} · ${esc(c.price || "가격 확인")} · ${esc(c.book || "예약 확인")}</div>
      ${dotsHtml(c.marks)}
      <div class="rdish">${c.dish ? "🍴 " + esc(c.dish) : ""}</div>
      <button type="button" class="btn pri sm" data-fill="${esc(c.id)}" data-slot="${esc(TripLib.slotKey(slot))}">이걸로</button>
    </article>`).join("")}</div>`;
  }
  function stopsHtml(stops) {
    const legs = TripLib.legMinutes(stops);
    return `<ol class="stops">${stops.map((s, i) => `<li><span>${esc(s.n)}${s.kind === "meal" ? " · 식사" : ""}</span>${legs[i] ? `<small class="leg">다음까지 ${legs[i].min}분</small>` : ""}</li>`).join("")}</ol>`;
  }
  const mealCard = (m) => `<a class="meal" href="near.html#${m.h.id}/${encodeURIComponent(m.r.id)}">
      <span class="mt" style="background:${SEC_COLOR[m.k]}1c"><span class="me">${esc((CAT[m.r.category] || {}).emoji || "📍")}</span><span class="mk" style="color:${SEC_COLOR[m.k]}">${MEAL[m.k]}</span></span>
      <span class="mb"><b>${esc(m.r.name_ko)}</b>${m.r.dish ? `<span class="rdish">🍴 ${esc(m.r.dish)}${window.TripLib.pointJa(m.r) ? `<span class="dja">${esc(window.TripLib.pointJa(m.r))}</span>` : ""}</span>` : ""}<span>🚶 ${walkMin(dist(m.h, m.r))}분${m.r.tabelog_score ? ` · 🍽 ${m.r.tabelog_score.toFixed(2)}` : ""}</span>
      <em class="${m.st.s}">${m.st.s === "o" ? esc(m.st.t.split(",")[0]) + (m.st.t.includes(",") ? " …" : "") : "⚠ " + esc(m.st.t)}</em></span></a>`;

  // ---------- 일정: 하루
  function renderDay() {
    const idx = P.days.findIndex((d) => d.d === S.day), day = P.days[idx];
    const tdays = (trip.days || []).filter((t) => t.date === day.d);
    const stops = tdays.flatMap((t) => t.stops || []);
    const hotels = [...new Set([day.city, ...day.items.map((it) => it.near).filter(Boolean)])];
    const cl = hotels.map((hid) => ({ hid, ...closedPicks(hid, day.d) })).filter((c) => c.x.length || c.w.length);
    const sleep = day.sleep ? HB[day.sleep] : null;
    const prev = P.days[idx - 1], next = P.days[idx + 1];
    const meals = mealsFor(day);
    $("main").innerHTML = `
      <section class="dayhero ${cityOf(day)}">
        <div class="k">${idx + 1}일차 · ${dLabel(day.d)}${day.d === jst ? " · 오늘" : ""}</div>
        <h2>${esc(day.title)}</h2>
        ${sleep ? `<a class="sl" href="near.html#${sleep.id}">${icon("bed")} ${esc(sleep.short)} · 근처 맛집 ›</a>` : `<span class="sl">${icon("plane")} 귀국일</span>`}
      </section>
      ${renderChosen(day)}
      ${renderCompare(day)}
      <a class="minicard card" href="./#plan-go=${day.d}" aria-label="지도에서 이날 근처 맛집 보기">
        <div id="mini" class="mini"></div>
        <div class="mini-cap"><span>${icon("route")} ${stops.length ? `숙소 → ${stops.map((s) => esc(s.n)).join(" → ")}` : (day.pins || []).length ? (day.pins || []).map((s) => esc(s.n)).join(" → ") : cityOf(day) === "move" ? "교토 숙소 → 오사카 숙소" : "숙소 주변"}</span><b>지도에서 맛집 ›</b></div>
      </a>
      ${day.tbd ? `<div class="tbd card pad"><div class="tbd-h">${icon("sparkle")} <b>아직 정하지 않은 날이에요</b></div>
        ${(day.ideas || []).length ? `<div class="tbd-l">후보</div><div class="ideas">${day.ideas.map((x) => x.indexOf("나라 당일치기") === 0 ? `<a href="./#plan-nara=${day.d}">${esc(x)}</a>` : `<span>${esc(x)}</span>`).join("")}</div>` : ""}
        <div class="btnrow"><a class="btn pri sm" href="./#plan-trip=${day.d}">${icon("edit")} 갈 곳 정하기</a><a class="btn sec sm" href="near.html#${esc(day.sleep || day.city)}">${icon("food")} 호텔 근처 맛집</a></div></div>` : ""}
      <div class="sec-h"><h2>${day.tbd ? "정해진 것·주의" : "타임라인"}</h2></div>
      <ol class="tl card">${day.items.map((it) => `<li><span class="ti">${iconFor(it.i)}</span><div class="tc">${it.t ? `<span class="tt">${esc(it.t)}</span>` : ""}${it.h}${it.near ? `<br><a class="go" href="near.html#${it.near}">${esc(HB[it.near] ? HB[it.near].city : "")} 호텔 근처 추천 보기 ›</a>` : ""}</div></li>`).join("")}</ol>
      ${meals.length ? `<div class="sec-h"><h2>이날 먹을 곳</h2><small>우리 추천 중 이날 여는 곳 · 종류별 2곳</small></div><div class="meals">${meals.map(mealCard).join("")}<a class="meal more" href="near.html#${esc(day.sleep || day.city)}"><span class="mt">${icon("list")}</span><span class="mb"><b>전체 보기</b><span>호텔 근처 추천 모두</span></span></a></div>` : ""}
      ${cl.length ? `<div class="sec-h"><h2>이날 쉬는 추천집</h2></div>` + cl.map((c) => `<div class="alert ${c.x.length ? "closed" : "warn"}" style="margin-bottom:8px">${c.x.length ? `${icon("warn")} <b>${esc(HB[c.hid].city)} 휴무</b> ${c.x.map((r) => pickLink(c.hid, r)).join(" · ")}` : ""}${c.x.length && c.w.length ? "<br>" : ""}${c.w.length ? `${c.x.length ? "" : icon("warn") + " "}<b>연말 휴무 가능</b> ${c.w.map((r) => pickLink(c.hid, r)).join(" · ")}` : ""}</div>`).join("") : ""}
      <div class="sec-h"><h2>내 동선</h2><small>맛집 지도의 🧳 내 동선</small></div>
      <div class="card pad">
        ${stops.length ? stopsHtml(stops) : '<div class="hint">아직 이 날짜에 넣은 갈 곳이 없어요. 관광지를 넣으면 그 길 근처 맛집을 모아 볼 수 있어요.</div>'}
        <div class="btnrow"><a class="btn sec sm" href="./#plan-trip=${day.d}">${icon("edit")} ${stops.length ? "편집" : "갈 곳 넣기"}</a><a class="btn pri sm" href="./#plan-go=${day.d}">${icon("map")} ${stops.length ? "동선" : "호텔"} 근처 맛집</a></div>
      </div>
      <div class="sec-h"><h2>메모</h2><small>이 기기에 저장</small></div>
      <div class="card pad" style="padding-top:6px"><textarea class="memo" data-memo="${day.d}" placeholder="예약 시간, 일행 의견, 꼭 살 것…">${esc(memo[day.d] || "")}</textarea></div>
      <div class="pager">
        <button type="button" data-day="${prev ? prev.d : ""}" ${prev ? "" : "disabled"}>‹ ${prev ? `${idx}일차 ${md(prev.d).m}/${md(prev.d).d}` : "처음"}</button>
        <button type="button" data-day="${next ? next.d : ""}" ${next ? "" : "disabled"}>${next ? `${idx + 2}일차 ${md(next.d).m}/${md(next.d).d}` : "마지막"} ›</button>
      </div>`;
    drawMini(day, stops);
  }

  // ---------- 찜
  function renderFav() {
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
          <span class="rb"><span class="rt"><b>${esc(r.name_ko)}</b></span><span class="rm">${r.dish ? "🍴 " + esc(r.dish) : esc(r.category)}${r.area ? " · " + esc(r.area) : ""}${r.tabelog_score ? " · 🍽 " + r.tabelog_score.toFixed(2) : ""}</span></span>
          <span class="dds">${days.map((d) => { const st = dayStatus(r, d.d); return `<i class="dd ${st.s}" title="${dLabel(d.d)} ${esc(st.t)}">${md(d.d).d}</i>`; }).join("")}</span></a></li>`;
      }).join("")}</ul>`;
    }).join("") + '<p class="note-s">초록 = 영업 · 회색 줄 = 휴무 · 노랑 = 확인 필요. 누르면 호텔 근처(우리 추천 가게) 또는 맛집 지도에서 열려요.</p>';
  }

  // ---------- 준비
  function renderPrep() {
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
      <div class="alert warn" style="margin-top:10px">⚠️ <b>연말 주의</b> — 12/29~31은 쉬거나 일찍 닫는 가게가 많아요. 일정 탭의 날짜마다 우리 추천집 중 <b>그날 쉬는 곳</b>을 자동으로 보여 줘요. 그래도 가기 전 인스타·타베로그 공지 확인!</div>
      <div class="sec-h"><h2>우리 숙소</h2></div>
      <div class="hrow">${HOTELS.map((h) => `<a class="hc ${h.id}" href="near.html#${h.id}"><span>${esc(h.city)} · ${esc(h.when)}</span><b>${esc(h.name)}</b><em>근처 맛집·카페 ›</em></a>`).join("")}</div>
      <div class="sec-h"><h2>출발 전 체크</h2><small>${P.checks.filter((c, i) => ckOn(i)).length}/${P.checks.length}</small></div>
      <ul class="list card ck">${P.checks.map((c, i) => `<li class="${ckOn(i) ? "done" : ""}"><label><input type="checkbox" data-check="${i}" ${ckOn(i) ? "checked" : ""}><span>${esc(ckText(c))}</span></label></li>`).join("")}</ul>
      <div class="sec-h"><h2>고른 칸에 걸 전화</h2><small>예약 필수 · 예약 권장 · 연말 확인</small></div>
      <div class="card pad partyline"><label>인원 <select id="party" aria-label="인원">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}"${n === party ? " selected" : ""}>${n}</option>`).join("")}</select>명</label><span>문장은 그 집 영업 안의 시각과 인원을 넣은 일본어예요. 복사해서 전화 전에 읽으면 됩니다.</span></div>
      ${callGroups.length ? callGroups.map((g) => `<div class="sec-h"><h2>${esc(g.slot.label)}</h2><small>${g.rows.length}곳</small></div><ul class="list card calls">${g.rows.map((r) => {
        const why = r.reservation === "필수" ? "예약 필수" : r.reservation === "권장" ? "예약 권장" : "연말 확인";
        const pickedKey = Object.keys(picks).find((k) => picks[k] === r.id);
        const sent = window.TripLib.callSentence(r, party, pickedKey ? TripLib.slotByKey(pickedKey) : null);
        const ja = window.TripLib.pointJa(r);
        return `<li><div class="call"><div><b>${esc(r.name_ko)}</b><span class="rm">${why}${r.dish ? " · 🍴 " + esc(r.dish) : ""}${ja ? " · " + esc(ja) : ""}</span><p class="sent">${esc(sent)}</p></div><a href="tel:${esc(String(r.phone).replace(/[^\d+]/g, ""))}">📞 ${esc(window.TripLib.localPhone(r.phone))}</a></div></li>`;
      }).join("")}</ul>`).join("") : `<div class="empty card">고른 칸 중에 전화할 곳이 없어요.</div>`}
      <div class="sec-h"><h2>이동 요약</h2></div>
      <ul class="list card mv">${P.moves.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join("")}</ul>
      ${extraDays.length ? `<div class="sec-h"><h2>날짜 안 정한 내 동선</h2></div><div class="card pad">${extraDays.map((t) => `<div style="font-size:14px;line-height:1.6">${esc((t.stops || []).map((s) => s.n).join(" → "))}</div>`).join("")}<div class="btnrow"><a class="btn sec sm" href="./#plan-trip">✏️ 맛집 지도에서 날짜 정하기</a></div></div>` : ""}
      <p class="note-s">숙소를 어떻게 골랐는지(권역 추천·가격 비교)는 <a href="hotels.html">숙소 비교 기록</a>에 남겨 뒀어요.</p>`;
  }

  function render(scrollTop) {
    renderCover(); renderBar();
    ({ day: renderDay, fav: renderFav, prep: renderPrep })[S.tab]();
    history.replaceState(null, "", S.tab === "day" ? "#d=" + S.day : "#" + S.tab);
    if (scrollTop) window.scrollTo({ top: Math.min(window.scrollY, document.querySelector(".cover").offsetHeight) });
  }

  function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 1600); }
  document.addEventListener("click", (e) => {
    const tb = e.target.closest("[data-tab]"); if (tb) { S.tab = tb.dataset.tab; if (S.tab === "fav") fav = new Set(ls.get("matzip:fav", [])); render(true); return; }
    const fill = e.target.closest("[data-fill]");
    if (fill) {
      const slot = TripLib.slotByKey(fill.dataset.slot);
      const r = BY.get(fill.dataset.fill);
      if (slot && r) {
        const res = TripLib.commitPick(localStorage, trip, slot, { n: r.name_ko, lat: r.lat, lng: r.lng, id: r.id });
        if (res.ok) { trip = res.trip; ls.set("matzip:trip", trip); TripLib.writeMeal(localStorage, slot); toast(`${slot.label} · ${r.name_ko}`); }
      }
      render(true); return;
    }
    const clr = e.target.closest("[data-clear]");
    if (clr) {
      const slot = TripLib.slotByKey(clr.dataset.clear);
      if (slot) {
        const res = TripLib.commitPick(localStorage, trip, slot, null);
        if (res.ok) { trip = res.trip; ls.set("matzip:trip", trip); toast(`${slot.label}에서 뺐어요`); }
      }
      render(true); return;
    }
    const all = e.target.closest("[data-fillall]");
    if (all) {
      if (!dataReady) { toast("가게 목록을 아직 받는 중이에요"); return; }
      const result = TripLib.fillSlots(D.restaurants, TripLib.loadPicks(localStorage), HOTELS);
      result.chosen.forEach(({ slot, place }) => {
        const res = TripLib.commitPick(localStorage, trip, slot, { n: place.name_ko, lat: place.lat, lng: place.lng, id: place.id });
        if (res.ok) trip = res.trip;
      });
      ls.set("matzip:trip", trip);
      toast(result.chosen.length ? `빈 칸 ${result.chosen.length}곳을 채웠어요` : "비어 있는 칸이 없어요");
      render(true); return;
    }
    const sl = e.target.closest("[data-slot]");
    if (sl) {
      const slot = TripLib.slotByKey(sl.dataset.slot);
      if (slot) TripLib.writeMeal(localStorage, slot);
      const id = TripLib.loadPicks(localStorage)[sl.dataset.slot];
      if (!id && slot) { location.href = slotHref(slot); return; }
      render(true); return;
    }
    const dy = e.target.closest("[data-day]"); if (dy && dy.dataset.day) { setDay(dy.dataset.day); render(true); }
  });
  let mT;
  document.addEventListener("input", (e) => {
    const k = e.target.dataset && e.target.dataset.memo;
    if (!k) return;
    memo[k] = e.target.value; if (!memo[k]) delete memo[k];
    clearTimeout(mT); mT = setTimeout(() => { ls.set(MEMO, memo); toast("메모 저장됨"); }, 600);
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "party") { ls.set("matzip:party", +e.target.value || 2); if (S.tab === "prep") renderPrep(); return; }
    const k = e.target.dataset && e.target.dataset.check;
    if (k == null) return;
    ckSaved[k] = e.target.checked; ls.set(CHECK, ckSaved);
    e.target.closest("li").classList.toggle("done", e.target.checked);
    if (S.tab === "prep") renderPrep();
  });
  // 일정: 옆으로 넘겨 날짜 이동
  (() => {
    let x0 = null, y0 = null;
    $("main").addEventListener("touchstart", (e) => { if (S.tab !== "day" || e.target.closest("textarea, .dpills")) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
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
  else if (h === "fav" || h === "prep") S.tab = h;
  if ($("saveTrip")) $("saveTrip").addEventListener("click", saveForTrip);
  render();
  window.planDataReady = function () { indexPlaces(); render(); };
  async function saveForTrip() {
    const prog = $("saveProg"), btn = $("saveTrip");
    if (!window.caches) { prog.textContent = "https로 열어야 이 기기에 저장됩니다."; return; }
    btn.disabled = true;
    prog.textContent = "지도 주소를 확인하는 중";
    let tpl = "";
    const tileCache = await caches.open("matzip-tiles-v1");
    try {
      const res = await fetch("https://tiles.openfreemap.org/backup_planet");
      const copy = res.clone();
      const js = await res.json();
      tpl = (js.tiles && js.tiles[0]) || "";
      if (res.ok) await tileCache.put("https://tiles.openfreemap.org/backup_planet", copy);
    } catch (e) { /* 기본 주소로 타일만 */ }
    const tiles = TripLib.tripTiles({ template: tpl || undefined });
    const shell = TripLib.SHORTLIST;
    const styles = ["https://tiles.openfreemap.org/styles/liberty", "https://tiles.openfreemap.org/styles/dark"];
    let extras = [], streets = false;
    try {
      const res = await fetch(styles[0]);
      if (res.ok) {
        const copy = res.clone();
        const style = await res.json();
        await tileCache.put(styles[0], copy);
        const pack = TripLib.styleExtras(style, TripLib.TILE_CAP - tiles.length);
        extras = pack.urls;
        streets = pack.streets;
      }
    } catch (e) { streets = false; }
    const tileUrls = tiles.map((t) => t.url);
    const have = [];
    for (const u of tileUrls.concat(styles, extras)) {
      if (await tileCache.match(u)) have.push(u);
    }
    const need = new Set(TripLib.missingUrls(tileUrls.concat(styles, extras), have));
    const total = shell.length + styles.length + tiles.length + extras.length;
    let done = 0, tileMiss = 0, streetMiss = 0;
    const app = await caches.open("matzip-v53");
    const tick = () => { done += 1; prog.textContent = `저장 ${done}/${total} · 타일 상한 ${TripLib.TILE_CAP}`; };
    async function putFresh(url, cache) {
      try {
        const res = await fetch(url, { cache: "no-cache" });
        if (res && res.ok) await cache.put(url, res);
      } catch (e) { /* 한 파일이 빠져도 나머지는 저장 */ }
      tick();
    }
    async function putCached(url, count) {
      if (!need.has(url)) { tick(); return; }
      try {
        const res = await fetch(url);
        if (res && res.ok) await tileCache.put(url, res);
        else count();
      } catch (e) { count(); }
      tick();
    }
    for (const u of shell) await putFresh(u, app);
    for (const u of styles) await putCached(u, () => {});
    const queue = tiles.map((t) => t.url).concat(extras);
    async function worker() {
      while (queue.length) {
        const url = queue.shift();
        const street = extras.indexOf(url) >= 0;
        await putCached(url, () => { if (street) streetMiss += 1; else tileMiss += 1; });
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    prog.textContent = TripLib.saveLine(tiles.length - tileMiss, tileMiss, streets && streetMiss === 0);
    btn.disabled = false;
  }
})();
