// Thème de la page : Roblox (ou RoPro) ajoute des classes de thème sur <body> (dark-theme, color-mode-dark, ropro-changes…).
// Sur certaines pages (surtout l'éditeur d'avatar) la page se reconstruit pendant le chargement et ces classes disparaissent : en-tête blanc, barre de recherche blanche, thème absent.
// On retient les classes de thème vues sur une page normale et on les remet si elles ont disparu. Rien n'est envoyé nulle part (stockage de la page seulement).
(() => {
  "use strict";
  if (window.__rsTheme) return;
  window.__rsTheme = true;
  const KEY = "rsThemeCls";
  const RX = /^(color-mode-|dark-theme$|light-theme$|theme-|ropro-changes$)/;
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(KEY) || "[]").filter((c) => typeof c === "string" && RX.test(c)); } catch (e) { saved = []; }
  const themed = (b) => b.classList.contains("dark-theme") || b.classList.contains("light-theme");
  // dès que <body> existe, on pose le thème retenu : l'en-tête est sombre dès le premier affichage au lieu d'être blanc jusqu'à ce que Roblox ait fini de charger
  const mine = new Set();
  function early() {
    const b = document.body;
    if (!b || !b.classList.contains("logged-in") || themed(b)) return;
    for (const c of saved) if (c !== "ropro-changes" && !b.classList.contains(c)) { b.classList.add(c); mine.add(c); }
  }
  // si Roblox pose ensuite un autre thème (tu l'as changé), on retire le nôtre
  function dedupe(b) {
    if (!mine.size || !(b.classList.contains("dark-theme") && b.classList.contains("light-theme"))) return;
    for (const c of mine) b.classList.remove(c);
    mine.clear();
  }
  function check() {
    const b = document.body;
    if (!b || !b.classList.contains("logged-in")) return;
    dedupe(b);
    if (themed(b)) {
      const cur = [...b.classList].filter((c) => RX.test(c));
      if (saved.includes("ropro-changes") && !cur.includes("ropro-changes") && document.readyState !== "complete") return; // RoPro n'a pas encore fini
      if (cur.slice().sort().join(" ") !== saved.slice().sort().join(" ")) {
        saved = cur;
        try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* tant pis */ }
      }
    } else if (document.readyState === "complete" && saved.length) {
      b.classList.add(...saved);
    }
  }
  let t = 0;
  const later = () => { clearTimeout(t); t = setTimeout(check, 300); };
  function start() {
    const b = document.body;
    if (!b) return false;
    early();
    new MutationObserver(() => { dedupe(b); later(); }).observe(b, { attributes: true, attributeFilter: ["class"] });
    return true;
  }
  if (!start()) {
    const o = new MutationObserver(() => { if (start()) o.disconnect(); });
    o.observe(document.documentElement, { childList: true });
  }
  addEventListener("load", () => { later(); let n = 0; const iv = setInterval(() => { check(); if (++n > 20) clearInterval(iv); }, 700); });
})();
