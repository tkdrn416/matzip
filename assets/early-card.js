/* #kyoto-059 처럼 가게 해시가 있으면, 지도와 2MB 목록보다 먼저 그 가게 파일만 읽는다. */
(function () {
  var raw = (location.hash || "").replace(/^#/, "");
  var id = "";
  try { id = decodeURIComponent(raw); } catch (e) { id = ""; }
  if (/^[a-z]+-\d+$/.test(id)) document.write('<script src="data/place/' + id + '.js"><\/script>');
})();
