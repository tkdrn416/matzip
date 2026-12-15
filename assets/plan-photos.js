(function () {
  "use strict";
  const photos = window.MATZIP_PLAN_PHOTOS;
  const { esc } = window.TripLib;
  const url = id => "./data/plan-photos/" + id + ".webp";
  function gallery(ids, title) {
    if (!ids?.length) return "";
    return `<section class="trip-gallery" aria-label="${esc(title)}">
      <div class="trip-photo-head"><strong>${esc(title)}</strong><span>사진을 눌러 크게 보기</span></div>
      <div class="trip-shots" data-count="${ids.length}">${ids.map(id => {
        const p = photos[id];
        return `<button type="button" class="trip-shot" data-shot="${id}" aria-haspopup="dialog">
          <img loading="lazy" src="${url(id)}" alt="${esc(p.alt)}">
          ${p.note ? `<small>${esc(p.note)}</small>` : ""}
          <i aria-hidden="true">⛶</i><span><b>${esc(p.title)}</b>${esc(p.action)}</span>
        </button>`;
      }).join("")}</div></section>`;
  }
  function licenseUrl(license) {
    if (license === "CC0") return "https://creativecommons.org/publicdomain/zero/1.0/";
    if (license === "Public domain") return "https://commons.wikimedia.org/wiki/Commons:Licensing#Public_domain";
    const [,type,version] = license.split(" ");
    return "https://creativecommons.org/licenses/" + type.toLowerCase() + "/" + version + "/";
  }
  function init(dialog) {
    const get = sel => dialog.querySelector(sel);
    const image = get("img");
    let keys, index, start;
    function show(i) {
      index = (i + keys.length) % keys.length;
      const id = keys[index], p = photos[id];
      image.src = url(id);
      image.alt = p.alt;
      get(".photo-count").textContent = (index + 1) + " / " + keys.length;
      get("h2").textContent = p.title;
      get(".photo-activity").textContent = [p.action, p.note].filter(Boolean).join(" · ");
      get(".photo-author").textContent = p.author;
      get(".photo-source").href = p.source;
      get(".photo-license").textContent = p.license;
      get(".photo-license").href = licenseUrl(p.license);
    }
    document.addEventListener("error", e => {
      if (!e.target.matches?.(".trip-shot img, .stop-photo img, .course-feature img")) return;
      e.target.hidden = true;
      const b = e.target.closest("[data-shot]");
      if (b) b.disabled = true;
    }, true);
    document.addEventListener("click", e => {
      const b = e.target.closest("[data-shot]:enabled");
      if (!b) return;
      const album = b.closest("[data-album]")?.dataset.album;
      keys = album ? album.split(" ") : Array.from(b.parentElement.querySelectorAll("[data-shot]:enabled"), x => x.dataset.shot);
      show(keys.indexOf(b.dataset.shot));
      dialog.showModal();
    });
    get(".photo-close").onclick = () => dialog.close();
    get(".photo-prev").onclick = () => show(index - 1);
    get(".photo-next").onclick = () => show(index + 1);
    dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
    dialog.onkeydown = e => {
      if (e.key === "ArrowLeft") show(index - 1);
      if (e.key === "ArrowRight") show(index + 1);
    };
    image.ontouchstart = e => { start = e.touches.length === 1 ? e.touches[0] : null; };
    image.ontouchend = e => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
    };
  }
  window.PlanPhotos = { gallery, init, url, files: Object.keys(photos).map(url) };
})();
