/* 호텔 근처 — 앱 스타일: 도시 세그먼트 · 종류 칩 · 목록/지도 전환 · 하단 시트 상세
   데이터: data/our_hotels.js(숙소·추천) + data/restaurants.js(맛집 DB) */
(function () {
  "use strict";
  const HOTELS = window.MATZIP_OUR_HOTELS || [];
  const D = window.MATZIP || { restaurants: [], categories: [] };
  const BY = new Map(D.restaurants.map((r) => [r.id, r]));
  (window.MATZIP_OUR_EXTRAS || []).forEach((x) => BY.set(x.id, { ...x, extra: true }));
  const CAT = Object.fromEntries((D.categories || []).map((c) => [c.name, c]));
  const $ = (id) => document.getElementById(id);
  const { esc, dist, walkMin, mTxt, md, dLabel, dayStatus, openNow, icon } = window.TripLib;
  const FAV_LS = "matzip:fav";
  const readFav = () => new Set(TripLib.readIds(localStorage, FAV_LS));
  let FAV = readFav();
  const NEAR_M = 1200;
  const nowJ = new Date(Date.now() + 9 * 3600e3);
  const jst = nowJ.toISOString().slice(0, 10), hourJ = nowJ.getUTCHours(), minJ = hourJ * 60 + nowJ.getUTCMinutes();
  const SVG = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const IC = {
    map: SVG('<path d="M9 4.5 3.5 6.6v13l5.5-2.1 6 2.1 5.5-2.1v-13L15 6.6z"/><path d="M9 4.5v13M15 6.6v13"/>'),
    list: SVG('<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".9"/><circle cx="4" cy="12" r=".9"/><circle cx="4" cy="18" r=".9"/>'),
    nav: SVG('<path d="M12 3 4.5 20.5 12 16l7.5 4.5z"/>'),
    taxi: SVG('<rect x="4" y="9" width="16" height="8" rx="2"/><path d="M6.5 9 8 5.5h8L17.5 9M7.5 17v2M16.5 17v2"/><circle cx="8" cy="13" r=".8"/><circle cx="16" cy="13" r=".8"/>'),
    pin: SVG('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
    grid: SVG('<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>'),
  };
  const SEC_COLOR = { dinner: "#d1495b", ramen: "#c2410c", lunch: "#c2410c", morning: "#1a73e8", cafe: "#8a5a2b", bar: "#6a4fb0", rest: "#7a756c" };
  const ORDER = hourJ < 5 ? ["bar", "ramen", "dinner"] : hourJ < 10 ? ["morning", "ramen", "cafe"] : hourJ < 16 ? ["lunch", "ramen", "cafe"] : ["dinner", "bar", "ramen"];

  const S = { hid: null, cat: "all", date: "", meal: null, walk: false, view: "list", lv: 0, sort: "rec" };
  const KEEP = "matzip:near-keep"; let myCat = false; // 손으로 고른 분류인지(새로 열릴 때 그것만 되살린다)
  // 정렬: 추천순(우리 순서) / 별점순(등급 → 타베로그) / 가까운순 / 타베로그 점수순
  const SORTS = [["rec", "추천순"], ["lv", "별점순"], ["dist", "가까운순"], ["score", "타베로그순"]];
  const sc = (r) => r.tabelog_score || 0;
  function sortIts(its) {
    const a = [...its];
    if (S.sort === "lv") a.sort((x, y) => (y.r.legend_level || 0) - (x.r.legend_level || 0) || sc(y.r) - sc(x.r));
    else if (S.sort === "dist") a.sort((x, y) => dist(H, x.r) - dist(H, y.r));
    else if (S.sort === "score") a.sort((x, y) => sc(y.r) - sc(x.r));
    if (S.date === jst && !S.meal) { const g = new Map(a.map((x) => [x.r.id, liveRank(x.r)])); a.sort((x, y) => g.get(x.r.id) - g.get(y.r.id)); } // 오늘을 볼 때는 지금 여는 집부터
    const day = S.date || ""; // 연말에는 그날 여는 것이 확인된 집부터. 쉬는 집은 맨 뒤
    if (S.sort === "rec" && (day === "2026-12-30" || day === "2026-12-31")) { const g = new Map(a.map((x) => { const d = dayStatus(x.r, day); return [x.r.id, d.s === "x" ? 2 : d.s !== "o" || d.u ? 1 : 0]; })); a.sort((x, y) => g.get(x.r.id) - g.get(y.r.id)); }
    return a;
  }
  let H = null, ITEMS = [], REST = [], SECS = [];

  // ---------- 판단 도우미
  function bookKind(r) { if (r.extra) return null; if (r.reservation === "필수") return "must"; if (r.reservation === "권장" || TripLib.needBook(r)) return "rec"; return "walk"; }
  function bookPill(r) {
    const k = bookKind(r);
    if (!k) return "";
    const how = r.booking_type === "앱예약" ? "온라인" : r.booking_type === "전화예약만" ? "전화" : "";
    const t = k === "must" ? `예약 필수${how ? "·" + how : ""}` : k === "rec" ? `예약 권장${how ? "·" + how : ""}` : r.booking_type === "원격줄서기" ? "원격 번호표" : "예약 없이";
    return `<span class="pill ${k}">${k === "walk" ? "🚶" : how === "전화" ? "☎️" : "📱"} ${esc(t)}</span>`;
  }
  const stars = (lv) => (lv ? `<span class="lv" aria-label="${["", "추천", "강력 추천", "필수 레전드"][lv]}">${"★".repeat(lv)}</span>` : "");
  const plain = (html) => String(html || "").replace(/<[^>]+>/g, "");
  const dest = (r) => encodeURIComponent((r.name_ja || r.name_ko) + " " + (r.address_ja || ""));
  const dirUrl = (r) => `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${dest(r)}`;
  const dirFromHotel = (r) => `https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=${H.lat},${H.lng}&destination=${dest(r)}`;
  const gmapsUrl = (r) => (r.links && r.links.google_maps) || r.google_maps_uri || `https://www.google.com/maps/search/?api=1&query=${dest(r)}`;
  const sameFood = (a, b) => {
    const n = (s) => String(s || "").toLowerCase().replace(/\([^)]*\)|（[^）]*）/g, "").replace(/[\s·・,，.。]/g, "");
    const x = n(a), y = n(b);
    if (!x || !y) return false;
    if (x === y) return true;
    const short = x.length < y.length ? x : y, long = x.length < y.length ? y : x;
    return long.includes(short) && short.length >= long.length * 0.55;
  };
  const mins = (t) => { const [h, m] = String(t || "0:0").split(":").map((n) => +n || 0); return h * 60 + m; };
  // 아침 추천은 점심·저녁 칸 시각이 아니라 08:00에 여는지로 본다
  const MORNING = () => new Set(SECS.filter((s) => s.k === "morning").flatMap((s) => s.items.map((it) => it.id)));
  function statusAt(r, date) {
    if (S.meal && S.meal.date === date && MORNING().has(r.id)) { const whole = dayStatus(r, date); return whole.s === "x" ? whole : (dayStatus(r, date, 480).s === "x" ? whole : dayStatus(r, date, 480)); }
    const min = S.meal && S.meal.date === date ? mins(S.meal.time) : null;
    return dayStatus(r, date, min);
  }
  const statuses = (r) => H.days.map((dd) => ({ d: dd.d, ...statusAt(r, dd.d) }));
  // 목록 한 줄 요약: 고른 날짜 → 그날 / 아니면 쉬는 날만 따로 + '그 외 영업'
  function statusPill(r) {
    const sts = statuses(r);
    if (S.date && S.date === jst && !S.meal) {
      const on = openNow(r, jst, minJ);
      if (on) return `<span class="pill live ${on.s}">${on.s === "open" ? '<i class="dot"></i>' : ""}${esc(on.t)}</span>`;
    }
    if (S.date && S.meal && S.meal.date === S.date && !MORNING().has(r.id)) { // 끼니 시각이 정해졌으면 다른 탭과 같은 표시(마지막 주문 시각)
      const c = TripLib.openChip(r, S.date, mins(S.meal.time));
      return `<span class="pill ${c.c}${c.t === "연말 휴무일 수도" ? " ye" : ""}">${c.c === "w" && !c.t.includes("~") ? "⚠ " : ""}${esc(c.t)}</span>`;
    }
    if (S.date) {
      const st = sts.find((x) => x.d === S.date) || { s: "q", t: "확인" };
      const ye = st.s === "w";
      return `<span class="pill ${st.u ? "u" : st.s}${ye ? " ye" : ""}">${st.s === "o" ? (st.u ? "평소 " : "영업 ") + esc(st.t) : st.s === "x" ? `${dLabel(S.date)} 휴무` : "⚠ " + esc(st.t)}</span>`;
    }
    const ex = sts.filter((x) => x.s !== "o"), ok = sts.filter((x) => x.s === "o");
    const out = [];
    if (ok.length) {
      const cnt = {}; ok.forEach((x) => { cnt[x.t] = (cnt[x.t] || 0) + 1; });
      const main = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      out.push(`<span class="pill o">${ex.length ? "그 외 " : ok.length > 1 ? "매일 " : ""}${esc(main)}${Object.keys(cnt).length > 1 ? " 등" : ""}</span>`);
    }
    const xs = ex.filter((x) => x.s === "x"), ws = ex.filter((x) => x.s !== "x");
    if (xs.length) out.unshift(`<span class="pill x">${xs.map((x) => md(x.d).d).join("·")}일 휴무</span>`);
    if (ws.length) out.push(`<span class="pill w">⚠ ${ws.map((x) => md(x.d).d).join("·")}일 여는지 모름</span>`);
    return out.join("");
  }
  // 지도 영역: 사용자가 지도를 움직이면 그 안에 보이는 곳만 목록에 (S.bounds), 지도 위치는 S.mapView 로 유지
  const inView = (r) => !S.bounds || S.bounds.contains([r.lat, r.lng]);
  const night = minJ < 300, openLate = (r) => { const o = night && S.date === jst && !S.meal && openNow(r, jst, minJ); return !!o && (o.s === "open" || o.s === "soon"); }; // 새벽: 어젯밤부터 여는 집
  const liveRank = (r) => { const o = openNow(r, jst, minJ); if (!o) return 2; if (TripLib.dayStatus(r, jst).s === "w") return 2; return o.s === "closed" ? 3 : o.s === "later" ? 2 : bookKind(r) === "must" || TripLib.tooLate(r, jst, minJ, dist(H, r)) ? 1 : 0; };
  const payPill = (r) => { const t = r.extra ? "" : TripLib.payBrief(r); return t ? `<span class="pill w">💴 ${esc(t)}</span>` : ""; };
  const visible = (r) => !(S.date && statusAt(r, S.date).s === "x" && !openLate(r)) && !(S.walk && bookKind(r) !== "walk") && !(S.lv && (r.legend_level || 0) < S.lv);

  // ---------- 데이터 준비
  // 고른 끼니가 이 호텔에 묵는 날이 아니면(오사카 탭에서 12/27 교토 점심) 기준으로 쓰지 않는다
  let slotNow = null;
  function useSlot(slot) {
    slotNow = slot;
    S.meal = slot && H.days.some((d) => d.d === slot.date) && (!slot.hotel || slot.hotel === H.id) ? slot : null;
    // 끼니 시각이 지난 밤에는 끼니 대신 오늘 날짜로(지금 여는지 보이게)
    S.date = S.meal ? S.meal.date : !slot && H.days.some((d) => d.d === jst) ? jst : "";
  }
  function prepare(hid) {
    H = HOTELS.find((x) => x.id === hid) || HOTELS[0];
    S.hid = H.id;
    const during = H.days.some((dd) => dd.d === jst);
    SECS = during ? [...H.sections].sort((a, b) => ((ORDER.indexOf(a.k) + 1 || 9) - (ORDER.indexOf(b.k) + 1 || 9))) : H.sections;
    const used = new Set(); let no = 0;
    ITEMS = [];
    SECS.forEach((s) => s.items.forEach((it) => {
      if (!BY.has(it.id) || used.has(it.id)) return;
      used.add(it.id); no += 1;
      ITEMS.push({ r: BY.get(it.id), note: it.note, sec: s.k, no, color: SEC_COLOR[s.k] || "#555" });
    }));
    REST = D.restaurants.filter((r) => r.region === H.region && !used.has(r.id) && r.lat && dist(H, r) <= NEAR_M)
      .sort((a, b) => (a.price_level === 4) - (b.price_level === 4) || (b.legend_level || 0) - (a.legend_level || 0) || (b.tabelog_score || 0) - (a.tabelog_score || 0))
      .map((r) => ({ r, note: "", sec: "rest", no: null, color: SEC_COLOR.rest }));
    S.bounds = null; S.mapView = null;
  }
  const findItem = (id) => ITEMS.find((x) => x.r.id === id) || REST.find((x) => x.r.id === id);

  // ---------- 그리기
  const avoid = (r) => (S.meal && S.date === S.meal.date ? TripLib.avoidWhy(S.meal, r.id) : "");
  function row(it) {
    const r = it.r, c = CAT[r.category] || { emoji: "📍" }, m = dist(H, r);
    const meta = [`<span class="w">🚶 ${walkMin(m)}분</span>`, r.tabelog_score ? `타베로그 ${r.tabelog_score.toFixed(2)}` : "", r.google_rating ? `구글 ${r.google_rating}` : "", esc(TripLib.priceRange(r, S.meal ? S.meal.meal : ""))].filter(Boolean).map((x) => (x[0] === "<" ? x : `<span>${x}</span>`)).join("");
    const note = it.note ? plain(it.note) : "";
    return `<li><div class="row" role="button" tabindex="0" data-open="${esc(r.id)}">
      <span class="av" style="background:${it.color}1f">${esc(c.emoji)}${it.no ? `<i style="background:${it.color}">${it.no}</i>` : ""}</span>
      <div class="rb"><div class="rt"><b>${esc(r.name_ko)}</b>${stars(r.legend_level)}</div>
        ${r.dish ? `<div class="rdish">🍴 ${esc(r.dish)}</div>` : `<div class="rdish catfall">${esc(c.emoji)} ${esc(r.category || "")}</div>`}
        <div class="rm">${meta}</div>
        ${avoid(r) ? `<div class="ravoid">이 끼니엔 피해요 · ${esc(avoid(r))}</div>` : ""}
        <div class="pills">${statusPill(r)}${bookPill(r)}${payPill(r)}${r.extra ? '<span class="pill ex">DB 밖 카페</span>' : ""}${r.smoking === "흡연가능" ? '<span class="pill smoke">🚬 흡연</span>' : ""}</div>
        ${note ? `<div class="rn">${esc(note)}</div>` : ""}</div>
      <div class="rside">${r.extra ? "" : `<button type="button" class="fav" data-fav="${esc(r.id)}" aria-pressed="${FAV.has(r.id)}" aria-label="찜">${FAV.has(r.id) ? "♥" : "♡"}</button>`}${TripLib.gmapBtn(r, "mini-g", "구글맵", gmapsUrl(r))}</div>
    </div></li>`;
  }
  function filterBar() {
    return `<div class="chips" style="margin-top:14px" role="group" aria-label="날짜">
      ${S.meal && S.date === S.meal.date ? `<span class="mealnow">${esc(S.meal.label)} ${esc(S.meal.time)} 기준</span>` : ""}
      <button type="button" class="chip" data-date="" aria-pressed="${!S.date}">모든 날짜</button>
      ${H.days.map((dd) => `<button type="button" class="chip${dd.d === jst ? " today" : ""}" data-date="${dd.d}" aria-pressed="${S.date === dd.d}">${dLabel(dd.d)}</button>`).join("")}
      <button type="button" class="chip" data-walk aria-pressed="${S.walk}">🚶 예약 없이</button></div>`;
  }
  function sortBar() {
    return `<div class="chips frow2" role="group" aria-label="등급·정렬">
      ${[[3, "★★★만"], [2, "★★ 이상"]].map(([v, t]) => `<button type="button" class="chip lvc" data-lv="${S.lv === v ? 0 : v}" aria-pressed="${S.lv === v}">${t}</button>`).join("")}
      <span class="csep" aria-hidden="true"></span>
      ${SORTS.map(([k, t]) => `<button type="button" class="chip soc" data-sort="${k}" aria-pressed="${S.sort === k}">${t}</button>`).join("")}</div>
      ${S.lv ? '<p class="note-s">★★★ 필수 레전드(타베로그 3.80+·미쉐린 별·Tabelog Award) · ★★ 강력 추천(3.60+·백명점·빕구르망) · ★ 추천. 별이 없는 DB 밖 카페는 빠져요.</p>' : ""}`;
  }
  function footNotes() {
    return `<p class="note-s">★ 추천 · ★★ 강력 추천 · ★★★ 꼭 가 볼 집</p>
      ${S.date && ITEMS.concat(REST).some((it) => visible(it.r) && statusAt(it.r, S.date).s === "w") ? '<p class="note-s ye-note">‘연말 휴무일 수도’는 쉬는 날짜를 못 찾은 곳이에요. 가기 전에 전화해 봐요.</p>' : ""}`;
  }
  function renderBar() {
    $("city").innerHTML = HOTELS.map((h) => `<button type="button" role="tab" data-city="${esc(h.id)}" aria-selected="${h.id === S.hid}">${esc(h.city)}<small>${esc(h.when.replace(/\s*\d박$/, ""))}</small></button>`).join("");
    renderCats();
    $("viewBtn").innerHTML = S.view === "list" ? IC.map : IC.list;
    $("viewBtn").setAttribute("aria-label", S.view === "list" ? "지도로 보기" : "목록으로 보기");
    document.documentElement.style.setProperty("--barh", $("bar").offsetHeight + "px");
  }
  // 오늘 날짜 단추가 화면 밖이면 보이게 민다
  function showDay() {
    const on = document.querySelector('.chips [data-date][aria-pressed="true"]'), row = on && on.closest(".chips");
    if (row && row.scrollWidth > row.clientWidth + 4) row.scrollLeft += on.getBoundingClientRect().left - row.getBoundingClientRect().left - 60;
  }
  function renderCats() {
    const n = (k) => (k === "all" ? ITEMS : k === "rest" ? REST : ITEMS.filter((x) => x.sec === k)).filter((x) => visible(x.r) && inView(x.r)).length;
    const cats = [["all", "추천 전체"], ...SECS.map((s) => [s.k, s.t.split(" · ")[0]]), ["rest", "📋 그 밖에"]];
    const sl = $("cats").scrollLeft;
    $("cats").innerHTML = cats.map(([k, t]) => `<button type="button" class="chip" data-cat="${k}" aria-pressed="${S.cat === k}">${esc(t)}<span class="n">${n(k)}</span></button>`).join("");
    $("cats").scrollLeft = sl;
    const row = $("cats");
    row.classList.toggle("more", row.scrollWidth - row.clientWidth > 12);
    const on = row.querySelector('[aria-pressed="true"]');
    if (on) on.scrollIntoView({ inline: "nearest", block: "nearest" });
  }
  function catForMeal(slot) {
    if (!slot || !H || !window.TripLib) return "all";
    return TripLib.sectionKey(slot, H.sections);
  }
  function mealCat(h) {
    const has = (k) => h.sections.some((s) => s.k === k);
    if ((hourJ >= 16 || (jst < h.ci && /저녁/.test((h.days[0] || {}).t || ""))) && has("dinner")) return "dinner";
    if (hourJ < 5) return ["bar", "ramen"].find((k) => has(k) && ITEMS.some((x) => x.sec === k && openLate(x.r))) || "rest";
    if (hourJ < 10 && has("morning")) return "morning";
    return "all";
  }
  // 저녁부터는 '아침'이 내일 아침이다. 다른 분류로 옮기면 오늘로 되돌린다
  const tmrJ = new Date(new Date(jst + "T00:00:00Z").getTime() + 864e5).toISOString().slice(0, 10);
  let autoTmr = false;
  function nightMorning() {
    if (S.cat === "morning" && minJ >= 1080 && S.date === jst && !S.meal && H.days.some((d) => d.d === tmrJ)) { S.date = tmrJ; autoTmr = true; }
    else if (S.cat !== "morning" && autoTmr) { if (S.date === tmrJ) S.date = jst; autoTmr = false; }
  }
  function renderList() {
    const hero = `<section class="hero ${H.id}">
        <div class="k">🏨 ${esc(H.city)} · ${esc(H.when)}</div>
        <h2>${esc(H.name)}</h2><div class="ja">${esc(H.name_ja)}</div>
        <p class="acc">${esc(H.access)}<br>체크인 ${esc(H.checkin)} · 체크아웃 ${esc(H.checkout)}</p>
        <div class="acts">
          <a href="${esc(H.gmap)}" target="_blank" rel="noopener">${IC.nav}길찾기</a>
          <button type="button" data-taxi>${IC.taxi}택시·전화</button>
          <a href="./#near=${H.lat},${H.lng},${encodeURIComponent(H.short)}">${IC.pin}근처 전체</a>
          <button type="button" data-view="map">${IC.map}지도</button>
        </div></section>`;
    const tips = `<div class="sec-h"><h2>동네 팁</h2><small>옆으로 넘겨 보세요</small></div>
      <div class="tips">${H.brief.map((b, i) => `<div class="tip card"><span class="tn">TIP ${i + 1}</span><div>${b}</div></div>`).join("")}</div>`;
    let html = S.cat === "all" ? hero : "";
    html += filterBar();
    html += `<div class="emap card"><div id="emap" class="emapc" aria-label="호텔 근처 지도"></div>
      <button type="button" class="emap-big" data-view="map">⤢ 크게 보기</button>
      <div class="emap-cap">🏨 호텔 · 숫자 핀 = 아래 추천 번호${S.cat === "all" ? " · 작은 핀 = 그 밖에" : ""} · 핀을 누르면 상세</div></div>`;
    if (S.cat === "all") html += tips;
    html += sortBar() + `<div id="lists">${listsHtml()}</div>` + footNotes();
    $("main").innerHTML = html; showDay();
    drawEmbed();
  }
  function listsHtml() {
    const showSecs = S.cat === "all" ? SECS : SECS.filter((s) => s.k === S.cat);
    const ok = (r) => visible(r) && inView(r);
    let html = "";
    if (S.bounds) {
      const n = (S.cat === "all" ? [...ITEMS, ...REST] : S.cat === "rest" ? REST : ITEMS.filter((x) => x.sec === S.cat)).filter((x) => ok(x.r)).length;
      html += `<div class="areabar"><span>${IC.pin} 지도에 보이는 <b>${n}곳</b>만 보는 중</span><button type="button" data-allarea>전체 보기</button></div>`;
    }
    let shown = 0;
    const top = new Set(); // 맨 위 '지금 갈 수 있는 곳'에 나온 집은 아래 칸에서 뺀다
    if (S.date === jst && !S.meal && !myCat) { // 오늘 바로 갈 곳을 찾을 때: 지금 여는 집을 맨 위에 모은다
      const now = sortIts([...ITEMS, ...REST].filter((x) => ok(x.r) && liveRank(x.r) === 0)).slice(0, 8);
      now.forEach((x) => top.add(x.r.id)); shown += now.length;
      if (now.length) html += `<div class="sec-h"><h2>🟢 지금 갈 수 있는 곳</h2><small>영업 중 · 호텔 근처</small></div><ul class="list card">${now.map(row).join("")}</ul>`;
    }
    if (S.cat !== "rest") showSecs.forEach((s) => {
      const its = ITEMS.filter((x) => x.sec === s.k && ok(x.r) && !top.has(x.r.id));
      if (!its.length) return;
      shown += its.length;
      html += `<div class="sec-h"><h2>${esc(s.t.split(" · ")[0])}</h2><small>${esc(s.sub || "")}</small></div><ul class="list card">${sortIts(its).sort((a, b) => !!avoid(a.r) - !!avoid(b.r)).map(row).join("")}</ul>`;
    });
    if (S.cat === "rest" || S.cat === "all") {
      const rs = sortIts(REST.filter((x) => ok(x.r) && !top.has(x.r.id)));
      if (rs.length) {
        shown += rs.length;
        const lim = S.cat === "all" ? 6 : rs.length;
        html += `<div class="sec-h"><h2>📋 그 밖에 걸어갈 만한 곳</h2>${S.cat === "all" && rs.length > lim ? `<a class="more" href="#" data-cat="rest">${rs.length}곳 모두 ›</a>` : `<small>직선 1.2km 안 · 맛집 DB 자동</small>`}</div>
          <ul class="list card">${rs.slice(0, lim).map(row).join("")}</ul>`;
      }
    }
    if (!shown) html += S.bounds ? `<div class="empty card" style="margin-top:14px">지도에 보이는 곳에는 조건에 맞는 가게가 없어요.<br>지도를 옮기거나 <button type="button" class="chip" data-allarea style="margin-top:10px">전체 보기</button></div>`
      : `<div class="empty card" style="margin-top:14px">조건에 맞는 곳이 없어요.<br><button type="button" class="chip" data-reset style="margin-top:10px">조건 풀기</button></div>`;
    return html;
  }

  // ---------- 지도 (목록 위 지도 카드 · 꽉 찬 지도 · 시트 안 작은 지도가 같이 씀)
  const TOUCH = window.matchMedia("(pointer: coarse)").matches;
  function makeMap(el, opt) {
    const m = L.map(el, Object.assign({ zoomControl: true, tap: false }, opt)).setView([H.lat, H.lng], 15); // 위치 먼저 → 벡터 레이어
    const DARK = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const glOK = window.TripLib.canUseVectorMap();
    if (glOK) {
      const gl = L.maplibreGL({ style: `https://tiles.openfreemap.org/styles/${DARK ? "dark" : "liberty"}`, interactive: false, attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> · &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OSM</a>' }).addTo(m).getMaplibreMap();
      gl.on("styledata", () => { try { (gl.getStyle().layers || []).forEach((ly) => { if (ly.type === "symbol" && ly.layout && ly.layout["text-field"] && JSON.stringify(ly.layout["text-field"]).includes("name")) gl.setLayoutProperty(ly.id, "text-field", ["coalesce", ["get", "name:ko"], ["get", "name:en"], ["get", "name:latin"], ["get", "name"]]); }); } catch (e) { /* */ } });
    } else {
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>' }).addTo(m);
    }
    return m;
  }
  const hotelMarker = () => L.marker([H.lat, H.lng], { icon: L.divIcon({ className: "", html: `<span class="hlbl">${esc(H.short)}</span><div class="hpin">🏨</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: -100, interactive: false });
  // 지금 고른 종류·날짜에 맞는 가게 (전체면 '그 밖에'도 회색 점으로)
  const mapItems = () => (S.cat === "all" ? [...ITEMS, ...REST] : S.cat === "rest" ? REST : ITEMS.filter((x) => x.sec === S.cat)).filter((x) => visible(x.r));
  function plot(m, its) {
    const g = L.layerGroup().addTo(m);
    L.circle([H.lat, H.lng], { radius: 500, color: "#1a73e8", weight: 1, opacity: 0.5, fillOpacity: 0.04, interactive: false }).addTo(g);
    L.circle([H.lat, H.lng], { radius: 1000, color: "#1a73e8", weight: 1, opacity: 0.35, dashArray: "4 6", fill: false, interactive: false }).addTo(g);
    hotelMarker().addTo(g);
    const placed = [], pts = [[H.lat, H.lng]];
    its.forEach((it) => {
      let ll = L.latLng(it.r.lat, it.r.lng);
      const near = placed.filter((q) => q.distanceTo(ll) < 20).length;
      if (near) ll = L.latLng(it.r.lat + 0.00012 * near, it.r.lng + 0.00014 * near);
      placed.push(ll); pts.push([ll.lat, ll.lng]);
      const html = it.no ? `<div class="npin" style="background:${it.color}">${it.no}</div>` : `<div class="npin sm">${esc((CAT[it.r.category] || { emoji: "📍" }).emoji)}</div>`;
      L.marker(ll, { icon: L.divIcon({ className: "", html, iconSize: it.no ? [28, 28] : [24, 24], iconAnchor: it.no ? [14, 14] : [12, 12] }), zIndexOffset: it.no ? 100 : 0, title: it.r.name_ko })
        .on("click", () => openSheet(it.r.id)).on("keypress", (e) => { if (e.originalEvent && /^(Enter| )$/.test(e.originalEvent.key)) openSheet(it.r.id); }).addTo(g);
    });
    return pts;
  }
  let map = null, emap = null, libDone = false;
  const NO_MAP = "지도를 불러오지 못했어요. 목록은 그대로 볼 수 있어요";
  const mapWait = (el) => { if (el) el.innerHTML = `<p class="mapwait">${libDone ? NO_MAP : "지도를 불러오는 중…"}</p>`; };
  function renderMap() {
    $("main").innerHTML = filterBar() + sortBar() + `<div class="mapv"><div id="nmap" class="nmap" aria-label="호텔 근처 지도"></div>
      <div class="mlegend">${SECS.map((s) => `<span><i style="background:${SEC_COLOR[s.k]}"></i>${esc(s.t.split(" · ")[0].replace(/^\S+\s/, ""))}</span>`).join("")}</div></div>`;
    if (!window.L) { mapWait($("nmap")); return; }
    if (map) { map.remove(); map = null; }
    $("nmap").textContent = "";
    map = makeMap("nmap");
    const pts = plot(map, mapItems());
    setTimeout(() => { map.invalidateSize(); map.fitBounds(L.latLngBounds(pts).pad(0.1), { maxZoom: 16 }); }, 30);
  }
  // 목록 위 지도 카드: 폰에선 페이지 스크롤을 막지 않게 끌기 끔(핀 누르기·확대 버튼은 됨)
  function drawEmbed() {
    if (emap) { emap.remove(); emap = null; }
    const el = $("emap"); if (!el) return;
    if (!window.L) { mapWait(el); return; }
    el.textContent = "";
    emap = makeMap(el, { dragging: true, scrollWheelZoom: false, touchZoom: true }); // 한 손가락으로 끌기(페이지 스크롤은 지도 밖에서)
    const its = mapItems().filter((x) => x.no || S.cat === "rest");
    const pts = plot(emap, mapItems());
    // 핀이 너무 퍼지지 않게: 추천(번호) 핀 기준으로 맞춤
    const fit = its.length ? [[H.lat, H.lng], ...its.map((x) => [x.r.lat, x.r.lng])] : pts;
    const m = emap;
    setTimeout(() => {
      m.invalidateSize();
      if (S.mapView) m.setView(S.mapView.c, S.mapView.z, { animate: false });
      else m.fitBounds(L.latLngBounds(fit).pad(0.12), { maxZoom: 16, animate: false });
      // 이 뒤로 생기는 이동·확대는 사람이 한 것 → 목록을 지도 영역에 맞춤
      setTimeout(() => m.on("moveend", () => {
        if (m !== emap) return;
        S.mapView = { c: m.getCenter(), z: m.getZoom() };
        S.bounds = m.getBounds();
        $("lists").innerHTML = listsHtml(); renderCats();
      }), 50);
    }, 30);
  }

  function render() { renderBar(); S.view === "map" ? renderMap() : renderList(); }

  // ---------- 하단 시트
  let sheetItem = null; // 시트에 연 가게. 지도 라이브러리가 늦게 오면 다시 그린다
  let sheetOpen = false, opener = ""; // opener: 시트를 연 줄. 닫으면 그 줄로 초점을 돌려준다
  function behind(on) { [$("main"), $("bar"), document.querySelector(".gnav")].forEach((el) => { if (el) el.inert = on; }); }
  function mealButtons(r) {
    const slot = S.meal;
    if (!slot || r.extra || !window.TripLib) return "";
    const choose = TripLib.chooseSlots().some((s) => TripLib.slotKey(s) === TripLib.slotKey(slot));
    if (!choose) return "";
    const on = TripLib.loadPicks(localStorage)[TripLib.slotKey(slot)] === r.id;
    if (!on && TripLib.slotClosed(r, slot)) return `<p class="note-s">${esc(slot.label)}(${esc(slot.time)})에는 문을 안 열어서 고를 수 없어요.</p>`;
    const inCmp = TripLib.loadCmp(localStorage, slot).includes(r.id);
    const cmp = slot.meal === "dinner" ? `<button type="button" class="btn sec" data-cmp="${esc(r.id)}">${inCmp ? "비교에서 빼기" : "저녁 비교에 담기"}</button>` : "";
    return `<div class="cta2">${cmp}<button type="button" class="btn pri" data-pick="${esc(r.id)}">${on ? "이 끼니에서 빼기" : esc(slot.label) + "에 이걸로"}</button></div>`;
  }
  const readTrip = () => TripLib.readTrip(localStorage);
  function writeTrip(t) { try { localStorage.setItem("matzip:trip", JSON.stringify(t)); } catch (e) { /* */ } }
  function openSheet(id, fromHash) {
    const it = findItem(id); if (!it) return;
    const r = it.r, c = CAT[r.category] || { emoji: "📍" }, m = dist(H, r);
    const sts = statuses(r);
    const bk = (r.links && r.links.booking) || [];
    const k = bookKind(r);
    const second = k && k !== "walk" ? (bk.length ? `<a class="btn acc" href="${esc(bk[0].url)}" target="_blank" rel="noopener">📱 ${esc(bk[0].app)} 예약</a>` : r.phone ? `<a class="btn acc" href="tel:${esc(r.phone)}">☎️ 전화 예약</a>` : "") : "";
    $("sheetBody").innerHTML = `
      <div class="sh-h"><span class="av" style="background:${it.color}1f">${esc(c.emoji)}</span>
        <div><h3>${esc(r.name_ko)} ${stars(r.legend_level)}</h3><small>${esc(r.name_ja || "")} · ${esc(r.category)}</small></div>
        ${r.extra ? "" : `<button type="button" class="fav" data-fav="${esc(r.id)}" aria-pressed="${FAV.has(r.id)}" aria-label="찜" style="margin:0">${FAV.has(r.id) ? "♥" : "♡"}</button>`}
        <button type="button" class="sh-x" data-close aria-label="닫기">✕</button></div>
      <div class="pills" style="margin-top:10px">${bookPill(r)}${payPill(r)}${r.extra ? '<span class="pill ex">맛집 DB 밖 카페</span>' : ""}${r.extra && r.award ? `<span class="pill walk">🏆 ${esc(r.award)}</span>` : ""}${r.smoking === "흡연가능" ? '<span class="pill smoke">🚬 흡연 가능</span>' : ""}</div>
      <div class="stats">
        <div class="stat"><b>🚶 ${walkMin(m)}분</b><span>호텔에서 ${mTxt(m)}</span></div>
        <div class="stat"><b>${r.tabelog_score ? r.tabelog_score.toFixed(2) : "–"}</b><span>타베로그</span></div>
        <div class="stat"><b>${r.google_rating ? "⭐ " + r.google_rating : "–"}</b><span>구글${r.google_reviews ? " " + Number(r.google_reviews).toLocaleString("ko-KR") : ""}</span></div>
      </div>
      ${r.dish ? `<p class="sh-dish">🍴 ${esc(r.dish)}</p>` : `<p class="sh-dish catfall">${esc(c.emoji)} ${esc(r.category || "")}</p>`}
      ${mealButtons(r)}
      ${it.note ? `<p class="sh-note">${it.note}</p>` : r.why ? `<p class="sh-note">${esc(r.why)}</p>` : ""}
      ${(() => {
        const raw = r.serves || r.signature || "";
        if (!raw || sameFood(raw, r.dish)) return "";
        const n = (s) => String(s || "").toLowerCase().replace(/\([^)]*\)|（[^）]*）/g, "").replace(/[\s·・,，.。]/g, "");
        const d = n(r.dish);
        let extra = raw;
        if (d && n(raw).includes(d)) {
          extra = raw.split(/[,，、]/).map((s) => s.trim()).filter((p) => {
            const np = n(p);
            return np && !np.includes(d) && !d.includes(np);
          }).join(", ");
        }
        return extra ? `<p class="sh-sig">${esc(extra)}</p>` : "";
      })()}
      <div class="smap" id="smap" aria-label="호텔에서 가게까지"></div>
      <div class="gmaps">${TripLib.gmapBtn(r, "big", "구글맵 열기", gmapsUrl(r))}<a class="gmap big dir" href="${esc(dirUrl(r))}" target="_blank" rel="noopener">🧭 <span>길찾기</span></a></div>${second ? `<div class="cta2" style="margin-top:8px">${second}</div>` : ""}
      <div class="sh-lbl">우리 날짜</div>
      <div class="dgrid">${sts.map((st) => `<div class="dbox ${st.u ? "u" : st.s}${st.d === jst ? " today" : ""}"><b>${dLabel(st.d)}${st.d === jst ? " · 오늘" : ""}</b>${st.s === "x" ? "✖ " : st.u ? "평소 " : st.s === "o" ? "" : "⚠ "}${esc(st.t)}</div>`).join("")}</div>${sts.some((st) => st.u) ? '<p class="note-s">‘평소’는 평소 영업시간이에요. 연말에 쉬는지 적힌 곳을 못 찾았으니 가기 전에 전화해 보세요.</p>' : ""}
      <div class="sh-lbl">영업·위치</div>
      <div class="kv"><div>🕐 ${esc(TripLib.plainHours(r.hours) || "영업시간 확인")}</div>${r.closed ? `<div>🚫 휴무: ${esc(r.closed)}</div>` : ""}${r.station ? `<div>🚉 ${esc(r.station)}</div>` : ""}<div>💴 ${esc(TripLib.priceText(r.price_note))}</div>${r.tips && !it.note ? `<div>💡 ${esc(r.tips)}</div>` : ""}</div>
      <div class="links">
        ${r.extra ? "" : `<a href="./#${encodeURIComponent(r.id)}">맛집 지도에서 보기</a>`}
        <a href="${esc(dirFromHotel(r))}" target="_blank" rel="noopener">호텔에서 출발 길찾기</a>
        ${r.tabelog_url ? `<a href="${esc(r.tabelog_url.replace("tabelog.com/", "tabelog.com/kr/"))}" target="_blank" rel="noopener">타베로그 (한국어)</a>` : ""}
        ${r.src ? `<a href="${esc(r.src)}" target="_blank" rel="noopener">정보 출처</a>` : ""}
      </div>`;
    if (!sheetOpen) opener = document.activeElement && document.activeElement.closest ? (document.activeElement.closest("[data-open]") || {}).dataset?.open || "" : "";
    $("scrim").hidden = false; $("sheet").hidden = false;
    behind(true);
    const head = $("sheetBody").querySelector("h3");
    head.id = "sheetName"; head.tabIndex = -1;
    $("sheet").setAttribute("aria-labelledby", "sheetName");
    head.focus({ preventScroll: true });
    $("sheet").querySelector(".sc").scrollTop = 0;
    requestAnimationFrame(() => { $("scrim").classList.add("on"); $("sheet").classList.add("on"); });
    sheetItem = it; drawSheetMap(it);
    if (!sheetOpen && !fromHash) history.pushState({ sheet: id }, "", `#${S.hid}/${id}`);
    sheetOpen = true;
  }
  let smap = null;
  function dropMap(m) {
    if (!m) return;
    try { m.off(); m.remove(); } catch (e) { /* 시트를 닫는 중 타일 레이어가 위치를 묻지 않게 */ }
  }
  function drawSheetMap(it) {
    dropMap(smap); smap = null;
    const el = $("smap"); if (!el || !window.L) return;
    const build = () => {
      if (!sheetOpen || !el.isConnected) return;
      if (el.clientWidth < 2 || !$("sheet").classList.contains("on")) { requestAnimationFrame(build); return; }
      if (smap) return;
      smap = makeMap(el, { zoomControl: false, dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, attributionControl: false });
      const m = smap;
      hotelMarker().addTo(m);
      L.polyline([[H.lat, H.lng], [it.r.lat, it.r.lng]], { color: it.color, weight: 3, opacity: .8, dashArray: "5 7" }).addTo(m);
      L.marker([it.r.lat, it.r.lng], { icon: L.divIcon({ className: "", html: `<div class="npin" style="background:${it.color}">${it.no || esc((CAT[it.r.category] || { emoji: "📍" }).emoji)}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }), interactive: false }).addTo(m);
      const fit = () => {
        if (m !== smap || !m._mapPane) return;
        try { m.invalidateSize(false); m.fitBounds(L.latLngBounds([[H.lat, H.lng], [it.r.lat, it.r.lng]]).pad(0.45), { maxZoom: 17, animate: false }); }
        catch (e) { /* 시트가 아직 높이가 없으면 다음 프레임 */ }
      };
      m.whenReady(() => requestAnimationFrame(fit));
    };
    requestAnimationFrame(build);
  }
  function closeSheet(viaPop) {
    if (!sheetOpen) return;
    sheetOpen = false;
    behind(false);
    const back = opener && document.querySelector(`[data-open="${CSS.escape(opener)}"]`);
    if (back) back.focus({ preventScroll: true });
    $("scrim").classList.remove("on"); $("sheet").classList.remove("on"); $("sheet").style.transform = "";
    setTimeout(() => { if (!sheetOpen) { $("scrim").hidden = true; $("sheet").hidden = true; } }, 260);
    if (!viaPop && history.state && history.state.sheet) history.back();
    else if (!viaPop) history.replaceState(null, "", "#" + S.hid);
  }
  window.addEventListener("popstate", () => { if (sheetOpen) closeSheet(true); });
  // 손잡이를 끌어내려 닫기
  (() => {
    let y0 = null, dy = 0;
    const g = $("grab"), sh = $("sheet");
    g.addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; dy = 0; sh.style.transition = "none"; }, { passive: true });
    g.addEventListener("touchmove", (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sh.style.transform = `translateY(${dy}px)`; }, { passive: true });
    g.addEventListener("touchend", () => { sh.style.transition = ""; if (dy > 90) closeSheet(); else sh.style.transform = ""; y0 = null; });
  })();

  function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2200); }
  // 뒤로 가기로 되살아났거나 다른 탭에서 고르기·찜이 바뀌었으면 새로 그린다(열어 둔 가게는 주소에 남아 다시 열린다)
  const kept = () => ["matzip:picks", "matzip:fav", "matzip:cmp", "matzip:meal"].map((k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }).join("|");
  let keptAt = "";
  window.addEventListener("pagehide", () => { keptAt = kept(); });
  window.addEventListener("pageshow", (e) => { if (e.persisted && keptAt !== kept()) location.reload(); });
  window.addEventListener("storage", (e) => { if (!e.key || /^matzip:(picks|fav|cmp|meal)$/.test(e.key)) location.reload(); });
  // 기사님께 보여 줄 큰 글씨 카드와 호텔 전화
  function taxiCard() {
    const d = document.createElement("dialog");
    d.setAttribute("aria-label", "택시 기사님께 보여 줄 호텔 주소");
    d.style.cssText = "width:min(92vw,420px);border:0;border-radius:18px;padding:22px;background:#fff;color:#111";
    d.innerHTML = `<p lang="ja" style="margin:0 0 10px;font-size:19px;font-weight:700">このホテルまでお願いします。</p><p lang="ja" style="margin:0 0 8px;font-size:30px;line-height:1.3;font-weight:800">${esc(H.name_ja)}</p><p lang="ja" style="margin:0 0 14px;font-size:21px;font-weight:700">${esc(H.address_ja)}</p><a href="tel:${esc(H.tel)}" style="display:block;padding:14px;border-radius:12px;background:#f1ece4;color:#111;font-weight:700;text-align:center;text-decoration:none">호텔에 전화 ${esc(H.tel)}</a><button type="button" autofocus style="width:100%;margin-top:8px;padding:14px;border:0;border-radius:12px;background:#111;color:#fff;font:700 16px inherit">닫기</button>`;
    d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("button")) d.close(); });
    d.addEventListener("close", () => d.remove());
    document.body.appendChild(d); d.showModal();
  }
  function toggleFav(btn) {
    FAV = readFav(); // 다른 탭·맛집 지도에서 바뀐 찜을 덮어쓰지 않게
    const id = btn.dataset.fav, on = !FAV.has(id);
    on ? FAV.add(id) : FAV.delete(id);
    try { localStorage.setItem(FAV_LS, JSON.stringify([...FAV])); } catch (e) { on ? FAV.delete(id) : FAV.add(id); toast("저장하지 못했어요. 폰 저장 공간을 확인해 주세요"); return; }
    document.querySelectorAll(`[data-fav="${CSS.escape(id)}"]`).forEach((b) => { b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "♥" : "♡"; });
    toast(on ? "찜했어요 — 상세계획·맛집 지도에서도 보여요" : "찜을 뺐어요");
  }

  // ---------- 이벤트
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("a.gmap")) return; // 구글맵만 연다
    const fv = t.closest("[data-fav]"); if (fv) { e.stopPropagation(); toggleFav(fv); return; }
    if (t.closest("[data-close]") || t === $("scrim")) { closeSheet(); return; }
    if (t.closest("[data-taxi]")) { taxiCard(); return; }
    const cp = t.closest("[data-copy]");
    if (cp) { const s = cp.dataset.copy; (navigator.clipboard ? navigator.clipboard.writeText(s) : Promise.reject()).then(() => toast("주소를 복사했어요 — 택시 기사님께 보여 주세요"), () => prompt("주소", s)); return; }
    const op = t.closest("[data-open]"); if (op) { openSheet(op.dataset.open); return; }
    const city = t.closest("[data-city]");
    if (city) { prepare(city.dataset.city); useSlot(slotNow); myCat = false; S.cat = S.meal ? catForMeal(S.meal) : mealCat(H); history.replaceState(null, "", "#" + S.hid); render(); window.scrollTo({ top: 0 }); return; }
    const cat = t.closest("[data-cat]");
    if (cat) { e.preventDefault(); S.cat = cat.dataset.cat; myCat = true; nightMorning(); render(); const lt = document.querySelector(".lt"); window.scrollTo({ top: S.view === "list" && S.cat !== "all" ? lt.offsetHeight : 0 }); return; }
    const pk = t.closest("[data-pick]");
    if (pk) {
      const r = BY.get(pk.dataset.pick), slot = S.meal;
      if (r && slot) {
        const on = TripLib.loadPicks(localStorage)[TripLib.slotKey(slot)] === r.id;
        const res = TripLib.commitPick(localStorage, readTrip(), slot, on ? null : { n: r.name_ko, lat: r.lat, lng: r.lng, id: r.id });
        if (!res.ok) toast(res.full ? "저장하지 못했어요. 폰 저장 공간을 확인해 주세요" : "이 시각은 고르는 칸이 없어요");
        else { writeTrip(res.trip); toast(on ? `${slot.label}에서 뺐어요` : `${slot.label} · ${r.name_ko}`); openSheet(r.id, true); }
      }
      return;
    }
    const cm = t.closest("[data-cmp]");
    if (cm) {
      const res = TripLib.commitCmp(localStorage, cm.dataset.cmp, S.meal);
      if (!res.ok) toast("저녁 비교는 3곳까지예요");
      else { toast(res.on ? "비교에 넣었어요. 상세계획에서 나란히 봐요" : "비교에서 뺐어요"); openSheet(cm.dataset.cmp, true); }
      return;
    }
    const dt = t.closest("[data-date]");
    if (dt) {
      if (!dt.dataset.date) { S.date = ""; render(); return; }
      const slot = TripLib.pickSlot(dt.dataset.date, S.meal && S.meal.meal);
      if (slot) {
        TripLib.writeMeal(localStorage, slot);
        if (slot.hotel !== S.hid) prepare(slot.hotel);
        useSlot(slot);
        S.date = slot.date;
        S.cat = catForMeal(slot); myCat = false;
      }
      render(); return;
    }
    if (t.closest("[data-walk]")) { S.walk = !S.walk; render(); return; }
    if (t.closest("[data-reset]")) { S.date = ""; S.walk = false; S.lv = 0; S.cat = "all"; myCat = false; render(); return; }
    if (t.closest("[data-allarea]")) { S.bounds = null; S.mapView = null; render(); return; }
    const lv = t.closest("[data-lv]"); if (lv) { S.lv = +lv.dataset.lv; render(); return; }
    const so = t.closest("[data-sort]"); if (so) { S.sort = so.dataset.sort; render(); return; }
    if (t.closest("#viewBtn") || t.closest("[data-view]")) { S.view = S.view === "list" ? "map" : "list"; render(); window.scrollTo({ top: S.view === "map" ? document.querySelector(".lt").offsetHeight : 0 }); return; }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSheet();
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-open]")) { e.preventDefault(); openSheet(e.target.dataset.open); }
  });
  // 스크롤하면 고정 바에 구분선
  window.addEventListener("scroll", () => $("bar").classList.toggle("scrolled", window.scrollY > 40), { passive: true });

  // ---------- 시작: #osaka, #osaka/osaka-030 → 없으면 일본 날짜로 (12/28~ 오사카, 12/31 체크아웃 날도 오사카)
  const [want, wantId] = TripLib.hashText().split("/");
  const slot0 = TripLib.ensureMeal(localStorage, { date: jst, min: minJ });
  const jstN = minJ < 300 ? new Date(new Date(jst + "T00:00:00Z") - 864e5).toISOString().slice(0, 10) : jst; // 새벽에는 아직 어젯밤 숙소
  const byDate = (HOTELS.find((h) => jstN >= h.ci && jstN < h.co) || HOTELS.filter((h) => h.ci > jstN).sort((a, b) => a.ci < b.ci ? -1 : 1)[0] || HOTELS.find((h) => jstN === h.co) || HOTELS[0]).id;
  const hid = HOTELS.some((h) => h.id === want) ? want : (slot0 && HOTELS.some((h) => h.id === slot0.hotel) ? slot0.hotel : byDate);
  prepare(hid);
  // 아침(05~10시)에 그냥 열면 점심이 아니라 아침 목록을 지금 시각으로. 끼니를 직접 골라 두었으면 그대로
  const dawn = minJ >= 300 && minJ < 600 && H.days.some((d) => d.d === jst) && H.sections.some((s) => s.k === "morning")
    && (!slot0 || TripLib.slotKey(slot0) === TripLib.slotKey(TripLib.nextMeal({ date: jst, min: minJ })));
  useSlot(dawn ? null : slot0);
  if (!wantId) S.cat = S.meal ? catForMeal(S.meal) : mealCat(H);
  // 밤에 저녁집이 다 끝났으면 아직 여는 술집·라멘, 그것도 없으면 내일 아침집부터
  const openIn = (k) => ITEMS.some((x) => x.sec === k && liveRank(x.r) <= 1);
  if (!wantId && !S.meal && S.date === jst && minJ >= 1260 && S.cat === "dinner" && !openIn("dinner")) S.cat = ["bar", "ramen", "morning"].find((k) => SECS.some((s) => s.k === k) && (k === "morning" || openIn(k))) || S.cat;
  nightMorning();
  // 켜 둔 앱이 다시 볼 때 스스로 새로 열려도(pwa.js) 손으로 고른 조건은 남긴다. 날짜·끼니는 새로 계산한 것을 쓴다
  const mealKey = () => (S.meal ? TripLib.slotKey(S.meal) : "");
  try {
    const k = JSON.parse(sessionStorage.getItem(KEEP) || "null"), nav = (performance.getEntriesByType("navigation")[0] || {}).type;
    if (nav === "reload" && k && k.hid === S.hid) {
      S.walk = !!k.walk; S.lv = +k.lv || 0;
      if (SORTS.some(([s]) => s === k.sort)) S.sort = k.sort;
      // 분류는 손으로 골랐거나 끼니가 그대로일 때만(끼니가 바뀌었으면 새 끼니의 분류로)
      if ((k.my || k.meal === mealKey()) && (k.cat === "all" || k.cat === "rest" || SECS.some((s) => s.k === k.cat))) { S.cat = k.cat; myCat = !!k.my; }
    }
  } catch (e) { /* */ }
  window.addEventListener("pagehide", () => { try { sessionStorage.setItem(KEEP, JSON.stringify({ hid: S.hid, cat: S.cat, my: myCat, meal: mealKey(), walk: S.walk, lv: S.lv, sort: S.sort })); } catch (e) { /* */ } });
  render();
  if (wantId && findItem(wantId)) { history.replaceState(null, "", "#" + S.hid); openSheet(wantId); }
  window.addEventListener("hashchange", () => {
    const [w, id] = TripLib.hashText().split("/");
    if (HOTELS.some((h) => h.id === w) && w !== S.hid) { prepare(w); useSlot(slotNow); render(); window.scrollTo({ top: 0 }); }
    if (!id && sheetOpen) closeSheet(true);
    if (id && findItem(id) && !sheetOpen) { history.replaceState(null, "", "#" + S.hid); openSheet(id); }
  });
  // 지도 라이브러리(300KB)는 목록을 그린 다음에 받는다
  function loadMapLib() {
    const srcs = ["leaflet/leaflet.js", "maplibre/maplibre-gl.js", "maplibre/leaflet-maplibre-gl.js"];
    let left = srcs.length;
    const done = () => {
      if (--left) return;
      libDone = true;
      if (!window.L) { document.querySelectorAll(".mapwait").forEach((e) => { e.textContent = NO_MAP; }); return; }
      if (S.view === "map") renderMap(); else drawEmbed();
      if (sheetOpen && sheetItem) drawSheetMap(sheetItem);
    };
    srcs.forEach((u) => { const s = document.createElement("script"); s.async = false; s.src = "assets/vendor/" + u; s.onload = s.onerror = done; document.body.appendChild(s); });
  }
  // load 를 기다리면 글꼴 서버가 멈췄을 때 지도가 안 뜬다. 목록이 한 번 그려진 뒤 바로 받는다
  requestAnimationFrame(() => setTimeout(loadMapLib, 0));
})();
