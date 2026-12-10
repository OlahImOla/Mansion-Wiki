/* Draws the scene cards. Used by the main page and Story/Scenes/index.html.
   The data lives in assets/scenes.js — edit that file, not this one. */
(function () {
  var root = document.body.getAttribute("data-root") || "";
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function card(s, era) {
    var chars = s.characters && s.characters.length
      ? '<span class="scene-chars">' + esc(s.characters.join(" · ")) + "</span>" : "";
    return '<a class="scene-card" style="--c:' + esc(era.color) + '" href="' + root + esc(s.path) + '">' +
      '<span class="scene-title">' + esc(s.title) + "</span>" +
      '<span class="scene-sum">' + esc(s.summary) + "</span>" + chars + "</a>";
  }
  window.renderScenes = function (el, opts) {
    if (!el) return;
    opts = opts || {};
    var eras = (window.SCENE_ERAS || []).slice();
    var scenes = window.SCENES || [];
    var byEra = {};
    scenes.forEach(function (s) {
      var id = s.era;
      if (!eras.some(function (e) { return e.id === id; })) {
        id = "other";
        if (!eras.some(function (e) { return e.id === "other"; })) eras.push({ id: "other", label: "Other scenes", color: "#6a4fb3" });
      }
      (byEra[id] = byEra[id] || []).push(s);
    });
    var html = "";
    eras.forEach(function (era) {
      var list = byEra[era.id];
      if (!list || !list.length) return;
      var shown = opts.limit ? list.slice(0, opts.limit) : list;
      html += '<h3 class="scene-era" id="era-' + esc(era.id) + '" style="--c:' + esc(era.color) + '">' + esc(era.label) + "</h3>" +
        '<div class="scene-grid">' + shown.map(function (s) { return card(s, era); }).join("") + "</div>";
      if (shown.length < list.length) {
        html += '<p class="scene-more"><a href="' + root + 'Story/Scenes/index.html#era-' + esc(era.id) + '">All ' +
          list.length + " scenes in “" + esc(era.label) + "” →</a></p>";
      }
    });
    el.innerHTML = html || '<p class="scene-empty">No scenes have been written yet.</p>';
    if (opts.chips) {
      var chips = eras.filter(function (e) { return byEra[e.id] && byEra[e.id].length; }).map(function (e) {
        return '<a href="#era-' + esc(e.id) + '">' + esc(e.label) + " (" + byEra[e.id].length + ")</a>";
      }).join("");
      opts.chips.innerHTML = chips;
    }
  };
})();
