// Carte au survol d'un ami : sur l'accueil (à la place du petit menu de Roblox) et sur les profils.
// Données publiques de Roblox ; « Rejoindre » et « Discuter » passent par les boutons de Roblox (join.js).
(() => {
  "use strict";
  if (RS.friendCard) return;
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
  const num = (v) => (v == null ? "—" : v.toLocaleString(RS.locale()));
  const dur = (m) => { m = Math.round(m); return m < 60 ? m + "m" : Math.floor(m / 60) + "h " + (m % 60) + "m"; };
  function ago(ts) {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return t("à l'instant");
    const [n, u] = m < 60 ? [m, "min"] : m < 1440 ? [Math.floor(m / 60), "h"] : [Math.floor(m / 1440), RS.lang() === "fr" ? "j" : "d"];
    return RS.lang() === "fr" ? "il y a " + n + " " + u : n + " " + u + " ago";
  }
  const RING = ["", "#4c8dff", "#35c759", "#ff9f0a"]; // hors ligne, en ligne, en jeu, Studio

  const CSS = `
    :host{all:initial;position:fixed;z-index:2147483000;display:block;width:300px}
    *{box-sizing:border-box}
    .c{background:var(--rs-bg,#1c1e20);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-radius:14px;overflow:hidden;box-shadow:0 12px 36px rgba(0,0,0,.55);font:13px/1.4 "Builder Sans",Arial,sans-serif;text-align:left}
    .ban{position:relative;height:132px;background:var(--rs-hv2,#393b3d) center/cover no-repeat}
    .ban>div{position:absolute;left:0;right:0;bottom:0;display:flex;gap:9px;align-items:center;padding:26px 10px 8px;background:linear-gradient(transparent,rgba(0,0,0,.88));color:#fff}
    .ban img,.ban i{width:34px;height:34px;border-radius:8px;flex:none;background:#333}
    .ban .gn{min-width:0;flex:1}.ban b,.ban small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ban small{font-size:11px;opacity:.75}
    button,a.btn{all:unset;box-sizing:border-box;cursor:pointer;border-radius:8px;font:700 12px "Builder Sans",Arial,sans-serif;padding:7px 12px;text-align:center;white-space:nowrap;background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5)}
    button:hover,a.btn:hover{filter:brightness(1.15)}button:focus-visible,a.btn:focus-visible{outline:2px solid #8fb0ff}
    button.join{background:#2fb35a;color:#fff;flex:none}
    .who{display:flex;gap:10px;align-items:center;padding:10px 12px}
    .who img,.who>i{width:52px;height:52px;border-radius:50%;flex:none;background:var(--rs-hv2,#393b3d);border:2px solid var(--ring,var(--rs-bd,#3a3d40))}
    .who div{min-width:0}.who b,.who small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.who b{font-size:15px}
    .who small{color:var(--rs-mut,#9a9c9e);font-size:12px}.who small.st{color:var(--ring,var(--rs-mut,#9a9c9e));font-weight:700}
    .srv{display:flex;justify-content:space-between;gap:8px;margin:0 12px 10px;padding:7px 10px;border-radius:8px;background:var(--rs-hv,#2f3133);font-size:12px}
    .srv b.full{color:#ffb86b}
    .nums{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;padding:0 8px 10px}
    .nums b{display:block;font-size:15px}.nums span{color:var(--rs-mut,#9a9c9e);font-size:11px}
    .nums a{all:unset;display:block;cursor:pointer;border-radius:8px;padding:4px 0;color:inherit}.nums a:hover{background:var(--rs-hv,#2f3133)}.nums a:hover span{text-decoration:underline}.nums a:focus-visible{outline:2px solid #8fb0ff}
    .btns{display:flex;gap:8px;padding:0 12px 12px}.btns>a.btn,.btns>button{flex:1}
  `;

  let opts = {};
  const on = () => opts.friendCard !== false;
  const cur = { host: null, id: null, anchor: null, show: 0, hide: 0 };
  function close() {
    clearTimeout(cur.show); clearTimeout(cur.hide);
    if (cur.host) cur.host.remove();
    cur.host = null; cur.id = null; cur.anchor = null;
  }
  // on laisse le temps de passer de l'ami à la carte
  function leave() {
    clearTimeout(cur.show); clearTimeout(cur.hide);
    cur.hide = setTimeout(() => { if (!cur.host || !cur.host.matches(":hover")) close(); }, 250);
  }
  // f : { id, name, display, thumb, type, seen } (seul l'id est obligatoire) ; how : { below, chat }
  function over(f, anchor, how) {
    if (!on()) return;
    clearTimeout(cur.show); clearTimeout(cur.hide);
    if (cur.id === f.id && cur.host) return;
    cur.show = setTimeout(() => open(f, anchor, how || {}), 350);
  }
  function place(anchor, how) {
    const host = cur.host;
    if (!host || !anchor.isConnected) return;
    const a = anchor.getBoundingClientRect(), h = host.offsetHeight, w = 300;
    let left, top;
    if (how.below) {
      // sous l'ami, comme le menu de Roblox ; au-dessus s'il n'y a pas la place
      left = Math.max(8, Math.min(a.left, innerWidth - w - 8));
      top = a.bottom + 4 + h <= innerHeight - 8 || a.top < h + 12 ? a.bottom + 4 : a.top - 4 - h;
    } else {
      left = a.right + 8 + w <= innerWidth - 8 ? a.right + 8 : Math.max(8, a.left - 8 - w);
      top = a.top - 20;
    }
    host.style.left = left + "px";
    host.style.top = Math.max(8, Math.min(top, innerHeight - h - 8)) + "px";
  }
  // badges du joueur survolé (vérifié, admin Roblox, Roblox Plus) : demandés une fois, puis gardés
  const flagCache = new Map();
  function badged(node, id) {
    if (!(id > 0)) return node;
    let p = flagCache.get(id);
    if (!p) {
      p = new Promise((res) => { try { chrome.runtime.sendMessage({ type: "page:badges", uid: id }, (r) => res(!chrome.runtime.lastError && r && r.ok ? r.flags : null)); } catch (e) { res(null); } });
      flagCache.set(id, p);
      if (flagCache.size > 200) flagCache.delete(flagCache.keys().next().value);
    }
    p.then((flags) => { if (flags) node.append(...window.RSBadges.list(flags)); else flagCache.delete(id); });
    return node;
  }
  function draw(box, f, d, srv, how) {
    const type = d ? d.type : f.type || 0;
    const ring = RING[type] || "";
    const name = f.name || (d && d.name) || "", display = f.display || (d && d.display) || name || "…";
    const thumb = f.thumb || (d && d.thumb);
    const canJoin = opts.joinButton !== false;
    const join = () => el("button", { type: "button", class: "join", title: t("Lance Roblox et te met dans sa partie."), onclick: () => window.postMessage({ rsuiviJoin: Number(f.id) }, location.origin) }, "▶ " + t("Rejoindre"));
    const seen = (d && d.seen) || f.seen;
    let state = type === 2 ? t("En jeu") : type === 1 ? t("En ligne") : type === 3 ? "Studio" : seen ? t("Vu ") + ago(seen) : t("Hors ligne");
    if (!d && !f.type) state = "…";
    if (d && d.since) state += " · " + dur((Date.now() - d.since) / 60000);
    const g = d && d.game;
    const parts = [];
    if (g) {
      parts.push(el("div", { class: "ban", style: g.banner ? "background-image:url(\"" + g.banner + "\")" : false },
        el("div", {}, g.icon ? el("img", { src: g.icon, alt: "" }) : el("i"),
          el("div", { class: "gn" }, el("a", { href: d.placeId ? "/games/" + d.placeId : false, style: "color:inherit;text-decoration:none" }, el("b", { title: g.name }, g.name || d.location)), g.by ? el("small", {}, t("par ") + g.by) : ""),
          canJoin ? join() : "")));
    }
    parts.push(el("div", { class: "who", style: ring ? "--ring:" + ring : false },
      thumb ? el("img", { src: thumb, alt: "" }) : el("i"),
      el("div", {}, badged(el("b", {}, display), Number(f.id)), name ? el("small", {}, "@" + name) : "", el("small", { class: "st" }, state))));
    if (d && d.type === 2) {
      if (!g) parts.push(el("div", { class: "srv" }, el("span", {}, t("Jeu masqué"))));
      else if (!d.gameId || !d.placeId) parts.push(el("div", { class: "srv" }, el("span", {}, t("Serveur inconnu"))));
      else if (!srv) parts.push(el("div", { class: "srv" }, el("span", {}, t("Recherche du serveur…"))));
      else if (!srv.players) parts.push(el("div", { class: "srv", title: t("Serveur privé, réservé ou pas encore dans la liste publique.") }, el("span", {}, t("Serveur absent de la liste publique"))));
      else {
        const q = srv.q, full = srv.full && !(q && q.free);
        const queue = !full ? t("Places libres") : q && q.queue ? q.queue + t(" en attente") : q && q.banned ? t("Tu es banni de ce jeu") : srv.asking ? "…" : t("File inconnue");
        const why = !full || !q ? false : q.banned ? t("Roblox répond que ton compte est banni de ce jeu : pas de file pour toi.") : q.why ? t("Serveur plein. Roblox n'a pas donné la file") + " (" + q.why + ")." : false;
        parts.push(el("div", { class: "srv", title: why },
          el("span", {}, t("Serveur : ") + srv.players + t(" joueurs")),
          el("b", { class: full ? "full" : "" }, queue)));
      }
    }
    const n = (v) => (d ? num(v) : "…");
    parts.push(el("div", { class: "nums" },
      ...[[t("Amis"), d && d.friends, "friends"], [t("Abonnés"), d && d.followers, "followers"], [t("Abonnements"), d && d.following, "following"]].map(([l, v, k]) => el("a", { href: "/users/" + f.id + "/friends#!/" + k, title: l }, el("b", {}, n(v)), el("span", {}, l)))));
    parts.push(el("div", { class: "btns" },
      how.chat ? el("button", { type: "button", onclick: () => { window.postMessage({ rsuiviChat: Number(f.id) }, location.origin); close(); } }, t("Discuter")) : "",
      el("a", { class: "btn", href: "/users/" + f.id + "/profile" }, t("Voir le profil"))));
    box.replaceChildren(...parts);
  }
  async function open(f, anchor, how) {
    if (!anchor.isConnected) return;
    close();
    const host = el("div", { id: "rsuivi-hover", class: "rs-themed" });
    const root = host.attachShadow({ mode: "open" });
    const box = el("div", { class: "c" });
    root.append(el("style", {}, CSS), box);
    host.addEventListener("mouseenter", () => clearTimeout(cur.hide));
    host.addEventListener("mouseleave", leave);
    cur.host = host; cur.id = f.id; cur.anchor = anchor;
    draw(box, f, null, null, how);
    document.body.append(host);
    if (RS.retheme) RS.retheme(); // couleurs du thème Roblox
    place(anchor, how);
    const here = () => cur.host === host;
    const d = await send({ type: "profile:card", uid: f.id });
    if (!here() || !d.ok) return; // en cas d'échec, la carte garde le nom et le lien vers le profil
    draw(box, f, d, null, how);
    place(anchor, how);
    if (d.type !== 2 || !d.game || !d.gameId || !d.placeId) return;
    const srv = await send({ type: "profile:server", placeId: d.placeId, gameId: d.gameId });
    if (!here()) return;
    const ask = srv.ok && srv.full && opts.queueLabel !== false;
    draw(box, f, d, srv.ok ? Object.assign({ asking: ask }, srv) : { players: null }, how);
    place(anchor, how);
    if (!ask) return;
    const q = await send({ type: "queue:get", placeId: d.placeId, gameId: d.gameId });
    if (!here()) return;
    draw(box, f, d, Object.assign({ q: q.ok ? q : null }, srv), how);
  }
  addEventListener("scroll", () => { if (cur.host && !cur.host.matches(":hover")) close(); }, { passive: true });
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  // ---------- liste d'amis de Roblox (accueil, et profils sans le nouveau design) ----------
  const TILE = ".friends-carousel-tile";
  const mine = () => {
    if (/^(\/[a-z]{2}(-[a-z]{2})?)?\/home/i.test(location.pathname)) return true;
    const me = document.querySelector('meta[name="user-data"]'), m = location.pathname.match(/\/users\/(\d+)\/profile/);
    return !!(me && m && me.dataset.userid === m[1]);
  };
  document.addEventListener("mouseover", (e) => {
    const tile = e.target && e.target.closest ? e.target.closest(TILE) : null;
    if (!tile || (e.relatedTarget && tile.contains(e.relatedTarget))) return;
    const a = tile.querySelector('a[href*="/users/"]');
    const m = a && a.getAttribute("href").match(/\/users\/(\d+)\//);
    if (!m) return; // la case « Ajouter des amis »
    const img = tile.querySelector("img");
    over({ id: Number(m[1]), display: tile.innerText.split("\n")[0].trim(), thumb: img ? img.src : "" }, tile, { below: true, chat: mine() });
  });
  document.addEventListener("mouseout", (e) => {
    const tile = e.target && e.target.closest ? e.target.closest(TILE) : null;
    if (tile && !(e.relatedTarget && tile.contains(e.relatedTarget))) leave();
  });

  // le petit menu de Roblox ferait doublon avec la carte
  function hideRoblox() {
    let style = document.getElementById("rsuivi-card-style");
    if (!on()) { if (style) style.remove(); close(); return; }
    if (style) return;
    style = el("style", { id: "rsuivi-card-style" }, ".friend-tile-dropdown{display:none!important}");
    RS.hang(style);
  }
  try {
    chrome.storage.local.get("opts").then((r) => { opts = r.opts || {}; hideRoblox(); }, () => hideRoblox());
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { opts = ch.opts.newValue || {}; hideRoblox(); } });
  } catch (e) { /* extension rechargée */ }

  RS.friendCard = { over, leave, close };
})();
