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
  const hhmm = (t) => (mins(t) >= 1440 ? String(Math.floor(mins(t) / 60) - 24).padStart(2, "0") + t.slice(t.indexOf(":")) : t);
  const dayOf = (d) => IT.days.find((x) => x.d === d);
  // 지도 핀 번호: 좌표가 있는 일정(공항 제외) 순서, 1부터
  const stopNos = (day) => { const m = new Map(); let n = 0; day.stops.forEach((s, i) => { if (s.lat != null && s.k !== "air") m.set(i, ++n); }); return m; };
  const label = (d) => { const x = new Date(d + "T00:00:00"); return `${x.getMonth() + 1}/${x.getDate()} ${WD[x.getDay()]}`; };

  let walk = 10;
  try { const v = +localStorage.getItem(LS_WALK); if (WALKS.includes(v)) walk = v; } catch (e) { /* */ }
  // 날짜: 주소(#2026-12-29 또는 #2026-12-29/9) > 여행 중이면 오늘(일본 시각) > 첫날
  const hashM = decodeURIComponent(location.hash.slice(1)).match(/^(\d{4}-\d{2}-\d{2})(?:\/(\d+))?$/);
  const todayJst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  let cur = (hashM && dayOf(hashM[1]) ? hashM[1] : dayOf(todayJst) ? todayJst : IT.days[0].d);
  let focusStop = hashM && hashM[1] === cur && hashM[2] != null ? +hashM[2] : null;

  let BY = null, LIST = [], REV = {};
  const groupsCache = new Map();
  function groups(day) {
    const k = day.d + "|" + walk;
    if (!groupsCache.has(k)) groupsCache.set(k, T.routeNear(day, LIST, { walk }));
    return groupsCache.get(k);
  }
  const total = (day) => new Set([...groups(day).values()].flatMap((g) => g.map((x) => x.r.id))).size;

  // ---------- 그리기
  function pickFor(day, s) {
    if (!s.meal || s.meal.kind === "breakfast") return null;
    try { const slot = T.slotOn(day.d, s.meal.kind); return slot ? T.loadPicks(localStorage)[T.slotKey(slot)] || null : null; } catch (e) { return null; }
  }
  // 영업 칩: 닫는 시각까지, 45분 안에 닫으면 노랗게(일정 카드와 같은 규칙)
  function stText(st, close, at) {
    if (!st) return ["", ""];
    if (st.s === "q") return ["영업 확인", "w"];
    if (st.s === "w") return ["연말 확인", "w"];
    if (st.s === "x") return [st.t, "x"];
    return [close ? "~" + hhmm(close) : st.t, close && at != null && mins(close) - at <= 45 ? "w" : "o"];
  }
  function rowHtml(x, tag) {
    const { r, st, walk: wk, close, at } = x;
    const file = REV[r.id] && REV[r.id].files && REV[r.id].files[0];
    const th = file ? `<img class="th" src="${esc(file)}" alt="" loading="lazy">` : `<span class="th emo" aria-hidden="true">${emoji(r.category)}</span>`;
    const lv = r.legend_level || 1;
    const [sTxt, sCls] = stText(st, close, at);
    return `<li id="r-${esc(r.id)}"><a href="./#${esc(r.id)}">${th}<span class="nm"><b>${esc(r.name_ko)}</b><small>${esc(r.dish || r.category || "")}</small>
      <span class="meta">${tag ? `<span class="tag">${esc(tag)}</span>` : ""}<span class="lv" title="등급 ${lv}">${"★".repeat(lv)}</span>${r.tabelog_score ? `<span>타베로그 ${r.tabelog_score.toFixed(2)}</span>` : ""}</span></span>
      <span class="nr">${sTxt ? `<span class="st ${sCls}">${esc(sTxt)}</span>` : ""}<span>도보 ${wk}분</span></span></a></li>`;
  }
  function closeOf(st, at) {
    const sp = st && (st.spans || []).find((p) => at >= mins(p[0]) && at < mins(p[1]));
    return sp ? sp[1] : null;
  }
  function groupHtml(day, s, i, list) {
    const meal = !!s.meal, at = T.stopTime(s);
    const pick = pickFor(day, s);
    const opts = meal ? (s.meal.opts || []).map((o) => BY && BY.get(o.id)).filter(Boolean) : [];
    if (pick && BY && BY.get(pick) && !opts.some((r) => r.id === pick) && !list.some((x) => x.r.id === pick)) opts.unshift(BY.get(pick));
    const optRows = opts.map((r) => {
      const st = T.dayStatus(r, day.d, mins(at));
      return rowHtml({ r, st, walk: T.walkMin(T.dist(s, r)), close: closeOf(st, mins(at)), at: mins(at) }, r.id === pick ? "내가 고른 곳" : "일정 후보");
    });
    const extra = meal ? (s.meal.extra || []).map((x) => `<li class="memo"><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.ja || x.n)}" target="_blank" rel="noopener noreferrer"><span class="th emo" aria-hidden="true">🏮</span><span class="nm"><b>${esc(x.n)}</b><small>${esc(x.w || "")}</small><span class="meta"><span class="tag">일정 메모</span></span></span><span class="nr"><span>구글 지도 ↗</span></span></a></li>`) : [];
    const rows = list.map((x) => rowHtml({ ...x, at: mins(at) }, x.r.id === pick ? "내가 고른 곳" : ""));
    const shown = rows.slice(0, SHOW), rest = rows.slice(SHOW);
    const head = meal ? `${KIND[s.meal.kind]} ${esc(at)} 기준` : `${esc(at)} 도착 기준`;
    const empty = !list.length ? `<p class="none">이 시각에 걸어서 ${walk}분 안에 여는 다른 곳은 DB에 없어요.${walk < 15 ? ` <button type="button" class="linkbtn" data-walk="15">15분까지 넓히기</button>` : ""}</p>` : "";
    return `<section class="grp${meal ? " meal" : ""}" id="g-${day.d}-${i}" data-i="${i}" aria-labelledby="h-${day.d}-${i}">
      <h2 id="h-${day.d}-${i}"><span class="no" aria-label="지도 ${stopNos(day).get(i)}번">${stopNos(day).get(i)}</span><span class="t">${esc(s.t)}</span><span class="nm">${esc(s.n)}</span><span class="cnt">${optRows.length + list.length}곳</span></h2>
      <p class="sub">${head}${optRows.length ? ` · 일정 후보 ${optRows.length}곳 포함` : ""}</p>
      <ul class="rows">${optRows.join("")}${extra.join("")}${shown.join("")}</ul>
      ${rest.length ? `<ul class="rows rest" hidden>${rest.join("")}</ul><button type="button" class="more" data-more="${i}">나머지 ${rest.length}곳 더 보기</button>` : ""}
      ${empty}
      <a class="near-map" href="./#near=${s.lat},${s.lng},${encodeURIComponent(s.n)}">${icon("map")}맛집 지도에서 이 근처 보기</a>
    </section>`;
  }
  function dayHtml(day) {
    if (!BY) return `<p class="loading">맛집 DB를 불러오는 중…</p>`;
    const g = groups(day);
    const parts = day.stops.map((s, i) => {
      const list = g.get(i) || [];
      if (!s.meal && !list.length) return "";
      return groupHtml(day, s, i, list);
    }).join("");
    return parts || `<p class="none">이날 동선 근처에 여는 곳이 DB에 없어요.</p>`;
  }
  function tabsHtml() {
    return IT.days.map((d) => `<button type="button" role="tab" aria-selected="${d.d === cur}" aria-controls="rtList" data-day="${d.d}" style="--t:${d.tone}"><b>${label(d.d)}</b><small>${BY ? total(d) + "곳" : esc(d.city)}</small></button>`).join("");
  }
  function render() {
    const day = dayOf(cur);
    app.style.setProperty("--tone", day.tone);
    app.innerHTML = `
      <header class="rt-head wrap"><h1>동선 맛집</h1>
        <p>여행 일정의 각 장소에서 걸어서 갈 수 있고 <b>그 시각에 여는</b> 맛집이에요. 가게를 누르면 맛집 지도에서 자세히 보여요.</p></header>
      <div class="rt-bar"><div class="wrap"><div class="rt-days" role="tablist" aria-label="날짜">${tabsHtml()}</div>
        <div class="rt-ctrl"><span id="walkLbl">걸어서</span><div class="seg" role="group" aria-labelledby="walkLbl">${WALKS.map((w) => `<button type="button" data-walk="${w}" aria-pressed="${w === walk}">${w}분</button>`).join("")}</div>
        <a class="to-trip" href="trip.html#day-${cur}">${icon("cal")}이날 일정</a></div></div></div>
      <div class="rt-grid wrap">
        <div class="rt-mapcol"><div class="rt-map card" id="rtMap" role="region" aria-label="${esc(label(cur))} 동선과 맛집 지도"></div>
          <p class="rt-legend"><span class="lg stop">1</span>일정 순서 <span class="lg food">🍜</span>맛집 · 핀을 누르면 목록으로</p></div>
        <div class="rt-list" id="rtList" role="tabpanel" aria-label="${esc(label(cur))} 동선 맛집">${dayHtml(day)}</div>
      </div>
      <footer class="rt-foot wrap"><p>도보 시간은 직선거리 × 1.3, 분당 80m로 어림했어요. 영업은 맛집 DB의 요일별 영업시간·정기휴무·연말 표기 기준이고, 닫기까지 식사 칸은 50분, 둘러보는 곳은 30분 넘게 남은 가게만 넣었어요. 연말 영업은 가게마다 다시 확인하세요.</p></footer>`;
    drawMap(day);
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
      g.forEach((list) => list.forEach(({ r }) => {
        L.marker([r.lat, r.lng], { icon: L.divIcon({ className: "fdw", html: `<div class="fd">${emoji(r.category)}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }), title: r.name_ko, alt: r.name_ko, keyboard: false })
          .on("click", () => goRow(r.id)).addTo(layer);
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
  function flash(el) {
    if (!el) return;
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  }
  function goRow(id) {
    const li = document.getElementById("r-" + id);
    if (!li) return;
    const rest = li.closest(".rest");
    if (rest && rest.hidden) { rest.hidden = false; const b = rest.nextElementSibling; if (b && b.classList.contains("more")) b.remove(); }
    li.scrollIntoView({ block: "center", behavior: "smooth" });
    flash(li);
  }
  function goGroup(i, smooth) {
    const el = document.getElementById(`g-${cur}-${i}`);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: smooth === false ? "auto" : "smooth" });
    flash(el);
  }

  // ---------- 조작
  app.addEventListener("click", (e) => {
    const t = e.target.closest("button");
    if (!t) return;
    if (t.dataset.day && t.dataset.day !== cur) {
      cur = t.dataset.day;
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
    } else if (t.dataset.more) {
      const ul = t.previousElementSibling;
      if (ul) ul.hidden = false;
      t.remove();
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

  render();
  Promise.allSettled([loadScript("data/restaurants.js"), loadScript("data/review_photos.js")]).then(() => {
    LIST = (window.MATZIP && window.MATZIP.restaurants) || [];
    BY = new Map(LIST.map((r) => [r.id, r]));
    REV = window.MATZIP_REVIEW || {};
    groupsCache.clear();
    render();
    if (focusStop != null) { const i = focusStop; focusStop = null; requestAnimationFrame(() => goGroup(i, false)); }
  });
})();
