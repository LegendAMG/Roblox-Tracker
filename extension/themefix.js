// Thème de la page : Roblox (ou RoPro) ajoute des classes de thème sur <body> (dark-theme, color-mode-dark, theme-…, ropro-changes…).
// Sur certaines pages (surtout l'éditeur d'avatar, qui se reconstruit pendant le chargement) ces classes disparaissent, en tout ou en partie :
// en-tête blanc, barre de recherche blanche, fond sans thème. On retient les classes de thème vues sur une page normale et on remet tout de suite
// celles qui manquent. Rien n'est envoyé nulle part (stockage de la page seulement).
(() => {
  "use strict";
  if (window.__rsTheme) return;
  window.__rsTheme = true;
  const KEY = "rsThemeCls";
  const RX = /^(color-mode-|dark-theme$|light-theme$|theme-|ropro-changes$)/;
  const isTheme = (c) => /^theme-/.test(c);
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(KEY) || "[]").filter((c) => typeof c === "string" && RX.test(c)); } catch (e) { saved = []; }
  const dark = (b) => b.classList.contains("dark-theme");
  const light = (b) => b.classList.contains("light-theme");
  const hasMode = (b) => dark(b) || light(b);
  const hasTheme = (b) => [...b.classList].some(isTheme);
  // RoPro pose « ropro-changes » lui-même : on ne le remet que si RoPro est bien dans la page
  const ropro = () => !!document.getElementById("roproThemeFrame") || !!document.querySelector('[id^="ropro"]');
  const mine = new Set();
  let seen = false;

  // remet ce qui manque, tout de suite (avant le prochain affichage) ; ne touche à rien si tout y est
  function repair() {
    const b = document.body;
    if (!b || !saved.length) return;
    if (!seen) { if (!b.classList.contains("logged-in")) return; seen = true; }
    // si Roblox pose un autre thème (tu l'as changé), on retire ce qu'on avait remis
    if (mine.size && dark(b) && light(b)) { for (const c of mine) b.classList.remove(c); mine.clear(); return; }
    const add = [];
    for (const c of saved) {
      if (b.classList.contains(c)) continue;
      if (c === "ropro-changes") { if (ropro()) add.push(c); }
      else if (isTheme(c)) { if (!hasTheme(b)) add.push(c); }
      else if (!hasMode(b)) add.push(c);
      else if (c === "color-mode-dark" && dark(b)) add.push(c);
      else if (c === "color-mode-light" && light(b)) add.push(c);
    }
    if (add.length) { b.classList.add(...add); for (const c of add) mine.add(c); }
  }

  // on n'apprend que d'une page chargée et stable, et seulement un vrai changement (autre thème, clair/sombre) :
  // une page à moitié reconstruite ne doit jamais écraser le thème retenu
  function learn() {
    const b = document.body;
    if (!b || document.readyState !== "complete" || !b.classList.contains("logged-in") || !hasMode(b)) return;
    const cur = [...b.classList].filter((c) => RX.test(c));
    const theme = (l) => l.filter(isTheme).sort().join();
    const modeChanged = (light(b) ? "l" : "d") !== (saved.includes("light-theme") ? "l" : "d");
    const newTheme = theme(cur) && theme(cur) !== theme(saved);
    const newRopro = cur.includes("ropro-changes") && !saved.includes("ropro-changes");
    if (saved.length && !modeChanged && !newTheme && !newRopro) return;
    saved = cur;
    mine.clear();
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* tant pis */ }
  }

  let t = 0;
  const later = () => { clearTimeout(t); t = setTimeout(learn, 1500); };
  function start() {
    const b = document.body;
    if (!b) return false;
    repair();
    new MutationObserver(() => { repair(); later(); }).observe(b, { attributes: true, attributeFilter: ["class"] });
    return true;
  }
  if (!start()) {
    const o = new MutationObserver(() => { if (start()) o.disconnect(); });
    o.observe(document.documentElement, { childList: true });
  }
  addEventListener("load", () => { repair(); later(); let n = 0; const iv = setInterval(() => { repair(); if (++n > 20) clearInterval(iv); }, 700); });
})();
