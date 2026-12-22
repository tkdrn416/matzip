/* #kyoto-059 처럼 가게 해시가 있으면, 지도와 2MB 목록보다 먼저 그 가게 파일만 읽는다. */
(function () {
  var raw = (location.hash || "").replace(/^#/, "");
  var id = "";
  try { id = decodeURIComponent(raw); } catch (e) { id = ""; }
  // 앱이 저장된 폰은 전체 목록이 바로 열리므로 이 파일을 기다리지 않는다(신호가 약할 때 카드가 안 열리던 문제)
  if (navigator.serviceWorker && navigator.serviceWorker.controller) return;
  if (/^[a-z]+-\d+$/.test(id)) document.write('<script src="data/place/' + id + '.js"><\/script>');
})();
