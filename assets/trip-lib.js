/* 호텔근처·상세계획 공통: 거리·도보 시간, 우리 날짜에 여는지(휴무 요일 + 연말 휴무 표기) */
(function () {
  "use strict";
  // 저장소를 막아 둔 브라우저(쿠키 차단)에서는 localStorage를 읽기만 해도 오류가 난다. 이 페이지를 보는 동안만 쓰는 저장소로 대신한다.
  try { window.localStorage && window.localStorage.getItem("matzip:x"); } catch (e) {
    const mem = new Map();
    const shim = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); }, clear: () => mem.clear(), key: (i) => [...mem.keys()][i] || null, get length() { return mem.size; } };
    try { Object.defineProperty(window, "localStorage", { value: shim, configurable: true }); } catch (e2) { /* */ }
  }
  // 저장된 찜·내 동선. 값이 깨졌거나 다른 모양이면 빈 것으로 본다.
  function readIds(store, key) {
    try { const v = JSON.parse(store.getItem(key) || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; } catch (e) { return []; }
  }
  function readTrip(store) {
    let v = null;
    try { v = JSON.parse(store.getItem("matzip:trip") || "null"); } catch (e) { /* */ }
    const t = v && typeof v === "object" && !Array.isArray(v) ? v : {};
    t.days = (Array.isArray(t.days) ? t.days : []).filter((d) => d && typeof d === "object").map((d) => { d.stops = (Array.isArray(d.stops) ? d.stops : []).filter((x) => x && typeof x === "object"); return d; });
    return t;
  }
  // 주소의 #… 부분. 깨진 주소(#%)여도 화면이 비지 않게
  function hashText() { try { return decodeURIComponent(location.hash.slice(1)); } catch (e) { return ""; } }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const W = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const WK = "일월화수목금토";

  // MapLibre 5에는 supported()가 없다. WebGL 2를 만들 수 없으면 Leaflet 타일 지도를 쓴다.
  let webgl2;
  function canUseVectorMap() {
    if (!window.maplibregl || !window.L?.maplibreGL) return false;
    if (webgl2 !== undefined) return webgl2;
    try {
      const gl = document.createElement("canvas").getContext("webgl2", { stencil:true, powerPreference:"high-performance" });
      webgl2 = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch { webgl2 = false; }
    return webgl2;
  }

  const dist = (a, b) => { const dy = (a.lat - b.lat) * 111000, dx = (a.lng - b.lng) * 111000 * Math.cos((a.lat * Math.PI) / 180); return Math.hypot(dx, dy); };
  // 골목길을 감안해 직선거리 × 1.3, 분당 80m
  const walkMin = (m) => Math.max(1, Math.round((m * 1.3) / 80));
  // data/trip_plan.js 의 토롯코 사가 핀. 사가노 10호가 13:56에 도착하고 점심은 14:00부터.
  // 15:35 교토 호텔 짐 회수에 맞추려면 15:05쯤 JR 사가아라시야마역에서 타야 한다.
  const SAGA_TOROKKO = { lat: 35.01856, lng: 135.68076 };
  const SAGA_DEPART = 15 * 60 + 5;
  const SAGA_LUNCH_FROM = 14 * 60;
  const SAGA_MEAL_MIN = 40;
  function sagaWalk(r) {
    if (!r || r.lat == null || r.lng == null) return null;
    return walkMin(dist(SAGA_TOROKKO, r));
  }
  // 역에서 가게까지 갔다가 먹고 15:05 JR 전에 돌아오기. 왕복 + 식사 40분이 14:00–15:05(65분)를 넘으면 어렵다.
  function sagaLunchTight(r) {
    const w = sagaWalk(r);
    return w != null && w * 2 + SAGA_MEAL_MIN > SAGA_DEPART - SAGA_LUNCH_FROM;
  }
  function sagaNote(r) {
    const w = sagaWalk(r);
    if (w == null) return "";
    return `토롯코 사가 ${w}분` + (sagaLunchTight(r) ? " · 15시 JR 전 어려움" : "");
  }
  function sagaLunchOrder(r) {
    const st = dayStatus(r, "2026-12-28", SAGA_LUNCH_FROM);
    const tier = st.s === "o" ? 0 : st.s === "x" ? 2 : 1;
    const walk = sagaWalk(r);
    return {
      tier,
      tight: sagaLunchTight(r) ? 1 : 0,
      book: r && r.reservation === "필수" ? 1 : 0,
      walk: walk == null ? 9999 : walk,
    };
  }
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
  // 휴무 표기에서 날짜 구간 뽑기. 구간이 휴무인지는 '그 구절'만 본다.
  // closed 칸의 '12/31~1/3'은 휴무. hours_note의 '12/29~31 단축 11:00-18:00'은 그 시간으로 영업.
  // 날짜 없는 '연말연시 휴무'는 12/29~31 확인. '연말연시도 영업'은 평소대로.
  const toMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
  const hm = (n) => `${String(Math.floor(n / 60) % 24).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  // '18:00-25:30'처럼 24시를 넘긴 시각은 화면에서 '다음 날 1:30'으로 보여 준다. 24:00은 그대로.
  const plainHours = (t) => String(t || "").replace(/\b(2[4-9]|3[0-5]):([0-5]\d)/g, (m0, h, m) => (h === "24" && m === "00" ? m0 : `다음 날 ${+h - 24}:${m}`));
  const padHm = (t) => { const [h, m] = String(t).split(":"); return `${String(+h).padStart(2, "0")}:${String(+m || 0).padStart(2, "0")}`; };
  function normDates(txt) {
    let s = String(txt || "").replace(/(\d{1,2}\/\d{1,2})\s*\([월화수목금토일]\)/g, "$1").replace(/L\.\s*O\.?\s*(?=\d)/gi, "LO ").replace(/\d{4}-(\d{2})-(\d{2})/g, (m0, a, b) => `${+a}/${+b}`).replace(/(?:\d{4}년\s*)?(\d{1,2})월\s*(\d{1,2})일/g, "$1/$2").replace(/\d{4}\//g, "").replace(/(\d{1,2}\/\d{1,2})\s*부터\s*(\d{1,2}\/\d{1,2})\s*까지/g, "$1~$2");
    // '12월은 추가로 24일, 27–31일'처럼 월만 앞에 있고 날짜가 뒤에 오는 문장.
    s = s.replace(/(\d{1,2})월([^월]{0,80})/g, (m0, mo, tail) => {
      const rewritten = tail
        .replace(/(\d{1,2})\s*[~〜–—\-]\s*(\d{1,2})\s*일/g, `${mo}/$1~${mo}/$2`)
        .replace(/(\d{1,2})\s*일/g, `${mo}/$1`);
      return `${mo}월${rewritten}`;
    });
    // '1/6·7·13'은 같은 달의 6·7·13일. '12/24·12/31'처럼 날짜가 이어지면 그대로 둔다.
    s = s.replace(/(\d{1,2})\/(\d{1,2})((?:\s*[·・]\s*\d{1,2}(?![\d/]))+)/g, (m0, mo, day, rest) => {
      const days = [day].concat(rest.split(/[·・]/).map((x) => x.trim()).filter(Boolean));
      return days.map((d) => `${mo}/${d}`).join(", ");
    });
    return s;
  }
  function rangesIn(clause) {
    const re = /(\d{1,2})\/(\d{1,2})\s*[~〜]\s*(?:(\d{1,2})\/)?(\d{1,2})/g;
    const out = [];
    let m;
    while ((m = re.exec(clause))) out.push([+m[1] * 100 + +m[2], (m[3] ? +m[3] : +m[1]) * 100 + +m[4]]);
    return out;
  }
  function singlesIn(clause) {
    const stripped = clause.replace(/(\d{1,2})\/(\d{1,2})\s*[~〜]\s*(?:(\d{1,2})\/)?(\d{1,2})/g, " ");
    const re = /(\d{1,2})\/(\d{1,2})/g;
    const out = [];
    let m;
    while ((m = re.exec(stripped))) out.push([+m[1] * 100 + +m[2], +m[1] * 100 + +m[2]]);
    return out;
  }
  const RESTS = /(?:은|는|까지|부터|만|에|도|\d)\s*(?:모두\s*|다\s*)?쉬(?:어요|고|며|는 날이에요)/; // '12/31부터 1/3까지 쉬어요', '1/1은 쉬고'
  function noticeParts(txt, fromClosed) {
    const out = [], hours = [];
    const clauses = normDates(txt).replace(/(열고|쉬고)\s+/g, "$1, ").split(/[,，、|｜。\n;]|\.\s+/).map((raw) => raw.trim()).filter(Boolean);
    const flags = clauses.map((clause) => ({
      shut: (/휴무|휴업|선물 판매만/.test(clause) || RESTS.test(clause)) && !/미공지|없음|없어요|아니|모름|몰라요/.test(clause),
      openWord: /단축|영업|오픈|임시|열어요|열고|갈 수 있/.test(clause),
      hasDates: rangesIn(clause).length + singlesIn(clause).length > 0,
    }));
    // '12/25~30, 1/6, 1/7, 1/13 휴무'처럼 휴무가 뒤 구절에만 있어도 앞의 날짜에 적용한다.
    // 날짜 없는 '휴무 가능'이나 '임시영업'에는 넘기지 않는다.
    const inherited = clauses.map((_, i) => {
      if (flags[i].shut || flags[i].openWord) return false;
      for (let j = i + 1; j < clauses.length; j++) {
        if (flags[j].openWord && !flags[j].shut) return false;
        if (flags[j].shut && flags[j].hasDates) return true;
        if (flags[j].shut) return false;
      }
      return false;
    });
    clauses.forEach((clause, i) => {
      const ranges = rangesIn(clause), singles = singlesIn(clause);
      const dates = ranges.concat(singles);
      if (!dates.length) return;
      const span = clause.match(/(\d{1,2}:\d{2})\s*[-~〜]\s*(\d{1,2}:\d{2})(?:\s*·\s*(\d{1,2}:\d{2})\s*[-~〜]\s*(\d{1,2}:\d{2}))?/); // 점심과 저녁을 '11:30-15:00·16:00-23:00'처럼 이어 적으면 둘 다
      const shut = flags[i].shut;
      const openWord = flags[i].openWord;
      if (span && !shut) {
        const lo = clause.match(/(?:L\.?O\.?|주문은?|입장은?|최종 입장)\s*(\d{1,2}:\d{2})/); // '12/31 08:00-15:00 영업(입장은 13:30까지)'
        dates.forEach((rg) => hours.push({ s: rg[0], e: rg[1], o: padHm(span[1]), c: padHm(span[2]), lo: lo ? padHm(lo[1]) : null, ...(span[3] ? { sp: [[padHm(span[1]), padHm(span[2])], [padHm(span[3]), padHm(span[4])]] } : {}) }));
      }
      else if (shut || inherited[i] || (fromClosed && !openWord)) dates.forEach((rg) => out.push(rg));
    });
    return { out, hours };
  }
  function closures(txt, noteTxt) {
    const note = noteTxt == null ? "" : noteTxt;
    const closedSrc = noteTxt == null ? txt : txt;
    const a = noticeParts(noteTxt == null ? txt : closedSrc, true);
    const b = noteTxt == null ? { out: [], hours: [] } : noticeParts(note, false);
    // generic: 날짜 없이 연말연시 휴무만 적힌 곳. 휴무 칸에 '연말연시'가 있거나, 메모에 '연말 … 휴무'가 있을 때('연말 휴무 미공지'는 아님).
    // 한 문자열만 넘기면 예전처럼 휴무 구절과, 휴무 단어 없는 구간(closed 칸)을 함께 본다.
    const src = noteTxt == null ? a : { out: a.out.concat(b.out), hours: a.hours.concat(b.hours) };
    const whole = normDates(noteTxt == null ? txt : `${txt || ""} | ${note || ""}`);
    const generic = !src.out.length && !src.hours.length && (/연말연시/.test(noteTxt == null ? whole : txt || "") || /연말(연시)?[^|.(]{0,30}(휴무|휴업)(?!\s*(은|는|를|일정)?\s*(미공지|미확인|없음|없어요))/.test(whole)) && !/연말연시(도|는|에도)\s*(통상|정상)?\s*영업/.test(whole);
    return { out: src.out, hours: src.hours, generic };
  }
  const inRange = (n, [s, e]) => (s <= e ? n >= s && n <= e : n >= s || n <= e);
  function hourHit(hours, n) {
    return (hours || []).find((h) => inRange(n, [h.s, h.e]));
  }
  // 12/29~1/3은 평소 요일표만으로 '영업'이라 할 수 없다. 이 날짜를 덮는 근거가 적혀 있을 때만 확인된 것으로 본다:
  // 그날의 시간·운영 안내, '12/31까지 영업', 또는 날짜가 적힌 연말연시 휴무(그 구간 밖은 여는 날).
  // '연중무휴'는 연말을 빼고 쓰는 가게가 많아 근거로 치지 않는다.
  const inYearEnd = (n) => n >= 1229 || n <= 103;
  const NOT_FOUND = /미공지|미확인|미정|못 찾|찾지 못|못 함|못했|없음|없다|없어요|않음|않아요|모름|몰라요|추정/;
  function yearEndSure(cl, whole, n) {
    if (hourHit(cl.hours, n)) return true;
    // 여러 날 구간이거나 12/31·1/1을 짚은 휴무만. '12/30은 수요일 정기휴무' 같은 하루짜리나, 부정기 휴무 가게의 1/1 휴무는 연말 안내가 아니다.
    const irregular = /부정기/.test(whole);
    // 새해 휴무만 적힌 집: 12/31에 일찍 닫을 수 있다고 스스로 적었거나 못 찾았다고 적었으면 확인된 것이 아니다
    const doubt = n === 1231 && /(확인하지|찾지) 못했|일찍 닫을 수|확인하(세요|고 가)/.test(whole);
    if (!doubt && cl.out.some(([a, b]) => (a !== b ? [a, b].some((v) => v >= 1220 || v <= 107) : a === 1231 || (a === 101 && !irregular)))) return true;
    if (/연말연시(도|는|에도)\s*(통상|정상)?\s*영업/.test(whole)) return true;
    return whole.split(/[|｜\n;·]|\.\s+/).some((c) => {
      if (NOT_FOUND.test(c) || !/영업|운영|오픈|까지|열어요|열고/.test(c) || /휴무|휴업/.test(c) || RESTS.test(c)) return false;
      if (rangesIn(c).some((rg) => inRange(n, rg))) return true;
      const until = c.match(/12\/(29|30|31)[^|]{0,6}까지/); // '12/30까지 평소대로 영업'은 그 전날들도 확인된 것
      return singlesIn(c).some(([d]) => d === n) || (!!until && n >= 1229 && n <= 1200 + +until[1]);
    });
  }
  function dayStatus(r, ds, min) {
    if (ds === "2026-12-28" && r.open_1228_lunch === "closed") return { s: "x", t: "휴무", spans: [] };
    if (ds === "2026-12-28" && r.open_1228_lunch === "unknown") {
      const mon = (weekOf(r) || {}).mon || []; // 평소 월요일에도 안 여는 시각이면 물어볼 것도 없다
      if (min != null && mon.length && !mon.some((p) => min >= toMin(p[0]) && min < toMin(p[1]))) return { s: "x", t: "이 시각 휴무", spans: mon };
      return { s: "q", t: "여는지 모름", spans: [] };
    }
    const x = md(ds), k = W[x.w], n = x.m * 100 + x.d;
    const note = [r.hours_note, r.notice].filter(Boolean).join(" | ");
    const cl = closures(r.closed || "", note);
    const hit = hourHit(cl.hours, n);
    const hw = weekOf(r);
    let sp = hit ? hit.sp || [[hit.o, hit.c]] : null;
    if (!sp) {
      if (cl.out.some((rg) => inRange(n, rg))) return { s: "x", t: "연말 휴무", spans: [] };
      if (!hw) return { s: "q", t: "여는지 모름", spans: [] };
      sp = hw[k] || [];
      if (!sp.length && x.m === 12 && /12월(은|에는|도)?\s*영업/.test(note + (r.closed || ""))) sp = W.map((d) => hw[d] || []).find((v) => v.length) || [];
      if (!sp.length) return { s: "x", t: "휴무", spans: [] };
      const nth = ((r.closed_rule || {}).nth || []).some(([nn, w]) => w === k && Math.floor((x.d - 1) / 7) + 1 === nn);
      if (nth) return { s: "x", t: "휴무", spans: [] };
    }
    const t = sp.map((p) => `${p[0]}~${p[1].replace(/^2([4-9])/, (m0, h) => "0" + (+h - 4))}`).join(", ");
    const inside = min == null || sp.some((p) => min >= toMin(p[0]) && min < toMin(p[1]));
    if (!inside) return { s: "x", t: "이 시각 휴무", spans: sp };
    if (!hit && cl.generic && x.m === 12 && x.d >= 29) return { s: "w", t: "연말 휴무일 수도", h: t, spans: sp };
    if (!hit && x.m === 12 && x.d >= 21 && /12월 하순에 쉰다/.test(note)) return { s: "w", t: "연말 휴무일 수도", h: t, spans: sp };
    if (r.extra && /확인/.test(r.closed || "")) return { s: "w", t: t, h: t, spans: sp };
    // u: 평소엔 여는 요일이지만 연말 영업을 확인한 근거는 없음
    if (inYearEnd(n) && !yearEndSure(cl, normDates([r.closed, note].filter(Boolean).join(" | ")), n)) return { s: "o", t: t, spans: sp, u: true };
    return { s: "o", t: t, spans: sp, hit: !!hit, hitLo: (hit && hit.lo) || null };
  }
  function prevDay(ds) {
    const d = new Date(ds + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  function nextDay(ds) {
    const d = new Date(ds + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  function openNow(r, ds, min) {
    // 전날 밤 자정 넘어 이어지는 영업(예: 18:00-26:00)이 먼저 — 오늘이 휴무여도 새벽엔 아직 열려 있다
    const y = dayStatus(r, prevDay(ds));
    const los = y.hit ? [y.hitLo] : (r.lo_week || {})[W[md(prevDay(ds)).w]] || [], end = (i) => toMin(los[i] || y.spans[i][1]); // 주문이 끝났으면 문이 열려 있어도 여는 곳이 아니다
    const li = y.s !== "x" && y.s !== "q" ? (y.spans || []).findIndex((p, i) => toMin(p[1]) > 1440 && min + 1440 < end(i)) : -1, late = li >= 0;
    const st = late ? y : dayStatus(r, ds);
    const o = late ? { s: "open", t: `영업 중 · ${los[li] ? "주문 " : ""}${hm(end(li))}까지` } : openNow0(r, ds, min, st);
    if (o && o.s !== "closed") {
      if (st.s === "w") o.t += " · ⚠ 연말 휴무일 수도";
      else if (st.u) o.t += " · 평소 시간";
    }
    return o;
  }
  function openNow0(r, ds, min, st) {
    if (st.s === "x") return { s: "closed", t: "오늘 휴무" };
    if (!weekOf(r) || st.s === "q") return null;
    const k = W[md(ds).w];
    // 연말 특별 시간이 적힌 날은 그 시간으로 (평소 L.O.는 쓰지 않는다)
    const spans = (st.spans || []).map((p, i) => ({ o: toMin(p[0]), c: toMin(p[1]), lo: st.hit ? hitLast(r, ds, st, i) : ((r.lo_week || {})[k] || [])[i] }));
    if (!spans.length) return { s: "closed", t: "오늘 휴무" };
    for (const sp of spans) {
      const end = sp.lo ? toMin(sp.lo) : sp.c;
      if (!sp.lo && sp.c === 1440 && min >= sp.o) { const nx = dayStatus(r, nextDay(ds)); if (nx.s !== "x" && nx.s !== "q" && (nx.spans || []).some((p) => toMin(p[0]) === 0)) return { s: "open", t: "영업 중 · 자정 넘어서도 열어요" }; }
      if (min < sp.o) return { s: "later", t: `${hm(sp.o)} 오픈` };
      if (min < end) return end - min <= 60 ? { s: "soon", t: `${sp.lo ? "곧 주문 마감" : "곧 마감"} · ${hm(end)}` } : { s: "open", t: `영업 중 · ${sp.lo ? "주문 " : ""}${hm(end)}까지` };
    }
    return { s: "closed", t: "오늘 영업 끝" };
  }
  // 12/27 점심부터 12/31 저녁까지. 지도의 시각 메뉴와 다섯 칸이 같은 날짜를 쓴다.
  // time은 최종 일정(12/22)의 식사 시작 시각. key는 이 기기에 저장된 고른 끼니·후보·동선이 쓰는 이름이라
  // 예전 시각 그대로 둔다. 시각이 바뀌어도 이미 고른 가게가 그 칸에 남는다.
  const TRIP_DATES = ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"];
  const MEAL_SLOTS = [
    { date: "2026-12-27", time: "12:40", meal: "lunch", label: "12/27 점심", hotel: "kyoto" },
    { date: "2026-12-27", time: "19:00", meal: "dinner", label: "12/27 저녁", hotel: "kyoto" },
    { date: "2026-12-28", time: "14:00", key: "2026-12-28|12:30", meal: "lunch", label: "12/28 점심", hotel: "kyoto" },
    { date: "2026-12-28", time: "19:40", key: "2026-12-28|19:00", meal: "dinner", label: "12/28 저녁", hotel: "osaka" },
    { date: "2026-12-29", time: "12:45", key: "2026-12-29|12:30", meal: "lunch", label: "12/29 점심", hotel: "osaka" },
    { date: "2026-12-29", time: "19:45", key: "2026-12-29|19:00", meal: "dinner", label: "12/29 저녁", hotel: "osaka" },
    { date: "2026-12-30", time: "13:00", key: "2026-12-30|12:30", meal: "lunch", label: "12/30 점심", hotel: "osaka" },
    { date: "2026-12-30", time: "20:00", key: "2026-12-30|19:00", meal: "dinner", label: "12/30 저녁", hotel: "osaka" },
    { date: "2026-12-31", time: "11:45", key: "2026-12-31|12:30", meal: "lunch", label: "12/31 점심", hotel: "osaka" },
    { date: "2026-12-31", time: "19:00", meal: "dinner", label: "12/31 저녁", hotel: "osaka" },
  ];
  // 숙소에서 먼 끼니는 그 시각 있을 곳을 기준으로 고른다. 나머지(12/28·12/30 저녁, 12/31 점심)는 난바 호텔 기준.
  const SLOT_PLACES = {
    "2026-12-27|dinner": { region: "kyoto", lat: 35.00385, lng: 135.77125, n: "가모가와·폰토초" },
    "2026-12-29|lunch": { region: "osaka", lat: 34.65516, lng: 135.42939, n: "가이유칸·덴포잔" },
    "2026-12-29|dinner": { region: "osaka", lat: 34.65254, lng: 135.50631, n: "신세카이" },
    "2026-12-30|lunch": { region: "osaka", lat: 34.70251, lng: 135.49618, n: "오사카역" },
  };
  const PLACE_METERS = 1000;
  const CLOCK = MEAL_SLOTS.map((s) => [s.date, s.time, s.label]);
  const MEAL_LS = "matzip:meal";
  const PICK_LS = "matzip:picks";
  const CMP_LS = "matzip:cmp";
  const TILE_CAP = 400;
  const SAVE_AREAS = [
    { n: "교토 호텔", lat: 34.988735, lng: 135.759003 },
    { n: "오사카 호텔", lat: 34.66573, lng: 135.497574 },
    { n: "기온", lat: 35.0037, lng: 135.7758 },
    { n: "난바", lat: 34.66616, lng: 135.50027 },
    { n: "아라시야마", lat: 35.0168, lng: 135.6760 },
    { n: "덴포잔", lat: 34.65516, lng: 135.42939 },
    { n: "신세카이", lat: 34.65, lng: 135.509 },
    { n: "우메다", lat: 34.70251, lng: 135.49618 },
    { n: "간사이공항", lat: 34.4347, lng: 135.244 },
  ];
  const DAY_KO = { sun: "일", mon: "월", tue: "화", wed: "수", thu: "목", fri: "금", sat: "토" };
  const BOOK_KO = { "앱예약": "앱", "전화예약만": "전화", "원격줄서기": "번호표", "현장방문": "현장" };

  function tripMarks(r, min) {
    return TRIP_DATES.map((ds) => {
      const st = dayStatus(r, ds, min);
      const kind = st.s === "o" ? "open" : st.s === "x" ? "closed" : "check";
      const off = kind === "closed" && min != null && dayStatus(r, ds).s !== "x";
      const word = off ? "그 시각엔 안 열어요" : kind === "closed" ? "휴무" : kind === "check" ? "여는지 확인 필요" : st.u ? "평소 영업 · 연말 공지 못 찾음" : "영업";
      return { date: ds, day: md(ds).d, kind, u: !!st.u, t: st.t, name: `12/${md(ds).d} ${word}` };
    });
  }
  function jaSnippet(text) {
    const src = String(text || "");
    const bits = src.match(/[（(][^）)]+[）)]/g) || [src];
    for (const bit of bits) {
      const m = bit.match(/[\u3040-\u30ff\u3400-\u9fff々]{2,}/);
      if (m) return m[0];
    }
    return "";
  }
  function pointJa(r) {
    if (!r) return "";
    const dish = String(r.dish || "");
    const ja = String(r.dish_ja || "").trim();
    const shop = String(r.name_ja || "").trim();
    if (ja && !dish.includes(ja) && ja !== shop) return ja;
    if (ja && dish.includes(ja)) return "";
    for (const src of [r.signature, r.serves]) {
      const sn = jaSnippet(src);
      if (sn && sn !== shop && !dish.includes(sn)) return sn;
    }
    return "";
  }
  function pointLine(r) {
    const ko = String((r && r.dish) || "").trim();
    const ja = pointJa(r);
    if (!ko) return ja;
    if (!ja) return ko;
    return ko + " / " + ja;
  }
  function localPhone(p) {
    return String(p || "").trim().replace(/^\+81[\s-]?/, "0");
  }
  function yearEndUnconfirmed(r) {
    return TRIP_DATES.some((ds) => md(ds).d >= 29 && dayStatus(r, ds).s === "w");
  }
  function mustBook(r) { return r && r.reservation === "필수"; }
  function callTargets(list, opt) {
    const chosen = !!(opt && opt.chosen);
    const base = (list || []).filter((r) => r && r.phone && (mustBook(r) || yearEndUnconfirmed(r) || (chosen && r.reservation === "권장")));
    if (!opt) return base;
    const saved = new Set(opt.saved || []);
    if (opt.chosen) return base.filter((r) => saved.has(r.id));
    const near = new Set(opt.near || []);
    const tier = opt.tier == null ? 3 : opt.tier;
    return base.filter((r) => saved.has(r.id) || near.has(r.id) || (r.legend_level || 0) >= tier);
  }
  function bookHm(spans) {
    if (!spans || !spans.length) return "";
    const eve = spans.find((p) => (toMin(p[0]) <= 19 * 60 && toMin(p[1]) > 19 * 60) || toMin(p[0]) >= 16 * 60);
    const sp = eve || spans[0];
    const o = toMin(sp[0]), c = toMin(sp[1]);
    if (19 * 60 >= o && 19 * 60 < c) return "19:00";
    return sp[0];
  }
  function jaClock(hm) {
    const [h, m] = String(hm || "0:0").split(":").map((n) => +n || 0);
    return m ? `${h}時${m}分` : `${h}時`;
  }
  function callSlot(r) {
    const dates = yearEndUnconfirmed(r) && !mustBook(r)
      ? TRIP_DATES.filter((ds) => md(ds).d >= 29 && dayStatus(r, ds).s === "w")
      : TRIP_DATES.filter((ds) => dayStatus(r, ds).s !== "x");
    const ds = (dates[0]) || TRIP_DATES.find((d) => (dayStatus(r, d).spans || []).length) || TRIP_DATES[0];
    const spans = dayStatus(r, ds).spans || [];
    const time = bookHm(spans);
    const min = time ? toMin(time) : null;
    const meal = min == null ? "시간 확인" : min < 11 * 60 ? "아침" : min < 16 * 60 ? "점심" : "저녁";
    const x = md(ds);
    return { date: ds, time, meal, label: `${x.m}/${x.d} ${meal}` };
  }
  function callWhen(r) { return callSlot(r).date; }
  function callSentence(r, party, slot) {
    const n = party || 2;
    const use = slot && slot.date && dayStatus(r, slot.date, slot.time ? toMin(slot.time) : null).s !== "x" ? slot : callSlot(r);
    const x = md(use.date);
    const when = `${x.m}月${x.d}日（${"日月火水木金土"[x.w]}）` + (use.time ? ` ${jaClock(use.time)}` : "");
    if (mustBook(r) || (r && r.reservation === "권장")) return `${when}、${n}名で予約をお願いしたいのですが、空いていますか。`;
    return `${when}、${n}名で伺いたいのですが、営業していますか。`;
  }
  function nextMeal(now) {
    const date = (now && now.date) || "2026-11-30";
    const min = now && now.min != null ? now.min : 0;
    const hit = MEAL_SLOTS.find((s) => s.date > date || (s.date === date && toMin(s.time) > min));
    return hit || MEAL_SLOTS[MEAL_SLOTS.length - 1];
  }
  function walkIn(r) {
    if (!r || r.reservation === "필수" || r.reservation === "권장") return false;
    return r.booking_type === "현장방문" || r.booking_type === "전화예약만";
  }
  function openingCue(r, date, min) {
    if (!walkIn(r)) return "";
    const lv = r.wait && r.wait.level;
    if (lv == null || lv < 1) return "";
    if (min == null) return "";
    const ds = date || TRIP_DATES[0];
    const st = dayStatus(r, ds);
    const spans = st.spans || [];
    if (!spans.length || st.s === "x" && !spans.some((p) => toMin(p[0]) > min)) return "";
    if (spans.some((p) => min >= toMin(p[0]) && min < toMin(p[1]))) return "";
    const next = spans.find((p) => toMin(p[0]) > min);
    if (!next) return "";
    return `영업 시작에 도착 · ${next[0]}`;
  }
  function closedLabel(r) {
    const hw = weekOf(r);
    if (!hw) return "";
    const off = W.filter((k) => Array.isArray(hw[k]) && !hw[k].length);
    const nth = ((r.closed_rule || {}).nth || []).map(([n, k]) => `${["", "첫", "둘", "셋", "넷", "다섯"][n]}째 ${DAY_KO[k]}`);
    if (!off.length && nth.length) return "휴무 " + nth.join("·");
    if (!off.length) return /부정기/.test(r.closed || "") ? "쉬는 날 부정기" : "쉬는 요일 없음"; // 연중무휴라고 하면 바로 옆 연말 휴무 공지와 어긋난다
    if (off.length >= 4) return "";
    return "휴무 " + off.map((k) => DAY_KO[k]).join("·");
  }
  function factsLine(r) {
    return closedLabel(r);
  }

  // 고르는 칸은 12/27 점심부터 12/31 점심까지. 12/31 저녁은 시계에만 있다.
  function chooseSlots() {
    return MEAL_SLOTS.filter((s) => s.date < "2026-12-31" || s.meal !== "dinner");
  }
  function slotKey(s) { return s ? s.key || s.date + "|" + s.time : ""; }
  // 저장된 이름(key)과 지금 시각(date|time) 둘 다로 찾는다.
  function slotByKey(k) { return MEAL_SLOTS.find((s) => slotKey(s) === k || s.date + "|" + s.time === k) || null; }
  function slotOn(date, meal) {
    const slots = MEAL_SLOTS.filter((s) => s.date === date);
    return slots.find((s) => s.meal === meal) || slots[0] || null;
  }
  function hotelOn(date, time) {
    if (date < "2026-12-28" || (date === "2026-12-28" && toMin(time) < 16 * 60)) return "kyoto";
    return "osaka";
  }
  // 여행 칸이 아니면 같은 시각을 그대로 남긴다. 오늘 저녁이 12/29가 아니어도 다른 페이지가 그 시를 본다.
  function hourSlot(date, time) {
    const known = slotByKey((date || "") + "|" + (time || ""));
    if (known) return known;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) || !/^\d{1,2}:\d{2}$/.test(String(time || ""))) return null;
    const t = padHm(time);
    const meal = toMin(t) < 16 * 60 ? "lunch" : "dinner";
    const x = md(date);
    return { date, time: t, meal, label: `${x.m}/${x.d} ${meal === "lunch" ? "점심" : "저녁"} ${t}`, hotel: hotelOn(date, t), hour: true };
  }
  // 일정·동선 맛집에서 가게로 가는 링크. 가게 카드가 '다음 끼니'가 아니라 그 일정의 날짜·시각으로 영업을 보고, 그 끼니에 담게 한다.
  function placeHref(id, ds, at, kind) {
    return `./?at=${ds}T${at}${kind === "lunch" || kind === "dinner" ? "&meal=" + kind : ""}#${encodeURIComponent(id)}`;
  }
  function linkAt(search) {
    const q = new URLSearchParams(search || ""), m = (q.get("at") || "").match(/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/);
    if (!m || !TRIP_DATES.includes(m[1])) return null;
    const kind = q.get("meal"), x = md(m[1]), time = m[2] + ":" + m[3];
    return { date: m[1], time, label: `${x.m}/${x.d} ${time}`, slot: MEAL_SLOTS.find((s) => s.date === m[1] && s.meal === kind) || null };
  }
  function pickSlot(date, meal) {
    const choose = chooseSlots().filter((s) => s.date === date);
    return choose.find((s) => s.meal === meal) || choose[0] || null;
  }
  // 시간표가 이미 이름을 적은 점심. 줄이 길거나 시간 안에 못 먹는 집은 뺐다.
  // 12/27은 14:00 호텔 앞 택시 전 교토역 근처, 12/28은 사가노 10호 도착(13:56) 뒤 토롯코 사가역 근처.
  const NAMED = {
    "2026-12-27": {
      ids: ["kyoto-167", "kyoto-169", "kyoto-009", "kyoto-175", "kyoto-174", "kyoto-278", "kyoto-281"],
      names: ["츠쿠모 우동", "모리타야(앱예약)", "신푸쿠사이칸", "도다이"],
      region: "kyoto", lat: 34.98535, lng: 135.75877, n: "교토역",
    },
    "2026-12-28": {
      ids: ["kyoto-059", "kyoto-179", "kyoto-181", "kyoto-180", "kyoto-183", "kyoto-177", "kyoto-178", "kyoto-227", "kyoto-387", "kyoto-386", "kyoto-388", "kyoto-209", "kyoto-407"],
      names: ["아라시야마 다이젠", "사가 토후 이네", "아라시야마 요시다", "아라시야마 우동 오즈루"],
      region: "kyoto", lat: SAGA_TOROKKO.lat, lng: SAGA_TOROKKO.lng, n: "토롯코 사가",
    },
  };
  function namedSlot(slot) {
    if (!slot || slot.meal !== "lunch" || !NAMED[slot.date]) return null;
    const x = NAMED[slot.date];
    return { ids: x.ids.slice(), names: x.names.slice(), region: x.region, lat: x.lat, lng: x.lng, n: x.n };
  }
  function slotPlace(slot) {
    return (slot && SLOT_PLACES[slot.date + "|" + slot.meal]) || null;
  }
  function sweetShop(r) {
    return /화과자|디저트|카페|젤라또|빙수/.test(String((r && r.category) || ""));
  }
  function slotFocus(slot) {
    if (!slot) return null;
    const named = namedSlot(slot);
    if (named) return { region: named.region, lat: named.lat, lng: named.lng, n: named.n, hotel: slot.hotel, ids: named.ids };
    const place = slotPlace(slot);
    if (place) return { region: place.region, lat: place.lat, lng: place.lng, n: place.n, hotel: slot.hotel, place: true };
    const home = SAVE_AREAS.find((a) => a.n.indexOf(slot.hotel === "kyoto" ? "교토" : "오사카") === 0);
    return { region: slot.hotel === "kyoto" ? "kyoto" : "osaka", hotel: slot.hotel, lat: home && home.lat, lng: home && home.lng, n: home && home.n };
  }
  // 그 칸의 목록. 시간표에 이름이 있으면 그 집만, 숙소에서 먼 끼니는 그곳 1km 안의 식사, 여행 당일은 15분 안.
  function hereFilter(slot, now) {
    if (!slot || slot.hour) return null;
    const named = namedSlot(slot);
    const onDay = !!(now && slot.date === now.date);
    const place = slotPlace(slot);
    if (named) return { open: true, meters: 0, lat: named.lat, lng: named.lng, ids: named.ids.slice(), savory: false, label: named.n };
    if (place) return { open: true, meters: PLACE_METERS, lat: place.lat, lng: place.lng, ids: null, savory: true, label: place.n };
    if (!onDay) return null;
    const focus = slotFocus(slot);
    return { open: true, meters: 1200, lat: focus && focus.lat, lng: focus && focus.lng, ids: null, savory: false, label: focus && focus.n };
  }
  // 빈 칸을 열었을 때 호텔 근처가 고르는 종류. 숙소에서 먼 끼니는 호텔 목록이 아니라 지도다.
  function sectionKey(slot, sections) {
    const has = (k) => (sections || []).some((s) => s.k === k);
    if (!slot) return "all";
    if (slot.meal === "dinner" && has("dinner")) return "dinner";
    if (slot.meal === "lunch" && has("lunch")) return "lunch";
    if (slot.meal === "lunch" && has("ramen")) return "ramen";
    if (slot.meal === "lunch" && has("morning")) return "morning";
    return "all";
  }
  function listedOpen(list, slot, taken, hotels) {
    const focus = slotFocus(slot);
    if (!focus || focus.place) return null;
    const h = (hotels || []).find((x) => x.id === (focus.hotel || slot.hotel));
    if (!h) return null;
    const key = sectionKey(slot, h.sections);
    const sec = key === "all" ? null : (h.sections || []).find((s) => s.k === key);
    if (!sec) return null;
    const by = new Map((list || []).filter((r) => r && r.id).map((r) => [r.id, r]));
    const min = toMin(slot.time);
    for (let i = 0; i < (sec.items || []).length; i++) {
      const r = by.get(sec.items[i].id);
      if (!r || r.lat == null || taken.has(r.id) || bookedOut(r)) continue;
      if (dayStatus(r, slot.date, min).s !== "o") continue;
      return r;
    }
    return null;
  }
  // 아직 예약하지 않은 필수 예약, 그리고 7~10석 카운터는 빈 칸에 넣지 않는다.
  function bookedOut(r) {
    if (!r || r.reservation === "필수") return true;
    const text = [r.why, r.tips, r.booking_note].filter(Boolean).join(" ");
    return (text.match(/(\d+)\s*석/g) || []).some((s) => parseInt(s, 10) <= 10);
  }
  function walkRank(r) {
    if (!r) return 2;
    if (r.reservation === "불가" || r.booking_type === "현장방문") return 0;
    if (r.reservation === "권장") return 2;
    return 1;
  }
  function bestOpen(list, slot, taken, hotels) {
    const named = namedSlot(slot);
    if (named) {
      const by = new Map((list || []).filter((r) => r && r.id).map((r) => [r.id, r]));
      for (let i = 0; i < named.ids.length; i++) {
        const r = by.get(named.ids[i]);
        if (!r || taken.has(r.id) || bookedOut(r)) continue;
        if (dayStatus(r, slot.date, toMin(slot.time)).s !== "o") continue;
        return r;
      }
      return null;
    }
    const listed = listedOpen(list, slot, taken, hotels);
    if (listed) return listed;
    const focus = slotFocus(slot);
    if (!focus || focus.lat == null) return null;
    if (hotels && hotels.length && !focus.place) return null;
    const origin = { lat: focus.lat, lng: focus.lng };
    const min = toMin(slot.time);
    const pool = (list || []).filter((r) => r && r.id && r.lat != null && !taken.has(r.id) && !bookedOut(r) && (!focus.region || r.region === focus.region) && dayStatus(r, slot.date, min).s === "o");
    if (focus.place) {
      const savory = pool.filter((r) => !sweetShop(r) && dist(origin, r) <= PLACE_METERS);
      savory.sort((a, b) => walkRank(a) - walkRank(b) || dist(origin, a) - dist(origin, b));
      return savory[0] || null;
    }
    const near = pool.filter((r) => dist(origin, r) <= 1500);
    const use = near.length ? near : pool;
    use.sort((a, b) => (b.legend_level || 0) - (a.legend_level || 0) || (b.tabelog_score || 0) - (a.tabelog_score || 0) || dist(origin, a) - dist(origin, b));
    return use[0] || null;
  }
  function fillSlots(list, picks, hotels) {
    const taken = new Set(Object.values(picks || {}).filter(Boolean));
    const chosen = [];
    chooseSlots().forEach((slot) => {
      if ((picks || {})[slotKey(slot)]) return;
      const place = bestOpen(list, slot, taken, hotels);
      if (!place) return;
      taken.add(place.id);
      chosen.push({ slot, place });
    });
    return { chosen };
  }
  function readMeal(store) {
    if (!store || !store.getItem) return { kind: "unset" };
    const raw = store.getItem(MEAL_LS);
    if (raw == null || raw === "") return { kind: "unset" };
    let v;
    try { v = JSON.parse(raw); } catch (e) { return { kind: "unset" }; }
    if (v && v.now) return { kind: "now" };
    const slot = v && hourSlot(v.date, v.time);
    if (!slot) return { kind: "unset" };
    return slot.hour ? { kind: "hour", slot } : { kind: "slot", slot };
  }
  // 저녁을 앞 일정에서 먼저 먹기로 고른 날(12/29 18:15 잔잔요코초): 그 일정을 돌려준다
  function eatStop(day, id) { return (id && day.stops.find((s) => s.eat && (s.eat.opts || []).some((o) => o.id === id))) || null; }
  function writeMeal(store, slotOrNow) {
    if (!store || !store.setItem) return null;
    const put = (v) => { try { store.setItem(MEAL_LS, JSON.stringify(v)); } catch (e) { /* 저장 공간이 꽉 차도 화면은 그대로 */ } };
    if (!slotOrNow) { put({ now: true }); return null; }
    const slot = hourSlot(slotOrNow.date, slotOrNow.time);
    if (!slot) return null;
    put({ date: slot.date, time: slot.time });
    return slot;
  }
  function slotClosed(r, slot) {
    if (!r || !slot || !slot.date) return false;
    return dayStatus(r, slot.date, toMin(slot.time)).s === "x";
  }
  function dayNote(slot) {
    if (slot && slot.date === "2026-12-29" && slot.meal === "lunch") return "가장 빠른 건 가이유칸 옆 덴포잔 마켓플레이스 2층 푸드코트예요(10:30~20시).";
    if (!slot || slot.date !== "2026-12-31") return "";
    return "12/31(오미소카)은 일찍 닫는 가게가 많아요. 점심은 여는 걸 확인한 곳이나 역·공항 안에서 드세요.";
  }
  // 일정에서 그 끼니에 피하라고 한 곳과 이유(data/itinerary.js 의 avoidIds 와 같아야 한다. test_itinerary 가 확인)
  const AVOID = {
    "2026-12-27|lunch": { "kyoto-010": "휴일 낮에는 줄이 1시간 넘어요", "kyoto-046": "주말 점심은 11:30과 13:30에만 받아요", "kyoto-047": "점심에는 1시간 넘게 기다리는 날이 많아요" },
    "2026-12-27|dinner": { "kyoto-005": "번호표가 일찍 끝나 저녁에는 들어가기 어려워요" },
    "2026-12-28|lunch": { "kyoto-139": "14시면 점심이 끝나요" },
    "2026-12-31|lunch": { "osaka-041": "점심에 30~50분 기다려서 13시 짐 찾기에 빠듯해요", "osaka-025": "12/31에는 쉬어요" },
  };
  // 일정에 적어 둔 그 끼니의 후보(data/itinerary.js 의 opts·extra 와 같아야 한다. test_itinerary 가 확인)
  const PLANNED = {
    "2026-12-27|lunch": ["kyoto-009", "kyoto-167", "kyoto-175", "kyoto-278", "kyoto-281", "kyoto-169"],
    "2026-12-27|dinner": ["kyoto-013", "kyoto-017", "kyoto-003", "kyoto-327", "kyoto-002", "kyoto-395", "kyoto-302", "kyoto-204"],
    "2026-12-28|lunch": ["kyoto-209", "kyoto-227", "kyoto-059", "kyoto-397", "kyoto-387", "kyoto-180", "kyoto-388", "kyoto-386", "kyoto-183"],
    "2026-12-28|dinner": ["osaka-279", "osaka-549", "osaka-278", "osaka-042", "osaka-444", "osaka-484", "osaka-026", "osaka-165", "osaka-250", "osaka-419", "osaka-031"],
    "2026-12-29|lunch": ["osaka-697", "osaka-099", "osaka-643", "osaka-323"],
    "2026-12-29|dinner": ["osaka-052", "osaka-671", "osaka-672", "osaka-666", "osaka-712"],
    "2026-12-30|lunch": ["osaka-317", "osaka-110", "osaka-381", "osaka-318", "osaka-265", "osaka-373", "osaka-711"],
    "2026-12-30|dinner": ["osaka-024", "osaka-426", "osaka-444", "osaka-025", "osaka-042", "osaka-484", "osaka-636"],
    "2026-12-31|lunch": ["osaka-300", "osaka-484", "osaka-439", "osaka-754", "osaka-275", "osaka-095", "osaka-029", "osaka-280"],
  };
  const planned = (slot, id) => !!slot && (PLANNED[slot.date + "|" + slot.meal] || []).includes(id);
  // 아침·저녁 전에 먼저 먹을 곳(eat)·간식 후보(data/itinerary.js 와 같아야 한다. test_itinerary 가 확인)
  const PLANNED_LIGHT = {
    breakfast: ["kyoto-010", "kyoto-329", "kyoto-208", "kyoto-192", "kyoto-045", "kyoto-166", "kyoto-167", "kyoto-210", "kyoto-407", "osaka-094", "osaka-277", "osaka-311", "osaka-441", "osaka-510", "osaka-696", "osaka-820", "osaka-755"],
    eat: ["osaka-053", "osaka-055", "osaka-087"],
    snack: ["kyoto-007", "kyoto-014", "kyoto-018", "kyoto-058", "kyoto-190", "kyoto-193", "kyoto-194", "kyoto-195", "kyoto-197", "kyoto-198", "kyoto-212", "kyoto-213", "kyoto-393", "osaka-027", "osaka-038", "osaka-044", "osaka-061", "osaka-097", "osaka-102", "osaka-104", "osaka-245", "osaka-301", "osaka-302", "osaka-303", "osaka-304", "osaka-305", "osaka-306", "osaka-314", "osaka-315", "osaka-319", "osaka-324", "osaka-325", "osaka-326", "osaka-333", "osaka-701", "osaka-706"],
  };
  const PLAN_NEAR = 850; // 걸어서 11분 안
  // 지금 있는 자리에서 가까운 일정 후보인가. 날짜가 아니라 자리로 본다: 늦어지거나 비로 29·30일 오후를 바꿔도 맞는다
  function plannedHere(id, ds, min, meters) {
    if (min == null) return false;
    if (meters == null) return planned(slotNear(ds, min), id);
    if (meters > PLAN_NEAR) return false;
    const of = (kind) => Object.keys(PLANNED).some((k) => k.endsWith("|" + kind) && PLANNED[k].includes(id));
    if (PLANNED_LIGHT.snack.includes(id) && !(min < 660 && PLANNED_LIGHT.breakfast.includes(id)) && !(min >= 1050 && of("dinner"))) return "snack";
    if (min < 660) return PLANNED_LIGHT.breakfast.includes(id);
    if (min >= 1050) return of("dinner") || PLANNED_LIGHT.eat.includes(id);
    return mealHour(min, ds) && of("lunch");
  }
  // 위치를 켜지 않았을 때 목록의 기준: 일정에서 그 시각에 있을 동네. [이때부터, 위도, 경도, 이름, 지역]
  const SPOTS = {
    "2026-12-27": [["00:00", 34.98535, 135.75877, "교토역", "kyoto"], ["14:10", 34.9943, 135.78444, "기요미즈데라", "kyoto"], ["15:30", 34.99657, 135.78098, "산넨자카", "kyoto"], ["16:30", 35.0036, 135.77826, "야사카 신사", "kyoto"], ["17:00", 35.00448, 135.77514, "기온", "kyoto"], ["18:00", 35.00385, 135.77125, "가모가와", "kyoto"], ["20:45", 34.988735, 135.759003, "교토 호텔", "kyoto"]],
    "2026-12-28": [["00:00", 34.988735, 135.759003, "교토 호텔", "kyoto"], ["08:40", 35.01287, 135.67776, "도게츠교", "kyoto"], ["09:50", 35.01562, 135.67378, "텐류지", "kyoto"], ["12:20", 35.01856, 135.68076, "토롯코 사가역", "kyoto"], ["15:15", 34.988735, 135.759003, "교토 호텔", "kyoto"], ["16:20", 34.66573, 135.497574, "오사카 호텔", "osaka"], ["17:45", 34.67496, 135.5007, "신사이바시", "osaka"], ["18:40", 34.66797, 135.50312, "도톤보리", "osaka"]],
    "2026-12-29": [["00:00", 34.66573, 135.497574, "오사카 호텔", "osaka"], ["09:20", 34.65516, 135.42939, "덴포잔", "osaka"], ["15:20", 34.64577, 135.51401, "하루카스", "osaka"], ["17:45", 34.65254, 135.50631, "신세카이", "osaka"], ["21:15", 34.66573, 135.497574, "오사카 호텔", "osaka"]],
    "2026-12-30": [["00:00", 34.66573, 135.497574, "오사카 호텔", "osaka"], ["09:00", 34.70251, 135.49618, "오사카역", "osaka"], ["14:00", 34.7069, 135.5051, "나카자키초", "osaka"], ["15:30", 34.6747, 135.5013, "신사이바시", "osaka"], ["17:45", 34.66417, 135.50172, "난바", "osaka"]],
    "2026-12-31": [["00:00", 34.66573, 135.497574, "오사카 호텔", "osaka"], ["09:10", 34.66533, 135.50698, "구로몬 시장", "osaka"], ["10:10", 34.6644, 135.5036, "센니치마에", "osaka"], ["11:30", 34.66573, 135.497574, "오사카 호텔", "osaka"], ["13:20", 34.66282, 135.50171, "난카이 난바역", "osaka"], ["14:05", 34.43593, 135.24341, "간사이공항", "osaka"]],
  };
  function spotAt(ds, min) {
    const xs = SPOTS[ds];
    if (!xs) return null;
    const x = xs.filter((s) => toMin(s[0]) <= min).pop();
    return { lat: x[1], lng: x[2], n: x[3], region: x[4] };
  }
  function avoidWhy(slot, id) {
    const a = slot && AVOID[slot.date + "|" + slot.meal];
    return (a && a[id]) || "";
  }
  // 메뉴 이름의 일본어 음차만 있고 뜻이 없을 때 붙이는 일반 설명. 그 가게만의 주장은 여기 넣지 않는다.
  const FOOD_GLOSS = [
    ["나마유바", "생 두부 껍질"],
    ["하코즈시", "눌러 만든 초밥"],
    ["이나리즈시", "유부초밥"],
    ["사바즈시", "고등어 초밥"],
    ["마스즈시", "송어 초밥"],
    ["오코노미야키", "양배추 부침"],
    ["모던야키", "면을 넣은 오코노미야키"],
    ["키츠네우동", "유부 우동"],
    ["니신소바", "청어 메밀국수"],
    ["자루소바", "찬 메밀국수"],
    ["가케소바", "따뜻한 메밀국수"],
    ["히츠마부시", "장어덮밥"],
    ["샤부샤부", "육수에 데치는 얇은 고기"],
    ["와라비모치", "고사리 묵"],
    ["도라야키", "팥소 넣은 팬케이크빵"],
    ["다이후쿠", "팥소 찹쌀떡"],
    ["오차즈케", "밥에 차를 부은 요리"],
    ["오니기리", "주먹밥"],
    ["멘치카츠", "다진 고기 튀김"],
    ["히레카츠", "안심 튀김"],
    ["로스카츠", "등심 튀김"],
    ["쿠시카츠", "꼬치 튀김"],
    ["비프카츠", "소고기 튀김"],
    ["규카츠", "소고기 튀김"],
    ["타코야키", "문어 반죽 구이"],
    ["아카시야키", "작은 문어볼"],
    ["네기야키", "파 부침"],
    ["부타타마", "돼지고기와 계란 부침"],
    ["도테야키", "소 힘줄 된장조림"],
    ["모츠나베", "내장 전골"],
    ["돈코츠", "돼지뼈 육수"],
    ["츠케멘", "국물에 찍어 먹는 면"],
    ["야키토리", "닭꼬치"],
    ["야키니쿠", "고기구이"],
    ["스키야키", "간장 전골"],
    ["오마카세", "셰프가 고르는 코스"],
    ["카이세키", "차례로 내는 정식"],
    ["가이세키", "차례로 내는 정식"],
    ["가라아게", "닭튀김"],
    ["오반자이", "교토 가정식 반찬"],
    ["치라시", "회를 올린 초밥"],
    ["니기리", "한 점 초밥"],
    ["사시미", "회"],
    ["타타키", "겉만 구운 회"],
    ["호루몬", "내장 구이"],
    ["부타만", "돼지고기 만두"],
    ["슈마이", "만두"],
    ["주와리", "메밀만 쓴 면"],
    ["니하치", "메밀 8·밀가루 2"],
    ["아라비키", "굵게 간 메밀"],
    ["만요가유", "죽"],
    ["유도후", "두부 전골"],
    ["게미소", "게 내장"],
    ["우나쥬", "장어덮밥"],
    ["유바", "두부 껍질"],
    ["오뎅", "어묵탕"],
    ["아부리", "겉만 구운"],
  ];
  function glossBare(text) {
    let out = String(text || "");
    const terms = FOOD_GLOSS.slice().sort((a, b) => b[0].length - a[0].length);
    terms.forEach(([term, gloss]) => {
      if (!term) return;
      let from = 0;
      while (from < out.length) {
        const i = out.indexOf(term, from);
        if (i < 0) return;
        const covered = terms.some(([t]) => t !== term && t.length > term.length && i >= t.length - term.length && out.slice(i - (t.length - term.length), i + term.length) === t);
        const nxt = out.charAt(i + term.length);
        // 일본어 괄호만 있으면 뜻이 줄 끝에 가려진다. 한글 뜻을 괄호 앞에 붙인다.
        if (!covered && (nxt === "(" || nxt === "（")) {
          const closeCh = nxt === "(" ? ")" : "）";
          const close = out.indexOf(closeCh, i + term.length + 1);
          if (close >= 0) {
            const inside = out.slice(i + term.length + 1, close);
            if (!inside.includes(gloss) && !/[가-힣]/.test(inside)) {
              out = out.slice(0, i + term.length + 1) + gloss + "·" + inside + out.slice(close);
            }
          }
          return;
        }
        const head = out.slice(0, i), inBr = head.split("(").length !== head.split(")").length;
        if (!covered && !(inBr && /^(오코노미야키|타코야키)$/.test(term)) && out.indexOf(gloss) < 0) { // 괄호 안의 흔한 음식 이름까지 풀면 괄호가 겹친다
          out = out.slice(0, i + term.length) + "(" + gloss + ")" + out.slice(i + term.length);
          return;
        }
        from = i + term.length;
      }
    });
    return out;
  }
  function yenFigures(s) {
    const out = [];
    const re = /(\d[\d,]*(?:~\d[\d,]*)?(?:\s*[·・]\s*\d[\d,]*(?:~\d[\d,]*)?)*)\s*엔/g;
    const text = String(s || "");
    let m;
    while ((m = re.exec(text))) {
      const bits = m[1].split(/\s*[·・]\s*/);
      bits.forEach((b) => out.push(b.replace(/\s+/g, "") + "엔"));
    }
    return out;
  }
  // '4,400·6,600엔'과 '3,800엔·6,500엔'은 한 금액이다. 가운데 점으로 문장을 나누는 경우만 자른다.
  function yenClauses(note) {
    const parts = [];
    let start = 0;
    const re = /\s*·\s*/g;
    let m;
    while ((m = re.exec(note))) {
      const left = note.slice(start, m.index);
      const right = note.slice(m.index + m[0].length);
      if (/(?:\d|엔)\s*$/.test(left) && /^\d/.test(right)) continue;
      parts.push(left.trim());
      start = m.index + m[0].length;
    }
    parts.push(note.slice(start).trim());
    return parts.filter(Boolean);
  }
  // 문장에 이미 있는 금액은 가격 줄에서 빼서 1,380엔을 두 번 쓰지 않는다.
  // 범위의 앞자리만 남기고 6,600엔을 지우지는 않는다.
  function yenKept(sentence, note) {
    const noteStr = String(note || "").trim();
    if (!noteStr) return "";
    const have = new Set(yenFigures(sentence).map((x) => x.replace(/\s+/g, "")));
    if (!have.size) return noteStr;
    return yenClauses(noteStr).filter((part) => {
      const figs = yenFigures(part).map((x) => x.replace(/\s+/g, ""));
      if (!figs.length) return true;
      return figs.some((f) => !have.has(f));
    }).join(" · ").trim();
  }
  function dishLead(dish) {
    return String(dish || "").trim().split(/[(\/（]/)[0].trim();
  }
  function hangulRun(s) {
    return (String(s || "").match(/[가-힣]+/g) || []).join("");
  }
  // 목록·핀·폰 카드에 한 번만. serves 와 signature 가 같으면 그 문장만.
  // 메뉴 이름과 한글이 똑같으면(뜻풀이가 없으면) 줄을 더하지 않는다.
  function priceText(note) {
    const raw = String(note || "").trim();
    if (!raw || raw.toLowerCase() === "unknown") return "확인 필요";
    // 출처 표기와 999엔 단위를 걷어 낸다: '저녁 5,000~5,999엔 (타베로그), 후기 집계 10,000~14,999엔' → '저녁 5,000~6,000엔 · 후기 평균 10,000~15,000엔'
    return raw
      .replace(/[–〜～]/g, "~")
      .replace(/(\d[\d,]*9)(?=엔)/g, (n) => { const v = +n.replace(/,/g, ""); return v % 1000 === 999 ? (v + 1).toLocaleString("en-US") : n; })
      .replace(/(?:후기|리뷰) (?:집계|기준|평균)/g, "후기 평균")
      .replace(/\s*\((?:타베로그|가게 기준)[^)\d]*\)/g, "").replace(/\s*\((?:후기 평균|공식 사이트|TableCheck|구루나비 기준)\)/g, "").replace(/, (?:TableCheck 기준|후기 평균)(?=\))/g, "").replace(/, TableCheck 기준(?= )/g, " ·")
      .replace(/\s*\(타베로그, ?([^)]+)\)/g, " · $1").replace(/타베로그 (?:표기 )?(?=\d|후기 평균)|^가게 기준 /g, "")
      .replace(/,\s*(?=후기 평균)/g, " · ").replace(/후기 평균(?:는|은)? /g, "후기 평균 ").replace(/\s{2,}/g, " ").trim();
  }
  function glance(r) {
    if (!r) return { gloss: "", yen: "" };
    const yen = priceText(r.price_note);
    const dish = String(r.dish || "").trim();
    const serves = String(r.serves || "").trim();
    const sig = String(r.signature || "").trim();
    const sentence = serves || (sig && sig !== dish ? sig : "");
    const base = sentence || dish;
    const gloss = glossBare(base);
    const shown = gloss && gloss !== dish && hangulRun(gloss) !== hangulRun(dish) ? gloss : "";
    return { gloss: shown, yen: yenKept(shown, yen) };
  }
  function showMealListFirst(n) {
    return n > 0 && n <= 8;
  }
  function earlyCard(r, slot) {
    if (!r || !r.name_ko) return null;
    const st = slot && slot.date ? dayStatus(r, slot.date, toMin(slot.time)) : null;
    const g = glance(r);
    const gloss = r.gloss || g.gloss;
    const lead = dishLead(r.dish);
    return {
      name: r.name_ko,
      dish: gloss && lead && String(gloss).startsWith(lead) ? "" : pointLine(r),
      gloss: gloss,
      yen: (r.serves || r.signature) ? g.yen : priceText(r.price_note),
      book: r.reservation || "",
      when: st && slot ? `${slot.label} ${st.t}` : "",
      closed: !!(st && st.s === "x"),
    };
  }
  function mealPast(slot, now) {
    if (!slot || !now || !now.date) return false;
    if (slot.date < now.date) return true;
    return slot.date === now.date && now.min != null && toMin(slot.time) < now.min;
  }
  // 끼니 시각이 막 지났으면 다음 날이 아니라 '지금 여는 곳'을 본다. 점심은 1시간, 저녁은 새벽까지(자리가 없거나 야식일 때).
  const boat13 = () => { try { return localStorage.getItem("matzip:boat13") === "1"; } catch (e) { return false; } }; // 13시 배를 먼저 타면 점심이 13:50~14:40
  function stillHungry(now) {
    if (!now || !now.date || now.min == null) return null;
    if (now.min < 300) { const i = TRIP_DATES.indexOf(now.date); return i > 0 ? MEAL_SLOTS.find((s) => s.date === TRIP_DATES[i - 1] && s.meal === "dinner") : null; }
    return MEAL_SLOTS.filter((s) => s.date === now.date && !(s.date === "2026-12-31" && s.meal === "dinner") && now.min >= toMin(s.time) && (s.meal === "dinner" || now.min < toMin(s.time) + (s.date === "2026-12-31" ? 140 : s.date === "2026-12-29" && boat13() ? 125 : 60))).pop() || null;
  }
  // 그때 볼 동네: 식사 시각에서 1시간 반까지는 밥 먹기로 한 곳, 그 뒤로는 그날 밤 숙소
  function hungryPlace(store, now) {
    const s = readMeal(store).kind === "now" ? null : stillHungry(now);
    if (!s) return null;
    return slotFocus(now.date === s.date && now.min < toMin(s.time) + (s.date === "2026-12-29" && s.meal === "lunch" && boat13() ? 125 : 90) ? s : { hotel: s.hotel });
  }
  // 마지막 점심이 지나면(12/31 11:45~) 저녁은 공항이다. 저녁 칸 대신 '지금 여는 곳'
  const tripOver = (now) => !!(now && now.date && (now.date > "2026-12-31" || (now.date === "2026-12-31" && now.min != null && now.min > toMin("11:45"))));
  function activeMeal(store, now) {
    const r = readMeal(store);
    if (r.kind === "now") return null;
    if (r.kind === "hour") return r.slot;
    if (r.kind === "slot" && !mealPast(r.slot, now)) return r.slot;
    if (stillHungry(now) || tripOver(now)) return null;
    return nextMeal(now || { date: "2026-11-30", min: 0 });
  }
  function ensureMeal(store, now) {
    const r = readMeal(store);
    if (r.kind === "now") return null;
    if (r.kind === "hour") return r.slot;
    if (r.kind === "slot" && !mealPast(r.slot, now)) return r.slot;
    if (stillHungry(now) || tripOver(now)) return null;
    const slot = nextMeal(now || { date: "2026-11-30", min: 0 });
    writeMeal(store, slot);
    return slot;
  }
  function loadPicks(store) {
    if (!store || !store.getItem) return {};
    try {
      const v = JSON.parse(store.getItem(PICK_LS) || "null");
      return v && typeof v === "object" && !Array.isArray(v) ? v : {};
    } catch (e) { return {}; }
  }
  function savePicks(store, picks) {
    try { if (store && store.setItem) store.setItem(PICK_LS, JSON.stringify(picks || {})); return true; } catch (e) { return false; }
  }
  function sharePicks(picks) {
    const out = {};
    chooseSlots().forEach((s) => {
      const id = picks && picks[slotKey(s)];
      if (typeof id === "string" && id) out[slotKey(s)] = id;
    });
    return out;
  }
  function applySharePicks(store, data) {
    const p = sharePicks(data && data.p);
    if (Object.keys(p).length) savePicks(store, p);
    return p;
  }
  function setPick(picks, slot, id) {
    const hit = chooseSlots().find((s) => slotKey(s) === slotKey(slot));
    if (!hit) return picks || {};
    const next = Object.assign({}, picks || {});
    if (!id) delete next[slotKey(hit)];
    else next[slotKey(hit)] = id;
    return next;
  }
  function cmpMap(store) {
    if (!store || !store.getItem) return {};
    try {
      const v = JSON.parse(store.getItem(CMP_LS) || "null");
      if (!v || typeof v !== "object" || Array.isArray(v)) return {};
      const out = {};
      Object.keys(v).forEach((k) => {
        if (Array.isArray(v[k])) out[k] = v[k].filter((x) => typeof x === "string").slice(0, 3);
      });
      return out;
    } catch (e) { return {}; }
  }
  function loadCmp(store, slot) {
    return (cmpMap(store)[slotKey(slot)] || []).slice();
  }
  function saveCmp(store, slot, list) {
    if (!store || !store.setItem) return;
    const map = cmpMap(store);
    const key = slotKey(slot);
    if (!key) return;
    const next = (list || []).filter((x) => typeof x === "string").slice(0, 3);
    if (next.length) map[key] = next;
    else delete map[key];
    store.setItem(CMP_LS, JSON.stringify(map));
  }
  function toggleCmp(list, id) {
    const cur = (list || []).filter((x) => typeof x === "string").slice(0, 3);
    if (cur.includes(id)) return cur.filter((x) => x !== id);
    if (cur.length >= 3) return cur.slice();
    return cur.concat(id);
  }
  function cmpFull(list, id) {
    const cur = (list || []).filter((x) => typeof x === "string").slice(0, 3);
    return !cur.includes(id) && cur.length >= 3;
  }
  function commitCmp(store, id, slot) {
    const dinner = slot && chooseSlots().some((s) => slotKey(s) === slotKey(slot) && s.meal === "dinner");
    const cur = dinner ? loadCmp(store, slot) : [];
    if (!dinner || cmpFull(cur, id)) return { ok: false, list: cur, on: false };
    const list = toggleCmp(cur, id);
    saveCmp(store, slot, list);
    return { ok: true, list, on: list.includes(id) };
  }
  const PRICE_KO = { 1: "¥", 2: "¥¥", 3: "¥¥¥", 4: "¥¥¥¥" };
  function priceBand(r) { return PRICE_KO[r && r.price_level] || ""; }
  // 1인 가격 한 토막: 끼니에 맞는 구간(점심·저녁)을 골라 '3,000~4,000엔'으로. 구간이 없으면 가격대 이름
  const PRICE_TXT = { 1: "~2,000엔", 2: "2,000~4,000엔", 3: "4,000~10,000엔", 4: "10,000엔~" };
  function priceRange(r, kind) {
    const segs = String((r && r.price_note) || "").split(/\s*[·\/]\s*|\)\s*,?\s*/);
    if (kind === "breakfast") { // 아침 값이 따로 적혀 있으면 그것만 (점심·저녁 가격대로 겁주지 않게)
      const one = segs.map((t) => t.match(/(?:아침|조식|朝)\D*?(\d[\d,]{2,})\s*엔/) || t.match(/(\d[\d,]{2,})\s*엔\s*\(아침/)).find(Boolean);
      if (one) return `아침 ${one[1]}엔`;
    }
    const want = kind === "dinner" ? /저녁|디너/ : /점심|런치|낮/, other = kind === "dinner" ? /점심|런치|낮/ : /저녁|디너/;
    const range = (t) => { const m = t.match(/(\d[\d,]*)\s*엔?\s*[~〜–-]\s*(\d[\d,]*)\s*엔/); return m && [m[1], m[2]].map((x) => +x.replace(/,/g, "")); };
    const hit = kind && segs.find((t) => want.test(t) && range(t)) || segs.find((t) => range(t) && !(kind && other.test(t)));
    const up = (n) => (n % 10 === 9 ? n + 1 : n).toLocaleString("en-US");
    // 가게가 적은 값보다 후기에서 낸 돈이 더 크면 거기까지 넓혀 보여 준다: '3,000~10,000엔'
    const paid = segs.map((t, i) => ({ t, i })).filter(({ t, i }) => segs.slice(0, i + 1).some((x) => /후기 집계/.test(x)) && range(t) && (kind ? want.test(t) || !other.test(t) : true)).map(({ t }) => range(t)[1]);
    if (hit) { let [a, b] = range(hit); b = Math.max(b, ...paid); if (a >= 100 && b > a) return `${up(a)}~${up(b)}엔`; }
    // 구간 대신 메뉴 값만 적힌 집: '크로켓 250엔 · 멘치카츠 500엔' → '250~500엔', '~999엔'·'1,000엔 이하' → '~1,000엔'
    const note = String((r && r.price_note) || "");
    if (r && r.price_level <= 2 && !range(note)) {
      const ns = [...note.matchAll(/(\d[\d,]*)\s*엔/g)].map((m) => +m[1].replace(/,/g, "")).filter((n) => n >= 50);
      const lo = Math.min(...ns), hi = Math.max(...ns);
      if (ns.length) return /[~〜]\s*\d|엔\s*이하/.test(note) ? `~${up(hi)}엔` : hi > lo ? `${up(lo)}~${up(hi)}엔` : `${/안팎|약/.test(note) ? "약 " : ""}${up(hi)}엔${/엔대?\s*[~〜]|부터/.test(note) ? "~" : ""}`;
    }
    return PRICE_TXT[r && r.price_level] || "";
  }
  // 점심·저녁 값이 따로 적힌 집이면 고른 끼니의 값만: '점심 2,000~3,000엔'. 따로 없으면 빈 문자열
  function mealPrice(r, kind) {
    const want = kind === "dinner" ? /저녁|디너/ : kind === "lunch" ? /점심|런치|낮/ : null;
    const has = want && String((r && r.price_note) || "").split(/\s*[·\/]\s*|\)\s*,?\s*/).some((t) => want.test(t) && /\d\s*엔?\s*[~〜–-]\s*\d[\d,]*\s*엔/.test(t));
    return has ? `${kind === "dinner" ? "저녁" : "점심"} ${priceRange(r, kind)}` : "";
  }
  function bookBand(r) { return (r && (BOOK_KO[r.booking_type] || r.booking_type)) || ""; }
  function cardOrigin(hotel, slot) {
    const focus = slotFocus(slot);
    if (focus && focus.lat != null && (namedSlot(slot) || focus.place)) return focus;
    return hotel || null;
  }
  function slotCard(r, hotel, slot) {
    if (!r || !slot) return null;
    const origin = cardOrigin(hotel, slot);
    const focused = origin && origin !== hotel;
    return {
      id: r.id,
      name: r.name_ko || "",
      dish: pointLine(r),
      marks: tripMarks(r, toMin(slot.time)),
      walk: origin && origin.lat != null ? walkMin(dist(origin, r)) : null,
      where: focused ? (origin.n || "") : "",
      price: priceBand(r),
      book: bookBand(r),
    };
  }
  function compareRows(rs, hotel, slot) {
    return (rs || []).slice(0, 3).map((r) => slotCard(r, hotel, slot)).filter(Boolean);
  }
  function mealMins(stop) {
    const s = stop && stop.kind === "meal" ? slotByKey(stop.slot) : null;
    return s ? toMin(s.time) : null;
  }
  // 점심은 저녁보다 앞. 그날 길에서 40분보다 먼 저녁은 첫 장소 앞에 두지 않고 하루의 끝에 붙인다.
  function orderStops(stops) {
    const anchors = [], meals = [];
    (stops || []).forEach((s) => { if (s && s.kind === "meal") meals.push(s); else if (s) anchors.push(s); });
    meals.sort((a, b) => (mealMins(a) || 0) - (mealMins(b) || 0));
    let out = anchors.slice();
    meals.forEach((p) => {
      const t = mealMins(p);
      const dinner = t != null && t >= 16 * 60;
      const far = anchors.length > 0 && anchors.every((a) => walkMin(dist(a, p)) > 40);
      let bestI = out.length, best = Infinity, found = false;
      for (let i = 0; i <= out.length; i++) {
        if (dinner && far && i !== out.length) continue;
        if (dinner && i === 0 && out.length && out[0].kind !== "meal" && walkMin(dist(out[0], p)) > 40) continue;
        if (t != null) {
          const prev = out.slice(0, i).filter((s) => s.kind === "meal").pop();
          const next = out.slice(i).find((s) => s.kind === "meal");
          if (prev && mealMins(prev) > t) continue;
          if (next && mealMins(next) < t) continue;
        }
        const a = out[i - 1], b = out[i];
        let add = 0;
        if (a) add += dist(a, p);
        if (b) add += dist(p, b);
        if (a && b) add -= dist(a, b);
        if (!found || add < best - 0.5) { best = add; bestI = i; found = true; }
      }
      out.splice(bestI, 0, p);
    });
    return out;
  }
  function placeMeal(stops, place, key) {
    const slot = (place && place.slot) || key || "";
    const rest = (stops || []).filter((s) => !(s && s.kind === "meal" && s.slot === slot));
    if (!place) return orderStops(rest);
    const p = { n: place.n, lat: +place.lat, lng: +place.lng, id: place.id || "", kind: "meal", slot };
    return orderStops(rest.concat(p));
  }
  function withMealStop(trip, slot, place) {
    const key = slotKey(slot);
    const days = ((trip && trip.days) || []).map((d) => Object.assign({}, d, { stops: (d.stops || []).slice() }));
    let day = days.find((d) => d.date === slot.date);
    if (!day && place) { day = { id: "m" + slot.date, date: slot.date, stops: [] }; days.push(day); }
    if (day) day.stops = placeMeal(day.stops, place ? { n: place.n, lat: place.lat, lng: place.lng, id: place.id || "", slot: key } : null, key);
    return Object.assign({}, trip || {}, { days });
  }
  function commitPick(store, trip, slot, place) {
    const allowed = chooseSlots().some((s) => slotKey(s) === slotKey(slot));
    const picks0 = loadPicks(store);
    if (!allowed) return { ok: false, picks: picks0, trip: trip || { days: [] } };
    const picks = setPick(picks0, slot, place && place.id);
    if (!savePicks(store, picks)) return { ok: false, full: true, picks: picks0, trip: trip || { days: [] } };
    return { ok: true, picks, trip: withMealStop(trip, slot, place && place.id ? place : null) };
  }
  function legMinutes(stops) {
    const legs = [];
    for (let i = 0; i + 1 < (stops || []).length; i++) legs.push({ from: stops[i].n, to: stops[i + 1].n, min: walkMin(dist(stops[i], stops[i + 1])) });
    return legs;
  }
  function lonTile(lng, z) { return Math.floor(((+lng + 180) / 360) * 2 ** z); }
  function latTile(lat, z) {
    const r = (+lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
  }
  // 지도는 하루 동선 전체가 보이는 넓은 배율로 열린다. 그 배율(5~12)도 담아야 끊겼을 때 첫 화면이 비지 않는다
  const ZOOMS = [5, 6].map((z) => ({ z, r: 0 })).concat([7, 8, 9, 10, 11, 12, 13].map((z) => ({ z, r: 1 })), [{ z: 14, r: 2 }]);
  function tripTiles(opt) {
    const areas = (opt && opt.areas) || SAVE_AREAS;
    const bands = (opt && opt.bands) || ZOOMS;
    const cap = opt && opt.cap != null ? opt.cap : TILE_CAP;
    const tpl = (opt && opt.template) || "https://tiles.openfreemap.org/backup_planet/{z}/{x}/{y}.pbf";
    const seen = new Set();
    const out = [];
    for (const band of bands) {
      for (const a of areas) {
        const x0 = lonTile(a.lng, band.z), y0 = latTile(a.lat, band.z);
        for (let dx = -band.r; dx <= band.r; dx++) {
          for (let dy = -band.r; dy <= band.r; dy++) {
            const x = x0 + dx, y = y0 + dy, key = band.z + "/" + x + "/" + y;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ z: band.z, x, y, area: a.n, url: tpl.replace("{z}", band.z).replace("{x}", x).replace("{y}", y) });
            if (out.length >= cap) return out;
          }
        }
      }
    }
    return out;
  }
  const SHORTLIST = ["./", "./index.html", "./list.html", "./near.html", "./plan.html", "./assets/pwa.js", "./assets/app.js", "./assets/plan.js",
    "./trip.html", "./trip.webmanifest", "./assets/trip.js", "./assets/trip.css", "./data/itinerary.js", "./data/review_photos.js", "./route.html", "./assets/route.js", "./assets/route.css",
    "./data/courses.js", "./data/plan_photos.js", "./assets/plan-photos.js", "./assets/course-time.js", "./assets/courses.js", "./assets/courses.css",
    "./assets/near.js", "./assets/trip-lib.js", "./assets/early-card.js", "./assets/early-paint.js", "./assets/style.css", "./assets/page.css", "./assets/nav.css", "./assets/nomap.js", "./assets/vendor/leaflet/leaflet.css", "./assets/vendor/leaflet/leaflet.js",
    "./assets/vendor/leaflet/MarkerCluster.css", "./assets/vendor/leaflet/MarkerCluster.Default.css", "./assets/vendor/leaflet/leaflet.markercluster.js",
    "./assets/vendor/maplibre/maplibre-gl.css", "./assets/vendor/maplibre/maplibre-gl.js", "./assets/vendor/maplibre/leaflet-maplibre-gl.js", "./data/restaurants.js", "./data/commons.js", "./data/our_hotels.js", "./data/trip_plan.js", "./data/landmarks.js", "./data/streets.js"];
  function missingUrls(urls, cached) {
    const have = new Set(cached || []);
    return (urls || []).filter((u) => !have.has(u));
  }
  function glyphRanges() {
    return ["0-255", "256-511", "8192-8447"]; // 한글·한자·가나는 지도 라이브러리가 기기 글꼴로 그린다
  }
  function fontStacks(style) {
    const fonts = new Set();
    const walk = (node) => {
      if (!node) return;
      if (Array.isArray(node)) {
        if (node[0] === "literal" && Array.isArray(node[1])) node[1].forEach((f) => { if (typeof f === "string") fonts.add(f); });
        else if (node.length && node.every((x) => typeof x === "string")) node.forEach((f) => fonts.add(f));
        else node.forEach(walk);
      }
    };
    (style.layers || []).forEach((ly) => walk(ly.layout && ly.layout["text-font"]));
    return [...fonts];
  }
  // 스타일이 쓰는 벡터 타일 소스의 TileJSON 주소(예: https://tiles.openfreemap.org/planet)
  function tileJsonUrls(style) {
    return Object.values((style && style.sources) || {}).filter((src) => src && src.type === "vector" && typeof src.url === "string" && /^https:\/\//.test(src.url)).map((src) => src.url);
  }
  function styleExtras(style, capLeft) {
    if (!style || !style.glyphs || !style.sprite) return { urls: [], streets: false };
    const sprite = String(style.sprite).replace(/\/$/, "");
    const sprites = ["", "@2x"].reduce((a, s) => a.concat([sprite + s + ".json", sprite + s + ".png"]), []);
    const glyphs = [];
    fontStacks(style).forEach((f) => glyphRanges().forEach((rg) => {
      glyphs.push(String(style.glyphs).replace("{fontstack}", encodeURIComponent(f)).replace("{range}", rg));
    }));
    const urls = sprites.concat(glyphs);
    if (!urls.length || urls.length > capLeft) return { urls: [], streets: false };
    return { urls, streets: true };
  }
  // 여행용으로 저장: 사이트 파일은 앱 캐시에, 사진은 앱을 고쳐도 지우지 않는 저장 캐시에, 지도 타일은 타일 캐시에 담는다.
  // 상세계획과 여행 일정 두 페이지가 같이 쓴다. onTick(done, total) 로 진행을 알린다.
  const APP_CACHE = "matzip-bfc5143d1b"; // sw.js 의 CACHE 와 같아야 한다
  const SAVED_CACHE = "matzip-saved-v1"; // sw.js 가 업데이트 때 지우지 않는다
  async function saveForTrip(opt) {
    const photos = [...new Set((opt && opt.photos) || [])];
    const onTick = (opt && opt.onTick) || (() => {});
    const tileCache = await caches.open("matzip-tiles-v1");
    const styles = ["https://tiles.openfreemap.org/styles/liberty", "https://tiles.openfreemap.org/styles/dark"];
    // 지도가 실제로 읽는 타일 주소: 스타일의 벡터 소스 → 그 TileJSON 의 tiles 주소(날짜가 붙은 판). 못 받으면 예비 주소.
    let style = null, tpl = "", full = false, row = 0, late = 0, stop = false;
    // 신호만 있고 데이터가 안 오면 한 파일에 20초까지만 기다리고, 잇달아 5번 실패하거나 6번 시간이 넘으면 멈춘다(수백 장을 하나씩 기다리지 않게)
    const LIMIT = (opt && opt.timeout) || 20000;
    const limit = (ms) => {
      if (window.AbortSignal && AbortSignal.timeout) return AbortSignal.timeout(ms);
      const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal;
    };
    const get = (url, o, ms) => fetch(url, Object.assign({ signal: limit(ms || LIMIT) }, o));
    const failed = (e) => { if (e && e.name === "QuotaExceededError") full = stop = true; else if (++row >= 5 || (e && /^(Timeout|Abort)Error$/.test(e.name) && ++late >= 6)) stop = true; };
    try {
      const res = await get(styles[0], null, LIMIT / 2);
      if (res.ok) { const copy = res.clone(); style = await res.json(); await tileCache.put(styles[0], copy); row = 0; }
    } catch (e) { style = null; failed(e); }
    const tileJsons = style ? tileJsonUrls(style) : [];
    for (const u of tileJsons.length ? tileJsons : ["https://tiles.openfreemap.org/backup_planet"]) {
      try {
        const res = await get(u, null, LIMIT / 2);
        if (!res.ok) continue;
        const copy = res.clone();
        const js = await res.json();
        if (!tpl) tpl = (js.tiles && js.tiles[0]) || "";
        await tileCache.put(u, copy);
        row = 0;
      } catch (e) { failed(e); /* 다음 소스 */ }
    }
    const tiles = tripTiles({ template: tpl || undefined });
    let extras = [], streets = false;
    if (style) {
      const pack = styleExtras(style, TILE_CAP - tiles.length);
      extras = pack.urls;
      streets = pack.streets;
    }
    const tileUrls = tiles.map((t) => t.url);
    const have = [];
    for (const u of tileUrls.concat(styles, extras)) {
      if (await tileCache.match(u)) have.push(u);
    }
    const need = new Set(missingUrls(tileUrls.concat(styles, extras), have));
    const total = SHORTLIST.length + photos.length + styles.length + tiles.length + extras.length;
    let done = 0, tileMiss = 0, streetMiss = 0;
    const app = await caches.open(APP_CACHE), saved = await caches.open(SAVED_CACHE);
    const tick = () => onTick(++done, total);
    async function putFresh(url, cache) {
      try {
        // 앱 파일은 서비스 워커가 담아 둔 한 벌이 있으면 건드리지 않는다(새 파일과 섞이면 화면이 빈다)
        if (!stop && (cache !== app || !(await cache.match(url)))) {
          const res = await get(url, { cache: "no-cache" });
          if (res && res.ok) { await cache.put(url, res); row = 0; }
        }
      } catch (e) { failed(e); /* 한 파일이 빠져도 나머지는 저장 */ }
      tick();
    }
    async function putCached(url, count) {
      if (!need.has(url)) { tick(); return; }
      if (stop) { count(); tick(); return; }
      try {
        const res = await get(url);
        if (res && res.ok) { await tileCache.put(url, res); row = 0; }
        else count();
      } catch (e) { failed(e); count(); }
      tick();
    }
    for (const u of SHORTLIST) await putFresh(u, app);
    const queue = photos.slice();
    const photoWorker = async () => { while (queue.length) await putFresh(queue.shift(), saved); };
    await Promise.all([photoWorker(), photoWorker(), photoWorker()]);
    for (const u of styles) await putCached(u, () => {});
    const tq = tileUrls.concat(extras);
    async function worker() {
      while (tq.length) {
        const url = tq.shift();
        const street = extras.indexOf(url) >= 0;
        await putCached(url, () => { if (street) streetMiss += 1; else tileMiss += 1; });
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    const kept = (await Promise.all(photos.map((u) => saved.match(u)))).filter(Boolean).length;
    const gaps = (await Promise.all(SHORTLIST.map((u) => app.match(u)))).filter((r) => !r).length;
    return { tiles: tiles.length, tileMiss, streets: streets && streetMiss === 0, photos: kept, photosTotal: photos.length, gaps, full, stop };
  }
  function saveSummary(r, what) {
    if (r.full) return "저장 공간이 부족해서 다 담지 못했어요. 휴대폰에서 안 쓰는 앱이나 사진을 지운 뒤 다시 눌러 주세요.";
    if (r.stop) return `신호가 약해서 중간에 멈췄어요. 와이파이처럼 잘 되는 곳에서 다시 누르면 이어서 저장해요. 지금까지 ${what} ${r.photos}/${r.photosTotal}장 · 지도 ${r.tiles - r.tileMiss}/${r.tiles}장.`;
    const warning = r.gaps ? "사이트 파일 " + r.gaps + "개 누락. 연결 후 다시 저장해 주세요. " : "";
    const pics = r.photos === r.photosTotal ? `${what} ${r.photos}장 저장 완료. ` : `${what} ${r.photos}/${r.photosTotal}장 저장. 연결 후 다시 저장해 주세요. `;
    return warning + pics + saveLine(r.tiles - r.tileMiss, r.tileMiss, r.streets);
  }
  function saveLine(saved, missed, streets) {
    const miss = missed ? ` · ${missed}장 실패` : "";
    const road = streets ? "" : " 길은 온라인을 한 번 본 뒤에야 남습니다.";
    return `지도 타일 ${saved}장${miss} · 호텔, 기온, 아라시야마, 난바, 덴포잔, 신세카이, 우메다, 간사이공항.${road}`;
  }

  // 동선 맛집: 하루 일정의 각 장소(식사 칸은 식사 시각, 나머지는 도착 시각)에서 걸어서 walk분 안이고 그 시각에 들어갈 수 있는 곳.
  // 식사 칸: 밥집만(점심·저녁엔 카페·디저트를 빼되 나폴리탄처럼 식사가 되는 메뉴는 남김). 칸마다 모두 넣어 두 끼에 같은 가게가 나올 수 있다.
  // 둘러보는 장소: 밥때가 아니므로 간식·카페가 하나라도 있을 때만. 밥집은 snack:false 로 뒤에 붙인다. 가게는 가장 가까운 한 장소에만.
  // 일정에 적힌 후보(meal·eat의 opts)와 피하라고 적은 곳(avoidIds)은 뺀다.
  // 닫기까지 식사 칸 50분·둘러보는 곳 30분, 주문 마감(L.O.)까지 30분·10분은 남아야 한다. 예약해야 하는 곳(book)은 맨 뒤.
  const SNACK_CAT = /카페|킷사텐|디저트|화과자|베이커리|타코야키|시장|길거리/;
  const SWEET_CAT = /카페|킷사텐|디저트|화과자|베이커리|시장|길거리/;
  const MEAL_DISH = /나폴리탄|스파게|파스타|함바그|햄버그|오므라이스|필라프|도리아|정식|덮밥|우동|카레(?!빵)|버거/;
  // 앞에 내세운 메뉴 두 가지 안에 밥이 되는 것이 있는 킷사텐만 식사집으로 본다(끝에 카레가 하나 적힌 디저트 카페는 아님)
  const mealCafe = (r) => MEAL_DISH.test(String(r.dish || r.signature || "").split(/ · |, /).slice(0, 2).join(" "));
  const SET_START = /일괄 시작|일제\s*(히\s*)?시작|함께 시작/; // 정해진 시각에 다 같이 시작하는 코스
  function stopTime(s) { return s.meal ? s.meal.at : s.t; }
  // 비상용으로 적어 둔 집 가운데 맛집 지도에 있는 것
  function stopExtra(s) { return ((s.meal || {}).extra || []).filter((x) => x.id); }
  function stopOpts(s) { return ((s.meal || s.eat || {}).opts || []); }
  // 그냥 가서는 어려운 곳: 예약 필수, 또는 예약을 받는 1만 엔대 이상 가게
  function needBook(r) { return !!r && (r.reservation === "필수" || (r.price_level === 4 && r.reservation !== "불가")); }
  // 연말 특별 시간의 주문 마감: 공지에 없으면, 닫는 시각이 평소와 같을 때만 평소 L.O.를 쓴다
  function hitLast(r, ds, st, n) {
    if (st.hitLo) return st.hitLo;
    const k = W[md(ds).w], c = st.spans[n] && st.spans[n][1], i = ((r.hours_week || {})[k] || []).findIndex((p) => p[1] === c);
    return i < 0 ? null : ((r.lo_week || {})[k] || [])[i] || null;
  }
  // 그 시각이 들어 있는 영업 구간의 닫는 시각과 주문 마감
  function lastCall(r, ds, st, at) {
    const spans = (st && st.spans) || [], n = spans.findIndex((p) => at >= toMin(p[0]) && at < toMin(p[1]));
    if (n < 0) return null;
    const lo = st.hit ? hitLast(r, ds, st, n) : ((r.lo_week || {})[W[md(ds).w]] || [])[n];
    return { open: spans[n][0], close: spans[n][1], lo: lo && toMin(lo) > toMin(spans[n][0]) ? lo : null };
  }
  // 1만 엔 넘는 집(price_level 4)은 동선 추천에서 뺀다. 저녁은 비싸도 점심이 5천 엔 아래로 적혀 있으면 점심에는 남긴다.
  function pricey(r, kind) {
    if (!r || r.price_level !== 4) return false;
    const m = kind === "lunch" && /(점심|런치|낮)[^·/]*?[~〜–-]\s*(\d[\d,]*)\s*엔/.exec(String(r.price_note || ""));
    return !(m && +m[2].replace(/,/g, "") <= 5000);
  }
  // 영업 칩: 일정 카드와 동선 맛집이 같이 쓴다. 주문 마감을 알면 그 시각, 모르면 닫는 시각. 45분 안이면 노랑, 연말 근거가 없으면 '평소'
  // 지금부터 주문이 끝날 때까지 남은 분. 마지막 주문을 모르면 문 닫기 30분 전(카페·간식은 15분 전)으로 본다. 닫혀 있거나 모르면 null
  const spansOf = (r, st, lw, ds) => ((st && st.spans) || []).map((p, i) => ({ o: toMin(p[0]), c: toMin(p[1]), lo: st.hit ? hitLast(r, ds, st, i) : (lw[W[md(ds).w]] || [])[i] }));
  function timeLeft(r, ds, min) {
    const lw = r.lo_week || {}, grace = sweetShop(r) ? 15 : 30;
    const y = dayStatus(r, prevDay(ds)), t = dayStatus(r, ds);
    const all = (y.s === "x" || y.s === "q" ? [] : spansOf(r, y, lw, prevDay(ds)).map((p) => ({ o: p.o - 1440, c: p.c - 1440, end: (p.lo ? toMin(p.lo) : p.c - grace) - 1440 })))
      .concat(t.s === "x" || t.s === "q" ? [] : spansOf(r, t, lw, ds).map((p) => ({ o: p.o, c: p.c, end: p.lo ? toMin(p.lo) : p.c - grace })));
    const now = all.find((p) => min >= p.o && min < p.c);
    if (!now) return null;
    if (now.c === 1440 && spansOf(r, dayStatus(r, nextDay(ds)), lw, nextDay(ds)).some((p) => p.o === 0)) return 1440; // 24시간 집은 자정에 끊기지 않는다
    return (r.gone_by && toMin(r.gone_by) > now.o ? Math.min(now.end, toMin(r.gone_by)) : now.end) - min;
  }
  // 문 닫기 전에 다 팔리는 집(gone_by: 후기에 적힌 다 팔리는 시각)
  const soldOut = (r, min) => !!r.gone_by && min >= toMin(r.gone_by);
  // 정해진 시각에 다 같이 시작하는 코스인데 시작한 지 10분이 넘었는지
  function setLate(r, ds, min) {
    const e = SET_START.test([r.hours, r.hours_note].join(" ")) && lastCall(r, ds, dayStatus(r, ds, min), min);
    return !!e && min - toMin(e.open) > 10;
  }
  const WAIT_MIN = { 0: 0, 1: 10, 2: 30, 3: 60 };
  const waitMin = (r) => { const lv = r.wait && r.wait.level; return WAIT_MIN[lv] == null ? 5 : WAIT_MIN[lv]; };
  // 걸어가서 줄을 서면 주문이 끝나 있을 집
  function tooLate(r, ds, min, meters) {
    const left = timeLeft(r, ds, min);
    return left != null && left < (meters ? walkMin(meters) : 0) + waitMin(r) + 5;
  }
  // 밥때(점심 11~14시, 저녁 17:30~21시)에는 디저트·카페를 식사 뒤로
  // 점심은 14시까지. 12/28은 사가에서 14시에 먹으니 15시까지
  // 12/28 점심은 토롯코에서 내린 14시라, 13시 전 대나무숲에서는 간식이 먼저다
  const mealHour = (min, ds) => (ds === "2026-12-28" ? min >= 780 && min < 960 : min >= 660 && min < 840) || (min >= 1050 && min < 1260);
  // 지금과 가까운 끼니 칸(1시간 전~2시간 뒤). 일정에서 피하라고 한 집을 '지금' 목록에서도 뒤로 보낼 때 쓴다
  const slotNear = (ds, min) => MEAL_SLOTS.find((s) => s.date === ds && min >= toMin(s.time) - 60 && min <= toMin(s.time) + 120) || null;
  // 밥때에 뒤로 보낼 집: 빵집·시장 간식도 넣고, 나폴리탄·카레처럼 밥이 되는 킷사텐은 뺀다(동선 맛집과 같은 기준)
  // 앉아 먹을 수 없는 집도 끼니 추천에서는 간식처럼 뒤로 보낸다
  const takeOnly = (r) => /(지금은 |먹는 자리가 없고 )포장만 (해요|돼요)/.test([r && r.tips, r && r.hours_note].filter(Boolean).join(" "));
  const snackShop = (r) => (SWEET_CAT.test((r && r.category) || "") && !mealCafe(r)) || takeOnly(r);
  // 연말에 여는지 확인하지 못한 집
  const unsureOn = (r, ds) => { if (ds < "2026-12-29" || ds > "2027-01-03") return false; const st = dayStatus(r, ds); return st.s === "w" || (st.s === "o" && !!st.u); };
  // 가까운 순위 점수: 등급·근거·타베로그 점수에서 거리와 줄을 뺀다
  function nearScore(r, meters, ds) {
    const tb = r.tabelog_score ? Math.max(-1, Math.min(4, (r.tabelog_score - 3.4) * 8)) : 0;
    const lv = r.wait && r.wait.level;
    const unsure = unsureOn(r, ds) ? (ds >= "2026-12-31" ? 4 : dayStatus(r, ds).s === "w" ? 3 : 1.5) : 0; // 마지막 날은 안 여는 집이 많다. '연말연시 휴무'라고 적힌 집은 공지가 없는 집보다 더 뒤로
    return (r.legend_level || 0) * 1.2 + Math.min(5, (r.evidence || []).length) * 0.3 + tb - (meters || 0) / 300 - Math.max(0, (meters || 0) - 800) / 200 - (lv === 3 ? 3 : lv === 2 ? 1 : 0) - unsure;
  }
  // 개찰구 안이라 표나 입장권이 있어야 들어가는 집
  // 표를 사야 들어가는 집. '개찰구 안'만 적으면 못 들어가는 줄 모른다
  function gateNote(r) {
    const t = [r.tips, r.why].filter(Boolean).join(" ");
    if (/수족관 표가 있어야/.test(t)) return "수족관 표 필요";
    if (!insideGate(r) && !/신칸센 개찰구 안/.test(t)) return "";
    return /신칸센/.test(t) ? "신칸센 표 필요" : /입장권/.test(t) ? "개찰구 안 · 입장권 필요" : "개찰구 안";
  }
  const insideGate = (r) => /개찰구 안(이라|쪽이라)|개찰구 안(에서|에 있|의 )/.test([r.tips, r.why].filter(Boolean).join(" ")) && !/개찰구 안에도/.test(r.tips || "");
  // 결제에서 막히는 집: 현금만 받거나 신용카드가 안 되는 곳
  // 구글맵 버튼: 어느 화면에서나 같은 파란색(nav.css .gmap). 사진·후기·영업 여부가 있는 가게 화면을 연다
  function gmapBtn(r, cls, label, url) {
    return `<a class="gmap ${cls}" href="${esc(url || (r.links && r.links.google_maps))}" target="_blank" rel="noopener" aria-label="${label} · ${esc(r.name_ko)}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.6a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2z"/></svg><span>${label}</span></a>`;
  }
  function payBrief(r) {
    if ((r.tags || []).includes("현금만")) return "현금만";
    const all = [r.tips, r.why, r.hours_note, r.booking_note].filter(Boolean).join(" ");
    // 점심에만 카드가 안 되는 집은 저녁까지 안 되는 것처럼 보이지 않게
    if (/점심[^.]*(현금만|현금과 (페이페이|PayPay)만|카드(가|는) 안)/.test(all) && /저녁[^.]*(돼요|되)/.test(all)) return "점심은 카드 안 돼요";
    const t = all;
    if (/현금(과|·) ?(PayPay|페이페이)만|현금만 받는다|현금만 받았다/.test(t)) return /받았다/.test(t) ? "현금을 챙기세요" : /현금만 받는다/.test(t) ? "현금만" : "카드 안 돼요";
    if (/엔 이하는 현금만/.test(t)) return `현금만(${t.match(/([\d,만천 ]+)엔 이하는 현금만/)[1].trim()} 엔 이하)`;
    if (/코스를 예약하면 현금만/.test(t)) return "코스는 현금만";
    if (/카드는 (JCB·아멕스|아멕스|JCB)만/.test(t)) return "비자·마스터 안 돼요";
    if (/VISA뿐이면/.test(t)) return "비자 안 돼요";
    if (/Master(뿐이면|는 안 적혀)/.test(t)) return "마스터카드 안 돼요";
    if (/카드는 12,000엔 넘게/.test(t)) return "카드는 12,000엔부터";
    if (/점심 정식은 현금만/.test(t)) return "점심은 현금만";
    if (/(^|[.] )현금만 (받아요|돼요)|현금만\(/.test(t)) return "현금만";
    if (/카드(는|가)? ?(JCB·)?AMEX(·Diners)?만|카드\(AMEX\)/.test(t)) return "비자·마스터 안 돼요"; // 한국에서 많이 쓰는 카드가 안 되는 집
    if (/현금은 (안 [받되돼]|못)/.test(t)) return "현금 안 받아요";
    if (/VISA는 없|비자는 (없|안)|카드는 (마스터|Master)만/.test(t)) return "비자 안 돼요";
    if (/마스터(카드)?는 (없|안)|카드는 ?(VISA|비자)(·JCB)?만/.test(t)) return "마스터카드 안 돼요";
    if (/(^|[^통])카드(?:(?:·|와 |과 )(?:전자머니|전자화폐|교통카드|전자결제|QR(?: 결제)?))*(?:는|가|이|은|도)?\s*(?:모두 )?(?:안 [돼되]|불가)/.test(t) || /현금(이나|·| 또는) ?(PayPay|QR)/.test(t)) return "카드 안 돼요";
    return /점심은 현금만/.test(t) ? "점심은 현금만" : "";
  }
  function openChip(r, ds, at) {
    const st = dayStatus(r, ds, at);
    if (st.s === "q") return { t: "여는지 모름", c: "w", tt: "이날 여는지 알려진 게 없어요. 가기 전에 전화로 확인하세요" };
    if (st.s === "w") return { t: "연말 휴무일 수도", c: "w", tt: "연말연시 휴무라고만 적혀 있어요. 가기 전에 전화로 확인하세요" };
    if (st.s === "x") {
      const sp = st.spans || [], nx = sp.find((p) => toMin(p[0]) > at);
      const t = !sp.length ? st.t : nx ? nx[0] + "부터" : "영업 끝";
      return { t, c: "x", tt: sp.length ? `이 시각에는 안 열어요 · ${sp.map((p) => p.join("~")).join(", ")}` : st.t };
    }
    const e = lastCall(r, ds, st, at);
    if (e && e.lo && toMin(e.lo) <= at) return { t: "주문 끝", c: "x", tt: `마지막 주문이 ${hm(toMin(e.lo))}이었어요` };
    if (!e) return { t: "영업", c: st.u ? "u" : "o", tt: st.t };
    if (!e.lo && toMin(e.open) === 0 && toMin(e.close) === 1440) return { t: `${st.u ? "평소 " : ""}24시간`, c: st.u ? "u" : "o", tt: st.u ? "평소 24시간 영업 · 연말 공지는 못 찾았어요" : "24시간 영업" };
    if (soldOut(r, at)) return { t: "다 팔렸을 수도", c: "w", left: 0, tt: `보통 ${hm(toMin(r.gone_by))}쯤이면 다 팔린대요 · 가게는 ${hm(toMin(e.close))}까지예요` };
    const endOnly = !e.lo && st.hit && Object.values(r.lo_week || {}).some((x) => (x || []).some(Boolean)); // 연말 단축 영업: 닫는 시각만 알고 주문 마감은 모른다
    const end = toMin(e.lo || e.close), late = end >= 1440 ? "새벽 " + (Math.floor(end / 60) - 24) + "시" + (end % 60 ? " " + (end % 60) + "분" : "") : hm(end);
    return { t: `${st.u ? "평소 " : ""}${e.lo ? "주문 " : ""}~${late}${endOnly ? " 닫음" : ""}`, c: end - at <= 45 ? "w" : st.u ? "u" : "o", left: end - at,
      tt: `${st.u ? "평소 영업 " : "영업 "}${st.t}${e.lo ? ` · 주문 마감 ${hm(toMin(e.lo))}` : endOnly ? " · 닫는 시각이에요. 주문은 더 일찍 끝나요" : ""}${st.u ? " · 연말 공지는 못 찾았어요" : ""}` };
  }
  // 영업을 볼 시각: 그 일정이 이미 시작했으면 적힌 시각이 아니라 지금. now 는 { date, min }
  function judgeMin(day, at, now) {
    const t = toMin(at);
    return now && now.date === day.d && now.min > t ? now.min : t;
  }
  // 다음 일정으로 늦어도 나서야 하는 시각(분). go.leave 가 있으면 그 시각, 없으면 도착 시각에서 이동 시간을 뺀다
  function leaveAt(s) {
    const g = s && s.go;
    if (!g || g.t || g.m === "air" || (g.dir === false && !g.leave)) return null;
    return g.leave ? toMin(g.leave) : g.min >= 5 ? toMin(s.t) - g.min : null;
  }
  // 상세계획에서 그날 다른 코스로 바꿔 두었는지
  function changedCourse(store, ds) {
    try { return !!(JSON.parse(store.getItem("matzip:course-days-v2") || "{}") || {})[ds]; } catch (e) { return false; }
  }
  function routeNear(day, list, opt) {
    const walkMax = (opt && opt.walk) || 10;
    const listed = new Set(day.stops.flatMap((s) => stopOpts(s).concat(stopExtra(s)).map((o) => o.id).concat((s.meal && s.meal.avoidIds) || [])));
    const groups = new Map(), inMeal = new Set(), best = new Map();
    const fits = (s, r, at, left, order) => {
      const st = dayStatus(r, day.d, at);
      if (st.s === "x") return null;
      const e = lastCall(r, day.d, st, at);
      if (e && SET_START.test([r.hours, r.hours_note].join(" ")) && at - toMin(e.open) > 10) return null;
      if (e ? toMin(e.close) - at < left || (e.lo && toMin(e.lo) - at < order) : st.s !== "q") return null;
      if (tooLate(r, day.d, at, dist(s, r))) return null; // 걸어가서 줄을 서면 주문이 끝나는 집
      return { st, close: e ? e.close : null, lo: e ? e.lo : null };
    };
    const stops = day.stops.map((s, i) => ({ s, i })).filter(({ s }) => s.lat != null && s.k !== "air" && stopTime(s));
    const near = (s) => (list || []).filter((r) => r.lat != null && !listed.has(r.id)).map((r) => ({ r, walk: walkMin(dist(s, r)) })).filter((x) => x.walk <= walkMax);
    stops.filter(({ s }) => s.meal).forEach(({ s, i }) => {
      const at = toMin(stopTime(s));
      near(s).forEach(({ r, walk }) => {
        if (pricey(r, s.meal.kind)) return;
        if (/수족관 표/.test(gateNote(r))) return; // 표를 내고 들어간 사람만, 나오면 다시 못 들어간다
        if (s.meal.kind !== "breakfast" && snackShop(r)) return;
        const f = fits(s, r, at, 50, 30);
        if (!f) return;
        if (!groups.has(i)) groups.set(i, []);
        groups.get(i).push(Object.assign({ r, walk, i, meal: true, book: needBook(r) }, f));
        inMeal.add(r.id);
      });
    });
    const beforeMeal = (at) => stops.some(({ s }) => s.meal && toMin(s.meal.at) - at > 0 && toMin(s.meal.at) - at <= 45);
    stops.filter(({ s }) => !s.meal && !s.rush && !beforeMeal(toMin(s.t))).forEach(({ s, i }) => {
      const at = toMin(stopTime(s));
      near(s).forEach(({ r, walk }) => {
        if (inMeal.has(r.id) || pricey(r)) return;
        if (/수족관 표/.test(gateNote(r)) && !/가이유칸/.test(s.n)) return;
        const cur = best.get(r.id);
        if (cur && cur.walk <= walk) return;
        const f = fits(s, r, at, 30, 10);
        if (f) best.set(r.id, Object.assign({ r, walk, i, meal: false, book: needBook(r), snack: SNACK_CAT.test(r.category || "") }, f));
      });
    });
    best.forEach((v) => { if (!groups.has(v.i)) groups.set(v.i, []); groups.get(v.i).push(v); });
    groups.forEach((g, i) => { if (!day.stops[i].meal && !day.stops[i].eat && !g.some((x) => x.snack)) groups.delete(i); });
    const rank = (x) => (x.book ? 8 : 0) + (x.snack === false ? 4 : 0) + (x.r.price_level === 3 ? 2 : 0) + (x.st.s === "o" ? 0 : x.st.s === "w" ? 1 : 2)
      + (x.r.wait && x.r.wait.level === 3 ? 3 : x.r.wait && x.r.wait.level === 2 ? 1 : 0) + (unsureOn(x.r, day.d) ? (day.d >= "2026-12-31" ? 3 : 1) : 0); // 줄이 긴 집과 연말에 여는지 모르는 집은 뒤로
    groups.forEach((g) => g.sort((a, b) => rank(a) - rank(b) || (b.r.legend_level || 0) - (a.r.legend_level || 0) || a.walk - b.walk));
    return groups;
  }
  // 지도 바탕: WebGL2가 되면 한국어 이름표 벡터 지도(OpenFreeMap), 안 되거나 만들다 실패하면 OSM 래스터. 벡터면 true
  function baseLayer(L, m, dark) {
    if (canUseVectorMap()) {
      try {
        const gl = L.maplibreGL({ style: `https://tiles.openfreemap.org/styles/${dark ? "dark" : "liberty"}`, interactive: false }).addTo(m).getMaplibreMap();
        gl.on("styledata", () => { try { (gl.getStyle().layers || []).forEach((ly) => { if (ly.type === "symbol" && ly.layout && ly.layout["text-field"] && JSON.stringify(ly.layout["text-field"]).includes("name")) gl.setLayoutProperty(ly.id, "text-field", ["coalesce", ["get", "name:ko"], ["get", "name:ja"], ["get", "name"], ["get", "name:en"]]); }); } catch (e) { /* */ } });
        return true;
      } catch (e) { /* 아래 래스터로 */ }
    }
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19 }).addTo(m);
    return false;
  }
  window.TripLib = { eatStop, hungryPlace, readIds, readTrip, hashText, esc, W, WK, routeNear, stopTime, stopOpts, stopExtra, placeHref, linkAt, needBook, pricey, openChip, lastCall, timeLeft, tooLate, mealHour, slotNear, snackShop, unsureOn, nearScore, payBrief, gmapBtn, insideGate, hm, plainHours, judgeMin, leaveAt, changedCourse, avoidWhy, AVOID, PLANNED, planned, PLANNED_LIGHT, plannedHere, gateNote, spotAt, setLate, soldOut, priceRange, mealPrice, baseLayer, canUseVectorMap, dist, walkMin, walkTxt, mTxt, md, dLabel, weekOf, closures, dayStatus, openNow, TRIP_DATES, CLOCK, MEAL_SLOTS, tripMarks, pointLine, pointJa, localPhone, yearEndUnconfirmed, mustBook, callTargets, callWhen, callSlot, callSentence, nextMeal, walkIn, openingCue, closedLabel, factsLine, chooseSlots, slotKey, slotByKey, slotOn, pickSlot, namedSlot, sweetShop, slotFocus, hereFilter, sectionKey, bestOpen, fillSlots, readMeal, writeMeal, activeMeal, ensureMeal, loadPicks, savePicks, sharePicks, applySharePicks, setPick, loadCmp, saveCmp, toggleCmp, cmpFull, commitCmp, priceBand, priceText, bookBand, slotCard, compareRows, placeMeal, orderStops, withMealStop, commitPick, legMinutes, tripTiles, missingUrls, styleExtras, saveLine, saveForTrip, saveSummary, tileJsonUrls, APP_CACHE, SAVED_CACHE, SAVE_AREAS, SHORTLIST, TILE_CAP, MEAL_LS, PICK_LS, CMP_LS, slotClosed, dayNote, earlyCard, glance, glossBare, showMealListFirst, sagaWalk, sagaLunchTight, sagaNote, sagaLunchOrder, SAGA_TOROKKO };
})();

