// Au survol d'un jeu (accueil, découverte, favoris…) : nom complet, épingler, masquer, serveurs et Jouer.
// Les boutons sont posés par-dessus la vignette sans toucher à la page de Roblox (React la reconstruit).
// Les jeux épinglés forment une rangée sur l'accueil ; les masqués disparaissent des listes.
(() => {
  "use strict";
  const TILE = ".sdui-game-tile, .game-card-container";
  const THUMB = ".sdui-tile-image-container, .game-card-thumb-container";
  let opts = {}, pins = [], hidden = [], cur = null, over = null, leaveTimer = 0, toastTimer = 0, rowSig = "";
  const on = () => opts.gameTiles !== false;
  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false })); } catch (e) { res({ ok: false }); }
  });
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === false || v == null) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    e.append(...kids.flat().filter((x) => x !== false && x != null && x !== ""));
    return e;
  }
  const ICON = {
    pin: "M16 9V4h1a1 1 0 0 0 0-2H7a1 1 0 0 0 0 2h1v5a3 3 0 0 1-3 3v2h6v7l1 1 1-1v-7h6v-2a3 3 0 0 1-3-3z",
    x: "M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z",
    servers: "M4 4h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm0 9h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1zm2-6v1h3V7zm0 9v1h3v-1z",
    play: "M8 5v14l11-7z",
  };
  function icon(name) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", ICON[name]); s.append(p);
    return s;
  }
  const BTN_CSS = `
    *{box-sizing:border-box}
    button{all:unset;box-sizing:border-box;pointer-events:auto;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px;height:28px;min-width:28px;border-radius:14px;background:rgba(12,13,15,.82);color:#fff;font:700 12px "Builder Sans",Arial,sans-serif;border:1px solid rgba(255,255,255,.18)}
    button:hover{background:#2c2f33}button:focus-visible{outline:2px solid #8fb0ff}
    button svg{width:15px;height:15px;fill:currentColor}
    button.on{background:#ff8a3d;color:#1a1a1a}
    button.play{background:#2fb35a;border-color:transparent;padding:0 12px}button.play:hover{filter:brightness(1.12)}
  `;

  // ---------- jeu d'une vignette ----------
  function gameOf(tile) {
    const a = tile.querySelector('a[href*="/games/"]') || tile.closest('a[href*="/games/"]');
    if (!a) return null;
    const m = a.getAttribute("href").match(/\/games\/(\d+)/);
    if (!m) return null;
    const title = tile.querySelector(".game-card-name");
    const name = a.getAttribute("aria-label") || (title && (title.getAttribute("title") || title.textContent)) || "";
    return { id: Number(m[1]), name: name.trim() };
  }
  const play = (g) => window.postMessage({ rsuiviPlay: g.id }, location.origin);
  const servers = (g) => { location.href = "/games/" + g.id + "/-#!/game-instances"; };
  const pinned = (id) => pins.some((p) => p.id === id);
  function togglePin(g) {
    pins = pinned(g.id) ? pins.filter((p) => p.id !== g.id) : pins.concat({ id: g.id, name: g.name }).slice(-24);
    chrome.storage.local.set({ pinnedGames: pins });
    drawRow();
  }
  function setHidden(list) {
    hidden = list;
    chrome.storage.local.set({ hiddenGames: hidden });
    hideStyle();
  }
  function hideGame(g) {
    close();
    setHidden(hidden.filter((x) => x.id !== g.id).concat({ id: g.id, name: g.name }).slice(-200));
    toast((g.name || t("Ce jeu")) + t(" est masqué."), () => setHidden(hidden.filter((x) => x.id !== g.id)));
  }
  function toast(text, undo) {
    clearTimeout(toastTimer);
    const old = document.getElementById("rsuivi-toast");
    if (old) old.remove();
    const host = el("div", { id: "rsuivi-toast" });
    host.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483100;";
    const root = host.attachShadow({ mode: "open" });
    root.append(el("style", {}, BTN_CSS + 'div{display:flex;gap:12px;align-items:center;padding:8px 8px 8px 16px;border-radius:20px;background:#1c1e20;color:#fff;font:13px "Builder Sans",Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.5);white-space:nowrap}button{padding:0 12px}'),
      el("div", {}, text, el("button", { type: "button", onclick: () => { undo(); host.remove(); } }, t("Annuler"))));
    document.body.append(host);
    toastTimer = setTimeout(() => host.remove(), 6000);
  }

  // ---------- boutons par-dessus la vignette ----------
  function close() {
    clearTimeout(leaveTimer);
    if (over) over.remove();
    over = null; cur = null;
  }
  function open(tile) {
    const g = gameOf(tile), thumb = tile.querySelector(THUMB);
    if (!g || !thumb) return close();
    close();
    const r = thumb.getBoundingClientRect();
    if (r.width < 90 || r.height < 70) return;
    cur = tile;
    const host = el("div", { id: "rsuivi-tile" });
    host.style.cssText = "position:fixed;z-index:1000;pointer-events:none;left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:" + r.height + "px;";
    const root = host.attachShadow({ mode: "open" });
    const small = r.width < 140;
    const pin = el("button", { type: "button", title: pinned(g.id) ? t("Détacher") : t("Épingler sur l'accueil"), class: pinned(g.id) ? "on" : "", onclick: () => {
      togglePin(g);
      pin.className = pinned(g.id) ? "on" : "";
      pin.title = pinned(g.id) ? t("Détacher") : t("Épingler sur l'accueil");
      if (isHome()) close(); // la rangée « Épinglés » décale la page : les boutons ne seraient plus sur le jeu
    } }, icon("pin"));
    root.append(el("style", {}, BTN_CSS + `
      .tl{position:absolute;left:6px;top:6px;display:flex;gap:6px}
      .br{position:absolute;right:6px;bottom:6px;display:flex;gap:6px}
      .tip{position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);max-width:280px;width:max-content;padding:5px 10px;border-radius:8px;background:#111214;color:#fff;font:600 12px "Builder Sans",Arial,sans-serif;text-align:center;box-shadow:0 4px 14px rgba(0,0,0,.45)}
    `),
      g.name ? el("div", { class: "tip" }, g.name) : "",
      el("div", { class: "tl" }, pin, el("button", { type: "button", title: t("Masquer ce jeu"), onclick: () => hideGame(g) }, icon("x"))),
      el("div", { class: "br" },
        el("button", { type: "button", title: t("Voir les serveurs"), onclick: () => servers(g) }, icon("servers")),
        el("button", { type: "button", class: "play", title: t("Jouer"), onclick: () => play(g) }, icon("play"), small ? "" : t("Jouer"))));
    host.addEventListener("mouseenter", () => clearTimeout(leaveTimer));
    document.body.append(host);
    over = host;
  }
  const mine = (node) => !!node && (node === over || (cur && cur.contains(node)));
  document.addEventListener("mouseover", (e) => {
    if (!on()) return;
    if (e.target === over) return clearTimeout(leaveTimer);
    const tile = e.target && e.target.closest ? e.target.closest(TILE) : null;
    if (!tile) return;
    clearTimeout(leaveTimer);
    if (tile !== cur) open(tile);
  });
  document.addEventListener("mouseout", (e) => {
    if (!over || !mine(e.target) || mine(e.relatedTarget)) return;
    clearTimeout(leaveTimer);
    leaveTimer = setTimeout(close, 120);
  });
  addEventListener("scroll", close, { passive: true, capture: true });
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  // ---------- jeux masqués ----------
  function hideStyle() {
    let style = document.getElementById("rsuivi-hidden-games");
    if (!style) { style = el("style", { id: "rsuivi-hidden-games" }); RS.hang(style); }
    const css = !on() ? "" : hidden.map((g) => {
      const a = 'a[href*="/games/' + Number(g.id) + '/"]';
      return "div.min-width-0:has(> div > .sdui-game-tile > " + a + "),.sdui-game-tile:has(> " + a + "),li:has(> .game-card-container > " + a + "),.game-card-container:has(> " + a + "){display:none!important}";
    }).join("");
    if (style.textContent !== css) style.textContent = css;
  }

  // ---------- rangée « Épinglés » de l'accueil ----------
  const ROW_CSS = `
    :host{all:initial;display:block;order:-2;width:100%;margin:0 0 16px}
    h2{margin:0 0 8px;font:700 20px "Builder Sans",Arial,sans-serif;color:var(--rs-fg,#f2f4f5)}
    .row{display:flex;gap:12px;overflow-x:auto;padding-bottom:4px;scrollbar-width:thin}
    .g{width:128px;flex:none}
    .pic{position:relative;width:128px;height:128px;border-radius:12px;overflow:hidden;background:var(--rs-hv2,#393b3d)}
    .pic a,.pic img{display:block;width:100%;height:100%}
    .tl,.br{position:absolute;display:flex;gap:6px;opacity:0;transition:opacity .12s}.tl{left:6px;top:6px}.br{right:6px;bottom:6px}
    .g:hover .tl,.g:hover .br,.g:focus-within .tl,.g:focus-within .br{opacity:1}
    .name{display:block;margin-top:5px;font:600 13px "Builder Sans",Arial,sans-serif;color:var(--rs-fg,#f2f4f5);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-decoration:none}
  `;
  const homeBox = () => { const f = document.querySelector(".sdui-home-friends-carousel"); return f && f.parentElement ? f.parentElement.parentElement : null; };
  const thumbs = {};
  async function drawRow() {
    const box = homeBox(), old = document.getElementById("rsuivi-pins");
    if (!box || !on() || !pins.length) { if (old) old.remove(); rowSig = ""; return; }
    const sig = JSON.stringify([pins, pins.map((p) => thumbs[p.id] || "")]);
    if (old && old.parentElement === box && sig === rowSig) return;
    rowSig = sig;
    const need = pins.map((p) => p.id).filter((id) => thumbs[id] === undefined);
    if (need.length) {
      need.forEach((id) => (thumbs[id] = ""));
      send({ type: "thumbs:get", p: need }).then((r) => { if (r.ok) { Object.assign(thumbs, r.p); drawRow(); } });
    }
    const host = el("div", { id: "rsuivi-pins", class: "rs-themed" });
    const root = host.attachShadow({ mode: "open" });
    root.append(el("style", {}, BTN_CSS + ROW_CSS), el("h2", {}, t("Épinglés")), el("div", { class: "row" }, pins.map((g) => el("div", { class: "g" },
      el("div", { class: "pic" },
        el("a", { href: "/games/" + g.id + "/-", title: g.name }, thumbs[g.id] ? el("img", { src: thumbs[g.id], alt: g.name }) : ""),
        el("div", { class: "tl" }, el("button", { type: "button", class: "on", title: t("Détacher"), onclick: () => togglePin(g) }, icon("pin"))),
        el("div", { class: "br" },
          el("button", { type: "button", title: t("Voir les serveurs"), onclick: () => servers(g) }, icon("servers")),
          el("button", { type: "button", class: "play", title: t("Jouer"), onclick: () => play(g) }, icon("play")))),
      el("a", { class: "name", href: "/games/" + g.id + "/-", title: g.name }, g.name || String(g.id))))));
    if (old) old.remove();
    box.append(host);
    if (RS.retheme) RS.retheme();
  }
  // les amis restent au-dessus des épinglés (les rangées de Roblox sont en « display:contents »)
  function orderStyle() {
    const style = document.getElementById("rsuivi-pins-style");
    if (!on() || !pins.length) { if (style) style.remove(); return; }
    if (style) return;
    RS.hang(el("style", { id: "rsuivi-pins-style" }, "div:has(> div > .sdui-home-friends-carousel) > div:has(> .sdui-home-friends-carousel) > *{order:-3!important}"));
  }
  const isHome = () => /^(\/[a-z]{2}(-[a-z]{2})?)?\/home/i.test(location.pathname);
  const tick = () => { try { orderStyle(); if (isHome()) drawRow(); } catch (e) { console.warn("[Roblox Suivi] jeux", e); } };

  function apply(r) {
    if (r.opts !== undefined) opts = r.opts || {};
    if (r.pinnedGames !== undefined) pins = r.pinnedGames || [];
    if (r.hiddenGames !== undefined) hidden = r.hiddenGames || [];
    if (!on()) close();
    hideStyle(); tick();
  }
  try {
    chrome.storage.local.get(["opts", "pinnedGames", "hiddenGames"]).then((r) => apply({ opts: r.opts || {}, pinnedGames: r.pinnedGames || [], hiddenGames: r.hiddenGames || [] }), () => {});
    chrome.storage.onChanged.addListener((ch) => {
      const r = {};
      for (const k of ["opts", "pinnedGames", "hiddenGames"]) if (ch[k]) r[k] = ch[k].newValue || (k === "opts" ? {} : []);
      if (Object.keys(r).length) apply(r);
    });
  } catch (e) { /* extension rechargée */ }
  setInterval(tick, 1500);
})();
