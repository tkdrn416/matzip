(function () {
  "use strict";
  const { esc, dLabel, icon } = window.TripLib;
  const { PlanPhotos } = window;
  const { timetable, clock, lengthText, courseVariant, canAdjust, airportAdvice } = window.CourseTime;
  const courses = window.MATZIP_COURSES;

  function directions(link, label) {
    if (!link) return "";
    const {points, mode} = link;
    const p = new URLSearchParams({api:"1", travelmode:mode, origin:points[0], destination:points.at(-1)});
    if (points.length > 2) p.set("waypoints",points.slice(1,-1).join("|"));
    return `<a class="course-directions" href="https://www.google.com/maps/dir/?${esc(p)}" target="_blank" rel="noopener noreferrer">
      ${icon(mode === "walking" ? "walk" : "train")}${esc(label || link.label)} ↗</a>`;
  }
  function leg(data, label) {
    return data ? `<div class="course-train"><span>${esc(data.text)}</span>${directions(data.link,label)}</div>` : "";
  }

  function timeSummary(t) {
    if (!t) return "";
    const items = [["관광·체험",t.visits],["식사",t.meals],["짐 보관·수령",t.luggage],["이동·여유",t.travel],["지연",t.delay]];
    return `<div class="course-timebox">
      <button type="button" data-timeline aria-controls="courseTimeline">
        <b>${icon("clock")} ${clock(t.start)} ~ ${clock(t.end)}</b><span>시간표 보기 ↓</span>
      </button>
      <dl>${items.filter(([,n])=>n).map(([label,n])=>`<div><dt>${label}</dt><dd>${lengthText(n)}</dd></div>`).join("")}</dl>
    </div>`;
  }

  function airportPanel(flight) {
    return `<div class="course-airport">
      <div><label>국제선 출발 시각<input type="time" id="flightTime" value="${esc(flight.time)}"></label>
      <label>터미널<select id="flightTerminal"><option value="2">2터미널 / 미정</option>
        <option value="1" ${flight.terminal === "1" ? "selected" : ""}>1터미널</option></select></label></div>
      <output id="flightAdvice" for="flightTime flightTerminal">${airportAdvice(flight.time,flight.terminal)}</output>
      <small>터미널 도착 여유 3시간 + 도보·열차·대기 90분. 2터미널과 미정은 셔틀 30분을 더 잡아요. 연말 운행표를 확인하세요.</small>
    </div>`;
  }

  function adjustPanel(day,t) {
    if (!canAdjust(day)) return "";
    return `<div class="course-adjust">
      <label>일정이 밀렸다면 <select id="adjustFrom" aria-label="늦게 도착하는 지점">
        ${day.stops.map((s,i)=>`<option value="${i}" ${i===t.from ? "selected" : ""}>${s.time} · ${esc(s.name)}부터</option>`).join("")}
      </select></label>
      <div role="group" aria-label="도착 지연">${[0,30,60,90].map(n=>`<button type="button" data-delay="${n}" aria-pressed="${t.delay===n}">${n ? "+"+n+"분" : "정시"}</button>`).join("")}</div>
      <div role="status">${t.delay ? `<b>숙소 복귀 ${clock(t.end)} · ${t.end===t.originalEnd ? "예정대로" : t.end-t.originalEnd+"분 늦게"}</b>
        <p>${t.changes.length ? t.changes.map(esc).join(" · ") : "줄일 수 있는 방문지가 없어 남은 시각을 뒤로 옮겼어요."}</p>
        ${t.warnings.map(w=>`<strong>${esc(w)}</strong>`).join("")}` : "이동과 식사 시간은 유지하고 남은 체류 시간을 조정해요."}</div>
    </div>`;
  }

  function timeline(day,t) {
    return `<h4 id="courseTimeline" tabindex="-1">시간대별 동선</h4>
      ${adjustPanel(day,t)}
      ${leg(day.outbound,"가는 길")}
      <ol class="course-stops">${(t?.stops || day.stops).map((s,i) => {
        const skip = !!t && !s.mins;
        const gap = i < day.stops.length-1 ? "이동·여유" : day.airport ? "출발 전 여유" : "숙소 복귀";
        return `<li class="${skip ? "is-skipped" : s.meal ? "is-meal" : ""}">
          <span aria-hidden="true">${i+1}</span><div>
          ${t?.delay && t.from === i ? `<div class="stop-delay">여기서 ${t.delay}분 지연 · 원래 ${day.stops[i].time}</div>` : ""}
          <div class="stop-time">${s.time}${s.finish && !skip ? "~"+s.finish : ""} ${s.mins ? `<small>${lengthText(s.mins)}</small>` : ""}
            ${skip ? "<em>생략</em>" : s.original > s.mins ? "<em>단축</em>" : s.min===0 ? "<em>늦으면 생략</em>" : ""}
          </div>
          <h4>${esc(s.name)}</h4>
          ${skip ? "" : `<p>${esc(s.text)}</p>`}
          ${directions(s.train)}${directions(skip ? s.bypass : s.walk)}
          ${s.gap ? `<div class="stop-gap">${gap} ${s.gap}분</div>` : ""}
          </div></li>`;
      }).join("")}</ol>
      ${leg(day.inbound,day.airport ? "공항행" : "오는 길")}`;
  }

  function choices(c,options) {
    const bay = options.has("bay");
    return `<h2>오사카에서 나흘, 어떻게 보낼까?</h2>
      <p class="course-intro">화요일 코스 선택 · 월요일 저녁부터 목요일 출국까지</p>
      <div class="course-choices" id="courseChoices" role="group" aria-label="화요일 코스">
        ${courses.map(x=>{
          const sea = x.id==="osaka" && bay;
          return `<button type="button" class="card" data-course="${x.id}" aria-pressed="${c===x}">
            <span class="course-scene" aria-hidden="true"><img src="${PlanPhotos.url(sea ? "aquarium" : x.cover)}" alt="">${x===c ? icon("check") : ""}</span>
            <b>${esc(x.name)}</b><span>${sea ? "수족관 · 복고 골목" : esc(x.theme)}</span><small>${esc(x.travel)}</small>
          </button>`;
        }).join("")}
      </div>
      <p class="course-why">${icon("sparkle")}<span>${c.id==="osaka" && bay ? "오전엔 가이유칸, 오후엔 신세카이와 덴노지예요. 하루카스와 우메다 전망대는 날씨가 좋은 날 한 곳만 골라요." : esc(c.why)}</span></p>`;
  }

  function renderCourses(course,selected,options,flight = {},saved = {},adjustments = {}) {
    const day = courseVariant(selected, options);
    const table = timetable(day, adjustments[day.id]);
    const picked = saved[day.date] === day.id;
    return `<section class="courses" data-city="${course.id}">
      ${choices(course,options)}
      <div class="course-overview"><h3>나흘 한눈에 보기</h3><span>날짜별 시간표</span></div>
      <div class="course-days card" role="group" aria-label="날짜별 동선">
        ${course.days.map(d=>{
          const variant = courseVariant(d,options);
          return `<button type="button" data-course-day="${d.date}" aria-pressed="${selected===d}" aria-controls="courseDetail">
            <time datetime="${d.date}">${dLabel(d.date)}</time><span><small>${esc(variant.duration)}${saved[d.date]===variant.id ? " · 저장됨" : ""}</small>${esc(variant.route)}</span><i aria-hidden="true">›</i></button>`;
        }).join("")}
      </div>
      <section class="course-detail card" id="courseDetail" aria-labelledby="courseTitle" tabindex="-1">
        <div class="course-kicker"><span>${icon("route")} ${dLabel(day.date)} · ${day.option ? "오사카" : esc(course.name)}</span>
          <button type="button" data-save-course aria-pressed="${picked}">${picked ? "✓ 일정에서 빼기" : saved[day.date] ? "일정 바꾸기" : "＋ 일정에 담기"}</button>
        </div>
        <h3 id="courseTitle">${esc(day.title)}</h3>
        ${day.option ? `<div class="course-options" role="group" aria-label="이날 일정 선택">
          ${day.labels.map((label,i)=>`<button type="button" data-course-option="${i}" aria-pressed="${options.has(day.option)===!!i}">${esc(label)}</button>`).join("")}</div>` : ""}
        ${day.airport ? airportPanel(flight) : ""}
        ${timeSummary(table)}
        ${PlanPhotos.gallery(day.photos,"사진으로 보는 동선")}
        <div class="course-review">
          <div class="course-verdict">${icon("sparkle")} ${esc(day.verdict)}</div>
          <div class="course-stats">${table ? "" : icon("clock")+" "+esc(day.duration)+" · "}${icon("walk")} ${esc(day.pace)}</div>
          <dl><dt>좋은 점</dt><dd>${esc(day.strength)}</dd><dt>아쉬운 점</dt><dd>${esc(day.limit)}</dd><dt>조정 팁</dt><dd>${esc(day.tip)}</dd><dt>출발 전</dt><dd>${esc(day.check)}</dd></dl>
        </div>
        ${timeline(day,table)}
        <button type="button" data-back-to-courses class="course-back">↑ 다른 코스와 날짜 보기</button>
      </section>
      <p class="note-s">일본 현지 시각 기준 예시예요. 연말 운행과 입장권을 확인하세요. 일정에 담으면 기본 코스만 이 기기에 저장돼요. 지연 계산과 항공편 입력은 새로고침하면 초기화돼요.</p>
    </section>`;
  }
  window.renderCourses = renderCourses;
})();