/* 공통 선 아이콘 (24px, stroke). TripLib.icon("plane") → <svg> 문자열. 일정 데이터의 이모지는 iconFor 로 바꿈 */
(function () {
  const P = {
    plane: '<path d="M10.5 13.5 3 11l1.2-1.6 7.3 1.3 4.6-5a1.9 1.9 0 0 1 2.8 2.6l-5 4.6 1.3 7.3-1.6 1.2-2.5-7.5-3.6 3.3.4 2.3-1.2 1-1.7-3.1L1 15.7l1-1.2 2.3.4z"/>',
    bed: '<path d="M3 19V6M3 15h18v4M21 15v-3.5A2.5 2.5 0 0 0 18.5 9H11v6"/><circle cx="7" cy="11.5" r="1.8"/>',
    walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="m9.5 21 2.2-6.5M11.7 14.5 10 9.5l3.5-1.5 2 4 3 1.5M10 9.5 7 11l-1 3.5M13.7 14l2.3 7"/>',
    camera: '<path d="M4 8h3l1.6-2.5h6.8L17 8h3a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.3" r="3.6"/>',
    taxi: '<rect x="3.5" y="10" width="17" height="7.5" rx="2"/><path d="M6 10l1.5-4h9L18 10M9.5 6V4h5v2M6.5 17.5v2M17.5 17.5v2"/><circle cx="7.5" cy="13.8" r=".9"/><circle cx="16.5" cy="13.8" r=".9"/>',
    food: '<path d="M7 3v7a2 2 0 0 0 2 2v9M11 3v7a2 2 0 0 1-2 2M9 3v6M17 21V3c-2 1.5-3 4-3 7v3h3"/>',
    sunrise: '<path d="M3 18h18M5.5 18a6.5 6.5 0 0 1 13 0M12 4v4M4.9 9.4l1.8 1.8M19.1 9.4l-1.8 1.8M2 14h2M20 14h2"/>',
    torii: '<path d="M3 5.5c3 .8 6 1.2 9 1.2s6-.4 9-1.2M4.5 10h15M7 6.6V21M17 6.6V21M12 6.7V10"/>',
    luggage: '<rect x="5.5" y="7" width="13" height="12" rx="2"/><path d="M9.5 7V4.5h5V7M9 11v4M15 11v4M8 19v1.5M16 19v1.5"/>',
    train: '<rect x="5" y="3.5" width="14" height="14" rx="3"/><path d="M5 11h14M8.5 21l2-3.5M15.5 21l-2-3.5"/><circle cx="8.5" cy="14.3" r=".9"/><circle cx="15.5" cy="14.3" r=".9"/>',
    map: '<path d="M9 4.5 3.5 6.6v13l5.5-2.1 6 2.1 5.5-2.1v-13L15 6.6z"/><path d="M9 4.5v13M15 6.6v13"/>',
    warn: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17.2v.1"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    sparkle: '<path d="M12 3.5c.6 4 2.5 6.4 6.5 7-4 .6-5.9 3-6.5 7-.6-4-2.5-6.4-6.5-7 4-.6 5.9-3 6.5-7zM19 3v3M17.5 4.5h3"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    nav: '<path d="M12 3 4.5 20.5 12 16l7.5 4.5z"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    cup: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5c-.8 1 .8 2 0 3M12 3.5c-.8 1 .8 2 0 3"/>',
    bowl: '<path d="M3.5 11h17a8.5 8.5 0 0 1-17 0zM8 19.5h8M9 7.5c0-1.5 1.2-1.5 1.2-3M13 7.5c0-1.5 1.2-1.5 1.2-3"/>',
    glass: '<path d="M7 3.5h10l-1 10a4 4 0 0 1-8 0zM7.4 8h9.2M12 17.5V21M9 21h6"/>',
    check: '<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".9"/><circle cx="4" cy="12" r=".9"/><circle cx="4" cy="18" r=".9"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>',
  };
  const icon = (n, cls) => `<svg class="ic${cls ? " " + cls : ""}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || P.sparkle}</svg>`;
  const EMO = { "✈️": "plane", "🏨": "bed", "🚶": "walk", "📸": "camera", "🚕": "taxi", "🍽": "food", "🌅": "sunrise", "⛩️": "torii", "🧳": "luggage", "🚃": "train", "🚆": "train", "🗺️": "map", "⚠️": "warn", "🕒": "clock", "🎍": "sparkle", "☕": "cup", "🌃": "moon", "🛍️": "heart", "🚢": "nav", "🔗": "route" };
  const iconFor = (emo) => icon(EMO[emo] || "sparkle");
  window.TripLib = Object.assign(window.TripLib || {}, { icon, iconFor });
})();
