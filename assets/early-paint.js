/* 작은 가게 파일이 있으면 이름·메뉴·그 끼니의 영업을 먼저 그린다. 없으면 전체 목록이 카드를 연다.
   글꼴과 지도 CSS 는 그 다음이라, 카드가 2MB 목록과 글꼴을 기다리지 않는다. */
(function () {
  var r = window.MATZIP_CARD;
  var T = window.TripLib;
  var el = document.getElementById("shopEarly");
  if (r && T && el && r.name_ko) {
    var slot = null;
    try {
      var meal = T.readMeal(localStorage);
      slot = T.linkAt(location.search) || (meal.kind === "slot" ? meal.slot : null);
    } catch (e) { slot = null; }
    var card = T.earlyCard(r, slot);
    if (card && card.name) {
      var bits = [];
      if (card.dish) bits.push("🍴 " + card.dish);
      if (card.gloss) bits.push(card.gloss);
      if (card.yen) bits.push(card.yen);
      if (card.when) bits.push(card.when);
      if (card.book === "권장") bits.push("예약 권장");
      else if (card.book === "필수") bits.push("예약 필수");
      el.innerHTML = "<b>" + T.esc(card.name) + "</b>" + (bits.length ? '<div class="pc-m">' + bits.map(T.esc).join(" · ") + "</div>" : "");
      el.hidden = false;
    }
  }
  ["https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css", "assets/vendor/leaflet/leaflet.css", "assets/vendor/leaflet/MarkerCluster.css", "assets/vendor/leaflet/MarkerCluster.Default.css", "assets/vendor/maplibre/maplibre-gl.css"].forEach(function (href) {
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    if (href.indexOf("http") === 0) { // 글꼴은 늦어도 화면을 막지 않게
      link.crossOrigin = "anonymous"; link.media = "print";
      link.onload = function () { link.media = "all"; };
    }
    document.head.appendChild(link);
  });
  var srcs = ["assets/vendor/leaflet/leaflet.js", "assets/vendor/leaflet/leaflet.markercluster.js", "assets/vendor/maplibre/maplibre-gl.js", "assets/vendor/maplibre/leaflet-maplibre-gl.js", "data/commons.js", "data/restaurants.js", "data/landmarks.js", "data/our_hotels.js", "data/streets.js", "assets/config.js", "assets/app.js"];
  // 한꺼번에 받고 실행만 순서대로
  srcs.forEach(function (src) { var s = document.createElement("script"); s.async = false; s.src = src; document.body.appendChild(s); });
})();
