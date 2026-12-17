// Défilement fluide avec le fond d'un thème RoPro : ses deux grands cadres de fond sont redessinés à chaque image pendant qu'on défile
// (76 → 140 images/s mesurées). On les rend transparents pendant le défilement, puis ils reviennent en fondu. Réglage « lightBg ».
(() => {
  "use strict";
  if (window.__rsSmooth) return;
  window.__rsSmooth = true;
  const html = document.documentElement;
  let on = true, timer = 0;
  const style = document.createElement("style");
  style.id = "rsuivi-smooth-css";
  style.textContent =
    "#roproThemeFrame,#roproThemeBackdropFrame{transition:opacity .3s ease-out}" +
    "html.rs-scrolling #roproThemeFrame,html.rs-scrolling #roproThemeBackdropFrame{opacity:0!important;transition:opacity .06s linear!important}";
  RS.hang(style);
  window.addEventListener("scroll", () => {
    if (!on) return;
    if (!html.classList.contains("rs-scrolling")) html.classList.add("rs-scrolling");
    clearTimeout(timer);
    timer = setTimeout(() => html.classList.remove("rs-scrolling"), 220);
  }, { passive: true });
  try {
    chrome.storage.local.get("opts").then((r) => { on = !(r.opts && r.opts.lightBg === false); }, () => {});
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { on = !(ch.opts.newValue && ch.opts.newValue.lightBg === false); if (!on) html.classList.remove("rs-scrolling"); } });
  } catch (e) { /* extension rechargée */ }
})();
