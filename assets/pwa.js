/* 서비스 워커 등록과 새 버전 적용.
   새 버전을 다 받으면 화면을 새로 연다. 이미 누르거나 넘겨 본 화면은 보고 있는 동안 건드리지 않고, 다른 앱으로 나갔을 때 바꾼다. */
(function () {
  if (!("serviceWorker" in navigator) || location.protocol !== "https:" || window.top !== window.self) return;
  var sw = navigator.serviceWorker, first = !sw.controller, touched = false, wait = false;
  ["pointerdown", "keydown", "wheel", "touchmove"].forEach(function (k) { addEventListener(k, function () { touched = true; }, { passive: true, capture: true }); });
  sw.addEventListener("controllerchange", function () {
    if (first) { first = false; return; } // 첫 설치 때는 새로 고치지 않는다
    if (wait) return;
    wait = true;
    if (!touched) { location.reload(); return; }
    document.addEventListener("visibilitychange", function () { if (document.hidden) location.reload(); });
  });
  var go = function () { sw.register("sw.js").catch(function () {}); };
  if (document.readyState === "complete") go(); else addEventListener("load", go);
})();
