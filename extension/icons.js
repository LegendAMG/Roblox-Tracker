// Les vraies icônes de Roblox, reprises de sa feuille de style : chaque classe .icon-regular-x / .icon-filled-x
// définit --svg. On les lit à la volée, on les garde pour l'affichage suivant ; nos dessins ne servent qu'en attendant.
(() => {
  "use strict";
  if (window.RSIcons) return;
  const KEY = "rsIcons", OK = /^url\((["']?)data:image\/svg\+xml[,;]/, OWN = /^url\("chrome-extension:\/\/[a-z]+\/[^"()]+"\)$/;
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
  const wanted = new Set(), checked = new Set();
  let waiting = [], timer = 0, tries = 0;

  function paint(n, url) {
    n.replaceChildren();
    const s = n.style;
    s.width = s.height = n.dataset.size;
    s.backgroundColor = "currentColor";
    s.webkitMaskImage = s.maskImage = url;
    s.webkitMaskSize = s.maskSize = "100% 100%";
    s.webkitMaskRepeat = s.maskRepeat = "no-repeat";
  }
  function read(name) {
    const probe = document.createElement("span");
    probe.className = "icon icon-" + name + (name.includes("ropro") ? " ropro-sidebar-glyph" : "");
    probe.style.display = "none";
    (document.body || document.documentElement).append(probe);
    // l'image de RoPro n'est posée que sur ses propres boutons : on la lit sur celui qui est dans la page
    const css = getComputedStyle((name.includes("ropro") && document.querySelector(".ropro-sidebar-glyph.icon-" + name)) || probe);
    const v = css.getPropertyValue("--svg").trim();
    // les entrées ajoutées par RoPro ont leur image à lui, posée en masque
    const mask = name.includes("ropro") ? css.maskImage || css.webkitMaskImage || "" : "";
    probe.remove();
    return OK.test(v) ? v : OWN.test(mask) ? mask : "";
  }
  // la feuille de style de Roblox arrive après nos blocs : on repasse quelques fois, pas indéfiniment
  function refresh() {
    timer = 0; tries++;
    let changed = false;
    for (const name of wanted) {
      if (checked.has(name)) continue;
      const v = read(name);
      if (!v) continue;
      checked.add(name);
      if (cache[name] !== v) { cache[name] = v; changed = true; }
    }
    waiting = waiting.filter(([name, n]) => (cache[name] ? (paint(n, cache[name]), false) : true));
    if (changed) try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) {}
    if (checked.size < wanted.size && tries < 30) schedule(tries < 10 ? 150 : 700);
    else if (tries >= 30) waiting = waiting.slice(-100);
  }
  function schedule(ms) { if (!timer) timer = setTimeout(refresh, ms); }
  addEventListener("load", () => { tries = 0; schedule(50); }, { once: true });

  // name : la fin de la classe de Roblox (« regular-house », « filled-premium »)
  function make(name, size, fallback) {
    const n = document.createElement("span"), box = size || "1em";
    n.className = "rsi";
    n.setAttribute("aria-hidden", "true");
    n.dataset.size = box;
    n.style.cssText = "display:inline-block;flex:none;vertical-align:-0.15em;height:" + box;
    if (!wanted.has(name)) { wanted.add(name); tries = Math.min(tries, 20); schedule(40); }
    if (cache[name]) paint(n, cache[name]);
    else { if (fallback) n.append(fallback); waiting.push([name, n]); }
    return n;
  }
  // « R$ 1 000 » : le « R$ » devient le logo Robux
  function robux(text) {
    if (typeof text !== "string" || !text.includes("R$")) return text;
    const s = document.createElement("span");
    text.split("R$").forEach((part, i) => {
      if (i) { const logo = make("regular-robux", "1em", document.createTextNode("R$")); logo.removeAttribute("aria-hidden"); logo.setAttribute("role", "img"); logo.setAttribute("aria-label", "Robux"); s.append(logo); }
      s.append(part);
    });
    return s;
  }
  window.RSIcons = { make, robux, has: (name) => !!cache[name] };
})();
