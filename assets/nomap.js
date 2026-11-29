/* list.html 전용. Leaflet 을 받지 않고도 목록 스크립트가 돌게 하는 빈 지도. */
(function () {
  "use strict";
  if (window.L) return;
  function ll(a, b) {
    const lat = a && typeof a === "object" ? (a.lat != null ? a.lat : a[0]) : a;
    const lng = a && typeof a === "object" ? (a.lng != null ? a.lng : a[1]) : b;
    return {
      lat: +lat, lng: +lng,
      distanceTo(o) {
        const q = ll(o);
        const dy = (lat - q.lat) * 111000, dx = (lng - q.lng) * 111000 * Math.cos(((+lat) * Math.PI) / 180);
        return Math.hypot(dx, dy);
      },
    };
  }
  function asLl(p) {
    if (Array.isArray(p)) return ll(p[0], p[1]);
    return ll(p);
  }
  const box = () => document.getElementById("map") || document.body;
  function map() {
    return {
      setView() { return this; },
      panTo() {}, panBy() {}, fitBounds() {}, invalidateSize() {}, closePopup() {},
      addLayer() {}, removeLayer() {},
      hasLayer() { return false; },
      on() { return this; },
      getZoom() { return 15; },
      getCenter() { return ll(34.67, 135.5); },
      getSize() { return { x: 360, y: 640 }; },
      getBounds() { return { contains() { return false; }, pad() { return this; } }; },
      getContainer: box,
      latLngToContainerPoint() { return { x: 0, y: 0 }; },
      distance(a, b) { return asLl(a).distanceTo(asLl(b)); },
      attributionControl: { setPrefix() {}, addAttribution() {}, removeAttribution() {} },
    };
  }
  function marker() {
    const m = {
      on() { return m; },
      bindPopup() { return m; },
      setIcon() {}, setLatLng() { return m; },
      getLatLng() { return ll(0, 0); },
      isPopupOpen() { return false; },
      addTo() { return m; },
    };
    return m;
  }
  window.L = {
    map,
    latLng: ll,
    latLngBounds() { return { pad() { return this; }, getCenter() { return ll(0, 0); } }; },
    tileLayer() { return { addTo() { return this; } }; },
    marker,
    circle() { return { addTo() { return this; }, setLatLng() { return this; }, setRadius() { return this; } }; },
    polyline() { return { addTo() {} }; },
    divIcon(o) { return o || {}; },
    markerClusterGroup() {
      return {
        addLayer() {}, addLayers() {}, clearLayers() {},
        hasLayer() { return false; },
        on() { return this; },
        zoomToShowLayer(m, cb) { if (cb) cb(); },
      };
    },
    control: { layers() { return { addTo() { return this; }, removeLayer() {} }; } },
    Control: {
      extend(opts) {
        function C() {}
        C.prototype.onAdd = opts.onAdd;
        C.prototype.addTo = function () { this.onAdd(); return this; };
        return C;
      },
    },
    DomUtil: {
      create(tag, cls) {
        const el = document.createElement(tag);
        if (cls) el.className = cls;
        return el;
      },
    },
    DomEvent: {
      disableClickPropagation() {},
      on(el, ev, fn) { if (el && el.addEventListener) el.addEventListener(ev, fn); },
    },
  };
})();
