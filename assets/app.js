/* 간사이 레전드 맛집 지도 — 데이터: data/restaurants.js (window.MATZIP) */
(function () {
  "use strict";

  const D = window.MATZIP;
  if (!D) {
    document.getElementById("list").innerHTML =
      '<li class="empty">data/restaurants.js 를 찾을 수 없어요. scripts/build.py 를 먼저 실행하세요.</li>';
    return;
  }

  const R = D.restaurants;
  // 목록 모드(list.html, 아티팩트): 지도 없이 목록·필터·예약·길찾기만
  const NOMAP = document.body.classList.contains("nomap");
  // 모바일 '목록 크게' 모드: 지도를 접고 목록만 (NOMAP 과 같은 동작)
  const listOnly = () => NOMAP || document.body.classList.contains("listbig");
  const CAT = Object.fromEntries(D.categories.map((c) => [c.name, c]));
  const YEN = { 1: "¥", 2: "¥¥", 3: "¥¥¥", 4: "¥¥¥¥" };
  const LS = { fav: "matzip:fav", vis: "matzip:visited" };

  const store = {
    get(k) { return new Set(TripLib.readIds(localStorage, k)); },
    set(k, s) { try { localStorage.setItem(k, JSON.stringify([...s])); return true; } catch (e) { return false; } },
  };
  const fav = store.get(LS.fav);
  const vis = store.get(LS.vis);
  // 다른 탭이나 다른 페이지(호텔 근처·상세계획)에서 바뀐 찜을 지금 저장된 값으로 맞춘다. 바뀐 id를 돌려준다.
  function syncSet(set, key) {
    const now = store.get(key), diff = [...now].filter((x) => !set.has(x)).concat([...set].filter((x) => !now.has(x)));
    if (diff.length) { set.clear(); now.forEach((x) => set.add(x)); }
    return diff;
  }

  const state = { q: "", region: "all", cats: new Set(), level: 0, prices: new Set(), books: new Set(), areas: new Set(), favOnly: false, hideVisited: false, openNow: false, easyWait: false, noSmoke: false, noCash: false, strong: false, me: null, sort: "level", tripDay: null, when: "", onlyIds: null, savory: false, walkM: 0, anchor: null, pinName: "", inView: true };
  const BOOK = Object.fromEntries((D.bookingTypes || []).map((b) => [b.name, b]));
  const BOOK_SHORT = { "앱예약": "온라인 예약", "전화예약만": "전화 예약만", "원격줄서기": "원격 번호표", "현장방문": "예약 없이 방문" };
  const resLabel = (r) => (r.reservation === "필수" ? " · 예약 필수" + (/전날/.test(String(r.booking_note || "")) ? "(전날까지)" : "") : "");
  // 예약은 받지만 꼭 할 필요는 없는 곳 (예약 '가능'·정보 없음) → 그냥 가도 됨
  const walkInOk = (r) => r.reservation !== "필수" && r.reservation !== "권장";
  const bookShort = (r) => (r.booking_type === "전화예약만" && walkInOk(r) ? (window.TripLib && TripLib.needBook(r) ? "전화 예약하고 가세요" : "예약 없이 OK · 전화 예약 가능") : paidOnly(r) ? "유료 대행" : r.booking_type === "앱예약" && walkInOk(r) && !(window.TripLib && TripLib.needBook(r)) ? "예약 없이 OK · 온라인 예약 가능" : BOOK_SHORT[r.booking_type] || r.booking_type);
  const REASON = Object.fromEntries((D.reasonTypes || []).map((t) => [t.name, t]));
  const fmtN = (n) => Number(n).toLocaleString("ko-KR");

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------------ map
  const PHONE = window.matchMedia("(max-width: 860px)").matches;
  const map = L.map("map", { zoomControl: !PHONE, preferCanvas: false, maxZoom: 19 }).setView([34.75, 135.6], 9);
  const osm = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
  const gsi = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html">地理院タイル</a>',
  });

  // ---- 한국어 벡터 지도 (OpenFreeMap: 무료·키 없음). 지명은 한국어 → 없으면 일본어
  const DARK = window.matchMedia("(prefers-color-scheme: dark)");
  const OFM = (dark) => `https://tiles.openfreemap.org/styles/${dark ? "dark" : "liberty"}`;
  // 한국어 → 일본어(name:ja, 없으면 현지 name) → 영어
  const KO_LABEL = ["coalesce", ["get", "name:ko"], ["get", "name:ja"], ["get", "name"], ["get", "name:en"], ["get", "name:latin"]];
  function koreanize(gl) {
    try {
      (gl.getStyle().layers || []).forEach((ly) => {
        if (ly.type !== "symbol" || !ly.layout || !ly.layout["text-field"]) return;
        if (!JSON.stringify(ly.layout["text-field"]).includes("name")) return; // 도로 번호 등은 그대로
        gl.setLayoutProperty(ly.id, "text-field", KO_LABEL);
      });
    } catch (e) { /* 스타일 로딩 중 */ }
  }
  let koLayer = null;
  const glOK = window.TripLib.canUseVectorMap();
  if (glOK) {
    koLayer = L.maplibreGL({
      style: OFM(DARK.matches),
      attribution: '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank">OpenMapTiles</a> · &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OSM</a>',
    });
    koLayer.addTo(map);
    const gl = koLayer.getMaplibreMap();
    gl.on("styledata", () => koreanize(gl));
    DARK.addEventListener && DARK.addEventListener("change", (e) => { try { gl.setStyle(OFM(e.matches)); } catch (err) { /* */ } });
  } else {
    osm.addTo(map); // WebGL 이 안 되면 일반 지도
  }
  const bases = {};
  if (koLayer) bases["한국어 지도"] = koLayer;
  bases["OpenStreetMap (일본어)"] = osm;
  bases["지리원 지도(연한색)"] = gsi;
  const layerCtl = L.control.layers(bases, null, { position: "topright" }).addTo(map);

  // ---- (선택) 구글 지도 한국어: Map Tiles API + 브라우저용 키 (tkdrn416.github.io 로 제한한 키)
  //      키 넣는 법: ⚙️ 지도 설정에 붙여넣기, 또는 한 번만 https://…/matzip/#gkey=키 로 열기 → 이 폰에 저장
  const GKEY_LS = "matzip:gkey";
  function captureKeyFromHash() {
    const m = location.hash.match(/^#gkey=([\w-]{20,})$/);
    if (!m) return false;
    try { localStorage.setItem(GKEY_LS, m[1]); } catch (e) { /* */ }
    try { Object.keys(localStorage).filter((k) => k.startsWith("matzip:gsess:")).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* */ }
    history.replaceState(null, "", location.pathname + location.search);
    setTimeout(() => toast("구글 지도 키를 이 폰에 저장했어요"), 600);
    return true;
  }
  captureKeyFromHash();
  window.addEventListener("hashchange", () => { if (captureKeyFromHash()) enableGoogle(true); });
  const gKey = () => { let k = ""; try { k = localStorage.getItem(GKEY_LS) || ""; } catch (e) { /* */ } return k || (window.MATZIP_CONFIG || {}).googleMapsKey || ""; };
  const NIGHT = [
    { elementType: "geometry", stylers: [{ color: "#242f3e" }] },
    { elementType: "labels.text.stroke", stylers: [{ color: "#242f3e" }] },
    { elementType: "labels.text.fill", stylers: [{ color: "#9aa0a6" }] },
    { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#d59563" }] },
    { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#263c3f" }] },
    { featureType: "road", elementType: "geometry", stylers: [{ color: "#38414e" }] },
    { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#212a37" }] },
    { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#746855" }] },
    { featureType: "transit", elementType: "geometry", stylers: [{ color: "#2f3948" }] },
    { featureType: "transit.station", elementType: "labels.text.fill", stylers: [{ color: "#d59563" }] },
    { featureType: "water", elementType: "geometry", stylers: [{ color: "#17263c" }] },
  ];
  let gLayer = null, gSession = null, gAttrText = "";
  async function googleSession(key) {
    const dark = DARK.matches, ck = "matzip:gsess:" + (dark ? "d" : "l");
    let sess = null;
    try { sess = JSON.parse(localStorage.getItem(ck) || "null"); } catch (e) { /* */ }
    if (sess && sess.session && sess.k === key.slice(-6) && Date.now() / 1000 < Number(sess.expiry) - 3600) return sess.session;
    const body = { mapType: "roadmap", language: "ko-KR", region: "JP", scale: "scaleFactor2x", highDpi: true };
    if (dark) body.styles = NIGHT;
    const res = await fetch("https://tile.googleapis.com/v1/createSession?key=" + encodeURIComponent(key), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 140)}`);
    sess = await res.json(); sess.k = key.slice(-6);
    try { localStorage.setItem(ck, JSON.stringify(sess)); } catch (e) { /* */ }
    return sess.session;
  }
  let gAttrTimer;
  function updateGoogleAttr() {
    if (!gLayer || !map.hasLayer(gLayer)) return;
    clearTimeout(gAttrTimer);
    gAttrTimer = setTimeout(async () => {
      const b = map.getBounds(), key = gKey();
      const url = `https://tile.googleapis.com/tile/v1/viewport?session=${gSession}&key=${encodeURIComponent(key)}&zoom=${map.getZoom()}` +
        `&north=${b.getNorth()}&south=${b.getSouth()}&east=${b.getEast()}&west=${b.getWest()}`;
      try {
        const j = await (await fetch(url)).json();
        const txt = j.copyright ? `지도 데이터 ${j.copyright}` : "Google";
        if (txt !== gAttrText) { if (gAttrText) map.attributionControl.removeAttribution(gAttrText); map.attributionControl.addAttribution(txt); gAttrText = txt; }
      } catch (e) { /* */ }
    }, 800);
  }
  async function enableGoogle(showErrors) {
    const key = gKey();
    if (!key) return false;
    try {
      gSession = await googleSession(key);
      if (gLayer) { layerCtl.removeLayer(gLayer); map.removeLayer(gLayer); }
      gLayer = L.tileLayer(`https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=${gSession}&key=${encodeURIComponent(key)}`, { maxZoom: 21, maxNativeZoom: 21, tileSize: 256 });
      layerCtl.addBaseLayer(gLayer, "구글 지도 (한국어)");
      Object.values(bases).forEach((l) => map.hasLayer(l) && map.removeLayer(l));
      gLayer.addTo(map);
      map.getContainer().classList.add("google-on");
      updateGoogleAttr();
      return true;
    } catch (e) {
      if (showErrors) toast("구글 지도를 못 불러와서 기본 지도를 써요: " + e.message);
      return false;
    }
  }
  map.on("moveend", updateGoogleAttr);
  map.on("baselayerchange", (e) => {
    map.getContainer().classList.toggle("google-on", e.layer === gLayer);
    if (e.layer !== gLayer && gAttrText) { map.attributionControl.removeAttribution(gAttrText); gAttrText = ""; }
    else updateGoogleAttr();
  });
  enableGoogle(true);
  // 지도 위 ⚙️ (폰에서도 지도 설정 열기)
  const GearCtl = L.Control.extend({
    options: { position: "topright" },
    onAdd() {
      const b = L.DomUtil.create("button", "gearbtn");
      b.type = "button"; b.title = "지도 설정"; b.setAttribute("aria-label", "지도 설정"); b.textContent = "⚙️";
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, "click", () => $("mapSettings") && $("mapSettings").click());
      return b;
    },
  });
  // 지도 설정(구글 지도 키)은 거의 안 쓰는 기능이라 지도 위 버튼 대신 '보는 법' 안으로
  const HelpCtl = L.Control.extend({
    options: { position: "topright" },
    onAdd() {
      const b = L.DomUtil.create("button", "gearbtn");
      b.type = "button"; b.title = "보는 법"; b.setAttribute("aria-label", "보는 법"); b.textContent = "?"; b.classList.add("qbtn");
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, "click", () => $("helpDlg") && openHelp());
      return b;
    },
  });
  if (!NOMAP) new HelpCtl().addTo(map);
  const SearchCtl = L.Control.extend({
    options: { position: "topleft" },
    onAdd() {
      const b = L.DomUtil.create("button", "gearbtn sbtn");
      b.type = "button"; b.title = "검색"; b.setAttribute("aria-label", "목록에서 검색"); b.textContent = "🔍";
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, "click", () => {
        document.body.classList.add("searching"); // 끼니 추천만 보여 주던 짧은 목록에서는 검색창이 숨어 있다
        setViewMode("list");
        setTimeout(() => { const q = $("q"); if (q) q.focus(); }, 80);
      });
      return b;
    },
  });
  if (PHONE && !NOMAP) new SearchCtl().addTo(map);
  const TripCtl = L.Control.extend({
    options: { position: "topright" },
    onAdd() {
      const b = L.DomUtil.create("button", "gearbtn tripctl");
      b.type = "button"; b.title = "내 동선"; b.setAttribute("aria-label", "내 동선"); b.textContent = "🧳";
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, "click", () => openTrip());
      return b;
    },
  });
  if (!NOMAP) new TripCtl().addTo(map);

  // 묶음(클러스터): 많이 확대할수록 작은 반경으로 → 의미 없는 "2"·"3" 묶음이 줄어듦. 묶음 안 최고 타베로그 점수도 표시
  const cluster = L.markerClusterGroup({
    showCoverageOnHover: false, disableClusteringAtZoom: 15, spiderfyOnMaxZoom: true,
    // 묶음이 풀릴 때 핀을 중심에서 날려 보내는 애니메이션은 휠 줌 동안 좌표를 벗어난다. 묶음은 유지하고 이동만 즉시.
    animate: false,
    maxClusterRadius: (z) => (z <= 13 ? 40 : 26),
    iconCreateFunction: (cl) => {
      const ms = cl.getAllChildMarkers();
      const n = ms.length, cnt = {};
      let best = 0;
      ms.forEach((m) => { const o = m.options; if (o.score > best) best = o.score; cnt[o.region] = (cnt[o.region] || 0) + 1; });
      const reg = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      const col = (D.regions[reg] || {}).color || "#e4572e";
      const sz = n < 10 ? 38 : n < 50 ? 44 : 52;
      return L.divIcon({
        className: "mc", iconSize: [sz, sz],
        html: `<div class="mc-b" style="width:${sz}px;height:${sz}px;background:${col}"><b>${n}</b>${best ? `<i>${best.toFixed(2)}</i>` : ""}</div>`,
      });
    },
  });
  map.addLayer(cluster);
  cluster.on("animationend", () => declutter());

  // 12/27–28 일정(교토·오사카 호텔 추천 + 상세계획에 적힌 가게)과 별이 많은 핀의 이름표를 먼저 남긴다.
  const PLAN_IDS = new Set([
    "kyoto-056", "kyoto-057", "kyoto-058", "kyoto-059", "kyoto-139",
    "kyoto-165", "kyoto-180", "kyoto-183", "kyoto-186", "kyoto-188",
  ]);
  (window.MATZIP_OUR_HOTELS || []).forEach((h) => {
    if (h.id !== "kyoto" && h.id !== "osaka") return;
    (h.sections || []).forEach((s) => (s.items || []).forEach((it) => {
      if (it && /^[a-z]+-\d+$/.test(it.id || "")) PLAN_IDS.add(it.id);
    }));
  });
  const planBlob = JSON.stringify(window.MATZIP_TRIP_PLAN || {});
  for (const m of planBlob.matchAll(/#(?:kyoto|osaka|kobe|nara)-\d{3}/g)) PLAN_IDS.add(m[0].slice(1));

  // 핀에는 '가게 (대표메뉴)' 한 줄. '부위'·'오마카세'처럼 무엇인지는 말 안 하는 조각은 건너뛴다.
  const WEAK_DISH = new Set(["부위", "코스", "오마카세", "정식", "모둠", "안주", "메뉴", "아침", "점심", "저녁", "런치", "디너", "세트", "일품", "특선", "명물", "시즌", "제철", "오늘의", "인기", "추천", "요리", "코스형"]);
  function dishBits(text) {
    return String(text || "").split("·").map((s) => s.replace(/\s*[（(][^）)]*[）)]/g, "").trim()).filter(Boolean);
  }
  function weakBit(s) {
    const bits = s.split(/[\s·・]+/).filter(Boolean);
    return bits.length > 0 && bits.every((b) => WEAK_DISH.has(b));
  }
  function specificFood(text) {
    const parts = dishBits(text);
    const food = parts.find((p) => !weakBit(p)) || "";
    const words = String(food).split(/[\s·・]+/).filter((w) => w && !WEAK_DISH.has(w));
    return words.join(" ") || food;
  }
  function clipChars(s, n) {
    const a = [...String(s || "")];
    if (a.length <= n) return a.join("");
    return a.slice(0, Math.max(1, n - 1)).join("") + "…";
  }
  function shortShopName(name) {
    let n = String(name || "").replace(/\s*[（(][^）)]*[）)]/g, " ").replace(/\s+/g, " ").trim();
    n = n.replace(/\s*(본점|총본점|본관|별관)$/g, "").trim();
    n = n.replace(/\s+\S{1,8}점$/g, "").trim();
    return n;
  }
  // '새까만 간장 라멘'은 앞을 자르면 무슨 음식인지 사라진다. 들어가는 만큼 뒤의 말을 남기고, 가게만의 이름('마메모치')이 있으면 그걸 쓴다
  function tailFood(text, n) {
    const t = String(text || ""), own = t.match(/['‘]([^'’]{2,8})['’]/);
    if ([...t].length <= n) return t.replace(/['‘’]/g, "");
    if (own) return own[1];
    const w = t.split(" ");
    let out = w.pop();
    while (w.length && [...(w[w.length - 1] + " " + out)].length <= n) out = w.pop() + " " + out;
    return out.replace(/^\S+(은|는|린|인|긴|뺀) (?=\S)/, (m) => (/^(담은|없는|넣은|올린|얹은|찍는|찍어|뺀|만든|곁들인)/.test(m) ? "" : m));
  }
  function mapLabelText(r) {
    const name = clipChars(shortShopName(r.name_ko), 10);
    let dish = clipChars(tailFood(specificFood(r.dish), 8), 8);
    if (dish && r.dish_unverified) dish += "?";
    if (name && dish) return name + " (" + dish + ")";
    return name || dish;
  }
  function labelMetrics(text) {
    const body = String(text || "");
    const w = Math.ceil([...body].length * 12.2 + 16);
    return { rows: [body], w, h: 20 };
  }
  function pinIcon(r) {
    const c = CAT[r.category] || CAT["기타"];
    const cls = "pin lv" + r.legend_level + (fav.has(r.id) ? " fav" : "") + (selId === r.id ? " sel" : "");
    let dot = "";
    if (PIN_STATUS) {
      const st = (typeof planStatus === "function" && planStatus(r)) || openStatus(r);
      if (st) dot = `<i class="sdot sd-${st.s === "open" || st.s === "soon" || st.s === "warn" ? "open" : "closed"}"></i>`;
    }
    const text = mapLabelText(r);
    const unsure = r.dish_unverified ? " pl-maybe" : "";
    const nameOnly = clipChars(shortShopName(r.name_ko), 10);
    const lab = labelMetrics(text);
    const shortLab = labelMetrics(nameOnly);
    const lv = Number(r.legend_level) || 0;
    const star = lv >= 3 ? 5000 : lv === 2 ? 2200 : 600;
    const rank = (selId === r.id ? 30000 : 0) + (PLAN_IDS.has(r.id) ? 9000 : 0) + star + (Number(r.tabelog_score) || 0);
    return L.divIcon({
      className: "pin-wrap",
      html: `<div class="${cls}" style="background:${c.color}">${c.emoji}</div>${dot}<span class="plabel pl-s0 pl-hide${unsure}" data-id="${esc(r.id)}" data-p="${rank}" data-w="${lab.w}" data-h="${lab.h}" data-wn="${shortLab.w}" data-name="${esc(nameOnly)}" data-full="${esc(text)}" aria-hidden="true"><em>${esc(text)}</em></span>`,
      iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -16],
    });
  }

  // 이름표는 핀 아이콘 안의 절대 위치라 휠 줌(맵 팬 트랜스폼) 동안 핀과 같이 움직인다. 겹침 정리는 zoomend 뒤에만.
  map.attributionControl.setPrefix(false); // 출처 표기를 한 줄로
  const syncLabels = () => map.getContainer().classList.toggle("show-labels", map.getZoom() >= 14);
  map.on("zoomend", syncLabels);
  // 별이 높은 메뉴 이름표부터 둔다. 칩·위치 버튼·지도/목록 알약과 겹치면 이름표를 숨긴다.
  let dcT;
  function chromeRects() {
    const pad = 8;
    return [...document.querySelectorAll("#foodbar, .locbtn, .viewseg, .areabtn, .leaflet-control-zoom, .leaflet-control-layers, .gearbtn, .fitbtn, .sbtn, .fctl, #pcard")]
      .filter((el) => {
        if (!el || el.hidden) return false;
        const s = getComputedStyle(el);
        if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
        const r = el.getBoundingClientRect();
        return r.width > 2 && r.height > 2;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left - pad, right: r.right + pad, top: r.top - pad, bottom: r.bottom + pad };
      });
  }
  const SLOTS = ["pl-s0", "pl-s1", "pl-s2", "pl-s3", "pl-s4", "pl-s5", "pl-s6", "pl-s7"];
  let tabMarker = null;
  function paintMarkers() {
    const box = map.getContainer();
    const icons = [...box.querySelectorAll(".leaflet-marker-icon")].filter((el) => el.querySelector(".plabel"));
    if (!tabMarker || !icons.includes(tabMarker)) tabMarker = icons[0] || null;
    icons.forEach((el) => {
      const id = (el.querySelector(".plabel") || {}).dataset && el.querySelector(".plabel").dataset.id;
      const r = id && R.find((x) => x.id === id);
      if (r) el.setAttribute("aria-label", r.name_ko + (r.dish ? ", " + r.dish : ""));
      el.setAttribute("role", "button");
      el.tabIndex = el === tabMarker ? 0 : -1;
      const lab = el.querySelector(".plabel");
      if (lab) lab.setAttribute("aria-hidden", "true");
    });
  }
  function declutter() {
    clearTimeout(dcT);
    dcT = setTimeout(() => {
      const box = map.getContainer();
      const els = [...box.querySelectorAll(".plabel")];
      els.forEach((e) => { e.classList.add("pl-hide"); SLOTS.forEach((s) => e.classList.remove(s)); });
      if (!box.classList.contains("show-labels")) { paintMarkers(); return; }
      const br = box.getBoundingClientRect();
      const items = [];
      els.forEach((e) => {
        const pin = e.parentElement && e.parentElement.querySelector(".pin");
        if (!pin) return;
        const pr = pin.getBoundingClientRect();
        if (!pr.width || pr.bottom < br.top || pr.top > br.bottom || pr.right < br.left || pr.left > br.right) return;
        items.push({ e, pr, p: +e.dataset.p || 0, w: +e.dataset.w || 80, h: +e.dataset.h || 22 });
      });
      items.sort((a, b) => b.p - a.p);
      const kept = [...box.querySelectorAll(".stop-lbl")].map((e) => e.getBoundingClientRect());
      kept.push(...chromeRects());
      const pins = [...box.querySelectorAll(".leaflet-marker-icon")].map((el) => {
        const pin = el.querySelector(".pin") || el.querySelector(".mc-b");
        if (!pin) return null;
        const r = pin.getBoundingClientRect();
        if (r.width < 2) return null;
        return { el, left: r.left - 2, right: r.right + 2, top: r.top - 2, bottom: r.bottom + 2 };
      }).filter(Boolean);
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      // 자리 계산과 실제 글자 너비가 어긋나면 이름표가 옆 핀을 덮는다. 붙인 뒤의 상자로 판단한다.
      items.forEach((x) => {
        const em = x.e.querySelector("em");
        const full = x.e.dataset.full || (em ? em.textContent : "");
        const name = x.e.dataset.name || "";
        const own = x.e.closest(".leaflet-marker-icon");
        const candidates = [full];
        if (name && name !== full) candidates.push(name);
        let placed = false;
        for (let c = 0; c < candidates.length && !placed; c++) {
          if (em) em.textContent = candidates[c];
          for (let i = 0; i < SLOTS.length; i++) {
            SLOTS.forEach((s) => x.e.classList.remove(s));
            x.e.classList.add(SLOTS[i]);
            x.e.classList.remove("pl-hide");
            const r0 = x.e.getBoundingClientRect();
            if (r0.width < 2) continue;
            const r = { left: r0.left - 1, right: r0.right + 1, top: r0.top - 1, bottom: r0.bottom + 1 };
            if (r.left < br.left + 2 || r.right > br.right - 2 || r.top < br.top + 2 || r.bottom > br.bottom - 2) continue;
            if (kept.some((k) => hit(r, k))) continue;
            if (pins.some((p) => p.el !== own && hit(r, p))) continue;
            kept.push(r0);
            placed = true;
            break;
          }
        }
        if (!placed) {
          x.e.classList.add("pl-hide");
          SLOTS.forEach((s) => x.e.classList.remove(s));
          if (em) em.textContent = full;
        }
      });
      if (box.classList.contains("show-streets")) {
        const obstacles = [...box.querySelectorAll(".plabel:not(.pl-hide)")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 2);
        obstacles.push(...chromeRects());
        const streets = [...box.querySelectorAll(".leaflet-marker-icon.ko-street")];
        streets.forEach((el) => { el.classList.remove("ko-hide"); const span = el.querySelector("span"); if (span) span.style.transform = ""; });
        streets.forEach((el) => {
          const span = el.querySelector("span");
          if (!span) return;
          const base = span.getBoundingClientRect();
          if (base.width < 2) return;
          if (base.right < br.left || base.left > br.right || base.bottom < br.top || base.top > br.bottom) return;
          const shifts = [0, 20, -20, 40];
          for (let i = 0; i < shifts.length; i++) {
            const dy = shifts[i];
            const r = { left: base.left, right: base.right, top: base.top + dy, bottom: base.bottom + dy };
            if (r.top < br.top + 4 || r.bottom > br.bottom - 4) continue;
            if (obstacles.some((k) => hit(r, k))) continue;
            if (dy) span.style.transform = `translate(-50%, calc(-50% + ${dy}px))`;
            obstacles.push(r);
            return;
          }
          el.classList.add("ko-hide");
        });
      }
      paintMarkers();
    }, 80);
  }
  map.on("zoomend moveend resize", declutter);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => declutter());
  map.getContainer().addEventListener("keydown", (e) => {
    if (!e.target.classList || !e.target.classList.contains("leaflet-marker-icon")) return;
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const vis = [...map.getContainer().querySelectorAll(".leaflet-marker-icon")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
    });
    const i = vis.indexOf(e.target);
    if (i < 0) return;
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
    const n = vis[i + dir];
    if (!n) return;
    e.preventDefault();
    tabMarker = n;
    vis.forEach((el) => { el.tabIndex = el === n ? 0 : -1; });
    n.focus();
  });

  let PIN_STATUS = false, selId = null;
  const USE_CARD = PHONE && !NOMAP; // 폰: 팝업 대신 하단 카드
  const markers = new Map();
  // 같은 건물·바로 옆 가게(약 10m 이내)는 핀이 완전히 겹쳐 하나만 눌림 → 지도에서만 작은 원으로 살짝 벌려 놓음
  const POS = new Map();
  (() => {
    const done = new Set();
    R.forEach((a, i) => {
      if (done.has(a.id)) return;
      const grp = [a];
      for (let j = i + 1; j < R.length; j++) {
        const b = R[j];
        if (!done.has(b.id) && Math.abs(a.lat - b.lat) < 0.0001 && Math.abs(a.lng - b.lng) < 0.00012) grp.push(b);
      }
      if (grp.length < 2) return;
      grp.forEach((r, k) => {
        done.add(r.id);
        const ang = (2 * Math.PI * k) / grp.length - Math.PI / 2, m = 16;
        POS.set(r.id, [a.lat + (m * Math.sin(ang)) / 111000, a.lng + (m * Math.cos(ang)) / (111000 * Math.cos((a.lat * Math.PI) / 180))]);
      });
    });
  })();
  R.forEach((r) => {
    const m = L.marker(POS.get(r.id) || [r.lat, r.lng], { icon: pinIcon(r), title: r.name_ko, keyboard: false, riseOnHover: true, zIndexOffset: r.legend_level * 100, score: Number(r.tabelog_score) || 0, region: r.region });
    m.on("keypress", (e) => { if (e.originalEvent && /^(Enter| )$/.test(e.originalEvent.key)) { e.originalEvent.preventDefault(); m.fire("click"); if (USE_CARD) { const x = $("pcard").querySelector(".pc-x"); if (x) x.focus({ preventScroll: true }); } } });
    if (USE_CARD) m.on("click", () => showCard(r));
    else m.bindPopup(() => popupHtml(r), { maxWidth: 320, minWidth: 260, maxHeight: Math.max(240, map.getSize().y - 96), autoPan: false, keepInView: false });
    m.on("popupopen", () => {
      fitPopup(m);
      requestAnimationFrame(() => fitPopup(m));
      const imgs = m.getPopup() && m.getPopup().getElement();
      if (imgs) {
        imgs.querySelectorAll("img").forEach((img) => { if (!img.complete) img.addEventListener("load", () => fitPopup(m), { once: true }); });
        armThumbs(imgs);
      }
      pushPlace(r.id);
      if (state.open !== r.id) {
        state.open = r.id;
        renderList(current);
        const el = document.querySelector(`.item[data-id="${r.id}"]`);
        if (el) el.scrollIntoView({ block: "nearest" });
      }
      highlight(r.id);
    });
    m.on("popupclose", () => {
      const pop = m.getPopup();
      if (!pop) return;
      pop.options.offset = L.point(0, 7);
      pop.options.maxHeight = Math.max(240, map.getSize().y - 96);
      const el = pop.getElement();
      if (el) el.classList.remove("popup-below");
    });
    markers.set(r.id, m);
  });

  // 팝업은 기본적으로 핀 위로 열린다. 핀이 지도 위쪽이면 그 자리로는 가게 이름과 금액이 창 밖으로 나가므로 아래로 연다.
  // 그 밖의 자리는 지도를 옮긴다. panBy는 팝업이 열리는 중에 중심을 그대로 두는 일이 있어 setView를 쓴다.
  function shiftMap(dx, dy) {
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    if (map._panAnim && map._panAnim.stop) map._panAnim.stop();
    const zoom = map.getZoom();
    const pt = map.latLngToContainerPoint(map.getCenter()).add([dx, dy]);
    map.setView(map.containerPointToLatLng(pt), zoom, { animate: false });
  }
  function fitPopup(m) {
    const pop = m.getPopup();
    const el = pop && pop.getElement();
    if (!el || pop._fitting || !el.offsetHeight) return;
    const mapBox = map.getContainer().getBoundingClientRect();
    let padTop = mapBox.top + 12;
    document.querySelectorAll("#foodbar, .leaflet-control-zoom, .leaflet-control-layers").forEach((node) => {
      const r = node.getBoundingClientRect();
      if (r.height > 2 && r.bottom > padTop && r.top < mapBox.top + 140) padTop = r.bottom + 8;
    });
    const padBot = mapBox.bottom - 12;
    const pin = m.getElement && m.getElement();
    const pinBox = pin && pin.getBoundingClientRect();
    let box = el.getBoundingClientRect();
    const spaceAbove = pinBox ? pinBox.top - padTop : mapBox.height;
    const spaceBelow = pinBox ? padBot - pinBox.bottom : 0;
    if (!el.classList.contains("popup-below") && box.top < padTop && pinBox && spaceAbove < box.height && spaceBelow > spaceAbove) {
      const content = el.querySelector(".leaflet-popup-content");
      const extra = content ? box.height - content.getBoundingClientRect().height : 36;
      pop._fitting = true;
      try {
        pop.options.maxHeight = Math.max(180, Math.floor(spaceBelow - extra - 8));
        const cur = pop.options.offset || L.point(0, 7);
        const drop = (pinBox.bottom + 10) - box.top;
        pop.options.offset = L.point(cur.x || 0, (cur.y || 0) + drop);
        el.classList.add("popup-below");
        pop.update();
        const contentNow = el.querySelector(".leaflet-popup-content");
        if (contentNow) contentNow.scrollTop = 0;
      } finally { pop._fitting = false; }
      box = el.getBoundingClientRect();
    }
    const room = padBot - padTop;
    if (box.height > room) {
      const content = el.querySelector(".leaflet-popup-content");
      if (content) {
        const extra = box.height - content.getBoundingClientRect().height;
        content.style.maxHeight = Math.max(180, Math.floor(room - extra)) + "px";
        content.scrollTop = 0;
        box = el.getBoundingClientRect();
      }
    }
    let dx = 0, dy = 0;
    if (box.top < padTop) dy = box.top - padTop;
    else if (box.bottom > padBot) dy = box.bottom - padBot;
    if (box.left < mapBox.left + 12) dx = box.left - mapBox.left - 12;
    else if (box.right > mapBox.right - 12) dx = box.right - (mapBox.right - 12);
    shiftMap(dx, dy);
  }

  // ------------------------------------------------------------------ popup
  function badgesHtml(r, limit) {
    const b = [];
    if (r.smoking === "흡연가능") b.push(`<span class="badge smk">🚬 흡연 가능</span>`);
    else if (r.smoking === "가열식만") b.push(`<span class="badge smk2">💨 가열식 담배만</span>`);
    if (r.google_status === "CLOSED_TEMPORARILY") b.push(`<span class="badge st-warn">⚠️ 일시휴업(구글)</span>`);
    else if (r.google_status === "CLOSED_PERMANENTLY") b.push(`<span class="badge st-warn">⚠️ 폐업(구글)</span>`);
    const st = statusBadge(r);
    if (st) b.push(st);
    const wb = waitBadge(r);
    if (wb) b.push(wb);
    else if (qOf(r).s >= 3 && !(window.TripLib ? TripLib.needBook(r) : r.reservation === "필수")) b.push(`<span class="badge wt0" title="${esc(qOf(r).why.join(", "))}">🧘 한적한 편(추정)</span>`);
    const hasCta = r.booking_type === "앱예약" && ((r.links && r.links.booking) || []).length;
    if (r.booking_type && BOOK[r.booking_type] && !(hasCta && !limit)) {
      b.push(`<span class="badge bk bk-${esc(r.booking_type)}">${BOOK[r.booking_type].emoji} ${esc(bookShort(r))}${resLabel(r)}</span>`);
    }
    if (r.google_rating) b.push(`<span class="badge gg">⭐ 구글 ${esc(r.google_rating)}${r.google_reviews ? ` (${fmtN(r.google_reviews)})` : ""}</span>`);
    const aw = r.awards || [];
    if (limit) {
      // 목록 카드에선 짧게: "백명점", "Award", "미쉐린 ★"
      const short = [];
      if (aw.some((a) => /미쉐린\s*\d?\s*스타|미쉐린\s*[123]/.test(a))) short.push(["mich", "🎖 미쉐린 ★"]);
      else if (aw.some((a) => /빕/.test(a))) short.push(["mich", "🎖 빕구르망"]);
      if (aw.some((a) => /Award/i.test(a))) short.push(["tb", "🏆 Tabelog Award"]);
      if (aw.some((a) => /백명점/.test(a))) short.push(["tb", "백명점"]);
      short.forEach(([c, t]) => b.push(`<span class="badge ${c}">${t}</span>`));
    } else {
      aw.forEach((a) => {
        const cls = /미쉐린|Michelin/i.test(a) ? "mich" : /백명점|Tabelog|타베로그/i.test(a) ? "tb" : "";
        b.push(`<span class="badge ${cls}">${esc(a)}</span>`);
      });
    }
    if ((r.youtube || []).length || (r.reasons || []).some((x) => x.type === "유튜브")) b.splice(1, 0, `<span class="badge yt">▶ 유튜브 추천</span>`);
    if (limit && b.length > limit) return b.slice(0, limit).join("") + `<span class="badge more">+${b.length - limit}</span>`;
    return b.join("");
  }

  // 기준점 이름을 카드에 넣을 만큼 짧게: '점심 · 교토역' → 교토역, '산넨자카 → 니넨자카' → 산넨자카, '루쿠아 사우스 10~13층' → 루쿠아 사우스
  function refShort(name) {
    const t = String(name || "").replace(/^(아침|점심|저녁|간식)\s*·\s*/, "").replace(/\s*[(→].*$/, "").replace(/\s*\d+~\d+층$/, "").trim();
    const first = t.replace(/\s*·.*$/, "");
    return first.length >= 3 ? first : t;
  }
  // 목록 카드용 배지: 지금 상태 · 웨이팅 · 예약 방식만 (나머지는 펼치면)
  function cardBadges(r) {
    const b = [];
    const from = refHotelSort() ? "숙소에서 " : state.me && watchId === null && refName ? refShort(refName) + "에서 " : "";
    const dist = (state.me || refHotelSort()) && r._d != null ? `<span class="badge nearw">${esc(from)}${walk(r._d).replace(/\s*·.*$/, "")}</span>` : ""; // 폰에서는 거리를 배지 줄에 넣어 본문 폭을 넓힌다
    const qt = norm(state.q).split(/\s+/).filter(Boolean);
    const dish = qt.length ? dishFor(r, qt) : null;
    if (dish) b.push(`<span class="badge dish dish-${dish.grade}">🍝 ${esc(dish.name)} ${dish.grade === "A" ? "명물" : dish.grade === "B" ? "인기 메뉴" : "메뉴에 있음"}</span>`);
    if (r.smoking === "흡연가능") b.push(`<span class="badge smk">🚬 흡연 가능</span>`);
    else if (r.smoking === "가열식만") b.push(`<span class="badge smk2">💨 가열식만</span>`);
    if (r.google_status === "CLOSED_TEMPORARILY" || r.google_status === "CLOSED_PERMANENTLY") b.push(`<span class="badge st-warn">⚠️ ${r.google_status === "CLOSED_TEMPORARILY" ? "일시휴업" : "폐업"}(구글)</span>`);
    const st = statusBadge(r).replace(" · 휴무일 변동 있음", "").replace(" (주문은 더 일찍 끝날 수 있음)", "").replace("평소 시간, 연말 확인", "연말 확인");
    if (st) b.push(st);
    const wb = waitBadge(r);
    if (wb) b.push(wb);
    if (r.booking_type && BOOK[r.booking_type]) b.push(`<span class="badge bk bk-${esc(r.booking_type)}${/^예약 없이 OK/.test(bookShort(r)) ? " bk-walk" : ""}">${/^예약 없이 OK/.test(bookShort(r)) ? "🚶" : BOOK[r.booking_type].emoji} ${esc(bookShort(r).replace(/^예약 없이 OK.*/, "예약 없이 OK"))}${resLabel(r)}</span>`);
    const pay = window.TripLib && TripLib.payBrief ? TripLib.payBrief(r) : "";
    const gt = window.TripLib && TripLib.gateNote ? TripLib.gateNote(r) : "", gate = gt ? `<span class="badge pay">🎫 ${gt}</span>` : "";
    const v = window.TripLib && TripLib.planned ? viewTime() : null, pl = v && TripLib.plannedHere(r.id, v.date, v.min, r._d), plan = pl ? `<span class="badge plan">📌 ${pl === "snack" ? "간식 후보" : "일정 후보"}</span>` : "";
    return dist + plan + b.slice(0, 3).join("") + gate + (pay ? `<span class="badge pay">💴 ${esc(pay)}</span>` : "");
  }
  const telHref = (p) => "tel:" + String(p).replace(/[^+\d]/g, "");
  // 길찾기: 내 위치가 1.5km 안이면 도보, 아니면 대중교통
  const dirUrl = (r) => {
    const u = r.links.directions;
    if (!state.me) return u;
    const la = state.me.lat !== undefined ? state.me.lat : state.me[0], ln = state.me.lng !== undefined ? state.me.lng : state.me[1];
    const dy = (r.lat - la) * 111000, dx = (r.lng - ln) * 111000 * Math.cos((la * Math.PI) / 180);
    return Math.hypot(dx, dy) <= 1500 ? u.replace(/travelmode=\w+/, "travelmode=walking") : u;
  };
  // 구글맵은 카드마다 같은 파란 버튼으로: 가게 화면(사진·후기·영업 여부)과 길찾기를 나란히
  const gmapBtn = TripLib.gmapBtn;
  const gmapPair = (r) => `<div class="gmaps">${gmapBtn(r, "big", "구글맵 열기")}<a class="gmap big dir" href="${esc(dirUrl(r))}" target="_blank" rel="noopener">🧭 <span>길찾기${state.me && /walking/.test(dirUrl(r)) ? " (도보)" : ""}</span></a></div>`;
  // +81-6-6211-0000 → 06-6211-0000 (일본 국내 표기, 한국 폰에선 +81 그대로 걸림)
  const telLocal = (p) => String(p).replace(/^\+81[-\s]?/, "0");

  // 예약 행동 버튼: 온라인 예약 → 전화 → 줄서기 순으로 "다음에 할 일"을 크게
  function bookBtns(r) {
    const bk = (r.links && r.links.booking) || [];
    const out = [];
    const canBook = r.booking_type === "앱예약" || r.booking_type === "원격줄서기";
    if (bk.length && canBook) {
      const [first, ...rest] = bk;
      const queue = r.booking_type === "원격줄서기" || /EPARK|Air|LINE/.test(first.app);
      const jp = (a) => (a === "핫페퍼" || a === "잇큐" || a === "구루나비" ? `${a}(일본어)` : appLabel(a));
      out.push(`<a class="cta book${PAID.test(first.app) ? " paid" : ""}" href="${esc(first.url)}" target="_blank" rel="noopener">${queue ? "🎫 번호표 받기" : PAID.test(first.app) ? "💳 예약 대행 신청(수수료)" : "📱 지금 예약하기"} · ${esc(jp(first.app))}</a>`);
      if (rest.length) out.push(`<div class="alt">다른 예약 경로: ${rest.map((b) => `<a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(jp(b.app))}</a>`).join(" · ")}</div>`);
    } else if (bk.length) {
      // 매장 자체는 예약 불가지만 일부(카페 층·코스 등)만 예약 링크가 있는 경우
      out.push(`<div class="alt">일부만 예약 가능 (예약 팁 참고): ${bk.map((b) => `<a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.app)}</a>`).join(" · ")}</div>`);
    }
    if (r.booking_type === "앱예약" && !bk.length) {
      out.push(`<div class="alt">예약 방법은 아래 '예약팁' 참고</div>`);
    }
    const phoneOk = r.phone && r.phone_booking !== false && (r.booking_type === "전화예약만" || r.booking_type === "앱예약");
    const onlineCta = bk.length && canBook;
    if (phoneOk && !onlineCta && r.booking_type === "전화예약만" && walkInOk(r)) {
      out.push(`<div class="alt">예약하고 싶으면: <a href="${telHref(r.phone)}">📞 ${esc(telLocal(r.phone))}</a> · <button type="button" class="linkbtn" data-act="concierge" data-id="${r.id}">🏨 예약 부탁 문구</button></div>`);
    } else if (phoneOk && !onlineCta) {
      // 전화 예약이 주 경로: 큰 전화 버튼 + 호텔에 보여줄 문구
      out.push(`<div class="btns two">
        <a class="cta tel" href="${telHref(r.phone)}">📞 전화 예약<small>${esc(telLocal(r.phone))}</small></a>
        <button class="cta conc" data-act="concierge" data-id="${r.id}">🏨 예약 부탁 문구</button>
      </div>`);
      if (r.booking_type === "전화예약만") out.push(`<div class="alt">전화가 어렵다면: 호텔 프런트에 문구를 보여주거나 <a href="https://autoreserve.com/" target="_blank" rel="noopener">AutoReserve</a>(AI 전화 대행 앱)</div>`);
    } else if (phoneOk) {
      // 온라인 예약이 있으면 전화는 한 줄로
      out.push(`<div class="alt">전화도 돼요: <a href="${telHref(r.phone)}">📞 ${esc(telLocal(r.phone))}</a> · <button type="button" class="linkbtn" data-act="concierge" data-id="${r.id}">🏨 예약 부탁 문구</button></div>`);
    } else if (r.booking_type === "현장방문") {
      out.push(`<div class="alt walk">🚶 예약 없이 방문하는 곳이에요${r.tips ? " — 아래 팁 참고" : ""}</div>`);
    }
    return out.length ? `<div class="act">${out.join("")}</div>` : "";
  }

  // ---- 지금 영업 중 (일본 시간 기준, hours_week 사용)
  const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const fmtT = (m) => {
    const mm = ((m % 1440) + 1440) % 1440;
    if (mm === 0) return "자정";
    return `${String(Math.floor(mm / 60)).padStart(2, "0")}:${String(mm % 60).padStart(2, "0")}`;
  };
  const JST_FMT = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  // 일본 공휴일 (2026-11 ~ 2027-12)
  const JP_HOLIDAYS = new Set(["2026-11-03", "2026-11-23", "2027-01-01", "2027-01-11", "2027-02-11", "2027-02-23", "2027-03-21", "2027-03-22",
    "2027-04-29", "2027-05-03", "2027-05-04", "2027-05-05", "2027-07-19", "2027-08-11", "2027-09-20", "2027-09-23", "2027-10-11", "2027-11-03", "2027-11-23"]);
  let nowCache = { at: 0, v: null };
  function jstNow() {
    if (Date.now() - nowCache.at < 30000 && nowCache.v) return nowCache.v;
    const parts = JST_FMT.formatToParts(new Date());
    const g = (t) => parts.find((p) => p.type === t).value;
    const date = `${g("year")}-${g("month")}-${g("day")}`;
    const v = { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday")), min: Number(g("hour")) * 60 + Number(g("minute")), date,
      holiday: JP_HOLIDAYS.has(date), yearEnd: /-(12-(29|30|31)|01-0[1-3])$/.test(date) };
    nowCache = { at: Date.now(), v };
    return v;
  }
  // 특정 날짜의 영업 구간: 요일별 시간 + 휴무 규칙(공휴일 휴무/영업, 공휴일 다음 날 휴무, 매월 n째 주 요일 휴무)
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  function typicalIvs(w) {
    const cnt = {};
    Object.values(w).forEach((v) => { if (Array.isArray(v) && v.length) { const k = JSON.stringify(v); cnt[k] = (cnt[k] || 0) + 1; } });
    const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    return best ? JSON.parse(best[0]) : null;
  }
  function dayInfo(r, dateStr) {
    const w = r.hours_week;
    if (window.TripLib && dateStr >= "2026-12-27" && dateStr <= "2027-01-03") { // 날짜가 적힌 연말 휴무·특별 시간이 요일표보다 먼저
      const st = TripLib.dayStatus(r, dateStr);
      if (st.s === "x") return { ivs: [], k: null, why: st.t === "휴무" ? "" : st.t };
      if (st.hit) return { ivs: st.spans, k: null, why: "연말 특별 시간", lo: st.hitLo };
      if (st.s !== "q" && w && !(w[DAYS[new Date(dateStr + "T00:00:00").getDay()]] || []).length && st.spans.length) return { ivs: st.spans, k: null, why: "12월에는 영업" };
    }
    if (!w) return null;
    const dt = new Date(dateStr + "T00:00:00"), k = DAYS[dt.getDay()];
    const cr = r.closed_rule || {};
    const hol = JP_HOLIDAYS.has(dateStr);
    if (hol && cr.hol === "closed") return { ivs: [], k, why: "공휴일 휴무" };
    if (hol && cr.hol === "open" && Array.isArray(w[k]) && !w[k].length) return { ivs: typicalIvs(w), k: null, why: "공휴일이라 영업" };
    const pv = new Date(dt); pv.setDate(pv.getDate() - 1);
    const pk = DAYS[pv.getDay()];
    if (!hol && cr.after && JP_HOLIDAYS.has(ymd(pv)) && Array.isArray(w[pk]) && !w[pk].length) return { ivs: [], k, why: "공휴일 다음 날 휴무" };
    if ((cr.nth || []).some(([n, d]) => d === k && Math.ceil(dt.getDate() / 7) === n)) return { ivs: [], k, why: `매월 ${Math.ceil(dt.getDate() / 7)}째 주 휴무` };
    return { ivs: w[k], k, why: "" };
  }
  // 영업일이 들쭉날쭉한 가게 (n째 주 휴무·부정기·계절·재료 소진) → '확인 필요' 표시
  const IRREG = /째|부정기|불규칙|계절|겨울|여름|시즌|소진|품절|매진|임시/;
  const irregular = (r) => IRREG.test([r.closed, r.hours_note, r.wait && r.wait.sellout].filter(Boolean).join(" "));
  const yearEndKnown = (r, ds) => { if (!window.TripLib) return false; const st = TripLib.dayStatus(r, ds); return st.s === "o" && !st.u; };
  function openStatus(r) {
    const st = openStatusRaw(r);
    if (!st) return st;
    const now = jstNow();
    if (window.TripLib && (st.s === "open" || st.s === "soon" || st.s === "later") && TripLib.dayStatus(r, now.date).s === "q") return { s: "warn", t: "오늘 여는지 모름 · 전화로 확인하세요" };
    const maybeOff = !!window.TripLib && (st.s === "open" || st.s === "soon" || st.s === "later") && TripLib.dayStatus(r, now.date).s === "w";
    if (maybeOff) return { s: "warn", t: "연말 휴무일 수도 · 전화로 확인하세요" };
    // 휴무일 칸에서 괄호 속 예외(「공휴일이면 영업」 등)를 뺀 뒤에도 '공휴일'이 남으면 공휴일 휴무
    // 휴무 규칙으로 판단 못 하는 공휴일 문구(「공휴일엔 영업하는 경우 있음」 등)만 경고
    if ((st.s === "open" || st.s === "soon" || st.s === "later") && now.holiday && !(r.closed_rule || {}).hol && /공휴일|祝/.test(String(r.closed || ""))) return { s: "warn", t: "오늘 공휴일 — 휴무일 가능성" };
    if ((st.s === "open" || st.s === "soon" || st.s === "later") && now.yearEnd && !yearEndKnown(r, now.date)) return { ...st, t: st.t + " · 평소 시간, 연말 확인 필요", warn: true };
    if ((st.s === "open" || st.s === "soon") && irregular(r)) return { ...st, t: st.t + " · 휴무일 변동 있음", warn: true };
    if ((st.s === "open" || st.s === "soon") && r.reservation === "필수") return { ...st, t: st.t + " · 예약제" };
    return st;
  }
  // 영업 구간 하나의 상태: 라스트오더(L.O.)를 알면 그 시각부터 '주문 마감'
  function ivStatus(min, om, cm, lo) {
    if (lo != null) {
      if (min >= lo) return { s: "lo", t: `주문 마감 · ${fmtT(lo)} 지남` };
      return lo - min <= 45 ? { s: "soon", t: `곧 주문 마감 · ${fmtT(lo)}` } : { s: "open", t: `영업 중 · 주문 ${fmtT(lo)}까지` };
    }
    return cm - min <= 60 ? { s: "soon", t: `곧 마감 · ${fmtT(cm)} (주문은 더 일찍 끝날 수 있음)` } : { s: "open", t: `영업 중 · ${fmtT(cm)} 마감` };
  }
  function openStatusRaw(r) {
    const lw = r.lo_week || {};
    const { day, min, date } = jstNow();
    const yd = new Date(date + "T00:00:00"); yd.setDate(yd.getDate() - 1);
    const ti = dayInfo(r, date), yi = dayInfo(r, ymd(yd)) || { ivs: null };
    if (!ti) return null;
    const today = ti.ivs, yest = yi.ivs;
    if (Array.isArray(yest)) for (let i = 0; i < yest.length; i++) {
      const cm = toMin(yest[i][1]);
      if (cm > 1440 && min < cm - 1440) { const lo = yi.k ? (lw[yi.k] || [])[i] : null; return ivStatus(min + 1440, toMin(yest[i][0]), cm, lo ? toMin(lo) : null); }
    }
    if (today === null || today === undefined) return null;
    if (!today.length) return { s: "off", t: "오늘 휴무" + (ti.why ? ` · ${ti.why}` : "") };
    for (let i = 0; i < today.length; i++) {
      const om = toMin(today[i][0]), cm = toMin(today[i][1]);
      const lo = ti.k ? (lw[ti.k] || [])[i] : ti.lo;
      if (min >= om && min < cm && cm === 1440 && !lo) { // 자정에 끊어 적힌 24시간·새벽 영업
        const tm = new Date(date + "T00:00:00"); tm.setDate(tm.getDate() + 1);
        const ni = dayInfo(r, ymd(tm));
        if (ni && Array.isArray(ni.ivs) && ni.ivs.some(([o]) => toMin(o) === 0)) return { s: "open", t: om === 0 ? "24시간 영업" : "영업 중 · 자정 넘어서도 열어요" };
      }
      if (min >= om && min < cm) { const st = ivStatus(min, om, cm, lo ? toMin(lo) : null); return ti.why ? { ...st, t: st.t + " · " + ti.why } : st; }
    }
    const next = today.map(([o]) => toMin(o)).filter((om) => om > min).sort((a, b) => a - b)[0];
    return next != null ? { s: "later", t: `${fmtT(next)} 오픈` } : { s: "closed", t: "오늘 영업 종료" };
  }
  const SMOKE = Object.fromEntries((D.smokingTypes || []).map((x) => [x.name, x.emoji]));
  const smokeLabel = { "금연": "금연", "분연": "분연(흡연실 따로)", "가열식만": "가열식 담배만", "흡연가능": "흡연 가능" };
  const cashOnly = (r) => /^(현금|카드|비자·마스터)(?! 안 받)/.test(window.TripLib && TripLib.payBrief ? TripLib.payBrief(r) : "");
  const noSmoke = (r) => r.smoking === "금연" || r.smoking === "분연";
  const WAIT_SHORT = { 0: "웨이팅 거의 없음", 1: "웨이팅 ~15분", 2: "웨이팅 15~45분", 3: "웨이팅 45분+" };
  const waitLv = (r) => (r.wait && [0, 1, 2, 3].includes(r.wait.level) ? r.wait.level : null);
  const waitBadge = (r) => {
    const lv = waitLv(r);
    if (lv === null) return "";
    const st = planStatus(r) || openStatus(r);
    if (st && (st.s === "off" || st.s === "closed" || st.s === "lo")) return "";
    return `<span class="badge wt wt${lv}" title="최근 후기 기반 예상(피크 시간)">⏳ ${WAIT_SHORT[lv]}</span>`;
  };
  // 웨이팅 짧은 곳: 예상 15분 이하이거나 온라인 예약 가능
  // ---- 한적함 점수: 후기 기반 웨이팅 + 구글 리뷰 수(관광객 몰림) + 태그
  function quiet(r) {
    let s = 0;
    const why = [];
    const lv = waitLv(r);
    if (lv === 0) { s += 3; why.push("웨이팅 거의 없음"); }
    else if (lv === 1) { s += 2; why.push("웨이팅 짧음(~15분)"); }
    else if (lv === 2) { s -= 1; why.push("피크엔 15~45분 대기"); }
    else if (lv === 3) { s -= 3; why.push("피크엔 45분+ 대기"); }
    else if (r.booking_type === "앱예약" || r.booking_type === "전화예약만") { s += 1; why.push("예약하면 줄 없음"); }
    const n = r.google_reviews || 0;
    if (n && n < 300) { s += 2; why.push(`구글 리뷰 ${n}개(관광객 적음)`); }
    else if (n && n < 1000) { s += 1; why.push(`구글 리뷰 ${fmtN(n)}개`); }
    else if (n >= 3000) { s -= 2; why.push(`구글 리뷰 ${fmtN(n)}개(관광객 많음)`); }
    const t = r.tags || [];
    if (t.includes("줄서는집")) s -= 2;
    if (t.includes("웨이팅김")) s -= 2;
    if (t.includes("관광객인기")) s -= 1;
    if (t.includes("한국인인기")) s -= 1;
    if (t.includes("현지인맛집")) { s += 1; if (n < 3000) why.push("현지인 위주"); }
    if (/만석|겨우|꽉|줄이 길/.test((r.wait && r.wait.estimate) || "")) s = Math.min(s, 1); // 후기에 만석이라면 한적하다고 하지 않는다
    return { s, why };
  }
  const QUIET = new Map();
  const qOf = (r) => { if (!QUIET.has(r.id)) QUIET.set(r.id, quiet(r)); return QUIET.get(r.id); };
  // 한적·웨이팅 없음: 점수 2 이상이고, 후기상 피크 대기가 15분 넘는 곳은 제외
  // 웨이팅 없이: 후기상 피크 대기 15분 이하. 후기가 없으면 '예약 가능 + 줄서는 집 아님 + 한적 점수 2+'인 곳만 (추정). 예약 필수는 제외
  const easyWait = (r) => {
    if (r.reservation === "필수") return false;
    const lv = waitLv(r);
    if (lv !== null) return lv <= 1;
    const t = r.tags || [];
    return (r.booking_type === "앱예약" || r.booking_type === "전화예약만") && !t.includes("줄서는집") && !t.includes("웨이팅김") && !t.includes("관광객인기") && qOf(r).s >= 3;
  };
  const quietLabel = (r) => { const q = qOf(r).s; return q >= 4 ? "아주 한적한 편" : q >= 2 ? "한적한 편" : q >= 0 ? "보통" : q >= -2 ? "붐비는 편" : "많이 붐빔"; };
  const statusBadge = (r) => {
    const ps = planStatus(r); // 동선 날짜나 '언제?'를 골랐으면 그 시각 기준
    const st = ps || openStatus(r);
    if (!st) return "";
    const icon = ps ? (st.s === "open" ? "🗓" : st.s === "warn" ? "⚠️" : "⚪") : st.s === "warn" ? "⚠️" : st.s === "open" ? "🟢" : st.s === "soon" ? "🟠" : "⚪";
    return `<span class="badge st-${st.s}" title="요일별 영업시간 기준(마지막 주문은 보통 30분~1시간 전). 방문 전 확인">${icon} ${esc(st.t)}</span>`;
  };

  function tbScore(r, withGoogle) {
    const g = withGoogle && r.google_rating ? `<i class="gsc" title="구글 지도 평점(리뷰 ${fmtN(r.google_reviews || 0)}개)">구글 ${r.google_rating}</i>` : "";
    if (!r.tabelog_score) return g ? `<span class="tbs none">${g}</span>` : ""; // 점수를 모르면 빈 상자를 두지 않는다
    const lvl = r.tabelog_score >= 4 ? "s4" : r.tabelog_score >= 3.7 ? "s3" : r.tabelog_score >= 3.5 ? "s2" : "s1";
    return `<span class="tbs ${lvl}" title="타베로그 점수">타베로그<b>${Number(r.tabelog_score).toFixed(2)}</b>${g}</span>`;
  }

  const PAID = /TABLE ?ALL|MY CONCIERGE|TakeMe/i;
  // 온라인 예약 경로가 유료 대행(수수료)뿐인 곳
  const paidOnly = (r) => r.booking_type === "앱예약" && (r.booking_apps || []).length > 0 && (r.booking_apps || []).every((b) => PAID.test(b.app));
  const appLabel = (a) => { const n = String(a).replace(/^기타:/, ""); return PAID.test(n) ? `${n}(유료 대행)` : n; };
  function onlineHtml(r) {
    const apps = (r.booking_apps || []).map((x) => appLabel(x.app)).join(", ");
    const chk = (r.booking_checked || ["타베로그"]).join("·");
    if (r.booking_type === "앱예약") {
      if (((r.links && r.links.booking) || []).length) return ""; // 아래 '지금 예약하기' 버튼이 같은 내용
      return `<div class="ob yes">📱 온라인 예약 가능${apps ? " · " + esc(apps) : ""}</div>`;
    }
    // 구글의 reservable 은 '예약 받음'(전화 포함) 정보 — 온라인 예약을 뜻하지 않음
    const gnote = r.reservation === "불가" ? "" : r.google_reservable === true ? "구글 정보: 예약 받음(전화 포함일 수 있음)" : r.google_reservable === false ? "구글 정보: 예약 안 받음" : "구글 예약 정보 없음";
    if (r.booking_type === "현장방문") return `<div class="ob walkin">🚶 예약 없이 방문 (줄 서기)<small>${esc(chk)}에 온라인 예약 없음${gnote ? " · " + gnote : ""}</small></div>`;
    if (r.booking_type === "전화예약만" && walkInOk(r)) return `<div class="ob walkin">🚶 예약 없이 가도 돼요 · ☎️ 전화 예약도 가능 (온라인 예약은 없음)</div>`;
    if (r.booking_type) return `<div class="ob no">${BOOK[r.booking_type] ? BOOK[r.booking_type].emoji : ""} ${esc(BOOK_SHORT[r.booking_type] || r.booking_type)} — 온라인 예약 없음<small>확인: ${esc(chk)}${gnote ? " · " + gnote : ""}</small></div>`;
    return `<div class="ob unk">❔ 온라인 예약 여부 미확인</div>`;
  }

  function reasonsHtml(r) {
    const rs = r.reasons || [];
    if (!rs.length) return "";
    return `<div class="rs"><b>선정 이유</b><ul>${rs.map((x) => {
      const t = REASON[x.type];
      const d = x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.detail)}</a>` : esc(x.detail);
      return `<li><span class="rt">${t ? t.emoji : "•"} ${esc(x.type)}</span> ${d}</li>`;
    }).join("")}</ul></div>`;
  }

  const isMobile = () => window.matchMedia("(max-width: 860px)").matches;

  function linkBtns(r) {
    const lk = r.links;
    const isFav = fav.has(r.id), isVis = vis.has(r.id);
    // 구글맵 버튼 두 개는 상세 맨 위(gmapPair)에 있다. 여기는 예약과 작은 아이콘 줄
    return `${bookBtns(r)}
      <div class="mini">
        <a href="${esc(lk.tabelog)}" target="_blank" rel="noopener"><span>🍽</span>타베로그</a>
        <a href="${esc(photoUrl(r))}" target="_blank" rel="noopener"><span>📷</span>사진</a>
        <button class="${isFav ? "on" : ""}" data-id="${r.id}" data-act="fav"><span>${isFav ? "♥" : "♡"}</span>${isFav ? "찜함" : "찜"}</button>
        <button class="${isVis ? "on" : ""}" data-id="${r.id}" data-act="vis"><span>👣</span>${isVis ? "가봄" : "가봤어요"}</button>
        <button data-id="${r.id}" data-act="share"><span>🔗</span>공유</button>
      </div>
      ${(r.dishes || []).map((d) => `<div class="dishlinks">🍝 ${esc(d.name)} ${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">근거 보기</a> · ` : ""}<a href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(r.name_ja + " " + (d.ja || d.name))}" target="_blank" rel="noopener">📷 ${esc(d.name)} 사진</a><br><small>구글맵 리뷰는 대부분 일본어예요 — 리뷰 검색창에 「${esc(d.ja || d.name)}」로 찾으면 후기가 나와요</small></div>`).join("")}
      <div class="ytline"><a href="${esc(lk.youtube)}" target="_blank" rel="noopener">▶ 유튜브에서 이 가게 검색</a></div>`;
  }
  // 타베로그 사진 목록(한국어판)
  const photoUrl = (r) => (r.tabelog_url ? r.tabelog_url.replace("https://tabelog.com/", "https://tabelog.com/kr/") + "dtlphotolst/" : `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(r.name_ja)}`);

  function nearHtml(r) {
    const near = R.filter((x) => x.id !== r.id)
      .map((x) => ({ x, d: map.distance([r.lat, r.lng], [x.lat, x.lng]) }))
      .filter((o) => o.d <= 1200)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);
    if (!near.length) return "";
    return `<div class="near"><b>근처 다른 맛집</b> ${near.map(({ x, d }) =>
      `<a data-goto="${x.id}">${(CAT[x.category] || CAT["기타"]).emoji} ${esc(x.name_ko)}</a> <span class="dist">${fmtDist(d)}</span>`).join(" · ")}</div>`;
  }

  function detailHtml(r) {
    const rows = [];
    const glanceNow = window.TripLib ? TripLib.glance(r) : { gloss: "", yen: "" };
    const sigNow = String(r.signature || "").trim();
    if (sigNow && sigNow !== String(r.serves || "").trim() && sigNow !== String(r.dish || "").trim() && sigNow !== String(glanceNow.gloss || "").trim()) rows.push(["대표메뉴", r.signature]);
    const shownYen = window.TripLib ? String(TripLib.glance(r).yen || "") : "";
    if (!shownYen) {
      const label = D.priceLabel[r.price_level];
      if (label) rows.push(["가격", label]);
    }
    if (r.hours) rows.push(["영업", window.TripLib ? TripLib.plainHours(r.hours) : r.hours]);
    if (r.closed) rows.push(["휴무", r.closed]);
    if (r.booking_type) rows.push(["예약", `${BOOK[r.booking_type] ? BOOK[r.booking_type].emoji + " " : ""}${paidOnly(r) ? "유료 예약 대행" : bookShort(r)}${r.reservation && !/^예약 없이 OK/.test(bookShort(r)) ? " · 예약 " + r.reservation : ""}`]);
    else if (r.reservation) rows.push(["예약", r.reservation]);
    if (r.booking_note) rows.push(["예약팁", r.booking_note]);
    const ev = r.evidence || [];
    rows.push(["신뢰도", ev.length ? `근거 ${ev.length}개 · ${ev.length >= 3 ? "탄탄" : ev.length === 2 ? "괜찮음" : "근거 적음"} — ${ev.join(" · ")}` : r.tabelog_score ? `타베로그 ${r.tabelog_score.toFixed(2)}만 확인했어요 (백명점·미쉐린 기록 없음)` : "점수나 수상 기록이 없어요"]);
    rows.push(["혼잡도", r.reservation === "필수" ? "예약제 — 예약 없이 들어가기 어려움" : `${quietLabel(r)}${waitLv(r) === null ? "(추정)" : ""} — ${qOf(r).why.join(", ") || "정보 적음"}`]);
    if (r.wait) {
      const w = r.wait;
      if (w.level !== undefined || w.estimate) rows.push(["웨이팅", [D.waitLabel[w.level], w.estimate].filter(Boolean).join(" — ") + " (후기 기반 예상)"]);
      if (w.best_time) rows.push(["한산한 때", w.best_time]);
      if (w.queue_system) rows.push(["번호표", w.queue_system]);
      if (w.sellout) rows.push(["품절", w.sellout]);
    } else if (r.booking_type === "앱예약") {
      rows.push(["웨이팅", "예약하면 대기 없음 (인기점은 예약 자체가 빨리 마감)"]);
    }
    if (r.smoking) rows.push(["흡연", `${SMOKE[r.smoking] || ""} ${smokeLabel[r.smoking] || r.smoking}${r.smoking_note ? " — " + r.smoking_note : ""} (타베로그 기준)`]);
    if (r.hours_note) rows.push(["영업참고", r.hours_note]);
    if (r.station) rows.push(["역", r.station]);
    if (r.phone) rows.push(["전화", `${telLocal(r.phone)} (해외에서 ${r.phone})`]);
    if ((r.youtube || []).length) rows.push(["유튜브", r.youtube.join(", ")]);
    (r.dishes || []).forEach((d) => rows.unshift([`🍝 ${d.name}`, `${d.grade === "A" ? "명물" : d.grade === "B" ? "인기 메뉴" : "메뉴에 있음"} — ${d.evidence}`]));
    // 예약·이동 버튼을 맨 위에: 고르고 바로 행동할 수 있게
    const notice = `${r.notice ? `<div class="notice">⚠️ ${esc(window.TripLib ? TripLib.plainHours(r.notice) : r.notice)}</div>` : ""}
      ${r.google_status && r.google_status !== "OPERATIONAL" ? `<div class="notice">⚠️ 구글 지도에 「${r.google_status === "CLOSED_TEMPORARILY" ? "일시휴업" : r.google_status === "CLOSED_PERMANENTLY" ? "폐업" : esc(r.google_status)}」 표시 (${esc(r.google_checked_at || "")} 기준) — 방문 전 확인. 목록에서는 빼지 않습니다.</div>` : ""}`;
    const dl = (xs) => `<dl>${xs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${k === "전화" && r.phone ? `<a href="${telHref(r.phone)}">${esc(telLocal(r.phone))}</a>` : esc(v)}</dd>`).join("")}</dl>`;
    const tail = `${NOMAP ? "" : `<button class="mapjump" data-act="mapview" data-id="${r.id}">🗺 이 지도에서 위치 보기</button>`}
      <div class="addr">${esc(r.address_ja)} ${esc(r.address_building || "")}</div>`;
    // 폰에서 펼친 행이 화면을 다 채우면 같은 끼니의 다음 가게가 사라진다.
    if (isMobile()) {
      const CORE = new Set(["가격", "영업", "휴무", "전화"]);
      const core = rows.filter(([k]) => CORE.has(k));
      const rest = rows.filter(([k]) => !CORE.has(k));
      return `${gmapPair(r)}${pickBtns(r)}${notice}${dl(core)}
        <details class="moreinfo"><summary>예약·근처·자세한 정보</summary>
          ${onlineHtml(r)}${linkBtns(r)}
          <div class="badges dbadges">${badgesHtml(r)}</div>
          <div class="why">${esc(r.why)}</div>
          ${reasonsHtml(r)}
          ${r.tips ? `<div class="tips">💡 ${esc(r.tips)}</div>` : ""}
          ${dl(rest)}${nearHtml(r)}${tail}
        </details>`;
    }
    return `${gmapPair(r)}${pickBtns(r)}${onlineHtml(r)}
      ${notice}
      ${linkBtns(r)}
      <div class="badges dbadges">${badgesHtml(r)}</div>
      <div class="why">${esc(r.why)}</div>
      ${reasonsHtml(r)}
      ${r.tips ? `<div class="tips">💡 ${esc(r.tips)}</div>` : ""}
      ${(() => {
        const MAIN = new Set(["대표메뉴", "가격", "영업", "휴무", "예약", "예약팁", "웨이팅", "한산한 때", "흡연", ...(r.dishes || []).map((d) => `🍝 ${d.name}`)]);
        const main = rows.filter(([k]) => MAIN.has(k)), rest = rows.filter(([k]) => !MAIN.has(k));
        return dl(main) + (rest.length ? `<details class="moreinfo"><summary>자세한 정보 (${rest.map(([k]) => k).slice(0, 4).join("·")}${rest.length > 4 ? " 등" : ""})</summary>${dl(rest)}</details>` : "");
      })()}
      ${nearHtml(r)}
      ${tail}`;
  }

  // 모바일 지도 팝업용: 가장 중요한 두 버튼만 (예약 또는 전화 + 길찾기)
  function quickBtns(r) {
    const bk = (r.links && r.links.booking) || [];
    let first = "";
    if (bk.length && (r.booking_type === "앱예약" || r.booking_type === "원격줄서기")) {
      first = `<a class="cta book" href="${esc(bk[0].url)}" target="_blank" rel="noopener">${r.booking_type === "원격줄서기" ? "🎫 번호표" : "📱 예약하기"}</a>`;
    } else if (r.phone && r.phone_booking !== false && r.booking_type === "전화예약만") {
      first = `<a class="cta tel" href="${telHref(r.phone)}">📞 전화 예약</a>`;
    }
    return `${gmapPair(r)}${first ? `<div class="btns two quick">${first}</div>` : ""}`;
  }

  function photoProxy() {
    const c = window.MATZIP_CONFIG || {};
    let u = c.photoProxy || "";
    try {
      const q = new URLSearchParams(location.search).get("photoProxy");
      if (q && (location.hostname === "127.0.0.1" || location.hostname === "localhost")) {
        const o = new URL(q);
        if (o.hostname === "127.0.0.1" || o.hostname === "localhost") u = o.origin;
      }
    } catch (e) { /* */ }
    if (typeof u !== "string" || !/^https?:\/\//.test(u)) return "";
    if (/key=/i.test(u) || u.indexOf("AIza") >= 0) return "";
    if (location.protocol === "https:" && u.indexOf("http:") === 0) return "";
    return u.replace(/\/$/, "");
  }
  // Places 사진은 지도가 없는 list.html 에서만. 팝업·폰 카드는 OpenFreeMap 위라 이모지만 둔다.
  function placesPhotoHere() {
    return /\/list\.html$/.test(location.pathname) || location.pathname.endsWith("list.html");
  }
  function freeLicense(lic) {
    return /^(CC0|CC BY-SA|CC BY|Public domain|PD)( |$)/i.test(String(lic || "").trim());
  }
  function commonsOf(r) {
    const c = r && window.MATZIP_COMMONS && window.MATZIP_COMMONS[r.id];
    if (!c || typeof c.src !== "string" || c.src.indexOf("https://upload.wikimedia.org/") !== 0) return null;
    if (typeof c.file !== "string" || c.file.indexOf("https://commons.wikimedia.org/") !== 0) return null;
    if (!freeLicense(c.license)) return null;
    return c;
  }
  function reviewOf(r) {
    const all = window.MATZIP_REVIEW;
    if (!all || !r) return null;
    const row = all[r.id];
    if (!row || !Array.isArray(row.files)) return null;
    const files = row.files.filter((f) => typeof f === "string" && f.indexOf("data/review-photos/") === 0 && /\.webp$/.test(f));
    if (!files.length) return null;
    const maps = typeof row.maps === "string" && /^https:\/\/(www\.)?google\.com\/maps\//.test(row.maps) ? row.maps : "";
    const lead = row.lead === "exterior" ? "exterior" : "food";
    return { files, maps, lead };
  }
  function mapsLink(rev) {
    if (!rev || !rev.maps) return "";
    return `<a class="psrc" href="${esc(rev.maps)}" target="_blank" rel="noopener">Google 지도</a>`;
  }
  function photoSrc(r) {
    const rev = reviewOf(r);
    if (rev) return rev.files[0];
    const c = commonsOf(r);
    if (c) return c.src;
    if (!placesPhotoHere()) return "";
    const base = photoProxy();
    const id = r && r.google_place_id;
    if (!base || !id) return "";
    return base + "/photo/" + encodeURIComponent(id);
  }
  function commonsCredit(r) {
    const c = commonsOf(r);
    if (!c) return "";
    const kind = c.kind === "generic" ? "예시 그림 · " : "";
    const cap = c.caption ? `<div class="pcap">${esc(c.caption)}</div>` : "";
    return `${cap}<div class="pcredit">${kind}<a href="${esc(c.file)}" target="_blank" rel="noopener">${esc(c.author || "작가 미상")} · ${esc(c.license)}</a></div>`;
  }
  function creditHtml(meta) {
    if (!meta || typeof meta.googleMapsUri !== "string" || meta.googleMapsUri.indexOf("https://") !== 0) return "";
    const authors = (meta.attributions || []).filter((a) => a && a.name).map((a) => {
      const av = a.photoUri && /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost))/.test(a.photoUri) && !/key=/i.test(a.photoUri)
        ? `<img class="pavatar" alt="" width="16" height="16" src="${esc(a.photoUri)}">` : "";
      const name = a.uri && /^https?:\/\//.test(a.uri)
        ? `<a href="${esc(a.uri)}" target="_blank" rel="noopener">${esc(a.name)}</a>`
        : esc(a.name);
      return `<span class="pauthor">${av}${name}</span>`;
    }).join("");
    return `<div class="pattr">사진 ${authors}${authors ? " · " : ""}<a href="${esc(meta.googleMapsUri)}" target="_blank" rel="noopener">Google Maps에서 사진</a></div>`;
  }
  function attachCredit(r, box) {
    if (reviewOf(r) || commonsOf(r)) return;
    const base = photoProxy();
    if (!base || !r || !r.google_place_id || !box) return;
    fetch(base + "/photo/" + encodeURIComponent(r.google_place_id) + "?meta=1", { credentials: "omit" })
      .then((res) => res.ok ? res.json() : null)
      .then((meta) => {
        if (!meta || !box.isConnected || !box.querySelector("img.food")) return;
        const html = creditHtml(meta);
        if (html) box.insertAdjacentHTML("beforeend", html);
      })
      .catch(() => {});
  }
  function dishLine(r, withJa) {
    if (r.dish) {
      const ja = withJa && window.TripLib ? TripLib.pointJa(r) : "";
      const jaHtml = ja ? `<span class="dja">${esc(ja)}</span>` : "";
      return `<div class="dish">🍴 ${esc(r.dish)}${needTag(r)}${jaHtml}</div>`;
    }
    const c = CAT[r.category] || CAT["기타"];
    return `<div class="dish catfall">${c.emoji} ${esc(r.category)}</div>`;
  }
  // 점심·저녁 값이 따로 적힌 집은 고른 끼니의 값을 보여 준다(전체 가격은 '자세히'에)
  function yenOf(r, g) {
    const s = window.TripLib && mealNow();
    return (s && TripLib.mealPrice(r, s.meal)) || g.yen;
  }
  // 일정에서 이 끼니에 피하라고 한 까닭
  function avoidHtml(r) {
    // 끼니를 고르지 않고 '지금'을 보는 중이면 지금 시각의 끼니로 따진다
    const n = jstNow(), tt = targetTime(), slot = !window.TripLib ? null : !link && !tt && TripLib.slotNear ? TripLib.slotNear(n.date, n.min) : mealNow();
    const why = slot && !(!tt && !link && slot.time && n.date === slot.date && n.min < toMin(slot.time) - 60) ? TripLib.avoidWhy(slot, r.id) : "";
    return why ? `<div class="avoidwhy">⚠ ${esc(slot.label)}에는 피하세요 · ${esc(why)}</div>` : "";
  }
  // 줄인 목록(끼니에 갈 만한 곳)에 남기는 한 줄: 그 시각 영업, 현금만, 예약
  function shortState(r) {
    const s = window.TripLib && mealNow();
    if (!s) return "";
    const c = TripLib.openChip(r, s.date, toMin(link && link.date === s.date ? link.time : s.time));
    const cls = { o: "st-open", u: "st-open", w: "st-warn", x: "st-off" }[c.c];
    return `<div class="cst"><span class="badge ${cls}" title="${esc(c.tt)}">${esc(c.t)}</span>${TripLib.payBrief(r) ? `<span class="badge">💴 ${esc(TripLib.payBrief(r))}</span>` : ""}${r.reservation === "필수" ? '<span class="badge st-warn">예약 필수</span>' : ""}</div>`;
  }
  function foodText(r, withJa) {
    const g = window.TripLib ? TripLib.glance(r) : { gloss: "", yen: "" };
    const lead = String(r.dish || "").trim().split(/[(\/（]/)[0].trim();
    const leads = !!(g.gloss && lead && g.gloss.startsWith(lead));
    return (leads ? "" : dishLine(r, withJa))
      + (g.gloss ? `<div class="serves">${esc(g.gloss)}</div>` : "")
      + (yenOf(r, g) ? `<div class="yen">${esc(yenOf(r, g))}</div>` : "");
  }
  function needTag(r) {
    return r && r.dish_unverified ? ` <span class="needcheck">메뉴 확인 필요</span>` : "";
  }
  function dishSourceHtml(r) {
    const u = String((r && r.dish_source) || "");
    if (!/^https:\/\//.test(u)) return "";
    return `<a class="dishsrc" href="${esc(u)}" target="_blank" rel="noopener">대표메뉴 출처</a>`;
  }
  // 핀 카드: 가게 이름 바로 아래 메뉴와 금액이 먼저 보이게. 문장에 이미 있는 말은 다시 쓰지 않는다.
  function cardMenu(r) {
    const g = window.TripLib ? TripLib.glance(r) : { gloss: "", yen: "" };
    const dish = String(r.dish || "").trim();
    let gloss = String(g.gloss || "");
    if (dish && gloss.startsWith(dish)) gloss = gloss.slice(dish.length);
    else {
      const lead = dish.split(/[(\/（]/)[0].trim();
      if (lead && gloss.startsWith(lead)) gloss = gloss.slice(lead.length);
    }
    gloss = gloss.replace(/^[（(]([^）)]+)[）)]/, "$1").replace(/^[\s·,，、.\-—:：]+/, "").trim();
    const yen = yenOf(r, g) ? `<span class="menuyen">${esc(yenOf(r, g))}</span>` : "";
    let name = "";
    if (dish) {
      const ja = window.TripLib ? TripLib.pointJa(r) : "";
      name = `<span class="menuname">${esc(dish)}${ja ? `<span class="dja">${esc(ja)}</span>` : ""}</span>`;
    } else if (gloss) name = `<span class="menuname">${esc(gloss)}</span>`;
    else {
      const c = CAT[r.category] || CAT["기타"];
      name = `<span class="menuname catfall">${c.emoji} ${esc(r.category)}</span>`;
    }
    const glossHtml = dish && gloss ? `<div class="menugloss">${esc(gloss)}</div>` : "";
    return `<div class="menuline">${name}${needTag(r)}${yen}</div>${glossHtml}${dishSourceHtml(r)}`;
  }
  function tripDots(r) {
    if (!window.TripLib) return "";
    const tt = targetTime();
    const marks = TripLib.tripMarks(r); // 날짜 점은 그날 여는지만 본다. 고른 시각의 영업은 위 상태 줄에 있다.
    return `<span class="tdots">${marks.map((m) => `<i class="td ${m.kind}${m.u ? " u" : ""}" role="img" aria-label="${esc(m.name)}" title="${esc(m.name)}">${m.day}</i>`).join("")}<span class="tdkey" aria-hidden="true"><i class="open">영업</i>${marks.some((m) => m.u && m.kind === "open") ? '<i class="open u" title="평소엔 여는 날 · 연말 공지는 못 찾음">평소</i>' : ""}<i class="closed">휴무</i><i class="check">모름</i></span></span>`;
  }
  function factsHtml(r, withDots) {
    if (!window.TripLib) return "";
    const line = TripLib.factsLine(r);
    const tt = targetTime();
    const cue = TripLib.openingCue(r, (tt && tt.date) || jstNow().date, tt && tt.time ? toMin(tt.time) : null);
    return (line ? `<div class="facts">${esc(line)}</div>` : "") + (withDots === false ? "" : tripDots(r)) + (cue ? `<div class="arrive">${esc(cue)}</div>` : "");
  }
  function foodAlt(r) {
    if (reviewOf(r)) return r.dish || r.name_ko || "음식";
    const c = commonsOf(r);
    if (c && c.caption) return c.caption;
    return r.dish || r.category || r.name_ko || "대표 메뉴";
  }
  function thumbHtml(r) {
    const c = CAT[r.category] || CAT["기타"];
    const rev = reviewOf(r);
    const src = photoSrc(r);
    const alt = esc(foodAlt(r));
    const credit = rev ? mapsLink(rev) : commonsCredit(r);
    return `<div class="thumbfig"><div class="thumb${src ? " has-photo" : ""}" style="background:${c.color}22">${src ? `<img class="food" alt="${alt}" width="72" height="72" loading="lazy" decoding="async" data-src="${esc(src)}">` : ""}<span class="em" aria-hidden="true">${c.emoji}</span></div>${credit}</div>`;
  }
  // 화면에 들어온 썸네일만, 분당 20장까지. 서버 한도(24)보다 낮아서 첫 화면이 429로 비지 않는다.
  const photoPace = { t: 0, n: 0 };
  let thumbObserver = null;
  function takeThumbSlot() {
    const now = Date.now();
    if (now - photoPace.t > 60000) { photoPace.t = now; photoPace.n = 0; }
    if (photoPace.n >= 20) return false;
    photoPace.n += 1;
    return true;
  }
  function armThumbs(root) {
    if (!root) return;
    const imgs = [...root.querySelectorAll("img.food[data-src]")].filter((img) => !img.getAttribute("src"));
    if (!imgs.length) return;
    const give = (img) => {
      if (img.getAttribute("src")) return true;
      const local = (img.dataset.src || "").indexOf("data/review-photos/") >= 0;
      if (!local && !takeThumbSlot()) return false;
      img.src = img.dataset.src;
      return true;
    };
    if (!("IntersectionObserver" in window)) {
      imgs.forEach(give);
      return;
    }
    if (!thumbObserver) {
      thumbObserver = new IntersectionObserver((entries) => {
        let held = false;
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          if (give(en.target)) thumbObserver.unobserve(en.target);
          else held = true;
        });
        if (held) setTimeout(() => armThumbs(document.body), 4000);
      }, { rootMargin: "160px" });
    }
    imgs.forEach((img) => {
      const box = img.getBoundingClientRect();
      const shown = box.width > 0 && box.bottom > -160 && box.top < window.innerHeight + 160;
      if (shown) give(img);
      else thumbObserver.observe(img);
    });
  }
  function photoStrip(r) {
    const rev = reviewOf(r);
    if (!rev) return "";
    const alt = foodAlt(r);
    const n = rev.files.length;
    const imgs = rev.files.map((src, i) => `<button type="button" class="pshot" data-i="${i}" aria-label="${esc(alt)} ${i + 1}/${n}"><img class="food" alt="" width="72" height="54" loading="lazy" decoding="async" data-src="${esc(src)}"></button>`).join("");
    const kind = rev.lead === "exterior" ? `<span class="pkind">외관</span>` : "";
    return `<div class="pstrip">${imgs}${kind}${mapsLink(rev)}</div>`;
  }
  function photoBlock(r) {
    const strip = photoStrip(r);
    if (strip) return strip;
    const src = photoSrc(r);
    if (!src) return "";
    return `<div class="pphoto" data-credit="${esc(r.id)}"><img class="food" alt="${esc(foodAlt(r))}" loading="lazy" decoding="async" src="${esc(src)}">${commonsCredit(r)}</div>`;
  }
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (!img || img.tagName !== "IMG" || !img.classList || !img.classList.contains("food")) return;
    const box = img.parentElement;
    img.remove();
    if (box) {
      box.classList.remove("has-photo");
      box.querySelectorAll(".pattr").forEach((n) => n.remove());
    }
  }, true);

  // 작은 사진을 누르면 그 가게 것만 크게 본다. 뒤로 가기는 페이지를 나가지 않고 이 화면만 닫는다.
  let lbEl = null, lbRec = null, lbOn = false, lbPtr = null, lbDownEl = null, lbSwiped = false, lbClosing = false, mapLocked = [], mapBlocked = false, lbView = null, lbHold = false;
  function ensureLb() {
    if (lbEl) return lbEl;
    lbEl = document.createElement("div");
    lbEl.className = "lb";
    lbEl.hidden = true;
    lbEl.tabIndex = -1;
    lbEl.setAttribute("role", "dialog");
    lbEl.setAttribute("aria-modal", "true");
    lbEl.innerHTML = '<button type="button" class="lb-x" data-lb="x" aria-label="닫기">✕</button>'
      + '<button type="button" class="lb-nav prev" data-lb="prev" aria-label="이전 사진">‹</button>'
      + '<button type="button" class="lb-nav next" data-lb="next" aria-label="다음 사진">›</button>'
      + '<figure class="lb-fig"><img class="lb-img" alt=""></figure>'
      + '<div class="lb-bar"><span class="lb-count" aria-live="polite"></span><span class="lb-name"></span><a class="lb-src" target="_blank" rel="noopener">Google 지도</a></div>';
    document.body.appendChild(lbEl);
    lbEl.addEventListener("click", onLbClick);
    lbEl.addEventListener("pointerdown", onLbDown);
    lbEl.addEventListener("pointermove", onLbMove, { passive: false });
    lbEl.addEventListener("pointerup", onLbUp);
    lbEl.addEventListener("pointercancel", onLbUp);
    ["touchstart", "touchmove", "touchend", "touchcancel"].forEach((type) => {
      lbEl.addEventListener(type, onLbTouch, { passive: false });
    });
    lbEl.addEventListener("wheel", (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
    return lbEl;
  }
  function setBehind(on) {
    document.querySelectorAll("body > *").forEach((el) => {
      if (el === lbEl) return;
      if (on) el.setAttribute("inert", "");
      else el.removeAttribute("inert");
    });
  }
  const MAP_LOCKS = ["dragging", "touchZoom", "scrollWheelZoom", "doubleClickZoom", "boxZoom", "keyboard", "tapHold"];
  function stopMapGesture(e) {
    e.preventDefault();
    e.stopPropagation();
  }
  function bindMapBlock(on) {
    const el = map.getContainer();
    const opts = { capture: true, passive: false };
    ["pointerdown", "pointermove", "pointerup", "pointercancel", "mousedown", "mousemove", "mouseup", "touchstart", "touchmove", "touchend", "touchcancel", "wheel"].forEach((type) => {
      if (on) el.addEventListener(type, stopMapGesture, opts);
      else el.removeEventListener(type, stopMapGesture, opts);
    });
    mapBlocked = on;
  }
  // 끌기·확대는 끄고, 카드가 자리를 옮기려고 panBy 해도 중심을 붙잡아 둔다.
  function holdMapView() {
    if (!lbOn || !lbView || lbHold) return;
    const c = map.getCenter();
    if (Math.abs(c.lat - lbView.lat) < 1e-8 && Math.abs(c.lng - lbView.lng) < 1e-8 && map.getZoom() === lbView.zoom) return;
    lbHold = true;
    if (map.stop) map.stop();
    map.setView([lbView.lat, lbView.lng], lbView.zoom, { animate: false });
    lbHold = false;
  }
  function lockMap(on) {
    if (NOMAP) return;
    if (on) {
      const c = map.getCenter();
      lbView = { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
      mapLocked = MAP_LOCKS.filter((name) => map[name] && map[name].enabled && map[name].enabled());
      MAP_LOCKS.forEach((name) => { if (map[name] && map[name].disable) map[name].disable(); });
      if (!mapBlocked) bindMapBlock(true);
      map.on("move", holdMapView);
    } else {
      map.off("move", holdMapView);
      if (mapBlocked) bindMapBlock(false);
      mapLocked.forEach((name) => { if (map[name] && map[name].enable) map[name].enable(); });
      mapLocked = [];
      lbView = null;
    }
  }
  function renderLb() {
    const r = R.find((x) => x.id === lbRec.id);
    const rev = r && reviewOf(r);
    if (!rev) { finishCloseLightbox(); return; }
    const n = rev.files.length;
    lbRec.i = Math.max(0, Math.min(lbRec.i, n - 1));
    const img = lbEl.querySelector(".lb-img");
    const src = rev.files[lbRec.i];
    if (img.getAttribute("src") !== src) img.src = src;
    img.alt = foodAlt(r);
    lbEl.querySelector(".lb-count").textContent = (lbRec.i + 1) + "/" + n;
    lbEl.querySelector(".lb-name").textContent = r.name_ko || r.name_ja || "";
    lbEl.setAttribute("aria-label", (r.name_ko || "가게") + " 사진");
    const link = lbEl.querySelector(".lb-src");
    if (rev.maps) { link.href = rev.maps; link.hidden = false; }
    else link.hidden = true;
    lbEl.querySelector("[data-lb=prev]").disabled = lbRec.i <= 0;
    lbEl.querySelector("[data-lb=next]").disabled = lbRec.i >= n - 1;
    [rev.files[lbRec.i - 1], rev.files[lbRec.i + 1]].forEach((s) => {
      if (!s) return;
      const warm = new Image();
      warm.decoding = "async";
      warm.src = s;
    });
  }
  function openLightbox(r, index, opener, fromHist) {
    const rev = reviewOf(r);
    if (!rev) return;
    ensureLb();
    if (lbGhostEl) lbGhostEl.hidden = true;
    lbGhostLeft = 0;
    lbGhostRect = null;
    clearTimeout(lbGhostTimer);
    const was = lbOn;
    lbRec = { id: r.id, i: index | 0, focus: (opener && opener.focus) ? opener : document.activeElement };
    lbOn = true;
    renderLb();
    lbEl.hidden = false;
    document.documentElement.classList.add("lb-on");
    document.body.classList.add("lb-on");
    if (!was) { setBehind(true); lockMap(true); }
    lbEl.focus({ preventScroll: true });
    if (!fromHist && !(history.state && history.state.photo)) {
      const place = (history.state && history.state.place) || hashPlace() || null;
      history.pushState({ place, photo: r.id, photoIndex: lbRec.i }, "");
    }
  }
  function stepLightbox(d) {
    if (!lbOn || !lbRec) return;
    const r = R.find((x) => x.id === lbRec.id);
    const rev = r && reviewOf(r);
    if (!rev) return;
    const n = lbRec.i + d;
    if (n < 0 || n >= rev.files.length) return;
    lbRec.i = n;
    renderLb();
    if (history.state && history.state.photo === lbRec.id) {
      history.replaceState({ place: history.state.place || null, photo: lbRec.id, photoIndex: n }, "");
    }
  }
  // 닫은 뒤 약 350ms 동안, 닫기 버튼이 있던 자리의 탭은 뒤의 링크나 지도로 내려가지 않는다.
  // 이벤트 루프가 막힌 시간은 세지 않는다. 닫기 클릭이 늦어도 막이 먼저 걷히지 않게.
  const LB_GHOST_MS = 400;
  let lbGhostLeft = 0, lbGhostTickAt = 0, lbGhostRect = null, lbGhostEl = null, lbGhostTimer = 0, lbGhostPtrs = 0;
  function ghostPoint(e) {
    const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
    const x = t ? t.clientX : e.clientX;
    const y = t ? t.clientY : e.clientY;
    return Number.isFinite(x) && Number.isFinite(y) ? { x: x, y: y } : null;
  }
  function eatGhost(e) {
    if (lbOn || !lbGhostRect || lbGhostLeft <= 0) return;
    const p = ghostPoint(e);
    if (!p) return;
    const r = lbGhostRect;
    if (p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }
  function retireGhost() {
    lbGhostLeft = 0;
    lbGhostRect = null;
    clearTimeout(lbGhostTimer);
    if (!lbGhostEl || lbGhostPtrs) return;
    lbGhostEl.style.pointerEvents = "none";
    const el = lbGhostEl;
    requestAnimationFrame(() => { el.hidden = true; });
  }
  function ghostTick() {
    if (!lbGhostRect) return;
    const now = Date.now();
    const gap = now - lbGhostTickAt;
    lbGhostTickAt = now;
    if (gap > 0 && gap < 150) lbGhostLeft -= gap;
    if (lbGhostLeft <= 0) { retireGhost(); return; }
    lbGhostTimer = setTimeout(ghostTick, 40);
  }
  function armGhostShield() {
    const btn = lbEl && lbEl.querySelector(".lb-x");
    const b = btn && btn.getBoundingClientRect();
    if (!b || b.width < 1) return;
    const pad = 12;
    lbGhostRect = { left: b.left - pad, top: b.top - pad, right: b.right + pad, bottom: b.bottom + pad };
    lbGhostLeft = LB_GHOST_MS;
    lbGhostTickAt = Date.now();
    if (!lbGhostEl) {
      lbGhostEl = document.createElement("div");
      lbGhostEl.className = "lb-ghost";
      lbGhostEl.setAttribute("aria-hidden", "true");
      const stop = (e) => {
        if (e.type === "pointerdown" || e.type === "touchstart" || e.type === "mousedown") lbGhostPtrs++;
        if (e.type === "pointerup" || e.type === "pointercancel" || e.type === "touchend" || e.type === "touchcancel" || e.type === "mouseup") {
          lbGhostPtrs = Math.max(0, lbGhostPtrs - 1);
        }
        e.preventDefault();
        e.stopPropagation();
        if (lbGhostPtrs === 0 && lbGhostLeft <= 0) retireGhost();
      };
      ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "touchstart", "touchend", "touchcancel", "click", "dblclick"].forEach((type) => {
        lbGhostEl.addEventListener(type, stop, { passive: false });
      });
      document.body.appendChild(lbGhostEl);
    }
    const r = lbGhostRect;
    lbGhostEl.hidden = false;
    lbGhostEl.style.pointerEvents = "auto";
    lbGhostEl.style.left = r.left + "px";
    lbGhostEl.style.top = r.top + "px";
    lbGhostEl.style.width = (r.right - r.left) + "px";
    lbGhostEl.style.height = (r.bottom - r.top) + "px";
    clearTimeout(lbGhostTimer);
    lbGhostTimer = setTimeout(ghostTick, 40);
  }
  ["pointerdown", "pointerup", "pointercancel", "mousedown", "mouseup", "touchstart", "touchend", "click"].forEach((type) => {
    document.addEventListener(type, eatGhost, true);
  });
  function finishCloseLightbox() {
    if (!lbOn && (!lbEl || lbEl.hidden)) { lbClosing = false; return; }
    const focus = lbRec && lbRec.focus;
    armGhostShield();
    lbOn = false;
    lbClosing = false;
    lbRec = null;
    lbPtr = null;
    lbDownEl = null;
    lbSwiped = false;
    if (lbEl) lbEl.hidden = true;
    document.documentElement.classList.remove("lb-on");
    document.body.classList.remove("lb-on");
    setBehind(false);
    lockMap(false);
    const back = focus && focus.isConnected ? focus : document.querySelector(".leaflet-popup .pshot, #pcard:not([hidden]) .pshot");
    if (back && back.focus) back.focus({ preventScroll: true });
  }
  function requestCloseLightbox() {
    if (!lbOn || lbClosing) return;
    if (history.state && history.state.photo) {
      lbClosing = true;
      history.back();
      return;
    }
    finishCloseLightbox();
  }
  // 필터·도움말·내 동선 창: 뒤로 가기를 누르면 페이지를 떠나지 않고 창부터 닫힌다
  let sheetBack = false;
  function sheetShown() { if (PHONE && !(history.state && history.state.sheet)) history.pushState({ ...(history.state || {}), sheet: 1 }, "", location.href); }
  function openHelp() { $("helpDlg").showModal(); sheetShown(); }
  if ($("helpDlg")) $("helpDlg").addEventListener("close", () => sheetGone());
  function sheetGone() { if (history.state && history.state.sheet) { sheetBack = true; history.back(); } }
  function closeSheets() {
    let n = 0;
    document.querySelectorAll("dialog[open]").forEach((d) => { d.close(); n++; });
    if (document.body.classList.contains("fopen")) { openSheet(false); n++; }
    return n > 0;
  }
  function onHistPop() {
    if (sheetBack) { sheetBack = false; return; }
    const st = history.state;
    if (!lbOn && !(st && st.sheet) && closeSheets()) return;
    if (lbOn) {
      if (!lbClosing && st && st.photo && lbRec) {
        const r = R.find((x) => x.id === st.photo);
        if (r && reviewOf(r)) { lbRec.id = st.photo; lbRec.i = st.photoIndex || 0; renderLb(); return; }
      }
      finishCloseLightbox();
      return;
    }
    if (st && st.photo) {
      const r = R.find((x) => x.id === st.photo);
      if (r) { openLightbox(r, st.photoIndex || 0, null, true); return; }
    }
    showHashed(hashPlace());
  }
  function lbAt(e) {
    let el = null;
    if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || !lbEl.contains(el)) el = (lbDownEl && lbDownEl.isConnected) ? lbDownEl : e.target;
    return el;
  }
  function onLbClick(e) {
    // 포인터를 대화상자에 잡으면 click target 이 버튼이 아니라 배경이 된다. 좌표로 다시 찾는다.
    const hit = lbAt(e);
    lbDownEl = null;
    const control = hit && hit.closest && hit.closest("button, a");
    if (lbSwiped) {
      lbSwiped = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (control && lbEl.contains(control)) {
      if (control.tagName === "A") return;
      e.preventDefault();
      e.stopPropagation();
      if (control.disabled) return;
      if (control.dataset.lb === "x") requestCloseLightbox();
      else if (control.dataset.lb === "prev") stepLightbox(-1);
      else if (control.dataset.lb === "next") stepLightbox(1);
      return;
    }
    if (hit && hit.closest && hit.closest(".lb-img, .lb-bar")) return;
    if (hit === lbEl || (hit && hit.closest && hit.closest(".lb-fig"))) {
      e.preventDefault();
      e.stopPropagation();
      requestCloseLightbox();
    }
  }
  function onLbDown(e) {
    if (!lbOn || (e.pointerType === "mouse" && e.button !== 0) || lbPtr) return;
    e.stopPropagation();
    const control = e.target.closest && e.target.closest("button, a");
    lbDownEl = e.target;
    lbPtr = { id: e.pointerId, x: e.clientX, y: e.clientY, control: !!control };
    lbSwiped = false;
    // 버튼에서 캡처하면 클릭이 배경으로 들어가 화면이 닫힌다.
    if (!control) {
      try { lbEl.setPointerCapture(e.pointerId); } catch (err) { /* */ }
    }
  }
  function onLbMove(e) {
    if (!lbPtr || e.pointerId !== lbPtr.id) return;
    e.stopPropagation();
    if (e.cancelable) e.preventDefault();
    if (!Number.isFinite(e.clientX) || (e.clientX === 0 && e.clientY === 0)) return;
    lbPtr.lx = e.clientX;
    lbPtr.ly = e.clientY;
    if (Math.hypot(e.clientX - lbPtr.x, e.clientY - lbPtr.y) > 10) lbPtr.swipe = true;
  }
  function onLbUp(e) {
    if (!lbPtr || (e.pointerId != null && e.pointerId !== lbPtr.id)) return;
    e.stopPropagation();
    // 움직임을 막으면 브라우저가 pointercancel 을 0,0 으로 보낸다. 마지막 좌표로 판단한다.
    const x = e.type === "pointercancel" ? lbPtr.lx : e.clientX;
    const y = e.type === "pointercancel" ? lbPtr.ly : e.clientY;
    const dx = x - lbPtr.x, dy = y - lbPtr.y;
    const ptr = lbPtr;
    lbPtr = null;
    if (x == null || y == null) return;
    if (!ptr.swipe || !Number.isFinite(dx) || Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy)) return;
    lbSwiped = true;
    stepLightbox(dx < 0 ? 1 : -1);
  }
  function onLbTouch(e) {
    if (!lbOn) return;
    e.stopPropagation();
    // touchstart 를 막으면 ‹ › 탭의 click 이 사라진다. 움직이는 것만 막는다.
    if (e.type === "touchmove" && e.cancelable) e.preventDefault();
  }
  document.addEventListener("pointerdown", (e) => {
    const strip = e.target.closest && e.target.closest(".pstrip");
    if (strip) strip.dataset.sx = String(strip.scrollLeft);
  }, true);
  document.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest(".pshot");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const strip = btn.closest(".pstrip");
    if (strip && Math.abs(strip.scrollLeft - Number(strip.dataset.sx || strip.scrollLeft)) > 6) return;
    const host = btn.closest("#pcard, .item");
    const id = (host && host.dataset.id) || state.open;
    const r = R.find((x) => x.id === id);
    if (r) openLightbox(r, Number(btn.dataset.i) || 0, btn, false);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (!lbOn || !lbEl) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); requestCloseLightbox(); return; }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      stepLightbox(e.key === "ArrowRight" ? 1 : -1);
      return;
    }
    if (e.key !== "Tab") return;
    const nodes = [...lbEl.querySelectorAll("button, a[href]")].filter((n) => !n.disabled && !n.hidden && n.tabIndex !== -1);
    if (!nodes.length) { e.preventDefault(); return; }
    const first = nodes[0], last = nodes[nodes.length - 1], cur = document.activeElement;
    // 루트(tabIndex=-1)는 contains 가 참이라 밖으로 빠진다. 루트도 밖과 같이 본다.
    const inside = cur && cur !== lbEl && lbEl.contains(cur);
    if (e.shiftKey && (!inside || cur === first)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (!inside || cur === last)) { e.preventDefault(); first.focus(); }
  }, true);

  function popupHtml(r) {
    const c = CAT[r.category] || CAT["기타"];
    const menu = cardMenu(r);
    const head = `<div class="pphead"><h3>${c.emoji} ${esc(r.name_ko)}</h3>${tbScore(r)}</div>
      ${menu}
      <div class="ja">${esc(r.name_ja)}${r.name_en ? " · " + esc(r.name_en) : ""}</div>
      <div class="lvl" title="${esc((D.levelRule || {})[r.legend_level] || "")}">${"★".repeat(r.legend_level)} ${esc(D.levelLabel[r.legend_level])}${r.icon ? " · 🏯 지역 상징" : ""} · ${esc(r.category)} · ${esc(r.area)}</div>`;
    if (isMobile()) {
      const c2 = CAT[r.category] || CAT["기타"];
      const mhead = `<div class="pphead"><h3>${c2.emoji} ${esc(r.name_ko)}</h3>${tbScore(r)}</div>`;
      return `<div class="pp">${mhead}${menu}${photoBlock(r)}${factsHtml(r)}<div class="badges">${statusBadge(r)}${waitBadge(r)}</div>${pickBtns(r)}${onlineHtml(r)}${quickBtns(r)}
        <div class="hint">↓ 선정 이유·영업시간·전화·팁은 아래 목록에서</div></div>`;
    }
    return `<div class="pp">${head}${photoBlock(r)}${factsHtml(r)}${detailHtml(r)}</div>`;
  }

  // ------------------------------------------------------------------ filters
  // 검색 표기 흔들림 보정: 타코야끼/타코야키, 쿠시카쯔/쿠시카츠, 돈까스/돈카츠, 라면/라멘 …
  const ALIAS = [[/미[슐쉘][랭랑렝]/g, "미쉐린"], [/샤[부브]\s*샤[부브]|しゃぶしゃぶ/g, "샤브샤브"], [/카이센\s*동|가이센\s*동|해산물\s*덮밥|海鮮丼/g, "해산물덮밥"], [/규[까카가][스쓰]/g, "규카츠"], [/돈부리/g, "덮밥"], [/유니버셜/g, "유니버설"], [/흑문\s*시장|쿠로몬/g, "구로몬"], [/로컬/g, "현지인"], [/고[기깃]집/g, "야키니쿠"], [/케[익잌]/g, "케이크"], [/551\s*만두/g, "551"], [/동양정/g, "도요테이"], [/나포리탄|나폴리타|napolitan|ナポリタン|케[첩찹]\s*스파게티/gi, "나폴리탄"], [/선술집|술집|대중주점|居酒屋|大衆酒場|izakaya/gi, "이자카야"], [/立ち飲み|立呑み|스탠딩\s*바|서서\s*마시는/g, "다치노미"], [/오무라이스|오무라이수|オムライス/g, "오므라이스"],
    [/함바그|햄버그|함바구|햄버거\s*스테이크|ハンバーグ/g, "함박"], [/푸린|プリン/g, "푸딩"], [/타마고\s*산도|계란\s*샌드|에그\s*샌드|玉子サンド|たまごサンド/g, "타마고산도"],
    [/규카츠|규까츠|牛カツ/g, "규카츠"], [/ビーフカツ|비프카츠|비후카츠/g, "비프카츠"], [/텐동|天丼/g, "덴동"], [/가이세키|카이세끼/g, "카이세키"], [/오꼬노미|오꼬노미/g, "오코노미"], [/돈가스|돈까스/g, "돈카츠"], [/라면/g, "라멘"], [/[타다]코야[키끼]|たこ焼き?|タコ焼き?/g, "타코야키"], [/초밥/g, "스시"], [/우나기(?!다니)|장어덮밥/g, "장어"], [/고베규|소고기|쇠고기/g, "와규"]];
  const norm = (x) => {
    let t = String(x || "").toLowerCase();
    ALIAS.forEach(([re, to]) => { t = t.replace(re, to); });
    return t.replace(/끼/g, "키").replace(/꼬/g, "코").replace(/꾸/g, "쿠").replace(/까/g, "카").replace(/[쯔쓰]/g, "츠").replace(/찌/g, "치").replace(/따/g, "타").replace(/빠/g, "파").replace(/뽀/g, "포");
  };
  // '이자카야'로 찾을 때 술 마시기 좋은 곳(쿠시카츠·가성비 야키토리·오뎅·다치노미 등)도 함께 나오게
  const DRINKY = /오뎅|おでん|도테야키|다치노미|立ち飲み|사케|일본주|니혼슈|술안주|안주|酒|하이볼|생맥주/;
  const izakayaLike = (r) => r.category === "이자카야·다치노미" || r.category === "쿠시카츠"
    || (r.category === "야키토리·닭요리" && (r.price_level || 9) <= 3) || DRINKY.test([r.signature, r.why, r.tips].join(" "));
  // '튀김·돈카츠·규카츠'처럼 여러 종류를 한 칸에 넣은 분류는, 그 가게 글에 실제로 있는 단어만 검색에 넣는다.
  function categoryBits(r) {
    const parts = String(r.category || "").split(/[·・/]/).map((s) => s.trim()).filter(Boolean);
    if (parts.length <= 1) return r.category || "";
    const own = norm([r.dish, r.dish_ja, r.serves, r.signature, r.name_ko, r.name_ja].filter(Boolean).join(" "));
    return parts.filter((p) => own.includes(norm(p))).join(" ");
  }
  function textOf(r) {
    return [izakayaLike(r) ? "이자카야 술집" : "", (r.dishes || []).map((d) => d.name + " " + (d.ja || "")).join(" "), r.name_ko, r.name_ja, r.name_en, r.area, categoryBits(r), r.dish, r.dish_ja, r.serves, r.signature, r.why, r.station, (r.tags || []).join(" "), (r.awards || []).join(" "), r.booking_type, (r.booking_apps || []).map((b) => b.app).join(" "), (r.reasons || []).map((x) => x.type + " " + x.detail).join(" "), r.smoking ? (noSmoke(r) ? "금연" : "흡연") : ""]
      .join(" ");
  }
  const squash = (x) => norm(x).replace(/[\s·・()'’-]+/g, "");
  // 이름은 띄어쓰기 없이 쳐도 찾는다(551호라이)
  const TEXT = new Map(R.map((r) => [r.id, norm(textOf(r)) + " " + squash(r.name_ko) + " " + squash(r.name_ja)]));
  // 하나도 없을 때만: ㄱ/ㅋ, ㄷ/ㅌ, ㅂ/ㅍ, 후/푸처럼 흔히 다르게 적는 소리를 같게 보고 찾는다
  const L_SAME = [0, 0, 2, 3, 3, 5, 6, 7, 7, 9, 9, 11, 12, 12, 12, 0, 3, 7, 18], V_SAME = [0, 1, 0, 1, 4, 5, 4, 5, 8, 9, 10, 11, 8, 13, 14, 15, 16, 13, 18, 19, 20];
  const loose = (x) => squash(x).replace(/후/g, "푸").replace(/[가-힣]/g, (c) => {
    const n = c.charCodeAt(0) - 0xac00, l = L_SAME[Math.floor(n / 588)], v = V_SAME[Math.floor((n % 588) / 28)];
    return String.fromCharCode(0xac00 + l * 588 + v * 28 + (n % 28));
  });
  // 찾는 말 다듬기: "오사카에서 유명한 라멘" → 오사카 + 라멘. 도시 이름은 글이 아니라 가게가 있는 도시로 본다
  const FILLER = /^(근처|주변|맛집|맛집들|유명한|맛있는|제일|가장|진짜|추천|추천해|추천해줘|잘하는|가까운|좋은|괜찮은|식당|가게|먹을|만한|먹을만한|갈만한|가볼만한|곳|집|(신용)?카드(결제)?|비자|visa|마스터(카드)?|가능|가능한|결제|돼요|되는)$/;
  const FOOD_END = /^(.{2,}?)(라멘|우동|스시|소바|카레|오코노미야키|타코야키|돈카츠|규카츠|야키니쿠|이자카야|덮밥|카페|디저트|간식|교자|장어|맛집|점심|저녁)$/; // '이마이우동'처럼 붙여 쓴 말
  const CARD_Q = /(^|\s)(신용)?카드(\s|$|가능|결제|돼|되)/;
  // 말로 풀어 쓴 조건: '늦은 밤'은 심야영업, '비 오는 날'처럼 가게 글로 찾을 수 없는 말은 뺀다
  const PHRASE = [[/(점심|저녁)\s*(밥(?!집)|식사|특선|메뉴|시간|때)/g, " $1 "], [/늦은\s*저녁/g, " 저녁 "], [/런치/g, " 점심 "], [/디너/g, " 저녁 "], [/모밀/g, " 소바 "], [/라[먼맨](?![가-힣])/g, " 라멘 "], [/難波/g, " 난바 "], [/梅田/g, " 우메다 "], [/焼き?肉/g, " 야키니쿠 "], [/鰻(?!谷)|うなぎ/g, " 장어 "], [/(지금|현재)\s*(여는|영업\s*(중인|중)?|하는|문\s*연)|영업\s*중(인)?/g, " 지금영업 "], [/(조식|아침밥|아침\s*식사|브런치)/g, " 아침 "], [/(아침|점심|저녁|밤)(에|으로|까지)\s*(여는|하는|먹을|먹는)?/g, " $1 "], [/((늦은\s*밤|밤\s*늦게|새벽)까지)\s*(여는|하는|영업하는)/g, " 심야영업 "],[/(늦은\s*밤|밤\s*늦게(까지)?|한밤중?|심야(?!영업)|새벽|야식(?!당))(에|까지)?(\s*(여는|하는|먹는|영업하는))?/g, " 심야영업 "], [/(줄|대기|웨이팅)\s*(안\s*서는|안\s*서도|없는|없이|짧은|적은|안\s*기다리는)|안\s*기다리는/g, " 줄짧음 "], [/예약\s*(없이|안\s*해도|필요\s*없는|안\s*하는)(\s*(가는|갈|먹는|되는))?/g, " 예약없이 "], [/아침\s*일찍(\s*(여는|하는|문\s*여는))?|일찍\s*여는/g, " 아침 "], [/해장|뜨끈한|따끈한/g, " "], [/(혼자(서)?|혼밥)(\s*먹기)?/g, " 혼밥 "], [/군것질(거리)?|간식거리|주전부리/g, " 간식 "], [/(비|눈)\s*(오는|올)\s*(날|때)(에)?|추운\s*날(에)?|둘이(서)?|커플|부부|친구랑|여행|갈\s*만한|먹을\s*만한/g, " "]];
  function termsOf(q) {
    let q1 = String(q || "");
    PHRASE.forEach(([re, to]) => { q1 = q1.replace(re, to); });
    const raw = norm(q1.trim() ? q1 : q).split(/\s+/).map((t) => (NAMES.includes(t) ? t : t.replace(/^["'“”‘’(\[#]+|["'“”‘’)\],.!?~ㄱ-ㅣ]+$/g, ""))).filter(Boolean);
    const cut = raw.map((t) => { const m = t.match(/^(.{2,}?)(에서|에|의|근처|주변|맛집)$/); return m && !NAMES.includes(t) ? m[1] : t; }).filter((t) => !FILLER.test(t))
      .map((t) => { const m = t.match(/^(라멘|우동|스시|소바|카레|돈카츠|케이크|규카츠)집$/); return m ? m[1] : t; })
      .flatMap((t) => { const m = t.match(FOOD_END); return m && !REGION_OF[t] && !R.some((r) => TEXT.get(r.id).includes(t)) ? [m[1], m[2]].filter((x) => !FILLER.test(x)) : [t]; });
    return cut; // '근처 맛집'처럼 군더더기만 남으면 글자를 찾지 않고 그 자리의 목록을 그대로 보여 준다
  }
  const NAMES = R.map((r) => norm(r.name_ko + " " + r.name_ja)).join("\n");
  const REGION_OF = {};
  Object.entries(D.regions).forEach(([k, v]) => { REGION_OF[norm(v.ko)] = k; REGION_OF[k] = k; });
  Object.assign(REGION_OF, { 大阪: "osaka", 京都: "kyoto", 神戸: "kobe", 奈良: "nara" });
  const RELATED = { 규카츠: ["비프카츠"] };
  // 글에 그 말이 없어도 찾는 넓은 말: 간식은 간식집, 점심·저녁은 여행 날 가운데 그 시각에 여는 밥집
  const openAround = (m, any) => { const memo = new Map(); return (r) => {
    if (!memo.has(r.id)) memo.set(r.id, !!window.TripLib && (any || !TripLib.snackShop(r)) && TripLib.TRIP_DATES.some((d) => ((TripLib.dayStatus(r, d) || {}).spans || []).some(([a, b]) => toMin(a) <= m && (toMin(b) <= toMin(a) ? 1440 + toMin(b) : toMin(b)) > m)));
    return memo.get(r.id);
  }; };
  const CATS = { 디저트: ["화과자·디저트"], 카페: ["카페·킷사텐"], 커피: ["카페·킷사텐"], 빵: ["베이커리"], 중화: ["중화·교자"], 중국집: ["중화·교자"], 중식: ["중화·교자"], 경양식: ["경양식·오므라이스"], 양식: ["경양식·오므라이스"], 일식: ["일식·카이세키"], 호르몬: ["야키니쿠·호르몬"], 해산물: ["스시·해산물"] };
  const KIND = { ...Object.fromEntries(Object.entries(CATS).map(([w, cs]) => [w, (r) => cs.includes(r.category)])), 밥집: (r) => !!window.TripLib && !TripLib.snackShop(r), 심야영업: openAround(1410, true), 지금영업: (r) => ["open", "soon"].includes((openStatus(r) || {}).s), 간식: (r) => !!(window.TripLib && TripLib.snackShop && TripLib.snackShop(r)), 점심: openAround(750), 저녁: openAround(1110), 아침: openAround(525, true), 줄짧음: (r) => (r.wait || {}).level != null && r.wait.level <= 1 && walkInOk(r), 예약없이: walkInOk };
  const textHit = (r, t) => TEXT.get(r.id).includes(t) || (RELATED[t] || []).some((x) => TEXT.get(r.id).includes(x)) || (KIND[t] ? KIND[t](r) : false);
  // 찾는 말에 모두 맞는 가게인지 보는 함수. 도시로 거르면 한 곳도 없을 때만 글에서 찾는다
  const MEAL = { 점심: openAround(750, true), 저녁: openAround(1110, true) };
  const SWEET = /^(카페|커피|디저트|케이크|말차|푸딩|파르페|빙수|간식|빵|와플|크레페|팬케이크|핫케이크|도넛|아이스크림|타코야키)$/;
  function fitter(terms) {
    if (terms.some((t) => SWEET.test(t))) { const base = terms.filter((t) => !MEAL[t]), ms = terms.filter((t) => MEAL[t]); if (ms.length) { const f = fitter(base); return (r) => f(r) && ms.every((t) => MEAL[t](r) || TEXT.get(r.id).includes(t)); } }
    const strict = (r) => terms.every((t) => (REGION_OF[t] ? r.region === REGION_OF[t] : textHit(r, t)));
    return !terms.some((t) => REGION_OF[t]) || R.some(strict) ? strict : (r) => terms.every((t) => textHit(r, t));
  }
  let LOOSE = null, looseMemo = { q: null, v: null };
  function looseHits(q) {
    if (looseMemo.q === q) return looseMemo.v;
    let v = null;
    const terms = termsOf(q).map(loose).filter(Boolean);
    if (terms.join("").length >= 3) {
      if (!LOOSE) LOOSE = new Map(R.map((r) => [r.id, [r.name_ko, r.name_ja, r.area, r.category, r.dish].map(loose).join(" ")]));
      const ids = R.filter((r) => terms.every((t) => LOOSE.get(r.id).includes(t))).map((r) => r.id);
      if (ids.length) v = new Set(ids);
    }
    looseMemo = { q, v };
    return v;
  }

  // 🟢: 지금이면 '영업 중 + 주문 마감 전 + 예약 필수 아님', 다른 시각이면 '그 시각에 영업'
  function openOk(r) {
    const tt = targetTime();
    if (tt && tt.time) return openAt(r, tt.date, toMin(tt.time)) === true;
    if (tt) { const di = dayInfo(r, tt.date); return !!di && Array.isArray(di.ivs) && di.ivs.length > 0; }
    return ["open", "soon"].includes((openStatus(r) || {}).s) && r.reservation !== "필수";
  }
  // 지금(또는 고른 시각)에 갈 수 있는 정도: 0 바로 가능 · 1 나중에/예약제 · 2 오늘(그때) 안 됨
  function tierOf(r) {
    const tt = targetTime();
    if (tt) { const st = planStatus(r); return st && st.s === "open" ? (r.reservation === "필수" ? 1 : 0) : st && st.s === "off" ? 2 : 1; }
    const st = openStatus(r);
    if (!st) return 1;
    if (["off", "closed", "lo"].includes(st.s)) return 2;
    return ["open", "soon"].includes(st.s) && walkInOk(r) ? 0 : 1;
  }
  // '지금' 목록의 차례: 0 바로 먹을 수 있는 밥집 · 1 밥때의 카페·디저트 · 2 가도 주문이 끝나거나 일정에서 피하라고 한 집, 예약제, 나중에 여는 집 · 3 끝난 집
  function nowTier(r) {
    const t = tierOf(r);
    if (!window.TripLib || !TripLib.tooLate) return t;
    if (t) return t + 1;
    const n = jstNow(), tt = targetTime();
    if (tt && !tt.time) return 0;
    const setGone = (ds, m) => TripLib.setLate(r, ds, m); // 다 같이 시작하는 코스가 이미 시작했으면 뒤로
    if (tt) {
      const at = tt.date === n.date ? Math.max(toMin(tt.time), n.min) : toMin(tt.time);
      if (TripLib.tooLate(r, tt.date, at, 0) || setGone(tt.date, at) || TripLib.avoidWhy(TripLib.slotNear(tt.date, at), r.id)) return 2;
      return TripLib.mealHour(at, tt.date) && TripLib.snackShop(r) && !state.q && !state.cats.size ? 1 : 0;
    }
    if (TripLib.tooLate(r, n.date, n.min, state.me ? r._d : 0) || setGone(n.date, n.min)) return 2;
    if (TripLib.avoidWhy(TripLib.slotNear(n.date, n.min), r.id)) return 2;
    return TripLib.mealHour(n.min, n.date) && TripLib.snackShop(r) && !state.q && ![...state.cats].some((c) => TripLib.snackShop({ category: c })) ? 1 : 0;
  }
  // 바로 갈 수 있는 곳의 앞 12자리: 같은 종류(두부집·카레집…)가 셋째부터는 조금씩 밀려 여러 음식이 섞이게
  const kindOf = (r) => { const t = [r.name_ko, r.dish].join(" "); return /두부|유바|유도후/.test(t) || /두부/.test(r.category || "") ? "두부" : /카레/.test(t) ? "카레" : r.category || ""; };
  function spread(out, tier, pts, nearB) {
    let n = 0;
    while (n < out.length && !nearB(out[n]) && tier.get(out[n].id) === 0) n++;
    const pool = out.slice(0, n), seen = new Map(), top = [];
    while (pool.length && top.length < 12) {
      let bi = 0, bs = -Infinity;
      pool.forEach((r, i) => { const v = (pts.get(r.id) || 0) - 1.5 * Math.max(0, (seen.get(kindOf(r)) || 0) - 1); if (v > bs) { bs = v; bi = i; } });
      const [r] = pool.splice(bi, 1), k = kindOf(r);
      seen.set(k, (seen.get(k) || 0) + 1); top.push(r);
    }
    top.concat(pool).forEach((r, i) => { out[i] = r; });
  }
  const quality = (a, b) => b.legend_level - a.legend_level || (b.evidence || []).length - (a.evidence || []).length || (b.tabelog_score || 0) - (a.tabelog_score || 0);
  const DISH_GRADE = { A: 3, B: 2, C: 1 };
  function dishFor(r, terms) {
    return (r.dishes || []).find((d) => terms.some((t) => norm(d.name).includes(t) || t.includes(norm(d.name))));
  }
  function lineHas(r, t) {
    return norm([r.dish, r.dish_ja].filter(Boolean).join(" ")).includes(t);
  }
  // 보고 있는 날짜와 시각(고른 시각이 오늘이면 지금보다 이르지 않게)
  function viewTime() {
    const n = jstNow(), tt = targetTime();
    return tt && tt.time ? { date: tt.date, min: tt.date === n.date ? Math.max(toMin(tt.time), n.min) : toMin(tt.time) } : tt ? null : n;
  }
  const planPts = (p, v) => (!p ? 0 : p === "snack" && v.min != null && (TripLib.mealHour(v.min, v.date) || v.min >= 1260) ? 0 : 3); // 밥때에는 간식 후보를 앞세우지 않는다
  // 가까운 순위 점수 + 일정에 적어 둔 그 끼니 후보면 가점
  function nearPts(r, meters) {
    const v = viewTime() || targetTime() || jstNow();
    let p = TripLib.nearScore(r, meters, v.date) + (v.date === "2026-12-31" && TripLib.unsureOn(r, v.date) ? 0 : planPts(TripLib.plannedHere(r.id, v.date, v.min, meters), v)); // 12/31은 여는지 모르는 집을 일정 후보라고 앞세우지 않는다
    if (v.min != null && v.min < 660 && r.category === "이자카야·다치노미") p -= 4; // 아침에 24시간 술집이 위로 오지 않게
    if (v.date === "2026-12-31" && v.min != null && v.min < 810 && r.wait && r.wait.level === 3) p -= 3; // 13시에 짐을 찾는 날
    if (window.TripLib.gateNote(r).includes("표 필요")) p -= 3;
    if (v.date && TripLib.dayStatus(r, v.date).s === "w") p -= 4; // 연말에 쉰다고 적힌 집은 뒤로
    return p;
  }
  // 여행 중 아침(05:00~10:30)인데 목록은 점심 칸일 때: 아침집으로 한 번에 갈 수 있게
  function morningNow() {
    const n = jstNow(), m = mealNow();
    return !!m && m.meal === "lunch" && m.date === n.date && n.min >= 300 && n.min < 630;
  }
  // 덴포잔 점심 안내는 덴포잔에 있거나 아무것도 찾지 않을 때만
  function mealNoteNow() {
    const m = mealNow();
    if (!window.TripLib) return "";
    if (m && m.date === "2026-12-29" && (state.q || state.favOnly || morningNow() || (state.me && map.distance(state.me, [34.6548, 135.4295]) > 1200))) return "";
    return TripLib.dayNote(m) || "";
  }
  function planSpot() {
    const v = window.TripLib && TripLib.spotAt ? viewTime() : null, s = v && TripLib.spotAt(v.date, v.min);
    return s && !NOMAP && !state.me && state.sort === "level" && !state.areas.size && !state.tripDay && (state.region === "all" || state.region === s.region) ? s : null;
  }
  // 찾은 말과 가게의 관계: 2 이름이나 종류가 그 음식 · 1 대표 메뉴에 있음 · 0 글에만 나옴
  const KIND_TEXT = new Map();
  function kindRank(r, terms) {
    if (!KIND_TEXT.has(r.id)) KIND_TEXT.set(r.id, norm([r.name_ko, r.name_ja, categoryBits(r)].join(" ")));
    let v = 2;
    terms.forEach((t) => { if (!REGION_OF[t] && !KIND[t]) v = Math.min(v, KIND_TEXT.get(r.id).includes(t) ? 2 : lineHas(r, t) ? 1 : 0); });
    return v;
  }
  // 가게 이름이 아니라 '라멘'·'아침'처럼 넓은 말만 쳤는지
  const wideWord = (t) => !!KIND[t] || !!REGION_OF[t] || R.filter((r) => KIND_NAME.get(r.id).includes(t)).length >= 6;
  const KIND_NAME = new Map(R.map((r) => [r.id, norm([r.name_ko, r.name_ja, r.category].join(" "))]));
  const areaMemo = new Map();
  const AREA_OF = (t) => { if (!areaMemo.has(t)) areaMemo.set(t, t.length >= 2 && R.filter((r) => norm(r.area).includes(t)).length >= 5); return areaMemo.get(t); };
  function matchRank(r, terms) {
    const nm = norm(r.name_ko + " " + r.name_ja);
    const sg = norm([r.dish, r.dish_ja, r.serves, r.signature].filter(Boolean).join(" "));
    const blob = TEXT.get(r.id) || "";
    let score = 0;
    if (terms.length && [r.name_ko, r.name_ja].some((n) => n && squash(n) === squash(state.q))) score += 100; // 이름을 똑같이 쳤으면 맨 앞
    terms.forEach((t) => {
      if (REGION_OF[t]) return; // 도시 이름은 순위에 넣지 않는다
      if (AREA_OF(t)) { if (norm(r.area).includes(t)) score += 10; return; }
      if (nm.includes(t)) score += 10;
      else if (lineHas(r, t)) score += 8;
      else if (sg.includes(t)) score += 3;
      else if ((RELATED[t] || []).some((x) => lineHas(r, x))) score += 2;
      else if ((RELATED[t] || []).some((x) => blob.includes(x))) score += 1;
    });
    const dish = dishFor(r, terms);
    return score + (dish ? DISH_GRADE[dish.grade] : 0);
  }
  function filtered() {
    const terms = termsOf(state.q), cardQ = CARD_Q.test(state.q || "");
    tripClosedN = 0; tripMealN = 0;
    tripRad = state.tripDay && dayById(state.tripDay) ? computeTripRad(dayById(state.tripDay)) : null;
    // 1만엔 이하만 볼 때도 점심이 싼 집, 이름으로 찾은 집, 찜, 일정 후보는 남긴다
    const mealKind = (mealNow() || {}).meal;
    // '갈 만한 곳만' 볼 때는 일정에서 그 끼니에 피하라고 한 집을 뺀다(이름으로 찾거나 찜한 집은 까닭과 함께 보인다)
    const skip = state.openNow && state.when && !state.favOnly && !terms.length ? mealNow() : null;
    // '스시'·'라멘'처럼 이름에 흔한 음식 말이면 이름으로 찾은 게 아니다
    const foodWord = terms.length === 1 && R.filter((r) => norm([r.name_ko, r.name_ja].filter(Boolean).join(" ")).includes(terms[0])).length >= 6;
    const cheapOk = (r) => isCheap() && (!r.price_level || state.favOnly || (state.onlyIds && state.onlyIds.has(r.id)) || (window.TripLib && !TripLib.pricey(r, mealKind))
      || (terms.length && !foodWord && terms.every((t) => norm([r.name_ko, r.name_ja, r.name_en].filter(Boolean).join(" ")).includes(t))) || (terms.length && [r.name_ko, r.name_ja].some((n) => n && squash(n) === squash(state.q))));
    const fits = fitter(terms);
    const guess = terms.length && !R.some(fits) ? looseHits(state.q) : null; // 적힌 대로는 한 곳도 없을 때만 비슷한 소리로
    let out = R.filter((r) => r.id === state.linked || // 링크로 연 가게는 필터에 걸려도 보인다
      (state.region === "all" || r.region === state.region) &&
      (!state.areas.size || state.areas.has(r.area)) &&
      (!state.cats.size || state.cats.has(r.category)) &&
      (!state.level || r.legend_level >= state.level) &&
      (!state.prices.size || state.prices.has(r.price_level) || cheapOk(r)) &&
      (!state.books.size || state.books.has(r.booking_type || "미확인")) &&
      (!state.favOnly || fav.has(r.id)) &&
      (!state.onlyIds || state.onlyIds.has(r.id)) &&
      (!state.savory || !(window.TripLib && TripLib.sweetShop(r))) &&
      (!state.walkM || metersFrom(r) <= state.walkM) &&
      (!state.openNow || (state.onlyIds && state.onlyIds.has(r.id)) || openOk(r)) &&
      !(skip && window.TripLib && TripLib.avoidWhy(skip, r.id)) &&
      (!state.easyWait || easyWait(r)) &&
      (!state.noSmoke || noSmoke(r)) &&
      (!state.noCash || !cashOnly(r)) &&
      (!state.strong || (r.evidence || []).length >= 3) &&
      (!state.hideVisited || !vis.has(r.id)) &&
      (guess ? guess.has(r.id) : fits(r)) && !(cardQ && cashOnly(r)) &&
      (!state.tripDay || tripKeep(r))
    );
    const sorters = {
      tabelog: (a, b) => (b.tabelog_score || 0) - (a.tabelog_score || 0),
      google: (a, b) => (b.google_reviews || 0) - (a.google_reviews || 0),
      grating: (a, b) => (b.google_rating || 0) - (a.google_rating || 0) || (b.google_reviews || 0) - (a.google_reviews || 0),
      quiet: (a, b) => qOf(b).s - qOf(a).s || (b.tabelog_score || 0) - (a.tabelog_score || 0),
    };
    if (state.onlyIds && window.TripLib && TripLib.sagaLunchOrder) {
      const tt = targetTime();
      if (tt && tt.date === "2026-12-28" && tt.time && toMin(tt.time) < 16 * 60) {
        out.sort((a, b) => {
          const A = TripLib.sagaLunchOrder(a), B = TripLib.sagaLunchOrder(b);
          return A.tier - B.tier || A.tight - B.tight || A.book - B.book || A.walk - B.walk;
        });
        return out;
      }
    }
    if (state.walkM || state.onlyIds) {
      out.forEach((r) => { r._d = metersFrom(r); });
      const late = new Map(out.map((r) => { const t = nowTier(r); return [r.id, t >= 2 ? 2 : state.savory || !state.onlyIds ? t : 0]; })); // 밥때에는 디저트집을 밥집 뒤로
      const last = (targetTime() || jstNow()).date; // 12/31~1/3은 여는 근거가 있는 집을 먼저
      const shaky = new Map(out.map((r) => [r.id, last >= "2026-12-31" && window.TripLib && TripLib.unsureOn(r, last) ? 1 : 0]));
      // 찾는 말이 있으면 그 말에 맞는 집부터. 없으면 일정에 적어 둔 후보 → 점수(등급·근거·타베로그 − 거리·줄)
      const rel = new Map(out.map((r) => [r.id, terms.length ? matchRank(r, terms) : 0]));
      const pts = new Map(out.map((r) => [r.id, nearPts(r, r._d)]));
      out.sort((a, b) => late.get(a.id) - late.get(b.id) || rel.get(b.id) - rel.get(a.id) || shaky.get(a.id) - shaky.get(b.id) || (walkInOk(a) ? 0 : 1) - (walkInOk(b) ? 0 : 1) || pts.get(b.id) - pts.get(a.id) || a._d - b._d);
      return out;
    }
    const hotel = refHotelSort();
    if (hotel) { out.forEach((r) => { r._d = map.distance(hotel, [r.lat, r.lng]); }); out.sort((a, b) => a._d - b._d); return out; }
    if (state.me) out.forEach((r) => { r._d = map.distance(state.me, [r.lat, r.lng]); });
    if (sorters[state.sort]) {
      // 위치를 켰으면 걸어서 15분 안을 먼저 놓고 그 안에서 고른 순서로. 가까이에 한 곳도 없으면(집에서 볼 때) 순서만 따른다
      const by = sorters[state.sort], walkable = (r) => (state.me && r._d <= 1200 ? 0 : 1);
      out.sort((a, b) => walkable(a) - walkable(b) || by(a, b));
    } else if (state.me && state.sort === "dist") {
      out.sort((a, b) => a._d - b._d);
    } else if (state.me) {
      // 근처 추천: 걸어서 약 15분(1.2km) 안은 '지금 갈 수 있는 곳 → 좋은 곳' 순, 그 밖은 가까운 순
      const tier = new Map(out.map((r) => [r.id, nowTier(r)]));
      const nearB = (r) => (r._d <= 1200 ? 0 : 1);
      const pts = new Map(window.TripLib && TripLib.nearScore ? out.filter((r) => !nearB(r)).map((r) => [r.id, nearPts(r, r._d)]) : []);
      const kr = new Map(terms.length ? out.map((r) => [r.id, kindRank(r, terms)]) : []); // 음식 이름으로 찾으면 그 음식 전문점부터
      const kd = (a, b) => (kr.get(b.id) || 0) - (kr.get(a.id) || 0);
      const gone = new Map(out.map((r) => [r.id, wordTime() && tier.get(r.id) >= 3 ? 1 : 0])); // '야식'처럼 때를 쳤으면 그때 닫는 집은 뒤로
      out.sort((a, b) => gone.get(a.id) - gone.get(b.id) || nearB(a) - nearB(b) || (nearB(a) === 0 ? tier.get(a.id) - tier.get(b.id) || kd(a, b) || (pts.get(b.id) || 0) - (pts.get(a.id) || 0) || quality(a, b) : a._d - b._d));
      if (!terms.length && !state.cats.size) spread(out, tier, pts, nearB);
    } else if (state.tripDay) {
      // 동선 근처: 경유지 순서대로 묶고, 그 안에선 등급 → 근거 수 → 점수
      out.sort((a, b) => a._trip.i - b._trip.i || b.legend_level - a.legend_level
        || (b.evidence || []).length - (a.evidence || []).length || (b.tabelog_score || 0) - (a.tabelog_score || 0));
    } else {
      const order = Object.keys(D.regions);
      // 추천순: 오늘 아직 갈 수 있는 곳 먼저(오늘 휴무·영업 끝·주문 마감은 뒤로) → 지역 → 등급 → 근거 수 → 타베로그 점수
      const tier = new Map(out.map((r) => [r.id, nowTier(r)]));
      // 검색어가 있으면: 이름 > 대표 메뉴(그 메뉴의 명물 등급) > 설명 순으로 먼저
      const rel = new Map(out.map((r) => [r.id, terms.length ? matchRank(r, terms) : 0]));
      const ds = (targetTime() || jstNow()).date; // 12/31~1/3은 여는 근거가 있는 집을 먼저
      const unsure = new Map(out.map((r) => [r.id, ds >= "2026-12-31" && window.TripLib && TripLib.unsureOn(r, ds) ? 1 : 0]));
      // 위치를 켜지 않은 여행 날: 일정에서 그 시각에 있을 동네의 걸어서 15분 안을 먼저
      const spot = !terms.length && !state.favOnly ? planSpot() : null;
      const away = new Map(spot ? out.map((r) => [r.id, map.distance([spot.lat, spot.lng], [r.lat, r.lng])]) : []);
      const nearB = (r) => (spot && away.get(r.id) <= 1200 ? 0 : 1);
      const pts = new Map(spot ? out.filter((r) => !nearB(r)).map((r) => [r.id, nearPts(r, away.get(r.id))]) : []);
      const wide = terms.length && !state.favOnly && !terms.some((t) => REGION_OF[t]) && terms.every(wideWord) ? planSpot() : null; // 여행 중에 '라멘'·'아침'만 치면 일정에서 있을 동네와 그 도시부터
      if (wide) {
        out.forEach((r) => { r._w = map.distance([wide.lat, wide.lng], [r.lat, r.lng]); });
        const wb = new Map(out.map((r) => [r.id, r._w <= 1200 ? 0 : r.region === wide.region ? 1 : 2])), kr = new Map(out.map((r) => [r.id, kindRank(r, terms)]));
        const wp = new Map(out.filter((r) => !wb.get(r.id)).map((r) => [r.id, nearPts(r, r._w)]));
        out.sort((a, b) => (wordTime() ? (tier.get(a.id) >= 3) - (tier.get(b.id) >= 3) : 0) || wb.get(a.id) - wb.get(b.id) || tier.get(a.id) - tier.get(b.id) || kr.get(b.id) - kr.get(a.id) || (wb.get(a.id) ? 0 : (walkInOk(a) ? 0 : 1) - (walkInOk(b) ? 0 : 1) || wp.get(b.id) - wp.get(a.id)) || rel.get(b.id) - rel.get(a.id) || quality(a, b));
      } else if (spot) out.sort((a, b) => nearB(a) - nearB(b) || tier.get(a.id) - tier.get(b.id) || (nearB(a) ? 0 : (walkInOk(a) ? 0 : 1) - (walkInOk(b) ? 0 : 1) || pts.get(b.id) - pts.get(a.id)) || order.indexOf(a.region) - order.indexOf(b.region) || quality(a, b));
      else out.sort((a, b) => (wordTime() ? (tier.get(a.id) >= 3) - (tier.get(b.id) >= 3) : 0) || rel.get(b.id) - rel.get(a.id) || tier.get(a.id) - tier.get(b.id) || unsure.get(a.id) - unsure.get(b.id) || order.indexOf(a.region) - order.indexOf(b.region) || quality(a, b));
    }
    return out;
  }

  function chip(label, pressed, onClick, n) {
    const b = document.createElement("button");
    b.className = "chip";
    b.setAttribute("aria-pressed", String(pressed));
    b.innerHTML = esc(label) + (n != null ? `<span class="n">${n}</span>` : "");
    b.addEventListener("click", onClick);
    return b;
  }

  const allChip = (b) => { b.classList.add("all"); return b; }; // '전체' 칩: 눌려 있어도 필터가 아니므로 파란색 대신 테두리만

  // 지금 걸려 있는 필터 목록 (지도 위 표시·필터 더보기 개수용)
  function activeFilters() {
    const f = [];
    if (state.region !== "all") f.push(D.regions[state.region].ko);
    state.areas.forEach((a) => f.push(a));
    state.cats.forEach((c) => f.push(c));
    if (state.level) f.push(state.level === 3 ? "★★★" : "★★ 이상");
    if (state.prices.size) f.push(isCheap() ? "1만엔 이하" : [...state.prices].sort().map((x) => YEN[x]).join("·"));
    state.books.forEach((b) => f.push(BOOK_SHORT[b] || b));
    if (state.openNow) f.unshift(targetTime() ? targetTime().label + " 영업" : "지금 영업");
    else if (wordTime()) f.unshift(wordTime().label);
    else if (state.when && !state.tripDay && WHEN[state.when]) f.unshift(WHEN[state.when].label || WHEN[state.when][2]);
    if (state.strong) f.push("근거 3+");
    if (state.noSmoke) f.push("금연·분연");
    if (state.noCash) f.push("현금만 받는 집 빼기");
    if (state.easyWait) f.push("웨이팅 없이");
    if (state.favOnly) f.push("찜만");
    if (state.hideVisited) f.push("방문 숨김");
    if (pinLabel()) f.push(pinLabel());
    if (state.q) f.push(`"${state.q}"`);
    if (state.tripDay) { const d = dayById(state.tripDay); if (d) f.unshift(`🧳 ${dayLabel(d)} 동선${d.date && d.meal ? " · " + mealLabel(d.meal) : ""}`); }
    return f;
  }
  // 결과가 0일 때 하나씩 끌 수 있는 버튼
  function unblockBtns() {
    const B = [];
    const add = (k, label) => B.push(`<button type="button" class="chip" data-unblock="${k}">✕ ${esc(label)}</button>`);
    if (state.tripDay) add("tripDay", "동선");
    if (state.openNow) add("openNow", "지금 영업");
    if (state.easyWait) add("easyWait", "웨이팅 없이");
    if (state.noSmoke) add("noSmoke", "금연석");
    if (state.noCash) add("noCash", "현금만 받는 집 빼기");
    if (state.prices.size) add("prices", "가격");
    if (state.cats.size) add("cats", "음식 종류");
    if (state.books.size) add("books", "예약 방식");
    if (state.areas.size) add("areas", "세부 지역");
    if (state.region !== "all") add("region", D.regions[state.region].ko);
    if (state.q) add("q", `"${state.q}"`);
    if (state.favOnly) add("favOnly", "찜만");
    if (state.strong) add("strong", "근거 3개+");
    if (pinLabel()) add("pin", pinLabel());
    return B.join("") + '<button type="button" class="chip" data-unblock="all">모두 해제</button>';
  }
  function pinLabel() {
    if (state.onlyIds && state.onlyIds.size) return (state.pinName || "일정") + " " + state.onlyIds.size + "곳";
    if (state.savory && state.walkM) return (state.pinName || "일정 장소") + " " + (state.walkM / 1000).toFixed(1) + "km";
    return "";
  }
  function clearPin() {
    state.onlyIds = null;
    state.savory = false;
    state.walkM = 0;
    state.anchor = null;
    state.pinName = "";
  }
  function unblock(k) {
    if (k === "all") return clearFilters();
    if (["prices", "cats", "books", "areas"].includes(k)) state[k].clear();
    else if (k === "region") { state.region = "all"; state.areas.clear(); }
    else if (k === "q") { state.q = ""; $("q").value = ""; }
    else if (k === "tripDay") state.tripDay = null;
    else if (k === "pin") clearPin();
    else state[k] = false;
    update();
  }
  let relaxed = null; // 찾느라 잠깐 풀어 둔 조건
  const MINE = ["easyWait", "noSmoke", "noCash", "strong", "level", "favOnly", "hideVisited"], SETS = ["prices", "cats", "books"];
  const snap = () => ({ ...state, me: !!state.me, prices: [...state.prices], areas: [...state.areas], cats: [...state.cats], books: [...state.books] });
  // 풀어 둔 뒤에 직접 바꾼 것은 지금 값, 나머지는 풀기 전 값
  function mineNow() {
    const now = snap(); if (!relaxed) return now;
    const base = relaxed.after || relaxed, out = { ...now };
    [...MINE, ...SETS].forEach((k) => { if (String(now[k]) === String(base[k])) out[k] = relaxed[k]; });
    out.moved = ["region", "areas", "when", "openNow", "tripDay", "me"].some((k) => String(now[k] || "") !== String(base[k] || "")); // 찾는 동안 지역·언제·📍를 골랐는지
    return out;
  }
  function clearFilters(still, quiet) {
    relaxed = null;
    Object.assign(state, { q: "", region: "all", level: 0, favOnly: false, hideVisited: false, openNow: false, easyWait: false, noSmoke: false, noCash: false, strong: false, tripDay: null, onlyIds: null, savory: false, walkM: 0, anchor: null, pinName: "" });
    state.cats.clear(); state.prices.clear(); state.books.clear(); state.areas.clear(); $("q").value = "";
    if (quiet) return; if (still) update(); else update(true); // still: 바로 뒤에 지도를 옮길 때. 전체 보기 애니메이션이 늦게 덮어쓰면 엉뚱한 곳을 보여 준다
  }
  function syncFilterCtl() {
    const box = document.querySelector(".fctl");
    if (!box) return;
    const f = activeFilters();
    box.hidden = !f.length;
    // 연말에는 평소 시간만 아는 집이 섞이니, 그날 여는 것이 확인된 곳을 따로 센다
    const yd = state.openNow && window.TripLib && TripLib.unsureOn ? viewTime().date : "", sure = yd >= "2026-12-29" && yd <= "2027-01-03" ? current.filter((r) => !TripLib.unsureOn(r, yd)).length : -1;
    if (f.length) box.querySelector(".fctl-t").innerHTML = `<b>${esc(f[0])}</b> · ${current.length}곳${sure >= 0 && sure < current.length ? `(확인된 곳 ${sure})` : ""} <span>${esc(f.slice(1).join(", "))}</span>`;
  }

  let renderChips = function () {
    const rc = $("regionChips"); rc.innerHTML = "";
    rc.append(allChip(chip("전체", state.region === "all", () => { state.region = "all"; state.areas.clear(); update(true); }, R.length)));
    if (pinLabel()) rc.append(chip(pinLabel(), true, () => { clearPin(); update(true); }));
    Object.entries(D.regions).forEach(([k, v]) => {
      const n = R.filter((r) => r.region === k).length;
      if (n) rc.append(chip(v.ko, state.region === k, () => { state.region = k; state.areas.clear(); update(true); }, n));
    });
    const rend = document.createElement("span");
    rend.className = "foodend";
    rend.setAttribute("aria-hidden", "true");
    rc.append(rend);
    if (!rc.dataset.bound) {
      rc.dataset.bound = "1";
      rc.addEventListener("scroll", () => syncFoodEdge(rc), { passive: true });
    }
    requestAnimationFrame(() => syncFoodEdge(rc));

    const ac = $("areaChips"); ac.innerHTML = "";
    ac.hidden = state.region === "all";
    if (state.region !== "all") {
      const areaCount = {};
      R.filter((r) => r.region === state.region).forEach((r) => { areaCount[r.area] = (areaCount[r.area] || 0) + 1; });
      ac.append(allChip(chip("📍 전체 지역", !state.areas.size, () => { state.areas.clear(); update(true); })));
      const ents = Object.entries(areaCount).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"));
      const singles = ents.length > 12 ? ents.filter(([, n]) => n === 1).map(([a]) => a) : [];
      ents.filter(([a]) => !singles.includes(a)).forEach(([a, n]) =>
        ac.append(chip(a, state.areas.has(a), () => {
          state.areas.has(a) ? state.areas.delete(a) : state.areas.add(a);
          update(true);
        }, n)));
      if (singles.length >= 2) {
        const on = singles.every((a) => state.areas.has(a));
        const b = chip("그 외 지역", on, () => { singles.forEach((a) => (on ? state.areas.delete(a) : state.areas.add(a))); update(true); }, singles.length);
        b.title = singles.join(", ");
        ac.append(b);
      }
    }

    const cc = $("catChips"); cc.innerHTML = "";
    const base = R.filter((r) => (state.region === "all" || r.region === state.region) && (!state.areas.size || state.areas.has(r.area)));
    cc.append(allChip(chip("전체 종류", !state.cats.size, () => { state.cats.clear(); update(); })));
    D.categories.forEach((c) => {
      const n = base.filter((r) => r.category === c.name).length;
      if (!n) return;
      cc.append(chip(`${c.emoji} ${c.name}`, state.cats.has(c.name), () => {
        state.cats.has(c.name) ? state.cats.delete(c.name) : state.cats.add(c.name);
        update();
      }, n));
    });
    const fb = $("foodbar");
    if (fb) {
      fb.hidden = false;
      fb.innerHTML = "";
      D.categories.forEach((c) => {
        const n = base.filter((r) => r.category === c.name).length;
        if (!n) return;
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = `${c.emoji} ${c.name.split("·")[0]}`;
        b.setAttribute("aria-pressed", String(state.cats.has(c.name)));
        b.title = `${c.name} ${n}`;
        b.addEventListener("click", () => {
          state.cats.has(c.name) ? state.cats.delete(c.name) : state.cats.add(c.name);
          update(false);
          if (NOMAP || !current.length) return;
          const seen = current.some((r) => map.getBounds().pad(-0.05).contains([r.lat, r.lng]));
          if (seen) return;
          const center = map.getCenter();
          let best = current[0], dist = Infinity;
          current.forEach((r) => {
            const d = center.distanceTo(L.latLng(r.lat, r.lng));
            if (d < dist) { dist = d; best = r; }
          });
          map.setView([best.lat, best.lng], Math.max(map.getZoom(), 17), { animate: true });
        });
        fb.append(b);
      });
      const end = document.createElement("span");
      end.className = "foodend";
      end.setAttribute("aria-hidden", "true");
      fb.append(end);
      if (!fb.dataset.bound) {
        fb.dataset.bound = "1";
        fb.addEventListener("scroll", () => syncFoodEdge(fb), { passive: true });
      }
      requestAnimationFrame(() => syncFoodEdge(fb));
    }

    const bc = $("bookChips"); bc.innerHTML = "";
    bc.append(allChip(chip("예약 전체", !state.books.size, () => { state.books.clear(); update(); })));
    [...(D.bookingTypes || []), { name: "미확인", emoji: "❔" }].forEach((b) => {
      const n = base.filter((r) => (r.booking_type || "미확인") === b.name).length;
      if (!n) return;
      bc.append(chip(`${b.emoji} ${BOOK_SHORT[b.name] || b.name}`, state.books.has(b.name), () => {
        state.books.has(b.name) ? state.books.delete(b.name) : state.books.add(b.name);
        update();
      }, n));
    });

    const lc = $("levelChips"); lc.innerHTML = "";
    [[0, "모든 등급"], [3, "★★★ 3.8+·수상"], [2, "★★ 이상"]].forEach(([v, label]) =>
      lc.append((v ? (x) => x : allChip)(chip(label, state.level === v, () => { state.level = v; update(); }))));

    const pc = $("priceChips"); pc.innerHTML = "";
    const cheapNow = state.prices.size === 3 && !state.prices.has(4); // ~1만엔 상태에서는 셋이 한꺼번에 켜져 있다. 하나를 누르면 그것만 고른다
    [1, 2, 3, 4].forEach((p) => pc.append(chip(`${YEN[p]} ${String(D.priceLabel[p] || "").replace(/,(\d{3})/g, "$1").replace("10000엔+", "1만엔+").replace("10000", "1만")}`, !cheapNow && state.prices.has(p), () => {
      if (cheapNow) { state.prices.clear(); state.prices.add(p); update(); return; }
      state.prices.has(p) ? state.prices.delete(p) : state.prices.add(p);
      update();
    })));

    $("favOnly").setAttribute("aria-pressed", String(state.favOnly));
    $("openNow").setAttribute("aria-pressed", String(state.openNow));
    $("easyWait").setAttribute("aria-pressed", String(state.easyWait));
    $("noSmoke").setAttribute("aria-pressed", String(state.noSmoke));
    if ($("noCash")) $("noCash").setAttribute("aria-pressed", String(state.noCash));
    const tdr = $("tripDays");
    if (tdr) {
      const ds = trip.days.filter((d) => d.stops.length);
      tdr.hidden = !ds.length;
      tdr.innerHTML = "";
      ds.forEach((d) => tdr.append(chip(`${dayLabel(d)}`, state.tripDay === d.id, () => {
        state.tripDay = state.tripDay === d.id ? null : d.id;
        update(); if (state.tripDay) { fitTrip(); toast(`${dayLabel(d)} 동선 근처 ${current.length}곳`); }
      })));
    }
    if ($("tripBtn")) {
      const td = state.tripDay && dayById(state.tripDay);
      $("tripBtn").setAttribute("aria-pressed", String(!!td));
      $("tripBtn").textContent = td ? `🧳 ${dayLabel(td)} 동선` : "🧳 내 동선";
    }
    if ($("cheap")) $("cheap").setAttribute("aria-pressed", String(isCheap()));
    if ($("openNow")) { const tt = targetTime(); $("openNow").textContent = tt ? `🟢 ${tt.label} 영업` : "🟢 지금 영업"; }
    if ($("when")) $("when").value = state.when || "";
    $("strong").setAttribute("aria-pressed", String(state.strong));
    $("favRoute").hidden = !fav.size;
    $("favShare").hidden = !fav.size;
    $("hideVisited").setAttribute("aria-pressed", String(state.hideVisited));
    $("locate").setAttribute("aria-pressed", String(!!state.me));
  }

  function fmtDist(m) { return m < 1000 ? Math.round(m) + "m" : (m / 1000).toFixed(m < 10000 ? 1 : 0) + "km"; }
  // 도보 80m/분 (일본 부동산 표기 기준)
  // 직선거리 × 1.25(길 돌아가는 몫) ÷ 분당 80m → '약 N분'
  const walk = (m) => (m <= 2500 ? `🚶 약 ${Math.max(1, Math.round((m * 1.25) / 80))}분 · ${fmtDist(m)}` : `🚃 ${fmtDist(m)}`);

  function anchorLL() {
    if (state.me) return { lat: state.me.lat, lng: state.me.lng };
    if (state.anchor) return state.anchor;
    return null;
  }
  function metersFrom(r) {
    const o = anchorLL();
    if (!o || r.lat == null || !window.TripLib) return Infinity;
    return TripLib.dist(o, r);
  }
  function sagaRow(r) {
    const tt = targetTime();
    if (!state.onlyIds || !window.TripLib || !TripLib.sagaNote || !tt || tt.date !== "2026-12-28") return "";
    const note = TripLib.sagaNote(r);
    return note ? `<div class="tripd">${esc(note)}</div>` : "";
  }
  // 지도에 가게가 하나도 없으면(새벽에 '영업 중'만 볼 때 등) 이유와 다음에 누를 것을 알려 준다
  function mapEmpty(rs) {
    if (NOMAP || listOnly()) return;
    let box = $("mapEmpty");
    const card = $("pcard"), b = map.getBounds();
    const none = curMode() !== "list" && !(card && !card.hidden) && !rs.some((r) => b.contains([r.lat, r.lng]));
    if (!none) { if (box) box.hidden = true; return; }
    if (!box) {
      box = document.createElement("div");
      box.id = "mapEmpty"; box.setAttribute("role", "status");
      map.getContainer().parentElement.appendChild(box);
      box.addEventListener("click", (e) => {
        const t = e.target.closest("[data-me]");
        if (!t) return;
        if (t.dataset.me === "open") { unblock("openNow"); return; }
        if (t.dataset.me === "now") { const c = map.getCenter(), z = map.getZoom(); $("when").value = ""; $("when").dispatchEvent(new Event("change")); map.setView(c, z, { animate: false }); return; }
        if (t.dataset.me === "clear") { clearFilters(); return; }
        map.fitBounds(L.latLngBounds(current.map((r) => [r.lat, r.lng])).pad(0.2), { maxZoom: 16, animate: false });
      });
    }
    const tt = state.openNow && state.when && !state.tripDay && $("when") ? targetTime() : null; // 다른 끼니 기준으로 비었으면 '지금'으로 바꾸는 길을 준다
    const why = state.openNow ? (tt ? `${esc(tt.label)}에 여는 곳이` : state.when ? "그 시각에 여는 곳이" : "지금 여는 곳이") : activeFilters().length ? "조건에 맞는 곳이" : "맛집이";
    box.innerHTML = `<span>이 화면에는 ${why} 없어요</span>${rs.length ? `<button type="button" data-me="fit">${state.openNow ? "여는 " : ""}${rs.length}곳 보기</button>` : ""}${tt ? '<button type="button" data-me="now">지금 여는 곳</button>' : state.openNow ? '<button type="button" data-me="open">닫은 곳도 보기</button>' : !rs.length ? '<button type="button" data-me="clear">필터 해제</button>' : ""}`;
    box.hidden = false;
  }
  let lastDrawn = {}, drawMore = null, dragged = false;
  map.on("dragstart", () => { dragged = true; });
  const FIRST_DRAW = 60;
  function renderList(rs) {
    const ol = $("list"), all = rs;
    let outN = 0;
    clearTimeout(drawMore); // 앞서 그리던 긴 목록이 새 결과 밑에 붙지 않게
    mapEmpty(rs);
    if (state.inView && !listOnly()) {
      const b = map.getBounds();
      const keepNear = state.me && (follow || b.contains(state.me)); // 내 위치가 화면에 있으면 걸어서 15분 안은 화면 밖이어도 빼지 않는다. 다른 동네로 지도를 옮기면 그 화면만
      rs = rs.filter((r) => b.contains([r.lat, r.lng]) || (keepNear && r._d != null && r._d <= 1200));
      if (rs.length < 3 && all.length > rs.length && state.openNow && !dragged && !state.me) { // 밤늦게는 첫 화면 안에 문 연 집이 한둘뿐이다 → 화면 밖이라도 가까운 집부터 더 보여준다. 지도를 직접 옮긴 뒤에는 그 화면만
        const c = b.getCenter(), inside = new Set(rs), far = all.filter((r) => !inside.has(r)).map((r) => [map.distance(c, [r.lat, r.lng]), r]).filter((x) => x[0] <= 5000).sort((x, y) => x[0] - y[0]).slice(0, 20).map((x) => x[1]);
        outN = far.length; rs = rs.concat(far);
      }
    }
    const nearN = state.me ? rs.filter((r) => r._d != null && r._d <= 1200).length : null;
    const qNorm = norm(state.q || "");
    const gyuNote = qNorm.includes("규카츠") && !rs.some((r) => lineHas(r, "규카츠"));
    lastDrawn = { rs: all, full: listOnly(), open: state.open, t: Date.now() };
    $("count").innerHTML = esc(nearN && nearN === rs.length ? `15분 안 ${nearN}곳` : state.inView && !listOnly() ? `화면 안 ${rs.length - outN}곳${outN ? ` · 근처 ${outN}곳` : ""}` : nearN ? PHONE ? `15분 안 ${nearN}곳` : `15분 안 ${nearN}곳 · 모두 ${rs.length}곳` : `${rs.length}곳`)
      + (fav.size ? ` · <button type="button" class="favlink${state.favOnly ? " on" : ""}" data-act="favonly">♥ 찜 ${fav.size}${state.favOnly ? " ✓" : ""}</button>` : "")
      + (vis.size ? ` · 가봄 ${vis.size}` : "")
      + (state.when && mealNow() && activeFilters().length && !state.favOnly && !state.q ? `<span class="mealwhy${morningNow() ? " morn" : ""}"> · ${esc(mealNow().label)}에 갈 만한 곳만 ${morningNow() ? '<button type="button" class="favlink" data-act="morning">🍳 아침집</button> ' : ""}<button type="button" class="favlink" data-act="allplaces">전체 보기</button></span>` : "");
    if (!rs.length) {
      const q = state.q ? state.q + (state.region !== "all" ? " " + D.regions[state.region].ko : "") : "";
      const gyuEmpty = "";
      const mealNote = mealNoteNow();
      ol.innerHTML = (mealNote ? `<li class="empty note">${esc(mealNote)}</li>` : "") + '<li class="empty">' + gyuEmpty + '조건에 맞는 곳이 없어요.' + (state.q
        ? `<br>이 DB에 없는 가게일 수 있어요 (타베로그 기준 미달·폐점·소개제 등은 뺐어요).<br><a class="cta nav" style="display:inline-block;margin-top:10px" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}" target="_blank" rel="noopener">🔎 구글맵에서 "${esc(state.q)}" 찾기</a>`
        : "") + (activeFilters().length ? `<div class="unblock"><span>이 조건을 빼 보세요:</span>${unblockBtns()}</div>` : "") + "</li>";
      return;
    }
    const favHead = state.favOnly && fav.size ? `<li class="favbar"><b>♥ 찜한 곳 ${rs.length}곳</b><button type="button" data-favbar="route">🗺 경로</button><button type="button" data-favbar="share">📤 일행에게 보내기</button><button type="button" data-favbar="off">✕</button></li>` : "";
    const grp = tripGrouped(), gcount = {};
    if (grp) rs.forEach((r) => { gcount[r._trip.i] = (gcount[r._trip.i] || 0) + 1; });
    const gday = grp && dayById(state.tripDay);
    const gpts = gday ? tripPoints(gday) : [];
    let gNext = 0;
    // 경유지별 '조건 없이' 근처 가게 수 (빈 묶음이 반경 때문인지, 필터 때문인지 알려 주려고)
    const raw = {};
    if (gday) R.forEach((r) => {
      let best = null;
      gpts.forEach((p) => { const d = dm(r, p); if (d <= ((tripRad && tripRad.get(p.i)) || trip.radius) && (!best || d < best.d)) best = { d, i: p.i }; });
      if (best) raw[best.i] = (raw[best.i] || 0) + 1;
    });
    const rad = trip.radius < 1000 ? trip.radius + "m" : trip.radius / 1000 + "km";
    const widened = (pt) => tripRad && tripRad.get(pt.i) > trip.radius;
    const gHead = (pt) => `<li class="grp">${pt.hotel ? "🏨" : `<span class="stop-no">${pt.i + 1}</span>`} ${esc(pt.n)} 근처 <small>${gcount[pt.i] ? gcount[pt.i] + "곳" + (widened(pt) ? " · 가게가 적어 1.2km까지 넓혔어요" : "")
      : raw[pt.i] ? `${raw[pt.i]}곳 있지만 지금 조건(식사 시간·그날 휴무·필터)에 안 맞아요` : `${rad} 안엔 없어요`}</small>${gcount[pt.i] ? "" : `<button type="button" class="grp-act" data-act="tripdlg">${raw[pt.i] ? "조건 보기" : "반경 넓히기"}</button>`}</li>`;
    // 아직 안 나온 경유지(맛집 0곳 포함) 머리글을 순서대로
    const headsUntil = (i) => { let h = ""; while (gNext < gpts.length && gpts[gNext].i <= i) { h += gHead(gpts[gNext]); gNext++; } return h; };
    const gyuHead = gyuNote ? `<li class="empty note">이 조건에는 규카츠 전문점이 없고, 비프카츠가 있는 곳만 있어요.</li>` : "";
    const mealNote = mealNoteNow();
    const noteHead = mealNote ? `<li class="empty note">${esc(mealNote)}</li>` : "";
    const itemHtml = (r) => {
      const head = grp ? headsUntil(r._trip.i) : "";
      return head + `<li class="item${vis.has(r.id) ? " visited" : ""}${state.open === r.id ? " open" : ""}" data-id="${r.id}">
        ${thumbHtml(r)}
        <div>
          <div class="t"><button type="button" class="nmb" aria-expanded="${state.open === r.id}">${esc(r.name_ko)}</button><span class="lv" title="${esc((D.levelRule || {})[r.legend_level] || "")}">${"★".repeat(r.legend_level)}</span>${r.icon ? `<span class="icn" title="점수 기준 밖이지만 꼭 가볼 만한 원조·명물">🏯</span>` : ""}${(r.evidence || []).length ? `<span class="evc" title="서로 다른 근거 ${r.evidence.length}개: ${esc(r.evidence.join(", "))}">근거 ${r.evidence.length}</span>` : ""}</div>
          ${tripDots(r)}
          <div class="meta">${esc(D.regions[r.region].ko)} ${esc(r.area)} · ${esc(r.category)} · <span class="nw">${YEN[r.price_level] || ""}</span>${noSmoke(r) ? ` · <span class="nw" title="${esc(smokeLabel[r.smoking])}">${r.smoking === "분연" ? "🚪 분연" : "🚭"}</span>` : ""}</div>
          ${state.tripDay && r._trip ? `<div class="tripd">📍 ${esc(r._trip.n)}에서 ${walk(r._trip.d)}</div>` : ""}
          ${sagaRow(r)}
          ${foodText(r)}
          ${shortState(r)}
          ${avoidHtml(r)}
          ${factsHtml(r, false)}
        </div>
        <div class="side">
          ${tbScore(r, true)}
          ${gmapBtn(r, "mini-g", "구글맵")}
          <button class="iconbtn ${fav.has(r.id) ? "on" : ""}" data-act="fav" data-id="${r.id}" aria-label="찜">${fav.has(r.id) ? "♥" : "♡"}</button>
          ${(state.me || refHotelSort()) && r._d != null ? `<span class="dist"><small>${refHotelSort() ? "숙소에서" : watchId === null && refName ? esc(refShort(refName)) + "에서" : "내 위치에서"}</small>${walk(r._d)}</span>` : ""}
        </div>
        <div class="badges">${cardBadges(r)}</div>
        ${state.open === r.id ? `<div class="more pp">${photoBlock(r)}${detailHtml(r)}</div>` : ""}
      </li>`;
    };
    // 긴 목록은 앞쪽부터 그리고 나머지는 잠깐 뒤에 붙인다(폰에서 목록 전환이 늦지 않게)
    const head = Math.max(FIRST_DRAW, rs.findIndex((r) => r.id === state.open) + 1);
    ol.innerHTML = favHead + noteHead + gyuHead + rs.slice(0, head).map(itemHtml).join("") + (rs.length <= head && grp ? headsUntil(1e9) : "");
    clearTimeout(drawMore);
    if (rs.length > head) {
      let i = head;
      const step = () => {
        const part = rs.slice(i, i + FIRST_DRAW); i += FIRST_DRAW;
        ol.insertAdjacentHTML("beforeend", part.map(itemHtml).join("") + (i >= rs.length && grp ? headsUntil(1e9) : ""));
        if (i < rs.length) drawMore = setTimeout(step, 60); else armThumbs(ol);
      };
      drawMore = setTimeout(step, 60);
    }
    if (placesPhotoHere() && state.open) {
      const open = R.find((x) => x.id === state.open);
      attachCredit(open, ol.querySelector(".more .pphoto"));
    }
    armThumbs(ol);
    syncMealCompact();
  }

  const FLT_LS = "matzip:filters";
  let restoring = true;
  function saveFilters() {
    if (restoring || link) return; // 일정에서 온 링크가 건 필터는 다음에 열 때까지 남기지 않는다
    const m = mineNow();
    try {
      localStorage.setItem(FLT_LS, JSON.stringify({ t: Date.now(), region: state.region, areas: [...state.areas], cats: m.cats, prices: m.prices, books: m.books,
        level: m.level, openNow: state.openNow, easyWait: m.easyWait, noSmoke: m.noSmoke, noCash: m.noCash, strong: m.strong, favOnly: m.favOnly, hideVisited: m.hideVisited, tripDay: state.tripDay, sort: state.sort, when: state.when }));
    } catch (e) { /* */ }
  }
  function loadFilters() {
    restoring = false;
    try {
      const f = JSON.parse(localStorage.getItem(FLT_LS) || "null");
      if (!f || Date.now() - f.t > 12 * 3600e3) { if (cheapDefault()) cheapOn(); return false; }
      Object.assign(state, { region: f.region || "all", level: f.level || 0, openNow: !!f.openNow, easyWait: !!f.easyWait, noSmoke: !!f.noSmoke, noCash: !!f.noCash, strong: !!f.strong, favOnly: !!f.favOnly, hideVisited: !!f.hideVisited,
        when: WHEN[f.when] ? f.when : "", tripDay: f.tripDay && dayById(f.tripDay) ? f.tripDay : null, sort: f.sort === "dist" || (f.sort === "hotel" && !hotel) ? "level" : f.sort || "level" });
      [["areas", f.areas], ["cats", f.cats], ["prices", f.prices], ["books", f.books]].forEach(([k, v]) => { state[k].clear(); (v || []).forEach((x) => state[k].add(x)); });
      if ($("sort").querySelector(`option[value="${state.sort}"]`)) $("sort").value = state.sort; else state.sort = "level";
      return true;
    } catch (e) { return false; }
  }
  function syncFoodEdge(fb) {
    if (!fb) return;
    fb.classList.toggle("more", fb.scrollWidth - fb.clientWidth - fb.scrollLeft > 12);
  }
  let current = [];
  function update(fit, animate) {
    current = filtered();
    if (!state.me) { const sp = !state.q && !state.onlyIds && !state.walkM && !state.favOnly ? planSpot() : null; $("sort").options[0].text = sp ? `${sp.n} 근처 추천순` : "추천순"; }
    renderChips();
    renderList(current);
    cluster.clearLayers();
    cluster.addLayers(current.map((r) => markers.get(r.id)));
    declutter();
    syncFilterCtl();
    if (typeof drawTrip === "function") drawTrip();
    saveFilters();
    if (fit && current.length && !NOMAP) map.fitBounds(L.latLngBounds(current.map((r) => [r.lat, r.lng])).pad(0.08), { maxZoom: 15, animate: animate !== false });
  }

  function highlight(id) {
    document.querySelectorAll(".item.active").forEach((e) => e.classList.remove("active"));
    const el = document.querySelector(`.item[data-id="${id}"]`);
    if (el) { el.classList.add("active"); }
  }

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // 폰 반반 화면에서 목록 항목을 눌렀을 때: 지도는 그 핀으로만 옮기고(카드 X) 선택 표시
  function showOnMap(id) {
    const m = markers.get(id);
    if (!m) return;
    hideCard();
    cluster.zoomToShowLayer(m, () => { map.panTo(m.getLatLng()); setSel(id); });
    pushPlace(id);
  }
  function openLinkedPlace(id) {
    const r = R.find((x) => x.id === id);
    if (!r || !markers.has(id)) return;
    const early = $("shopEarly");
    if (early) early.hidden = true;
    state.linked = id;
    if (!current.some((x) => x.id === id)) update(false);
    if (USE_CARD) {
      if (curMode() !== "map") setViewMode("map");
      if (!NOMAP) map.setView([r.lat, r.lng], Math.max(map.getZoom(), 16), { animate: false }); // 카드 뒤 지도가 간사이 전체를 보고 있지 않게
      showCard(r);
      return;
    }
    openPlace(id, true);
  }
  function openPlace(id, scrollList) {
    const m = markers.get(id);
    if (!m) return;
    const r = R.find((x) => x.id === id);
    if (!r) return;
    const hidden = listOnly() ? !current.some((x) => x.id === id) : !cluster.hasLayer(m);
    if (hidden) {
      pushPlace(id);
      if (listOnly()) { state.open = id; renderList(current); return; }
      map.setView([r.lat, r.lng], Math.max(map.getZoom(), 16), { animate: false });
      if (USE_CARD) showCard(r);
      else m.openPopup();
      return;
    }
    if (listOnly()) {
      if (state.open !== id) { state.open = id; renderList(current); }
      pushPlace(id);
      scrollAbovePill(document.querySelector(`.item[data-id="${id}"]`));
      return;
    }
    map.setView([r.lat, r.lng], Math.max(map.getZoom(), 16), { animate: false });
    cluster.zoomToShowLayer(m, () => {
      if (USE_CARD) showCard(r);
      else {
        m.openPopup();
        attachCredit(r, document.querySelector(".leaflet-popup .pphoto"));
      }
    });
    if (scrollList && !USE_CARD) {
      const el = document.querySelector(`.item[data-id="${id}"]`);
      if (el) el.scrollIntoView({ block: "nearest" });
    }
    if (USE_CARD && document.body.classList.contains("listbig")) setViewMode("split");
  }

  // ---- 폰 하단 카드 (핀을 누르면)
  function setSel(id) {
    const prev = selId; selId = id;
    [prev, id].forEach((x) => { if (x && markers.get(x)) markers.get(x).setIcon(pinIcon(R.find((r) => r.id === x))); });
    declutter();
  }
  function showCard(r, fromPop) {
    const c = CAT[r.category] || CAT["기타"];
    const bk = (r.links && r.links.booking) || [];
    let act = "";
    if (bk.length && (r.booking_type === "앱예약" || r.booking_type === "원격줄서기")) act = `<a class="cta book${PAID.test(bk[0].app) ? " paid" : ""}" href="${esc(bk[0].url)}" target="_blank" rel="noopener">${r.booking_type === "원격줄서기" ? "🎫 번호표" : PAID.test(bk[0].app) ? "💳 대행 예약" : "📱 예약"}</a>`;
    else if (r.phone && r.phone_booking !== false && r.booking_type === "전화예약만") act = `<a class="cta tel" href="${telHref(r.phone)}">📞 전화</a>`;
    const d = state.me ? map.distance(state.me, [r.lat, r.lng]) : null;
    const card = $("pcard");
    const reachBits = [];
    const slotNow = planStatus(r);
    const slotHours = slotNow && /\d{1,2}:\d{2}\s*[~〜–-]\s*\d{1,2}:\d{2}/.test(slotNow.t);
    if (r.hours && !slotHours) reachBits.push(`<span>${esc(window.TripLib ? TripLib.plainHours(r.hours) : r.hours)}</span>`);
    if (r.phone) reachBits.push(`<a href="${telHref(r.phone)}">📞 ${esc(telLocal(r.phone))}</a>`);
    const reach = reachBits.length ? `<div class="pc-reach">${reachBits.join("")}</div>` : "";
    const yenShown = window.TripLib && TripLib.glance(r).yen;
    const band = yenShown ? "" : (YEN[r.price_level] ? ` · ${YEN[r.price_level]}` : "");
    card.innerHTML = `<button class="pc-x" data-pc="close" aria-label="닫기">✕</button>
      <div class="pc-h"><span class="pc-em" style="background:${c.color}22">${c.emoji}</span>
        <div class="pc-t"><b>${esc(r.name_ko)}</b> <span class="lv">${"★".repeat(r.legend_level)}</span>${r.icon ? " 🏯" : ""}
          ${cardMenu(r)}
          <div class="pc-m">${esc(r.area)} · ${esc(r.category)}${band}${d != null ? ` · ${walk(d)}` : ""}</div></div>
        ${tbScore(r)}</div>
      <div class="badges">${window.TripLib && TripLib.payBrief && TripLib.payBrief(r) ? `<span class="badge pay">💴 ${esc(TripLib.payBrief(r))}</span>` : ""}${badgesHtml(r, 4)}</div>
      ${gmapPair(r)}
      ${photoBlock(r)}
      ${reach}
      ${factsHtml(r)}
      ${avoidHtml(r)}
      ${pickBtns(r)}
      <div class="pc-btns">${act}<button class="cta more" data-pc="more">📖 자세히</button><button class="cta pc-fav ${fav.has(r.id) ? "on" : ""}" data-pc="fav" aria-label="찜">${fav.has(r.id) ? "♥ 찜함" : "♡ 찜"}</button></div>
      <div class="pc-why">${esc(r.why)}</div>`;
    if (curMode() === "split") setViewMode("map"); // 작은 지도에선 카드가 잘림 → 지도 크게
    card.hidden = false; document.body.classList.add("cardopen");
    if ($("mapEmpty")) $("mapEmpty").hidden = true;
    card.dataset.id = r.id;
    const early = $("shopEarly");
    if (early) early.hidden = true;
    setTimeout(() => { // 핀이 카드에 가리지 않게
      const pt = map.latLngToContainerPoint(markers.get(r.id).getLatLng()), top = card.getBoundingClientRect().top - map.getContainer().getBoundingClientRect().top - 24;
      const w = map.getContainer().clientWidth, dx = pt.x < 60 ? pt.x - 60 : pt.x > w - 70 ? pt.x - (w - 70) : 0; // 가장자리 단추 밑에 숨지 않게
      const dy = pt.y > top || pt.y < 70 ? pt.y - Math.max(90, top / 2) : 0;
      if (dx || dy) map.panBy([dx, dy]);
    }, 140);
    setSel(r.id);
    if (!fromPop) pushPlace(r.id);
    state.open = r.id;
    if (curMode() !== "map") renderList(current); // 지도만 보일 때는 목록을 나중에(목록으로 갈 때) 그린다
    highlight(r.id);
    armThumbs(card);
    if (!reviewOf(r)) attachCredit(r, card.querySelector(".pphoto"));
  }
  let navLock = false;
  function hashPlace() {
    const h = TripLib.hashText();
    return markers.has(h) ? h : "";
  }
  function pushPlace(id) {
    if (navLock || !id) return;
    if (hashPlace() === id) {
      if (!history.state || history.state.place !== id) history.replaceState({ place: id }, "", "#" + encodeURIComponent(id));
      return;
    }
    // 카드를 연 채 다른 가게를 누르면 기록을 쌓지 않고 바꾼다. ✕ 한 번에 닫히게
    if (history.state && history.state.place) { history.replaceState({ place: id, pushed: history.state.pushed }, "", "#" + encodeURIComponent(id)); return; }
    history.pushState({ place: id, pushed: true }, "", "#" + encodeURIComponent(id));
  }
  function hideCard() { const card = $("pcard"); if (card) card.hidden = true; document.body.classList.remove("cardopen"); setSel(null); }
  function scrollAbovePill(el) {
    if (!el) return;
    const pill = document.querySelector(".viewseg");
    const shown = pill && getComputedStyle(pill).display !== "none";
    if (!shown) { el.scrollIntoView({ block: "nearest" }); return; }
    const limit = pill.getBoundingClientRect().top - 12;
    const r = el.getBoundingClientRect();
    if (r.bottom > limit) {
      const scroller = document.querySelector(".panel") || document.scrollingElement;
      scroller.scrollBy({ top: r.bottom - limit, behavior: "smooth" });
    }
  }
  // 그 가게의 이름이 맨 위에 바로 보이게(긴 목록을 굴려 가며 찾지 않게)
  function jumpTo(id) {
    const el = document.querySelector(`.item[data-id="${id}"]`);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: "instant" });
    const x = el.getBoundingClientRect(), wrap = document.querySelector(".mapwrap"), m = wrap && wrap.offsetHeight && getComputedStyle(wrap).display !== "none" ? wrap.getBoundingClientRect() : null;
    const f = document.querySelector(".filters"), fr = f && /sticky|fixed/.test(getComputedStyle(f).position) ? f.getBoundingClientRect() : null;
    const top = Math.max(m ? m.bottom : 0, fr ? fr.bottom : 0) + 8;
    if (x.top < top) {
      const pn = document.querySelector(".panel"), sc = pn && pn.scrollHeight > pn.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(pn).overflowY) ? pn : document.scrollingElement;
      sc.scrollBy({ top: x.top - top, behavior: "instant" });
    }
  }
  function closePlace() {
    state.linked = null;
    // 링크로 바로 열린 카드(새 탭)는 돌아갈 화면이 없으니 그 자리에서 닫는다
    if (history.state && history.state.pushed) history.back();
    else {
      hideCard();
      if (state.open) { state.open = null; renderList(current); }
      if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    }
  }
  function showHashed(id) {
    navLock = true;
    try {
      if (!id || !markers.has(id)) {
        hideCard();
        if (state.open) { state.open = null; renderList(current); }
        return;
      }
      const r = R.find((x) => x.id === id);
      if (USE_CARD) {
        if (curMode() !== "map") setViewMode("map");
        showCard(r, true);
      } else {
        state.open = id;
        renderList(current);
        const el = document.querySelector(`.item[data-id="${id}"] .more`) || document.querySelector(`.item[data-id="${id}"]`);
        scrollAbovePill(el);
      }
    } finally { navLock = false; }
  }
  window.addEventListener("popstate", onHistPop);
  if ($("pcard")) $("pcard").addEventListener("click", (e) => {
    if (e.target.closest(".pshot, .lb")) return;
    const act = e.target.closest("[data-act]");
    if (act && (act.dataset.act === "pick" || act.dataset.act === "cmp")) {
      const r = R.find((x) => x.id === act.dataset.id);
      if (r && act.dataset.act === "pick") chooseThis(r);
      else if (r) compareThis(r);
      if (r) showCard(r, true);
      return;
    }
    const t = e.target.closest("[data-pc]");
    if (!t) return;
    if (t.dataset.pc === "close") closePlace();
    if (t.dataset.pc === "fav") {
      const id = $("pcard").dataset.id;
      fav.has(id) ? fav.delete(id) : fav.add(id);
      store.set(LS.fav, fav);
      t.classList.toggle("on", fav.has(id)); t.textContent = fav.has(id) ? "♥ 찜함" : "♡ 찜";
      if (markers.get(id)) markers.get(id).setIcon(pinIcon(R.find((x) => x.id === id)));
      renderList(current); toast(fav.has(id) ? "찜했어요 — 목록 위 '찜'을 누르면 찜한 곳만 볼 수 있어요" : "찜을 뺐어요");
    }
    if (t.dataset.pc === "more") {
      const id = $("pcard").dataset.id;
      setViewMode("split");
      hideCard(); // 상세는 목록에서 펼쳐 보여 주므로 카드는 닫기
      setSel(id); state.open = id; renderList(current);
      // 지도가 반으로 줄어 그 가게가 화면 밖이 되면 목록에서도 빠진다. 줄어든 크기로 다시 가운데에
      const r0 = R.find((x) => x.id === id);
      if (r0 && !NOMAP) setTimeout(() => { map.invalidateSize(); map.setView([r0.lat, r0.lng], Math.max(map.getZoom(), 16), { animate: false }); renderList(current); }, 80);
      setTimeout(() => jumpTo(id), 140);
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !lbOn && !document.querySelector("dialog[open]") && USE_CARD && $("pcard") && !$("pcard").hidden) closePlace(); });
  map.on("click", () => { if (lbOn) return; if (USE_CARD && $("pcard") && !$("pcard").hidden) closePlace(); });

  // ---- 공유 · 컨시어지 문구 · 찜 경로
  function shareText(r) {
    return `${r.name_ko} (${r.name_ja})\n${r.dish ? "🍴 " + r.dish + "\n" : ""}${r.category} · ${D.regions[r.region].ko} ${r.area} · 타베로그 ${r.tabelog_score || "-"}\n` +
      `${r.why}\n📍 ${r.links.google_maps}\n🍽 ${r.links.tabelog}` + (r.links.booking[0] && r.booking_type === "앱예약" ? `\n📱 예약 ${r.links.booking[0].url}` : "");
  }
  async function shareOrCopy(title, text) {
    try {
      if (navigator.share) { await navigator.share({ title, text }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    showText(title, text);
  }
  function showText(title, text, extraHtml) {
    $("dlgTitle").textContent = title;
    $("dlgExtra").innerHTML = extraHtml || "";
    $("dlgText").value = text;
    $("dlg").showModal(); sheetShown();
  }
  function conciergeText(r) {
    const v = (id) => ($(id) && $(id).value) || "";
    const date = v("cDate"), time = v("cTime"), n = v("cNum") || "2", nm = v("cName");
    const d = date ? new Date(date + "T00:00:00") : null;
    const dj = d ? `${d.getMonth() + 1}月${d.getDate()}日(${"日月火水木金土"[d.getDay()]})` : "◯月◯日";
    return `【お願い】日本語が話せません。このお店に電話で予約をしていただけますか。\n` +
      `店名：${r.name_ja}\n電話：${r.phone ? telLocal(r.phone) : "（食べログ参照）"}\n日時：${dj} ${time || "◯◯:◯◯"}\n人数：大人${n}名\n` +
      `名前：${nm || "（ローマ字）"}\n連絡先：このホテル（部屋番号　　　）\n※満席の場合は、前後1時間でも大丈夫です。\n` +
      `結果：□ 予約できた（　　時　　分）　□ 満席　□ 休み`;
  }
  function openConcierge(r) {
    const extra = `<div class="cform">
      <label>날짜 <input type="date" id="cDate"></label>
      <label>시간 <input type="time" id="cTime" step="900" value="18:00"></label>
      <label>인원 <input type="number" id="cNum" min="1" max="20" value="2"></label>
      <label>이름(영문) <input type="text" id="cName" placeholder="KIM"></label>
    </div><p class="cnote">호텔 프런트나 일본어 가능한 일행에게 이 화면을 보여주세요. 날짜·인원을 바꾸면 문구가 바뀝니다.</p>`;
    showText(`🏨 ${r.name_ko} 예약 부탁 문구`, "", extra);
    const td = state.tripDay && dayById(state.tripDay);
    if (td && td.date) $("cDate").value = td.date;
    if (td && td.meal) $("cTime").value = td.meal;
    const sl = !td && mealNow();
    if (sl) { $("cDate").value = sl.date; $("cTime").value = sl.at || sl.time; }
    $("dlgText").value = conciergeText(r); // 폼 값(기본 18:00·동선 날짜)으로 바로 채움
    ["cDate", "cTime", "cNum", "cName"].forEach((id) => $(id).addEventListener("input", () => { $("dlgText").value = conciergeText(r); }));
  }
  function favRouteUrl() {
    let stops = R.filter((r) => fav.has(r.id));
    if (!stops.length) return null;
    // 하루 동선은 한 도시 안에서: 선택한 지역, 없으면 찜이 가장 많은 지역
    let reg = state.region !== "all" ? state.region : null;
    if (!reg) {
      const cnt = {};
      stops.forEach((r) => { cnt[r.region] = (cnt[r.region] || 0) + 1; });
      reg = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0];
    }
    stops = stops.filter((r) => r.region === reg);
    if (!stops.length) return null;
    // 가까운 순으로 이어 붙이기 (내 위치가 있으면 거기서 출발)
    const ordered = [];
    let cur = state.me ? [state.me.lat, state.me.lng] : [stops[0].lat, stops[0].lng];
    while (stops.length) {
      stops.sort((a, b) => map.distance(cur, [a.lat, a.lng]) - map.distance(cur, [b.lat, b.lng]));
      const nx = stops.shift(); ordered.push(nx); cur = [nx.lat, nx.lng];
    }
    const max = isMobile() ? 4 : 10; // 구글맵 URL: 모바일은 경유지 3개까지
    const pick = ordered.slice(0, max);
    const q = (r) => `${r.name_ja} ${r.address_ja}`;
    const dest = pick[pick.length - 1];
    const way = pick.slice(0, -1).map(q).join("|");
    return { url: "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(q(dest)) + (way ? "&waypoints=" + encodeURIComponent(way) : ""), n: pick.length, total: ordered.length, names: ordered.map((r) => r.name_ko), region: D.regions[reg].ko };
  }

  function toggle(set, key, id) {
    const on = !set.has(id);
    syncSet(set, key); // 예전에 읽어 둔 목록으로 덮어쓰면 그사이 다른 페이지에서 한 찜이 사라진다
    on ? set.add(id) : set.delete(id);
    if (!store.set(key, set)) { on ? set.delete(id) : set.add(id); toast("저장하지 못했어요. 폰 저장 공간을 확인해 주세요"); return false; } // '찜했어요'라고 하고 다음에 열면 없어지지 않게
    const r = R.find((x) => x.id === id);
    const m = markers.get(id);
    m.setIcon(pinIcon(r));
    if (m.isPopupOpen()) m.getPopup().update(); // bindPopup(fn) 이라 내용이 다시 계산됨
    if (state.favOnly || state.hideVisited) update(); // 목록 구성이 바뀌는 경우만 재필터
    else { renderChips(); renderList(current); }
    highlight(id);
    return true;
  }

  function favBar(a) {
    if (a === "route") $("favRoute").click();
    if (a === "share") $("favShare").click();
    if (a === "off") { state.favOnly = false; update(); }
  }
  // 일정·동선 맛집에서 온 링크(?at=…&meal=…): 그 일정의 시각으로 영업을 보고 그 끼니에 담는다. 이 기기에 고른 끼니는 바꾸지 않는다.
  let link = window.TripLib ? TripLib.linkAt(location.search) : null;
  function bootMeal() { return link ? link.slot : TripLib.ensureMeal(localStorage, jstNow()); }
  function mealNow() {
    if (link) return link.slot;
    return window.TripLib ? TripLib.activeMeal(localStorage, jstNow()) : null;
  }
  function chooseThis(r) {
    const slot = mealNow();
    if (!slot || !r || !window.TripLib) { toast("끼니를 먼저 고르세요"); return; }
    const on = TripLib.loadPicks(localStorage)[TripLib.slotKey(slot)] === r.id;
    if (!on && TripLib.slotClosed(r, slot)) { toast(`${slot.label}에는 쉬어요`); return; }
    if (!on && r.region !== slot.hotel && !confirm(`${slot.label}에는 ${slot.hotel === "osaka" ? "오사카" : "교토"}에 있어요. 다른 도시 가게인데 그래도 고를까요?`)) return;
    syncTrip();
    const res = TripLib.commitPick(localStorage, trip, slot, on ? null : { n: r.name_ko, lat: r.lat, lng: r.lng, id: r.id });
    if (!res.ok) { toast(res.full ? "저장하지 못했어요. 폰 저장 공간을 확인해 주세요" : "이 시각은 고르는 칸이 없어요"); return; }
    trip.days = res.trip.days;
    saveTrip();
    toast(on ? `${slot.label}에서 뺐어요` : `${slot.label}으로 골랐어요 · ${r.name_ko}`);
    update();
  }
  function compareThis(r) {
    const slot = mealNow();
    if (!slot || slot.meal !== "dinner") { toast("저녁 칸에서 비교해요"); return; }
    let res;
    try { res = TripLib.commitCmp(localStorage, r.id, slot); } catch (e) { toast("저장하지 못했어요. 폰 저장 공간을 확인해 주세요"); return; }
    if (!res.ok) { toast("저녁 비교는 3곳까지예요"); return; }
    toast(res.on ? "비교에 넣었어요. 상세계획에서 나란히 봐요" : "비교에서 뺐어요");
    update();
  }
  function pickBtns(r) {
    if (!window.TripLib) return "";
    const slot = mealNow();
    if (!slot) return "";
    const choose = TripLib.chooseSlots().some((s) => TripLib.slotKey(s) === TripLib.slotKey(slot));
    const on = TripLib.loadPicks(localStorage)[TripLib.slotKey(slot)] === r.id;
    const shut = !on && TripLib.slotClosed(r, slot);
    const cmp = TripLib.loadCmp(localStorage, slot);
    const pick = choose ? `<button type="button" class="cta pick" data-act="pick" data-id="${r.id}"${shut ? " disabled" : ""}>${on ? "이 끼니에서 빼기" : shut ? esc(slot.label) + " 휴무" : esc(slot.label) + "에 이걸로"}</button>` : "";
    const cmpBtn = slot.meal === "dinner" ? `<button type="button" class="cta conc" data-act="cmp" data-id="${r.id}">${cmp.includes(r.id) ? "비교에서 빼기" : "저녁 비교"}</button>` : "";
    if (!pick && !cmpBtn) return "";
    return `<div class="btns two pickrow">${pick}${cmpBtn}</div>`;
  }
  function handleAct(btn) {
    const id = btn.dataset.id, act = btn.dataset.act, r = R.find((x) => x.id === id);
    if (act === "fav") { if (toggle(fav, LS.fav, id)) toast(fav.has(id) ? `찜했어요 (♥ 찜 ${fav.size}) — 목록 위 '♥ 찜'을 누르면 모아 보기` : "찜을 뺐어요"); }
    else if (act === "vis") toggle(vis, LS.vis, id);
    else if (act === "share") shareOrCopy(r.name_ko, shareText(r));
    else if (act === "concierge") openConcierge(r);
    else if (act === "tripdlg") openTrip();
    else if (act === "mapview") { setListBig(false); setTimeout(() => { map.invalidateSize(); openPlace(id, false); }, 80); }
    else if (act === "pick" && r) chooseThis(r);
    else if (act === "cmp" && r) compareThis(r);
  }

  // ------------------------------------------------------------------ events
  $("count").addEventListener("click", (e) => {
    if (e.target.closest('[data-act="morning"]')) { const w = $("when"); if (w) { w.value = ""; w.dispatchEvent(new Event("change", { bubbles: true })); } return; }
    if (e.target.closest('[data-act="allplaces"]')) { clearFilters(); return; }
    if (!e.target.closest('[data-act="favonly"]')) return;
    state.favOnly = !state.favOnly;
    if (state.favOnly) toast("찜한 곳만 보여요 — 필터 ▾ 안에 '찜한 곳 구글맵 경로'·'찜 목록 공유'");
    update(true);
  });
  $("list").addEventListener("click", (e) => {
    if (e.target.closest(".pshot, .lb")) return;
    const ub = e.target.closest("[data-unblock]");
    if (ub) { unblock(ub.dataset.unblock); return; }
    const fb = e.target.closest("[data-favbar]");
    if (fb) { favBar(fb.dataset.favbar); return; }
    const btn = e.target.closest("button[data-act]");
    if (btn) { e.stopPropagation(); handleAct(btn); return; }
    const go = e.target.closest("[data-goto]");
    if (go) { const id = go.dataset.goto; if (listOnly() && !current.some((x) => x.id === id)) { state.linked = id; state.open = id; update(); } else { state.open = id; openPlace(id, true); renderList(current); } if (listOnly()) jumpTo(id); return; }
    if (e.target.closest("a, .more")) return; // 펼친 상세 안의 링크/내용 클릭은 그대로
    const li = e.target.closest(".item");
    if (!li) return;
    const id = li.dataset.id;
    if (e.target.closest(".nmb")) setTimeout(() => { const b = document.querySelector(`.item[data-id="${id}"] .nmb`); if (b && document.activeElement === document.body) b.focus({ preventScroll: true }); }, 120);
    if (state.open === id) {
      state.open = null; map.closePopup(); renderList(current);
      state.linked = null;
      // 링크로 바로 열린 가게를 접을 때 뒤로 가면 이 페이지를 떠나 버린다
      if (history.state && history.state.pushed) history.back();
      else if (location.hash) history.replaceState(null, "", location.pathname + location.search);
      return;
    }
    state.open = id;
    renderList(current);
    if (USE_CARD) setTimeout(() => scrollAbovePill(document.querySelector(`.item[data-id="${id}"] .more`) || document.querySelector(`.item[data-id="${id}"]`)), 80);
    if (USE_CARD && curMode() === "split") { showOnMap(id); return; } // 목록은 그대로 펼치고 지도에선 핀만 표시
    openPlace(id, true);
  });
  map.getContainer().addEventListener("click", (e) => {
    const go = e.target.closest(".pp [data-goto]");
    if (go) { openPlace(go.dataset.goto, true); return; }
    const btn = e.target.closest(".pp button[data-act]");
    if (btn) handleAct(btn);
  });

  let qTimer, lmTimer;
  // 조건을 풀고 찾기 전에 지금 조건을 적어 두었다가, 찾을 말을 지우면 되돌린다
  const freeFor = (v, all) => {
    const was = relaxed || { ...state, prices: [...state.prices], areas: [...state.areas], cats: [...state.cats], books: [...state.books] }, keep = [...state.prices];
    clearFilters(true, true);
    relaxed = was;
    if (!all) { // 앱이 끼니에 맞춰 건 조건만 풀고, 직접 누른 조건은 그대로 둔다
      ["easyWait", "noSmoke", "noCash", "strong", "level", "favOnly", "hideVisited"].forEach((k) => { state[k] = was[k]; });
      was.cats.forEach((x) => state.cats.add(x)); was.books.forEach((x) => state.books.add(x));
    }
    $("q").value = v; state.q = v.trim(); keep.forEach((x) => state.prices.add(x));
    if (!link && morningNow()) { state.when = ""; if ($("when")) $("when").value = ""; } // 아침에 찾을 때는 점심 시각이 아니라 지금 여는지로 본다
    relaxed.after = snap(); relaxed.all = !!all;
  };
  const autoMeal = () => !!(state.onlyIds || state.walkM || state.savory || mealListShort() || (PHONE && state.openNow && state.when));
  const unfree = () => {
    const m = mineNow(), was = relaxed;
    relaxed = null;
    MINE.forEach((k) => { state[k] = m[k]; });
    SETS.forEach((k) => { state[k].clear(); m[k].forEach((x) => state[k].add(x)); });
    if (m.moved) return; // 찾는 동안 지역·언제·📍를 직접 골랐으면 예전 끼니 조건으로 돌아가지 않는다
    ["region", "openNow", "onlyIds", "savory", "walkM", "anchor", "pinName", "tripDay", "when"].forEach((k) => { state[k] = was[k]; });
    state.areas.clear(); was.areas.forEach((x) => state.areas.add(x));
    if ($("when")) $("when").value = was.when || "";
  };
  $("q").addEventListener("input", (e) => {
    clearTimeout(qTimer); clearTimeout(lmTimer);
    // 장소로 옮기면 검색칸을 비우므로, 이름을 다 칠 때까지(0.9초) 기다린다
    lmTimer = setTimeout(() => { const v = e.target.value.trim(); if (v) landmarkSearch(v); }, 900);
    qTimer = setTimeout(() => {
      state.q = e.target.value.trim();
      if (relaxed && (!state.q || relaxed.all)) unfree(); // 한 말 때문에 다 푼 조건은 다음 말에서 되살린다
      if (state.q && !relaxed && autoMeal()) freeFor(e.target.value); // 끼니 추천 5곳 안에서만 찾으면 DB 에 있는 집도 '0곳'이 된다
      update();
      if (state.q && !current.length) { // 끼니·지역·영업 조건 때문에 0곳인데 DB 에는 있는 집이면 조건을 풀어 보여 준다
        if (activeFilters().length && (R.some(fitter(termsOf(state.q))) || looseHits(state.q))) {
          freeFor(e.target.value, true);
          update();
          if (!current.length) { state.prices.clear(); relaxed.after.prices = []; update(); } // 고른 값에 맞는 집이 없을 때만 값 조건까지 푼다
          toast("조건을 풀고 찾았어요");
        }
      }
      if (state.q && current.length && squash(state.q).length >= 3 && activeFilters().length) { // 이름을 쳤는데 켜 둔 필터에 걸려 빠진 집은 알려 준다
        const k = squash(state.q), byName = R.filter((r) => [r.name_ko, r.name_ja].some((n) => n && squash(n).includes(k))), hid = byName.filter((r) => !current.includes(r));
        if (hid.length && byName.length <= 5) toast(`${hid[0].name_ko}${hid.length > 1 ? ` 외 ${hid.length - 1}곳` : ""}: 켜 둔 필터에 안 맞아 빠졌어요`);
      }
      if (!state.q || !current.length || NOMAP) return;
      const b = map.getBounds(); // 결과가 지도 화면에 없거나 결과가 적으면(80곳 이하) 결과로 이동
      if (current.length <= 80 || !current.some((r) => b.contains([r.lat, r.lng]))) map.fitBounds(L.latLngBounds(current.map((r) => [r.lat, r.lng])).pad(0.1), { maxZoom: 16 });
    }, 250);
  });
  function resolveWhen(w) {
    if (!w) return null;
    if (w.date) return w;
    const d = new Date(jstNow().date + "T00:00:00");
    d.setDate(d.getDate() + (w.off || 0));
    return { date: ymd(d), time: w.time, label: w.label };
  }
  if ($("when")) $("when").addEventListener("change", (e) => {
    state.when = e.target.value;
    link = null;
    const w = WHEN[state.when];
    if (window.TripLib) {
      const written = w ? TripLib.writeMeal(localStorage, resolveWhen(w)) : (!state.when ? TripLib.writeMeal(localStorage, null) : null);
      applyHere(written);
    }
    update();
    if (state.when) toast(`${(WHEN[state.when] && WHEN[state.when].label) || ""} 기준으로 영업 여부를 보여 드려요 (🟢를 켜면 그때 여는 곳만)`);
  });
  $("sort").addEventListener("change", (e) => {
    if (e.target.value === "dist" && !state.me && navigator.geolocation) { wantDist = true; $("locate").click(); return; } // 거리순은 내 위치부터 켠다
    state.sort = e.target.value; update(); $("list").scrollTop = 0; });
  $("favOnly").addEventListener("click", () => { state.favOnly = !state.favOnly; update(); });
  $("favRoute").addEventListener("click", () => {
    const rt = favRouteUrl();
    if (!rt) return;
    if (NOMAP) { // 아티팩트 등에선 window.open 이 막혀 있어 링크로 안내
      showText("🗺 찜한 곳 구글맵 경로", `${rt.region} 찜 ${rt.n}곳: ${rt.names.slice(0, rt.n).join(" → ")}`, `<p><a class="cta book" href="${esc(rt.url)}" target="_blank" rel="noopener">구글맵에서 경로 열기</a></p>`);
      return;
    }
    window.open(rt.url, "_blank", "noopener");
    if (rt.total > rt.n) showText("🗺 찜한 곳 경로", `${rt.region} 찜 ${rt.total}곳 중 가까운 순으로 앞의 ${rt.n}곳만 열었어요(구글맵 링크 제한).\n전체 순서: ${rt.names.join(" → ")}`);
    else toast(`${rt.region} 찜한 곳 ${rt.n}곳으로 경로를 열었어요 (다른 도시는 지역을 바꿔서)`);
  });
  $("favShare").addEventListener("click", () => {
    const list = R.filter((r) => fav.has(r.id));
    const link = "https://tkdrn416.github.io/matzip/#fav=" + list.map((r) => r.id).join(",");
    shareOrCopy("찜한 맛집", `♥ 찜한 맛집 ${list.length}곳\n` + list.map((r, i) => `${i + 1}. ${r.name_ko} (${r.name_ja}) · 타베로그 ${r.tabelog_score ? Number(r.tabelog_score).toFixed(2) : "-"}\n   ${r.links.google_maps}`).join("\n")
      + `\n\n이 링크를 열면 맛집 지도 앱에 찜 목록이 그대로 들어가요:\n${link}`);
  });
  $("dlgCopy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("dlgText").value); $("dlgCopy").textContent = "복사됨 ✓"; }
    catch (e) { $("dlgText").select(); document.execCommand && document.execCommand("copy"); $("dlgCopy").textContent = "복사됨 ✓"; }
    setTimeout(() => { $("dlgCopy").textContent = "복사"; }, 1500);
  });
  $("dlgClose").addEventListener("click", () => $("dlg").close());
  $("dlg").addEventListener("close", () => { if (!document.querySelector("dialog[open]") && !document.body.classList.contains("fopen")) sheetGone(); });
  // ⚙️ 지도 설정 (구글 지도 키)
  const setBtn = $("mapSettings");
  if (setBtn) setBtn.addEventListener("click", () => {
    $("gkeyInput").value = gKey();
    $("gkeyStatus").textContent = gLayer ? "✅ 구글 지도 사용 중" : (gKey() ? "⚠️ 키는 있지만 불러오지 못함" : "키 없음 — 한국어 기본 지도 사용 중");
    $("setDlg").showModal();
  });
  if ($("gkeySave")) $("gkeySave").addEventListener("click", async () => {
    const v = $("gkeyInput").value.trim();
    try { v ? localStorage.setItem(GKEY_LS, v) : localStorage.removeItem(GKEY_LS); } catch (e) { /* */ }
    try { Object.keys(localStorage).filter((k) => k.startsWith("matzip:gsess:")).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* */ }
    if (!v) {
      if (gLayer) { map.removeLayer(gLayer); layerCtl.removeLayer(gLayer); gLayer = null; (koLayer || osm).addTo(map); }
      $("gkeyStatus").textContent = "키를 지웠어요 — 기본 지도"; return;
    }
    $("gkeyStatus").textContent = "확인 중…";
    $("gkeyStatus").textContent = (await enableGoogle(true)) ? "✅ 구글 지도로 바꿨어요" : "⚠️ 이 키로는 구글 지도를 못 불러와요 (설정 확인)";
  });
  if ($("setClose")) $("setClose").addEventListener("click", () => $("setDlg").close());
  // 보는 법(범례): 처음 열 때 한 번 자동으로 보여 줌, 목록 위 ❔ 로 언제든
  if ($("helpDlg")) {
    if ($("helpBtn2")) $("helpBtn2").addEventListener("click", () => openHelp());
    try { if (!localStorage.getItem("matzip:helped") && !location.hash.slice(1)) { setTimeout(openHelp, 600); localStorage.setItem("matzip:helped", "1"); } } catch (e) { /* */ }
  }
  if ($("helpBtn") && $("helpDlg")) {
    $("helpBtn").addEventListener("click", () => openHelp());
    $("helpClose").addEventListener("click", () => { $("helpDlg").close(); if (!localStorage.getItem(VIEW_LS)) focusNextMeal(); });
    $("helpDlg").addEventListener("click", (e) => { if (e.target === $("helpDlg")) $("helpDlg").close(); });
  }
  $("openNow").addEventListener("click", () => { state.openNow = !state.openNow; update(); });
  $("easyWait").addEventListener("click", () => { state.easyWait = !state.easyWait; update(); });
  if ($("noCash")) $("noCash").addEventListener("click", () => { state.noCash = !state.noCash; update(); });
  $("noSmoke").addEventListener("click", () => { state.noSmoke = !state.noSmoke; update(); });
  // 💴 1만 엔 이하(가격 ¥~¥¥¥) — 추천순 상위가 고급 코스로 쏠리는 걸 한 번에 거르기
  // 처음 열면 켜져 있다(코스집은 빼고 적당한 가격 위주로). 직접 끄면 다음에도 꺼 둔다.
  const CHEAP_LS = "matzip:cheap";
  function cheapOn() { [1, 2, 3].forEach((x) => state.prices.add(x)); }
  function keepCheap(on) { try { localStorage.setItem(CHEAP_LS, on ? "1" : "0"); } catch (e) { /* */ } }
  function cheapDefault() { try { return localStorage.getItem(CHEAP_LS) !== "0"; } catch (e) { return true; } }
  function isCheap() { return state.prices.size === 3 && [1, 2, 3].every((x) => state.prices.has(x)); }
  if ($("cheap")) $("cheap").addEventListener("click", () => { const on = isCheap(); state.prices.clear(); if (!on) cheapOn(); keepCheap(!on); update(); });
  $("strong").addEventListener("click", () => { state.strong = !state.strong; update(); });
  const refreshPins = () => { if (NOMAP) return; markers.forEach((m, id) => m.setIcon(pinIcon(R.find((r) => r.id === id)))); };
  setInterval(() => { if (state.openNow) update(); else renderList(current); refreshPins(); }, 5 * 60 * 1000); // 영업 상태 5분마다 갱신
  $("hideVisited").addEventListener("click", () => { state.hideVisited = !state.hideVisited; update(); });
  $("reset").addEventListener("click", () => {
    Object.assign(state, { q: "", region: "all", level: 0, favOnly: false, hideVisited: false, openNow: false, easyWait: false, noSmoke: false, noCash: false, strong: false, me: null, sort: "level", tripDay: null, onlyIds: null, savory: false, walkM: 0, anchor: null, pinName: "" });
    $("sort").value = "level";
    state.cats.clear(); state.prices.clear(); state.books.clear(); state.areas.clear(); $("q").value = "";
    if (watchId !== null || refMarker) stopLocate();
    update(true);
  });

  // ---- 내 위치 (파란 점 + 정확도 원, 따라가기)
  let meMarker = null, meCircle = null, watchId = null, follow = false, lastSorted = null;
  const LocateCtl = L.Control.extend({
    options: { position: "bottomright" },
    onAdd() {
      const b = L.DomUtil.create("button", "locbtn");
      b.type = "button"; b.title = "내 위치"; b.setAttribute("aria-label", "내 위치");
      b.innerHTML = "◎";
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, "click", () => toggleLocate());
      this._b = b; return b;
    },
  });
  const locCtl = new LocateCtl().addTo(map);
  const setLocBtn = (mode) => { locCtl._b.dataset.mode = mode; }; // off | on | follow
  map.on("dragstart", () => { if (follow) { follow = false; setLocBtn("on"); } });
  // 가게가 드문 곳(금각사·후시미 이나리)에서도 가까운 8곳은 화면에 들어오게 배율을 고른다
  function nearZoom(ll, max) {
    const ds = current.map((r) => map.distance(ll, [r.lat, r.lng])).sort((a, b) => a - b);
    if (!ds.length) return max;
    const want = ds[Math.min(7, ds.length - 1)], sz = map.getSize(), half = Math.max(60, Math.min(sz.x, sz.y) / 2 - 24);
    let z = max;
    while (z > 13 && want / (156543 * Math.cos((ll.lat * Math.PI) / 180) / 2 ** z) > half) z--;
    return z;
  }
  let wantDist = false; // 정렬 칸에서 거리순을 골라 위치를 켜는 중
  function onPos(pos) {
    const ll = L.latLng(pos.coords.latitude, pos.coords.longitude), acc = pos.coords.accuracy || 50, first = !meMarker;
    if (!meMarker) {
      meMarker = L.marker(ll, { icon: L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), zIndexOffset: 2000, interactive: false }).addTo(map);
      meCircle = L.circle(ll, { radius: acc, color: "#1a73e8", weight: 1, fillColor: "#1a73e8", fillOpacity: 0.12, interactive: false }).addTo(map);
      map.setView(ll, Math.max(map.getZoom(), 16));
    } else { meMarker.setLatLng(ll); meCircle.setLatLng(ll).setRadius(acc); }
    if (follow) map.panTo(ll, { animate: true });
    state.me = ll;
    if (wantDist) { wantDist = false; lastSorted = ll; state.sort = "dist"; $("sort").value = "dist"; update(); }
    // 목록 '가까운순'은 50m 이상 움직였을 때만 다시 정렬 (깜빡임 방지)
    if (!lastSorted || map.distance(lastSorted, ll) > 50) {
      lastSorted = ll;
      $("sort").options[0].text = "근처 추천순";
      if (state.sort === "level") update(); else renderList(current);
      if (first) { const z = nearZoom(ll, 16); if (z < map.getZoom()) map.setView(ll, z, { animate: false }); }
    }
  }
  function stopLocate() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null; follow = false; state.me = null; lastSorted = null; wantDist = false;
    if (state.sort === "dist") { state.sort = "level"; $("sort").value = "level"; }
    [meMarker, meCircle, refMarker].forEach((x) => x && map.removeLayer(x)); meMarker = meCircle = refMarker = null;
    $("sort").options[0].text = "추천순"; setLocBtn("off"); update();
  }
  // 지금 서 있는 곳이나 찾은 장소를 볼 때: 자동으로 잡힌 '다음 끼니'(오후 2시에 저녁 7시 45분)가 아니라 지금 여는 곳을 본다.
  // 다른 날을 미리 보는 중이거나, 일정에서 온 링크거나, 끼니가 코앞(75분 안)이면 그 시각 그대로.
  function useNow(planned, here) {
    clearPin(); state.region = "all"; state.areas.clear();
    if (wordTime()) return false; // '산넨자카 저녁': 저녁 기준이므로 '지금 영업'을 켜지 않는다
    const tt = targetTime(), now = jstNow();
    if (!tt && !link) { state.openNow = true; return true; } // 볼 끼니가 없을 때(12/31 오후처럼)도 지금 여는 곳만
    if (!tt || !tt.time || tt.date > now.date) return false;
    const left = tt.date < now.date ? -1 : toMin(tt.time) - now.min; // 지난 끼니·지난 일정 시각이면 음수 → 지금으로
    if (left >= 0 && ((left <= 75 && !here) || (link && planned))) return false; // ◎(here)는 다음 끼니가 가까워도 늘 지금
    link = null;
    state.when = ""; if ($("when")) $("when").value = "";
    state.openNow = true;
    return true;
  }
  function toggleLocate(forceStart) {
    if (!navigator.geolocation) { toast("이 브라우저는 위치 정보를 지원하지 않아요"); return; }
    if (watchId === null && refMarker) { map.removeLayer(refMarker); refMarker = null; state.me = null; }
    if (watchId !== null && !forceStart) {
      if (!follow && state.me) { follow = true; setLocBtn("follow"); map.setView(state.me, Math.max(map.getZoom(), 16)); return; }
      stopLocate(); return;
    }
    if (watchId !== null) return;
    if (useNow(false, true)) toast("지금 여는 근처 가게를 보여 드려요");
    follow = true; setLocBtn("follow");
    watchId = navigator.geolocation.watchPosition(onPos, (err) => {
      toast(err && err.code === 1 ? "위치 권한이 꺼져 있어요 — 폰 설정에서 브라우저 위치 허용을 켜 주세요" : err && err.code === 3 ? "위치 확인이 오래 걸려요 — 잠시 뒤 다시 눌러 주세요" : "현재 위치를 찾지 못했어요");
      stopLocate();
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });
  }

  $("locate").addEventListener("click", () => {
    if (state.me && watchId !== null) { stopLocate(); return; }
    if (state.me && refMarker) { stopLocate(); return; }
    if (state.tripDay) { state.tripDay = null; toast("동선 필터를 끄고 내 위치 근처로 보여 드려요"); }
    if (relaxed) dropMeal();
    else if (mealListShort()) {
      dropMeal(); state.openNow = true;
      const tt = targetTime(); // 오늘 다음 끼니 시각으로 거르면 오후에 카페가 빠진다 → 지금 시각으로 본다
      if (tt && tt.date === jstNow().date && $("when")) { state.when = ""; $("when").value = ""; }
      toast("끼니 추천을 끄고 지금 여는 근처 가게를 보여 드려요");
    }
    state.sort = "level"; $("sort").value = "level";
    toggleLocate(true); // 목록에서 눌렀으면 목록에 머문다
    $("list").scrollTop = 0;
  });

  // 구글 평점 데이터가 거의 없으면(20% 미만) 구글 정렬 옵션 숨김 — 의미 없는 정렬 방지
  if (R.filter((r) => r.google_rating).length < R.length * 0.2) {
    ["grating", "google"].forEach((v) => { const o = document.querySelector(`#sort option[value="${v}"]`); if (o) o.remove(); });
  }

  // 모바일: 상세 필터 접기/펼치기
  const moreBtn = $("moreFilters");
  function syncMore() {
    const n = state.cats.size + state.books.size + (isCheap() ? 1 : state.prices.size) + (state.level ? 1 : 0) + (state.openNow ? 1 : 0) + (state.easyWait ? 1 : 0) + (state.noSmoke ? 1 : 0) + (state.noCash ? 1 : 0) + (state.strong ? 1 : 0) + (state.favOnly ? 1 : 0) + (state.hideVisited ? 1 : 0);
    moreBtn.textContent = "필터 ▾" + (n ? ` ${n}` : "");
    if ($("fsApply")) $("fsApply").textContent = `${current.length}곳 보기`;
  }
  // 필터 시트 (폰: 아래에서 올라오는 시트, PC: 왼쪽 패널 안에 그대로)
  function openSheet(on) {
    const was = document.body.classList.contains("fopen");
    document.body.classList.toggle("fopen", on);
    if (on && !was) sheetShown(); else if (!on && was) sheetGone();
    if ($("fsBack")) $("fsBack").hidden = !on;
    syncMore();
  }
  moreBtn.addEventListener("click", () => openSheet(!document.body.classList.contains("fopen")));
  if ($("fsClose")) $("fsClose").addEventListener("click", () => openSheet(false));
  if ($("fsApply")) $("fsApply").addEventListener("click", () => openSheet(false));
  if ($("fsBack")) $("fsBack").addEventListener("click", () => openSheet(false));
  const _renderChips = renderChips;
  renderChips = function () { _renderChips(); syncMore(); };

  // 모바일 보기: split(지도+목록) / map(지도 크게) / list(목록 크게)
  function mealListShort() {
    if (!PHONE || !window.TripLib) return false;
    if (TripLib.readMeal(localStorage).kind !== "slot") return false;
    return TripLib.showMealListFirst(current.length);
  }
  function syncMealCompact() {
    const on = mealListShort() && curMode() === "list" && !document.body.classList.contains("searching");
    document.body.classList.toggle("mealcompact", on);
  }
  function setViewMode(mode) {
    if (mode !== "list") document.body.classList.remove("searching");
    document.body.classList.toggle("listbig", mode === "list");
    document.body.classList.toggle("mapbig", mode === "map");
    document.querySelectorAll("#viewSeg [data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === mode)));
    if (mode !== "list") setTimeout(() => map.invalidateSize(), 60);
    if (mode === "list") { hideCard(); if (!(lastDrawn.rs === current && lastDrawn.full && lastDrawn.open === state.open && Date.now() - lastDrawn.t < 180000)) renderList(current); } // 이미 전체를 그렸으면 다시 그리지 않는다
    syncMealCompact();
  }
  window.addEventListener("resize", () => syncMealCompact());
  const setListBig = (on) => setViewMode(on ? "list" : "split");
  const curMode = () => (document.body.classList.contains("mapbig") ? "map" : document.body.classList.contains("listbig") ? "list" : "split");
  document.querySelectorAll("#viewSeg [data-view]").forEach((b) => b.addEventListener("click", () => setViewMode(b.dataset.view)));

  // ---- 이 지역 가게만 목록에
  const AreaCtl = L.Control.extend({
    options: { position: "topleft" },
    onAdd() {
      const b = L.DomUtil.create("button", "areabtn");
      b.type = "button"; b.textContent = "🔍 이 지역만 목록에";
      L.DomEvent.disableClickPropagation(b);
      b.setAttribute("aria-pressed", String(!!state.inView));
      L.DomEvent.on(b, "click", () => { state.inView = !state.inView; b.setAttribute("aria-pressed", String(state.inView)); renderList(current); if (state.inView) toast("지도를 움직이면 화면 안의 가게만 목록에 보여요"); });
      return b;
    },
  });
  if (!NOMAP) new AreaCtl().addTo(map);
  // 지도 위 '필터 N개 적용 중' 표시 — 지도만 크게 볼 때도 필터가 걸린 걸 알 수 있게. 누르면 필터 화면, ✕ 는 모두 해제
  const FilterCtl = L.Control.extend({
    options: { position: "topleft" },
    onAdd() {
      const d = L.DomUtil.create("div", "fctl");
      d.hidden = true;
      d.innerHTML = '<button type="button" class="fctl-t"></button><button type="button" class="fctl-x" aria-label="필터 모두 해제">✕ 해제</button>';
      L.DomEvent.disableClickPropagation(d);
      d.querySelector(".fctl-t").addEventListener("click", () => {
        if (USE_CARD && curMode() !== "split") setViewMode("split");
        $("panel").scrollTop = 0;
        if (typeof openSheet === "function") openSheet(true);
      });
      d.querySelector(".fctl-x").addEventListener("click", clearFilters);
      return d;
    },
  });
  if (!NOMAP) { new FilterCtl().addTo(map); syncFilterCtl(); }
  let inViewTimer;
  map.on("moveend zoomend", () => { if (state.inView) { clearTimeout(inViewTimer); inViewTimer = setTimeout(() => renderList(current), 150); } });

  // ---- 결과 전체 보기
  const FitCtl = L.Control.extend({
    options: { position: "bottomright" },
    onAdd() {
      const b = L.DomUtil.create("button", "fitbtn");
      b.type = "button"; b.title = "결과 전체 보기"; b.setAttribute("aria-label", "결과 전체 보기"); b.textContent = "⤢";
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, "click", () => { if (current.length) map.fitBounds(L.latLngBounds(current.map((r) => [r.lat, r.lng])).pad(0.08), { maxZoom: 15 }); });
      return b;
    },
  });
  if (!NOMAP) new FitCtl().addTo(map);

  // ---- 길게 누르기(또는 오른쪽 클릭): 여기 기준 가까운순 / 숙소로 저장
  const HOTEL_LS = "matzip:hotel";
  let hotel = null, hotelMarker = null, refMarker = null;
  try { hotel = JSON.parse(localStorage.getItem(HOTEL_LS) || "null"); } catch (e) { /* */ } if (!hotel || !Number.isFinite(hotel.lat) || !Number.isFinite(hotel.lng)) hotel = null;
  function refHotelSort() { return state.sort === "hotel" && hotel ? L.latLng(hotel.lat, hotel.lng) : null; }
  function drawHotel() {
    if (hotelMarker) { map.removeLayer(hotelMarker); hotelMarker = null; }
    const opt = document.querySelector('#sort option[value="hotel"]');
    if (hotel) {
      const dup = (window.MATZIP_OUR_HOTELS || []).some((h) => Math.abs(h.lat - hotel.lat) < 4e-4 && Math.abs(h.lng - hotel.lng) < 4e-4);
      if (!dup) hotelMarker = L.marker([hotel.lat, hotel.lng], { icon: L.divIcon({ className: "", html: '<div class="hotel-pin">🏨</div>', iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: 1500 })
        .bindPopup('<div class="ctx"><b>🏨 내 숙소</b><button data-ctx="hotelsort">숙소에서 가까운순</button><button data-ctx="hoteldel">숙소 지우기</button></div>').addTo(map);
      if (!opt) { const o = document.createElement("option"); o.value = "hotel"; o.textContent = "🏨 숙소에서 가까운순"; $("sort").appendChild(o); }
    } else if (opt) { if (state.sort === "hotel") { state.sort = "level"; $("sort").value = "level"; } opt.remove(); }
  }
  if (!NOMAP) drawHotel();
  if (!NOMAP && window.MATZIP_STREETS) {
    window.MATZIP_STREETS.forEach((s) => {
      L.marker([s.lat, s.lng], {
        icon: L.divIcon({ className: "ko-street", html: `<span>${esc(s.n)}</span>`, iconSize: [1, 1], iconAnchor: [0, 0] }),
        interactive: false, keyboard: false, zIndexOffset: -400,
      }).addTo(map);
    });
    const syncStreets = () => map.getContainer().classList.toggle("show-streets", map.getZoom() >= 14);
    map.on("zoomend", syncStreets);
    syncStreets();
    declutter();
  }
  // 우리 여행 숙소(확정, data/our_hotels.js): 항상 🏨 핀 + 호텔 근처 추천 페이지로
  const OURS = window.MATZIP_OUR_HOTELS || [];
  if (!NOMAP) OURS.forEach((h) => {
    L.marker([h.lat, h.lng], { keyboard: false, icon: L.divIcon({ className: "", html: `<div class="our-pin">🏨</div><span class="our-lbl">${esc(h.short)}</span>`, iconSize: [34, 34], iconAnchor: [17, 17] }), zIndexOffset: 1600, title: h.name })
      .bindPopup(`<div class="ctx"><b>🏨 ${esc(h.name)}</b><div class="ctx-sub">${esc(h.when)} · 우리 숙소</div><a class="ctx-a" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(h.name_ja || h.name)}&travelmode=transit" target="_blank" rel="noopener noreferrer">🧭 길찾기</a><button data-ctx="ournear" data-h="${esc(h.id)}">🍽 여기서 가까운 맛집 (목록)</button></div>`, { className: "ctxpop", autoPanPaddingTopLeft: L.point(10, 70), autoPanPaddingBottomRight: L.point(10, 30) })
      .addTo(map);
  });
  // 기준점(관광지·지도에서 고른 곳) 근처 추천
  let refName = "";
  function dropMeal() { // 앱이 건 끼니 조건만 풀고, 직접 누른 조건과 찾는 말은(찾느라 잠깐 풀린 것도) 남긴다
    const m = mineNow(), kq = state.q;
    clearFilters(true, true);
    MINE.forEach((k) => { state[k] = m[k]; }); SETS.forEach((k) => m[k].forEach((x) => state[k].add(x)));
    if (kq) { state.q = kq; $("q").value = kq; }
  }
  function setRefPoint(ll, label, planned) {
    if (mealListShort() || relaxed) { dropMeal(); } // 처음에 켜진 끼니 추천(호텔 둘레 5곳)이 남으면 어디를 골라도 그 5곳만 나온다
    if (watchId !== null) stopLocate();
    useNow(planned); searchRef = false;
    refName = label;
    if (refMarker) map.removeLayer(refMarker);
    if (!NOMAP) refMarker = L.marker(ll, { icon: L.divIcon({ className: "", html: `<div class="ref-pin">📍</div><span class="stop-lbl">${esc(label)}</span>`, iconSize: [30, 30], iconAnchor: [15, 28] }), zIndexOffset: 1500 }).addTo(map);
    state.me = ll; state.tripDay = null; state.sort = "level"; $("sort").value = "level"; $("sort").options[0].text = `${refShort(label).replace(/\s*근처$/, "")} 근처 추천순`;
    update();
    let n = current.filter((r) => r._d <= 1200).length;
    if (!n && state.openNow) { state.openNow = false; update(); n = current.filter((r) => r._d <= 1200).length; } // 밤에 관광지를 찾으면 다 닫혀 있다 → 닫은 곳도 보여 준다
    if (!NOMAP) map.setView(ll, 15, { animate: false });
    if (USE_CARD && curMode() === "map") setViewMode("split");
    if (!NOMAP) { const z = nearZoom(ll, 15); if (z < 15) map.setView(ll, z, { animate: false }); }
    if (state.inView && !NOMAP) renderList(current); // 목록은 '화면 안' 가게만 그린다 → 옮긴 화면으로 바로 다시
    const near1 = n ? null : current.reduce((a, r) => (r._d < (a ? a._d : Infinity) ? r : a), null);
    toast(n || !near1 ? `📍 ${/근처$/.test(label) ? label : label + " 근처"}: 걸어서 15분 안 ${n}곳 (좋은 곳 먼저) — 다시 누르면 📍 해제` : `📍 ${label} 걸어서 15분 안에는 없어요. 가장 가까운 곳이 ${(near1._d / 1000).toFixed(1)}km예요`);
  }
  map.on("contextmenu", (e) => {
    L.popup({ closeButton: true, className: "ctxpop" }).setLatLng(e.latlng)
      .setContent(`<div class="ctx"><div class="ctx-h">📌 동선에 추가</div><div class="ctx-days">${trip.days.slice(0, 6).map((d) => `<button data-ctx="stop" data-day="${d.id}" class="${(state.tripDay || trip.sel) === d.id ? "on" : ""}">${esc(dayLabel(d))}</button>`).join("")}<button data-ctx="stop" data-day="new">＋ 새 일차</button></div><button data-ctx="hotel">🏨 여기를 숙소로 저장</button><button data-ctx="here">📍 여기 기준으로 가까운순</button></div>`)
      .openOn(map);
    map._ctxLatLng = e.latlng;
  });
  map.getContainer().addEventListener("click", (e) => {
    const t = e.target.closest("[data-ctx]");
    if (!t) return;
    const ll = map._ctxLatLng;
    if (t.dataset.ctx === "here" && ll) { setRefPoint(ll, "선택한 곳"); map.closePopup(); }
    if (t.dataset.ctx === "here-old" && ll) {
      if (watchId !== null) stopLocate();
      if (refMarker) map.removeLayer(refMarker);
      refMarker = L.marker(ll, { icon: L.divIcon({ className: "", html: '<div class="ref-pin">📍</div>', iconSize: [30, 30], iconAnchor: [15, 28] }), zIndexOffset: 1500 }).addTo(map);
      state.me = ll; state.sort = "level"; $("sort").value = "level"; $("sort").options[0].text = "근처 추천순";
      map.closePopup(); update(); if (curMode() === "map") setViewMode("split");
      toast("선택한 곳에서 가까운 순으로 정렬했어요");
    }
    if (t.dataset.ctx === "stop" && ll) {
      const day = addStop({ n: "지도에서 고른 곳", lat: ll.lat, lng: ll.lng }, t.dataset.day);
      const st = day.stops[day.stops.length - 1];
      map.closePopup(); toast(`${dayLabel(day)}에 추가했어요 — 🧳 내 동선에서 이름·순서를 바꿀 수 있어요`);
      // 주소로 이름 붙이기 (OpenStreetMap)
      fetch("https://nominatim.openstreetmap.org/reverse?" + new URLSearchParams({ lat: ll.lat, lon: ll.lng, format: "json", zoom: "17", namedetails: "1", "accept-language": "ko,en,ja" }))
        .then((res) => res.json()).then((x) => {
          const nd = x.namedetails || {}, ad = x.address || {};
          const nm = nd["name:ko"] || nd["name:en"] || x.name || ad.attraction || ad.tourism || ad.building || ad.neighbourhood || ad.quarter || ad.suburb;
          if (nm && st.n === "지도에서 고른 곳") { st.n = String(nm).slice(0, 40) + " 근처"; saveTrip(); if (state.tripDay === day.id) update(); if (tdlg.open) renderTrip(); }
        }).catch(() => {});
    }
    if (t.dataset.ctx === "hotel" && ll) {
      hotel = { lat: ll.lat, lng: ll.lng, name: "숙소" };
      try { localStorage.setItem(HOTEL_LS, JSON.stringify(hotel)); } catch (err) { /* */ }
      map.closePopup(); drawHotel(); toast("숙소를 저장했어요 — 정렬에서 '숙소에서 가까운순'을 고르세요");
    }
    const oh = t.dataset.h && OURS.find((h) => h.id === t.dataset.h);
    if (t.dataset.ctx === "ournear" && oh) { map.closePopup(); setRefPoint(L.latLng(oh.lat, oh.lng), oh.short); }
    if (t.dataset.ctx === "hotelsort") { state.sort = "hotel"; $("sort").value = "hotel"; map.closePopup(); update(); if (curMode() === "map") setViewMode("split"); }
    if (t.dataset.ctx === "hoteldel") { hotel = null; try { localStorage.removeItem(HOTEL_LS); } catch (err) { /* */ } map.closePopup(); drawHotel(); update(); }
  });

  // ================================================================ 내 여행 동선
  // 숙소 + 일차별 경유지(관광지)를 저장해 두고, 고른 날 동선 근처 맛집만 보기. 링크로 일행 폰에 공유.
  const TRIP_LS = "matzip:trip";
  let trip = { days: [], radius: 800, withHotel: true, sel: null };
  const mealLabel = (t) => (t === "12:30" ? "점심 12:30" : t === "19:00" ? "저녁 19:00" : t);
  let tripRaw = localStorage.getItem(TRIP_LS);
  trip = Object.assign(trip, TripLib.readTrip(localStorage));
  const saveTrip = () => { try { tripRaw = JSON.stringify(trip); localStorage.setItem(TRIP_LS, tripRaw); } catch (e) { /* */ } };
  // 다른 탭·다른 페이지에서 바뀐 동선을 다시 읽는다
  function syncTrip() {
    const raw = localStorage.getItem(TRIP_LS);
    if (raw === tripRaw) return false;
    tripRaw = raw;
    trip = Object.assign({ days: [], radius: 800, withHotel: true, sel: null }, TripLib.readTrip(localStorage));
    if (state.tripDay && !trip.days.some((d) => d.id === state.tripDay)) state.tripDay = null;
    return true;
  }
  function resync() {
    const ids = [...syncSet(fav, LS.fav), ...syncSet(vis, LS.vis)], moved = syncTrip();
    if (!ids.length && !moved) return;
    ids.forEach((id) => { const m = markers.get(id), r = R.find((x) => x.id === id); if (m && r) m.setIcon(pinIcon(r)); });
    update();
  }
  // 켜 둔 화면으로 돌아왔는데 보던 끼니가 지났으면 새로 연 것과 같은 끼니로 맞춘다
  function rollMeal() {
    const tt = !link && state.when && targetTime(), now = jstNow();
    if (!tt || !tt.time || tt.date > now.date || (tt.date === now.date && toMin(tt.time) >= now.min)) return;
    if (state.me) { useNow(); update(); return; }
    if (!window.TripLib || ($("pcard") && !$("pcard").hidden)) return;
    const meal = bootMeal(); applySlot(meal); applyHere(meal); update();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) rollMeal(); });
  window.addEventListener("pageshow", (e) => { if (e.persisted) { resync(); rollMeal(); renderList(current); } }); // 뒤로 가기로 그대로 되살아난 화면
  window.addEventListener("storage", (e) => { if (!e.key || [LS.fav, LS.vis, TRIP_LS].includes(e.key)) resync(); });
  const LM = window.MATZIP_LANDMARKS || [];
  const dm = (a, b) => { const dy = (a.lat - b.lat) * 111000, dx = (a.lng - b.lng) * 111000 * Math.cos((a.lat * Math.PI) / 180); return Math.hypot(dx, dy); };
  const dayById = (id) => trip.days.find((d) => d.id === id);
  const fmtDate = (s) => { const dt = new Date(s + "T00:00:00"); return `${dt.getMonth() + 1}/${dt.getDate()}(${"일월화수목금토"[dt.getDay()]})`; };
  // 'N일차'는 여행 날짜 기준(첫 체크인 날 = 1일차)으로 상세계획과 맞춤. 여행 밖 날짜는 날짜만, 날짜 없는 일차는 '동선 N'
  const TRIP0 = OURS.length ? OURS.reduce((a, h) => (h.ci < a ? h.ci : a), "9") : null;
  const TRIP1 = OURS.length ? OURS.reduce((a, h) => (h.co > a ? h.co : a), "") : null;
  const dayLabel = (d) => {
    if (!d.date) return `동선 ${trip.days.indexOf(d) + 1}`;
    if (TRIP0 && d.date >= TRIP0 && d.date <= TRIP1) return `${Math.round((new Date(d.date + "T00:00:00") - new Date(TRIP0 + "T00:00:00")) / 864e5) + 1}일차 ${fmtDate(d.date)}`;
    return TRIP0 ? fmtDate(d.date) : `${trip.days.indexOf(d) + 1}일차 ${fmtDate(d.date)}`;
  };
  const saveHotel = () => { try { hotel ? localStorage.setItem(HOTEL_LS, JSON.stringify(hotel)) : localStorage.removeItem(HOTEL_LS); } catch (e) { /* */ } if (!NOMAP) drawHotel(); };
  // 숙소는 그날 경유지 중 하나라도 3km 안에 있을 때만 포함 (오사카 숙소 근처 가게가 교토 당일치기 목록을 채우지 않게)
  // 그날의 숙소: 직접 저장한 숙소 > 날짜에 맞는 우리 호텔(data/our_hotels.js, 체크인~체크아웃 날)
  function ourHotelOn(dt) {
    if (!dt) return null;
    const h = OURS.find((x) => dt >= x.ci && dt < x.co) || OURS.find((x) => dt === x.co);
    return h ? { lat: h.lat, lng: h.lng, name: h.short } : null;
  }
  function dayHotel(day) {
    const our = ourHotelOn(day && day.date);
    if (hotel && (!our || dm(hotel, our) < 20000)) return hotel;
    return our || hotel;
  }
  const hotelOnDay = (day) => { const hh = dayHotel(day); return !!(trip.withHotel && hh && (!day.stops.length || day.stops.some((s) => dm(s, hh) <= 3000))); };
  function tripPoints(day) {
    const pts = day.stops.map((s, i) => ({ ...s, i }));
    const hh = dayHotel(day);
    if (hotelOnDay(day)) pts.push({ n: hh.name || "숙소", lat: hh.lat, lng: hh.lng, i: 999, hotel: true });
    return pts;
  }
  // 그날 휴무인가 (요일 휴무 + 공휴일 휴무)
  function closedOn(r, dateStr) {
    if (!dateStr) return false;
    if (window.TripLib) return TripLib.dayStatus(r, dateStr).s === "x";
    const di = dayInfo(r, dateStr);
    return !!di && Array.isArray(di.ivs) && di.ivs.length === 0;
  }
  // 그날 그 시각에 들어갈 수 있나. 영업시간 모르면 null. 연말 확인(w)은 그 시각 영업이면 남긴다.
  function openAt(r, dateStr, min) {
    if (window.TripLib) {
      const st = TripLib.dayStatus(r, dateStr, min);
      if (st.s === "q") return null;
      const e = st.s !== "x" ? TripLib.lastCall(r, dateStr, st, min) : null; // 주문이 끝난 집은 여는 곳으로 치지 않는다
      return st.s !== "x" && !(e && e.lo && min >= toMin(e.lo));
    }
    const di = dayInfo(r, dateStr);
    if (!di || !Array.isArray(di.ivs)) return null;
    const los = di.k ? (r.lo_week || {})[di.k] || [] : [];
    return di.ivs.some(([o, c], i) => { const end = los[i] ? toMin(los[i]) : toMin(c) - 30; return min >= toMin(o) && min < end; });
  }
  // 기준 시각: 동선 일차(날짜) > '언제?' 선택 > 지금(null)
  const WHEN = {
    "today-l": { off: 0, time: "12:30", label: "오늘 점심" },
    "today-d": { off: 0, time: "19:00", label: "오늘 저녁" },
    "tmr-l": { off: 1, time: "12:30", label: "내일 점심" },
    "tmr-d": { off: 1, time: "19:00", label: "내일 저녁" },
  };
  (window.TripLib ? TripLib.CLOCK : [
    ["2026-12-27", "19:00", "12/27 저녁"],
    ["2026-12-28", "19:00", "12/28 저녁"],
    ["2026-12-29", "12:30", "12/29 점심"],
    ["2026-12-29", "19:00", "12/29 저녁"],
    ["2026-12-30", "12:30", "12/30 점심"],
    ["2026-12-30", "19:00", "12/30 저녁"],
    ["2026-12-31", "12:30", "12/31 점심"],
    ["2026-12-31", "19:00", "12/31 저녁"],
  ]).forEach(([date, time, label]) => { WHEN["d" + date + time] = { date, time, label }; });
  function fillWhen() {
    const sel = $("when");
    if (!sel) return;
    const now = jstNow();
    const md = `${Number(now.date.slice(5, 7))}/${Number(now.date.slice(8, 10))}`;
    if (sel.options[0]) sel.options[0].textContent = `🕐 ${md} 지금`;
    Object.entries(WHEN).forEach(([k, w]) => {
      if (!w.date || sel.querySelector(`option[value="${k}"]`)) return;
      const o = document.createElement("option");
      o.value = k;
      o.textContent = "🕐 " + w.label;
      sel.appendChild(o);
    });
  }
  fillWhen();
  const WORD_AT = { 아침: ["08:45", "아침"], 점심: ["12:30", "점심"], 저녁: ["18:30", "저녁"], 심야영업: ["23:30", "야식"] };
  let wordMemo = { q: null, w: null };
  function wordTime() {
    if (!state.q) return null;
    if (wordMemo.q !== state.q) wordMemo = { q: state.q, w: WORD_AT[termsOf(state.q).find((t) => WORD_AT[t])] || null };
    const w = wordMemo.w; if (!w) return null;
    const n = jstNow(), base = WHEN[state.when], d0 = new Date(n.date + "T00:00:00");
    if (w[1] === "야식" && n.min < 300 && (!base || resolveWhen(base).date === n.date)) return null; // 자정 넘어 찾는 야식은 오늘 밤 23:30이 아니라 지금
    if (w[1] === "아침" && n.min >= 660 && n.date < "2026-12-31" && (!base || resolveWhen(base).date === n.date)) { d0.setDate(d0.getDate() + 1); const t = ymd(d0); return { date: t, time: w[0], label: `${fmtDate(t)} 아침` }; } // 오늘 아침이 지났으면 내일 아침
    if (base && base.date) return base.date === n.date && toMin(w[0]) <= n.min ? null : { date: base.date, time: w[0], label: `${fmtDate(base.date)} ${w[1]}` };
    if (base) d0.setDate(d0.getDate() + (base.off || 0));
    const ds = ymd(d0);
    if (ds === n.date && toMin(w[0]) <= n.min) return null; // 이미 그 시각이 지났으면 지금 기준
    return { date: ds, time: w[0], label: `${fmtDate(ds)} ${w[1]}` };
  }
  function targetTime() {
    const wt = wordTime(); if (wt) return wt;
    const w = WHEN[state.when];
    if (w && w.date) return { date: w.date, time: w.time, label: w.label };
    if (w) {
      const d = new Date(jstNow().date + "T00:00:00"); d.setDate(d.getDate() + w.off);
      return { date: ymd(d), time: w.time, label: w.label };
    }
    const day = state.tripDay && dayById(state.tripDay);
    if (day && day.date && day.date !== jstNow().date) return { date: day.date, time: day.meal || "", label: fmtDate(day.date) + (day.meal ? " " + day.meal : "") };
    return null;
  }
  // 계획한 날/시각의 영업 표시
  function planStatus(r) {
    const tt = targetTime();
    if (!tt) return null;
    const md = tt.time ? tt.label : fmtDate(tt.date);
    if (window.TripLib) {
      const ds = TripLib.dayStatus(r, tt.date, tt.time ? toMin(tt.time) : null);
      if (ds.s === "x") return { s: "off", t: `${md} ${ds.t}` };
      if (ds.s === "w" || ds.s === "q") return { s: "warn", t: `${md} ${ds.t}` };
      const at = tt.time ? toMin(tt.time) : null, e = at != null ? TripLib.lastCall(r, tt.date, ds, at) : null;
      if (e && e.lo && toMin(e.lo) <= at) return { s: "off", t: `${md} 주문 끝 · 마지막 주문 ${fmtT(toMin(e.lo))}` };
      const hrs = e && e.open === "00:00" && toMin(e.close) >= 1440 ? "24시간" : e ? `${e.open}~${fmtT(toMin(e.close))}${e.lo ? ` · 주문 ~${fmtT(toMin(e.lo))}` : ""}` : ds.t;
      return ds.u ? { s: "open", t: `${md} · 평소 영업 ${hrs} · 연말 공지 못 찾음`, warn: true } : { s: "open", t: `${md} · 영업 ${hrs}` };
    }
    const di = dayInfo(r, tt.date);
    if (!di || di.ivs === null || di.ivs === undefined) return { s: "warn", t: `${md} 영업시간 확인 필요` };
    if (!di.ivs.length) return { s: "off", t: `${md} 휴무${di.why ? " · " + di.why : ""}` };
    if (tt.time) { const ok = openAt(r, tt.date, toMin(tt.time)); return ok ? { s: "open", t: `${md} 영업` } : { s: "off", t: `${md}엔 영업 안 함` }; }
    return { s: "open", t: `${md} ${di.ivs.map(([o, c]) => `${o}–${fmtT(toMin(c))}`).join(", ")}${di.why ? " · " + di.why : ""}` };
  }
  let tripClosedN = 0, tripMealN = 0, tripRad = null;
  // 경유지 근처에 가게가 5곳 미만이면 그 경유지만 1.2km(걸어서 약 15분)로 넓힘
  function computeTripRad(day) {
    const m = new Map();
    tripPoints(day).forEach((p) => { const n = R.filter((r) => dm(r, p) <= trip.radius).length; m.set(p.i, n < 5 && trip.radius < 1200 ? 1200 : trip.radius); });
    return m;
  }
  function tripKeep(r) {
    const day = dayById(state.tripDay);
    if (!day) return true;
    let best = null;
    for (const p of tripPoints(day)) {
      const d = dm(r, p), rad = (tripRad && tripRad.get(p.i)) || trip.radius;
      if (d <= rad && (!best || d < best.d)) best = { n: p.n, d, i: p.i, hotel: !!p.hotel };
    }
    r._trip = best;
    if (!best) return false;
    if (closedOn(r, day.date)) { tripClosedN++; return false; }
    if (day.date && day.meal && openAt(r, day.date, toMin(day.meal)) === false) { tripMealN++; return false; }
    return true;
  }
  const tripGrouped = () => !!state.tripDay && state.sort === "level" && !state.me && !refHotelSort();

  // 지도: 번호 핀 + 점선 경로 + 반경 원
  let tripLayer = null;
  function drawTrip() {
    if (NOMAP) return;
    if (tripLayer) { map.removeLayer(tripLayer); tripLayer = null; }
    const day = dayById(state.tripDay);
    if (!day) return;
    tripLayer = L.layerGroup();
    const ring = (ll) => L.circle(ll, { radius: trip.radius, color: "#1a73e8", weight: 1, opacity: 0.55, fillOpacity: 0.05, interactive: false }).addTo(tripLayer);
    day.stops.forEach((s, i) => {
      ring([s.lat, s.lng]);
      L.marker([s.lat, s.lng], { interactive: false, zIndexOffset: 1800,
        icon: L.divIcon({ className: "", html: `<div class="stop-pin">${i + 1}</div><span class="stop-lbl">${esc(s.n)}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] }) }).addTo(tripLayer);
    });
    const hh = dayHotel(day);
    if (hotelOnDay(day)) ring([hh.lat, hh.lng]);
    const line = day.stops.map((s) => [s.lat, s.lng]);
    if (hotelOnDay(day)) { line.unshift([hh.lat, hh.lng]); line.push([hh.lat, hh.lng]); }
    if (line.length > 1) L.polyline(line, { color: "#1a73e8", weight: 3, opacity: 0.7, dashArray: "6 8", interactive: false }).addTo(tripLayer);
    tripLayer.addTo(map);
  }
  function fitTrip() {
    const day = dayById(state.tripDay);
    if (NOMAP || !day) return;
    const hh = dayHotel(day);
    const pts = day.stops.length ? day.stops : hh ? [hh] : [];
    if (pts.length) map.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])).pad(0.15), { maxZoom: 15, paddingTopLeft: [20, 110], paddingBottomRight: [70, 70] });
  }
  // 구간별 길찾기 (가까우면 도보, 멀면 대중교통)
  function dayLegs(day) {
    const pts = day.stops.map((s, i) => ({ ...s, tag: String(i + 1) }));
    const hh = dayHotel(day);
    if (hotelOnDay(day) && pts.length) { pts.unshift({ ...hh, tag: "🏨" }); pts.push({ ...hh, tag: "🏨" }); }
    const legs = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], d = dm(a, b);
      legs.push({ label: `${a.tag}→${b.tag}`, url: `https://www.google.com/maps/dir/?api=1&origin=${a.lat.toFixed(5)},${a.lng.toFixed(5)}&destination=${b.lat.toFixed(5)},${b.lng.toFixed(5)}&travelmode=${d < 1300 ? "walking" : "transit"}`, walk: d < 1300 });
    }
    return legs;
  }
  function dayRouteUrl(day) {
    const pts = day.stops.map((s) => `${s.lat.toFixed(5)},${s.lng.toFixed(5)}`);
    if (!pts.length) return null;
    const hh = hotelOnDay(day) ? dayHotel(day) : null;
    const h = hh ? `${hh.lat.toFixed(5)},${hh.lng.toFixed(5)}` : null;
    const origin = h || pts[0], dest = h || pts[pts.length - 1];
    const way = h ? pts : pts.slice(1, -1);
    return "https://www.google.com/maps/dir/?api=1&origin=" + origin + "&destination=" + dest + (way.length ? "&waypoints=" + encodeURIComponent(way.slice(0, 9).join("|")) : "");
  }

  // 장소 검색: 주요 관광지(내장) + OpenStreetMap 검색(호텔·주소 등). "34.67, 135.50" 좌표도 됨
  async function geoSearch(q) {
    const g3 = q.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    const m = g3 || q.match(/(-?\d{1,3}\.\d+)\s*[,\s]\s*(-?\d{1,3}\.\d+)/);
    if (m) return [{ n: /google|goo\.gl/.test(q) ? "구글맵 링크의 장소" : "직접 입력한 좌표", lat: +m[1], lng: +m[2], d: `${(+m[1]).toFixed(5)}, ${(+m[2]).toFixed(5)}` }];
    if (/goo\.gl|maps\.app/.test(q)) throw new Error("short");
    const nq = norm(q).replace(/\s+/g, "");
    const local = LM.filter((x) => norm(x.n).replace(/\s+/g, "").includes(nq) || x.ja.includes(q.trim())).map((x) => ({ n: x.n, lat: x.lat, lng: x.lng, d: "주요 관광지" }));
    let remote = [];
    try {
      const u = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({ q, format: "json", limit: "6", countrycodes: "jp", namedetails: "1", "accept-language": "ko,en,ja", viewbox: "134.9,35.2,136.1,34.3", bounded: "1" });
      const res = await fetch(u, { headers: { Accept: "application/json" } });
      remote = (await res.json()).map((x) => {
        const nd = x.namedetails || {};
        const nm = nd["name:ko"] || nd["name:en"] || x.name || x.display_name.split(",")[0];
        const sub = nm !== (nd.name || x.name) && (nd.name || x.name) ? (nd.name || x.name) + " · " : "";
        return { n: String(nm).slice(0, 40), lat: +x.lat, lng: +x.lon, d: (sub + x.display_name.split(",").slice(1, 3).join(",")).trim() };
      });
    } catch (e) { if (!local.length) throw e; }
    const all = [];
    [...local, ...remote].forEach((x) => { if (!all.some((y) => (y.n === x.n || norm(y.n) === norm(x.n)) && dm(x, y) < 400)) all.push(x); });
    return all.slice(0, 10);
  }

  // ---- 동선 화면 (대화상자)
  const tdlg = document.createElement("dialog");
  tdlg.id = "tripDlg"; tdlg.className = "dlg trip";
  document.body.appendChild(tdlg);
  let tAdd = null, tFor = "stop", tRes = [], tLmReg = null, tMsg = "", tUndo = null;
  function tripSelDay() { if (!dayById(trip.sel)) trip.sel = trip.days[0] ? trip.days[0].id : null; return dayById(trip.sel); }
  function renderTrip() {
    const day = tripSelDay();
    const lmReg = tLmReg || (day && day.stops.length ? nearestRegion(day.stops[day.stops.length - 1]) : "osaka");
    const searchBox = (forWhat) => `<div class="t-search"><input type="search" id="tq" placeholder="${forWhat === "hotel" ? "호텔 이름 (예: Cross Hotel Osaka)" : "관광지·역·주소 (예: 오사카성, 渡月橋)"}" autocomplete="off" enterkeyhint="search"><button type="button" data-t="search-go">찾기</button></div>
      ${forWhat === "hotel" ? '<p class="cnote">영문·일본어 이름이 잘 찾아져요. 구글맵 주소창 링크나 좌표(34.67, 135.50)를 붙여 넣어도 돼요.</p>' : ""}
      <div class="t-res">${tMsg ? `<p class="cnote">${esc(tMsg)}</p>` : ""}${tRes.map((x, i) => `<button type="button" data-t="pick" data-i="${i}"><b>${esc(x.n)}</b><small>${esc(x.d || "")}</small></button>`).join("")}</div>`;
    tdlg.innerHTML = `
      <div class="trip-h"><h3>🧳 내 여행 동선</h3><button type="button" class="xbtn" data-t="close" aria-label="닫기">✕</button></div>
      <section class="t-sec">
        <div class="t-row"><b>🏨 숙소</b><span class="t-hn">${hotel ? esc(hotel.name || "지도에서 고른 곳") : OURS.length ? `자동: 날짜별 우리 호텔 <small>(${OURS.map((h) => `${esc(h.city)} ${esc(h.short)}`).join(" · ")})</small>` : "아직 없음"}</span>${hotel ? '<button type="button" class="t-ic" data-t="hotel-rename" aria-label="숙소 이름 바꾸기">✏️</button>' : ""}</div>
        <div class="t-btns"><button type="button" data-t="hotel-search">🔎 이름으로 찾기</button><button type="button" data-t="hotel-here">📍 지금 위치로</button>${hotel ? '<button type="button" data-t="hotel-del">지우기</button>' : ""}</div>
        ${tAdd === "search" && tFor === "hotel" ? searchBox("hotel") : ""}
        ${NOMAP ? "" : '<p class="cnote">지도를 길게 눌러 "숙소로 저장"해도 돼요.</p>'}
        <p class="cnote"><a href="plan.html">📅 날짜별 전체 일정은 상세계획 페이지 →</a></p>
      </section>
      <div class="t-tabs">${trip.days.map((d) => `<button type="button" data-t="day" data-id="${d.id}" aria-pressed="${d === day}">${esc(dayLabel(d))}</button>`).join("")}<button type="button" data-t="day-add">＋ 일차</button></div>
      ${day ? `<section class="t-sec">
        <label class="t-date">날짜 <input type="date" data-t="date" value="${esc(day.date || "")}"></label>
        <span class="cnote">날짜를 넣으면 그날 쉬는 가게는 빼고 보여요</span>
        <ol class="t-stops">${(() => { const legs = window.TripLib ? TripLib.legMinutes(day.stops) : []; return day.stops.map((s, i) => `<li><span class="no">${i + 1}</span><span class="nm">${esc(s.n)}${s.kind === "meal" ? " · 식사" : ""}${legs[i] ? ` <small>다음까지 ${legs[i].min}분</small>` : ""}</span><button type="button" data-t="rename" data-i="${i}" aria-label="이름 바꾸기">✏️</button><button type="button" data-t="up" data-i="${i}" aria-label="위로" ${i ? "" : "disabled"}>↑</button><button type="button" data-t="down" data-i="${i}" aria-label="아래로" ${i < day.stops.length - 1 ? "" : "disabled"}>↓</button><button type="button" class="del" data-t="del" data-i="${i}" aria-label="삭제">🗑</button></li>`).join("") || '<li class="t-empty">아직 장소가 없어요 — 아래에서 추가하세요.</li>'; })()}</ol>
        ${tUndo && tUndo.day === day.id ? `<div class="t-undo">'${esc(tUndo.stop.n)}' 삭제함 <button type="button" data-t="undo">되돌리기</button></div>` : ""}
        <div class="t-btns"><button type="button" data-t="add-lm" aria-pressed="${tAdd === "lm"}">＋ 주요 관광지</button><button type="button" data-t="add-search" aria-pressed="${tAdd === "search" && tFor === "stop"}">🔎 장소 검색</button></div>
        ${tAdd === "lm" ? `<div class="t-lmreg">${Object.entries(D.regions).map(([k, v]) => `<button type="button" data-t="lmreg" data-k="${k}" aria-pressed="${k === lmReg}">${esc(v.ko)}</button>`).join("")}</div>
          <div class="t-lm">${LM.map((x, i) => [x, i]).filter(([x]) => x.r === lmReg).map(([x, i]) => `<button type="button" data-t="lm" data-i="${i}" class="${day.stops.some((s) => s.n === x.n) ? "on" : ""}">${esc(x.n)}</button>`).join("")}</div>` : ""}
        ${tAdd === "search" && tFor === "stop" ? searchBox("stop") : ""}
        <div class="t-meal"><b>식사 시간</b>${["", "12:30", "19:00"].map((v) => `<button type="button" data-t="meal" data-v="${v}" aria-pressed="${(day.meal || "") === v}" ${day.date ? "" : "disabled"}>${v ? mealLabel(v) : "상관없음"}</button>`).join("")}<label class="t-time">직접 <input type="time" data-t="mealtime" step="900" value="${esc(day.meal && !["12:30", "19:00"].includes(day.meal) ? day.meal : "")}" ${day.date ? "" : "disabled"}></label>
          <span class="cnote">${day.date ? "그날 그 시각에 영업 중(라스트오더 전)인 곳만 보여요" : "날짜를 넣으면 고를 수 있어요"}</span></div>
        <button type="button" class="cta book t-go" data-t="go" ${day.stops.length || dayHotel(day) ? "" : "disabled"}>🍽 ${esc(dayLabel(day))} 동선 근처 맛집 보기</button>
        ${dayLegs(day).length ? `<div class="t-legs"><b>구간 길찾기</b>${dayLegs(day).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${l.walk ? "🚶" : "🚃"} ${esc(l.label)}</a>`).join("")}</div>` : ""}
        <div class="t-btns"><button type="button" data-t="day-del">이 일차 삭제</button></div>
      </section>` : '<p class="cnote t-sec">＋ 일차를 눌러 첫날을 만들어 보세요. 일차마다 갈 곳(관광지)을 넣어 두면 그 근처 맛집만 골라 볼 수 있어요.</p>'}
      <details class="t-adv"><summary>반경·숙소 포함 설정 (지금 ${trip.radius < 1000 ? trip.radius + "m" : trip.radius / 1000 + "km"})</summary><section class="t-sec t-opt">
        <span>동선에서</span>${[500, 800, 1200].map((v) => `<button type="button" data-t="rad" data-v="${v}" aria-pressed="${trip.radius === v}">${v < 1000 ? v + "m" : v / 1000 + "km"}</button>`).join("")}<span class="cnote">(${Math.round(trip.radius / 80)}분 걷는 거리)</span>
        <label class="t-chk"><input type="checkbox" data-t="withhotel" ${trip.withHotel ? "checked" : ""}> 숙소 근처도 포함 <small>(그날 갈 곳에서 3km 안일 때만)</small></label>
      </section></details>
      <div class="dlgbtns">${state.tripDay ? '<button type="button" data-t="off">동선 필터 끄기</button>' : ""}<button type="button" data-t="share">📤 일행에게 동선 보내기</button><button type="button" class="cta" data-t="close">닫기</button></div>`;
    if (tAdd === "search") setTimeout(() => { const q = $("tq"); if (q && !tRes.length) q.focus(); }, 30);
  }
  function nearestRegion(p) {
    let best = null;
    LM.forEach((x) => { const d = dm(p, x); if (!best || d < best.d) best = { d, r: x.r }; });
    return best ? best.r : "osaka";
  }
  function openTrip() { if (!trip.days.length) { trip.days.push({ id: "d" + Date.now(), date: "", stops: [] }); trip.sel = trip.days[0].id; saveTrip(); } tAdd = null; tRes = []; tMsg = ""; renderTrip(); tdlg.showModal(); sheetShown(); }
  function addStop(p, dayId) {
    let day = dayId === "new" ? null : dayId ? dayById(dayId) : tripSelDay();
    if (!day) { day = { id: "d" + Date.now(), date: "", stops: [] }; trip.days.push(day); }
    trip.sel = day.id;
    day.stops.push({ n: p.n, lat: +(+p.lat).toFixed(6), lng: +(+p.lng).toFixed(6) });
    if (window.TripLib) day.stops = TripLib.orderStops(day.stops);
    saveTrip();
    if (state.tripDay === day.id) update();
    return day;
  }
  async function runSearch() {
    const q = ($("tq") && $("tq").value.trim()) || "";
    if (!q) return;
    tMsg = "찾는 중…"; tRes = []; renderTrip(); $("tq").value = q;
    try { tRes = await geoSearch(q); tMsg = tRes.length ? "" : "못 찾았어요 — 일본어·영문 이름이나 주소로 다시 찾아 보세요. 지도 길게 누르기로도 추가할 수 있어요."; }
    catch (e) { tMsg = e && e.message === "short" ? "짧은 구글맵 링크(maps.app.goo.gl)는 열 수 없어요 — 구글맵에서 장소를 길게 눌러 나오는 좌표(예: 34.67, 135.50)를 붙여 넣거나 영문 이름으로 찾아 주세요." : "검색이 안 돼요(인터넷 확인). 주요 관광지 목록이나 지도 길게 누르기를 써 주세요."; }
    renderTrip(); if ($("tq")) $("tq").value = q;
  }
  tdlg.addEventListener("close", () => sheetGone());
  tdlg.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "tq") { e.preventDefault(); runSearch(); } });
  tdlg.addEventListener("change", (e) => {
    const t = e.target.closest("[data-t]");
    if (!t) return;
    const day = tripSelDay();
    if (t.dataset.t === "date" && day) { day.date = t.value; saveTrip(); renderTrip(); if (state.tripDay === day.id) update(); }
    if (t.dataset.t === "withhotel") { trip.withHotel = t.checked; saveTrip(); if (state.tripDay) update(); }
    if (t.dataset.t === "mealtime" && day) { day.meal = t.value || ""; saveTrip(); renderTrip(); if (state.tripDay === day.id) update(); }
  });
  tdlg.addEventListener("click", (e) => {
    if (e.target === tdlg) { tdlg.close(); return; }
    const t = e.target.closest("[data-t]");
    if (!t || t.tagName === "INPUT") return;
    const a = t.dataset.t, day = tripSelDay(), i = +t.dataset.i;
    if (a === "close") { tdlg.close(); return; }
    if (a === "hotel-search") { tAdd = tAdd === "search" && tFor === "hotel" ? null : "search"; tFor = "hotel"; tRes = []; tMsg = ""; }
    if (a === "hotel-here") {
      if (!navigator.geolocation) { toast("이 기기에선 위치를 쓸 수 없어요"); return; }
      navigator.geolocation.getCurrentPosition((p) => { hotel = { lat: p.coords.latitude, lng: p.coords.longitude, name: "숙소(현재 위치)" }; saveHotel(); renderTrip(); toast("지금 위치를 숙소로 저장했어요"); if (state.tripDay) update(); },
        () => toast("위치 권한이 없어요 — 이름으로 찾거나 지도를 길게 눌러 주세요"), { enableHighAccuracy: true, timeout: 10000 });
      return;
    }
    if (a === "hotel-del") { hotel = null; saveHotel(); if (state.tripDay) update(); }
    if (a === "hotel-rename" && hotel) { const nm = prompt("숙소 이름", hotel.name || ""); if (nm && nm.trim()) { hotel.name = nm.trim().slice(0, 40); saveHotel(); if (state.tripDay) update(); } }
    if (a === "day") { trip.sel = t.dataset.id; tAdd = null; saveTrip(); }
    if (a === "day-add") { const d = { id: "d" + Date.now(), date: "", stops: [] }; const last = trip.days[trip.days.length - 1]; if (last && last.date) { const n = new Date(last.date + "T00:00:00"); n.setDate(n.getDate() + 1); d.date = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; } trip.days.push(d); trip.sel = d.id; tAdd = "lm"; saveTrip(); }
    if (a === "day-del" && day) { if (!confirm(`${dayLabel(day)}을(를) 지울까요?`)) return; if (state.tripDay === day.id) state.tripDay = null; trip.days = trip.days.filter((d) => d !== day); trip.sel = null; saveTrip(); update(); }
    if (a === "add-lm") { tAdd = tAdd === "lm" ? null : "lm"; }
    if (a === "add-search") { tAdd = tAdd === "search" && tFor === "stop" ? null : "search"; tFor = "stop"; tRes = []; tMsg = ""; }
    if (a === "lmreg") { tLmReg = t.dataset.k; }
    if (a === "lm" && day) { const x = LM[i]; if (day.stops.some((s) => s.n === x.n)) { day.stops = day.stops.filter((s) => s.n !== x.n); saveTrip(); if (state.tripDay === day.id) update(); } else addStop(x); }
    if (a === "search-go") { runSearch(); return; }
    if (a === "pick") {
      const x = tRes[i];
      if (!x) return;
      if (tFor === "hotel") { hotel = { lat: x.lat, lng: x.lng, name: x.n }; saveHotel(); toast(`숙소: ${x.n}`); if (state.tripDay) update(); }
      else { addStop(x); toast(`${dayLabel(tripSelDay())}에 '${x.n}' 추가`); }
      tAdd = null; tRes = []; tMsg = "";
    }
    if (a === "rename" && day) { const nm = prompt("장소 이름", day.stops[i].n); if (nm && nm.trim()) { day.stops[i].n = nm.trim().slice(0, 40); saveTrip(); if (state.tripDay === day.id) update(); } }
    if (a === "up" && day && i > 0) { [day.stops[i - 1], day.stops[i]] = [day.stops[i], day.stops[i - 1]]; saveTrip(); if (state.tripDay === day.id) update(); }
    if (a === "down" && day && i < day.stops.length - 1) { [day.stops[i + 1], day.stops[i]] = [day.stops[i], day.stops[i + 1]]; saveTrip(); if (state.tripDay === day.id) update(); }
    if (a === "del" && day) { tUndo = { day: day.id, i, stop: day.stops[i] }; day.stops.splice(i, 1); saveTrip(); if (state.tripDay === day.id) update(); }
    if (a === "rad") { trip.radius = +t.dataset.v; saveTrip(); if (state.tripDay) update(); }
    if (a === "meal" && day) { day.meal = t.dataset.v; saveTrip(); if (state.tripDay === day.id) update(); }
    if (a === "undo" && tUndo) { const d0 = dayById(tUndo.day); if (d0) { d0.stops.splice(tUndo.i, 0, tUndo.stop); saveTrip(); if (state.tripDay === d0.id) update(); } tUndo = null; }
    if (a === "go" && day) {
      state.tripDay = day.id; tdlg.close();
      if (USE_CARD && curMode() === "list") setViewMode("split");
      update(); fitTrip();
      setTimeout(() => { const el = document.querySelector("#list .grp, #list .item"); if (el) el.scrollIntoView({ block: "nearest" }); }, 80);
      const nh = current.filter((r) => r._trip && r._trip.hotel).length;
      toast(`${dayLabel(day)} 동선 근처 ${current.length}곳${nh ? `(숙소 근처 ${nh})` : ""}${tripClosedN ? ` · 그날 휴무 ${tripClosedN}곳 제외` : ""}${tripMealN ? ` · ${mealLabel(day.meal)}에 영업 안 하는 ${tripMealN}곳 제외` : ""}`);
      return;
    }
    if (a === "off") { state.tripDay = null; tdlg.close(); update(); return; }
    if (a === "share") { shareTrip(); return; }
    renderTrip();
  });
  // 공유: 동선을 링크(#trip=…)로. 받은 사람이 열면 불러오기
  const b64e = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const b64d = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));
  function shareTrip() {
    const data = { h: hotel ? [hotel.name || "숙소", +hotel.lat.toFixed(5), +hotel.lng.toFixed(5)] : null,
      d: trip.days.map((d) => ({ t: d.date || "", m: d.meal || "", s: d.stops.filter((s) => s.kind !== "meal").map((s) => [s.n, +(+s.lat).toFixed(5), +(+s.lng).toFixed(5)]) })), r: trip.radius,
      p: window.TripLib ? TripLib.sharePicks(TripLib.loadPicks(localStorage)) : {} };
    const url = "https://tkdrn416.github.io/matzip/#trip=" + b64e(JSON.stringify(data));
    const lines = trip.days.map((d) => `${dayLabel(d)}: ${d.stops.map((s) => s.n).join(" → ") || "-"}`).join("\n");
    shareOrCopy("우리 여행 동선", `🧳 우리 여행 동선${hotel ? `\n🏨 ${hotel.name || "숙소"}` : ""}\n${lines}\n\n이 링크를 열면 맛집 지도에 동선이 그대로 들어가요:\n${url}`);
  }
  function importTripFromHash() {
    const m = location.hash.match(/^#trip=([\w-]+)/);
    if (!m) return false;
    try {
      const data = JSON.parse(b64d(m[1]));
      const days = (data.d || []).map((d, k) => ({ id: "d" + (Date.now() + k), date: d.t || "", meal: d.m || "", stops: (d.s || []).map(([n, lat, lng]) => ({ n: String(n).slice(0, 40), lat: +lat, lng: +lng })) }));
      history.replaceState(null, "", location.pathname + location.search);
      if ((trip.days.some((d) => d.stops.length) || hotel) && !confirm("일행이 보낸 동선을 불러올까요? (지금 저장된 동선은 바뀌어요)")) return true;
      trip.days = days; trip.sel = days[0] ? days[0].id : null; if (data.r) trip.radius = +data.r;
      if (data.h) { hotel = { name: data.h[0], lat: +data.h[1], lng: +data.h[2] }; saveHotel(); }
      if (window.TripLib) {
        // 고른 끼니는 p 로만 받아 끼니 칸으로 넣는다. 예전 링크는 식당이 장소로도 들어 있어 그 이름을 뺀다
        // 링크에 고른 끼니가 없으면 이 폰에 고른 것이 그대로 남으니(여행 일정에 계속 보인다) 그것을 새 동선에 다시 넣는다
        if (data.p) TripLib.applySharePicks(localStorage, data);
        const P = TripLib.loadPicks(localStorage);
        TripLib.chooseSlots().forEach((slot) => {
          const r = R.find((x) => x.id === P[TripLib.slotKey(slot)]);
          if (!r) return;
          trip.days.forEach((d) => { if (d.date === slot.date) d.stops = d.stops.filter((s) => s.kind === "meal" || s.n !== r.name_ko.slice(0, 40)); });
          trip.days = TripLib.withMealStop(trip, slot, { n: r.name_ko, lat: r.lat, lng: r.lng, id: r.id }).days;
        });
      }
      saveTrip(); setTimeout(openTrip, 300); toast("동선을 불러왔어요");
    } catch (e) { toast("동선 링크를 읽지 못했어요"); }
    return true;
  }
  if ($("tripBtn")) $("tripBtn").addEventListener("click", openTrip);

  // 관광지 이름으로 검색하면 그 근처 맛집 (식당 이름에 안 걸릴 때만)
  const LM_ALIAS = { 가와라마치: "시조 가와라마치", 가와라마치역: "시조 가와라마치", 河原町: "시조 가와라마치", 니시키: "니시키 시장", 錦市場: "니시키 시장", "토롯코 가메오카": "토롯코 가메오카역", トロッコ亀岡: "토롯코 가메오카역", 서쪽선착장: "덴포잔 서쪽 선착장", 유람선: "덴포잔 서쪽 선착장", 산타마리아: "덴포잔 서쪽 선착장", 간사이공항: "간사이공항역", 関西空港: "간사이공항역", 関西国際空港: "간사이공항역", 三年坂: "산넨자카", 二年坂: "산넨자카", 心斎橋: "신사이바시", なんば駅: "난바역", 天保山: "가이유칸", あべのハルカス: "아베노 하루카스", 청수사: "기요미즈데라", 텐포잔: "가이유칸", 덴포잔: "가이유칸", 덴노지: "덴노지역", 텐노지: "덴노지역", 코리아타운: "쓰루하시역", 츠루하시: "쓰루하시역", 사천왕사: "시텐노지", 건인사: "겐닌지", 지온원: "지온인", 남선사: "난젠지", 신세계: "신세카이", 도톰보리: "도톤보리", 도돈보리: "도톤보리", 남바: "난바역", 난바: "난바역", 카이유칸: "가이유칸", 토게츠교: "도게츠교", 토게츠쿄: "도게츠교", 도게츠쿄: "도게츠교", 쿄토역: "교토역", 카모가와: "가모가와", 시조대교: "가모가와", 토롯코역: "토롯코 사가역", 토롯코: "토롯코 사가역", 잔잔: "잔잔요코초", 쟌쟌요코초: "잔잔요코초", 텐시바: "덴시바", 루쿠아사우스: "루쿠아 사우스", 링크스: "링크스 우메다", 요도바시: "링크스 우메다", 도구야스지: "센니치마에 도구야스지", 그레이스리: "그레이스리 오사카 난바", 다이와로이넷: "다이와 로이넷 교토역 앞", 동물원앞역: "도부쓰엔마에역", 도부츠엔마에역: "도부쓰엔마에역", 우메다역: "오사카역", 호젠지: "호젠지 요코초", 산넨자카: "산넨자카", 니넨자카: "니넨자카", 용안사: "료안지", 인화사: "닌나지", 동복사: "도후쿠지", 토후쿠지: "도후쿠지", 북야천만궁: "기타노 텐만구", 하압신사: "시모가모 신사", 이조성: "니조성", 교토타워: "교토역", 산쥬산겐도: "산주산겐도", 삼십삼간당: "산주산겐도", 철도박물관: "교토 철도박물관", 천룡사: "텐류지", 덴류지: "텐류지", 귀선신사: "기후네 신사", 키부네: "기후네 신사", 동사: "도지", 키타하마: "기타하마역", 쿄바시: "교바시역", 텐마: "덴마역", 키요미즈: "기요미즈데라", 동대사: "도다이지", 대불: "도다이지", 춘일대사: "가스가", 이나리: "후시미 이나리", 복견도하: "후시미 이나리", 천본도리이: "후시미 이나리",
    "오사카 성": "오사카성", 천수각: "오사카성", 글리코: "도톤보리", 통천각: "신세카이", 츠텐카쿠: "신세카이", 하루카스: "아베노 하루카스", 유니버설: "유니버설", usj: "유니버설", 해유관: "가이유칸",
    대나무숲: "대나무숲", 치쿠린: "대나무숲", 도월교: "도게츠교", 금각: "금각사", 은각: "은각사", 니조: "니조성", 이진칸: "기타노 이진칸", 차이나타운: "난킨마치", 사슴: "나라공원", 고쇼: "교토 고쇼", 평등원: "뵤도인", 하나미코지: "하나미코지" };
  let searchRef = false; // 📍 기준점을 검색으로 잡았는지
  const COND = { 아침: 1, 점심: 1, 저녁: 1, 심야영업: 1, 간식: 1, 줄짧음: 1, 예약없이: 1, 혼밥: 1, 지금영업: 1 };
  function landmarkSearch(q) {
    const LMs = window.MATZIP_LANDMARKS || [];
    const nq = norm(q).replace(/\s+/g, "");
    if (nq.length < 2 || !termsOf(q).length) return false;
    const flat = (s) => norm(s).replace(/\s+/g, "");
    // 관광지·역 이름을 그대로 쳤으면(오사카성·니조성·난젠지…) 설명에 그 말이 든 가게가 아니라 그 자리에서 가까운 가게를 보여 준다.
    // 도톤보리·기온·우메다처럼 동네 이름은 가게가 많아 글자 검색이 더 낫다
    const nameKey = Object.keys(LM_ALIAS).find((k) => flat(k) === nq);
    const exact = LMs.find((x) => x.ja === q.trim() || x.n.split(/[()·]/).some((p) => flat(p) === nq || flat(p) === nq + "역" || (nameKey && flat(p) === flat(LM_ALIAS[nameKey]))));
    const areaWord = R.filter((r) => flat(r.area).includes(nq)).length >= 15;
    // 관광지를 찾은 뒤 '라멘'처럼 먹을 것을 찾으면 그 자리 근처에서 찾고, 가게·동네 이름을 찾으면 기준점을 푼다(보던 도시는 그대로)
    const byName = R.filter((r) => [r.name_ko, r.name_ja].some((n) => n && flat(n).includes(nq))).length;
    const ts = termsOf(q);
    const foodQ = !areaWord && (ts.every((t) => KIND[t]) || R.some((r) => ts.length === 1 && flat(r.category).includes(ts[0])) || R.some((r) => flat(r.category).includes(nq)) || byName >= 6 || (!byName && R.filter((r) => flat([r.dish, r.signature].join(" ")).includes(nq)).length >= 3));
    if (searchRef && state.me && !foodQ && !(exact && !areaWord)) {
      const me = state.me;
      if (refMarker) map.removeLayer(refMarker);
      refMarker = null; searchRef = false; state.me = null; state.region = "all"; $("sort").options[0].text = "추천순"; update();
    }
    if (exact && !areaWord) {
      state.q = ""; $("q").value = "";
      setRefPoint(L.latLng(exact.lat, exact.lng), exact.n); searchRef = true;
      return true;
    }
    // 가게 이름을 그대로 쳤으면(도톤보리 이마이 본점, 런던 티룸 도지마 본점) 그 가게를 보여 준다
    if (nq.length >= 4 && R.some((r) => [r.name_ko, r.name_ja].some((n) => n && flat(n).includes(nq)))) return false;
    if (nq.length >= 3 && R.some((r) => [r.name_ko, r.name_ja].some((n) => n && flat(n).startsWith(nq)))) return false;
    const textHits = R.filter((r) => TEXT.get(r.id).includes(norm(q))).length;
    if (textHits >= 3) return false;
    const words = termsOf(q);
    if (words.length === 1 && REGION_OF[words[0]] || words.length === 1 && q.trim().split(/\s+/).length > 1 && R.some(fitter(words))) return false;
    if (words.length > 1) { // '551 난바'처럼 먹을 것과 장소를 함께 쳤을 때 먹을 것까지 지우지 않는다
      const place = words.filter((w) => !REGION_OF[w]).map((w) => { const k = Object.keys(LM_ALIAS).find((x) => flat(x) === flat(w)); return { w, lm: LMs.find((x) => x.ja === w || x.n.split(/[()·]/).some((p) => [flat(w), flat(w) + "역", flat(w) + "데라", k ? flat(LM_ALIAS[k]) : flat(w)].includes(flat(p)) || (flat(w).length >= 3 && flat(p).startsWith(flat(w))))) }; }).find((x) => x.lm);
      // 가게·메뉴 이름(551…)이 아니라 '간식·카페·라멘'처럼 넓은 말이면, 글자로 걸리는 집이 몇 곳뿐일 때 그 자리에서 가까운 집을 보여 준다
      const wide = place && words.filter((w) => w !== place.w).every((w) => KIND[w] || R.filter((r) => flat([r.category, r.dish].join(" ")).includes(flat(w))).length >= 10);
      if (R.filter(fitter(words)).length >= (wide ? 10 : 1) || (!wide && looseHits(q))) return false;
      let rest = place ? words.filter((w) => w !== place.w).join(" ") : "";
      let cutDown = false; // 모두 맞는 집이 없으면 음식·분류에 있는 말만 남긴다
      const nearPl = (ws) => { const f = fitter(ws); return R.some((r) => f(r) && map.distance([place.lm.lat, place.lm.lng], [r.lat, r.lng]) <= 1500); };
      if (rest && place && !nearPl(rest.split(" "))) { const plain = rest.split(" ").filter((w) => !COND[w]); if (plain.length && plain.length < rest.split(" ").length && (nearPl(plain) || !R.some(fitter(rest.split(" "))))) { rest = plain.join(" "); cutDown = true; } }
      if (rest && !R.some((r) => rest.split(" ").every((w) => textHit(r, w)))) {
        const food = rest.split(" ").filter((w) => w.length >= 2 && R.some((r) => flat([r.category, r.dish].join(" ")).includes(flat(w)))).join(" ");
        if (food) { rest = food; cutDown = true; }
      }
      if (place && rest && R.some((r) => rest.split(" ").every((w) => textHit(r, w)))) {
        const mine = q.trim().split(/\s+/).filter((t) => { const x = termsOf(t); return x.length && !x.includes(place.w); }).join(" "); const keep = !cutDown && mine && termsOf(mine).join(" ") === rest ? mine : rest; // 친 글자 그대로 남긴다
        state.q = keep; $("q").value = keep;
        setRefPoint(L.latLng(place.lm.lat, place.lm.lng), place.lm.n); searchRef = true;
        return true;
      }
    }
    const key = Object.keys(LM_ALIAS).find((k) => nq.includes(flat(k)));
    const want = key ? flat(LM_ALIAS[key]) : nq;
    const lm = LMs.find((x) => norm(x.n).replace(/\s+/g, "").includes(want) || x.ja === q.trim() || (nq.length >= 3 && want.includes(norm(x.n).replace(/[\s()·]+/g, "").slice(0, 4))));
    if (!lm) return false;
    state.q = ""; $("q").value = "";
    setRefPoint(L.latLng(lm.lat, lm.lng), lm.n); searchRef = true;
    return true;
  }
  // ------------------------------------------------------------------ init
  try {
    const q0 = new URLSearchParams(location.search).get("q");
    if (q0) { state.q = q0.trim(); if ($("q")) $("q").value = state.q; }
  } catch (e) { /* */ }
  $("sub").textContent = Object.entries(D.regions).map(([k, v]) => `${v.ko} ${R.filter((r) => r.region === k).length}`).join(" · ") + ` · 총 ${R.length}곳`;
  $("gen").textContent = `데이터 기준일 ${D.generated}`;
  let keptFilters = false, keptView = false; // 지난번에 걸어 둔 필터·지도 위치를 되살렸는지
  function applyHere(slot) {
    const hadPin = !!(state.onlyIds || state.savory || state.walkM);
    state.onlyIds = null; state.savory = false; state.walkM = 0; state.anchor = null; state.pinName = "";
    if (!slot || !window.TripLib || !TripLib.hereFilter) {
      if (hadPin) { state.region = "all"; state.areas.clear(); }
      // 저녁 시각이 지났는데 아직 못 먹었을 때: 지금 있는 동네에서 지금 여는 곳
      const here = !link && window.TripLib && TripLib.hungryPlace(localStorage, jstNow());
      if (here) {
        state.openNow = true; state.region = here.region; state.areas.clear();
        if (!NOMAP && here.lat != null) map.setView([here.lat, here.lng], 16, { animate: false });
      } else if (!link && window.TripLib && jstNow().date === "2026-12-31" && jstNow().min >= 705 && !state.me && !state.favOnly && !keptFilters) { // 마지막 날 오후: 난바(14:05 라피트 뒤에는 간사이공항)에서 지금 여는 곳. 걸어 둔 필터나 내 위치가 있으면 그대로
        const kix = jstNow().min >= 845;
        state.openNow = true; state.region = "osaka"; state.areas.clear();
        if (!NOMAP && !keptView) map.setView(kix ? [34.4362, 135.2440] : [34.66616, 135.50027], kix ? 16 : 15, { animate: false });
      }
      return;
    }
    const rule = TripLib.hereFilter(slot, jstNow());
    if (!rule) { // 미리 고른 끼니: 그날 밥 먹을 도시만
      if (hadPin) state.areas.clear();
      const f = !slot.hour && TripLib.slotFocus(slot);
      if (f && f.region) state.region = f.region; else if (hadPin) state.region = "all";
      return;
    }
    state.openNow = !!rule.open;
    if (rule.ids && rule.ids.length) state.onlyIds = new Set(rule.ids);
    state.savory = !!rule.savory;
    state.pinName = rule.label || "";
    if (rule.lat != null) state.anchor = { lat: rule.lat, lng: rule.lng };
    if (rule.meters) state.walkM = rule.meters;
    const focus = TripLib.slotFocus(slot);
    if (focus && focus.region) { state.region = focus.region; state.areas.clear(); }
    frameHere(rule);
  }
  function frameHere(rule) {
    if (NOMAP || !rule) return;
    const ids = rule.ids || [];
    const pts = ids.length ? R.filter((r) => ids.includes(r.id) && r.lat != null && r.lng != null) : [];
    if (pts.length) {
      map.fitBounds(L.latLngBounds(pts.map((r) => [r.lat, r.lng])).pad(0.18), { animate: false });
      return;
    }
    if (rule.lat != null) map.setView([rule.lat, rule.lng], 15, { animate: false });
  }
  function applySlot(slot) {
    if (link) {
      WHEN.link = { date: link.date, time: link.time, label: link.label };
      const sel = $("when");
      if (sel && !sel.querySelector('option[value="link"]')) sel.add(new Option(`🕐 ${link.label} (일정)`, "link"), 1);
      state.when = "link";
      if (sel) sel.value = "link";
      return true;
    }
    if (!slot) { state.when = ""; if ($("when")) $("when").value = ""; return false; }
    let key = "d" + slot.date + slot.time;
    if (!WHEN[key]) {
      const now = jstNow().date;
      const rel = Object.entries(WHEN).find(([, w]) => {
        if (w.date || w.off == null) return false;
        const d = new Date(now + "T00:00:00");
        d.setDate(d.getDate() + w.off);
        return ymd(d) === slot.date && w.time === slot.time;
      });
      key = rel ? rel[0] : "";
    }
    if (!key || !WHEN[key]) return false;
    state.when = key;
    if ($("when")) $("when").value = key;
    return true;
  }
  function armNextMeal() {
    // 목록 페이지도 지도와 같은 끼니로 연다. 지도를 옮기는 일은 focusNextMeal 쪽에 둔다.
    if (!window.TripLib) return false;
    const slot = bootMeal();
    applyHere(slot);
    return applySlot(slot);
  }
  function paintReview() {
    renderList(current);
    const card = $("pcard");
    if (card && !card.hidden && card.dataset.id) {
      const open = R.find((x) => x.id === card.dataset.id);
      if (open) showCard(open, true);
    }
    markers.forEach((m) => {
      if (!m.isPopupOpen || !m.isPopupOpen()) return;
      const pop = m.getPopup();
      if (pop) pop.update();
      const el = pop && pop.getElement();
      if (el) armThumbs(el);
    });
  }
  function loadReviewIndex() {
    if (window.MATZIP_REVIEW) { paintReview(); return; }
    const s = document.createElement("script");
    s.src = "data/review_photos.js";
    s.async = true;
    s.onload = () => paintReview();
    document.head.appendChild(s);
  }
  armNextMeal();
  PIN_STATUS = true;
  refreshPins();
  update(true, false);
  loadReviewIndex();
  // 도움말을 닫은 뒤, 저장한 위치가 없으면 다음 빈 끼니의 호텔 동네로 연다. 시계도 그 끼니.
  function focusNextMeal() {
    if (NOMAP || !window.TripLib) return;
    const slot = TripLib.ensureMeal(localStorage, jstNow());
    if (!slot) return;
    applySlot(slot);
    const h = (window.MATZIP_OUR_HOTELS || []).find((x) => x.id === slot.hotel);
    if (h) map.setView([h.lat, h.lng], 15, { animate: false });
  }
  // 마지막으로 보던 지도 위치 기억 (앱을 다시 열면 그 자리에서 시작)
  const VIEW_LS = "matzip:view";
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_LS) || "null");
    if (!NOMAP && v && Date.now() - v.t < 3 * 864e5 && !location.hash.slice(1)) { map.setView([v.lat, v.lng], v.z, { animate: false }); keptView = true; }
    else if (!NOMAP && !location.hash.slice(1)) focusNextMeal();
  } catch (e) { /* */ }
  let vT;
  map.on("moveend", () => { clearTimeout(vT); vT = setTimeout(() => { try { const c = map.getCenter(); localStorage.setItem(VIEW_LS, JSON.stringify({ lat: +c.lat.toFixed(5), lng: +c.lng.toFixed(5), z: map.getZoom(), t: Date.now() })); } catch (e) { /* */ } }, 500); });
  importTripFromHash();
  let favLink = false;
  (() => { // 일행이 보낸 찜 목록(#fav=id,id…) 불러오기
    const m = location.hash.match(/^#fav=([\w,-]+)/);
    if (!m) return;
    const ids = m[1].split(",").filter((id) => R.some((r) => r.id === id));
    history.replaceState(null, "", location.pathname + location.search);
    if (!ids.length) return;
    const before = fav.size;
    ids.forEach((id) => fav.add(id)); store.set(LS.fav, fav);
    favLink = true;
    setTimeout(() => toast(`일행이 보낸 찜 ${ids.length}곳을 내 찜에 넣었어요 (새로 ${fav.size - before}곳)`), 600);
  })();
  // 숙소 고르기 페이지의 '근처 맛집'(#near=위도,경도,이름) → 그 숙소 기준 가까운 좋은 곳 먼저
  const nearM = location.hash.match(/^#near=(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+),?(.*)$/);
  if (nearM) {
    history.replaceState(null, "", location.pathname + location.search);
    let nm = "고른 곳"; try { nm = decodeURIComponent(nearM[3] || "") || nm; } catch (e) { /* */ }
    // 예전에 걸어 둔 필터(지금 영업 등)가 남아 있으면 숙소 근처가 덜 보이므로 풀고 시작
    setTimeout(() => { if (activeFilters().length) { const keep = [...state.prices]; clearFilters(true); keep.forEach((x) => state.prices.add(x)); } if (link) state.openNow = true; setRefPoint(L.latLng(+nearM[1], +nearM[2]), nm.slice(0, 30), true); }, 350);
  }
  // 필터 기억 (12시간): 폰이 백그라운드 탭을 새로 고쳐도 그대로. 없으면 오늘 날짜의 동선 일차를 자동 선택
  const loaded = loadFilters();
  keptFilters = loaded && activeFilters().length > 0;
  if (!loaded) {
    const today = trip.days.find((d) => d.date === jstNow().date && d.stops.length);
    if (today) { state.tripDay = today.id; setTimeout(() => toast(`오늘(${dayLabel(today)}) 동선 근처로 보여 드려요 — 끄려면 ✕ 해제`), 800); }
  }
  if (window.TripLib) { const meal = bootMeal(); applySlot(meal); applyHere(meal); }
  if (favLink) { clearFilters(); state.favOnly = true; update(true); } // 예전 필터나 끼니 필터에 가리지 않고 받은 찜만
  // 빈 칸에서 온 링크: 그 끼니와 그날의 동네(12/29 점심은 나라)만 보여 준다
  (() => {
    const raw = TripLib.hashText();
    const m = raw.match(/^slot=(\d{4}-\d{2}-\d{2}\|\d{2}:\d{2})$/);
    if (!m || !window.TripLib) return;
    const slot = TripLib.slotByKey(m[1]);
    if (!slot) return;
    history.replaceState(null, "", location.pathname + location.search);
    TripLib.writeMeal(localStorage, slot);
    applySlot(slot);
    applyHere(slot);
    const focus = TripLib.slotFocus(slot);
    if (focus && focus.region) { state.region = focus.region; state.areas.clear(); }
    state.openNow = true;
    if (focus && !NOMAP) setTimeout(() => frameHere(focus.ids && focus.ids.length ? focus : { lat: focus.lat, lng: focus.lng }), 200);
    update();
  })();
  // 상세계획의 나라 당일치기: 나라공원·도다이지·가스가 타이샤를 그 날짜 동선에 넣고 편집을 연다
  (() => {
    const m = location.hash.match(/^#plan-nara=(\d{4}-\d{2}-\d{2})$/);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    const date = m[1];
    let day = trip.days.find((d) => d.date === date);
    if (!day) { day = { id: "d" + Date.now(), date, stops: [] }; trip.days.push(day); }
    ["나라공원", "도다이지", "가스가"].forEach((k) => {
      const lm = (window.MATZIP_LANDMARKS || []).find((x) => x.n.includes(k));
      if (lm && !day.stops.some((s) => s.n === lm.n)) day.stops.push({ n: lm.n, lat: lm.lat, lng: lm.lng });
    });
    if (window.TripLib) day.stops = TripLib.orderStops(day.stops);
    trip.sel = day.id;
    saveTrip();
    setTimeout(openTrip, 300);
  })();
  // 상세계획 페이지에서 온 링크: #plan-trip(=날짜) → 🧳 내 동선 열기(그 날짜 일차), #plan-go=날짜 → 그날 동선 근처 맛집
  (() => {
    const m = location.hash.match(/^#plan-(?:trip|(go))(?:=(\d{4}-\d{2}-\d{2}))?$/);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    // 여행 기간(우리 호텔 체크인~체크아웃) 밖 날짜는 무시
    const inTrip = (dt) => !OURS.length || (dt >= OURS.reduce((a, h) => (h.ci < a ? h.ci : a), "9") && dt <= OURS.reduce((a, h) => (h.co > a ? h.co : a), ""));
    if (m[2] && !inTrip(m[2])) return;
    let day = m[2] ? trip.days.find((d) => d.date === m[2]) : null;
    if (m[1]) {
      if (activeFilters().length) clearFilters();
      const split = () => setTimeout(() => { if (USE_CARD && curMode() === "map") setViewMode("split"); }, 700);
      // 갈 곳을 넣은 날 → 그 동선 근처 / 아직 없으면 → 그날 묵는 호텔 근처 (빈 일차를 만들지 않음)
      if (day && day.stops.length) {
        state.tripDay = day.id; split();
        setTimeout(() => toast(`${dayLabel(day)} 동선 근처 맛집이에요 — 끄려면 ✕ 해제`), 600);
        return;
      }
      const hh = ourHotelOn(m[2]) || hotel;
      if (hh) setTimeout(() => setRefPoint(L.latLng(hh.lat, hh.lng), hh.name || "숙소"), 400);
      return;
    }
    // 편집: 그 날짜 일차가 없으면 끝에 하나 만듦 (기존 일차 순서·번호는 그대로)
    if (m[2] && !day) { day = { id: "d" + Date.now(), date: m[2], stops: [] }; trip.days.push(day); }
    if (day) { trip.sel = day.id; saveTrip(); }
    setTimeout(openTrip, 300);
  })();
  update(); if (state.tripDay) fitTrip();
  const hash = TripLib.hashText();
  const linked = !!(hash && markers.has(hash));
  if (PHONE && !NOMAP && !linked) {
    const mealOn = window.TripLib && TripLib.readMeal(localStorage).kind === "slot";
    if (mealOn && TripLib.showMealListFirst(current.length)) { setViewMode("list"); renderList(current); }
    else setViewMode("map");
  }
  if (location.hostname === "127.0.0.1" || location.hostname === "localhost") {
    window.MATZIP_DEMO = (id, placeId) => {
      const r = R.find((x) => x.id === id);
      if (!r) return false;
      r.google_place_id = placeId;
      openPlace(id, false);
      return true;
    };
    window.MATZIP_ZOOM = (id, z) => {
      const r = R.find((x) => x.id === id);
      if (!r || NOMAP) return false;
      map.setView([r.lat, r.lng], z, { animate: false });
      return map.getZoom();
    };
    window.MATZIP_INFO = () => {
      const c = map.getCenter();
      return { zoom: map.getZoom(), lat: Math.round(c.lat * 1e5) / 1e5, lng: Math.round(c.lng * 1e5) / 1e5, mode: document.body.classList.contains("mapbig") ? "map" : document.body.classList.contains("listbig") ? "list" : "split" };
    };
    window.MATZIP_VIEW = (lat, lng, z) => { map.setView([lat, lng], z, { animate: false }); return map.getZoom(); };
    window.MATZIP_FRAME = () => {
      const c = map.getCenter();
      const s = map.getSize();
      return { zoom: map.getZoom(), lat: c.lat, lng: c.lng, w: s.x, h: s.y };
    };
    window.MATZIP_MARKERS = () => {
      const out = [];
      markers.forEach((m, id) => {
        const ll = m.getLatLng();
        const icon = m.getElement ? m.getElement() : m._icon;
        let op = 1;
        if (icon) { const o = parseFloat(getComputedStyle(icon).opacity); if (!Number.isNaN(o)) op = o; }
        out.push({ id, lat: ll.lat, lng: ll.lng, op });
      });
      return out;
    };
    window.MATZIP_SETTLE = () => new Promise((resolve) => {
      let timer = null;
      const finish = () => {
        map.off("moveend", arm);
        map.off("zoomend", arm);
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      };
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(finish, 360);
      };
      map.on("moveend", arm);
      map.on("zoomend", arm);
      arm();
    });
  }
  if (linked) setTimeout(() => openLinkedPlace(hash), 100);
  window.addEventListener("hashchange", () => {
    const h = TripLib.hashText();
    if (!markers.has(h) || markers.get(h).isPopupOpen()) return;
    if (USE_CARD) openLinkedPlace(h);
    else openPlace(h, true);
  });
  // 켜 둔 앱이 다시 볼 때 스스로 새로 열리면(pwa.js, 30분 넘게 덮어 둠) '내 위치'가 꺼진다. 켜 두었던 것은 다시 켠다
  window.addEventListener("pagehide", () => { try { sessionStorage.setItem("matzip:loc", watchId !== null ? "1" : ""); } catch (e) { /* */ } });
  try {
    const nav = (performance.getEntriesByType("navigation")[0] || {}).type;
    if (nav === "reload" && !linked && sessionStorage.getItem("matzip:loc") === "1") setTimeout(() => { if (watchId === null) $("locate").click(); }, 300);
  } catch (e) { /* */ }
})();
