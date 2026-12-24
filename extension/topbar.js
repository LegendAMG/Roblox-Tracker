// Barre du haut à nous : logo, liens, recherche et boutons dessinés à la place exacte de ceux de Roblox, d'après la dernière
// visite (gardée dans la page), donc visibles dès le premier affichage. Quand ceux de Roblox arrivent, ils passent dessous,
// transparents : un clic sur une cloche, les Robux, l'engrenage ou ton compte reste le leur (mêmes menus).
// La recherche est entièrement la nôtre : joueurs et jeux s'affichent pendant que tu tapes.
(() => {
  "use strict";
  if (window.__rsTop || window.top !== window) return;
  window.__rsTop = true;

  const KEY = "rsTop";
  const html = document.documentElement;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } };
  let C = read();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) {} };
  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false })); } catch (e) { res({ ok: false }); }
  });

  // chaque élément remplacé : où est celui de Roblox ; « thru » = le clic reste le sien (menus, carte au survol)
  const SLOTS = {
    logo: { sel: "#nav-logo-link", href: "/home" },
    charts: { sel: "#nav-charts-md-link", href: "/charts" },
    market: { sel: "#nav-marketplace-md-link", href: "/catalog" },
    create: { sel: "#header-develop-md-link", href: "https://create.roblox.com/" },
    robux: { sel: "#header #navigation-robux-container a, #header .navigation-robux-container a", href: "/upgrades/robux" },
    search: { sel: "#navbar-search-input" },
    account: { sel: "#header li.age-bracket-label a", href: "/users/profile", thru: true },
    bell: { sel: "#navbar-stream button", thru: true },
    rbx: { sel: "#navbar-robux button", thru: true },
    gear: { sel: "#navbar-settings button", thru: true },
  };

  let host = null, root = null, layer = null, ui = {}, loaded = false, syncT = 0, watch = null, domWatch = null, watched = null, pending = "";

  const meta = () => document.querySelector('meta[name="user-data"]');
  // la page Avatar de Roblox n'a pas la balise « user-data » : on reprend l'identifiant vu sur les autres pages (si on est bien connecté)
  const myId = () => { const m = meta(); const id = m ? Number(m.getAttribute("data-userid")) || 0 : 0; return id || (document.body && document.body.classList.contains("logged-in") && Number(C.uid)) || 0; };
  const okImg = (u) => typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.(rbxcdn\.com|roblox\.com)\//i.test(u);
  // pas un simple nombre : un objet range les clés numériques de la plus petite à la plus grande, et le ménage
  // (les 4 dernières largeurs vues) effaçait alors la largeur la plus étroite à peine enregistrée
  const widthKey = () => "w" + window.innerWidth;
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === false || v == null) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...kids.flat().filter((x) => x !== false && x != null && x !== ""));
    return e;
  }
  const svg = (inner) => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "1.9"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    s.innerHTML = inner;
    return s;
  };
  const ICO = {
    search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0"/>',
    rbx: '<path d="M12 2.500 20.500 7.300v9.400L12 21.500l-8.500-4.800V7.300zM9 9h6v6H9z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100"/><circle cx="12" cy="12" r="7"/>',
  };

  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box}[hidden]{display:none!important}
    .x{position:fixed;display:flex;align-items:center;justify-content:center;gap:6px;font:700 14px/1 "Builder Sans",Arial,sans-serif;white-space:nowrap;text-decoration:none;color:inherit;border-radius:8px;background:transparent}
    a.x:hover,.x.hov{background:rgba(127,127,127,.2)}
    a.x:focus-visible{outline:2px solid #8fb0ff;outline-offset:-2px}
    a.x.on{box-shadow:inset 0 -2px 0 currentColor;border-radius:8px 8px 0 0}
    .x.thru{pointer-events:none}
    .logo{justify-content:flex-start}.logo i{display:block;width:118px;height:30px;background-repeat:no-repeat;background-size:contain;background-position:left center}
    .logo b{font:900 20px/1 Arial,sans-serif;letter-spacing:.02em}
    svg{width:21px;height:21px;flex:none}
    .av{width:26px;height:26px;border-radius:50%;background:rgba(127,127,127,.3);display:block;object-fit:cover}
    .n{font:800 10px/15px Arial,sans-serif;min-width:15px;height:15px;padding:0 4px;border-radius:8px;background:#335fff;color:#fff;position:absolute;top:2px;right:0;text-align:center}
    .srch{position:fixed;display:flex;align-items:center;gap:8px;padding:0 10px;border-radius:8px;background:rgba(127,127,127,.18);border:1px solid rgba(127,127,127,.3)}
    .srch:focus-within{border-color:#8fb0ff}
    .srch svg{width:17px;height:17px;opacity:.7}
    .srch input{all:unset;flex:1;min-width:0;font:500 14px/1.2 "Builder Sans",Arial,sans-serif;color:inherit;cursor:text}
    .drop{position:fixed;max-height:calc(100vh - 60px);overflow-y:auto;padding:6px;border-radius:12px;background:var(--bg,#1b1d1f);border:1px solid rgba(127,127,127,.35);box-shadow:0 12px 34px rgba(0,0,0,.45);font:600 14px/1.25 "Builder Sans",Arial,sans-serif}
    .drop a{display:flex;align-items:center;gap:12px;padding:7px 10px;border-radius:8px;text-decoration:none;color:inherit;min-width:0}
    .drop a.sel,.drop a:hover{background:rgba(127,127,127,.24)}
    .drop img,.drop i{width:40px;height:40px;flex:none;border-radius:50%;background:rgba(127,127,127,.25);object-fit:cover;display:block}.drop .g img,.drop .g i{border-radius:9px}
    .drop .tx{min-width:0;display:flex;flex-direction:column}.drop .tx b,.drop .tx small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.drop .tx small{opacity:.65;font-size:12px}
    .drop .hd{padding:8px 10px 4px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;opacity:.6}
    .drop .more{padding:9px 10px;font-weight:700}
  `;

  // ---------- recherche ----------
  let term = "", found = { users: [], games: [], term: "" }, timer = 0, seq = 0, sel = -1;
  const kw = () => encodeURIComponent(term);
  function rows() {
    const out = [];
    if (found.users.length) out.push({ hd: t("Joueurs") }, ...found.users.map((u) => ({ href: "/users/" + u.id + "/profile", img: u.thumb, verified: u.verified, name: u.displayName || u.name, sub: "@" + u.name + (u.banned ? " · " + t("Compte banni") : "") })));
    if (found.games.length) out.push({ hd: t("Jeux") }, ...found.games.map((g) => ({ href: "/games/" + g.p + "/-", img: g.i, name: g.n, sub: g.pc > 0 ? g.pc.toLocaleString() + " " + t("joueurs") : "", cls: "g" })));
    out.push({ hd: t("Chercher partout") },
      { more: true, href: "/discover/?Keyword=" + kw(), name: t("Dans les jeux") },
      { more: true, href: "/search/users?keyword=" + kw(), name: t("Dans les joueurs") },
      { more: true, href: "/catalog?Keyword=" + kw(), name: t("Dans la boutique") },
      { more: true, href: "/search/communities?keyword=" + kw(), name: t("Dans les communautés") });
    return out;
  }
  function drawDrop() {
    const open = !!term && root && root.activeElement === ui.input;
    ui.drop.hidden = !open;
    if (!open) return;
    let k = -1;
    ui.drop.replaceChildren(...rows().map((r) => {
      if (r.hd) return el("div", { class: "hd" }, r.hd);
      const i = ++k;
      if (r.more) return el("a", { class: "more" + (i === sel ? " sel" : ""), href: r.href }, r.name + " : « " + term + " »");
      return el("a", { class: (r.cls || "") + (i === sel ? " sel" : ""), href: r.href }, okImg(r.img) ? el("img", { src: r.img, alt: "" }) : el("i"), el("span", { class: "tx" }, el("b", {}, r.name, r.verified ? window.RSBadges.one("verified") : false), r.sub ? el("small", {}, r.sub) : ""));
    }));
  }
  function ask() {
    clearTimeout(timer);
    sel = -1;
    if (term.length < 3) { found = { users: [], games: [], term }; return drawDrop(); }
    drawDrop();
    timer = setTimeout(() => {
      const my = ++seq, q = term;
      found.term = "";
      send({ type: "users:search", term: q }).then((r) => { if (my !== seq) return; found.users = r.ok && Array.isArray(r.users) ? r.users : []; found.term = q; drawDrop(); if (pending === "enter") go(); });
      send({ type: "search:games", term: q }).then((r) => { if (my !== seq) return; found.games = r.ok && Array.isArray(r.games) ? r.games : []; drawDrop(); });
    }, 150);
  }
  // Entrée : la ligne choisie avec les flèches, sinon le premier joueur trouvé, sinon la recherche de jeux
  function go() {
    pending = "";
    if (!term) return;
    const links = [...ui.drop.querySelectorAll("a")];
    if (sel >= 0 && links[sel]) return location.assign(links[sel].getAttribute("href"));
    if (term.length >= 3 && found.term !== term) { pending = "enter"; return; }
    location.assign(found.users.length ? "/users/" + found.users[0].id + "/profile" : "/discover/?Keyword=" + kw());
  }
  function onKey(e) {
    if (e.isComposing) return;
    const n = ui.drop.querySelectorAll("a").length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (n) { sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + n + (sel < 0 && e.key === "ArrowUp" ? 1 : 0)) % n; drawDrop(); } }
    else if (e.key === "Enter") { e.preventDefault(); go(); }
    else if (e.key === "Escape") { ui.input.blur(); drawDrop(); }
  }

  // ---------- éléments ----------
  function build() {
    host = el("div", { id: "rsuivi-top" });
    host.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:1030";
    root = host.attachShadow({ mode: "open" });
    layer = el("div");
    for (const key in SLOTS) {
      if (key === "search") continue;
      const s = SLOTS[key];
      ui[key] = s.href ? el("a", { class: "x " + key, href: s.href, hidden: true }) : el("button", { type: "button", class: "x " + key, hidden: true, style: "border:0;color:inherit;cursor:pointer;padding:0" });
      // pas encore de bouton Roblox derrière : on retient le clic et on le lui passe dès qu'il arrive
      if (!s.href) ui[key].addEventListener("click", () => { const o = document.querySelector(s.sel); if (o) o.click(); else pending = key; });
      layer.append(ui[key]);
    }
    ui.input = el("input", { type: "search", "aria-label": t("Rechercher"), placeholder: t("Rechercher"), autocomplete: "off", spellcheck: "false",
      oninput: () => { term = ui.input.value.trim().slice(0, 40); ask(); }, onkeydown: onKey, onfocus: () => drawDrop(), onblur: () => setTimeout(drawDrop, 180) });
    ui.search = el("div", { class: "srch", hidden: true }, window.RSIcons.make("regular-magnifying-glass", "17px", svg(ICO.search)), ui.input);
    ui.drop = el("div", { class: "drop", hidden: true, onmousedown: (e) => e.preventDefault() });
    layer.append(ui.search, ui.drop);
    root.append(el("style", {}, CSS), layer);
    // les touches tapées ici ne doivent pas déclencher les raccourcis de la page
    for (const type of ["keydown", "keyup", "keypress"]) host.addEventListener(type, (e) => e.stopPropagation());
    document.body.append(host);
    host.dataset.at = Math.round(performance.now());
  }

  // tes badges : demandés par le menu de gauche (sidenav.js) et gardés dans la page
  const myFlags = () => { try { return (JSON.parse(localStorage.getItem("rsSide") || "{}") || {}).flags || {}; } catch (e) { return {}; } };
  function content(key, data) {
    const e = ui[key];
    const sig = JSON.stringify([data, key === "account" ? myFlags() : 0, location.pathname]);
    if (e.dataset.sig === sig) return;
    e.dataset.sig = sig;
    if (key === "logo") {
      const i = el("i");
      if (C.logo && C.logo.bg && C.logo.bg !== "none") { i.style.backgroundImage = C.logo.bg; i.style.backgroundSize = C.logo.size || "contain"; i.style.backgroundPosition = C.logo.pos || "left center"; }
      e.setAttribute("aria-label", "Roblox");
      e.replaceChildren(C.logo && C.logo.bg && C.logo.bg !== "none" ? i : el("b", {}, "ROBLOX"));
    } else if (key === "account") e.replaceChildren(okImg(data.head) ? el("img", { class: "av", src: data.head, alt: "" }) : el("i", { class: "av" }), el("span", {}, data.text || "", window.RSBadges.list(myFlags())));
    else if (key === "bell") e.replaceChildren(window.RSIcons.make("regular-bell", "21px", svg(ICO.bell)), data.text ? el("span", { class: "n" }, data.text) : "");
    else if (key === "rbx") e.replaceChildren(window.RSIcons.make("regular-robux", "21px", svg(ICO.rbx)), el("span", {}, data.text || ""));
    else if (key === "gear") e.replaceChildren(window.RSIcons.make("regular-gear", "21px", svg(ICO.gear)));
    else {
      e.textContent = data.text || "";
      const here = location.pathname;
      const base = { charts: "/charts", market: "/catalog", robux: "/upgrades/robux" }[key];
      e.classList.toggle("on", !!base && (here === base || here.startsWith(base + "/")));
    }
    if (key === "bell") e.setAttribute("aria-label", "Notifications");
    if (key === "gear") e.setAttribute("aria-label", t("Réglages"));
    if (key === "rbx") e.setAttribute("aria-label", "Robux " + (data.text || ""));
  }

  // ---------- lecture de la barre de Roblox et placement ----------
  function readOriginals() {
    const rects = {}, texts = {}, seen = {};
    for (const key in SLOTS) {
      const o = document.querySelector(SLOTS[key].sel);
      if (!o) continue;
      seen[key] = o;
      const r = o.getBoundingClientRect();
      if (getComputedStyle(o).display === "none" || r.width < 8 || r.height < 8) { rects[key] = null; continue; }
      rects[key] = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
      const own = (o.innerText || o.textContent).replace(/\s+/g, " ").trim().slice(0, 40);
      if (key === "account") { const img = o.querySelector("img"); texts[key] = { text: own, head: img && okImg(img.src) ? img.src : (C.texts && C.texts.account && C.texts.account.head) || "" }; }
      else texts[key] = { text: own };
      if (key === "logo") {
        const i = [o, ...o.querySelectorAll("*")].find((n) => getComputedStyle(n).backgroundImage !== "none" && n.getBoundingClientRect().width > 20);
        if (i) { const s = getComputedStyle(i); C.logo = { bg: s.backgroundImage, size: s.backgroundSize, pos: s.backgroundPosition }; }
      }
    }
    return { rects, texts, seen };
  }
  function sync() {
    if (C.off) { if (host) host.style.display = "none"; for (const k in SLOTS) html.classList.remove("rs-t-" + k); return; }
    const uid = myId();
    if (!uid || !document.body) return;
    // React peut retirer notre barre quand il reprend la page : on la remet
    if (host && !host.isConnected) { host = null; root = null; layer = null; ui = {}; }
    if (!loaded && !document.getElementById("content") && !(document.querySelector("#navbar-settings button") && document.querySelector("#navbar-search-input"))) return; // les bords arrivent avec le centre de la page
    const found = readOriginals();
    // barre de Roblox à moitié construite : ses places vont encore bouger, on garde celles de la dernière visite
    const complete = loaded || !!(found.seen.gear && found.seen.search);
    const rects = complete ? found.rects : {}, texts = complete ? found.texts : {}, seen = complete ? found.seen : {};
    const w = widthKey();
    if (C.uid !== uid) { C.uid = uid; C.texts = {}; }
    if (Object.keys(seen).length) {
      const before = JSON.stringify([C.byW, C.texts, C.color, C.bg]);
      C.byW = C.byW || {};
      const known = Object.assign({}, C.byW[w] || {}, rects);
      delete C.byW[w]; C.byW[w] = known;
      for (const k of Object.keys(C.byW).slice(0, -4)) delete C.byW[k];
      C.texts = Object.assign({}, C.texts, texts);
      const link = seen.create || seen.charts, head = document.getElementById("header");
      if (link) C.color = getComputedStyle(link).color;
      if (head) { const bg = getComputedStyle(head).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(bg)) C.bg = bg; }
      if (JSON.stringify([C.byW, C.texts, C.color, C.bg]) !== before) save();
    }
    const slots = (C.byW && C.byW[w]) || null;
    if (!slots) return;
    // pages récentes de Roblox (éditeur d'avatar) : React reprend toute la page, on attend qu'il ait fini
    if (!host && !loaded && !complete && (document.getElementById("__next") || /\/my\/avatar/i.test(location.pathname))) return;
    if (!host) build();
    host.style.display = "";
    layer.style.color = C.color || "#f7f7f8";
    for (const key in SLOTS) {
      const real = !!seen[key];
      // après le chargement, un élément que la page n'a pas n'est pas dessiné
      const r = real ? rects[key] : loaded ? null : slots[key];
      const e = ui[key];
      e.hidden = !r;
      html.classList.toggle("rs-t-" + key, !!r);
      if (!r) continue;
      e.style.left = r[0] + "px"; e.style.top = r[1] + "px"; e.style.width = r[2] + "px"; e.style.height = r[3] + "px";
      if (key === "search") continue;
      e.classList.toggle("thru", !!SLOTS[key].thru && real);
      content(key, (C.texts && C.texts[key]) || {});
    }
    const s = slots.search;
    if (s) { ui.drop.style.left = s[0] + "px"; ui.drop.style.top = s[1] + s[3] + 6 + "px"; ui.drop.style.width = Math.max(320, s[2]) + "px"; }
    ui.drop.style.setProperty("--bg", C.bg || "#1b1d1f");
    if (pending && pending !== "enter" && seen[pending]) { const o = seen[pending]; pending = ""; setTimeout(() => o.click(), 30); }
  }
  function later() { clearTimeout(syncT); syncT = setTimeout(sync, 50); }

  // ---------- mise en place ----------
  function hover(ev, on) {
    for (const key of ["account", "bell", "rbx", "gear"]) if (ui[key] && ev.target && ev.target.closest && ev.target.closest(SLOTS[key].sel)) ui[key].classList.toggle("hov", on);
  }
  function watchHeader() {
    const head = document.getElementById("header");
    if (!head || watched === head) return;
    if (watch) watch.disconnect();
    watched = head;
    watch = new MutationObserver(later);
    watch.observe(head, { childList: true, subtree: true, characterData: true });
  }
  function start() {
    const style = document.createElement("style");
    style.id = "rsuivi-top-css";
    // transparents mais toujours là : les clics et les menus restent ceux de Roblox ; sa recherche, elle, est remplacée
    style.textContent = Object.keys(SLOTS).filter((k) => k !== "search").map((k) => SLOTS[k].sel.split(",").map((one) => "html.rs-t-" + k + " " + one.trim()).join(",") + "{opacity:0!important}").join("") +
      "html.rs-t-search #header .input-group{visibility:hidden!important}";
    RS.hang(style);
    domWatch = new MutationObserver(() => {
      watchHeader();
      if (!host) { if (document.getElementById("content")) sync(); }
      else if (document.getElementById("header")) later();
    });
    domWatch.observe(html, { childList: true, subtree: true });
    watchHeader();
    sync();
    window.addEventListener("load", () => {
      later();
      setTimeout(() => { loaded = true; if (domWatch) { domWatch.disconnect(); domWatch = null; } watchHeader(); sync(); }, 4000);
    }, { once: true });
    window.addEventListener("resize", later);
    window.addEventListener("popstate", later);
    document.addEventListener("mouseover", (e) => hover(e, true), { capture: true, passive: true });
    document.addEventListener("mouseout", (e) => hover(e, false), { capture: true, passive: true });
    setInterval(() => { if (!document.hidden) { watchHeader(); sync(); } }, 2000);
  }

  try {
    chrome.storage.local.get("opts").then((r) => { const off = !!(r.opts && r.opts.ownTop === false); if (off !== !!C.off) { C.off = off; save(); sync(); } }, () => {});
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { C.off = !!(ch.opts.newValue && ch.opts.newValue.ownTop === false); save(); sync(); } });
  } catch (e) {}
  start();
})();
