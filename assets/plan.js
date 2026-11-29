/* 상세계획 — 앱 스타일: [일정 · 찜 · 준비] 탭, 일정은 하루씩(날짜 칩·옆으로 넘기기)
   데이터: data/trip_plan.js(기본 일정) + our_hotels.js(숙소·추천) + 맛집 지도에 저장한 내 동선·찜(localStorage) */
(function () {
  "use strict";
  const P = window.MATZIP_TRIP_PLAN;
  const HOTELS = window.MATZIP_OUR_HOTELS || [];
  const HB = Object.fromEntries(HOTELS.map((h) => [h.id, h]));
  const D = window.MATZIP || { restaurants: [], categories: [], regions: {} };
  const BY = new Map(D.restaurants.map((r) => [r.id, r]));
  (window.MATZIP_OUR_EXTRAS || []).forEach((x) => BY.set(x.id, { ...x, extra: true }));
  const CAT = Object.fromEntries((D.categories || []).map((c) => [c.name, c]));
  const { esc, md, dLabel, dayStatus } = window.TripLib;
  const $ = (id) => document.getElementById(id);
  const ls = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 개인정보 보호 모드 */ } },
  };
  const MEMO = "matzip:plan-memo", CHECK = "matzip:plan-check";
  const jst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const first = P.days[0].d, last = P.days[P.days.length - 1].d;
  const WK = "일월화수목금토";

  const trip = ls.get("matzip:trip", { days: [] });
  let fav = new Set(ls.get("matzip:fav", []));
  const memo = ls.get(MEMO, {});
  const checks = new Set(ls.get(CHECK, []));
  const S = { tab: "day", day: P.days.some((d) => d.d === jst) ? jst : first };

  // 호텔 근처 추천 가게 중 그날 쉬는 곳 / 연말 확인 필요한 곳 (체크아웃 날엔 아침·라멘·카페만)
  function closedPicks(hid, ds) {
    const h = HB[hid]; if (!h) return { x: [], w: [] };
    const x = [], w = [];
    const secs = ds === h.co ? h.sections.filter((s) => ["morning", "ramen", "cafe"].includes(s.k)) : h.sections;
    secs.forEach((s) => s.items.forEach((it) => {
      const r = BY.get(it.id); if (!r || r.extra) return;
      const st = dayStatus(r, ds);
      if (st.s === "x") x.push(r); else if (st.s === "w") w.push(r);
    }));
    return { x, w };
  }
  const pickLink = (hid, r) => `<a href="near.html#${hid}/${encodeURIComponent(r.id)}">${esc(r.name_ko)}</a>`;
  const cityOf = (day) => (day.city === "kyoto" && day.sleep === "osaka" ? "move" : day.city);
  const cityKo = (day) => (cityOf(day) === "move" ? "교토 → 오사카" : day.sleep ? (HB[day.city] || {}).city : "귀국");

  // ---------- 바
  function renderBar() {
    const nf = [...fav].filter((id) => BY.has(id)).length;
    $("tabs").innerHTML = [["day", "일정"], ["fav", `찜${nf ? " " + nf : ""}`], ["prep", "준비"]].map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${S.tab === k}">${esc(t)}</button>`).join("");
    $("dayRow").hidden = S.tab !== "day";
    $("dpills").innerHTML = P.days.map((d, i) => { const x = md(d.d); return `<button type="button" class="dpill${d.d === jst ? " today" : ""}" role="tab" data-day="${d.d}" aria-selected="${S.day === d.d}"><span>${i + 1}일차</span><b>${x.m}/${x.d}</b><span>${WK[x.w]} · ${esc(cityKo(d))}</span></button>`; }).join("");
    $("sub").textContent = `${P.title} · ${dLabel(first)} ~ ${dLabel(last)}`;
    const on = $("dpills").querySelector('[aria-selected="true"]');
    if (on) on.scrollIntoView({ inline: "center", block: "nearest" });
  }

  // ---------- 일정: 하루
  function renderDay() {
    const idx = P.days.findIndex((d) => d.d === S.day), day = P.days[idx];
    const tdays = (trip.days || []).filter((t) => t.date === day.d);
    const stops = tdays.flatMap((t) => t.stops || []);
    const hotels = [...new Set([day.city, ...day.items.map((it) => it.near).filter(Boolean)])];
    const cl = hotels.map((hid) => ({ hid, ...closedPicks(hid, day.d) })).filter((c) => c.x.length || c.w.length);
    const sleep = day.sleep ? HB[day.sleep] : null;
    const prev = P.days[idx - 1], next = P.days[idx + 1];
    $("main").innerHTML = `
      <section class="dayhero ${cityOf(day)}">
        <div class="k">${idx + 1}일차 · ${dLabel(day.d)}${day.d === jst ? " · 오늘" : ""}</div>
        <h2>${esc(day.title)}</h2>
        ${sleep ? `<a class="sl" href="near.html#${sleep.id}">🛏 ${esc(sleep.short)} · 근처 맛집 ›</a>` : '<span class="sl">✈️ 귀국일</span>'}
      </section>
      <div class="sec-h"><h2>타임라인</h2></div>
      <ol class="tl card">${day.items.map((it) => `<li><span class="ti">${it.i}</span><div class="tc">${it.t ? `<span class="tt">${esc(it.t)}</span>` : ""}${it.h}${it.near ? `<br><a class="go" href="near.html#${it.near}">📖 ${esc(HB[it.near] ? HB[it.near].city : "")} 호텔 근처 추천 보기 ›</a>` : ""}</div></li>`).join("")}</ol>
      ${cl.length ? `<div class="sec-h"><h2>이날 쉬는 추천집</h2><small>호텔 근처 페이지 기준</small></div>` + cl.map((c) => `<div class="alert ${c.x.length ? "closed" : "warn"}" style="margin-bottom:8px">${c.x.length ? `🚫 <b>${esc(HB[c.hid].city)} 휴무</b> ${c.x.map((r) => pickLink(c.hid, r)).join(" · ")}` : ""}${c.x.length && c.w.length ? "<br>" : ""}${c.w.length ? `⚠️ <b>연말 휴무 가능</b> ${c.w.map((r) => pickLink(c.hid, r)).join(" · ")}` : ""}</div>`).join("") : ""}
      <div class="sec-h"><h2>내 동선</h2><small>맛집 지도의 🧳 내 동선</small></div>
      <div class="card pad">
        ${stops.length ? `<ol class="stops">${stops.map((s) => `<li>${esc(s.n)}</li>`).join("")}</ol>` : '<div style="color:var(--muted);font-size:14px">아직 이 날짜에 넣은 갈 곳이 없어요. 관광지를 넣으면 그 길 근처 맛집을 모아 볼 수 있어요.</div>'}
        <div class="btnrow"><a class="btn sec sm" href="./#plan-trip=${day.d}">✏️ ${stops.length ? "편집" : "갈 곳 넣기"}</a><a class="btn pri sm" href="./#plan-go=${day.d}">🗺 ${stops.length ? "동선" : "호텔"} 근처 맛집</a></div>
      </div>
      <div class="sec-h"><h2>메모</h2><small>이 기기에 저장</small></div>
      <div class="card pad" style="padding-top:6px"><textarea class="memo" data-memo="${day.d}" placeholder="예약 시간, 일행 의견, 꼭 살 것…">${esc(memo[day.d] || "")}</textarea></div>
      <div class="pager">
        <button type="button" data-day="${prev ? prev.d : ""}" ${prev ? "" : "disabled"}>‹ ${prev ? `${idx}일차 ${md(prev.d).m}/${md(prev.d).d}` : "처음"}</button>
        <button type="button" data-day="${next ? next.d : ""}" ${next ? "" : "disabled"}>${next ? `${idx + 2}일차 ${md(next.d).m}/${md(next.d).d}` : "마지막"} ›</button>
      </div>`;
  }

  // ---------- 찜
  function renderFav() {
    const list = [...fav].map((id) => BY.get(id)).filter(Boolean);
    if (!list.length) { $("main").innerHTML = `<div class="empty card" style="margin-top:10px">아직 찜한 가게가 없어요.<br>맛집 지도나 호텔 근처에서 ♡ 를 누르면 여기에 모여요.<div class="btnrow"><a class="btn sec sm" href="near.html">호텔 근처 보기</a><a class="btn sec sm" href="./">맛집 지도</a></div></div>`; return; }
    const regs = D.regions || {}, groups = {};
    list.forEach((r) => { (groups[r.region] = groups[r.region] || []).push(r); });
    const ourHotel = (r) => HOTELS.find((h) => h.region === r.region && h.sections.some((s) => s.items.some((it) => it.id === r.id)));
    $("main").innerHTML = Object.entries(groups).map(([k, rs]) => {
      const days = P.days.filter((d) => d.city === k || d.sleep === k);
      return `<div class="sec-h"><h2>${esc((regs[k] || {}).ko || k)}</h2><small>${rs.length}곳${days.length ? " · 칸 = 우리 날짜 영업" : ""}</small></div>
      <ul class="list card">${rs.sort((a, b) => (b.tabelog_score || 0) - (a.tabelog_score || 0)).map((r) => {
        const oh = ourHotel(r);
        const href = oh ? `near.html#${oh.id}/${encodeURIComponent(r.id)}` : `./#${encodeURIComponent(r.id)}`;
        return `<li><a class="row compact" href="${href}"><span class="av">${esc((CAT[r.category] || {}).emoji || "📍")}</span>
          <span class="rb"><span class="rt"><b>${esc(r.name_ko)}</b></span><span class="rm">${esc(r.area || "")} · ${esc(r.category)}${r.tabelog_score ? " · 🍽 " + r.tabelog_score.toFixed(2) : ""}</span></span>
          <span class="dds">${days.map((d) => { const st = dayStatus(r, d.d); return `<i class="dd ${st.s}" title="${dLabel(d.d)} ${esc(st.t)}">${md(d.d).d}</i>`; }).join("")}</span></a></li>`;
      }).join("")}</ul>`;
    }).join("") + '<p class="note-s">초록 = 영업 · 회색 줄 = 휴무 · 노랑 = 확인 필요. 누르면 호텔 근처(우리 추천 가게) 또는 맛집 지도에서 열려요.</p>';
  }

  // ---------- 준비
  function renderPrep() {
    const extraDays = (trip.days || []).filter((t) => (t.stops || []).length && (!t.date || t.date < first || t.date > last));
    $("main").innerHTML = `
      <div class="alert warn" style="margin-top:10px">⚠️ <b>연말 주의</b> — 12/29~31은 쉬거나 일찍 닫는 가게가 많아요. 일정 탭의 날짜마다 우리 추천집 중 <b>그날 쉬는 곳</b>을 자동으로 보여 줘요. 그래도 가기 전 인스타·타베로그 공지 확인!</div>
      <div class="sec-h"><h2>우리 숙소</h2></div>
      <div class="hrow">${HOTELS.map((h) => `<a class="hc ${h.id}" href="near.html#${h.id}"><span>${esc(h.city)} · ${esc(h.when)}</span><b>${esc(h.name)}</b><em>근처 맛집·카페 ›</em></a>`).join("")}</div>
      <div class="sec-h"><h2>출발 전 체크</h2><small>${checks.size}/${P.checks.length}</small></div>
      <ul class="list card ck">${P.checks.map((c, i) => `<li class="${checks.has(i) ? "done" : ""}"><label><input type="checkbox" data-check="${i}" ${checks.has(i) ? "checked" : ""}><span>${esc(c)}</span></label></li>`).join("")}</ul>
      <div class="sec-h"><h2>이동 요약</h2></div>
      <ul class="list card mv">${P.moves.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join("")}</ul>
      ${extraDays.length ? `<div class="sec-h"><h2>날짜 안 정한 내 동선</h2></div><div class="card pad">${extraDays.map((t) => `<div style="font-size:14px;line-height:1.6">${esc((t.stops || []).map((s) => s.n).join(" → "))}</div>`).join("")}<div class="btnrow"><a class="btn sec sm" href="./#plan-trip">✏️ 맛집 지도에서 날짜 정하기</a></div></div>` : ""}
      <p class="note-s">숙소를 어떻게 골랐는지(권역 추천·가격 비교)는 <a href="hotels.html">숙소 비교 기록</a>에 남겨 뒀어요.</p>`;
  }

  function render(scrollTop) {
    renderBar();
    ({ day: renderDay, fav: renderFav, prep: renderPrep })[S.tab]();
    history.replaceState(null, "", S.tab === "day" ? "#d=" + S.day : "#" + S.tab);
    if (scrollTop) window.scrollTo({ top: Math.min(window.scrollY, document.querySelector(".lt").offsetHeight) });
  }

  function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 1600); }
  document.addEventListener("click", (e) => {
    const tb = e.target.closest("[data-tab]"); if (tb) { S.tab = tb.dataset.tab; if (S.tab === "fav") fav = new Set(ls.get("matzip:fav", [])); render(true); return; }
    const dy = e.target.closest("[data-day]"); if (dy && dy.dataset.day) { S.day = dy.dataset.day; render(true); }
  });
  let mT;
  document.addEventListener("input", (e) => {
    const k = e.target.dataset && e.target.dataset.memo;
    if (!k) return;
    memo[k] = e.target.value; if (!memo[k]) delete memo[k];
    clearTimeout(mT); mT = setTimeout(() => { ls.set(MEMO, memo); toast("메모 저장됨"); }, 600);
  });
  document.addEventListener("change", (e) => {
    const k = e.target.dataset && e.target.dataset.check;
    if (k == null) return;
    e.target.checked ? checks.add(+k) : checks.delete(+k); ls.set(CHECK, [...checks]);
    e.target.closest("li").classList.toggle("done", e.target.checked);
    if (S.tab === "prep") renderPrep();
  });
  // 일정: 옆으로 넘겨 날짜 이동
  (() => {
    let x0 = null, y0 = null;
    $("main").addEventListener("touchstart", (e) => { if (S.tab !== "day" || e.target.closest("textarea, .dpills")) return; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    $("main").addEventListener("touchend", (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const i = P.days.findIndex((d) => d.d === S.day), n = P.days[i + (dx < 0 ? 1 : -1)];
      if (n) { S.day = n.d; render(true); }
    }, { passive: true });
  })();
  window.addEventListener("scroll", () => $("bar").classList.toggle("scrolled", window.scrollY > 40), { passive: true });

  // 시작: #d=2026-12-29 / #fav / #prep (예전 링크 #d-2026-12-29 도)
  const h = location.hash.slice(1), m = h.match(/^d[=-](\d{4}-\d{2}-\d{2})$/);
  if (m && P.days.some((d) => d.d === m[1])) S.day = m[1];
  else if (h === "fav" || h === "prep") S.tab = h;
  render();
})();
