/* 호텔근처·상세계획 공통: 거리·도보 시간, 우리 날짜에 여는지(휴무 요일 + 연말 휴무 표기) */
(function () {
  "use strict";
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const W = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const WK = "일월화수목금토";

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
    // 날짜 없이 '연말연시 (휴무)'만 적힌 곳 → 12/29~ 주의. "연말 토요일은 코스 예약만", "연말연시도 영업"은 제외
    const generic = !out.length && /연말연시|연말[^|.]{0,10}(휴무|휴업)/.test(t) && !/연말연시도 영업/.test(t);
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
    let sp2 = sp;
    // "화(공휴일·공휴일 전날·12월은 영업)"처럼 12월엔 정기휴일에도 여는 가게 → 다른 요일 영업시간으로
    if (!sp.length && x.m === 12 && /12월(은|에는|도)?\s*영업/.test(txt)) sp2 = W.map((d) => hw[d] || []).find((v) => v.length) || [];
    if (!sp2.length) return { s: "x", t: "휴무" };
    const nth = ((r.closed_rule || {}).nth || []).some(([n, w]) => w === k && Math.floor((x.d - 1) / 7) + 1 === n);
    if (nth) return { s: "x", t: "휴무" };
    const t = sp2.map((p) => `${p[0]}~${p[1].replace(/^2([4-9])/, (m0, h) => "0" + (+h - 4))}`).join(", ");
    if (cl.generic && x.m === 12 && x.d >= 29) return { s: "w", t: "연말 휴무 가능", h: t };
    if (r.extra && /확인/.test(r.closed || "")) return { s: "w", t: t, h: t };
    return { s: "o", t: t };
  }

  // 지금(일본 시각) 들어갈 수 있나: 오늘 영업시간 + 라스트오더. min = 0시부터 분
  const toMin = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
  const hm = (n) => `${String(Math.floor(n / 60) % 24).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  function openNow(r, ds, min) {
    const st = dayStatus(r, ds);
    const o = openNow0(r, ds, min, st);
    if (o && st.s === "w" && o.s !== "closed") o.t += " · ⚠ 연말 확인";
    return o;
  }
  function openNow0(r, ds, min, st) {
    if (st.s === "x") return { s: "closed", t: "오늘 휴무" };
    const hw = weekOf(r); if (!hw) return null;
    const k = W[md(ds).w];
    // 전날 밤 자정 넘어 이어지는 영업(예: 18:00-26:00)도 확인
    const pk = W[(md(ds).w + 6) % 7];
    const prevLate = (hw[pk] || []).find((p) => toMin(p[1]) > 1440 && min < toMin(p[1]) - 1440);
    if (prevLate) return { s: "open", t: `영업 중 · ${hm(toMin(prevLate[1]))}까지` };
    const spans = (hw[k] || []).map((p, i) => ({ o: toMin(p[0]), c: toMin(p[1]), lo: ((r.lo_week || {})[k] || [])[i] }));
    if (!spans.length) return { s: "closed", t: "오늘 휴무" };
    for (const sp of spans) {
      const end = sp.lo ? toMin(sp.lo) : sp.c;
      if (min < sp.o) return { s: "later", t: `${hm(sp.o)} 오픈` };
      if (min < end) return end - min <= 60 ? { s: "soon", t: `곧 마감 · ${sp.lo ? "L.O. " : ""}${hm(end)}` } : { s: "open", t: `영업 중 · ${sp.lo ? "L.O. " : ""}${hm(end)}까지` };
    }
    return { s: "closed", t: "오늘 영업 끝" };
  }
  // 12/27 저녁부터 12/31 저녁까지. 지도의 시각 메뉴와 다섯 칸이 같은 날짜를 쓴다.
  const TRIP_DATES = ["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"];
  const CLOCK = [
    ["2026-12-27", "19:00", "12/27 저녁"],
    ["2026-12-28", "19:00", "12/28 저녁"],
    ["2026-12-29", "12:30", "12/29 점심"],
    ["2026-12-29", "19:00", "12/29 저녁"],
    ["2026-12-30", "12:30", "12/30 점심"],
    ["2026-12-30", "19:00", "12/30 저녁"],
    ["2026-12-31", "12:30", "12/31 점심"],
    ["2026-12-31", "19:00", "12/31 저녁"],
  ];
  const MEAL_SLOTS = [
    { date: "2026-12-27", time: "19:00", meal: "dinner", label: "12/27 저녁", hotel: "kyoto" },
    { date: "2026-12-28", time: "12:30", meal: "lunch", label: "12/28 점심", hotel: "kyoto" },
    { date: "2026-12-28", time: "19:00", meal: "dinner", label: "12/28 저녁", hotel: "osaka" },
    { date: "2026-12-29", time: "12:30", meal: "lunch", label: "12/29 점심", hotel: "osaka" },
    { date: "2026-12-29", time: "19:00", meal: "dinner", label: "12/29 저녁", hotel: "osaka" },
    { date: "2026-12-30", time: "12:30", meal: "lunch", label: "12/30 점심", hotel: "osaka" },
    { date: "2026-12-30", time: "19:00", meal: "dinner", label: "12/30 저녁", hotel: "osaka" },
    { date: "2026-12-31", time: "12:30", meal: "lunch", label: "12/31 점심", hotel: "osaka" },
    { date: "2026-12-31", time: "19:00", meal: "dinner", label: "12/31 저녁", hotel: "osaka" },
  ];
  const DAY_KO = { sun: "일", mon: "월", tue: "화", wed: "수", thu: "목", fri: "금", sat: "토" };
  const BOOK_KO = { "앱예약": "앱", "전화예약만": "전화", "원격줄서기": "번호표", "현장방문": "현장" };

  function tripMarks(r) {
    return TRIP_DATES.map((ds) => {
      const st = dayStatus(r, ds);
      const kind = st.s === "o" ? "open" : st.s === "x" ? "closed" : "check";
      return { date: ds, day: md(ds).d, kind, t: st.t };
    });
  }
  function pointLine(r) {
    const ko = String((r && r.dish) || "").trim();
    const ja = String((r && r.dish_ja) || "").trim();
    if (!ko) return ja;
    if (!ja || ko.includes(ja)) return ko;
    return ko + " / " + ja;
  }
  function yearEndUnconfirmed(r) {
    return TRIP_DATES.some((ds) => md(ds).d >= 29 && dayStatus(r, ds).s === "w");
  }
  function mustBook(r) { return r && r.reservation === "필수"; }
  function callTargets(list) {
    return (list || []).filter((r) => r && r.phone && (mustBook(r) || yearEndUnconfirmed(r)));
  }
  function callWhen(r) {
    if (yearEndUnconfirmed(r) && !mustBook(r)) {
      return TRIP_DATES.find((ds) => md(ds).d >= 29 && dayStatus(r, ds).s === "w") || TRIP_DATES[2];
    }
    return TRIP_DATES.find((ds) => dayStatus(r, ds).s !== "x") || TRIP_DATES[0];
  }
  function callSentence(r, party) {
    const n = party || 2;
    const x = md(callWhen(r));
    if (mustBook(r)) return `${x.m}月${x.d}日 19時、${n}名で予約をお願いします。`;
    return `${x.m}月${x.d}日、${n}名で行きたいです。営業していますか。`;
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
  function openingCue(r, date) {
    if (!walkIn(r)) return "";
    const lv = r.wait && r.wait.level;
    if (lv == null || lv < 1) return "";
    const ds = date || TRIP_DATES[0];
    if (dayStatus(r, ds).s === "x") return "";
    const hw = weekOf(r);
    const span = hw && (hw[W[md(ds).w]] || [])[0];
    return span ? `영업 시작에 도착 · ${span[0]}` : "영업 시작에 도착";
  }
  function closedLabel(r) {
    const hw = weekOf(r);
    if (!hw) return "";
    const off = W.filter((k) => Array.isArray(hw[k]) && !hw[k].length);
    if (!off.length) return "연중무휴";
    if (off.length >= 4) return "";
    return "휴무 " + off.map((k) => DAY_KO[k]).join("·");
  }
  function factsLine(r) {
    const yen = r && r.price_level ? "¥".repeat(r.price_level) : "";
    const book = BOOK_KO[r && r.booking_type] || "";
    return [yen, book, closedLabel(r)].filter(Boolean).join(" · ");
  }

  window.TripLib = { esc, W, WK, dist, walkMin, walkTxt, mTxt, md, dLabel, weekOf, closures, dayStatus, openNow, TRIP_DATES, CLOCK, MEAL_SLOTS, tripMarks, pointLine, yearEndUnconfirmed, mustBook, callTargets, callWhen, callSentence, nextMeal, walkIn, openingCue, closedLabel, factsLine };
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
  const EMO = { "✈️": "plane", "🏨": "bed", "🚶": "walk", "📸": "camera", "🚕": "taxi", "🍽": "food", "🌅": "sunrise", "⛩️": "torii", "🧳": "luggage", "🚃": "train", "🚆": "train", "🗺️": "map", "⚠️": "warn", "🕒": "clock", "🎍": "sparkle", "☕": "cup" };
  const iconFor = (emo) => icon(EMO[emo] || "sparkle");
  window.TripLib = Object.assign(window.TripLib || {}, { icon, iconFor });
})();
