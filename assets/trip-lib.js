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

  window.TripLib = { esc, W, WK, dist, walkMin, walkTxt, mTxt, md, dLabel, weekOf, closures, dayStatus };
})();
