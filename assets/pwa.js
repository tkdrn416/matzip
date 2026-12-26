/* 서비스 워커 등록과 새 버전 적용.
   새 버전을 다 받으면 화면을 새로 연다. 이미 누르거나 넘겨 본 화면은 보고 있는 동안 건드리지 않고, 다른 앱으로 나갔을 때 바꾼다.
   쓰던 글이나 열어 둔 창이 있으면 그때도 두고, 다음 페이지로 옮길 때 새 버전이 된다.
   window.MZ_SW: 각 페이지 <head>의 한 줄이 남긴 [열 때 워커가 있었나, 그 뒤 바뀐 횟수, 이 HTML의 버전]. 이 파일보다 먼저 바뀐 것도 알아야 옛 화면과 새 파일이 섞이지 않는다. */
(function () {
  if (!("serviceWorker" in navigator) || location.protocol !== "https:" || window.top !== window.self) return;
  var V = "matzip-2dea66f0a0"; // stamp_sw.py 가 HTML과 함께 채운다
  var sw = navigator.serviceWorker, seen = window.MZ_SW || [!!sw.controller, 0], first = !seen[0], touched = false, wait = false;
  ["pointerdown", "keydown", "wheel", "touchmove"].forEach(function (k) { addEventListener(k, function () { touched = true; }, { passive: true, capture: true }); });
  function busy() {
    return !!document.querySelector("dialog[open]") || [].some.call(document.querySelectorAll("input, textarea"), function (e) {
      return !/^(checkbox|radio|button|submit|hidden|range)$/.test(e.type) && e.value !== e.defaultValue;
    });
  }
  // 켜 둔 앱: 날이 바뀌었거나 30분 넘게 덮어 두었으면 다시 볼 때 새로 연다('오늘'·끼니·영업 표시가 옛것이 되지 않게)
  // 앱 파일이 다 저장된 뒤에만(sw.controller). 아니면 신호가 끊긴 곳에서 보던 화면이 '연결 없음'으로 바뀐다.
  // 1분마다 스스로 고쳐 그리는 화면(window.MZ_LIVE, 여행 일정)은 날이 바뀔 때만 새로 연다.
  var today = function () { return new Date(Date.now() + 324e5).toISOString().slice(0, 10); }, born = today(), hid = 0;
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { hid = Date.now(); return; }
    if (sw.controller && !busy() && (today() !== born || (!window.MZ_LIVE && hid && Date.now() - hid > 18e5))) again();
  });
  function again() {
    try { // 어떤 까닭으로든 연달아 새로 고치지는 않는다
      if (Date.now() - (+sessionStorage.getItem("matzip:reloaded") || 0) < 10000) return;
      sessionStorage.setItem("matzip:reloaded", String(Date.now()));
    } catch (e) { return; }
    location.reload();
  }
  function changed() {
    if (first) { first = false; return; } // 첫 설치 때는 새로 고치지 않는다
    if (wait) return;
    wait = true;
    if (!touched && !busy()) { again(); return; }
    document.addEventListener("visibilitychange", function () { if (document.hidden && !busy()) again(); });
  }
  for (var i = 0; i < seen[1]; i++) changed();
  if (seen[2] && seen[2] !== V && sw.controller) { // 옛 HTML에 새 스크립트가 붙었다. 버전마다 한 번만 새로 연다
    try { if (sessionStorage.getItem("matzip:mixed") !== V) { sessionStorage.setItem("matzip:mixed", V); location.reload(); } } catch (e) { /* 다음에 열 때 맞춰진다 */ }
  }
  sw.addEventListener("controllerchange", changed);
  // 글꼴 서버가 답하지 않으면 load 가 한참 안 온다. 4초까지만 기다린다
  var gone = false, go = function () { if (gone) return; gone = true; sw.register("sw.js").catch(function () {}); };
  if (document.readyState === "complete") go(); else { addEventListener("load", go); setTimeout(go, 4000); }
})();
