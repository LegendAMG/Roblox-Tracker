// Accueil à nous : même style que la page des amis. Les données viennent de Roblox (même requête que sa page) et la dernière version
// est gardée sur ton PC : la page s'affiche tout de suite, puis se met à jour. Si Roblox ne répond pas, un bouton redonne son accueil.
(() => {
  "use strict";
  if (window.__rsHome) return;
  window.__rsHome = true;
  if (!/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/home\/?$/i.test(location.pathname)) return;

  const html = document.documentElement;
  const MAXAGE = 7 * 86400000;
  let opts = {}, host = null, root = null, ui = {}, saved = null, D = null, pins = [], hidden = [];
  let started = false, optsReady = false, loading = false, fails = 0, lastFr = 0, haveSnap = false, rootGone = false;

  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false })); } catch (e) { res({ ok: false, error: "extension" }); }
  });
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
  const svg = (inner, cls) => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    if (cls) s.setAttribute("class", cls);
    s.innerHTML = inner;
    return s;
  };
  const ICO = {
    chev: '<path d="m9 6 6 6-6 6"/>',
    like: '<path d="M7 11v9H4v-9zM7 11l4-7c1.7 0 2.7 1.2 2.4 2.8L13 10h5.6c1.3 0 2.2 1.2 1.9 2.4l-1.5 6.2c-.2.8-1 1.4-1.9 1.4H7"/>',
    people: '<circle cx="9" cy="9" r="3"/><path d="M3.5 19c.6-3 2.7-4.6 5.5-4.6s4.9 1.6 5.5 4.6M16 6.5a3 3 0 0 1 0 5.6M18 14.8c1.6.6 2.7 2 3 4.2"/>',
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>',
    hide: '<path d="M3 3l18 18M10.6 6.2A9 9 0 0 1 12 6c5 0 8.5 4 9.5 6-.5 1-1.5 2.5-3 3.7M6.4 7.5C4.2 8.9 2.8 11 2.5 12c1 2 4.5 6 9.5 6 1.4 0 2.700-.3 3.800-.8"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.200L4 9M4 4v5h5M4 13a8 8 0 0 0 14.500 4.200L20 15M20 20v-5h-5"/>',
  };
  const okImg = (u) => typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.(rbxcdn\.com|roblox\.com)\//i.test(u);
  const fmtN = (n) => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M" : n >= 1000 ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "K" : String(n);
  const uidNow = () => { const m = document.querySelector('meta[name="user-data"]'); return m ? Number(m.getAttribute("data-userid")) || 0 : 0; };

  const CSS = `
    :host{all:initial;display:block}
    *{box-sizing:border-box}[hidden]{display:none!important}
    .wrap{font:13px/1.35 "Builder Sans",Arial,sans-serif;color:var(--rs-fg,#f2f4f5);padding:2px 0 40px}
    h1{margin:0 0 14px;font-size:28px;font-weight:800;display:flex;align-items:center;gap:12px}
    h1 button{all:unset;cursor:pointer;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);color:var(--rs-fg,#f2f4f5)}
    h1 button:hover{background:var(--rs-hv2,#393b3d)}h1 button svg{width:16px;height:16px}h1 button.spin svg{animation:sp .8s linear infinite}
    @keyframes sp{to{transform:rotate(360deg)}}
    .sec{margin:0 0 16px;padding:14px 16px 16px;border-radius:16px;background:color-mix(in srgb,var(--rs-bg,#16181a) 90%,transparent);border:1px solid var(--rs-bd,#3a3d40);content-visibility:auto;contain-intrinsic-size:auto 330px}
    .top{display:flex;gap:16px;align-items:flex-start}.left{flex:1 1 0;min-width:0}
    .rp{flex:none;width:560px;margin:0 0 16px;padding:14px 16px 10px;border-radius:16px;background:color-mix(in srgb,var(--rs-bg,#16181a) 90%,transparent);border:1px solid var(--rs-bd,#3a3d40);min-height:230px;color:var(--rs-fg,#f2f4f5)}
    @media(max-width:1250px){.top{flex-direction:column;align-items:stretch}.rp{width:auto;overflow-x:auto}}
    .hd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 10px}
    .hd h3{margin:0;font-size:19px;font-weight:800;display:flex;align-items:center;gap:6px}.hd h3 a{color:inherit;text-decoration:none;display:flex;align-items:center;gap:4px}.hd h3 a:hover{text-decoration:underline}
    .hd h3 svg{width:18px;height:18px;color:var(--rs-mut,#9a9c9e)}.hd h3 small{font-size:12px;font-weight:700;color:var(--rs-mut,#9a9c9e);margin-left:6px}
    .pg{display:flex;gap:8px}
    .pg button{all:unset;cursor:pointer;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);color:var(--rs-fg,#f2f4f5)}
    .pg button:hover:not(:disabled){background:var(--rs-hv2,#393b3d)}.pg button:disabled{opacity:.35;cursor:default}.pg button:focus-visible{outline:2px solid #8fb0ff}
    .pg button svg{width:16px;height:16px}.pg .prev svg{transform:rotate(180deg)}
    .sc{display:flex;gap:12px;overflow-x:auto;scrollbar-width:none;scroll-behavior:smooth;padding:2px 2px 14px;margin:0 -2px;overscroll-behavior-x:contain}
    .sc::-webkit-scrollbar{display:none}
    .sk{flex:none;width:170px;height:240px;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);animation:skp 1s ease-in-out infinite alternate}
    .sk.f{width:112px;height:150px}
    @keyframes skp{from{opacity:.45}to{opacity:1}}
    .g{position:relative;flex:none;width:170px;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);overflow:hidden;color:inherit;text-decoration:none;display:block}
    .g:hover{border-color:var(--rs-mut,#9a9c9e)}
    .g .im{position:relative;width:100%;aspect-ratio:1;background:var(--rs-hv2,#393b3d)}.g .im img{display:block;width:100%;height:100%;object-fit:cover}
    .g .tx{padding:9px 10px 10px}.g b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;font-size:13px;line-height:1.25;font-weight:800;min-height:32px}
    .g .st{display:flex;align-items:center;gap:12px;margin-top:6px;color:var(--rs-mut,#9a9c9e);font-size:12px;font-weight:700}.g .st span{display:flex;align-items:center;gap:4px}.g .st svg{width:13px;height:13px}
    .g .tb{position:absolute;inset:0 0 auto 0;display:flex;justify-content:space-between;padding:7px;opacity:0;transition:opacity .12s;pointer-events:none}
    .g:hover .tb,.g:focus-within .tb{opacity:1}
    .g .bt{all:unset;cursor:pointer;pointer-events:auto;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.66);color:#fff}
    .g .bt:hover{background:rgba(0,0,0,.88)}.g .bt.on{background:#ff8a3d;color:#1a1a1a}.g .bt svg{width:15px;height:15px}
    .g .pl{all:unset;cursor:pointer;position:absolute;left:50%;top:calc(50% - 8px);transform:translate(-50%,-50%);width:46px;height:46px;border-radius:50%;background:#2fb35a;color:#fff;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .12s;box-shadow:0 4px 14px rgba(0,0,0,.5)}
    .g .pl svg{width:22px;height:22px}.g:hover .pl,.g:focus-within .pl{opacity:1}.g .pl:hover{filter:brightness(1.12)}
    .fr{position:relative;flex:none;width:112px;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);padding:12px 8px 10px;text-align:center;color:inherit;text-decoration:none;display:block}
    .fr:hover{border-color:var(--rs-mut,#9a9c9e)}.fr.on{border-color:#02b757}
    .fr .ph{position:relative;width:72px;height:72px;margin:0 auto 7px}.fr .ph img,.fr .ph i{display:block;width:72px;height:72px;border-radius:50%;object-fit:cover;background:var(--rs-hv2,#393b3d)}
    .fr .dot{position:absolute;right:1px;bottom:1px;width:15px;height:15px;border-radius:50%;background:#7b7e82;border:2.5px solid var(--rs-hv,#2a2c2e)}.fr.on .dot{background:#02b757}.fr.ig .dot{background:#02b757}
    .fr b{display:block;font-size:12.5px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .fr small{display:block;margin-top:2px;color:var(--rs-mut,#9a9c9e);font-size:11px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fr.ig small{color:#6bd68a}
    .msg{background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);border-radius:14px;padding:18px;margin:0 0 20px;font-weight:700}
    .msg p{margin:0 0 12px}.msg .row{display:flex;gap:10px;flex-wrap:wrap}
    .b{all:unset;cursor:pointer;box-sizing:border-box;min-height:38px;padding:0 16px;display:flex;align-items:center;border-radius:10px;font-weight:800;font-size:12.5px;background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40)}
    .b:hover{background:var(--rs-hv2,#393b3d)}.b:focus-visible{outline:2px solid #8fb0ff}
  `;

  // ---------- construction ----------
  function build() {
    host = el("div", { id: "rsuivi-home", class: "rs-themed" });
    root = host.attachShadow({ mode: "open" });
    ui.refresh = el("button", { type: "button", title: t("Actualiser"), "aria-label": t("Actualiser"), onclick: () => refresh(true) }, svg(ICO.refresh));
    ui.msg = el("div", { class: "msg", hidden: true });
    ui.fr = el("div", { class: "sec" });
    ui.rows = el("div");
    // « Your Most Played » de RoPro : il cherche #HomeContainer + .home-header dans la page et s'y installe tout seul ;
    // on lui offre cette place (dans la page, pas dans l'ombre) et on l'affiche à droite des amis, seulement s'il est là
    const rpHead = el("div", { class: "home-header" });
    const rpBox = el("div", { id: "HomeContainer", slot: "ropro" }, rpHead);
    host.append(rpBox);
    ui.rp = el("div", { class: "rp", hidden: true }, el("slot", { name: "ropro" }));
    const rpCheck = () => { ui.rp.hidden = !rpHead.children.length; };
    new MutationObserver(rpCheck).observe(rpHead, { childList: true });
    root.append(el("style", {}, CSS), el("div", { class: "wrap" }, el("h1", {}, t("Accueil"), ui.refresh), ui.msg,
      el("div", { class: "top" }, el("div", { class: "left" }, ui.fr), ui.rp), ui.rows));
  }

  function skeleton() {
    ui.fr.replaceChildren(el("div", { class: "hd" }, el("h3", {}, t("Amis"))), el("div", { class: "sc" }, Array.from({ length: 12 }, () => el("div", { class: "sk f" }))));
    ui.rows.replaceChildren(...[0, 1, 2].map(() => el("div", { class: "sec" }, el("div", { class: "hd" }, el("h3", {}, " ")), el("div", { class: "sc" }, Array.from({ length: 10 }, () => el("div", { class: "sk" }))))));
  }

  function rowShell(title, href, count, sc) {
    const prev = el("button", { type: "button", class: "prev", "aria-label": t("Précédent"), onclick: () => sc.scrollBy({ left: -sc.clientWidth * 0.85 }) }, svg(ICO.chev));
    const next = el("button", { type: "button", class: "next", "aria-label": t("Suivant"), onclick: () => sc.scrollBy({ left: sc.clientWidth * 0.85 }) }, svg(ICO.chev));
    const upd = () => { prev.disabled = sc.scrollLeft < 4; next.disabled = sc.scrollLeft + sc.clientWidth >= sc.scrollWidth - 4; };
    sc.addEventListener("scroll", upd, { passive: true });
    setTimeout(upd, 60); setTimeout(upd, 600);
    const h3 = el("h3", {}, href ? el("a", { href }, title, svg(ICO.chev)) : title, count != null ? el("small", {}, "(" + count + ")") : false);
    return el("div", { class: "hd" }, h3, el("div", { class: "pg" }, prev, next));
  }

  const pinned = (p) => pins.some((x) => x.id === p);
  const isHidden = (p) => hidden.some((x) => x.id === p);
  function saveLists() { try { chrome.storage.local.set({ pinnedGames: pins, hiddenGames: hidden }); } catch (e) {} }
  const gamesOn = () => opts.gameTiles !== false;

  function gameCard(g, icon, eager) {
    const tot = g.up + g.dn;
    const a = el("a", { class: "g", href: "/games/" + g.p + "/", title: g.n });
    const im = el("div", { class: "im" });
    if (okImg(icon)) im.append(el("img", { src: icon, alt: "", loading: eager ? "eager" : "lazy", decoding: "async" }));
    const tb = gamesOn() ? el("div", { class: "tb" },
      el("button", { type: "button", class: "bt" + (pinned(g.p) ? " on" : ""), title: pinned(g.p) ? t("Désépingler") : t("Épingler"), onclick: (ev) => { ev.preventDefault(); ev.stopPropagation(); pins = pinned(g.p) ? pins.filter((x) => x.id !== g.p) : pins.concat({ id: g.p, name: g.n }).slice(-24); saveLists(); drawGames(); } }, svg(ICO.pin)),
      el("button", { type: "button", class: "bt", title: t("Masquer ce jeu"), onclick: (ev) => { ev.preventDefault(); ev.stopPropagation(); hidden = hidden.filter((x) => x.id !== g.p).concat({ id: g.p, name: g.n }).slice(-200); saveLists(); drawGames(); } }, svg(ICO.hide))) : false;
    const pl = el("button", { type: "button", class: "pl", title: t("Jouer"), "aria-label": t("Jouer"), onclick: (ev) => { ev.preventDefault(); ev.stopPropagation(); window.postMessage({ rsuiviPlay: g.p }, location.origin); } }, svg(ICO.play));
    im.append(tb || "", pl);
    a.append(im, el("div", { class: "tx" }, el("b", {}, g.n),
      el("div", { class: "st" }, tot > 0 ? el("span", {}, svg(ICO.like), Math.round(g.up / tot * 100) + "%") : false, g.pc > 0 ? el("span", {}, svg(ICO.people), fmtN(g.pc)) : false)));
    return a;
  }

  function friendTile(f) {
    const on = f.p === 1 || f.p === 3, ig = f.p === 2;
    const status = ig ? (f.loc || t("En jeu")) : on ? t("En ligne") : t("Hors ligne");
    const a = el("a", { class: "fr" + (on || ig ? " on" : "") + (ig ? " ig" : ""), href: "/users/" + f.id + "/profile" },
      el("div", { class: "ph" }, okImg(f.h) ? el("img", { src: f.h, alt: "", loading: "eager", decoding: "async" }) : el("i"), el("span", { class: "dot" })),
      el("b", {}, f.d || f.n, f.v ? window.RSBadges.one("verified") : false), el("small", {}, status));
    // carte au survol (jeu, serveur, compteurs) : celle de friendcard.js, comme sur l'accueil de Roblox
    a.addEventListener("mouseenter", () => { if (window.RS && RS.friendCard) RS.friendCard.over({ id: f.id, name: f.n, display: f.d || f.n, thumb: f.h, type: f.p, seen: f.seen }, a, { below: true, chat: true }); });
    a.addEventListener("mouseleave", () => { if (window.RS && RS.friendCard) RS.friendCard.leave(); });
    return a;
  }

  // fait suivre la position de défilement quand une rangée est redessinée
  function keepScroll(box, build) {
    const old = [...box.querySelectorAll(".sc")].map((s) => s.scrollLeft);
    build();
    box.querySelectorAll(".sc").forEach((s, i) => { if (old[i]) { s.style.scrollBehavior = "auto"; s.scrollLeft = old[i]; s.style.scrollBehavior = ""; } });
  }

  function drawFriends() {
    keepScroll(ui.fr, () => {
      const list = (D && D.friends) || [];
      if (!list.length) { ui.fr.replaceChildren(); return; }
      const sc = el("div", { class: "sc" }, list.map(friendTile));
      ui.fr.replaceChildren(rowShell(t("Amis"), "/users/" + D.uid + "/friends", D.total || list.length, sc), sc);
    });
  }

  function drawGames() {
    if (!D || !D.sorts) return;
    keepScroll(ui.rows, () => {
      const out = [];
      // « Continue » (les jeux repris) passe en premier, avant les épinglés et les autres rangées
      const isCont = (s) => /^(continue|continuer|reprendre|pick up where)/i.test(String(s.name || "").trim());
      const sorts = [...D.sorts.filter(isCont), ...D.sorts.filter((s) => !isCont(s))];
      let pinsAt = -1, contAt = -1;
      if (gamesOn() && pins.length) {
        const sc = el("div", { class: "sc" }, pins.map((p) => gameCard({ p: p.id, n: p.name || "", up: 0, dn: 0, pc: 0 }, (D.pinIcons || {})[p.id], true)));
        pinsAt = out.length;
        out.push(el("div", { class: "sec" }, rowShell(t("Épinglés"), null, pins.length, sc), sc));
      }
      let first = true;
      for (const s of sorts) {
        const games = s.games.filter((g) => !gamesOn() || !isHidden(g.p));
        if (!games.length) continue;
        const sc = el("div", { class: "sc" }, games.map((g, i) => gameCard(g, D.icons[g.u], first && i < 10)));
        if (isCont(s) && contAt < 0) contAt = out.length;
        out.push(el("div", { class: "sec" }, rowShell(s.name, null, null, sc), sc));
        first = false;
      }
      // les épinglés suivent « Continue » s'il y en a un
      if (pinsAt === 0 && contAt > 0) out.splice(contAt, 0, out.shift());
      ui.rows.replaceChildren(...out);
    });
  }

  function showError(text) {
    ui.msg.hidden = false;
    ui.msg.replaceChildren(el("p", {}, text), el("div", { class: "row" },
      el("button", { class: "b", type: "button", onclick: () => { fails = 0; refresh(true); } }, t("Réessayer")),
      el("button", { class: "b", type: "button", onclick: giveUp }, t("Utiliser l'accueil de Roblox"))));
  }
  async function giveUp() {
    try { const r = await chrome.storage.local.get("opts"); await chrome.storage.local.set({ opts: Object.assign({}, r.opts || {}, { ownHome: false }) }); } catch (e) {}
    location.reload();
  }

  // ---------- données ----------
  function order(items) {
    const rank = (f) => (f.p === 2 ? 0 : f.p === 1 || f.p === 3 ? 1 : 2);
    return items.filter((f) => !f.gone).sort((a, b) => rank(a) - rank(b) || (b.seen || 0) - (a.seen || 0));
  }
  function persist() {
    if (!D || !D.sorts || !D.uid) return;
    try { chrome.storage.local.set({ homeData: { v: 2, t: Date.now(), uid: D.uid, sorts: D.sorts, icons: D.icons, pinIcons: D.pinIcons || {}, friends: D.friends || [], total: D.total || 0 } }); } catch (e) {}
  }

  async function loadFriends() {
    const r = await send({ type: "people:list", kind: "friends", uid: 0 });
    if (!r.ok) return;
    const all = order(r.items || []), top = all.slice(0, 60);
    D.total = all.length;
    D.friends = top.map((f) => ({ id: f.id, n: f.n, d: f.d, v: !!f.v, p: f.p || 0, loc: f.loc || "", seen: f.seen || 0, h: ((D.friends || []).find((x) => x.id === f.id) || {}).h || "" }));
    drawFriends();
    const e = await send({ type: "requests:enrich", ids: top.map((f) => f.id), nocreated: true });
    if (e.ok && e.heads) {
      for (const f of D.friends) if (e.heads[f.id]) f.h = e.heads[f.id];
      drawFriends();
    }
    persist();
  }

  async function refresh(force) {
    if (loading || !D) return;
    loading = true;
    ui.refresh.classList.add("spin");
    try {
      const g = send({ type: "home:get", force: !!force, places: pins.map((p) => p.id) });
      const fr = Date.now() - lastFr > 30000 || force ? (lastFr = Date.now(), loadFriends()) : Promise.resolve();
      const r = await g;
      if (r.ok) {
        fails = 0; ui.msg.hidden = true;
        D.sorts = r.sorts; D.icons = r.icons || {}; D.pinIcons = r.pins || {};
        drawGames();
      } else if (++fails >= 2 && !haveSnap) showError(t("L'accueil n'a pas pu être chargé.") + (r.error && r.error !== "extension" ? " (" + r.error + ")" : ""));
      else if (!haveSnap) setTimeout(() => refresh(), 1500);
      await fr;
      persist();
    } finally { loading = false; ui.refresh.classList.remove("spin"); }
  }

  // ---------- mise en place ----------
  function tick() {
    if (started || !optsReady) return;
    if (opts.ownHome === false) { mo.disconnect(); return; }
    const main = document.getElementById("container-main"), content = document.getElementById("content");
    if (!main || !content) return;
    const uid = uidNow();
    if (!uid) return;
    started = true; mo.disconnect();
    build();
    const bg = getComputedStyle(content).backgroundColor;
    if (bg && bg !== "rgba(0, 0, 0, 0)") host.style.background = bg;
    host.style.cssText += ";display:block;margin:0 16px;padding:20px 0 0";
    main.insertBefore(host, content);
    host.dataset.at = Math.round(performance.now());
    html.classList.add("rs-home");
    D = { uid, sorts: null, icons: {}, pinIcons: {}, friends: [], total: 0 };
    if (saved && saved.v === 2 && saved.uid === uid && Date.now() - saved.t < MAXAGE) {
      Object.assign(D, { sorts: saved.sorts, icons: saved.icons || {}, pinIcons: saved.pinIcons || {}, friends: saved.friends || [], total: saved.total || 0 });
      haveSnap = true;
      drawFriends(); drawGames();
      // la page de Roblox n'est plus nécessaire : on l'empêche de se construire (c'est ce qui prenait ~5 secondes)
      const r = document.getElementById("places-list-web-app");
      if (r) { r.remove(); rootGone = true; }
    } else skeleton();
    refresh(false);
    // jamais de chargement sans fin : sans données au bout de 8 s, l'accueil de Roblox reprend la place
    setTimeout(() => { if (!haveSnap && !D.sorts) { html.classList.remove("rs-home"); host.style.display = "none"; } }, 8000);
    setInterval(() => { if (!document.hidden) refresh(false); }, 60000);
  }

  const style = document.createElement("style");
  style.id = "rsuivi-home-own-css";
  style.textContent = "html.rs-home #content{display:none!important}";
  RS.hang(style);
  const mo = new MutationObserver(() => { try { tick(); } catch (e) { console.warn("[Roblox Suivi] accueil", e); } });
  mo.observe(html, { childList: true, subtree: true });
  try {
    chrome.storage.local.get(["opts", "homeData", "pinnedGames", "hiddenGames"]).then((r) => {
      opts = r.opts || {}; saved = r.homeData || null; pins = r.pinnedGames || []; hidden = r.hiddenGames || [];
      optsReady = true; tick();
    }, () => { optsReady = true; tick(); });
    chrome.storage.onChanged.addListener((ch) => {
      if (ch.opts) { opts = ch.opts.newValue || {}; if (host && opts.ownHome === false) location.reload(); }
      if (ch.pinnedGames) pins = ch.pinnedGames.newValue || [];
      if (ch.hiddenGames) hidden = ch.hiddenGames.newValue || [];
    });
  } catch (e) { optsReady = true; }
})();
