/* 여행 일정(trip.html) — data/itinerary.js 를 날짜별 사진·동선 지도·타임라인으로 그린다.
   식당 정보(이름 외 메뉴·사진·그날 영업)는 첫 화면 뒤에 맛집 DB를 불러와 채운다.
   여행 중에는 일본 시각으로 지금·다음 일정을 표시한다. ?now=2026-12-29T10:30 으로 미리 볼 수 있다.
   위치는 큰 지도에서 '내 위치'를 누를 때만 그 자리에서 쓰고, 저장하거나 보내지 않는다. */
(function () {
  "use strict";
  const IT = window.MATZIP_ITINERARY;
  const T = window.TripLib;
  const { esc, icon } = T;
  const PHOTOS = window.MATZIP_PLAN_PHOTOS || {};
  const HOTELS = Object.fromEntries((window.MATZIP_OUR_HOTELS || []).map((h) => [h.id, h]));
  const CHECKS = (window.MATZIP_TRIP_PLAN && window.MATZIP_TRIP_PLAN.checks) || [];
  const CHECK_LS = "matzip:plan-check3"; // 상세계획 준비 탭과 같은 저장 칸
  const app = document.getElementById("app");
  const COARSE = window.matchMedia("(pointer: coarse)").matches;
  const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DARK = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const WD = ["일", "월", "화", "수", "목", "금", "토"];
  const KIND = { breakfast: "아침", lunch: "점심", dinner: "저녁" };
  const MODE = { walk: ["walk", "도보"], train: ["train", "열차"], metro: ["train", "지하철"], bus: ["bus", "버스"], boat: ["boat", "배"], air: ["plane", "비행기"], taxi: ["taxi", "택시"] };
  const EXTRA_ICONS = {
    bus: '<rect x="4.5" y="3.5" width="15" height="14" rx="3"/><path d="M4.5 11h15M8 20.5v-3M16 20.5v-3M8 6.5h8"/><circle cx="8" cy="14.3" r=".9"/><circle cx="16" cy="14.3" r=".9"/>',
    boat: '<path d="M3 15.5h18l-2.5 4h-13zM12 3.5v10M12 4.5l6 8h-6M12 6.5 7.5 12H12"/>',
    ticket: '<path d="M3.5 8.5V6h17v2.5a2 2 0 0 0 0 4V15h-17v-2.5a2 2 0 0 0 0-4z" transform="translate(0 1.5)"/><path d="M9 7.5v10" stroke-dasharray="1.5 2"/>',
    ext: '<path d="M14 4.5h5.5V10M19.5 4.5 11 13M17 14v4.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1H10"/>',
    expand: '<path d="M4.5 9.5v-5h5M19.5 9.5v-5h-5M4.5 14.5v5h5M19.5 14.5v5h-5"/>',
    talk: '<path d="M4 5h16v11h-8l-4.5 4v-4H4z"/><path d="M8 9h8M8 12.3h5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
  };
  const ic = (n) => (EXTRA_ICONS[n] ? `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${EXTRA_ICONS[n]}</svg>` : icon(n));
  const photoUrl = (id) => "data/plan-photos/" + id + ".webp";
  const mins = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
  const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  const dateParts = (d) => { const [y, m, dd] = d.split("-").map(Number); return { m, d: dd, w: WD[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()] }; };
  const dayLabel = (d) => { const p = dateParts(d); return `${p.m}월 ${p.d}일 ${p.w}요일`; };
  const shortDay = (d) => { const p = dateParts(d); return `${p.m}/${p.d} ${p.w}`; };
  const shortName = (s) => s.n.split(" · ")[0];
  const pinName = (s) => { const [a, b] = s.n.split(" · "); return s.k === "meal" && b ? `${b} ${a}` : a; };
  const gmapSearch = (q) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  const TRAVEL = { walk: "walking", taxi: "driving" };
  const gmapTo = (to, mode) => "https://www.google.com/maps/dir/?" + new URLSearchParams({ api: "1", destination: to, travelmode: TRAVEL[mode] || "transit" });
  const gmapDir = (from, to, mode) => "https://www.google.com/maps/dir/?" + new URLSearchParams({ api: "1", origin: from, destination: to, travelmode: TRAVEL[mode] || "transit" });
  // 구글 지도에 넘길 이름: 三年坂·中崎町처럼 다른 지역에도 있는 이름은 도시를 앞에 붙인다
  const place = (s) => (/京都|大阪|関西|なんば|難波|梅田|嵐山|嵯峨|亀岡|天保山|海遊館|ハルカス/.test(s.ja) || s.lat == null ? s.ja : (s.lat > 34.85 ? "京都 " : "大阪 ") + s.ja);
  // 그 끼니에 고른 가게가 있으면 '가는 길'은 그 가게로
  function pickedName(day, s) {
    if (!s.meal || !BY) return "";
    const slot = T.slotOn(day.d, s.meal.kind), r = slot && slot.meal === s.meal.kind && BY.get(T.loadPicks(localStorage)[T.slotKey(slot)]);
    return r && r.name_ja && T.dist(r, s) < 2500 ? `${r.name_ja} ${r.address_ja || ""}`.trim() : "";
  }
  const stopId = (day, i) => `s-${day.d}-${i}`;
  const hotelAt = (s) => Object.values(HOTELS).find((h) => h.name_ja && h.name_ja === s.ja);
  const ls = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); const same = d == null || (typeof v === typeof d && Array.isArray(v) === Array.isArray(d)); return v == null || !same ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };
  function toast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 1800);
  }

  // ---------- 지금 (일본 시각)
  function jstNow() {
    const q = new URLSearchParams(location.search).get("now");
    if (q && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(q)) return { date: q.slice(0, 10), min: mins(q.slice(11)) };
    const n = new Date(Date.now() + 9 * 3600e3);
    return { date: n.toISOString().slice(0, 10), min: n.getUTCHours() * 60 + n.getUTCMinutes() };
  }
  const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

  // 지도에 찍을 일정: 좌표가 있는 곳만 번호를 매기고, 같은 자리(약 20m)는 한 핀으로 묶는다.
  function located(day) {
    let n = 0;
    return day.stops.map((s, i) => (s.lat ? { s, i, no: ++n } : null)).filter(Boolean);
  }
  function pinGroups(day) {
    const groups = new Map();
    located(day).forEach((p) => {
      const k = p.s.lat.toFixed(4) + "," + p.s.lng.toFixed(4);
      if (!groups.has(k)) groups.set(k, { lat: p.s.lat, lng: p.s.lng, items: [], a: p.s.a });
      groups.get(k).items.push(p);
    });
    return [...groups.values()];
  }
  function stopEnd(day, i) {
    const s = day.stops[i];
    if (s.e) return mins(s.e);
    const next = day.stops.slice(i + 1).find((x) => mins(x.t) > mins(s.t));
    return next ? mins(next.t) : mins(s.t) + 60;
  }
  function nowState() {
    const now = jstNow();
    const day = IT.days.find((d) => d.d === now.date);
    if (!day) return { now, day: null };
    let cur = -1, next = -1;
    const also = [];
    day.stops.forEach((s, i) => {
      if (mins(s.t) <= now.min && now.min < stopEnd(day, i)) {
        // 같은 시각에 시작하는 일정(예: 08:00 정리권 신청과 아침)은 앞의 것을 지금으로 두고 나머지도 함께 보여 준다
        if (cur >= 0 && day.stops[cur].t === s.t) also.push(i); else { cur = i; also.length = 0; }
      }
      if (next < 0 && mins(s.t) > now.min) next = i;
    });
    // 이동 중: 다음 일정의 정해진 출발 시각은 지났고 아직 도착 전이면, 떠나온 곳을 '지금'이라 하지 않는다
    const g = next >= 0 && day.stops[next].go;
    const ride = g && g.m !== "walk" ? (g.t ? mins(g.t) : T.leaveAt(day.stops[next]) == null ? null : T.leaveAt(day.stops[next]) + 5) : null; // 열차 시각이 없으면 나설 시각 5분 뒤부터
    const busy = !g || g.t || cur < 0 || !day.stops[cur].e ? false : mins(day.stops[cur].e) > now.min; // 아직 식사 중이면 그대로 '지금'
    const riding = ride != null && ride <= now.min && !busy;
    if (riding) { cur = -1; also.length = 0; }
    // 숙소로: 그날 일정이 끝난 뒤부터, 자정을 넘겨도 새벽 5시까지는 그날 밤 묵는 호텔
    const idx = IT.days.indexOf(day), late = now.min < 300 && idx > 0;
    const night = late ? IT.days[idx - 1] : cur < 0 && next < 0 ? day : null;
    const bed = night && night.sleep && HOTELS[night.sleep] ? night.sleep : null;
    if (bed && late) { cur = -1; also.length = 0; }
    return { now, day, cur, next, also, riding, bed };
  }

  // 폰에서는 표지 띠(폭 80px 남짓)와 섬네일에 작은 사본을 쓴다(scripts/plan_thumbs.py)
  const heroImg = (k, dir, alt) => `<picture><source media="(max-width: 700px)" srcset="data/plan-photos/${dir}/${k}.webp"><img src="${photoUrl(k)}" alt="${esc(alt)}"></picture>`;
  // ---------- 표지
  function cover() {
    const now = jstNow();
    const before = dayDiff(now.date, IT.start), after = dayDiff(IT.end, now.date);
    const status = before > 0 ? `출발까지 <b>D-${before}</b><span>· 할 일 <span id="todoN">${todo().length}</span>개</span>` : after > 0 ? "다녀온 여행" : `여행 <b>${dayDiff(IT.start, now.date) + 1}일차</b> · 오늘 일정 보기`;
    const s = dateParts(IT.start), e = dateParts(IT.end);
    const album = IT.days.map((d) => d.hero).join(" ");
    return `<header class="cover">
      <div class="cover-strip" data-album="${album}">${IT.days.map((d, i) => `<button type="button" data-shot="${d.hero}" aria-label="${dateParts(d.d).d} · ${esc(d.title)} 사진 크게 보기">
        ${heroImg(d.hero, "s", (PHOTOS[d.hero] || {}).alt || d.title)}<span>${dateParts(d.d).d}</span></button>`).join("")}</div>
      <div class="cover-text"><div class="wrap">
        <p class="eyebrow">2026. ${s.m}. ${s.d} (${s.w}) – ${e.m}. ${e.d} (${e.w}) · ${IT.party}명</p>
        <h1>${esc(IT.title)}</h1>
        <p class="lede">${esc(IT.sub)}</p>
        <a class="dday" href="${before > 0 ? "#todo" : after <= 0 ? "#day-" + now.date : "#days"}">${status}</a>
      </div></div>
    </header>`;
  }

  // 떠나기 전에 할 일: 준비 체크 가운데 떠나기 전 것만(‘12/28 아침 …’처럼 여행 중에 할 일은 뺀다)
  const preTrip = (c) => !/^12\/(2[789]|3\d)/.test(c.t);
  function todo() {
    const saved = ls.get(CHECK_LS, {});
    return CHECKS.map((c, i) => ({ c, i })).filter(({ c, i }) => preTrip(c) && !c.opt && !(i in saved ? saved[i] : c.done));
  }
  function todoCard() {
    if (dayDiff(jstNow().date, IT.start) <= 0) return "";
    const rows = todo();
    return `<section class="card todo" id="todo" aria-labelledby="todoH"><h2 id="todoH">떠나기 전에 할 일</h2>${rows.length
      ? `<ul>${rows.map(({ c }) => `<li>${esc(c.s || c.t.split(" — ")[0])}</li>`).join("")}</ul><p><a href="#prep">자세히 보고 체크하기</a></p>` : "<p>다 했어요. 와이파이에서 ‘여행용으로 저장’만 눌러 두면 돼요. <a href=\"#prep\">준비 보기</a></p>"}</section>`;
  }

  function syncTodo() { // 준비에서 체크하면 위쪽 할 일도 줄인다
    const n = document.getElementById("todoN"), el = document.getElementById("todo");
    if (n) n.textContent = todo().length;
    if (el) el.outerHTML = todoCard();
  }

  function glance() {
    const today = jstNow().date;
    return `<section class="sec wrap" id="days" aria-labelledby="glanceH">
      ${todoCard()}
      <div class="sec-h"><h2 id="glanceH">한눈에 보기</h2><small>날짜를 누르면 그날 일정으로</small></div>
      <div class="glance">${IT.days.map((d, i) => `<a class="card${d.d === today ? " is-today" : ""}" href="#day-${d.d}" style="--t:${d.tone}">
        ${heroImg(d.hero, "g", "")}
        <span><span class="no">DAY ${i + 1} · ${shortDay(d.d)} · ${esc(d.city)}</span><b>${esc(d.title)}</b><span class="hl">${d.highlights.map(esc).join(" · ")}</span></span>
        <i aria-hidden="true">›</i></a>`).join("")}</div>
      ${infoCards()}
    </section>`;
  }

  function infoCards() {
    const hotels = IT.days.reduce((acc, d) => {
      if (!d.sleep) return acc;
      const last = acc[acc.length - 1];
      if (last && last.id === d.sleep) last.n++; else acc.push({ id: d.sleep, from: d.d, n: 1 });
      return acc;
    }, []);
    const hotelRows = hotels.map((h) => {
      const H = HOTELS[h.id] || {};
      const p = dateParts(h.from);
      return `<li class="hotel"><span class="k">${p.m}/${p.d}~ ${h.n}박</span><span><b>${esc(H.name || h.id)}</b><small>체크인 ${esc(H.checkin || "")} · 체크아웃 ${esc(H.checkout || "")}</small>${H.gmap ? `<a href="${esc(H.gmap)}" target="_blank" rel="noopener noreferrer">구글 지도</a> · ` : ""}<a href="near.html#${esc(h.id)}">근처 맛집</a>${H.address_ja ? ` · <button type="button" class="linkbtn" data-taxi="${esc(h.id)}">택시에 보여 주기</button>` : ""}</span></li>`;
    }).join("");
    const booked = IT.booked.map((b) => `<li><span class="k">${shortDay(b.d)} ${esc(b.t)}</span><span><span class="chk">✓</span> <b>${esc(b.n)}</b><small>${esc(b.w)}</small></span></li>`).join("");
    return `<div class="info">
      <div class="card"><h3>${icon("bed")} 숙소</h3><ul>${hotelRows}</ul></div>
      <div class="card"><h3>${icon("check")} 예약 완료</h3><ul>${booked}</ul></div>
      <div class="card money"><h3>${ic("ticket")} 돈과 교통카드</h3><ul>${IT.money.map(([k, v]) => `<li><span class="k">${esc(k)}</span><span>${rich(v)}</span></li>`).join("")}</ul></div>
      <div class="card"><h3>${icon("sparkle")} 날씨 예보</h3><ul id="wxList">${wxList()}</ul><p><span id="wxSrc">${esc(wxAge() || IT.weather.src)}</span> ${esc(IT.weather.tip)} ${IT.weather.links.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`).join(" · ")}</p></div>
    </div>`;
  }

  function daynav() {
    return `<nav class="daynav" aria-label="날짜"><div class="wrap">${IT.days.map((d, i) => {
      const p = dateParts(d.d);
      return `<a href="#day-${d.d}" data-nav="${d.d}" style="--t:${d.tone}"><b>${p.d}</b><small>${p.w} · ${i + 1}일차</small></a>`;
    }).join("")}<a href="#prep" class="to-prep" data-nav="prep" style="--t:#555"><b>✓</b><small>준비·전화</small></a></div></nav>`;
  }

  // ---------- 하루
  function facts(day) {
    const first = day.stops[0], last = day.stops[day.stops.length - 1];
    const H = day.sleep && HOTELS[day.sleep];
    return `<ul class="facts">
      <li>${icon("clock")}<b>${esc(first.t)} – ${esc(last.e || last.t)}</b></li>
      <li>${icon("bed")}<b>${H ? esc(H.short || H.name) : "귀국"}</b></li>
      <li class="wx" data-wx="${day.d}"${wxChip(day) ? "" : " hidden"}>${wxChip(day)}</li>
    </ul>`;
  }
  function flow(day) {
    const pts = located(day);
    return `<ol class="flow" aria-label="동선">${pts.map((p, k) => {
      const g = p.s.go;
      const via = k && g ? `<span class="via">${ic((MODE[g.m] || MODE.walk)[0])}${g.min ? g.min + "분" : ""}</span>` : k ? `<span class="via">·</span>` : "";
      return `<li>${via}<a href="#${stopId(day, p.i)}"><span>${p.no}</span>${esc(shortName(p.s))}</a></li>`;
    }).join("")}</ol>`;
  }
  function mapCard(day) {
    const areas = [...new Set(located(day).map((p) => p.s.a))];
    return `<div class="card mapcard" data-map="${day.d}">
      <div class="mapbox" id="map-${day.d}"><div class="map"></div></div>
      <div class="map-tools">
        <div class="areas" role="group" aria-label="지도 구역"><button type="button" data-area="all">전체</button>${areas.map((a) => `<button type="button" data-area="${esc(a)}">${esc(a)}</button>`).join("")}</div>
        <button type="button" class="locate" data-locate>${icon("nav")}<span>내 위치</span></button>
        <button type="button" class="big" data-big>${ic("expand")}<span>크게</span></button>
      </div>
      <div class="legend"><span><i></i>전철·버스</span><span><i class="w"></i>걷기</span></div>
    </div>`;
  }
  function legHtml(day, i) {
    const s = day.stops[i], g = s.go, prev = day.stops[i - 1];
    if (!g) return "";
    const [mi, ml] = MODE[g.m] || MODE.walk;
    const dir = g.dir !== false && prev && prev.ja && s.ja
      ? `<a href="${esc(gmapDir(place(prev), place(s), g.m))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(prev.n)}에서 ${esc(s.n)}까지 길찾기">길찾기</a>` : "";
    const ways = (g.ways || []).map((w) => `<li>${ic((MODE[w.m] || MODE.walk)[0])}<span><b>${esc(w.t)}</b>${rich(w.w)}</span></li>`).join("");
    return `<li class="leg m-${esc(g.m)}" id="leg-${day.d}-${i}"><div class="when">${g.t ? `<b>${esc(g.t)}</b>` : ""}</div>
      <div class="mv">${ic(mi)}<span><span class="sr">${ml} · </span>${rich(g.txt)}${g.min ? ` · <em>약 ${g.min}분</em>` : ""}${g.book ? '<span class="badge book">예약 완료</span>' : ""}${g.act ? `<br><b>${esc(g.act.by)}까지 ${esc(g.act.w)}</b>` : ""}</span>${dir}</div>${ways ? `<ul class="ways" aria-label="타는 법과 못 탔을 때">${ways}</ul>` : ""}</li>`;
  }
  function photosHtml(s) {
    const ph = (s.ph || []).filter((k) => PHOTOS[k]);
    if (!ph.length) return "";
    if (ph.length === 1) {
      const p = PHOTOS[ph[0]];
      return `<button type="button" class="ph" data-shot="${ph[0]}" aria-label="${esc(p.title)} 사진 크게 보기"><img src="${photoUrl(ph[0])}" alt="${esc(p.alt)}" loading="lazy"><span class="cap">${esc(p.title)}</span></button>`;
    }
    return `<div class="ph duo">${ph.slice(0, 2).map((k) => `<button type="button" data-shot="${k}" aria-label="${esc(PHOTOS[k].title)} 사진 크게 보기"><img src="${photoUrl(k)}" alt="${esc(PHOTOS[k].alt)}" loading="lazy"></button>`).join("")}</div>`;
  }
  // 직원에게 보여 줄 일본어 한마디: "날짜|시각"의 일정 카드 버튼, 준비·전화 탭의 묶음 버튼
  function sayAt(day, s) { return s.t && IT.say ? IT.say.at[`${day.d}|${s.t}`] || [] : []; }
  function stopHtml(day, i, no) {
    const s = day.stops[i];
    const dotCls = !no ? "plain" : s.k === "hotel" ? "hotel" : "";
    const badges = [
      s.book ? `<span class="badge book">${ic("ticket")}${esc(s.book)}</span>` : "",
      s.opt ? '<span class="badge opt">안 가도 돼요</span>' : "",
      s.cost ? `<span class="badge">${esc(s.cost)}</span>` : "",
    ].join("");
    const acts = [
      s.k === "hotel" && hotelAt(s) && !/체크아웃/.test(s.n) ? `<button type="button" data-taxi="${hotelAt(s).id}">${ic("taxi")}택시에 보여 주기</button>` : s.taxi ? `<button type="button" data-taxi="${day.d}|${i}">${ic("taxi")}택시에 보여 주기</button>` : "",
      sayAt(day, s).length ? `<button type="button" class="mini" data-say="${day.d}|${esc(s.t)}" aria-label="일본어 문장 보여 주기">${ic("talk")}일본어</button>` : "",
      s.link ? `<a href="${esc(s.link[1])}" target="_blank" rel="noopener noreferrer">${ic("ext")}${esc(s.link[0])}</a>` : "",
    ].join("");
    return `<li class="stop k-${esc(s.k)}" id="${stopId(day, i)}" data-i="${i}">
      <div class="when"><b>${esc(s.t)}</b>${s.e ? `<small>~${esc(s.e)}</small>` : ""}</div>
      <span class="dot ${dotCls}">${no || ""}</span>
      <div class="body"><div class="card">
        ${photosHtml(s)}
        <div class="inner">
          <div class="hd"><h3 tabindex="-1">${esc(s.n)}</h3>${s.ja && s.k !== "meal" ? `<a class="gm" href="${esc(gmapSearch(place(s)))}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.n)} 구글 지도">${icon("pin")}지도</a>` : ""}</div>
          <div class="badges">${badges}</div>
          ${s.txt ? `<p>${rich(s.txt)}</p>` : ""}
          ${s.tips && s.tips.length ? `<ul class="tips">${s.tips.map((t) => `<li>${rich(t)}</li>`).join("")}</ul>` : ""}
          ${s.boat ? `<button type="button" class="linkbtn boat13" data-boat13>${ls.get("matzip:boat13", 0) === 1 ? "14시 배 순서로 되돌리기" : "13시 배를 먼저 타요 → 점심을 13:50으로"}</button>` : ""}
          ${s.meal || s.eat ? `<div class="meal" data-meal="${day.d}|${i}">${mealHtml(day, s)}</div>` : ""}
          ${s.snack ? `<div class="meal" data-snack="${day.d}|${i}">${snackHtml(day, s)}</div>` : ""}
          ${acts ? `<div class="acts">${acts}</div>` : ""}
        </div>
      </div></div>
    </li>`;
  }

  // ---------- 식사 후보 (맛집 DB를 불러오면 메뉴·사진·그날 영업·도보 분을 채운다)
  let BY = null, REV = {};
  const EMO = [[/라멘|우동|소바/, "🍜"], [/스시|해산물/, "🍣"], [/오코노미야키/, "🥞"], [/타코야키/, "🐙"], [/쿠시카츠/, "🍢"], [/카페|킷사/, "☕"], [/디저트|화과자/, "🍡"], [/이자카야|다치노미/, "🍶"], [/카레/, "🍛"], [/중화|교자/, "🥟"], [/장어/, "🍱"], [/두부|쇼진/, "🍲"], [/튀김|돈카츠/, "🍤"]];
  const telNw = (html) => html.replace(/\b0\d{1,3}-\d{2,4}-\d{3,4}\b/g, '<span class="nw">$&</span>'); // 전화번호 중간에서 줄이 바뀌지 않게
  const emoji = (cat) => (EMO.find(([re]) => re.test(cat || "")) || [0, "🍽"])[1];
  function optHtml(day, s, o, mine, snack) {
    const r = BY && BY.get(o.id);
    const m = snack || s.meal || s.eat, kind = snack ? "" : s.eat ? "dinner" : m.kind;
    const at = T.judgeMin(day, m.at, jstNow()), chip = r && T.openChip(r, day.d, at), nowAt = jstNow();
    if (chip && o.last && nowAt.date === day.d && nowAt.min >= mins(o.last) && chip.c !== "x") { chip.c = "x"; chip.t = "입장 끝"; chip.tt = `${o.last}까지만 들어갈 수 있대요`; }
    // 아침은 닫는 시각이 아니라 여는 시각이 궁금하다
    const sp = m.kind === "breakfast" && chip && chip.c !== "x" && (T.dayStatus(r, day.d, at).spans || [])[0];
    if (sp) chip.t = `${/^평소/.test(chip.t) ? "평소 " : ""}${sp[0] === "00:00" && sp[1] === "24:00" ? "24시간" : sp[0] + "부터"}`;
    const dish = r && r.dish ? r.dish.replace(/\s*\([^)]*[\u3040-\u30ff\u4e00-\u9fff][^)]*\)/g, "") : "";
    const walk = r && s.lat ? T.walkMin(T.dist(s, r)) : null;
    const price = r && T.priceRange(r, kind);
    const file = REV[o.id] && REV[o.id].files && REV[o.id].files[0];
    const thumb = file ? `<img class="th" data-e="${emoji(r && r.category)}" src="${esc(file)}" alt="" loading="lazy">` : `<span class="th emo" aria-hidden="true">${emoji(r && r.category)}</span>`;
    const gm = r && T.gmapBtn ? T.gmapBtn(r, "mini-g", "구글맵") : "";
    return `<li class="opt${gm ? " hasgm" : ""}${o.warn ? " warn" : ""}${mine ? " mine" : ""}"><a href="${esc(T.placeHref(o.id, day.d, T.hm(at), kind))}" title="맛집 지도에서 보기">${thumb}
      <span class="ot"><b>${esc(o.n)}</b><span class="oh"><span class="dish">${esc(dish)}</span>${chip ? `<span class="st ${chip.c}" title="${esc(chip.tt)}">${esc(chip.t)}</span>` : ""}</span>
      <span class="meta">${mine ? '<span class="mine-tag">내가 고른 곳</span>' : ""}${walk != null ? `<span>${walk > 60 ? "걸어가기엔 멀어요" : `${m.near ? esc(m.near) + "에서 " : "걸어서 "}${walk}분`}</span>` : ""}${price ? `<span>${esc(price)}</span>` : ""}${r && TripLib.payBrief(r) ? `<span class="cash">${esc(TripLib.payBrief(r))}</span>` : ""}${r && r.smoking === "흡연가능" ? "<span>담배 피우는 곳</span>" : ""}</span>${o.w ? `<span class="why">${telNw(esc(o.w))}</span>` : ""}</span></a>${gm}</li>`;
  }
  // 후보 밖의 근처 맛집은 '동선 맛집' 탭에서 — 여기엔 개수와 링크만 (같은 계산: TripLib.routeNear, 걸어서 10분)
  const nearCache = new Map();
  function moreHtml(day, s) {
    if (!BY) return "";
    if (!nearCache.has(day.d)) nearCache.set(day.d, T.routeNear(day, [...BY.values()]));
    const i = day.stops.indexOf(s), n = (nearCache.get(day.d).get(i) || []).filter((x) => !x.book).length;
    const href = `route.html#${day.d}/${i}`;
    return n ? `<a class="more-link" href="${href}">${icon("food")}<span>${T.judgeMin(day, s.meal.at, jstNow()) > mins(s.meal.at) ? "지금 여는 근처 맛집 더 보기" : `이 시각 근처 맛집 <b>${n}곳</b> 더 보기`}</span><span class="go">→</span></a>`
      : `<p class="more-none">이 시각에 걸어서 10분 안에 영업하는 다른 가게를 못 찾았어요 · <a href="${href}">동선 맛집</a></p>`;
  }
  // 맛집 DB에 없는 곳: 영업 칩 대신 적어 둔 한 줄과 구글 지도 링크
  function extraHtml(x, link) {
    return `<li class="opt"><a href="${esc(gmapSearch(x.ja || x.n))}" target="_blank" rel="noopener noreferrer"><span class="th emo" aria-hidden="true">${x.e || "🏮"}</span>
        <span class="ot"><b>${esc(x.n)}</b><span class="why">${telNw(esc(x.w))} <span class="ext">↗ ${link}</span></span></span></a></li>`;
  }
  function baseTxt(day, m) {
    const at = T.hm(T.judgeMin(day, m.at, jstNow()));
    return at === m.at ? `${esc(m.at)} 기준 영업` : `지금 ${at} 기준`;
  }
  // 둘러보는 일정의 간식: 끼니 고르기와는 상관없이 보여 주기만 한다
  function snackHtml(day, s) {
    const opts = s.snack.opts || [];
    return `<div class="meal-h"><b>지나는 길 간식</b>${opts.length ? `<span>${baseTxt(day, s.snack)}${BY ? "" : " · 불러오는 중"}</span>` : ""}</div>
      <ul class="opts">${opts.map((o) => optHtml(day, s, o, false, s.snack)).join("")}${(s.snack.extra || []).map((x) => extraHtml(x, "구글 지도에서 영업 확인")).join("")}</ul>`;
  }
  function mealHtml(day, s) {
    const m = s.meal || s.eat;
    let pickId = null, early = null;
    if (s.eat || m.kind !== "breakfast") {
      try { const slot = T.slotOn(day.d, s.eat ? "dinner" : m.kind); pickId = slot && T.loadPicks(localStorage)[T.slotKey(slot)]; } catch (e) { /* */ }
      early = T.eatStop(day, pickId); // 앞 일정에서 먼저 먹기로 한 곳은 그 카드에만 표시
      if (s.eat ? early !== s : early) pickId = null;
    }
    const opts = m.opts || [];
    const extraPick = pickId && !opts.some((o) => o.id === pickId) && BY && BY.get(pickId);
    // 식사 시각이 지났으면 주문이 끝난 집은 뒤로
    const nw = jstNow(), live = !!BY && nw.date === day.d && nw.min > mins(m.at);
    const ended = (o) => { const r = BY.get(o.id), c = r && T.openChip(r, day.d, T.judgeMin(day, m.at, nw)); return (c && c.c === "x") || (o.last && nw.min >= mins(o.last)) ? 1 : 0; };
    const rows = [
      extraPick ? optHtml(day, s, { id: pickId, n: extraPick.name_ko, w: "" }, true) : "",
      ...(live ? [...opts].sort((a, b) => ended(a) - ended(b)) : opts).map((o) => optHtml(day, s, o, o.id === pickId)),
      ...(m.extra || []).map((x) => x.id ? optHtml(day, s, x) : extraHtml(x, "구글 지도")),
    ].join("");
    const base = baseTxt(day, m);
    if (s.eat) return `<div class="meal-h"><b>여기서 먼저 먹는다면</b><span>${base}${BY ? "" : " · 불러오는 중"}</span></div>
      ${m.w ? `<p class="eat-w">${rich(m.w)}</p>` : ""}<ul class="opts">${rows}</ul>`;
    const ate = early && early.eat.opts.find((o) => { try { return T.loadPicks(localStorage)[T.slotKey(T.slotOn(day.d, m.kind))] === o.id; } catch (e) { return false; } });
    return `${ate ? `<p class="eat-w">저녁은 <b>${esc(early.eat.at)} ${esc(ate.n)}</b>로 골랐어요. 아래는 더 먹고 싶거나 못 들어갔을 때예요.</p>` : ""}<div class="meal-h"><b>${KIND[m.kind]} 후보</b><span>${base}${BY ? "" : " · 불러오는 중"}</span></div>
      <ul class="opts">${rows}</ul>
      ${day.stops.find((x) => x.meal) === s ? '<p class="st-key">‘주문 ~20:30’은 마지막 주문, ‘평소’는 연말 공지를 못 찾은 곳이에요(전화해 보고 가요).</p>' : ""}
      ${m.avoid ? `<p class="avoid">${icon("warn")}<span>${rich(m.avoid)}</span></p>` : ""}
      ${moreHtml(day, s)}`;
  }
  // 화면 맨 위쪽에 보이는 일정과 그 위치. 위쪽 카드 높이가 바뀌어도 보던 자리를 지키는 데 쓴다.
  function anchorNow() {
    const el = [...document.querySelectorAll(".stop, .day, #prep")].filter((x) => !x.querySelector(".stop") || x.id === "prep").find((x) => x.getBoundingClientRect().bottom > 130);
    return window.scrollY > 200 && el && el.id ? { id: el.id, top: Math.round(el.getBoundingClientRect().top) } : null;
  }
  function toAnchor(a) {
    const el = a && document.getElementById(a.id);
    if (el) window.scrollBy({ top: el.getBoundingClientRect().top - a.top, behavior: "instant" });
  }
  const drawn = new WeakMap(); // 바뀐 끼니 칸만 다시 그린다(사진을 또 받지 않게)
  // 이미 시작한 끼니는 '지금 19:46 기준'과 링크의 시각이 1분마다 바뀐다. 그것만 다르면 칸을 새로 만들지 않고 글자와 주소만 고친다
  // (칸을 통째로 바꾸면 그날 지난 끼니 칸이 모두 1분마다 새로 만들어져, 누르려던 링크와 초점이 사라진다)
  const sansClock = (html) => html.replace(/지금 \d\d:\d\d 기준/g, "").replace(/([?&]at=[\d-]+T)\d\d:\d\d/g, "$1");
  function patchClock(el, html) {
    const box = document.createElement("template");
    box.innerHTML = html;
    const A = el.querySelectorAll("a[href]"), B = box.content.querySelectorAll("a[href]");
    const h = el.querySelector(".meal-h span"), h2 = box.content.querySelector(".meal-h span");
    if (A.length !== B.length || !h !== !h2) return false;
    A.forEach((a, k) => { if (a.getAttribute("href") !== B[k].getAttribute("href")) a.setAttribute("href", B[k].getAttribute("href")); });
    if (h) h.textContent = h2.textContent;
    return true;
  }
  function refreshMeals() {
    const jobs = [];
    document.querySelectorAll("[data-meal], [data-snack]").forEach((el) => {
      const [d, i] = (el.dataset.meal || el.dataset.snack).split("|");
      const day = IT.days.find((x) => x.d === d);
      const html = (el.dataset.meal ? mealHtml : snackHtml)(day, day.stops[+i]), was = drawn.get(el);
      if (was === html) return;
      drawn.set(el, html);
      if (was == null || sansClock(was) !== sansClock(html) || !patchClock(el, html)) jobs.push([el, html]);
    });
    if (!jobs.length) return; // 높이가 바뀌지 않았으면 자리도 건드리지 않는다
    const at = anchorNow(), root = document.documentElement;
    root.style.overflowAnchor = "none"; // 브라우저가 따로 맞추면 두 번 움직인다(사파리는 원래 안 맞춰 준다)
    jobs.forEach(([el, html]) => { el.innerHTML = html; });
    toAnchor(at);
    requestAnimationFrame(() => requestAnimationFrame(() => { root.style.overflowAnchor = ""; }));
  }
  function loadScript(src) {
    return new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  }
  let restLoad = null;
  function loadRestaurants() {
    if (restLoad) return restLoad;
    restLoad = Promise.allSettled([loadScript("data/restaurants.js"), loadScript("data/review_photos.js")]).then(() => {
      const list = (window.MATZIP && window.MATZIP.restaurants) || [];
      BY = new Map(list.map((r) => [r.id, r]));
      REV = window.MATZIP_REVIEW || {};
      refreshMeals();
      tick(); // 고른 가게로 가는 길(pickedName)은 맛집 데이터가 있어야 나온다. 다음 1분을 기다리지 않는다
      if (settle) settle();
    });
  }
  const SEAT = "matzip:trip-seat"; // 이 탭에서 마지막으로 보던 자리
  let settle = null; // 여행 중에 열었을 때 '지금' 일정으로 다시 맞추는 일

  function dayHtml(day, i) {
    const pts = located(day);
    const noOf = new Map(pts.map((p) => [p.i, p.no]));
    const album = [day.hero, ...day.stops.flatMap((s) => s.ph || [])].filter((k, j, a) => PHOTOS[k] && a.indexOf(k) === j).join(" ");
    const prev = IT.days[i - 1], next = IT.days[i + 1];
    const items = day.stops.map((s, k) => legHtml(day, k) + stopHtml(day, k, noOf.get(k))).join("");
    const hero = PHOTOS[day.hero] || {};
    return `<section class="day wrap" id="day-${day.d}" style="--t:${day.tone}" data-album="${album}" aria-labelledby="h-${day.d}">
      <header class="day-hero">
        <img src="${photoUrl(day.hero)}" alt="${esc(hero.alt || "")}" loading="lazy">
        <div class="txt"><span class="day-no">DAY ${i + 1}</span><h2 id="h-${day.d}">${esc(day.title)}</h2><p class="date">${dayLabel(day.d)} · ${esc(day.city)}</p></div>
        <button type="button" class="credit" data-shot="${day.hero}" aria-label="사진 정보"></button>
      </header>
      ${facts(day)}
      ${T.changedCourse(localStorage, day.d) ? `<p class="swapped">${icon("route")}<span>상세계획에서 이날 코스를 바꿔 뒀어요. 여기는 원래 일정이에요. <a href="plan.html#d-${day.d}">바꾼 코스 보기</a></span></p>` : ""}
      <p class="route-line">${icon("route")} ${esc(day.route)}</p>
      ${day.notes && day.notes.length ? `<a class="jump" href="#note-${day.d}">${icon("warn")} 늦거나 비 오거나 지치면 ↓</a>` : ""}
      <div class="day-grid">
        <div class="day-main">
          <ol class="tl">${items}</ol>
          ${day.notes && day.notes.length ? `<section class="card notes" id="note-${day.d}"><h3>${icon("warn")} 일이 틀어지면</h3><ul>${day.notes.map((n) => `<li>${rich(n)}</li>`).join("")}</ul></section>` : ""}
          ${(day.boxes || []).map(boxHtml).join("")}
          ${day.links && day.links.length ? `<div class="links">${day.links.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`).join("")}</div>` : ""}
        </div>
        <aside class="day-side">${mapCard(day)}${flow(day)}</aside>
      </div>
      <nav class="day-foot" aria-label="${shortDay(day.d)} 앞뒤 날">
        ${prev ? `<a href="#day-${prev.d}">‹ ${shortDay(prev.d)}<b>${esc(prev.title)}</b></a>` : ""}
        ${next ? `<a class="next" href="#day-${next.d}">${shortDay(next.d)} ›<b>${esc(next.title)}</b></a>` : `<a class="next" href="#prep">준비 ›<b>출발 전 체크</b></a>`}
      </nav>
    </section>`;
  }
  function boxHtml(b) {
    if (b.rows) {
      const [head, ...rows] = b.rows;
      return `<section class="card box"><h3>${icon("list")} ${esc(b.h)}</h3><table><thead><tr>${head.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>${b.foot ? `<p class="foot">${esc(b.foot)}</p>` : ""}</section>`;
    }
    const list = `<ol>${b.list.map((x) => `<li>${rich(x)}</li>`).join("")}</ol>`;
    if (b.fold) return `<details class="card box"><summary>${esc(b.h)}</summary>${list}</details>`;
    return `<section class="card box"><h3>${icon("list")} ${esc(b.h)}</h3>${list}</section>`;
  }

  function prep() {
    const saved = ls.get(CHECK_LS, {});
    const on = (i) => (i in saved ? saved[i] : !!CHECKS[i].done);
    const done = CHECKS.filter((_, i) => on(i)).length;
    const checks = `${[["떠나기 전에", preTrip], ["여행 중에 할 일", (c) => !preTrip(c)]].map(([h, f]) => `<div class="card"><h3>${h}</h3><ul>${CHECKS.map((c, i) => (f(c) ? `<li class="${on(i) ? "done" : ""}${c.done ? " pre" : ""}"><label><input type="checkbox" data-check="${i}"${on(i) ? " checked" : ""}><span>${esc(c.t)}</span></label></li>` : "")).join("")}</ul></div>`).join("")}`;
    const save = `<div class="card save"><h3>${icon("luggage")} 여행용으로 저장</h3>
        <p>와이파이에서 한 번 눌러 두면 로밍이 끊겨도 이 일정, 사진, 식당 사진, 호텔·기온·아라시야마·난바·덴포잔·신세카이·우메다 지도가 열려요. 상세계획의 저장과 같은 저장이에요.</p>
        <button type="button" class="save-btn" id="tripSave">${icon("check")}이 기기에 저장</button><p class="save-prog" id="tripSaveProg" aria-live="polite"></p></div>`;
    // 떠나기 전에는 와이파이에서 눌러 둘 저장과 할 일이 먼저, 여행 중에는 급할 때 전화가 먼저
    const body = dayDiff(jstNow().date, IT.start) > 0 ? save + checks + sosHtml() : sosHtml() + checks + save;
    return `<section class="sec wrap prep" id="prep" aria-labelledby="prepH">
      <div class="sec-h"><h2 id="prepH">출발 전 체크</h2><small id="prepN">${done}/${CHECKS.length}</small></div>
      ${body}
      <p class="endnote">체크는 이 기기에 저장되고 <a href="plan.html">상세계획</a> 준비 탭과 같이 바뀌어요.<br>
      식당 영업은 맛집 DB의 영업시간·휴무·연말 표기 기준이고, 걸어서 몇 분은 직선거리로 어림한 값이에요. 관광 사진은 Wikimedia Commons(사진을 누르면 촬영자와 라이선스), 지도는 © OpenStreetMap · OpenFreeMap.</p>
    </section>`;
  }

  // ---------- 급할 때 전화
  function sosHtml() {
    if (!IT.sos) return "";
    const rows = IT.sos.concat([...new Set(IT.days.map((d) => d.sleep).filter((k) => k && HOTELS[k] && HOTELS[k].tel))].map((k) => ({ n: `${HOTELS[k].city} 호텔`, tel: HOTELS[k].tel, w: HOTELS[k].short, taxi: k })));
    const FIND = [["화장실", "トイレ"], ["코인로커", "コインロッカー"], ["약국", "ドラッグストア"], ["편의점·ATM", "コンビニ"]];
    return `<div class="card sos" id="sos"><h3>${icon("warn")} 급할 때 전화</h3><ul>${rows.map((x) => `<li><a href="tel:${esc(x.tel)}"><b>${esc(x.n)}</b><span>${esc(x.tel)}</span></a>${x.w ? `<small>${esc(x.w)}</small>` : ""}${x.taxi ? `<button type="button" class="linkbtn" data-taxi="${x.taxi}">택시에 보여 주기</button>` : ""}</li>`).join("")}</ul><p class="find">근처에서 찾기 ${FIND.map(([n, q]) => `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}" target="_blank" rel="noopener noreferrer">${n}</a>`).join("")}</p>${IT.sosNote ? `<p>${esc(IT.sosNote)}</p>` : ""}${IT.say ? `<div class="acts">${IT.say.all.map((g, k) => `<button type="button" data-say="${k}">${ic("talk")}일본어 한마디 · ${esc(g.n)}</button>`).join("")}</div>` : ""}</div>`;
  }

  // ---------- 날씨 (Open-Meteo 예보: 키 없음, 좌표만 보낸다. 받은 예보는 이 기기에 3시간 보관하고 로밍이 끊기면 마지막 예보를 쓴다)
  const WX_LS = "matzip:trip-wx";
  const WX_FRESH = 3 * 3600e3;
  const OUTDOOR = new Set(["sight", "walk", "boat"]);
  const WMO = [[[0], "☀️", "맑음"], [[1], "🌤️", "대체로 맑음"], [[2], "⛅", "구름 조금"], [[3], "☁️", "흐림"], [[45, 48], "🌫️", "안개"],
    [[51, 53, 55, 56, 57], "🌦️", "이슬비"], [[61, 63, 65, 66, 67], "🌧️", "비"], [[71, 73, 75, 77, 85, 86], "🌨️", "눈"], [[80, 81, 82], "🌦️", "소나기"], [[95, 96, 99], "⛈️", "뇌우"]];
  const wmo = (c) => WMO.find(([cs]) => cs.includes(c)) || [[], "🌡️", "예보"];
  // 날마다 낮 일정(10~18시)이 있는 곳의 가운데 좌표
  function wxPoint(day) {
    const pts = day.stops.filter((s) => s.lat && s.k !== "air" && mins(s.t) >= 600 && mins(s.t) <= 1080);
    const use = pts.length ? pts : day.stops.filter((s) => s.lat);
    const avg = (k) => (use.reduce((a, s) => a + s[k], 0) / use.length).toFixed(2);
    return [avg("lat"), avg("lng")];
  }
  function wxUrl() {
    const pts = IT.days.map(wxPoint);
    return "https://api.open-meteo.com/v1/forecast?" + new URLSearchParams({
      latitude: pts.map((p) => p[0]).join(","), longitude: pts.map((p) => p[1]).join(","),
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      hourly: "precipitation_probability", timezone: "Asia/Tokyo", start_date: IT.start, end_date: IT.end,
    });
  }
  // 응답(위치마다 하나)을 날짜별 요약으로: { d: { code, hi, lo, pop, hours: {8: 10, ...}, rain: "15~18시" } }
  function wxParse(js) {
    const list = Array.isArray(js) ? js : [js];
    if (list.length !== IT.days.length) return null;
    const out = {};
    IT.days.forEach((day, i) => {
      const r = list[i], D = r && r.daily, H = r && r.hourly;
      if (!D || !D.time) return;
      const k = D.time.indexOf(day.d);
      if (k < 0 || D.weather_code[k] == null) return;
      const hours = {};
      const pp = (H && H.precipitation_probability) || [];
      ((H && H.time) || []).forEach((t, j) => { if (t.slice(0, 10) === day.d && pp[j] != null) hours[+t.slice(11, 13)] = pp[j]; });
      // 낮(8~22시) 중 비 확률 50% 이상인 시간대를 묶는다
      const wet = Object.keys(hours).map(Number).filter((h) => h >= 8 && h <= 22 && hours[h] >= 50).sort((x, y) => x - y);
      const runs = [];
      wet.forEach((h) => { const last = runs[runs.length - 1]; if (last && h === last[1] + 1) last[1] = h; else runs.push([h, h]); });
      const pick = (arr) => (arr && arr[k] != null ? arr[k] : null);
      if (pick(D.temperature_2m_max) == null || pick(D.temperature_2m_min) == null) return;
      const pop = pick(D.precipitation_probability_max);
      Object.keys(hours).forEach((h) => { hours[h] = Math.round(Number(hours[h])) || 0; });
      out[day.d] = { code: Number(D.weather_code[k]), hi: Math.round(D.temperature_2m_max[k]), lo: Math.round(D.temperature_2m_min[k]), pop: pop == null || isNaN(pop) ? null : Math.round(Number(pop)), hours,
        rain: runs.map(([a, b2]) => (a === b2 ? `${a}시` : `${a}~${b2 + 1}시`)).join(", ") };
    });
    return Object.keys(out).length ? out : null;
  }
  let WX = null, WX_AT = 0;
  function wxChip(day) {
    const w = WX && WX[day.d];
    if (!w) return day.weather ? `${icon("sparkle")}${esc(day.weather)}` : "";
    const [, e, t] = wmo(w.code);
    return `<span class="wx-e" aria-hidden="true">${e}</span><span><b>${w.hi}°</b>/${w.lo}° ${t}${w.pop != null ? ` · 강수 ${w.pop}%` : ""}${w.rain ? ` · <b>☔ ${w.rain}</b>` : ""}</span>`;
  }
  function wxAge() {
    if (!WX_AT) return "";
    const h = Math.floor((Date.now() - WX_AT) / 3600e3);
    const t = new Date(WX_AT + 9 * 3600e3);
    return `Open-Meteo 예보 · ${t.getUTCMonth() + 1}/${t.getUTCDate()} ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")} 일본 시각 기준${h >= 6 ? ` (${h}시간 전, 연결되면 새로 받아요)` : ""}`;
  }
  function wxList() {
    return IT.days.map((d) => {
      const w = WX && WX[d.d];
      if (!w) return d.weather ? `<li><span class="k">${shortDay(d.d)}</span><span>${esc(d.weather)}</span></li>` : "";
      const [, e, t] = wmo(w.code);
      return `<li><span class="k">${shortDay(d.d)}</span><span><span class="wx-e" aria-hidden="true">${e}</span> <b>${w.hi}° / ${w.lo}°</b> ${t}${w.pop != null ? ` · 강수 ${w.pop}%` : ""}${w.rain ? `<small>☔ ${w.rain} 비 올 확률 50% 이상</small>` : ""}</span></li>`;
    }).join("");
  }
  function paintWx() {
    document.querySelectorAll("[data-wx]").forEach((el) => {
      const day = IT.days.find((d) => d.d === el.dataset.wx);
      const html = wxChip(day);
      el.innerHTML = html; el.hidden = !html;
    });
    const list = document.getElementById("wxList");
    if (list) list.innerHTML = wxList();
    const src = document.getElementById("wxSrc");
    if (src) src.textContent = wxAge() || IT.weather.src;
    // 비 올 확률이 높은 시간의 바깥 일정에 우산 표시
    document.querySelectorAll(".badge.rain").forEach((el) => el.remove());
    if (!WX) return;
    IT.days.forEach((day) => {
      const w = WX[day.d];
      if (!w) return;
      day.stops.forEach((s, i) => {
        if (!OUTDOOR.has(s.k)) return;
        const p = w.hours[Math.floor(mins(s.t) / 60)];
        const el = p >= 50 && document.querySelector(`#${stopId(day, i)} .badges`);
        if (el) el.insertAdjacentHTML("beforeend", `<span class="badge rain" title="이 시간 비 올 확률">☔ ${p}%</span>`);
      });
    });
  }
  async function loadWx() {
    const now = jstNow();
    if (now.date > IT.end) return; // 다녀온 뒤엔 평소 문구
    const saved = ls.get(WX_LS, null);
    const url = wxUrl();
    if (saved && saved.url === url && saved.data) { WX = saved.data; WX_AT = saved.at; paintWx(); if (Date.now() - saved.at < WX_FRESH) return; }
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const data = wxParse(await res.json());
      if (!data) return;
      WX = data; WX_AT = Date.now();
      ls.set(WX_LS, { url, at: WX_AT, data });
      paintWx();
    } catch (e) { /* 예보는 16일 앞까지만 나오고, 연결이 없으면 마지막 예보나 평소 문구 */ }
  }

  // ---------- 여행용으로 저장 (상세계획과 같은 TripLib.saveForTrip)
  function tripPhotos() {
    const plan = IT.days.flatMap((d) => [d.hero, ...d.stops.flatMap((s) => s.ph || [])]).filter((k) => PHOTOS[k]).map(photoUrl);
    const ids = IT.days.flatMap((d) => d.stops.flatMap((s) => T.stopOpts(s).map((o) => o.id)));
    const thumbs = ids.map((id) => REV[id] && REV[id].files && REV[id].files[0]).filter(Boolean);
    return [...new Set(plan.concat(thumbs))];
  }
  async function saveOffline() {
    const btn = document.getElementById("tripSave"), prog = document.getElementById("tripSaveProg");
    if (!window.caches) { prog.textContent = "https로 열어야 이 기기에 저장돼요."; return; }
    btn.disabled = true;
    prog.textContent = "준비하는 중 · 신호가 약하면 1분쯤 걸려요";
    try {
      if (!restLoad) loadRestaurants();
      await restLoad;
      const r = await T.saveForTrip({ photos: tripPhotos(), onTick: (done, total) => { prog.textContent = `저장 ${done}/${total}`; } });
      prog.textContent = T.saveSummary(r, "사진");
    } catch (e) { prog.textContent = "저장을 끝내지 못했어요. 저장 공간과 연결을 확인하고 다시 눌러 주세요."; }
    finally { btn.disabled = false; }
  }

  // ---------- 일본어로 보여 줄 카드 (택시 기사님, 역·가게·호텔 직원)
  function showCard(html) {
    let dlg = document.getElementById("taxiCard");
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.id = "taxiCard";
      dlg.className = "taxi";
      document.body.appendChild(dlg);
      dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); });
    }
    dlg.innerHTML = html;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    dlg.scrollTop = 0;
  }
  function sayCard(key) {
    const list = /^\d+$/.test(key) ? IT.say.all[+key].items : IT.say.at[key];
    if (!list) return;
    showCard(`<div class="taxi-in say"><p class="ko">화면을 직원에게 보여 주세요</p>
      <ul>${list.map((p) => `<li><b lang="ja">${esc(p.ja)}</b>${p.yo ? `<span>${esc(p.yo)}</span>` : ""}<small>${esc(p.ko)}</small></li>`).join("")}</ul>
      <button type="button" data-close>닫기</button></div>`);
  }
  function taxiCard(id) {
    const [d, i] = String(id).split("|"), day = i != null && IT.days.find((x) => x.d === d), S = day && day.stops[+i].taxi;
    const H = HOTELS[id];
    if (!H && !S) return;
    showCard(S ? `<div class="taxi-in" lang="ja">
      <p class="ask">${esc(S.ask)}</p>
      <p class="nm">${esc(S.nm)}</p>${S.sub ? `<p class="ad">${esc(S.sub)}</p>` : ""}
      <p class="ko" lang="ko">${esc(S.ko)} · 기사님께 화면을 보여 주세요</p>
      <button type="button" data-close lang="ko">닫기</button>
    </div>` : `<div class="taxi-in" lang="ja">
      <p class="ask">このホテルまでお願いします。</p>
      <p class="nm">${esc(H.name_ja)}</p>
      <p class="ad">${esc(H.address_ja).replace(/([0-9０-９][0-9０-９\-－]*)$/, '<span class="nw">$1</span>')}</p>${H.taxi_ja ? `<p class="ad">${esc(H.taxi_ja)}</p>` : ""}
      <p class="ko" lang="ko">${esc(H.name)} · 기사님께 화면을 보여 주세요</p>
      ${H.tel ? `<p class="ad">電話（ナビ用） <a href="tel:${esc(H.tel)}">${esc(H.tel)}</a></p>` : ""}
      <button type="button" data-close lang="ko">닫기</button>
    </div>`);
  }

  // ---------- 지도
  let mapLib = null;
  const maps = new Map();
  const nearCards = new Set(); // 화면 가까이(400px 안) 있는 지도 카드의 날짜
  function loadMapLib() {
    if (mapLib) return mapLib;
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "assets/vendor/maplibre/maplibre-gl.css";
    document.head.appendChild(css);
    // 한국어 벡터 지도(MapLibre)를 함께 받아야 canUseVectorMap()이 WebGL2를 판단한다(상세계획과 같은 순서).
    // 벡터 지도 타일(OpenFreeMap)만 오프라인 저장·서비스 워커 캐시 대상이다.
    mapLib = Promise.all([loadScript("assets/vendor/leaflet/leaflet.js"), loadScript("assets/vendor/maplibre/maplibre-gl.js").catch(() => null)])
      .then(() => (window.maplibregl ? loadScript("assets/vendor/maplibre/leaflet-maplibre-gl.js").catch(() => null) : null))
      .catch(() => { mapLib = null; });
    return mapLib;
  }
  function arc(a, b) {
    const dx = b.lat - a.lat, dy = b.lng - a.lng, k = 0.16;
    const cx = (a.lat + b.lat) / 2 - dy * k, cy = (a.lng + b.lng) / 2 + dx * k;
    const out = [];
    for (let j = 0; j <= 20; j++) { const t = j / 20, u = 1 - t; out.push([u * u * a.lat + 2 * u * t * cx + t * t * b.lat, u * u * a.lng + 2 * u * t * cy + t * t * b.lng]); }
    return out;
  }
  async function initMap(day) {
    if (maps.has(day.d)) return;
    maps.set(day.d, null);
    await loadMapLib();
    const box = document.getElementById("map-" + day.d);
    if (!box || !window.L) { if (box) box.innerHTML = '<p class="map-off">지도를 불러오지 못했어요. 아래 번호 순서대로 다녀요.</p>'; return; }
    const el = box.querySelector(".map");
    const m = L.map(el, { zoomControl: false, attributionControl: false, scrollWheelZoom: false, dragging: !COARSE, touchZoom: !COARSE, doubleClickZoom: !COARSE, boxZoom: false, keyboard: false, tap: false });
    m.setView([day.stops.find((s) => s.lat).lat, day.stops.find((s) => s.lat).lng], 13);
    // 한국어 벡터 지도, 안 되면 OSM 래스터(핀·선은 어느 쪽이든 그린다)
    const vector = T.baseLayer(L, m, DARK);
    L.control.attribution({ prefix: false }).addAttribution("© OpenStreetMap" + (vector ? " · OpenFreeMap" : "")).addTo(m);
    // 이동 선: 전철·버스는 흰 테두리 곡선, 걷기는 점선
    const pts = located(day);
    pts.forEach((p, k) => {
      if (!k) return;
      const a = pts[k - 1].s, b = p.s, mode = (b.go && b.go.m) || "walk";
      if (mode === "air" || T.dist(a, b) < 15) return;
      if (mode === "walk") L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: day.tone, weight: 3, opacity: 0.85, dashArray: "2 7", lineCap: "round", interactive: false }).addTo(m);
      else {
        const line = arc(a, b);
        L.polyline(line, { color: DARK ? "#000" : "#fff", weight: 7, opacity: 0.85, interactive: false }).addTo(m);
        L.polyline(line, { color: day.tone, weight: 4, opacity: 0.95, interactive: false }).addTo(m);
      }
    });
    const markers = [];
    pinGroups(day).forEach((g) => {
      const label = g.items.map((p) => p.no).join("·");
      const hotel = g.items.every((p) => p.s.k === "hotel");
      const w = label.length > 2;
      const mk = L.marker([g.lat, g.lng], { icon: L.divIcon({ className: "mkw", html: `<div class="mk${w ? " wide" : ""}${hotel ? " hotel" : ""}">${label}</div>`, iconSize: [64, 26], iconAnchor: [32, 13] }), keyboard: false, riseOnHover: true })
        .bindTooltip(esc([...new Set(g.items.map((p) => pinName(p.s)))].join(" · ")), { permanent: true, direction: "right", offset: [w ? 8 + label.length * 4 : 14, 0], className: "mkl" })
        .addTo(m);
      mk.on("click", () => {
        const card = box.closest(".mapcard");
        if (card.classList.contains("is-big")) closeBig(false, () => goStop(day, g.items[0].i));
        else goStop(day, g.items[0].i);
      });
      markers.push({ mk, g });
    });
    maps.set(day.d, { m, markers, box });
    m.on("moveend", () => declutter(maps.get(day.d)));
    const st = nowState();
    const cur = st.day === day && st.cur >= 0 ? day.stops[st.cur] : null;
    fitArea(day, cur && cur.a ? cur.a : day.view);
    // 화면 밖으로 멀리 간 지도는 정리한다(폰 메모리·WebGL 개수)
    const order = IT.days.map((d) => d.d);
    [...maps.keys()].forEach((k) => {
      const v = maps.get(k);
      if (v && !nearCards.has(k) && Math.abs(order.indexOf(k) - order.indexOf(day.d)) > 1) { v.m.remove(); v.box.innerHTML = '<div class="map"></div>'; maps.delete(k); }
    });
  }
  // 이름표는 다른 핀·이름표와 겹치지 않고 지도 안에 들어갈 때만 단다(일정 순서가 앞인 곳 먼저)
  function declutter(v) {
    if (!v) return;
    v.box.classList.add("labels");
    const frame = v.box.getBoundingClientRect();
    const pad = 3;
    const pins = v.markers.map(({ mk }) => { const el = mk.getElement && mk.getElement(); return el ? el.firstChild.getBoundingClientRect() : null; });
    const hit = (a, b) => !(a.right + pad < b.left || a.left - pad > b.right || a.bottom + pad < b.top || a.top - pad > b.bottom);
    const placed = [];
    v.markers.forEach(({ mk }, k) => {
      const tt = mk.getTooltip && mk.getTooltip();
      const el = tt && tt.getElement && tt.getElement();
      if (!el) return;
      el.classList.remove("off");
      const r = el.getBoundingClientRect();
      const out = r.left < frame.left || r.right > frame.right || r.top < frame.top || r.bottom > frame.bottom;
      if (out || pins.some((p, j) => j !== k && p && hit(r, p)) || placed.some((p) => hit(r, p))) el.classList.add("off");
      else placed.push(r);
    });
  }
  function fitArea(day, area) {
    const v = maps.get(day.d);
    if (!v) return;
    const pts = located(day).filter((p) => area === "all" || !area || p.s.a === area).map((p) => [p.s.lat, p.s.lng]);
    const use = pts.length ? pts : located(day).map((p) => [p.s.lat, p.s.lng]);
    if (use.length === 1) v.m.setView(use[0], 15, { animate: false });
    else v.m.fitBounds(L.latLngBounds(use), { padding: [34, 34], maxZoom: 16, animate: false });
    const card = v.box.closest(".mapcard");
    card.querySelectorAll("[data-area]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.area === (area || "all"))));
    declutter(v);
  }
  let bigCard = null;
  // 큰 지도가 덮은 나머지 화면은 키보드·화면 낭독기가 들어가지 않게 한다
  function shade(card, on) {
    for (let el = card; el && el !== document.body; el = el.parentElement) [...el.parentElement.children].forEach((x) => { if (x !== el && !/SCRIPT|DIALOG|STYLE/.test(x.tagName)) x.inert = on; });
  }
  function openBig(card) {
    const day = IT.days.find((d) => d.d === card.dataset.map);
    const v = maps.get(day.d);
    if (!v) return;
    bigCard = card;
    card.classList.add("is-big");
    shade(card, true);
    ["dragging", "touchZoom", "doubleClickZoom", "scrollWheelZoom"].forEach((h) => v.m[h].enable());
    v.zoom = L.control.zoom({ position: "topright" }).addTo(v.m);
    const btn = card.querySelector("[data-big]");
    btn.innerHTML = `${ic("close")}<span>닫기</span>`;
    setTimeout(() => { v.m.invalidateSize(); fitArea(day, card.querySelector('[aria-pressed="true"]')?.dataset.area); }, 30);
    // 큰 지도를 닫는 뒤로 가기가 스크롤을 되돌리지 않게(닫은 뒤 핀의 일정으로 가야 할 때)
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    bigY = window.scrollY;
    history.pushState({ bigMap: day.d }, "");
  }
  let afterClose = null, bigY = 0; // 큰 지도를 연 자리(닫으면 그 자리로)
  function closeBig(fromPop, then) {
    const card = bigCard;
    if (!card) return;
    bigCard = null;
    const day = IT.days.find((d) => d.d === card.dataset.map);
    const v = maps.get(day.d);
    card.classList.remove("is-big");
    shade(card, false);
    if (v) {
      if (COARSE) ["dragging", "touchZoom", "doubleClickZoom"].forEach((h) => v.m[h].disable());
      v.m.scrollWheelZoom.disable();
      if (v.zoom) { v.zoom.remove(); v.zoom = null; }
      setTimeout(() => { v.m.invalidateSize(); fitArea(day, card.querySelector('[aria-pressed="true"]')?.dataset.area); }, 30);
    }
    card.querySelector("[data-big]").innerHTML = `${ic("expand")}<span>크게</span>`;
    if (!fromPop && history.state && history.state.bigMap) { afterClose = then || null; history.back(); }
    else if (then) then();
  }
  function locate(card) {
    const v = maps.get(card.dataset.map);
    if (!v || !navigator.geolocation) { toast("이 기기에서는 위치를 쓸 수 없어요"); return; }
    const btn = card.querySelector("[data-locate]");
    btn.disabled = true;
    navigator.geolocation.getCurrentPosition((pos) => {
      btn.disabled = false;
      const ll = [pos.coords.latitude, pos.coords.longitude];
      if (v.me) v.me.forEach((l) => l.remove());
      v.me = [
        L.circle(ll, { radius: Math.min(pos.coords.accuracy || 0, 300), color: "#1a73e8", weight: 1, fillOpacity: 0.12, interactive: false }).addTo(v.m),
        L.circleMarker(ll, { radius: 7, color: "#fff", weight: 3, fillColor: "#1a73e8", fillOpacity: 1, interactive: false }).addTo(v.m),
      ];
      // 오늘 동선과 함께 보이게, 너무 멀면(다른 도시) 내 위치만
      const day = IT.days.find((d) => d.d === card.dataset.map);
      const pts = located(day).map((p) => [p.s.lat, p.s.lng]);
      const near = pts.some((p) => T.dist({ lat: p[0], lng: p[1] }, { lat: ll[0], lng: ll[1] }) < 3000);
      if (near) v.m.fitBounds(L.latLngBounds(pts.filter((p) => T.dist({ lat: p[0], lng: p[1] }, { lat: ll[0], lng: ll[1] }) < 3000).concat([ll])), { padding: [40, 40], maxZoom: 16, animate: false });
      else v.m.setView(ll, 15, { animate: false });
    }, () => { btn.disabled = false; toast("위치를 받지 못했어요. 위치 권한을 확인해 주세요"); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  }
  function markPin(day, i) {
    const v = maps.get(day.d);
    if (!v) return;
    v.markers.forEach(({ mk, g }) => { const el = mk.getElement && mk.getElement(); if (el) el.firstChild.classList.toggle("on", g.items.some((p) => p.i === i)); });
  }
  // 아직 도착 전인 다음 일정이면 카드가 아니라 바로 앞의 '가는 길'(타는 곳·요금)부터 보이게 한다
  function topOf(day, i) {
    const st = nowState();
    const leg = st.day === day && st.cur < 0 && !st.bed && st.next === i && document.getElementById(`leg-${day.d}-${i}`);
    return leg || document.getElementById(stopId(day, i));
  }
  function goStop(day, i) {
    const el = document.getElementById(stopId(day, i));
    if (!el) return;
    const at = topOf(day, i), far = Math.abs(at.getBoundingClientRect().top) > innerHeight * 3; // 멀면 1초 넘게 미끄러지지 않고 바로 간다
    at.scrollIntoView({ behavior: CALM || far ? "instant" : "smooth", block: "start" });
    const h = el.querySelector("h3");
    if (h) h.focus({ preventScroll: true });
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
    markPin(day, i);
  }

  // ---------- 지금·다음 표시
  let shownDate = null;
  function tick() {
    const st = nowState();
    // 켜 둔 채 자정이 지나면 표지의 '여행 N일차'와 오늘 표시도 바꾼다
    if (shownDate && shownDate !== st.now.date) {
      const box = document.createElement("div");
      box.innerHTML = cover();
      const a = document.querySelector(".dday"), b = box.querySelector(".dday");
      if (a && b) a.replaceWith(b);
      document.querySelectorAll(".glance > a").forEach((x) => x.classList.toggle("is-today", x.getAttribute("href") === "#day-" + st.now.date));
    }
    shownDate = st.now.date;
    document.querySelectorAll(".stop.is-now, .stop.is-next").forEach((el) => el.classList.remove("is-now", "is-next"));
    document.querySelectorAll(".badge.now, .badge.next").forEach((el) => el.remove());
    let bar = document.querySelector(".now-bar");
    if (!st.day) { if (bar) bar.remove(); document.body.classList.remove("has-now"); document.querySelectorAll(".past").forEach((el) => el.classList.remove("past")); return; }
    const day = st.day;
    const mark = (i, cls, txt) => {
      const el = i >= 0 && document.getElementById(stopId(day, i));
      if (!el) return;
      el.classList.add("is-" + cls);
      el.querySelector(".badges").insertAdjacentHTML("afterbegin", `<span class="badge ${cls}">${txt}</span>`);
    };
    mark(st.cur, "now", "지금");
    (st.also || []).forEach((i) => mark(i, "now", "지금"));
    mark(st.next, "next", st.riding ? "가는 중" : "다음");
    // 오늘 이미 지난 일정은 흐리게
    document.querySelectorAll(".past").forEach((el) => el.classList.remove("past"));
    day.stops.forEach((s, i) => {
      const el = stopEnd(day, i) <= st.now.min && i !== st.cur && !(st.also || []).includes(i) && document.getElementById(stopId(day, i));
      if (!el) return;
      el.classList.add("past");
      if (el.previousElementSibling && el.previousElementSibling.classList.contains("leg")) el.previousElementSibling.classList.add("past");
    });
    const cur = day.stops[st.cur], nx = day.stops[st.next];
    const idx = IT.days.indexOf(day);
    const left = (t) => { const d = mins(t) - st.now.min; return d < 60 ? `${d}분 뒤` : `${Math.floor(d / 60)}시간${d % 60 ? ` ${d % 60}분` : ""} 뒤`; };
    // 다음이 정해진 시각에 떠나는 열차·배면 도착 시각보다 출발 시각이 중요하다
    // 걸어가거나 지하철로 가면 도착 시각이 아니라 지금 있는 곳에서 나설 시각을 센다
    const nxText = (s) => {
      if (s.go && s.go.t && s.go.leave && mins(s.go.leave) < mins(s.go.t) && mins(s.go.t) > st.now.min) return `${esc(s.go.t)} ${s.go.m === "ship" ? "배" : "열차"} → ${esc(shortName(s))} · ${mins(s.go.leave) > st.now.min ? `${esc(s.go.leave)}에는 나서요 · ${left(s.go.leave)}` : `나설 시간이에요 · ${left(s.go.t)} 출발`}`;
      if (s.go && s.go.t && mins(s.go.t) > st.now.min) return `${esc(s.go.t)} ${s.go.book ? esc(String(s.go.txt).split(" · ")[0].replace(/\*\*|\([^)]*\)/g, "")) : "출발"} → ${esc(shortName(s).replace(/ 도착$/, ""))} · ${left(s.go.t)}${s.go.act && mins(s.go.act.by) > st.now.min && mins(s.go.act.by) - st.now.min <= 60 ? `<span class="nx"><em class="hurry">${esc(s.go.act.by)}까지 ${esc(s.go.act.w)}</em></span>` : ""}`;
      const lv = T.leaveAt(s), nm = s.go && s.go.m === "taxi" && s.go.why ? `${esc(s.go.why)} → ${esc(shortName(s))}` : `${esc(s.t)} ${esc(shortName(s))}${s.go && s.go.why ? ` (${esc(s.go.why)})` : ""}`;
      if (lv == null) return `${nm} · ${left(s.t)}`;
      return `${nm} · ${lv > st.now.min ? `<em${lv - st.now.min <= 20 ? ' class="hurry"' : ""}>${T.hm(lv)}에는 나서요 · ${left(T.hm(lv))}</em>` : '<em class="hurry">나설 시간이에요</em>'}`;
    };
    // 내일 첫 일정과, 시각이 정해진 첫 열차에 맞춰 나설 시각
    const early = (d, i) => { const s = d.stops.slice(i).find((x) => x.go && x.go.t && mins(x.go.t) < 660 && (x.go.leave || x.go.why)); if (s && !s.go.leave) return `${esc(d.stops[i].t)} ${esc(shortName(d.stops[i]))} · ${esc(s.go.t)} 지하철 → ${esc(s.go.why)}`; return `${esc(d.stops[i].t)} ${esc(shortName(d.stops[i]))}${s ? ` · ${esc(s.go.leave)} 나서기 → ${esc(s.go.t)} 열차` : ""}`; };
    let text = cur ? `지금 <b>${esc(cur.n)}</b>${(st.also || []).map((i) => ` · ${esc(day.stops[i].n)}`).join("")}${nx ? `<span class="nx">다음 ${nxText(nx)}</span>` : IT.days[idx + 1] ? `<span class="nx">내일 ${early(IT.days[idx + 1], 0)}</span>` : ""}`
      : nx ? `다음 <b>${nxText(nx)}</b>` : `오늘 일정 끝${IT.days[idx + 1] ? ` · 내일 ${early(IT.days[idx + 1], 0)}` : " · 조심히 들어가요"}`;
    const tm = st.bed && (st.next >= 0 ? { d: day, i: st.next } : IT.days[idx + 1] && { d: IT.days[idx + 1], i: 0 });
    if (st.bed) text = `숙소로 <b>${esc(HOTELS[st.bed].short || HOTELS[st.bed].name)}</b>${tm ? `<span class="nx">${tm.d === day ? "오늘" : "내일"} ${early(tm.d, tm.i)}</span>` : ""}`;
    else if (st.riding) text = `이동 중 <b>${esc((nx.go.m === "taxi" ? nx.go.txt.split(" · ")[0] : String(nx.go.txt).length > 80 ? String(nx.go.txt).split(" · ")[0] : String(nx.go.txt)).replace(/\*\*|\([^)]*\)| · \d\d:\d\d쯤 나서요/g, ""))}</b><span class="nx">${esc(nx.t)} 도착 · ${esc(shortName(nx))}</span>`;
    const target = st.cur >= 0 ? st.cur : st.next;
    // 그날 마지막 일정(저녁)이면 다음 갈 곳은 숙소
    const inn = st.bed || (cur && !nx && day.sleep && HOTELS[day.sleep] ? day.sleep : null);
    // 늦어졌을 때: 고른 식당에 아직 못 갔거나 택시·버스를 아직 못 탔으면, 다음 곳이 아니라 지금 갈 곳을 안내한다
    const nxAt = nx ? (T.leaveAt(nx) == null ? mins(nx.t) : T.leaveAt(nx)) : 1440;
    const roomy = cur && nxAt - st.now.min > 10;
    const eatGo = roomy && cur.meal && st.now.min < mins(cur.meal.at) + 15 ? pickedName(day, cur) : "";
    const inTrain = cur && cur.k === "hotel" && cur.go && cur.go.m === "train"; // 짐을 들고 도시를 옮긴 날은 호텔이 먼저
    const rideGo = (roomy || inTrain) && !eatGo && !inn && cur.ja && cur.go && cur.go.dir !== false && st.now.min - mins(cur.t) < (inTrain ? 40 : { taxi: 30, bus: 30, train: 15, metro: cur.go.min >= 30 ? 30 : 0, walk: cur.go.leave ? 20 : 0 }[cur.go.m] || 0);
    // 정해진 열차를 놓쳤을 수도 있을 때: 도착 시각이 지나도 30분은 '놓쳤으면' 칸으로 가는 줄을 남긴다
    const missed = !st.bed && cur && cur.go && cur.go.t && st.now.min - mins(cur.t) < 30 && !(nx && nx.go && nx.go.t && mins(nx.go.t) - st.now.min < 10) && (cur.go.ways || []).some((w) => /놓쳤으면/.test(w.t)) && !!document.getElementById(`leg-${day.d}-${st.cur}`);
    if (missed) text += '<span class="nx">아직 못 탔으면 눌러서 다음 열차 보기 ›</span>';
    const href = tm ? "#" + stopId(tm.d, tm.i) : (rideGo || missed) && document.getElementById(`leg-${day.d}-${st.cur}`) ? `#leg-${day.d}-${st.cur}` : target >= 0 ? "#" + stopId(day, target) : "#day-" + day.d;
    // 가는 길: 다음 장소까지 지금 위치에서(구글 지도가 위치를 쓴다)
    const nxInn = nx && st.now.min >= 1080 ? hotelAt(nx) : null; // 저녁에 호텔로 돌아갈 때
    const card = nx && nx.taxi && nx.go && nx.go.m === "taxi" ? `${day.d}|${day.stops.indexOf(nx)}` : nxInn ? nxInn.id : "";
    const hereCard = rideGo && cur.taxi && cur.go.m === "taxi" ? `${day.d}|${st.cur}` : "";
    const here = eatGo || rideGo ? `${hereCard ? `<button type="button" class="now-taxi" data-taxi="${hereCard}" aria-label="택시 · 기사님께 보여 줄 행선지">${ic("taxi")}<span>택시</span></button>` : ""}<a class="now-go" href="${esc(gmapTo(eatGo || place(cur), eatGo ? "walk" : cur.go.m === "taxi" ? "transit" : cur.go.m))}" target="_blank" rel="noopener noreferrer" aria-label="${eatGo ? "고른 식당" : esc(cur.n)}까지 가는 길">${icon("nav")}<span>${eatGo ? "식당으로" : "여기로"}</span></a>` : "";
    const go = here ? here : inn ? `<button type="button" class="now-taxi" data-taxi="${inn}" aria-label="택시 · 기사님께 보여 줄 호텔 주소">${ic("taxi")}<span>택시</span></button><a class="now-go" href="${esc(gmapTo(HOTELS[inn].name_ja, "transit"))}" target="_blank" rel="noopener noreferrer">${icon("nav")}<span>숙소로</span></a>`
      : nx && nx.ja && !(nx.go && nx.go.dir === false) ? `${card ? `<button type="button" class="now-taxi" data-taxi="${card}" aria-label="택시 · 기사님께 보여 줄 행선지">${ic("taxi")}<span>택시</span></button>` : ""}<a class="now-go" href="${esc(gmapTo(pickedName(day, nx) || place(nx), (nx.go && nx.go.m) || "walk"))}" target="_blank" rel="noopener noreferrer">${icon("nav")}<span>가는 길</span></a>` : "";
    if (!bar) {
      bar = document.createElement("aside");
      bar.className = "now-bar";
      bar.setAttribute("aria-label", "지금 일정");
      document.body.insertBefore(bar, app);
      document.body.classList.add("has-now");
    }
    const html = `<div class="now-in"><a class="now-main" href="${href}"><span class="pulse" aria-hidden="true"></span><span class="now-t">${text}</span><small>DAY ${idx + 1} · ${String(Math.floor(st.now.min / 60)).padStart(2, "0")}:${String(st.now.min % 60).padStart(2, "0")} 일본</small></a>${go}</div>`;
    if (bar.dataset.html !== html) { // 1분마다 다시 그려도 초점이 날아가지 않게
      const had = bar.contains(document.activeElement) && document.activeElement.className;
      bar.innerHTML = bar.dataset.html = html;
      const back = had && bar.querySelector("." + had);
      if (back) back.focus({ preventScroll: true });
    }
    fitBar(bar);
  }
  function fitBar(bar) {
    const root = document.documentElement, nav = document.querySelector(".daynav");
    root.style.setProperty("--nowh", bar.offsetHeight + "px");
    root.classList.toggle("tallbar", bar.offsetHeight + (nav ? nav.offsetHeight : 0) > innerHeight * 0.32);
  }

  // ---------- 그리기와 이벤트
  function render() {
    app.innerHTML = cover() + glance() + daynav() + `<div id="dayList">${IT.days.map(dayHtml).join("")}</div>` + prep();
    if (window.PlanPhotos) window.PlanPhotos.init(document.getElementById("photoViewer"));
    window.MZ_LIVE = true; // pwa.js: 이 화면은 스스로 고쳐 그리니 30분 뒤 새로 열지 않는다
    tick();
    setTimeout(() => { tick(); setInterval(() => { if (!document.hidden) refreshMeals(); tick(); }, 60e3); }, 60e3 - (Date.now() % 60e3) + 50);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { refreshMeals(); tick(); } });
    // 날짜 탭: 보고 있는 날 표시
    const navs = new Map([...document.querySelectorAll("[data-nav]")].map((a) => [a.dataset.nav, a]));
    const seen = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      const k = e.target.id === "prep" ? "prep" : e.target.id.slice(4);
      navs.forEach((a, key) => a.setAttribute("aria-current", String(key === k)));
      const a = navs.get(k);
      if (a && a.scrollIntoView && a.parentElement.scrollWidth > a.parentElement.clientWidth) a.parentElement.scrollTo({ left: a.offsetLeft - 16, behavior: "smooth" });
    }), { rootMargin: "-45% 0px -50% 0px" });
    document.querySelectorAll(".day, #prep").forEach((el) => seen.observe(el));
    // 지도는 화면 가까이 왔을 때 만든다
    const near = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) nearCards.add(e.target.dataset.map); else nearCards.delete(e.target.dataset.map);
      if (!e.isIntersecting) return;
      const day = IT.days.find((d) => d.d === e.target.dataset.map);
      if (day && !maps.has(day.d)) initMap(day);
    }), { rootMargin: "400px 0px" });
    document.querySelectorAll(".mapcard").forEach((el) => near.observe(el));
    // 맛집 DB(약 2MB)는 표지 사진을 다 받은 뒤에
    if (document.readyState === "complete") loadRestaurants(); else window.addEventListener("load", loadRestaurants, { once: true });
    loadWx();
    // 처음 보여 줄 자리: 지도에서 뒤로 왔으면 보던 자리 > 주소의 #일정 > 여행 중이면 지금 일정
    const st = nowState(), nav = (performance.getEntriesByType("navigation")[0] || {}).type;
    let seat = null;
    try { seat = nav === "back_forward" || nav === "reload" ? JSON.parse(sessionStorage.getItem(SEAT)) : null; } catch (e) { /* */ }
    const hashEl = document.getElementById(T.hashText());
    const home = st.day && (st.cur >= 0 || st.next >= 0 ? stopId(st.day, st.cur >= 0 ? st.cur : st.next) : stopId(st.day, st.day.stops.length - 1));
    const el = hashEl || (!location.hash && home && (st.cur < 0 && st.next >= 0 ? topOf(st.day, st.next) : document.getElementById(home)));
    const go = seat && document.getElementById(seat.id) ? () => toAnchor(seat) : el ? () => el.scrollIntoView({ block: "start", behavior: "instant" }) : null;
    // 맛집 카드가 채워지면 아래가 밀린다. 그사이 손대지 않았으면 한 번 더 맞춘다.
    if (go) {
      let touched = false;
      ["wheel", "touchstart", "keydown", "pointerdown"].forEach((t) => window.addEventListener(t, () => { touched = true; }, { once: true, passive: true }));
      requestAnimationFrame(go);
      settle = () => { if (!touched) requestAnimationFrame(go); };
    }
    window.addEventListener("pagehide", () => { try { sessionStorage.setItem(SEAT, JSON.stringify(anchorNow())); } catch (e) { /* */ } });
    // 뒤로 가기로 되살아난 화면이거나 다른 탭에서 바꿨으면 고른 가게·체크를 다시 그린다
    const again = () => {
      refreshMeals(); tick();
      const saved = ls.get(CHECK_LS, {});
      const boxes = [...document.querySelectorAll("#prep input[data-check]")];
      boxes.forEach((b) => { if (b.dataset.check in saved) b.checked = !!saved[b.dataset.check]; b.closest("li").classList.toggle("done", b.checked); });
      document.getElementById("prepN").textContent = `${boxes.filter((b) => b.checked).length}/${CHECKS.length}`;
      syncTodo();
    };
    window.addEventListener("pageshow", (e) => { if (e.persisted) again(); });
    window.addEventListener("storage", again);
  }

  document.addEventListener("click", (e) => {
    const area = e.target.closest("[data-area]");
    if (area) {
      const card = area.closest(".mapcard");
      fitArea(IT.days.find((d) => d.d === card.dataset.map), area.dataset.area);
      const row = area.parentElement; row.scrollTo({ left: area.offsetLeft - row.offsetLeft - (row.clientWidth - area.offsetWidth) / 2, behavior: CALM ? "auto" : "smooth" });
      return;
    }
    if (e.target.closest("[data-boat13]")) { // 13시 배를 먼저 탔으면 배 → 점심 순서(순서는 data/itinerary.js 끝에서 바꾼다)
      ls.set("matzip:boat13", ls.get("matzip:boat13", 0) === 1 ? 0 : 1); location.reload(); return;
    }
    if (e.target.closest("#tripSave")) { saveOffline(); return; }
    const loc = e.target.closest("[data-locate]");
    if (loc) { locate(loc.closest(".mapcard")); return; }
    const taxi = e.target.closest("[data-taxi]");
    if (taxi) { taxiCard(taxi.dataset.taxi); return; }
    const say = e.target.closest("[data-say]");
    if (say) { sayCard(say.dataset.say); return; }
    const big = e.target.closest("[data-big]");
    if (big) {
      const card = big.closest(".mapcard");
      if (card.classList.contains("is-big")) closeBig(); else openBig(card);
      return;
    }
    const link = e.target.closest('a[href^="#s-"]');
    if (link) {
      e.preventDefault();
      const [, d, i] = link.getAttribute("href").match(/^#s-(\d{4}-\d{2}-\d{2})-(\d+)$/) || [];
      const day = IT.days.find((x) => x.d === d);
      if (day) goStop(day, +i);
    }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && bigCard) closeBig(); });
  // 사진을 못 받았으면(저장하지 않았는데 신호가 끊김) 깨진 그림 대신: 식당 사진은 빈 칸, 일정 사진은 칸을 접는다
  document.addEventListener("error", (e) => {
    const im = e.target;
    if (!im || im.tagName !== "IMG" || !im.closest("#app")) return;
    if (im.classList.contains("th")) { const sp = document.createElement("span"); sp.className = "th emo"; sp.setAttribute("aria-hidden", "true"); sp.textContent = im.dataset.e || "🍽"; im.replaceWith(sp); return; }
    if (im.parentElement.classList.contains("day-hero")) { // 하루 머리 사진: 앱 파일로 저장된 작은 사본으로, 그것도 없으면 어두운 바탕만
      if (!im.dataset.small) { im.dataset.small = "1"; im.src = im.getAttribute("src").replace(/plan-photos\/([^/]+)$/, "plan-photos/s/$1"); } else im.hidden = true;
      return;
    }
    const shot = im.closest("[data-shot]"), box = im.closest(".ph");
    if (!shot || !box) return;
    shot.hidden = true;
    if (box === shot || ![...box.querySelectorAll("[data-shot]")].some((x) => !x.hidden)) box.hidden = true;
  }, true);
  window.addEventListener("resize", () => { const b = document.querySelector(".now-bar"); if (b) fitBar(b); });
  window.addEventListener("popstate", () => {
    const was = !!bigCard;
    if (bigCard) closeBig(true);
    const then = afterClose;
    afterClose = null;
    // 핀을 눌러 닫았으면 그 일정으로, 그냥 닫았으면 연 자리로
    if (then) requestAnimationFrame(then);
    else if (was) requestAnimationFrame(() => window.scrollTo(0, bigY));
    if ("scrollRestoration" in history) setTimeout(() => { history.scrollRestoration = "auto"; }, 0);
  });
  document.addEventListener("change", (e) => {
    const k = e.target.dataset && e.target.dataset.check;
    if (k == null) return;
    const saved = ls.get(CHECK_LS, {});
    saved[k] = e.target.checked;
    if (!ls.set(CHECK_LS, saved)) { e.target.checked = !e.target.checked; toast("저장하지 못했어요. 폰 저장 공간을 확인해 주세요"); return; }
    e.target.closest("li").classList.toggle("done", e.target.checked);
    const n = document.querySelectorAll("#prep input:checked").length;
    document.getElementById("prepN").textContent = `${n}/${CHECKS.length}`;
    syncTodo();
    toast(e.target.checked ? "체크했어요" : "체크를 풀었어요");
  });

  render();
  window.TripPage = { nowState, located, pinGroups, stopEnd, wxUrl, wxParse, place, tripPhotos };
})();
