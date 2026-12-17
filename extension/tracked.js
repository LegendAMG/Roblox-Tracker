// Onglet « Suivi » de la page « Mes amis » : tes changements d'amis (ajoutés, retirés, demandes ignorées),
// les joueurs que tu suis et leur activité récente. Tout vient de l'extension, rien n'est envoyé ailleurs.
(() => {
  "use strict";
  if (window.__rsTrk) return;
  window.__rsTrk = true;

  const D = { mine: null, all: null, heads: {}, pres: {}, loaded: false, loading: false, filter: "all", err: "" };
  let host = null, root = null, ui = {};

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
  const when = (ts) => new Date(ts).toLocaleString(RS.locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  function ago(ts) {
    const m = Math.max(0, Math.floor((Date.now() - ts) / 60000)), fr = RS.lang() === "fr";
    if (m < 1) return t("à l'instant");
    const u = m < 60 ? [m, "min", "m"] : m < 1440 ? [Math.floor(m / 60), "h", "h"] : m < 10080 ? [Math.floor(m / 1440), "j", "d"] : m < 43200 ? [Math.floor(m / 10080), "sem.", "w"] : m < 525600 ? [Math.floor(m / 43200), "mois", "mo"] : [Math.floor(m / 525600), "an", "y"];
    return fr ? "il y a " + u[0] + " " + u[1] : u[0] + u[2] + " ago";
  }
  const profile = (id) => "/users/" + id + "/profile";

  const CSS = `
    :host{all:initial;display:block}
    *{box-sizing:border-box}[hidden]{display:none!important}
    .wrap{font:13px/1.35 "Builder Sans",Arial,sans-serif;color:var(--rs-fg,#f2f4f5);padding:2px 0 28px}
    h3{margin:0 0 4px;font-size:19px;font-weight:800}.sub{color:var(--rs-mut,#9a9c9e);font-size:12px;margin:0 0 14px}
    .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:14px;margin:0 0 14px}
    .box{background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);border-radius:14px;padding:12px 14px;min-width:0}
    .box h4{margin:0 0 8px;font-size:14px;font-weight:800;display:flex;align-items:center;gap:8px}
    .box h4 small{color:var(--rs-mut,#9a9c9e);font-weight:700;font-size:12px}.box h4 select{margin-left:auto}
    .list{max-height:420px;overflow:auto;scrollbar-width:thin}
    .r{display:flex;align-items:center;gap:10px;padding:8px 2px;border-top:1px solid var(--rs-hv2,#393b3d);min-width:0}.r:first-child{border-top:0}
    .ic{flex:none;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;line-height:1}
    .ic.add{background:rgba(2,183,87,.22);color:#3fd47e}.ic.rm{background:rgba(255,107,107,.22);color:#ff7a7a}.ic.nt{background:var(--rs-hv2,#393b3d);color:var(--rs-mut,#9a9c9e)}
    .tx{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .tx a{color:#e8793a;font-weight:800;text-decoration:none}.tx a:hover{text-decoration:underline}
    .dt{flex:none;color:var(--rs-mut,#9a9c9e);font-size:11.5px;white-space:nowrap}
    .hd{position:relative;flex:none;width:36px;height:36px}.hd img,.hd i{display:block;width:36px;height:36px;border-radius:50%;background:var(--rs-hv2,#393b3d);object-fit:cover}
    .hd .dot{position:absolute;right:-1px;bottom:-1px;width:11px;height:11px;border-radius:50%;background:#7b7e82;border:2px solid var(--rs-hv,#2a2c2e)}.hd .dot.on{background:#02b757}.hd .dot.gm{background:#3b82f6}
    .nm{flex:1;min-width:0}.nm a{color:var(--rs-fg,#f2f4f5);font-weight:800;text-decoration:none;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nm a:hover{text-decoration:underline}
    .nm small{display:block;color:var(--rs-mut,#9a9c9e);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .empty{color:var(--rs-mut,#9a9c9e);font-weight:700;padding:18px 0;text-align:center}
    select{font:inherit;font-size:12px;font-weight:700;color:var(--rs-fg,#f2f4f5);background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40);border-radius:8px;padding:5px 8px;cursor:pointer}
    select option{background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5)}
    .foot{color:var(--rs-mut,#9a9c9e);font-size:11.5px;margin-top:8px}
  `;

  const LABEL = {
    friend_add: "nouvel ami", friend_remove: "ami retiré", follow_add: "suit", follow_remove: "ne suit plus",
    follower_add: "nouvel abonné", follower_remove: "abonné perdu", badge_new: "badge", bio_change: "bio modifiée",
    avatar_change: "a changé de skin", name_change: "nouveau pseudo", friend_join: "a rejoint", friend_leave: "a quitté",
  };
  const GROUPS = { friends: ["friend_add", "friend_remove"], follow: ["follow_add", "follow_remove", "follower_add", "follower_remove"], profile: ["bio_change", "avatar_change", "name_change"], badge: ["badge_new"] };
  const GOOD = new Set(["friend_add", "follow_add", "follower_add", "badge_new"]), BAD = new Set(["friend_remove", "follow_remove", "follower_remove"]);

  function build() {
    host = el("div", { id: "rsuivi-trk", class: "rs-themed" });
    root = host.attachShadow({ mode: "open" });
    ui.mine = el("div", { class: "list" });
    ui.people = el("div", { class: "list" });
    ui.feed = el("div", { class: "list" });
    ui.pn = el("small");
    ui.filter = el("select", { onchange: () => { D.filter = ui.filter.value; drawFeed(); } },
      [["all", "Tout"], ["friends", "Amis"], ["follow", "Abonnés et abonnements"], ["profile", "Profil (bio, pseudo, skin)"], ["badge", "Badges"]].map(([v, l]) => el("option", { value: v }, t(l))));
    root.append(el("style", {}, CSS), el("div", { class: "wrap" },
      el("h3", {}, t("Suivi")),
      el("p", { class: "sub" }, t("Tes changements d'amis et les joueurs que tu suis. Seuls les changements vus pendant que ton navigateur est ouvert sont notés.")),
      el("div", { class: "cols" },
        el("div", { class: "box" }, el("h4", {}, t("Tes amis : changements")), ui.mine),
        el("div", { class: "box" }, el("h4", {}, t("Joueurs suivis"), ui.pn), ui.people)),
      el("div", { class: "box" }, el("h4", {}, t("Activité des joueurs suivis"), ui.filter), ui.feed)));
  }

  function drawMine() {
    const log = (D.mine && D.mine.log) || [];
    ui.mine.replaceChildren(...(log.length ? log.map((e) => {
      const who = e.id ? el("a", { href: profile(e.id) }, e.n || String(e.id)) : "";
      const txt = e.k === "add" ? [who, " " + t("est devenu ton ami")]
        : e.k === "remove" ? [who, " " + t("n'est plus ton ami")]
        : e.k === "decline" ? [t("Demande ignorée : "), who]
        : [t("Toutes les demandes ont été ignorées") + (e.c ? " (" + e.c + ")" : "")];
      return el("div", { class: "r" },
        el("span", { class: "ic " + (e.k === "add" ? "add" : e.k === "remove" ? "rm" : "nt") }, e.k === "add" ? "+" : e.k === "remove" ? "−" : "•"),
        el("span", { class: "tx" }, txt), el("span", { class: "dt", title: when(e.t) }, ago(e.t)));
    }) : [el("div", { class: "empty" }, D.loaded ? t("Rien d'enregistré pour l'instant. Les nouveaux amis et les amis retirés apparaîtront ici.") : "…")]));
  }
  function drawPeople() {
    const all = D.all || { tracked: {}, pres: {} };
    const ids = Object.keys(all.tracked || {});
    ui.pn.textContent = D.loaded ? "(" + ids.length + ")" : "";
    ids.sort((a, b) => String((all.tracked[a] || {}).name).localeCompare(String((all.tracked[b] || {}).name), RS.locale(), { sensitivity: "base" }));
    ui.people.replaceChildren(...(ids.length ? ids.map((id) => {
      const tr = all.tracked[id], p = D.pres[id] != null ? D.pres[id] : (all.pres[id] || {}).type || 0;
      const st = p === 2 ? t("En jeu") : p === 1 ? t("En ligne") : p === 3 ? "Studio" : t("Hors ligne");
      return el("div", { class: "r" },
        el("div", { class: "hd" }, D.heads[id] ? el("img", { src: D.heads[id], alt: "" }) : el("i"), el("span", { class: "dot" + (p === 1 ? " on" : p === 2 ? " gm" : "") })),
        el("div", { class: "nm" }, el("a", { href: profile(id) }, tr.name || id), el("small", {}, st + " · " + t("suivi depuis le ") + new Date(tr.since).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" }))));
    }) : [el("div", { class: "empty" }, D.loaded ? t("Aucun profil suivi. Ouvre un profil Roblox et clique sur « Commencer le suivi ».") : "…")]));
  }
  function drawFeed() {
    const all = D.all || { events: [], tracked: {} };
    const want = D.filter === "all" ? Object.values(GROUPS).flat() : GROUPS[D.filter] || [];
    const evs = (all.events || []).filter((e) => want.indexOf(e.type) >= 0 && all.tracked[e.uid]).slice(-200).reverse();
    ui.feed.replaceChildren(...(evs.length ? evs.map((e) => {
      const d = e.data || {}, who = all.tracked[e.uid].name || e.uid;
      let what = t(LABEL[e.type] || e.type);
      if (e.type === "name_change") what += " : " + (d.old !== d.new ? (d.old || "?") + " → " + (d.new || "?") : "@" + d.oldName + " → @" + d.newName);
      else if (d.name) what += " : " + t(d.name);
      return el("div", { class: "r" },
        el("span", { class: "ic " + (GOOD.has(e.type) ? "add" : BAD.has(e.type) ? "rm" : "nt") }, GOOD.has(e.type) ? "+" : BAD.has(e.type) ? "−" : "•"),
        el("span", { class: "tx" }, el("a", { href: profile(e.uid) }, who), " " + what), el("span", { class: "dt", title: when(e.t) }, ago(e.t)));
    }) : [el("div", { class: "empty" }, D.loaded ? t("Rien à signaler pour l'instant.") : "…")]));
  }
  function draw() { drawMine(); drawPeople(); drawFeed(); }

  async function load() {
    if (D.loading) return;
    D.loading = true;
    const [m, a] = await Promise.all([send({ type: "mine:get" }), send({ type: "getAll", peek: true })]);
    D.loading = false;
    if (m.ok) D.mine = m;
    if (a.ok) D.all = a;
    D.loaded = true;
    draw();
    const ids = Object.keys((D.all && D.all.tracked) || {}).map(Number).slice(0, 80);
    if (ids.length) {
      const r = await send({ type: "requests:enrich", ids, nocreated: true });
      if (r.ok) { Object.assign(D.heads, r.heads || {}); Object.assign(D.pres, r.pres || {}); drawPeople(); }
    }
  }

  // ---------- affichage dans la page « Mes amis » (l'onglet est dessiné par requests.js) ----------
  let seenAt = 0;
  window.__rsTrk = {
    // texte et sorte (add / rm / nt) d'un évènement, pour les profils
    describe(e) {
      const d = e.data || {};
      let text = t(LABEL[e.type] || e.type);
      if (e.type === "name_change") text += " : " + (d.old !== d.new ? (d.old || "?") + " → " + (d.new || "?") : "@" + d.oldName + " → @" + d.newName);
      else if (d.name) text += " : " + t(d.name);
      return { text, kind: GOOD.has(e.type) ? "add" : BAD.has(e.type) ? "rm" : "nt" };
    },
    mount(parent) {
      if (!host) build();
      if (host.parentElement !== parent) parent.append(host);
      if (!D.loaded) draw();
      if (Date.now() - seenAt > 5000) { seenAt = Date.now(); load(); }
    },
  };
})();
