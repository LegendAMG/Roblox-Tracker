// Les petits badges à côté des noms, les mêmes sur toutes nos pages (dessinés ici, lisibles dans nos blocs isolés) :
// vérifié, administrateur Roblox, Roblox Plus, Premium, propriétaire d'une communauté, Limited / Limited U.
(() => {
  "use strict";
  if (window.RSBadges) return;
  const NS = "http://www.w3.org/2000/svg";
  const DRAW = {
    verified: ['<rect x="3.2" y="3.2" width="17.600" height="17.600" rx="4" transform="rotate(12 12 12)" fill="#0b6cff"/><path d="m7.800 12.300 3 3 5.600-6.200" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>', "Compte vérifié", "Verified account"],
    admin: ['<path d="M6.300 2.200 21.800 6.300 17.700 21.800 2.200 17.700z" fill="#fff" stroke="#111" stroke-width="1.200"/><path d="m10.100 8.900 5 1.300-1.300 5-5-1.300z" fill="#111"/>', "Administrateur Roblox", "Roblox administrator"],
    plus: ['<path d="M12 2.200 20.500 7.100v9.800L12 21.800l-8.500-4.900V7.100z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.200 15.800V8.400h4a2.500 2.500 0 0 1 0 5h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>', "Abonné Roblox Plus", "Roblox Plus subscriber"],
    premium: ['<path d="M12 2.200 20.500 7.100v9.800L12 21.800l-8.500-4.900V7.100z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 9h6v6H9z" fill="currentColor"/>', "Membre Premium", "Premium member"],
    owner: ['<path d="M3 8.500 7.500 12 12 5l4.500 7L21 8.500 19.200 18H4.800z" fill="#ffc83d" stroke="#8a6400" stroke-width="1" stroke-linejoin="round"/>', "Propriétaire", "Owner"],
  };
  const tip = (k) => { const d = DRAW[k]; return window.RS && RS.lang && RS.lang() === "en" ? d[2] : d[1]; };
  // les badges que Roblox a dans sa feuille de style : on affiche les siens, le dessin ci-dessous ne sert qu'en attendant
  const REAL = { premium: ["filled-premium"], plus: ["regular-roblox-plus"], verified: ["filled-verified-backplate", "filled-verified-check"] };
  function real(kind, size) {
    const names = REAL[kind], I = window.RSIcons;
    if (!names || !I || !names.every((n) => I.has(n))) { if (names && I) names.forEach((n) => I.make(n)); return null; }
    const box = size || "1em", e = document.createElement("span");
    e.setAttribute("class", "rsb rsb-" + kind);
    e.setAttribute("role", "img");
    e.setAttribute("aria-label", tip(kind));
    e.title = tip(kind);
    e.setAttribute("style", "display:inline-block;position:relative;vertical-align:-0.12em;margin-left:0.25em;flex:none;width:" + box + ";height:" + box);
    names.forEach((n, i) => {
      const layer = I.make(n, "100%");
      layer.style.position = "absolute"; layer.style.left = layer.style.top = "0"; layer.style.width = layer.style.height = "100%";
      // le vérifié de Roblox : une pastille bleue et sa coche blanche
      if (kind === "verified") layer.style.color = i ? "#fff" : "#0066ff";
      e.append(layer);
    });
    return e;
  }
  function one(kind, size) {
    const d = DRAW[kind];
    if (!d) return null;
    const own = real(kind, size);
    if (own) return own;
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("width", size || "1em");
    s.setAttribute("height", size || "1em");
    s.setAttribute("class", "rsb rsb-" + kind);
    s.setAttribute("role", "img");
    s.setAttribute("aria-label", tip(kind));
    s.setAttribute("style", "display:inline-block;vertical-align:-0.12em;margin-left:0.25em;flex:none;width:" + (size || "1em") + ";height:" + (size || "1em"));
    s.innerHTML = "<title>" + tip(kind) + "</title>" + d[0];
    return s;
  }
  // flags : { verified, admin, plus, premium, owner } ; renvoie les badges présents, dans l'ordre de Roblox
  const list = (flags, size) => ["verified", "plus", "premium", "admin", "owner"].filter((k) => flags && flags[k]).map((k) => one(k, size));
  const limited = (u) => {
    const e = document.createElement("span");
    e.setAttribute("style", "display:inline-flex;align-items:center;gap:3px;font:800 10px/1 Arial,sans-serif;font-style:normal;color:#fff;background:#0f8f45;border-radius:4px;padding:3px 5px");
    e.textContent = "LIMITED";
    if (u) {
      const y = document.createElement("span");
      y.setAttribute("style", "background:#ffd83d;color:#111;border-radius:3px;padding:0 3px;font-weight:900");
      y.textContent = "U";
      e.append(y);
    }
    return e;
  };
  window.RSBadges = { one, list, limited };
})();
