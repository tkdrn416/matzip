(function () {
  "use strict";
  const { esc, dLabel, icon } = window.TripLib;
  const { PlanPhotos } = window;
  const { timetable, clock, lengthText, dayVariants, courseVariant, canAdjust, airportAdvice } = window.CourseTime;
  const courses = window.MATZIP_COURSES;

  const FIXED = { "2026-12-29": "가이유칸 10:15 입장", "2026-12-31": "라피트 14:05" };
  function directions(link, label) {
    if (!link) return "";
    const {points, mode} = link;
    const p = new URLSearchParams({api:"1", travelmode:mode, origin:points[0], destination:points.at(-1)});
    if (points.length > 2) p.set("waypoints",points.slice(1,-1).join("|"));
    return `<a class="course-directions" href="https://www.google.com/maps/dir/?${esc(p)}" target="_blank" rel="noopener noreferrer">
      ${icon(mode === "walking" ? "walk" : "train")}${esc(label || link.label)} ↗</a>`;
  }
  function dayOptions(course, selected) {
    const cities = selected === course.days[1] ? courses : [course];
    return cities.flatMap(c => {
      const base = c.days.find(d=>d.date===selected.date);
      return dayVariants(base).map((day,alt)=>({day,alt,city:c.id}));
    });
  }

  function choices(items, day) {
    return `<div id="courseChoices" class="course-options" role="group" aria-label="${dLabel(day.date)} 코스 선택">
      ${items.map(({day:d,city,alt})=>`<button type="button" data-course="${city}" data-course-option="${alt}" aria-pressed="${d.id===day.id}">${esc(d.label)}</button>`).join("")}
    </div>`;
  }

  function comparison(items, day, savedId) {
    return `<div class="course-comparison" role="group" aria-label="기본 일정 비교">
      ${items.map(({day:d,city,alt})=>`<button type="button" data-compare="${d.id}" data-course="${city}" data-alt="${alt}" aria-pressed="${d.id===day.id}">
        <img loading="lazy" src="${PlanPhotos.url(d.hero)}" alt="">
        <span><b>${esc(d.name)}${savedId===d.id ? '<em>저장됨</em>' : ""}</b>
          <small>${esc(d.duration)}</small>
          <span>${esc(d.match)}</span>
        </span>
      </button>`).join("")}
    </div>`;
  }

  function overview(course, selected, options, saved) {
    return `<div class="course-days" role="group" aria-label="오사카 날짜별 코스">
      ${course.days.map(d=>{
        const choice = courseVariant(d, options);
        return `<button type="button" data-course-day="${d.date}" aria-pressed="${selected===d}" aria-controls="courseDetail">
          <time datetime="${d.date}">${dLabel(d.date)}</time>
          <b>${esc(choice.name)}${saved[d.date]===choice.id ? '<i aria-label="저장됨">'+icon("check")+'</i>' : ""}</b>
        </button>`;
      }).join("")}
    </div>`;
  }

  function feature(day) {
    const p = window.MATZIP_PLAN_PHOTOS[day.hero];
    return `<div class="course-feature">
      <img src="${PlanPhotos.url(day.hero)}" alt="${esc(p.alt)}" fetchpriority="high">
      <div><h2 id="courseTitle">${esc(day.title)}</h2><p>${esc(day.route)}</p></div>
      <button type="button" class="feature-photos" data-shot="${day.hero}" aria-haspopup="dialog" aria-label="${esc(day.name)} 사진 ${day.photos.length}장 보기">
        <span>${icon("camera")} ${day.photos.length}장</span>
      </button>
    </div>`;
  }

  function review(day, t, itemsForDay, savedId) {
    const budget = t && [["관광",t.visits],["식사",t.meals],["짐",t.luggage],["이동·여유",t.travel],["지연",t.delay]];
    return `<details class="course-review">
      <summary><span>${icon("sparkle")} ${esc(day.verdict)}</span><small>코스 비교</small></summary>
      ${comparison(itemsForDay,day,savedId)}
      <h3>${esc(day.name)} · 장단점</h3>
      <dl>
        ${t ? `<dt>시간 배분</dt><dd>${budget.filter(([,n])=>n).map(([label,n])=>label+" "+lengthText(n)).join(" · ")}</dd>` : ""}
        <dt>좋은 점</dt><dd>${esc(day.strength)}</dd>
        <dt>아쉬운 점</dt><dd>${esc(day.limit)}</dd>
        <dt>조정 팁</dt><dd>${esc(day.tip)}</dd>
        <dt>출발 전</dt><dd>${esc(day.check)}</dd>
      </dl>
    </details>`;
  }

  function airportPanel(flight,day) {
    return `<div class="course-airport">
      <div><label>국제선 출발 시각<input type="time" id="flightTime" value="${esc(flight.time)}"></label>
      <label>터미널<select id="flightTerminal"><option value="2">2터미널 / 미정</option>
        <option value="1" ${flight.terminal === "1" ? "selected" : ""}>1터미널</option></select></label></div>
      <output id="flightAdvice" for="flightTime flightTerminal">${airportAdvice(flight.time,flight.terminal,day.id==="market")}</output>
      <small>출국 수속 3시간과 이동 90분을 뺀 시각이에요. 2터미널과 미정은 셔틀 30분을 더 잡아요. 입력은 이 탭에서만 유지돼요.</small>
    </div>`;
  }

  function adjustPanel(day,t) {
    if (!canAdjust(day)) return "";
    return `<details class="course-adjust" ${t.delay ? "open" : ""}>
      <summary>${icon("clock")} ${t.delay ? "+"+t.delay+"분 적용 중" : "시간 조정"}</summary>
      <div>
        <label>늦게 도착하는 곳<select id="adjustFrom">
          ${day.stops.map((s,i)=>`<option value="${i}" ${i===t.from ? "selected" : ""}>${s.time} · ${esc(s.name)}</option>`).join("")}
        </select></label>
        <div role="group" aria-label="도착 지연">${[0,30,60,90].map(n=>`<button type="button" data-delay="${n}" aria-pressed="${t.delay===n}">${n ? "+"+n+"분" : "정시"}</button>`).join("")}</div>
        <p>오늘 이 탭에서만 유지돼요. 정시를 누르면 원래 시간표로 돌아가요.</p>
      </div>
    </details>`;
  }

  function adjustmentNote(t) {
    if (!t?.delay) return "";
    return `<div class="adjust-note" role="status">
      <b>숙소 복귀 ${clock(t.end)} · ${t.end===t.originalEnd ? "예정대로" : t.end-t.originalEnd+"분 늦게"}</b>
      <p>${t.changes.length ? t.changes.map(esc).join(" · ") : "남은 일정이 그대로 늦춰져요."}</p>
      ${t.warnings.map(w=>`<strong>${icon("warn")} ${esc(w)}</strong>`).join("")}
    </div>`;
  }

  function stopRow(s,i,t,day) {
    const skip = !!t && !s.mins;
    const photo = !skip && window.MATZIP_PLAN_PHOTOS[s.shot];
    const gap = i < day.stops.length-1 ? "다음 장소까지" : day.airport ? "출발 전 여유" : "숙소 복귀";
    const tag = skip ? "생략" : s.original > s.mins ? "단축" : "";
    const action = [s.mins && lengthText(s.mins),photo?.action].filter(Boolean).join(" · ");
    return `<li class="${skip ? "is-skipped" : s.meal ? "is-meal" : ""}">
      <details data-stop="${i}">
        <summary class="${photo ? "with-photo" : ""}">
          <span class="stop-time">${esc(s.time)}</span>
          <span class="stop-name">
            ${t?.delay && t.from === i ? `<small class="stop-delay">여기서 ${t.delay}분 지연</small>` : ""}
            <b>${esc(s.name)}</b>${tag ? `<em>${tag}</em>` : ""}
            ${action ? `<small>${esc(action)}</small>` : ""}
          </span>
        </summary>
        <div class="stop-more">
          ${skip ? "<p>체류 없이 다음 일정으로 이동해요.</p>" : `<p>${esc(s.text)}</p>`}
          ${directions(s.train)}${directions(skip ? s.bypass : s.walk)}
          ${s.official && !skip && s.name === day.stops[i].name ? `<a class="course-directions" href="${esc(s.official)}" target="_blank" rel="noopener noreferrer">공식 안내 ↗</a>` : ""}
          ${s.finish && !skip ? `<small>${s.finish} 종료${s.gap ? " · "+gap+" "+s.gap+"분" : ""}${s.min===0 ? " · 생략 가능" : ""}</small>` : ""}
        </div>
      </details>
      ${photo ? `<button type="button" class="stop-photo" aria-label="${esc(photo.title)} 사진 확대" data-shot="${s.shot}" aria-haspopup="dialog">
        <img loading="lazy" src="${PlanPhotos.url(s.shot)}" alt="${esc(photo.alt)}">
      </button>` : ""}
    </li>`;
  }

  function endpoint(time,title,data,label) {
    const content = `<span class="stop-time">${time}</span><b>${title}</b>`;
    return data ? `<li><details><summary>${content}</summary><div class="stop-more">
      <p>${esc(data.text)}</p>${directions(data.link,label)}</div></details></li>`
      : `<li class="endpoint">${content}</li>`;
  }

  function timeline(day,t) {
    const start = t && t.start < t.stops[0].at;
    const end = day.airport ? (t ? "난바 산책 종료 · 공항 가는 길" : "간사이공항으로") : "숙소 복귀";
    return `<section class="course-timeline card" aria-label="시간표">
      <div class="timeline-head">
        <h3 id="courseTimeline" tabindex="-1">시간표</h3>
        ${adjustPanel(day,t)}
      </div>
      ${adjustmentNote(t)}
      <ol class="course-stops">
        ${start ? endpoint(clock(t.start),"숙소 출발",day.outbound,"가는 길") : ""}
        ${(t?.stops || day.stops).map((s,i)=>stopRow(s,i,t,day)).join("")}
        ${t || day.inbound ? endpoint(t ? clock(t.end) : "이동",end,day.inbound,day.airport ? "공항행" : "오는 길") : ""}
      </ol>
    </section>`;
  }

  function renderCourses(course,selected,options,flight = {},saved = {},adjustments = {}) {
    const day = courseVariant(selected, options);
    const t = timetable(day, adjustments[day.id]);
    const picked = saved[day.date] === day.id;
    const items = dayOptions(course,selected);
    const duration = t ? clock(t.start)+" – "+clock(t.end) : day.duration;
    const fixed = FIXED[day.date];
    return `<section class="courses" data-city="${day.id}" data-album="${day.photos.join(" ")}">
      <p class="course-note"><b>정해진 일정이 아니에요.</b> 날씨나 기분에 따라 바꾸고 싶을 때 볼 다른 코스예요. 우리 일정은 <a href="trip.html#day-${day.date}">여행 일정</a>에 있어요.</p>
      ${overview(course,selected,options,saved)}
      <div class="course-detail" id="courseDetail" aria-labelledby="courseTitle" tabindex="-1">
        <div class="course-preview">
          ${choices(items,day)}
          <div class="card course-overview">
            ${feature(day)}
            <div class="course-facts">
              <button type="button" data-timeline aria-controls="courseTimeline" aria-label="시간표 보기 · ${esc(duration)}">
                <b>${esc(duration)} ↓</b><span>${icon("walk")} ${esc(day.pace)}</span>
              </button>
              <button type="button" data-save-course aria-pressed="${picked}" data-fixed="${esc(fixed || "")}">
                ${picked ? "↩ 원래 일정으로" : "이 코스로 바꾸기"}
              </button>
            </div>
            ${day.airport ? airportPanel(flight,day) : ""}
            ${review(day,t,items,saved[day.date])}
          </div>
        </div>
        ${timeline(day,t)}
      </div>
      <button type="button" data-back-to-courses class="course-back">↑ 날짜와 코스 선택</button>
      <p class="note-s">일본 현지 시각 기준 예상 일정입니다. 연말 운영 시간은 방문 전에 확인하세요.</p>
    </section>`;
  }
  // 이미 예약한 것이 있는 날. 코스로 바꾸기 전에 알려 준다.
  window.renderCourses = renderCourses;
})();
