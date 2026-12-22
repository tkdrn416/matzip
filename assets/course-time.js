// 시각 계산은 분 단위. 기본 코스와 사용자가 저장한 계획을 수정하지 않는다.
(function () {
  "use strict";
  const minutes = value => {
    const [h,m] = value.split(":").map(Number);
    return h * 60 + m;
  };
  const clock = n => [Math.floor(n / 60), n % 60].map(v => String(v).padStart(2, "0")).join(":");
  const lengthText = n => [n >= 60 && Math.floor(n / 60) + "시간", n % 60 && n % 60 + "분"].filter(Boolean).join(" ") || "0분";
  // 날짜만 공유한다. 다른 코스의 귀가 경로나 지도 지점이 섞이지 않게 한다.
  const dayVariants = d => [d, ...(d.alternatives || []).map(v => ({date:d.date, ...v}))];
  const courseVariant = (d, options) => dayVariants(d).find(v => options.has(v.id)) || d;
  const canAdjust = day => !day.airport && day.stops.some(s => s.min != null);

  function timetable(day, adjustment = {}) {
    if (!day.stops[0].mins) return null;
    const [start, end] = day.duration.split("~").map(minutes);
    const stops = day.stops.map(s => ({...s, original: s.mins, at: minutes(s.time)}));
    const from = stops[adjustment.from] ? Number(adjustment.from) : 0;
    const delay = canAdjust(day) && [30,60,90].includes(adjustment.delay) ? adjustment.delay : 0;
    const warnings = [], changes = [];
    let lost = delay;

    // 시간 지정 입장과 일몰 전에 줄일 수 있는 곳을 먼저 찾는다. 이미 지난 일정과 이동 간격은 그대로 둔다.
    function shorten(rows) {
      const flex = rows.filter(s => s.min != null && !s.meal && !s.luggage);
      flex.sort((a,b) => (a.priority ?? 10) - (b.priority ?? 10));
      for (const s of flex) {
        if (!lost) break;
        const cut = Math.min(lost, s.mins - s.min);
        s.mins -= cut;
        lost -= cut;
      }
    }
    let section = from;
    for (let i = from; i < stops.length; i++) {
      if (!stops[i].anchor) continue;
      shorten(stops.slice(section,i));
      if (lost) warnings.push(stops[i].name + " · " + stops[i].anchor);
      section = i;
    }
    shorten(stops.slice(section));

    let offset = 0, meals = 0, visits = 0, luggage = 0;
    stops.forEach((s, i) => {
      if (i === from) offset = delay;
      s.time = clock(s.at + offset);
      s.finish = clock(s.at + offset + s.mins);
      s.gap = (stops[i + 1]?.at ?? end) - s.at - s.original;
      const cut = s.original - s.mins;
      if (s.mins && s.mins < s.brief?.under) {
        s.name = s.brief.name;
        s.text = s.brief.text;
        changes.push(s.name + "으로 변경 · " + s.mins + "분");
      } else if (cut) {
        changes.push(s.name + (s.mins ? " " + cut + "분 단축" : " 생략"));
      }
      offset -= cut;
      if (s.meal) meals += s.mins;
      else if (s.luggage) luggage += s.mins;
      else visits += s.mins;
    });
    return { start, end:end + lost, originalEnd:end, from, delay, visits, meals, luggage,
      travel:end + lost - start - visits - meals - luggage - delay, stops, warnings, changes };
  }

  // 관람 종료부터 다음 방문 시작까지는 이동 중으로 보고, 생략한 곳은 건너뛴다.
  function activeStop(t, now) {
    if (!t || now < t.start || now >= t.end) return null;
    const index = t.stops.findIndex(s=>s.mins && minutes(s.finish) > now);
    if (index < 0) return null;
    const stop = t.stops[index];
    return {index, stop, label:minutes(stop.time) > now ? "다음" : "지금"};
  }

  function airportAdvice(time, terminal, market = false) {
    if (!time) return "시각이 정해지기 전에는 공항 직행을 기준으로 보세요.";
    const leave = minutes(time) - (terminal === "1" ? 270 : 300);
    const plan = leave >= 810 ? "신사와 시장을 모두 보고 점심까지 먹을 수 있어요. 난바 시티는 12/31에 쉬어요. 출발 30분 전까지 숙소에 돌아오세요."
      : leave >= 690 ? "08:30~11:30에 신사와 시장을 모두 볼 수 있어요."
      : leave >= 570 ? "신사만 보고 09:20까지 돌아오세요. 시장은 생략해요."
      : "공항 직행을 권해요. 이른 비행이면 첫차나 전날 공항 이동을 확인하세요.";
    const alert = market && leave < 690 ? "3시간 코스는 어려워요. " : "";
    return "비행기 시각으로만 계산하면 숙소 출발 목표 " + (leave < 0 ? "전날 " + clock(leave + 1440) : clock(leave)) + " · " + alert + plan;
  }
  window.CourseTime = { timetable, clock, lengthText, dayVariants, courseVariant, canAdjust, activeStop, airportAdvice };
})();
