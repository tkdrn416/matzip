/* 상세계획 — data/trip_plan.js(기본 일정) + our_hotels.js(숙소·추천) + 맛집지도에 저장한 내 동선·찜(localStorage) */
(function () {
  "use strict";
  const P = window.MATZIP_TRIP_PLAN;
  const HOTELS = window.MATZIP_OUR_HOTELS || [];
  const HB = Object.fromEntries(HOTELS.map((h) => [h.id, h]));
  const D = window.MATZIP || { restaurants: [], categories: [], regions: {} };
  const BY = new Map(D.restaurants.map((r) => [r.id, r]));
  (window.MATZIP_OUR_EXTRAS || []).forEach((x) => BY.set(x.id, { ...x, extra: true }));
  const CAT = Object.fromEntries((D.categories || []).map((c) => [c.name, c]));
  const { esc, dLabel, dayStatus } = window.TripLib;
  const $ = (id) => document.getElementById(id);
  const ls = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 개인정보 보호 모드 */ } },
  };
  const MEMO = "matzip:plan-memo", CHECK = "matzip:plan-check";
  const jst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const first = P.days[0].d, last = P.days[P.days.length - 1].d;

  const trip = ls.get("matzip:trip", { days: [] });
  const fav = new Set(ls.get("matzip:fav", []));
  const memo = ls.get(MEMO, {});
  const checks = new Set(ls.get(CHECK, []));

  // 호텔근처 추천 가게 중 그날 쉬는 곳 / 연말 확인 필요한 곳
  function closedPicks(hid, ds) {
    const h = HB[hid]; if (!h) return { x: [], w: [] };
    const x = [], w = [];
    // 체크아웃 날엔 아침에만 그 동네에 있으니 아침·라멘·카페만 본다
    const secs = ds === h.co ? h.sections.filter((s) => ["morning", "ramen", "cafe"].includes(s.k)) : h.sections;
    secs.forEach((s) => s.items.forEach((it) => {
      const r = BY.get(it.id); if (!r || r.extra) return;
      const st = dayStatus(r, ds);
      if (st.s === "x") x.push(r); else if (st.s === "w") w.push(r);
    }));
    return { x, w };
  }
  const nameLink = (r) => `<a href="./#${encodeURIComponent(r.id)}">${esc(r.name_ko)}</a>`;

  function dayCard(day, idx) {
    const tdays = (trip.days || []).filter((t) => t.date === day.d);
    const stops = tdays.flatMap((t) => t.stops || []);
    const hotels = [...new Set([day.city, ...day.items.map((it) => it.near).filter(Boolean)])];
    const cl = hotels.map((hid) => ({ hid, ...closedPicks(hid, day.d) })).filter((c) => c.x.length || c.w.length);
    const today = day.d === jst;
    const sleep = day.sleep ? HB[day.sleep] : null;
    return `<section class="day${today ? " today" : ""}" id="d-${day.d}">
      <div class="day-h"><span class="day-n">${idx + 1}일차</span><div><b>${dLabel(day.d)}${today ? ' <span class="tbadge">오늘</span>' : ""}</b><span>${esc(day.title)}</span></div></div>
      <p class="sleep">${sleep ? `🛏 이날 밤: <a href="near.html#${sleep.id}">${esc(sleep.name)}</a>` : "✈️ 귀국일"}</p>
      <ol class="tl">${day.items.map((it) => `<li><span class="ti">${it.i}</span><div>${it.t ? `<b class="tt">${esc(it.t)}</b> ` : ""}${it.h}${it.near ? ` <a class="more" href="near.html#${it.near}">📖 ${esc(HB[it.near] ? HB[it.near].city : "")} 호텔 근처 추천 →</a>` : ""}</div></li>`).join("")}</ol>
      ${cl.map((c) => `<div class="closed"><b>🚫 이날 쉬는 ${esc(HB[c.hid].city)} 호텔 근처 추천집</b> ${c.x.length ? c.x.map(nameLink).join(" · ") : "없음"}${c.w.length ? `<br><b>⚠ 연말 휴무 가능</b> ${c.w.map(nameLink).join(" · ")}` : ""}</div>`).join("")}
      <div class="mine">
        <b>📌 내 동선</b>${stops.length ? `<ol class="stops">${stops.map((s) => `<li>${esc(s.n)}</li>`).join("")}</ol>` : '<span class="empty"> 아직 이 날짜에 넣은 갈 곳이 없어요</span>'}
        <div class="btns"><a class="btn" href="./#plan-trip=${day.d}">✏️ 갈 곳 ${stops.length ? "편집" : "넣기"}</a><a class="btn book" href="./#plan-go=${day.d}">🗺 지도에서 ${stops.length ? "이 동선" : "이날 호텔"} 근처 맛집</a></div>
      </div>
      <details class="memo"${memo[day.d] ? " open" : ""}><summary>📝 메모${memo[day.d] ? "" : " 쓰기"}</summary><textarea data-memo="${day.d}" rows="3" placeholder="예약 시간, 일행 의견, 꼭 살 것…">${esc(memo[day.d] || "")}</textarea></details>
    </section>`;
  }

  function favBlock() {
    const list = [...fav].map((id) => BY.get(id)).filter(Boolean);
    if (!list.length) return `<section class="sec"><h2>♥ 찜한 가게</h2><p class="ssub">맛집 지도·호텔 근처 페이지에서 ♡ 를 누르면 여기에 모여요.</p></section>`;
    const regs = D.regions || {};
    const groups = {};
    list.forEach((r) => { (groups[r.region] = groups[r.region] || []).push(r); });
    return `<section class="sec"><h2>♥ 찜한 가게 <small>(${list.length}곳)</small></h2>
      ${Object.entries(groups).map(([k, rs]) => `<h3 class="fh">${esc((regs[k] || {}).ko || k)} ${rs.length}</h3><ol class="rest">${rs.sort((a, b) => (b.tabelog_score || 0) - (a.tabelog_score || 0)).map((r) => `<li><a href="./#${encodeURIComponent(r.id)}"><span class="re">${esc((CAT[r.category] || {}).emoji || "📍")}</span><span class="rn"><b>${esc(r.name_ko)}</b><small>${esc(r.area || "")} · ${esc(r.category)}${r.tabelog_score ? " · 🍽 " + r.tabelog_score.toFixed(2) : ""}</small></span><span class="rd">${P.days.filter((d) => d.city === r.region || d.sleep === r.region).map((d) => { const st = dayStatus(r, d.d); return `<i class="dd ${st.s}" title="${dLabel(d.d)} ${esc(st.t)}">${+d.d.slice(8)}</i>`; }).join("")}</span></a></li>`).join("")}</ol>`).join("")}
      <p class="ssub">숫자 칸 = 그 도시에 있는 날의 영업 여부 (초록 영업 / 회색 휴무 / 노랑 확인)</p></section>`;
  }

  function render() {
    $("sub").innerHTML = `${esc(P.title)} · ${dLabel(first)} ~ ${dLabel(last)}`;
    $("strip").innerHTML = P.days.map((d, i) => `<a href="#d-${d.d}" class="${d.d === jst ? "on" : ""}"><b>${+d.d.slice(5, 7)}/${+d.d.slice(8)}</b><span>${i + 1}일차</span><small>${esc(d.city === "kyoto" ? (d.sleep === "osaka" ? "교토→오사카" : "교토") : d.sleep ? "오사카" : "귀국")}</small></a>`).join("");
    const extraDays = (trip.days || []).filter((t) => (t.stops || []).length && (!t.date || t.date < first || t.date > last));
    $("main").innerHTML = `
      <section class="hotels2">${HOTELS.map((h) => `<a class="h2" href="near.html#${h.id}"><span>🏨 ${esc(h.city)} · ${esc(h.when)}</span><b>${esc(h.name)}</b><small>${esc(h.access)}</small><em>근처 맛집·카페 →</em></a>`).join("")}</section>
      <div class="warn">⚠️ <b>연말 주의</b>: 12/29~31은 쉬거나 일찍 닫는 가게가 많아요. 날짜별 카드에 우리가 고른 호텔 근처 추천집 중 <b>그날 쉬는 곳</b>을 자동으로 표시했어요. 그래도 가기 전 인스타·타베로그 공지 확인!</div>
      ${P.days.map(dayCard).join("")}
      ${extraDays.length ? `<section class="sec"><h2>📌 날짜 안 정한 내 동선</h2>${extraDays.map((t) => `<p class="ssub">${esc((t.stops || []).map((s) => s.n).join(" → "))}</p>`).join("")}<div class="btns"><a class="btn" href="./#plan-trip">✏️ 맛집지도에서 날짜 정하기</a></div></section>` : ""}
      ${favBlock()}
      <section class="sec"><h2>🚃 이동 요약</h2><table class="moves">${P.moves.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join("")}</table></section>
      <section class="sec"><h2>✅ 출발 전 체크</h2><ul class="checks">${P.checks.map((c, i) => `<li><label><input type="checkbox" data-check="${i}" ${checks.has(i) ? "checked" : ""}> ${esc(c)}</label></li>`).join("")}</ul></section>
      <p class="ssub" style="margin:16px 14px 0">숙소를 어떻게 골랐는지(권역 추천·가격 비교)는 <a href="hotels.html">숙소 비교 페이지</a>에 남겨 뒀어요.</p>`;
  }

  function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 1800); }
  let mT;
  document.addEventListener("input", (e) => {
    const k = e.target.dataset && e.target.dataset.memo;
    if (!k) return;
    memo[k] = e.target.value; if (!memo[k]) delete memo[k];
    clearTimeout(mT); mT = setTimeout(() => { ls.set(MEMO, memo); toast("메모 저장됨 (이 기기)"); }, 600);
  });
  document.addEventListener("change", (e) => {
    const k = e.target.dataset && e.target.dataset.check;
    if (k == null) return;
    e.target.checked ? checks.add(+k) : checks.delete(+k); ls.set(CHECK, [...checks]);
  });

  render();
  // 날짜 탭: 지금 보고 있는 날짜 표시
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => { if (e.isIntersecting) document.querySelectorAll("#strip a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id)); });
    }, { rootMargin: "-90px 0px -60% 0px" });
    document.querySelectorAll(".day").forEach((el) => io.observe(el));
  }
  // 여행 중이면 오늘 카드로
  if (!location.hash && jst >= first && jst <= last) setTimeout(() => { const el = $("d-" + jst); if (el) el.scrollIntoView({ block: "start" }); }, 50);
})();
