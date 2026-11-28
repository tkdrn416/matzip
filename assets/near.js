/* 우리 호텔 근처 — data/our_hotels.js(숙소·추천) + data/restaurants.js(맛집 DB) */
(function () {
  "use strict";
  const HOTELS = window.MATZIP_OUR_HOTELS || [];
  const D = window.MATZIP || { restaurants: [], categories: [] };
  const BY = new Map(D.restaurants.map((r) => [r.id, r]));
  (window.MATZIP_OUR_EXTRAS || []).forEach((x) => BY.set(x.id, { ...x, extra: true }));
  const CAT = Object.fromEntries((D.categories || []).map((c) => [c.name, c]));
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const W = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const WK = "일월화수목금토";
  const NEAR_M = 1200; // '그 밖에' 목록: 직선 1.2km(걸어서 약 20분) 안

  const dist = (a, b) => { const dy = (a.lat - b.lat) * 111000, dx = (a.lng - b.lng) * 111000 * Math.cos((a.lat * Math.PI) / 180); return Math.hypot(dx, dy); };
  // 골목길을 감안해 직선거리 × 1.3, 분당 80m
  const walkMin = (m) => Math.max(1, Math.round((m * 1.3) / 80));
  const walkTxt = (m) => `🚶 ${walkMin(m)}분`;
  const mTxt = (m) => (m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`);
  const md = (s) => { const d = new Date(s + "T00:00:00"); return { m: d.getMonth() + 1, d: d.getDate(), w: d.getDay() }; };
  const dLabel = (s) => { const x = md(s); return `${x.m}/${x.d}(${WK[x.w]})`; };

  // 평소 영업 요일 + 'M/D~M/D' 휴무 표기 + 연말연시 표기로 그날 여는지 추정
  function weekOf(r) {
    if (r.hours_week && typeof r.hours_week === "object") return r.hours_week;
    if (typeof r.hours_week === "string") { // extras: "all:08:00-18:00" / "mon,tue:10:30-19:00"
      const [days, span] = r.hours_week.split(/:(.+)/);
      const hw = {}; const [a, b] = span.split("-");
      W.forEach((k) => { hw[k] = days === "all" || days.split(",").includes(k) ? [[a, b]] : []; });
      return hw;
    }
    return null;
  }
  // 휴무 표기에서 날짜 구간 뽑기: "12/31~1/3", "12/26~29", "2026-12-31~2027-01-05", "2026년 12월 31일~2027년 1월 6일", "12/30·12/31 휴무"
  // "12/1~1/8은 낮 12:00 오픈"처럼 휴무가 아닌 구간은 건너뜀. 날짜 없는 '연말연시 휴무'는 12/29~31 주의로.
  function closures(txt) {
    const t = txt.replace(/\d{4}-(\d{2})-(\d{2})/g, (m0, a, b) => `${+a}/${+b}`).replace(/(?:\d{4}년\s*)?(\d{1,2})월\s*(\d{1,2})일/g, "$1/$2").replace(/\d{4}\//g, "");
    const out = [];
    const re = /(\d{1,2})\/(\d{1,2})\s*[~〜]\s*(?:(\d{1,2})\/)?(\d{1,2})/g;
    let m;
    while ((m = re.exec(t))) {
      if (/^\s*(은|는)?\s*(낮|오픈|영업)/.test(t.slice(re.lastIndex, re.lastIndex + 10))) continue;
      const s = +m[1] * 100 + +m[2], e = (m[3] ? +m[3] : +m[1]) * 100 + +m[4];
      out.push([s, e]);
    }
    const li = /((?:\d{1,2}\/\d{1,2}\s*[·,]\s*)+\d{1,2}\/\d{1,2})\s*휴무/.exec(t);
    if (li) li[1].split(/[·,]/).forEach((d) => { const [a, b] = d.trim().split("/"); out.push([+a * 100 + +b, +a * 100 + +b]); });
    const generic = !out.length && /연말/.test(t) && !/연말연시도 영업/.test(t);
    return { out, generic };
  }
  const inRange = (n, [s, e]) => (s <= e ? n >= s && n <= e : n >= s || n <= e);
  function dayStatus(r, ds) {
    const x = md(ds), k = W[x.w];
    const txt = [r.closed, r.hours_note, r.notice].filter(Boolean).join(" | ");
    const cl = closures(txt);
    if (cl.out.some((rg) => inRange(x.m * 100 + x.d, rg))) return { s: "x", t: "연말 휴무" };
    const hw = weekOf(r);
    if (!hw) return { s: "q", t: "확인" };
    const sp = hw[k] || [];
    if (!sp.length) return { s: "x", t: "휴무" };
    const nth = ((r.closed_rule || {}).nth || []).some(([n, w]) => w === k && Math.floor((x.d - 1) / 7) + 1 === n);
    if (nth) return { s: "x", t: "휴무" };
    const t = sp.map((p) => `${p[0]}~${p[1].replace(/^2([4-9])/, (m0, h) => "0" + (+h - 4))}`).join(", ");
    if (cl.generic && x.m === 12 && x.d >= 29) return { s: "w", t: "연말 휴무 가능", h: t };
    if (r.extra && /확인/.test(r.closed || "")) return { s: "w", t: t, h: t };
    return { s: "o", t: t };
  }

  const BOOK = { 앱예약: "📱 온라인 예약", 전화예약만: "☎️ 전화 예약", 원격줄서기: "🎫 원격 번호표", 현장방문: "🚶 예약 없이" };
  function bookBadge(r) {
    if (r.extra) return "";
    let t = BOOK[r.booking_type] || "";
    if (r.booking_type === "전화예약만" && r.reservation !== "필수" && r.reservation !== "권장") t = "🚶 예약 없이 OK";
    if (r.reservation === "필수") t += " · 예약 필수";
    else if (r.reservation === "권장") t += " · 예약 권장";
    return t ? `<span class="bd">${esc(t)}</span>` : "";
  }
  const stars = (lv) => (lv ? `<span class="lv" title="${["", "추천", "강력 추천", "필수 레전드"][lv]}">${"★".repeat(lv)}</span>` : "");
  function bookingLink(r) {
    const b = (r.links && r.links.booking) || [];
    return b.length ? `<a class="btn book" href="${esc(b[0].url)}" target="_blank" rel="noopener">📱 ${esc(b[0].app)} 예약</a>` : "";
  }
  const gmapsUrl = (r) => (r.links && r.links.google_maps) || r.google_maps_uri || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((r.name_ja || r.name_ko) + " " + (r.address_ja || ""))}`;
  const dirUrl = (h, r) => `https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=${h.lat},${h.lng}&destination=${encodeURIComponent((r.name_ja || r.name_ko) + " " + (r.address_ja || ""))}`;

  const SEC_COLOR = { dinner: "#d1495b", ramen: "#e36414", lunch: "#e36414", morning: "#1a73e8", cafe: "#6f4518", bar: "#5e548e" };

  function card(h, r, it, no, color) {
    const m = dist(h, r);
    const c = CAT[r.category] || { emoji: "📍" };
    const days = h.days.map((dd) => { const st = dayStatus(r, dd.d); return `<span class="dc ${st.s}" title="${esc(st.h || st.t)}"><b>${dLabel(dd.d)}</b>${st.s === "x" ? "✖ " : st.s === "o" ? "" : st.s === "w" ? "⚠ " : "? "}${esc(st.t)}</span>`; }).join("");
    const score = r.tabelog_score ? `<span class="sc" title="타베로그">🍽 ${r.tabelog_score.toFixed(2)}</span>` : "";
    const g = r.google_rating ? `<span class="gr" title="구글 평점">⭐ ${r.google_rating}${r.google_reviews ? ` <small>(${Number(r.google_reviews).toLocaleString("ko-KR")})</small>` : ""}</span>` : "";
    const award = r.extra && r.award ? `<span class="bd">🏆 ${esc(r.award)}</span>` : "";
    const smoke = r.smoking === "흡연가능" ? '<span class="bd smoke">🚬 흡연 가능</span>' : "";
    const price = r.price_note ? `<span class="pr">💴 ${esc(r.price_note.split(/[(/]/)[0].trim())}</span>` : "";
    return `<li class="nc" id="c-${esc(r.id)}" data-id="${esc(r.id)}">
      <div class="nc-h"><span class="no" style="background:${color}">${no}</span>
        <div class="nc-t"><b>${esc(c.emoji)} ${esc(r.name_ko)}</b> ${stars(r.legend_level)}<small>${esc(r.name_ja || "")}</small></div>
        <span class="walk" title="호텔에서 직선 ${mTxt(m)}">${walkTxt(m)}<small>${mTxt(m)}</small></span></div>
      <div class="nc-m">${score}${g}${price}${bookBadge(r)}${award}${smoke}${r.extra ? '<span class="bd ex">맛집 DB 밖 추천</span>' : ""}</div>
      ${r.signature ? `<p class="sig">🍴 ${esc(r.signature)}</p>` : ""}
      ${it.note ? `<p class="note">${it.note}</p>` : ""}
      <div class="days">${days}</div>
      <p class="hrs">🕐 ${esc(r.hours || "영업시간 확인")}${r.closed ? ` · 휴무 ${esc(r.closed)}` : ""}${r.station ? `<br>🚉 ${esc(r.station)}` : ""}</p>
      <div class="btns">
        ${r.extra ? "" : `<a class="btn" href="./#${encodeURIComponent(r.id)}">🗺 맛집 지도에서</a>`}
        <a class="btn" href="${esc(dirUrl(h, r))}" target="_blank" rel="noopener">🧭 호텔에서 길찾기</a>
        <a class="btn" href="${esc(gmapsUrl(r))}" target="_blank" rel="noopener">구글맵</a>
        ${bookingLink(r)}
        ${r.tabelog_url ? `<a class="btn" href="${esc(r.tabelog_url.replace("tabelog.com/", "tabelog.com/kr/"))}" target="_blank" rel="noopener">타베로그</a>` : ""}
        ${r.src ? `<a class="btn" href="${esc(r.src)}" target="_blank" rel="noopener">출처</a>` : ""}
      </div></li>`;
  }

  let map = null, layer = null, markers = new Map();
  function initMap(h) {
    if (!window.L) return;
    // 탭을 바꾸면 #nmap 이 새로 그려지므로 지도도 새로 만듦
    if (map) { map.remove(); map = null; }
    map = L.map("nmap", { zoomControl: true, scrollWheelZoom: false, tap: true }).setView([h.lat, h.lng], 15);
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
  function drawMap(h, picks) {
    initMap(h);
    if (!map) return;
    layer.clearLayers(); markers = new Map();
    L.circle([h.lat, h.lng], { radius: 500, color: "#1a73e8", weight: 1, opacity: 0.5, fillOpacity: 0.04, interactive: false }).addTo(layer);
    L.circle([h.lat, h.lng], { radius: 1000, color: "#1a73e8", weight: 1, opacity: 0.35, dashArray: "4 6", fill: false, interactive: false }).addTo(layer);
    L.marker([h.lat, h.lng], { icon: L.divIcon({ className: "", html: `<div class="hpin">🏨</div><span class="hlbl">${esc(h.short)}</span>`, iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: 2000 })
      .bindPopup(`<b>🏨 ${esc(h.name)}</b><br>${esc(h.when)}`).addTo(layer);
    const pts = [[h.lat, h.lng]];
    picks.forEach(({ r, no, color }) => {
      const mk = L.marker([r.lat, r.lng], { icon: L.divIcon({ className: "", html: `<div class="npin" style="background:${color}">${no}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] }) })
        .bindPopup(`<b>${no}. ${esc(r.name_ko)}</b><br>${walkTxt(dist(h, r))} · <a href="#c-${esc(r.id)}" data-jump="${esc(r.id)}">설명 보기 ↓</a>`).addTo(layer);
      markers.set(r.id, mk); pts.push([r.lat, r.lng]);
    });
    map.invalidateSize();
    map.fitBounds(L.latLngBounds(pts).pad(0.08), { maxZoom: 16 });
  }

  function render(id) {
    const h = HOTELS.find((x) => x.id === id) || HOTELS[0];
    if (!h) return;
    document.querySelectorAll("#ctabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.id === h.id)));
    const used = new Set();
    const picks = [];
    let no = 0;
    const secHtml = h.sections.map((s) => {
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
    const restHtml = rest.map((r) => {
      const c = CAT[r.category] || { emoji: "📍" }, m = dist(h, r);
      const days = h.days.map((dd) => { const st = dayStatus(r, dd.d); return `<i class="dd ${st.s}" title="${dLabel(dd.d)} ${esc(st.t)}">${md(dd.d).d}</i>`; }).join("");
      return `<li><a href="./#${encodeURIComponent(r.id)}"><span class="re">${esc(c.emoji)}</span><span class="rn"><b>${esc(r.name_ko)}</b> ${stars(r.legend_level)}<small>${esc(r.category)} · ${r.tabelog_score ? "🍽 " + r.tabelog_score.toFixed(2) : ""}</small></span><span class="rd">${days}</span><span class="rw">${walkTxt(m)}</span></a></li>`;
    }).join("");
    const nav = h.sections.map((s) => `<a href="#s-${esc(s.k)}">${esc(s.t.split(" · ")[0])}</a>`).join("") + (rest.length ? '<a href="#s-rest">📋 그 밖에</a>' : "");
    $("main").innerHTML = `
      <section class="hcard">
        <div class="hc-h"><span class="hc-e">🏨</span><div><b>${esc(h.name)}</b><small>${esc(h.name_ja)} · ${esc(h.name_en)}</small></div></div>
        <p class="hc-when">📅 <b>${esc(h.when)}</b> · 체크인 ${esc(h.checkin)} / 체크아웃 ${esc(h.checkout)}</p>
        <p class="hc-acc">🚉 ${esc(h.access)}<br><span class="addr">${esc(h.address_ja)}</span></p>
        <div class="btns">
          <a class="btn" href="${esc(h.gmap)}" target="_blank" rel="noopener">🧭 구글맵에서 호텔</a>
          <a class="btn" href="./#near=${h.lat},${h.lng},${encodeURIComponent(h.short)}">🗺 맛집 지도에서 근처 전체</a>
          <button type="button" class="btn" data-copy="${esc(h.name_ja + " " + h.address_ja)}">📋 주소 복사 (택시용)</button>
        </div>
      </section>
      <section class="brief"><h2>📝 동네 브리핑</h2><ul>${h.brief.map((b) => `<li>${b}</li>`).join("")}</ul></section>
      <nav class="snav">${nav}</nav>
      <section class="mapsec"><div id="nmap" class="nmap" aria-label="호텔 근처 지도"></div>
        <p class="mnote">파란 원: 500m(걸어서 약 8분) · 점선: 1km(약 16분). 숫자 = 아래 추천 번호</p></section>
      <p class="dlegend">날짜 칸: <span class="dc o"><b>여는 날</b>영업시간</span><span class="dc x"><b>쉬는 날</b>✖ 휴무</span><span class="dc w"><b>주의</b>⚠ 확인</span></p>
      ${secHtml}
      ${rest.length ? `<section class="sec" id="s-rest"><h2><span class="sdot" style="background:#888"></span>📋 그 밖에 걸어서 갈 수 있는 곳 <small>(${rest.length}곳 · 직선 1.2km 안)</small></h2>
        <p class="ssub">맛집 DB에서 자동으로 골랐어요. 숫자 칸 = 우리 날짜(초록 영업 / 회색 휴무 / 노랑 확인). 누르면 맛집 지도에서 열려요.</p><ol class="rest">${restHtml}</ol></section>` : ""}`;
    drawMap(h, picks);
  }

  function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2200); }

  // 탭
  $("ctabs").innerHTML = HOTELS.map((h) => `<button type="button" role="tab" data-id="${esc(h.id)}"><b>${esc(h.city)}</b><span>${esc(h.when)}</span><small>${esc(h.short)}</small></button>`).join("");
  $("ctabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-id]"); if (!b) return; history.replaceState(null, "", "#" + b.dataset.id); render(b.dataset.id); window.scrollTo({ top: 0 }); });
  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-copy]");
    if (c) { const t = c.dataset.copy; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast("주소를 복사했어요"), () => prompt("주소", t)); }
    const j = e.target.closest("[data-jump]");
    if (j) { e.preventDefault(); const el = $("c-" + j.dataset.jump); if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1500); } }
    // 카드 번호를 누르면 지도에서 그 핀
    const no = e.target.closest(".nc .no");
    if (no && map) { const id = no.closest(".nc").dataset.id, mk = markers.get(id); if (mk) { $("nmap").scrollIntoView({ behavior: "smooth", block: "center" }); map.setView(mk.getLatLng(), 17); mk.openPopup(); } }
  });

  window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (HOTELS.some((h) => h.id === id)) { render(id); window.scrollTo({ top: 0 }); } });
  // 첫 탭: 주소 #kyoto/#osaka → 없으면 일본 날짜로 (12/28부터 오사카)
  const jst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const want = location.hash.slice(1);
  const byDate = (HOTELS.find((h) => jst >= h.ci && jst < h.co) || {}).id;
  render(HOTELS.some((h) => h.id === want) ? want : byDate || HOTELS[0].id);
})();
