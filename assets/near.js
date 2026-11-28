/* 우리 호텔 근처 — data/our_hotels.js(숙소·추천) + data/restaurants.js(맛집 DB) */
(function () {
  "use strict";
  const HOTELS = window.MATZIP_OUR_HOTELS || [];
  const D = window.MATZIP || { restaurants: [], categories: [] };
  const BY = new Map(D.restaurants.map((r) => [r.id, r]));
  (window.MATZIP_OUR_EXTRAS || []).forEach((x) => BY.set(x.id, { ...x, extra: true }));
  const CAT = Object.fromEntries((D.categories || []).map((c) => [c.name, c]));
  const $ = (id) => document.getElementById(id);
  const { esc, dist, walkTxt, mTxt, md, dLabel, dayStatus } = window.TripLib;
  // 찜: 맛집 지도와 같은 저장소 (상세계획의 '♥ 찜한 가게'에도 보임)
  const FAV_LS = "matzip:fav";
  const FAV = (() => { try { return new Set(JSON.parse(localStorage.getItem(FAV_LS) || "[]")); } catch (e) { return new Set(); } })();
  const NEAR_M = 1200; // '그 밖에' 목록: 직선 1.2km(걸어서 약 20분) 안
  const nowJ = new Date(Date.now() + 9 * 3600e3);
  const jst = nowJ.toISOString().slice(0, 10), hourJ = nowJ.getUTCHours();
  const TOUCH = window.matchMedia("(pointer: coarse)").matches;

  // 예약: 꼭 해야 하나? (색으로 구분: 필수 빨강 / 권장 주황 / 없이 초록)
  function bookKind(r) {
    if (r.extra) return null;
    if (r.reservation === "필수") return "must";
    if (r.reservation === "권장") return "rec";
    return "walk";
  }
  function bookBadge(r) {
    const k = bookKind(r);
    if (!k) return "";
    const how = r.booking_type === "앱예약" ? "온라인" : r.booking_type === "전화예약만" ? "전화" : "";
    const t = k === "must" ? `예약 필수${how ? " · " + how : ""}` : k === "rec" ? `예약 권장${how ? " · " + how : ""}` : r.booking_type === "원격줄서기" ? "원격 번호표" : "예약 없이 OK";
    return `<span class="bk ${k}">${k === "walk" ? "🚶" : how === "전화" ? "☎️" : "📱"} ${esc(t)}</span>`;
  }
  const walkIn = (r) => !r.extra && bookKind(r) === "walk";
  const stars = (lv) => (lv ? `<span class="lv" title="${["", "추천", "강력 추천", "필수 레전드"][lv]}">${"★".repeat(lv)}</span>` : "");
  const gmapsUrl = (r) => (r.links && r.links.google_maps) || r.google_maps_uri || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((r.name_ja || r.name_ko) + " " + (r.address_ja || ""))}`;
  const dest = (r) => encodeURIComponent((r.name_ja || r.name_ko) + " " + (r.address_ja || ""));
  // 길찾기 기본 = 지금 위치에서 / 보조 = 호텔에서
  const dirUrl = (r) => `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${dest(r)}`;
  const dirFromHotel = (h, r) => `https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=${h.lat},${h.lng}&destination=${dest(r)}`;

  const SEC_COLOR = { dinner: "#d1495b", ramen: "#c2410c", lunch: "#c2410c", morning: "#1a73e8", cafe: "#6f4518", bar: "#5e548e" };
  // 여행 중이면 지금 시각에 맞는 섹션 먼저
  const ORDER = hourJ < 10 ? ["morning", "ramen", "cafe"] : hourJ < 16 ? ["lunch", "ramen", "cafe"] : ["dinner", "bar", "ramen"];

  let F = { date: "", walk: false }; // 날짜 필터('' = 전체), 예약 없이만

  // 우리 날짜 영업: 쉬는 날·주의할 날만 따로, 나머지는 '영업 + 대표 시간' 한 칸
  function daysHtml(h, r) {
    const sts = h.days.map((dd) => ({ d: dd.d, ...dayStatus(r, dd.d) }));
    const span = (a) => { const x = md(a[0].d), y = md(a[a.length - 1].d); return a.length === 1 ? dLabel(a[0].d) : a.length === sts.length ? `${x.m}/${x.d}~${y.d} 매일` : a.map((t) => md(t.d).d).join("·") + "일"; };
    const tag = (st) => (st.d === jst ? " today" : "");
    const ex = sts.filter((st) => st.s !== "o");
    const ok = sts.filter((st) => st.s === "o");
    const out = ex.map((st) => `<span class="dc ${st.s}${tag(st)}" data-d="${st.d}"><b>${dLabel(st.d)}${st.d === jst ? " 오늘" : ""}</b>${st.s === "x" ? "✖ " : "⚠ "}${esc(st.t)}</span>`);
    if (ok.length) {
      // 가장 흔한 영업시간을 대표로 (날마다 조금 다르면 '등')
      const cnt = {}; ok.forEach((st) => { cnt[st.t] = (cnt[st.t] || 0) + 1; });
      const main = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      const today = ok.some((st) => st.d === jst);
      out.unshift(`<span class="dc o all${today ? " today" : ""}" data-d="${ok.map((st) => st.d).join(" ")}"><b>${ex.length ? "그 외 " : ""}${span(ok)}</b>${esc(main)}${Object.keys(cnt).length > 1 ? " 등" : ""}</span>`);
    }
    return out.join("");
  }

  function card(h, r, it, no, color) {
    const m = dist(h, r);
    const c = CAT[r.category] || { emoji: "📍" };
    const st = Object.fromEntries(h.days.map((dd) => [dd.d, dayStatus(r, dd.d).s]));
    const score = r.tabelog_score ? `<span class="sc" title="타베로그 점수">🍽 ${r.tabelog_score.toFixed(2)}</span>` : "";
    const g = r.google_rating ? `<span class="gr" title="구글 평점">⭐ ${r.google_rating}${r.google_reviews ? ` <small>(${Number(r.google_reviews).toLocaleString("ko-KR")})</small>` : ""}</span>` : "";
    const award = r.extra && r.award ? `<span class="bd">🏆 ${esc(r.award)}</span>` : "";
    const smoke = r.smoking === "흡연가능" ? '<span class="bd smoke">🚬 흡연 가능</span>' : "";
    const price = r.price_note ? `<span class="pr">💴 ${esc(r.price_note.split(/[(/]/)[0].trim())}</span>` : "";
    const bk = (r.links && r.links.booking) || [];
    const kind = bookKind(r);
    // 큰 버튼 2개: 길찾기 + (예약 필요하면) 예약/전화
    const primary2 = kind && kind !== "walk" ? (bk.length ? `<a class="btn book" href="${esc(bk[0].url)}" target="_blank" rel="noopener" title="${esc(bk[0].app)}에서 예약">📱 예약</a>` : r.phone ? `<a class="btn book" href="tel:${esc(r.phone)}" title="${esc(r.phone)}">☎️ 전화</a>` : "") : "";
    return `<li class="nc" id="c-${esc(r.id)}" data-id="${esc(r.id)}" data-st='${esc(JSON.stringify(st))}' data-walk="${walkIn(r) ? 1 : 0}">
      <div class="nc-h"><button type="button" class="no" style="background:${color}" aria-label="지도에서 ${no}번 보기">${no}</button>
        <div class="nc-t"><b>${esc(c.emoji)} ${esc(r.name_ko)}</b> ${stars(r.legend_level)}<small>${esc(r.name_ja || "")}</small></div>
        <span class="walk" title="호텔에서 직선 ${mTxt(m)}">${walkTxt(m)}<small>${mTxt(m)}</small></span>${r.extra ? "" : `<button type="button" class="fav" data-fav="${esc(r.id)}" aria-pressed="${FAV.has(r.id)}" aria-label="찜">${FAV.has(r.id) ? "♥" : "♡"}</button>`}</div>
      <div class="nc-m">${bookBadge(r)}${score}${g}${price}${award}${smoke}${r.extra ? '<span class="bd ex">맛집 DB 밖 추천</span>' : ""}</div>
      <div class="days">${daysHtml(h, r)}</div>
      ${r.signature ? `<p class="sig" title="${esc(r.signature)}">🍴 ${esc(r.signature)}</p>` : ""}
      ${it.note ? `<p class="note">${it.note}</p>` : ""}
      <div class="btns main"><a class="btn go" href="${esc(dirUrl(r))}" target="_blank" rel="noopener">🧭 길찾기</a>${primary2}<button type="button" class="btn more-t" aria-expanded="false" aria-label="영업시간·지도·링크 더 보기">⋯</button></div>
      <div class="more" hidden>
        <p class="hrs">🕐 ${esc(r.hours || "영업시간 확인")}${r.closed ? `<br>🚫 휴무: ${esc(r.closed)}` : ""}${r.station ? `<br>🚉 ${esc(r.station)}` : ""}</p>
        <div class="btns">
          ${r.extra ? "" : `<a class="btn" href="./#${encodeURIComponent(r.id)}">🗺 맛집 지도에서</a>`}
          <a class="btn" href="${esc(dirFromHotel(h, r))}" target="_blank" rel="noopener">🏨 호텔에서 길찾기</a>
          <a class="btn" href="${esc(gmapsUrl(r))}" target="_blank" rel="noopener">구글맵</a>
          ${r.tabelog_url ? `<a class="btn" href="${esc(r.tabelog_url.replace("tabelog.com/", "tabelog.com/kr/"))}" target="_blank" rel="noopener">타베로그</a>` : ""}
          ${r.src ? `<a class="btn" href="${esc(r.src)}" target="_blank" rel="noopener">출처</a>` : ""}
        </div></div></li>`;
  }

  let map = null, layer = null, markers = new Map();
  function initMap(h) {
    if (!window.L) return;
    // 탭을 바꾸면 #nmap 이 새로 그려지므로 지도도 새로 만듦
    if (map) { map.remove(); map = null; }
    // 폰: 한 손가락으로 페이지를 내릴 때 지도가 스크롤을 먹지 않게, '크게 보기' 전엔 지도 끌기 끔
    map = L.map("nmap", { zoomControl: true, scrollWheelZoom: false, dragging: !TOUCH, tap: false }).setView([h.lat, h.lng], 15);
    const DARK = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const glOK = !!(window.maplibregl && L.maplibreGL && (!maplibregl.supported || maplibregl.supported()));
    if (glOK) {
      const ko = L.maplibreGL({ style: `https://tiles.openfreemap.org/styles/${DARK ? "dark" : "liberty"}`, attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> · &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OSM</a>' }).addTo(map);
      const gl = ko.getMaplibreMap();
      gl.on("styledata", () => { try { (gl.getStyle().layers || []).forEach((ly) => { if (ly.type === "symbol" && ly.layout && ly.layout["text-field"] && JSON.stringify(ly.layout["text-field"]).includes("name")) gl.setLayoutProperty(ly.id, "text-field", ["coalesce", ["get", "name:ko"], ["get", "name:en"], ["get", "name:latin"], ["get", "name"]]); }); } catch (e) { /* */ } });
    } else {
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>' }).addTo(map);
    }
    layer = L.layerGroup().addTo(map);
  }
  let curPicks = [], curHotel = null;
  function drawMap(h, picks) {
    initMap(h);
    if (!map) return;
    curPicks = picks; curHotel = h;
    layer.clearLayers(); markers = new Map();
    L.circle([h.lat, h.lng], { radius: 500, color: "#1a73e8", weight: 1, opacity: 0.5, fillOpacity: 0.04, interactive: false }).addTo(layer);
    L.circle([h.lat, h.lng], { radius: 1000, color: "#1a73e8", weight: 1, opacity: 0.35, dashArray: "4 6", fill: false, interactive: false }).addTo(layer);
    // 호텔 이름표는 핀 위로 (가까운 번호 핀을 가리지 않게)
    L.marker([h.lat, h.lng], { icon: L.divIcon({ className: "", html: `<span class="hlbl">${esc(h.short)}</span><div class="hpin">🏨</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: -100 })
      .bindPopup(`<b>🏨 ${esc(h.name)}</b><br>${esc(h.when)}`).addTo(layer);
    // 같은 건물(20m 안) 핀은 살짝 벌려서 각각 누를 수 있게
    const placed = [];
    picks.forEach(({ r, no, color }) => {
      let ll = L.latLng(r.lat, r.lng);
      const near = placed.filter((p) => p.distanceTo(ll) < 20).length;
      if (near) ll = L.latLng(r.lat + 0.00012 * near, r.lng + 0.00014 * near);
      placed.push(ll);
      const mk = L.marker(ll, { icon: L.divIcon({ className: "", html: `<div class="npin" style="background:${color}">${no}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }) })
        .bindPopup(`<b>${no}. ${esc(r.name_ko)}</b><br>${walkTxt(dist(h, r))} · <a href="#c-${esc(r.id)}" data-jump="${esc(r.id)}">설명 보기 ↓</a>`).addTo(layer);
      markers.set(r.id, mk);
    });
    fitAll();
  }
  function fitAll() {
    if (!map || !curHotel) return;
    const pts = [[curHotel.lat, curHotel.lng], ...curPicks.filter(({ r }) => !hiddenIds.has(r.id)).map(({ r }) => [r.lat, r.lng])];
    map.invalidateSize();
    map.fitBounds(L.latLngBounds(pts).pad(0.08), { maxZoom: 16 });
  }

  // 필터: 고른 날짜에 쉬는 곳 / 예약이 필요한 곳 숨기기
  let hiddenIds = new Set();
  function applyFilter() {
    hiddenIds = new Set();
    document.querySelectorAll(".nc").forEach((el) => {
      const st = JSON.parse(el.dataset.st || "{}");
      const hide = (F.date && st[F.date] === "x") || (F.walk && el.dataset.walk !== "1");
      el.hidden = hide; if (hide) hiddenIds.add(el.dataset.id);
    });
    document.querySelectorAll(".rest li").forEach((el) => {
      const st = JSON.parse(el.dataset.st || "{}");
      el.hidden = (F.date && st[F.date] === "x") || (F.walk && el.dataset.walk !== "1");
    });
    document.querySelectorAll(".sec").forEach((s) => { const all = s.querySelectorAll(".nc, .rest li").length, vis = s.querySelectorAll(".nc:not([hidden]), .rest li:not([hidden])").length; s.hidden = all > 0 && vis === 0; });
    // 날짜 칩 강조: 고른 날짜 칸만 진하게
    document.querySelectorAll(".dc[data-d]").forEach((el) => el.classList.toggle("pick", !!F.date && el.dataset.d.split(" ").includes(F.date)));
    markers.forEach((mk, id) => { const el = mk.getElement && mk.getElement(); if (el) el.style.display = hiddenIds.has(id) ? "none" : ""; });
    const n = hiddenIds.size;
    $("fnote").textContent = F.date || F.walk ? `${F.date ? dLabel(F.date) + "에 쉬는 곳" : ""}${F.date && F.walk ? "·" : ""}${F.walk ? "예약이 필요한 곳" : ""} ${n}곳을 숨겼어요` : "";
    document.querySelectorAll("#fdates button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.d === F.date)));
    $("fwalk").setAttribute("aria-pressed", String(F.walk));
  }

  function render(id) {
    const h = HOTELS.find((x) => x.id === id) || HOTELS[0];
    if (!h) return;
    document.querySelectorAll("#ctabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.id === h.id)));
    const during = h.days.some((dd) => dd.d === jst);
    F = { date: during ? jst : "", walk: F.walk };
    const secs = during ? [...h.sections].sort((a, b) => ((ORDER.indexOf(a.k) + 1 || 9) - (ORDER.indexOf(b.k) + 1 || 9))) : h.sections;
    const used = new Set();
    const picks = [];
    let no = 0;
    const secHtml = secs.map((s) => {
      const color = SEC_COLOR[s.k] || "#555";
      const items = s.items.filter((it) => BY.has(it.id) && !used.has(it.id)).map((it) => {
        const r = BY.get(it.id); used.add(it.id); no += 1; picks.push({ r, no, color });
        return card(h, r, it, no, color);
      }).join("");
      return `<section class="sec" id="s-${esc(s.k)}"><h2><span class="sdot" style="background:${color}"></span>${esc(s.t)}</h2>${s.sub ? `<p class="ssub">${esc(s.sub)}</p>` : ""}<ol class="cards">${items}</ol></section>`;
    }).join("");
    // 그 밖에: 맛집 DB 에서 걸어서 갈 수 있는 나머지 (등급 → 타베로그 순)
    const rest = D.restaurants.filter((r) => r.region === h.region && !used.has(r.id) && r.lat && dist(h, r) <= NEAR_M)
      .sort((a, b) => (b.legend_level || 0) - (a.legend_level || 0) || (b.tabelog_score || 0) - (a.tabelog_score || 0));
    const BKI = { must: "📵", rec: "📞", walk: "🚶" };
    const restHtml = rest.map((r) => {
      const c = CAT[r.category] || { emoji: "📍" }, m = dist(h, r);
      const st = Object.fromEntries(h.days.map((dd) => [dd.d, dayStatus(r, dd.d).s]));
      const days = h.days.map((dd) => `<i class="dd ${st[dd.d]}" title="${dLabel(dd.d)} ${esc(dayStatus(r, dd.d).t)}">${md(dd.d).d}</i>`).join("");
      const k = bookKind(r);
      return `<li data-st='${esc(JSON.stringify(st))}' data-walk="${k === "walk" ? 1 : 0}"><a class="rl" href="./#${encodeURIComponent(r.id)}"><span class="re">${esc(c.emoji)}</span><span class="rn"><b>${esc(r.name_ko)}</b> ${stars(r.legend_level)}<small>${esc(r.category)}${r.tabelog_score ? " · 🍽 " + r.tabelog_score.toFixed(2) : ""} · <span class="bkt ${k}">${k === "must" ? "예약 필수" : k === "rec" ? "예약 권장" : "예약 없이"}</span></small></span><span class="rd">${days}</span><span class="rw">${walkTxt(m)}</span></a><a class="rgo" href="${esc(dirUrl(r))}" target="_blank" rel="noopener" aria-label="${esc(r.name_ko)} 길찾기">🧭</a></li>`;
    }).join("");
    const nav = secs.map((s) => `<a href="#s-${esc(s.k)}">${esc(s.t.split(" · ")[0])}</a>`).join("") + (rest.length ? '<a href="#s-rest">📋 그 밖에</a>' : "");
    $("snav").innerHTML = nav;
    const legend = secs.map((s) => `<span><i style="background:${SEC_COLOR[s.k] || "#555"}"></i>${esc(s.t.split(" · ")[0].replace(/^\S+\s/, ""))}</span>`).join("");
    $("main").innerHTML = `
      <section class="hcard">
        <div class="hc-h"><span class="hc-e">🏨</span><div><b>${esc(h.name)}</b><small>${esc(h.name_ja)}</small></div></div>
        <p class="hc-when">📅 <b>${esc(h.when)}</b> · 체크인 ${esc(h.checkin)} / 체크아웃 ${esc(h.checkout)}</p>
        <p class="hc-acc">🚉 ${esc(h.access)}</p>
        <div class="btns">
          <a class="btn" href="${esc(h.gmap)}" target="_blank" rel="noopener">🧭 구글맵에서 호텔</a>
          <button type="button" class="btn" data-copy="${esc(h.name_ja + " " + h.address_ja)}">📋 주소 복사 (택시용)</button>
          <a class="btn" href="./#near=${h.lat},${h.lng},${encodeURIComponent(h.short)}">🗺 맛집 지도에서 근처 전체</a>
        </div>
      </section>
      <details class="brief"><summary><b>📝 동네 브리핑</b> <span>${esc(h.brief[0].replace(/<[^>]+>/g, "").split(/[,.]/)[0])}… 펼치기</span></summary><ul>${h.brief.map((b) => `<li>${b}</li>`).join("")}</ul></details>
      <section class="filt" aria-label="걸러 보기">
        <div class="frow" id="fdates"><span class="fl">이날 여는 곳만</span><button type="button" data-d="">전체</button>${h.days.map((dd) => `<button type="button" data-d="${dd.d}">${dLabel(dd.d)}${dd.d === jst ? " 오늘" : ""}</button>`).join("")}</div>
        <div class="frow"><button type="button" id="fwalk" aria-pressed="false">🚶 예약 없이 가는 곳만</button><span class="fnote" id="fnote" role="status"></span></div>
      </section>
      ${during ? `<p class="ordernote">🕐 지금 시각에 맞춰 <b>${esc(secs[0].t.split(" · ")[0])}</b>부터 보여 드려요</p>` : ""}
      <section class="mapsec"><div class="nmapw"><div id="nmap" class="nmap" aria-label="호텔 근처 지도"></div>
        <button type="button" class="mapbig" id="mapbig">⤢ 지도 크게 · 움직이기</button></div>
        <p class="mnote"><span class="lg">${legend}</span> · 파란 원 500m(약 8분) · 점선 1km(약 16분)</p></section>
      <p class="dlegend">날짜 칸 <span class="dc o"><b>영업</b>시간</span><span class="dc x"><b>✖ 휴무</b></span><span class="dc w"><b>⚠ 확인</b></span> · <b>백명점</b> = 타베로그가 장르별로 뽑는 100대 맛집 · <b>L.O.</b> = 마지막 주문</p>
      ${secHtml}
      ${rest.length ? `<section class="sec" id="s-rest"><h2><span class="sdot" style="background:#888"></span>📋 그 밖에 걸어서 갈 수 있는 곳 <small>(${rest.length}곳 · 직선 1.2km 안)</small></h2>
        <p class="ssub">맛집 DB에서 자동으로 골랐어요. 숫자 칸 = 우리 날짜(초록 영업 / 회색 휴무 / 노랑 확인). 이름을 누르면 맛집 지도에서, 🧭 은 길찾기.</p><ol class="rest">${restHtml}</ol></section>` : ""}`;
    drawMap(h, picks);
    applyFilter();
  }

  function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2200); }

  // 탭 (한 줄: 도시 + 날짜)
  $("ctabs").innerHTML = HOTELS.map((h) => `<button type="button" role="tab" data-id="${esc(h.id)}"><b>${esc(h.city)}</b> <span>${esc(h.when.replace(/\s*\d박$/, ""))}</span></button>`).join("");
  $("ctabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-id]"); if (!b) return; history.replaceState(null, "", "#" + b.dataset.id); render(b.dataset.id); window.scrollTo({ top: 0 }); });
  document.addEventListener("click", (e) => {
    const mt = e.target.closest(".more-t");
    if (mt) { const box = mt.closest(".nc").querySelector(".more"), open = box.hidden; box.hidden = !open; mt.setAttribute("aria-expanded", String(open)); mt.textContent = open ? "✕" : "⋯"; return; }
    const sg = e.target.closest(".sig");
    if (sg) { sg.classList.toggle("open"); return; }
    const fd = e.target.closest("#fdates button");
    if (fd) { F.date = fd.dataset.d; applyFilter(); fitAll(); return; }
    if (e.target.closest("#fwalk")) { F.walk = !F.walk; applyFilter(); fitAll(); return; }
    if (e.target.closest("#mapbig")) {
      const w = document.querySelector(".nmapw"), big = !w.classList.contains("big");
      w.classList.toggle("big", big);
      $("mapbig").textContent = big ? "✕ 지도 작게" : "⤢ 지도 크게 · 움직이기";
      if (map) { big ? map.dragging.enable() : TOUCH && map.dragging.disable(); setTimeout(fitAll, 50); }
      if (big) w.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    const fb = e.target.closest("[data-fav]");
    if (fb) {
      // 다른 탭·맛집 지도에서 바뀐 찜을 덮어쓰지 않게 저장 직전에 다시 읽음
      try { const cur = JSON.parse(localStorage.getItem(FAV_LS) || "[]"); FAV.clear(); cur.forEach((x) => FAV.add(x)); } catch (err) { /* */ }
      const id = fb.dataset.fav, on = fb.getAttribute("aria-pressed") !== "true";
      on ? FAV.add(id) : FAV.delete(id);
      try { localStorage.setItem(FAV_LS, JSON.stringify([...FAV])); } catch (err) { /* */ }
      fb.setAttribute("aria-pressed", String(on)); fb.textContent = on ? "♥" : "♡";
      toast(on ? "찜했어요 — 상세계획·맛집 지도에서도 보여요" : "찜을 뺐어요");
      return;
    }
    const c = e.target.closest("[data-copy]");
    if (c) { const t = c.dataset.copy; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("주소를 복사했어요 — 택시 기사님께 보여 주세요"), () => prompt("주소", t)); }
    const j = e.target.closest("[data-jump]");
    if (j) { e.preventDefault(); const el = $("c-" + j.dataset.jump); if (el) { el.hidden = false; el.scrollIntoView({ behavior: "smooth", block: "start" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1500); } }
    // 카드 번호를 누르면 지도에서 그 핀
    const no = e.target.closest(".nc .no");
    if (no && map) { const id = no.closest(".nc").dataset.id, mk = markers.get(id); if (mk) { $("nmap").scrollIntoView({ behavior: "smooth", block: "center" }); map.setView(mk.getLatLng(), 17); mk.openPopup(); } }
  });

  window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (HOTELS.some((h) => h.id === id)) { render(id); window.scrollTo({ top: 0 }); } });
  // 첫 탭: 주소 #kyoto/#osaka → 없으면 일본 날짜로 (12/28부터 오사카, 12/31 체크아웃 날도 오사카)
  const want = location.hash.slice(1);
  const byDate = (HOTELS.find((h) => jst >= h.ci && jst < h.co) || HOTELS.find((h) => jst === h.co) || {}).id;
  render(HOTELS.some((h) => h.id === want) ? want : byDate || HOTELS[0].id);
})();
