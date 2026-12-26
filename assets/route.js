// 동선 맛집(route.html): 여행 일정의 각 장소에서 걸어서 갈 수 있고 그 시각에 여는 맛집을 날짜별로.
// 계산은 TripLib.routeNear(일정 카드의 '근처 다른 맛집' 개수와 같은 계산). 일정 데이터는 data/itinerary.js.
(function () {
  const T = window.TripLib, IT = window.MATZIP_ITINERARY;
  const app = document.getElementById("app");
  if (!T || !IT || !app) return;
  const { esc, icon } = T;
  const DARK = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
  const WALKS = [5, 10, 15], LS_WALK = "matzip:route-walk", SHOW = 8;
  const KIND = { breakfast: "아침", lunch: "점심", dinner: "저녁" };
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const EMO = [[/라멘|우동|소바/, "🍜"], [/스시|해산물/, "🍣"], [/오코노미야키/, "🥞"], [/타코야키/, "🐙"], [/쿠시카츠/, "🍢"], [/야키니쿠|호르몬|와규|스테이크/, "🥩"], [/카페|킷사/, "☕"], [/베이커리/, "🥐"], [/디저트|화과자/, "🍡"], [/이자카야|다치노미/, "🍶"], [/카레/, "🍛"], [/중화|교자/, "🥟"], [/장어/, "🍱"], [/두부|쇼진/, "🍲"], [/튀김|돈카츠/, "🍤"], [/야키토리|닭/, "🍗"], [/경양식|오므라이스/, "🍳"], [/시장|길거리/, "🏮"]];
  const emoji = (cat) => (EMO.find(([re]) => re.test(cat || "")) || [0, "🍽"])[1];
  const mins = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
  const dayOf = (d) => IT.days.find((x) => x.d === d);
  // 지도 핀 번호: 좌표가 있는 일정(공항 제외) 순서, 1부터
  const stopNos = (day) => { const m = new Map(); let n = 0; day.stops.forEach((s, i) => { if (s.lat != null && s.k !== "air") m.set(i, ++n); }); return m; };
  const label = (d) => { const x = new Date(d + "T00:00:00"); return `${x.getMonth() + 1}/${x.getDate()} ${WD[x.getDay()]}`; };

  let walk = 10;
  try { const v = +localStorage.getItem(LS_WALK); if (WALKS.includes(v)) walk = v; } catch (e) { /* */ }
  // 날짜: 주소(#2026-12-29 또는 #2026-12-29/9) > 여행 중이면 오늘(일본 시각) > 첫날
  const hashM = T.hashText().match(/^(\d{4}-\d{2}-\d{2})(?:\/(\d+))?$/);
  const nowQ = (new URLSearchParams(location.search).get("now") || "").match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/); // 미리 보기: route.html?now=2026-12-29T18:30
  const jst = new Date(Date.now() + 9 * 3600e3).toISOString();
  let todayJst = nowQ ? nowQ[1] : jst.slice(0, 10), nowMin = mins(nowQ ? nowQ[2] : jst.slice(11, 16));
  let cur = (hashM && dayOf(hashM[1]) ? hashM[1] : dayOf(todayJst) ? todayJst : IT.days[0].d);
  // 여행 중 그날 목록을 그냥 열면 지금(없으면 다음) 칸으로. 그날 일정이 다 끝났으면 마지막 칸.
  function nowGroup() {
    if (cur !== todayJst) return null;
    const day = dayOf(cur), ids = [...app.querySelectorAll(".grp")].map((g) => +g.dataset.i);
    const end = (i) => { const s = day.stops[i], nx = day.stops.slice(i + 1).find((x) => mins(x.t) > mins(s.t)); return mins(s.e || (nx ? nx.t : "23:59")); };
    const i = ids.find((k) => end(k) > nowMin);
    return i == null ? (ids.length ? ids[ids.length - 1] : null) : i;
  }
  // '지금'은 그 일정 시간 안일 때만, 아직이면 '다음', 다 끝났으면 표시하지 않는다. 켜 둔 화면에서도 1분마다 맞춘다
  function markNow() {
    if (!nowQ) { const j = new Date(Date.now() + 9 * 3600e3).toISOString(); todayJst = j.slice(0, 10); nowMin = mins(j.slice(11, 16)); }
    const g = nowGroup(), s = g != null && dayOf(cur).stops[g], end = s && (s.e || ((dayOf(cur).stops.slice(g + 1).find((x) => mins(x.t) > mins(s.t)) || {}).t || "23:59"));
    const t = !s || mins(end) <= nowMin ? "" : mins(s.t) <= nowMin ? "지금" : "다음";
    const old = app.querySelector(".nowb"), h = t && document.querySelector(`#g-${cur}-${g} h2 .cnt`);
    if (old && h && old.nextElementSibling === h && old.textContent === t) return;
    if (old) old.remove();
    if (h) h.insertAdjacentHTML("beforebegin", `<span class="nowb${t === "다음" ? " nx" : ""}">${t}</span>`);
  }
  // 켜 둔 화면: 오늘 이미 시작한 일정의 영업 표시를 지금 시각으로 바꾼다(접어 둔 목록과 초점은 그대로)
  function freshChips() {
    if (cur !== todayJst || !BY) return;
    const day = dayOf(cur), now = { date: todayJst, min: nowMin };
    app.querySelectorAll("[data-chip]").forEach((a) => {
      const [id, at, kind] = a.dataset.chip.split("|"), m = T.judgeMin(day, at, now), el = a.querySelector(".st");
      if (m === mins(at) || !el) return;
      const c = T.openChip(BY.get(id), cur, m);
      el.className = "st " + c.c; el.textContent = c.t; el.title = c.tt;
      a.href = T.placeHref(id, cur, T.hm(m), kind);
    });
  }
  // 가게를 보고 뒤로 왔을 때 누른 줄로 돌아가게(접힌 목록 안이었어도)
  const SEAT = "matzip:route-seat", navType = (performance.getEntriesByType("navigation")[0] || {}).type;
  let seat = null;
  try { seat = navType === "back_forward" || navType === "reload" ? JSON.parse(sessionStorage.getItem(SEAT)) : null; } catch (e) { /* */ }
  let focusStop = hashM && hashM[1] === cur && hashM[2] != null ? +hashM[2] : null;

  let BY = null, LIST = [], REV = {};
  const groupsCache = new Map();
  function groups(day) {
    const k = day.d + "|" + walk;
    if (!groupsCache.has(k)) groupsCache.set(k, T.routeNear(day, LIST, { walk }));
    return groupsCache.get(k);
  }
  // 날짜 탭 숫자: 일정 후보와 바로 갈 만한 곳(예약제·뒤로 접은 밥집은 빼고)
  const total = (day) => new Set(day.stops.flatMap((s) => T.stopOpts(s).concat(T.stopExtra(s)).map((o) => o.id)).concat([...groups(day).values()].flatMap((g) => g.filter((x) => !x.book && x.snack !== false).map((x) => x.r.id)))).size;

  // ---------- 그리기
  function pickFor(day, s) {
    if (!s.eat && (!s.meal || s.meal.kind === "breakfast")) return null;
    try {
      const slot = T.slotOn(day.d, s.eat ? "dinner" : s.meal.kind), id = slot && T.loadPicks(localStorage)[T.slotKey(slot)];
      const early = T.eatStop(day, id); // 먼저 먹기로 한 곳은 그 칸에만 표시
      return id && (s.eat ? early === s : !early) ? id : null;
    } catch (e) { return null; }
  }
  // 고를 때 필요한 것: 가격대, 예약, 현금, 줄, 담배
  function flags(r, w) { // 일정에 줄 얘기를 적어 두었으면(w) 일반 줄 표시는 뺀다
    const f = [];
    if (r.reservation === "필수") f.push("예약 필수"); else if (r.reservation === "권장") f.push("예약 권장");
    if (T.payBrief(r)) f.push(T.payBrief(r));
    if (r.wait && r.wait.level >= 2 && !/줄/.test(w || "")) f.push(r.wait.level === 3 ? "줄 45분+" : "줄 15~45분");
    if (T.gateNote(r) && !/개찰구|표 필요/.test(w || "")) f.push(T.gateNote(r));
    if (r.smoking === "흡연가능") f.push("담배 피우는 곳");
    return f;
  }
  function rowHtml(day, r, at, wk, kind, tag, w, gi) {
    const file = REV[r.id] && REV[r.id].files && REV[r.id].files[0];
    const th = file ? `<img class="th" data-e="${emoji(r && r.category)}" src="${esc(file)}" alt="" loading="lazy">` : `<span class="th emo" aria-hidden="true">${emoji(r.category)}</span>`;
    const atNow = T.judgeMin(day, at, { date: todayJst, min: nowMin }), c = T.openChip(r, day.d, atNow);
    const meta = [T.priceRange(r, kind), r.tabelog_score ? "타베로그 " + r.tabelog_score.toFixed(2) : "", r.google_rating ? `구글 ${Number(r.google_rating).toFixed(1)}${r.google_reviews ? ` (${Number(r.google_reviews).toLocaleString("ko-KR")})` : ""}` : ""].filter(Boolean);
    return `<li id="r-${gi}-${esc(r.id)}"${tag ? ' class="pick"' : ""}><a data-chip="${esc(r.id)}|${esc(at)}|${kind}" href="${esc(T.placeHref(r.id, day.d, T.hm(atNow), kind))}">${th}<span class="nm"><b>${esc(r.name_ko)}</b><small>${esc(r.dish || r.category || "")}</small>
      ${w ? `<small class="w">${esc(w)}</small>` : ""}<span class="meta">${tag ? `<span class="tag">${esc(tag)}</span>` : ""}${meta.map((x) => `<span>${esc(x)}</span>`).join("")}${flags(r, w).map((x) => `<span class="fl">${x}</span>`).join("")}</span></span>
      <span class="nr"><span class="st ${c.c}" title="${esc(c.tt)}">${esc(c.t)}</span><span>${wk > 30 ? "전철로 이동" : `걸어서 ${wk}분`}</span></span></a>${T.gmapBtn(r, "mini-g", "구글맵")}</li>`;
  }
  function fold(day, i, key, title, note, rows) {
    return rows.length ? `<button type="button" class="more" data-more="${i}" aria-expanded="false" aria-controls="x-${key}-${day.d}-${i}">${title}</button><div class="rest" id="x-${key}-${day.d}-${i}" hidden>${note ? `<p class="fold-n">${note}</p>` : ""}<ul class="rows">${rows.join("")}</ul></div>` : "";
  }
  function groupHtml(day, s, i, list) {
    const meal = !!s.meal, m = s.meal || s.eat, at = m ? m.at : s.t;
    const pick = pickFor(day, s), kind = s.meal ? s.meal.kind : s.eat ? "dinner" : "";
    // 이미 시작한 일정이면 지금 시각으로 보고, 끝난 집은 뒤로
    const atNow = T.judgeMin(day, at, { date: todayJst, min: nowMin }), late = atNow > mins(at), shut = (r) => { const c = late && T.openChip(r, day.d, atNow); return !c ? 0 : c.c === "x" ? 2 : c.left < 30 || (c.left < 60 && r.wait && r.wait.level === 3) ? 1 : 0; };
    const opts = (m ? m.opts || [] : []).map((o) => ({ r: BY && BY.get(o.id), w: o.w })).filter((o) => o.r);
    if (pick && BY && BY.get(pick) && !opts.some((o) => o.r.id === pick)) opts.unshift({ r: BY.get(pick), w: "" });
    if (late) opts.sort((a, b) => (a.r.id === pick ? 0 : shut(a.r)) - (b.r.id === pick ? 0 : shut(b.r)));
    const optRows = opts.map(({ r, w }) => rowHtml(day, r, at, T.walkMin(T.dist(s, r)), kind, r.id === pick ? "내가 고른 곳" : "일정 후보", w, i));
    const extra = meal ? (s.meal.extra || []).filter((x) => !(x.id && BY && BY.get(x.id))).map((x) => `<li class="memo"><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.ja || x.n)}" target="_blank" rel="noopener noreferrer"><span class="th emo" aria-hidden="true">🏮</span><span class="nm"><b>${esc(x.n)}</b><small>${esc(x.w || "")}</small><span class="meta"><span class="tag">맛집 지도에 없는 곳</span></span></span><span class="nr"><span>구글 지도 ↗</span></span></a></li>`) : [];
    // 비상용 가운데 맛집 지도에 있는 집은 가게 줄로: "줄이 길면 바로 여기: 가게" → 앞말은 표시로
    const inMap = (x) => x.id && BY && BY.get(x.id);
    const extraRows = !meal ? [] : (s.meal.extra || []).filter((x) => inMap(x) && !opts.some((o) => o.r.id === x.id)).map((x) => rowHtml(day, BY.get(x.id), at, T.walkMin(T.dist(s, BY.get(x.id))), kind, /: /.test(x.n) ? x.n.split(": ")[0] : "일정 후보", x.w || "", i));
    const snackW = new Map(((s.snack || {}).opts || []).map((o) => [o.id, o.w || ""]));
    const others = list.filter((x) => x.r.id !== pick).map((x) => [shut(x.r) ? 2 : /표 필요/.test(T.gateNote(x.r)) ? 1 : snackW.has(x.r.id) ? -1 : 0, x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const html = (xs) => xs.map((x) => rowHtml(day, x.r, at, x.walk, kind, snackW.has(x.r.id) ? "간식 후보" : "", snackW.get(x.r.id) || "", i));
    const easy = others.filter((x) => !x.book && x.snack !== false), food = others.filter((x) => !x.book && x.snack === false), book = others.filter((x) => x.book);
    const shown = html(easy.slice(0, SHOW)), rest = html(easy.slice(SHOW));
    const n = optRows.length + extraRows.length + easy.length;
    const sub = late ? `지금 ${T.hm(atNow)} 기준 · 끝났거나 곧 끝나는 곳은 뒤에` : meal ? `${KIND[s.meal.kind]} ${esc(at)}에 들어갈 수 있는 곳` : s.eat ? "저녁을 여기서 먼저 먹는다면" : `${esc(at)}쯤 들르기 좋은 카페·간식`;
    const empty = meal && !easy.length ? `<p class="none">${optRows.length ? "일정 후보 말고는 " : ""}이 시각에 걸어서 ${walk}분 안에 영업하는 곳을 찾지 못했어요.${walk < 15 ? ` <button type="button" class="linkbtn" data-walk="15">15분까지 넓히기</button>` : ""}</p>` : "";
    return `<section class="grp${meal ? " meal" : ""}" id="g-${day.d}-${i}" data-i="${i}" aria-labelledby="h-${day.d}-${i}">
      <h2 id="h-${day.d}-${i}" tabindex="-1"><span class="no" aria-label="지도 ${stopNos(day).get(i)}번">${stopNos(day).get(i)}</span><span class="t">${esc(s.t)}</span><span class="nm">${esc(s.n)}</span><span class="cnt">${n}곳</span></h2>
      <p class="sub">${sub}</p>
      <ul class="rows">${optRows.join("")}${extraRows.join("")}${shown.join("")}${extra.join("")}</ul>
      ${fold(day, i, "rest", `나머지 ${rest.length}곳 더 보기`, "", rest)}
      ${empty}
      ${fold(day, i, "food", `밥집 ${food.length}곳도 보기`, "", html(food))}
      ${fold(day, i, "book", `예약해야 하는 곳 ${book.length}곳`, "예약이 꼭 필요한 집이에요.", html(book))}
      <a class="near-map" href="./${/^\d{1,2}:\d{2}$/.test(s.t || "") ? `?at=${day.d}T${T.hm(atNow)}` : ""}#near=${s.lat},${s.lng},${encodeURIComponent(s.n)}">${icon("map")}맛집 지도에서 이 근처 보기</a>
    </section>`;
  }
  function dayHtml(day) {
    if (!BY) return `<p class="loading">맛집 DB를 불러오는 중…</p>`;
    const g = groups(day);
    const parts = day.stops.map((s, i) => {
      const list = g.get(i) || [];
      if (!s.meal && !s.eat && !list.length) return "";
      return groupHtml(day, s, i, list);
    }).join("");
    // 그날 마지막 식사 시간이 지났으면 늦게까지 하는 곳은 호텔 근처에서
    const last = day.stops.filter((s) => s.meal).pop();
    const over = day.sleep && day.d === todayJst && last && mins(last.e || last.t) + 30 <= nowMin; // 저녁이 늦어질 수 있으니 30분은 저녁 칸을 그대로 둔다
    // 난바를 떠난 뒤에는 난바 점심집이 아니라 공항 안 먹을 곳
    const air = day.d === todayJst ? day.stops.findIndex((s) => s.k === "air" && s.snack && mins(s.t) <= nowMin) : -1;
    if (air >= 0) return `<a class="late-link card" href="trip.html#s-${day.d}-${air}">${icon("map")}<span>난바를 떠났어요. <b>공항에서 먹을 곳 보기</b></span></a>` + parts;
    return (over ? `<a class="late-link card" href="near.html">${icon("moon")}<span>오늘 식사 일정은 끝났어요. <b>호텔 근처에서 지금 여는 곳 보기</b></span></a>` : "") + parts || `<p class="none">이날 동선 근처에 영업하는 곳을 못 찾았어요.</p>`;
  }
  function tabsHtml() {
    return IT.days.map((d) => `<button type="button" role="tab" aria-selected="${d.d === cur}" aria-controls="rtList" data-day="${d.d}" style="--t:${d.tone}"><b>${label(d.d)}</b><small>${BY ? total(d) + "곳" : esc(d.city)}</small></button>`).join("");
  }
  function render() {
    const day = dayOf(cur);
    app.style.setProperty("--tone", day.tone);
    app.innerHTML = `
      <header class="rt-head wrap"><h1>동선 맛집</h1>
        <p>일정의 장소마다 <b>그 시각에 여는</b> 걸어갈 만한 맛집이에요.</p></header>
      <div class="rt-bar"><div class="wrap"><div class="rt-days" role="tablist" aria-label="날짜">${tabsHtml()}</div>
        <div class="rt-ctrl"><span id="walkLbl">걸어서</span><div class="seg" role="group" aria-labelledby="walkLbl">${WALKS.map((w) => `<button type="button" data-walk="${w}" aria-pressed="${w === walk}">${w}분</button>`).join("")}</div>
        <a class="to-trip" href="trip.html#${focusStop != null ? `s-${cur}-${focusStop}` : `day-${cur}`}">${icon("cal")}이날 일정</a></div></div></div>
      ${T.changedCourse(localStorage, cur) ? `<p class="swapped wrap">상세계획에서 이날 코스를 바꿔 뒀어요. 여기는 원래 일정 기준이에요. <a href="plan.html#d-${cur}">바꾼 코스 보기</a></p>` : ""}
      <div class="rt-grid wrap">
        <div class="rt-mapcol"><div class="rt-map card" id="rtMap" role="region" aria-label="${esc(label(cur))} 동선과 맛집 지도"></div>
          <p class="rt-legend"><span class="lg stop">1</span>일정 순서 <span class="lg food">🍜</span>맛집 · 핀을 누르면 목록으로</p>
          ${cur >= "2026-12-29" ? '<p class="rt-ye"><span class="st o">~22:00</span> 연말에도 연다고 확인한 곳 · <span class="st u">평소 ~22:00</span> 평소 영업시간이에요. 연말 공지는 못 찾았으니 가기 전에 전화해 보세요.</p>' : ""}</div>
        <div class="rt-list" id="rtList" role="tabpanel" aria-label="${esc(label(cur))} 동선 맛집">${dayHtml(day)}</div>
      </div>
      <footer class="rt-foot wrap"><p>걷는 시간은 직선거리로 어림했어요(직선 × 1.3, 1분에 80m). 닫기 직전이거나 주문이 곧 끝나는 곳, 1만 엔 넘는 코스집은 뺐고, 일정에서 피하라고 한 가게도 뺐어요. ‘주문 ~20:45’는 마지막 주문 시각이에요. 줄 길이는 후기로 어림한 붐빌 때 기준이에요.</p></footer>`;
    markNow();
    if (BY) drawMap(day); // 목록이 먼저 뜨게, 지도는 맛집 데이터 다음에
  }

  // ---------- 지도: 일정 순서 번호 + 맛집 핀. 맛집 핀을 누르면 목록의 그 줄로
  let mapLib = null, map = null, layer = null;
  function loadScript(src) {
    return new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  }
  function loadMapLib() {
    if (mapLib) return mapLib;
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "assets/vendor/maplibre/maplibre-gl.css";
    document.head.appendChild(css);
    mapLib = Promise.all([loadScript("assets/vendor/leaflet/leaflet.js"), loadScript("assets/vendor/maplibre/maplibre-gl.js").catch(() => null)])
      .then(() => (window.maplibregl ? loadScript("assets/vendor/maplibre/leaflet-maplibre-gl.js").catch(() => null) : null))
      .catch(() => { mapLib = null; });
    return mapLib;
  }
  function drawMap(day) {
    loadMapLib().then(() => {
      const el = document.getElementById("rtMap");
      const L = window.L;
      if (!L || !el || dayOf(cur) !== day) return;
      if (map) { try { map.remove(); } catch (e) { /* */ } map = null; }
      map = L.map(el, { zoomControl: true, attributionControl: false, scrollWheelZoom: false });
      map.setView([day.stops.find((s) => s.lat != null).lat, day.stops.find((s) => s.lat != null).lng], 13);
      const vector = T.baseLayer(L, map, DARK);
      L.control.attribution({ prefix: false }).addAttribution("© OpenStreetMap" + (vector ? " · OpenFreeMap" : "")).addTo(map);
      layer = L.layerGroup().addTo(map);
      const pts = [];
      const stops = day.stops.map((s, i) => ({ s, i })).filter(({ s }) => s.lat != null && s.k !== "air");
      // 일정 순서 선(같은 자리는 한 번만)
      const line = stops.filter(({ s }, j) => !j || Math.abs(s.lat - stops[j - 1].s.lat) + Math.abs(s.lng - stops[j - 1].s.lng) > 1e-4).map(({ s }) => [s.lat, s.lng]);
      if (line.length > 1) L.polyline(line, { color: day.tone, weight: 3, opacity: 0.55, dashArray: "6 7" }).addTo(layer);
      const g = BY ? groups(day) : new Map();
      g.forEach((list, gi) => list.forEach(({ r }) => {
        L.marker([r.lat, r.lng], { icon: L.divIcon({ className: "fdw", html: `<div class="fd">${emoji(r.category)}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }), title: r.name_ko, alt: r.name_ko, keyboard: false })
          .on("click", () => goRow(`${gi}-${r.id}`)).addTo(layer);
        pts.push([r.lat, r.lng]);
      }));
      const seen = new Map();
      stops.forEach(({ s }, j) => {
        const k = s.lat.toFixed(4) + "," + s.lng.toFixed(4);
        if (seen.has(k)) { seen.get(k).push(j + 1); return; }
        seen.set(k, [j + 1]);
      });
      seen.forEach((nos, k) => {
        const [lat, lng] = k.split(",").map(Number);
        const txt = nos.length > 2 ? `${nos[0]}–${nos[nos.length - 1]}` : nos.join("·");
        const first = stops[nos[0] - 1];
        L.marker([lat, lng], { icon: L.divIcon({ className: "mkw", html: `<div class="mk${txt.length > 2 ? " wide" : ""}">${txt}</div>`, iconSize: [64, 26], iconAnchor: [32, 13] }), zIndexOffset: 500, title: first.s.n, alt: first.s.n, keyboard: false })
          .on("click", () => goGroup(first.i)).addTo(layer);
        if (nos.some((no) => { const x = stops[no - 1]; return x.s.meal || (g.get(x.i) || []).length; })) pts.push([lat, lng]);
      });
      if (pts.length) map.fitBounds(pts, { padding: [24, 24], maxZoom: 16, animate: false });
    });
  }
  // 화면 낭독기에 바뀐 개수를 알린다
  function say(t) {
    let el = document.getElementById("rtSay");
    if (!el) { el = document.createElement("p"); el.id = "rtSay"; el.className = "sr"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.textContent = t;
  }
  const CALM = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function flash(el) {
    if (!el) return;
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  }
  function openFold(box) {
    box.hidden = !box.hidden;
    const b = box.previousElementSibling;
    if (b) b.setAttribute("aria-expanded", String(!box.hidden));
  }
  function goRow(id, instant) {
    const li = document.getElementById("r-" + id);
    if (!li) return;
    const rest = li.closest(".rest");
    if (rest && rest.hidden) openFold(rest);
    li.scrollIntoView({ block: "center", behavior: instant || CALM ? "instant" : "smooth" });
    flash(li);
  }
  function goGroup(i, smooth) {
    const el = document.getElementById(`g-${cur}-${i}`);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: smooth === false || CALM ? "instant" : "smooth" });
    flash(el);
  }

  // ---------- 조작
  app.addEventListener("click", (e) => {
    const row = e.target.closest(".rows li[id] a:not(.gmap)");
    if (row) { try { sessionStorage.setItem(SEAT, JSON.stringify({ d: cur, id: row.closest("li").id.slice(2) })); } catch (e2) { /* */ } return; }
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.day && t.dataset.day !== cur) {
      cur = t.dataset.day; focusStop = null;
      history.replaceState(null, "", "#" + cur);
      render();
      const tab = app.querySelector(`[data-day="${cur}"]`);
      if (tab) tab.focus();
    } else if (t.dataset.walk && +t.dataset.walk !== walk) {
      walk = +t.dataset.walk;
      try { localStorage.setItem(LS_WALK, String(walk)); } catch (e2) { /* */ }
      const y = window.scrollY;
      render();
      window.scrollTo(0, y);
      const b = app.querySelector(`.seg [data-walk="${walk}"]`);
      if (b) b.focus({ preventScroll: true });
      say(`걸어서 ${walk}분 안, ${total(dayOf(cur))}곳`);
    } else if (t.dataset.more) {
      const box = t.nextElementSibling;
      openFold(box);
      if (!box.hidden) { const a = box.querySelector("a"); if (a) a.focus({ preventScroll: true }); }
    }
  });
  // 날짜 탭: 좌우 화살표
  app.addEventListener("keydown", (e) => {
    const t = e.target.closest("[role=tab]");
    if (!t || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const i = IT.days.findIndex((d) => d.d === t.dataset.day) + (e.key === "ArrowRight" ? 1 : -1);
    const d = IT.days[(i + IT.days.length) % IT.days.length];
    const b = app.querySelector(`[data-day="${d.d}"]`);
    if (b) { e.preventDefault(); b.click(); }
  });
  window.addEventListener("storage", (e) => { if (e.key && /pick/.test(e.key)) render(); });
  // 가게 사진을 못 받았으면(신호가 끊김) 깨진 그림 대신 빈 칸
  document.addEventListener("error", (e) => { const im = e.target; if (im && im.tagName === "IMG" && im.classList.contains("th")) { const sp = document.createElement("span"); sp.className = "th emo"; sp.setAttribute("aria-hidden", "true"); sp.textContent = im.dataset.e || "🍽"; im.replaceWith(sp); } }, true);

  render();
  Promise.allSettled([loadScript("data/restaurants.js"), loadScript("data/review_photos.js")]).then(() => {
    LIST = (window.MATZIP && window.MATZIP.restaurants) || [];
    BY = new Map(LIST.map((r) => [r.id, r]));
    REV = window.MATZIP_REVIEW || {};
    groupsCache.clear();
    render();
    const back = seat && seat.d === cur && document.getElementById("r-" + seat.id);
    const i = focusStop != null ? focusStop : hashM || app.querySelector(".late-link") ? null : nowGroup(); // 식사 일정이 끝난 밤에는 맨 위 '호텔 근처' 안내부터
    focusStop = null;
    if (back) requestAnimationFrame(() => goRow(seat.id, true));
    else if (i != null) requestAnimationFrame(() => goGroup(i, false));
  });
  const everyMin = () => { markNow(); freshChips(); };
  setInterval(everyMin, 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) everyMin(); });
  // 뒤로 가기로 되살아난 화면: 맛집지도에서 고른 가게가 바뀌었을 때만 다시 그리고, 누른 줄로 돌아간다
  let picks = "";
  const picksNow = () => { try { return localStorage.getItem("matzip:picks") || ""; } catch (e) { return ""; } };
  window.addEventListener("pagehide", () => { picks = picksNow(); });
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted || picks === picksNow()) return;
    render();
    let at = null;
    try { at = JSON.parse(sessionStorage.getItem(SEAT)); } catch (e2) { /* */ }
    if (at && at.d === cur) goRow(at.id, true);
  });
})();
