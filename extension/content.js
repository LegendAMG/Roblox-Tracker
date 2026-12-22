// Roblox Suivi - script de page (www.roblox.com)
(() => {
  // Si l'extension est rechargée (↻) pendant qu'une page Roblox est ouverte, ce script devient
  // orphelin : on s'arrête proprement au lieu de lancer des erreurs « context invalidated » en boucle.
  let dead = false, observer = null, chgTimer = null;
  const timers = [];
  function die() {
    if (dead) return;
    dead = true;
    try { if (observer) observer.disconnect(); } catch (e) {}
    timers.forEach(clearInterval);
    clearTimeout(chgTimer);
    ["rsuivi-hdr", "rsuivi-panel", "rsuivi-pending", "rsuivi-old"].forEach((id) => { const e = document.getElementById(id); if (e) e.remove(); });
  }
  const send = (m) => new Promise((res) => {
    if (dead) return res({ ok: false, error: t("extension rechargée") });
    try {
      if (!chrome.runtime || !chrome.runtime.id) throw new Error("Extension context invalidated");
      chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => {
        const le = chrome.runtime.lastError;
        res(r || { ok: false, error: le && le.message });
      });
    } catch (e) {
      die();
      res({ ok: false, error: t("extension rechargée : recharge la page") });
    }
  });
  const SVG = "http://www.w3.org/2000/svg";

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      if (k === "class") e.className = attrs[k];
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]);
    }
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(c));
    return e;
  }
  const fmt = (m) => {
    m = Math.round(m || 0);
    if (m < 60) return m + " min";
    return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0");
  };

  // ======================================================
  //  1) Boutons Online Status / Show current game (à gauche de la cloche)
  // ======================================================
  const PRIVACY = [
    { key: "whoCanSeeMyOnlineStatus", name: "Statut en ligne", icon: '<circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M7.6 7.6a6.2 6.2 0 0 0 0 8.8M16.4 7.6a6.2 6.2 0 0 1 0 8.8"/>' },
    { key: "whoCanJoinMeInExperiences", name: "Te rejoindre", icon: '<path d="M3 12h10M9.5 8.5 13 12l-3.5 3.5M15 5h3.5A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5H15"/>' },
    { key: "whoCanSeeMyInventory", name: "Inventaire", icon: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9"/>' },
    { key: "privateServerPrivacy", name: "Serveurs privés", icon: '<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/>' },
    { key: "whoCanChatWithMeInExperiences", name: "Chat en jeu", icon: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-4.5 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>' },
  ];
  const PRIV_LABELS = { All: "Tout le monde", AllUsers: "Tout le monde", Followers: "Abonnés", Following: "Suivis", Friends: "Amis", TrustedFriends: "Amis proches", NoOne: "Personne", FriendsFollowingAndFollowers: "Amis, abonnés et suivis", FriendsAndFollowing: "Amis et suivis" };
  const SVGA = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';

  function installHeader() {
    if (document.getElementById("rsuivi-hdr")) return true;
    const bell = document.getElementById("navbar-stream");
    if (!bell || !bell.parentElement) return false;
    // Pages nouvelle version (éditeur d'avatar) : la barre arrive toute faite, puis Roblox la prend en main. Y ajouter
    // notre bouton avant ce moment lui fait tout redessiner et la page perd son thème sombre (recherche et icônes
    // blanches). Le solde Robux n'est écrit qu'une fois la barre prise en main : on l'attend.
    if (document.querySelector('script[src*="/_next/static"]') && !document.getElementById("nav-robux-amount")) return false;
    const li = document.createElement("li");
    li.id = "rsuivi-hdr";
    li.className = "navbar-icon-item";
    li.style.cssText = "display:flex!important;align-items:center!important;width:40px!important;min-width:40px!important;height:40px!important;margin:0 4px!important;padding:0!important;overflow:visible!important;";
    bell.parentElement.insertBefore(li, bell);
    const hostEl = document.createElement("div");
    hdrHost = hostEl;
    hostEl.style.cssText = "display:block;width:40px;height:40px;";
    li.append(hostEl);
    const root = hostEl.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host{all:initial}
      *{box-sizing:border-box}
      .bar{display:flex;align-items:center;height:40px}
      button.ic{all:unset;cursor:pointer;width:36px;height:36px;display:flex;align-items:center;justify-content:center;border-radius:8px;color:#bdbebe}
      button.ic:hover,button.ic.on{background:rgba(255,255,255,.12);color:#fff}
      button.ic:focus-visible{outline:2px solid #8fb0ff}
      svg{width:22px;height:22px}
      .pop{position:fixed;z-index:2147483647;width:368px;max-width:calc(100vw - 16px);background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-hv2,#393b3d);border-radius:16px;box-shadow:0 10px 34px rgba(0,0,0,.55);font:14px/1.3 "Builder Sans",Arial,sans-serif;padding:18px 20px 16px;display:none}
      .pop.show{display:block}
      .top{display:flex;align-items:center;justify-content:space-between}
      .top h4{margin:0;font-size:17px;font-weight:800}
      .x{all:unset;cursor:pointer;width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:8px;color:var(--rs-mut,#9a9c9e)}
      .x:hover{background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5)}.x svg{width:18px;height:18px}
      .sub{margin:10px 0 14px;font-size:12px;font-weight:700}
      .row{display:flex;align-items:center;gap:12px;margin:0 0 10px}
      .row>svg{flex:none;width:18px;height:18px;color:var(--rs-mut,#9a9c9e)}
      .lb{flex:1;font-weight:700;min-width:0}
      .selw{position:relative;flex:none;width:186px}
      .selw::after{content:"";position:absolute;right:15px;top:50%;width:7px;height:7px;margin-top:-6px;border-right:2px solid var(--rs-fg,#f2f4f5);border-bottom:2px solid var(--rs-fg,#f2f4f5);transform:rotate(45deg);pointer-events:none;opacity:.85}
      select.sel{appearance:none;-webkit-appearance:none;width:100%;background:transparent;color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-radius:22px;padding:9px 34px 9px 15px;font:inherit;font-weight:700;cursor:pointer}
      select.sel:hover{border-color:var(--rs-mut,#9a9c9e)}select.sel:focus-visible{outline:2px solid #8fb0ff;outline-offset:1px}
      select.sel:disabled{opacity:.55;cursor:progress}
      select.sel option{background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5)}
      .na{flex:none;width:186px;color:var(--rs-mut,#9a9c9e);padding-left:15px}
      .sep{border-top:1px solid var(--rs-hv2,#393b3d);margin:14px 0 12px}
      .note{margin:0;font-size:11.5px;font-weight:700;line-height:1.4}
      .msg{margin-top:8px;font-size:12px;color:var(--rs-mut,#9a9c9e)}.msg.err{color:#ff7a7a}.msg.ok{color:#6bd68a}
      a{color:#8fb0ff}
    </style><div class="bar"></div><div class="pop" role="dialog"></div>`;
    const bar = root.querySelector(".bar");
    const pop = root.querySelector(".pop");
    const ico = (inner) => { const s = document.createElementNS(SVG, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor"); s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round"); s.innerHTML = inner; return s; };
    const btn = h("button", { class: "ic", type: "button", title: t("Confidentialité"), "aria-label": t("Confidentialité"), onclick: (ev) => { ev.stopPropagation(); toggle(); } });
    btn.append(ico('<path d="M12 21c-4-1.8-7-5.5-7-10V6l7-3 7 3v5c0 4.5-3 8.2-7 10z"/><path d="M12 7.6a2.6 2.6 0 0 1 2.6 2.6c0 1.9-2.6 4.4-2.6 4.4s-2.6-2.5-2.6-4.4A2.6 2.6 0 0 1 12 7.6z"/>'));
    bar.append(btn);
    let isOpen = false, privCache = null;
    function place() {
      const r = btn.getBoundingClientRect();
      pop.style.top = r.bottom + 8 + "px";
      pop.style.left = Math.max(8, Math.min(window.innerWidth - 376, r.left - 40)) + "px";
    }
    async function toggle() {
      if (isOpen) return close();
      isOpen = true;
      btn.classList.add("on");
      pop.classList.add("show");
      place();
      await render();
    }
    function close() {
      isOpen = false;
      pop.classList.remove("show");
      btn.classList.remove("on");
    }
    function paint(all, note) {
      const x = h("button", { class: "x", type: "button", title: t("Fermer"), "aria-label": t("Fermer"), onclick: close });
      x.append(ico('<path d="M6 6l12 12M18 6 6 18"/>'));
      const out = [h("div", { class: "top" }, h("h4", {}, t("Confidentialité")), x), h("div", { class: "sub" }, t("Qui peut te voir, et qui peut te joindre."))];
      for (const p of PRIVACY) {
        const data = all && all[p.key];
        const row = h("div", { class: "row" }, ico(p.icon), h("span", { class: "lb" }, t(p.name)));
        if (!data) row.append(h("span", { class: "na", title: t("non disponible sur ton compte") }, "—"));
        else {
          const sel = h("select", { class: "sel", "aria-label": t(p.name), onchange: () => { sel.disabled = true; choose(p.key, sel.value); } });
          const have = (data.options || []).map((o) => o.option.optionValue);
          if (data.currentValue && have.indexOf(data.currentValue) < 0) have.unshift(data.currentValue);
          for (const v of have) { const op = h("option", { value: v }, t(PRIV_LABELS[v] || v)); if (v === data.currentValue) op.selected = true; sel.append(op); }
          row.append(h("span", { class: "selw" }, sel));
        }
        out.push(row);
      }
      out.push(h("div", { class: "sep" }), h("p", { class: "note" }, t("Ce sont tes vrais réglages Roblox. Roblox décide des valeurs qu'il accepte pour chacun.")));
      if (note) out.push(h("div", { class: "msg " + note.cls }, note.text));
      pop.replaceChildren(...out);
    }
    async function render(note) {
      // affichage immédiat avec les dernières valeurs connues, puis mise à jour
      if (privCache) paint(privCache, note);
      else pop.replaceChildren(h("div", { class: "top" }, h("h4", {}, t("Confidentialité"))), h("div", { class: "msg" }, t("Chargement…")));
      const r = await send({ type: "settings:getAll", keys: PRIVACY.map((p) => p.key) });
      if (!isOpen) return;
      if (!r.ok || !r.data) {
        pop.replaceChildren(h("div", { class: "top" }, h("h4", {}, t("Confidentialité"))), h("div", { class: "msg err" }, t("Impossible de lire ce réglage : ") + (r.error || t("non disponible sur ton compte")) + ". "),
          h("a", { href: "https://www.roblox.com/my/account#!/privacy/VisibilityAndPrivateServers/Visibility" }, t("Ouvrir la page officielle")));
        return;
      }
      privCache = r.data;
      paint(r.data, note);
    }
    async function choose(key, v) {
      const r = await send({ type: "settings:set", key, value: v });
      // d'autres réglages ont pu changer (statut en ligne réglé pareil, d'abord) : on relit tout
      if (r.ok) await render({ cls: "ok", text: t("Enregistré et vérifié sur Roblox.") + (r.also ? " " + t("Statut en ligne réglé pareil, d'abord.") : "") });
      else await render({ cls: "err", text: t("Échec : ") + (r.error || "inconnu") });
    }
    document.addEventListener("click", (e) => { if (isOpen && !e.composedPath().includes(li)) close(); });
    document.addEventListener("keydown", (e) => { if (isOpen && e.key === "Escape") close(); });
    window.addEventListener("scroll", (e) => { if (isOpen && !e.composedPath().includes(pop)) close(); }, true);
    return true;
  }

  // ======================================================
  //  2) Panneau de suivi sur les profils
  // ======================================================
  const FEATURES = RS.FEATURES;
  const ICON = { friend_add: ["＋", "#6bd68a"], friend_remove: ["－", "#ff7a7a"], follow_add: ["＋", "#6bd68a"], follow_remove: ["－", "#ff7a7a"], follower_add: ["＋", "#6bd68a"], follower_remove: ["－", "#ff7a7a"], badge_new: ["★", "#ffd24d"], bio_change: ["✎", "#8fb0ff"], name_change: ["✎", "#ffb86b"], avatar_change: ["👕", "#d39bff"], online: ["●", "#6bd68a"], offline: ["●", "#9a9c9e"], offline_game: ["●", "#9a9c9e"], left_game: ["■", "#9a9c9e"], studio: ["◆", "#8fb0ff"], game: ["▶", "#6bd68a"], friend_join: ["＋", "#6bd68a"], friend_leave: ["－", "#9a9c9e"] };

  // Photos : TH.u[userId] = photo de profil, TH.p[placeId] = icône du jeu.
  // Gardées dans localStorage pour s'afficher instantanément aux visites suivantes.
  const TH = { u: {}, p: {}, a: {} };
  try { const c = JSON.parse(localStorage.getItem("rsuivi_thumbs") || "null"); if (c) { Object.assign(TH.u, c.u); Object.assign(TH.p, c.p); } } catch (e) {}
  let thSaveT = null;
  function saveTH() {
    clearTimeout(thSaveT);
    thSaveT = setTimeout(() => {
      const cut = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v).slice(-400));
      try { localStorage.setItem("rsuivi_thumbs", JSON.stringify({ u: cut(TH.u), p: cut(TH.p) })); } catch (e) {}
    }, 1000);
  }
  const ava = (id) => h(TH.u[id] ? "img" : "span", { class: "av", src: TH.u[id] || false, alt: "" });
  const gico = (pid) => h(TH.p[pid] ? "img" : "span", { class: "gi", src: TH.p[pid] || false, alt: "" });
  function eventIds(evs) {
    const u = new Set(), p = new Set(), a = new Set();
    for (const e of evs) {
      const d = e.data || {};
      if (/^(friend|follow)/.test(e.type) && d.id) u.add(String(d.id));
      if (d.placeId) p.add(String(d.placeId));
      for (const id of Object.keys(d.with || {})) u.add(String(id));
      if (e.type === "avatar_change") for (const x of [...(d.added || []), ...(d.removed || []), ...((d.before || {}).items || []), ...((d.after || {}).items || [])]) a.add(String(x.id));
    }
    return { u: [...u], p: [...p], a: [...a] };
  }
  function loadThumbs(evs) {
    const need = eventIds(evs);
    const mu = need.u.filter((i) => TH.u[i] === undefined).slice(0, 150);
    const mp = need.p.filter((i) => TH.p[i] === undefined).slice(0, 150);
    const ma = need.a.filter((i) => TH.a[i] === undefined).slice(0, 150);
    if (!mu.length && !mp.length && !ma.length) return;
    mu.forEach((i) => (TH.u[i] = "")); mp.forEach((i) => (TH.p[i] = "")); ma.forEach((i) => (TH.a[i] = "")); // évite de redemander en boucle
    send({ type: "thumbs:get", u: mu, p: mp, a: ma }).then((r) => {
      if (!r.ok) return;
      Object.assign(TH.u, r.u); Object.assign(TH.p, r.p); Object.assign(TH.a, r.a);
      saveTH();
      if (panel) { panel._sig = null; refresh(); }
    });
  }

  // Images « avant / après » : Roblox redessine le skin à partir de ses objets (comme un essayage, rien n'est équipé).
  // Demandées une par une et seulement quand la ligne est à l'écran ; son lien ne vit qu'un jour, d'où la durée.
  const SKIN_TTL = 20 * 3600000;
  let SK = {};
  try { SK = JSON.parse(localStorage.getItem("rsuivi_skins") || "{}"); } catch (e) {}
  const skinWait = new Map(), skinQueue = [], skinBad = new Set(), skinJobs = new WeakMap();
  let skinBusy = false, skinCsrf = "", skinColors = null;
  const skinKey = (s) => s.items.map((x) => x.id).sort().join(",") + "|" + s.body;
  const skinSeen = typeof IntersectionObserver === "function" ? new IntersectionObserver((list) => {
    for (const x of list) {
      if (!x.isIntersecting) continue;
      skinSeen.unobserve(x.target);
      const job = skinJobs.get(x.target), hit = SK[job.key];
      if (hit && Date.now() - hit.at < SKIN_TTL) { x.target.replaceWith(h("img", { class: "skin", src: hit.u, alt: "" })); continue; }
      if (!skinWait.has(job.key)) { skinWait.set(job.key, []); skinQueue.push(job); }
      skinWait.get(job.key).push(x.target);
      skinNext();
    }
  }) : null;
  const skinHolder = (text) => h("i", { class: "skin", title: text || "" }, text ? "?" : "");
  function skinImg(s) {
    const key = skinKey(s), hit = SK[key];
    if (hit && Date.now() - hit.at < SKIN_TTL) return h("img", { class: "skin", src: hit.u, alt: "" });
    if (skinBad.has(key)) return skinHolder(t("Image indisponible"));
    const el = skinHolder("");
    skinJobs.set(el, { key, s });
    if (skinSeen) skinSeen.observe(el);
    return el;
  }
  async function renderSkin(s) {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (!skinColors) {
      const r = await fetch("https://avatar.roblox.com/v1/avatar-rules", { credentials: "include" });
      const d = await r.json();
      skinColors = {};
      for (const c of d.bodyColorsPalette) skinColors[c.brickColorId] = c.hexColor;
    }
    const [colors, type, scales] = JSON.parse(s.body);
    const bodyColors = {};
    for (const k of ["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"]) bodyColors[k + "Color"] = skinColors[(colors || {})[k + "ColorId"]] || "#A3A2A5";
    const body = JSON.stringify({ thumbnailConfig: { thumbnailId: 1, thumbnailType: "2d", size: "420x420" }, avatarDefinition: { assets: s.items.map((x) => ({ id: Number(x.id) })), bodyColors, playerAvatarType: { playerAvatarType: type }, scales } });
    for (let i = 0; i < 10; i++) {
      const r = await fetch("https://avatar.roblox.com/v1/avatar/render", { method: "POST", credentials: "include", headers: { "content-type": "application/json", "x-csrf-token": skinCsrf }, body });
      if (r.status === 403 && r.headers.get("x-csrf-token") && r.headers.get("x-csrf-token") !== skinCsrf) { skinCsrf = r.headers.get("x-csrf-token"); continue; }
      if (r.status === 429) { await wait(5000); continue; }
      if (!r.ok) break;
      const d = await r.json();
      if (d.state === "Completed" && d.imageUrl) return d.imageUrl;
      if (d.state === "Error" || d.state === "Blocked") break;
      await wait(1200);
    }
    throw new Error("rendu impossible");
  }
  RS.renderSkin = renderSkin; // aussi pour la fiche des comptes bannis (banned.js)
  async function skinNext() {
    if (skinBusy || !skinQueue.length) return;
    skinBusy = true;
    const { key, s } = skinQueue.shift();
    let url = "";
    try { url = await renderSkin(s); } catch (e) { skinBad.add(key); }
    if (url) {
      SK[key] = { u: url, at: Date.now() };
      try { localStorage.setItem("rsuivi_skins", JSON.stringify(Object.fromEntries(Object.entries(SK).filter(([, v]) => Date.now() - v.at < SKIN_TTL).slice(-120)))); } catch (e) {}
    }
    for (const el of skinWait.get(key) || []) el.replaceWith(url ? h("img", { class: "skin", src: url, alt: "" }) : skinHolder(t("Image indisponible")));
    skinWait.delete(key);
    skinBusy = false;
    skinNext();
  }
  // un côté : le skin dessiné, et à sa droite ses objets (ceux qui changent d'abord, avec un trait de couleur)
  function skinSide(s, other, label, cls) {
    const there = new Set(other.items.map((x) => String(x.id)));
    const item = (x, extra) => h("a", { class: "ac" + extra, href: "/catalog/" + x.id, title: x.name }, h(TH.a[x.id] ? "img" : "i", { src: TH.a[x.id] || false, alt: "" }), h("span", {}, x.name));
    return h("div", { class: "side" }, h("div", { class: "pic" }, skinImg(s), h("small", {}, label)),
      h("div", { class: "acs" }, s.items.filter((x) => !there.has(String(x.id))).map((x) => item(x, " " + cls)), s.items.filter((x) => there.has(String(x.id))).map((x) => item(x, ""))));
  }

  function userLink(id, name) {
    return h("span", { class: "who" }, ava(id), h("a", { href: "/users/" + id + "/profile" }, name));
  }
  function eventRow(ev, withDate) {
    const d = ev.data || {};
    const [sym, col] = /_count$/.test(ev.type) ? ICON[d.n > 0 ? "friend_add" : "friend_remove"] : ICON[ev.type] || ["•", "#fff"];
    const tm = withDate
      ? new Date(ev.t).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" }) + " · " + new Date(ev.t).toLocaleTimeString(RS.locale(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      : new Date(ev.t).toLocaleTimeString(RS.locale(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    let body;
    switch (ev.type) {
      case "friend_add": body = [t("Nouvel ami : "), userLink(d.id, d.name)]; break;
      case "friend_remove": body = [t("Ami retiré : "), userLink(d.id, d.name)]; break;
      case "friend_join": body = [userLink(d.id, d.name), t(" a rejoint "), d.placeId ? gico(d.placeId) : "", " ", t(d.game || "")]; break;
      case "friend_leave": body = [userLink(d.id, d.name), h("span", { class: "dim" }, t(" a quitté ")), d.placeId ? gico(d.placeId) : "", " ", h("span", { class: "dim" }, t(d.game || ""))]; break;
      case "follow_add": body = [t("Suit maintenant : "), userLink(d.id, d.name)]; break;
      case "follow_remove": body = [t("Ne suit plus : "), userLink(d.id, d.name)]; break;
      case "follower_add": body = [t("Nouvel abonné : "), userLink(d.id, d.name)]; break;
      case "follower_remove": body = [t("Abonné perdu : "), userLink(d.id, d.name)]; break;
      case "friend_count": case "follow_count": case "follower_count":
        body = [t(RS.countText(ev.type, d.n)), Math.abs(d.n) > 1 ? " ×" + Math.abs(d.n) : "", h("span", { class: "dim" }, d.hidden ? t(" · liste masquée") : t(" · nom inconnu (vu PC éteint)"))];
        break;
      case "badge_new": body = [t("Badge obtenu : "), h("a", { href: "/badges/" + d.id }, d.name)]; break;
      case "name_change":
        body = d.old !== d.new
          ? [t("Pseudo affiché : "), h("span", { class: "dim" }, d.old), " → ", h("b", {}, d.new)]
          : [t("Nom d'utilisateur : "), h("span", { class: "dim" }, "@" + d.oldName), " → ", h("b", {}, "@" + d.newName)];
        break;
      case "bio_change": {
        const cut = (s) => (s.length > 160 ? s.slice(0, 160) + "…" : s);
        body = [t("Bio modifiée"), h("div", { class: "dim", style: "white-space:pre-wrap;word-break:break-word" }, t("Avant : ") + (d.old ? cut(d.old) : t("(vide)"))),
          h("div", { style: "white-space:pre-wrap;word-break:break-word" }, t("Après : ") + (d.new ? cut(d.new) : t("(vide)")))];
        break;
      }
      case "avatar_change": {
        const chip = (x, sign, color) => h("a", { class: "it", href: "/catalog/" + x.id, title: x.name },
          h("b", { style: "color:" + color }, sign), h(TH.a[x.id] ? "img" : "span", { class: "gi", src: TH.a[x.id] || false, alt: "" }), h("span", {}, x.name));
        // repliée par défaut : deux mini photos et « Skin changé », les deux skins en détail au clic.
        // Les changements anciens n'ont pas les skins complets : on montre alors l'objet retiré et l'objet mis.
        const objet = (x) => h(x && TH.a[x.id] ? "img" : "i", { class: "skin", src: (x && TH.a[x.id]) || false, alt: "" });
        const mini = (x) => h("span", { class: "mini-skin" }, x);
        const photos = d.before && d.after
          ? [mini(skinImg(d.before)), h("span", { class: "dim" }, "→"), mini(skinImg(d.after))]
          : [mini(objet((d.removed || [])[0])), h("span", { class: "dim" }, "→"), mini(objet((d.added || [])[0]))];
        const box = h("details", { class: "sess" },
          h("summary", { class: "row" }, h("span", { class: "sym", style: "color:" + col }, sym), h("span", { class: "txt skinline" }, photos, h("b", {}, t("Skin changé"))), h("span", { class: "time" }, tm)),
          h("div", { class: "skinbody" },
            d.body ? h("div", { class: "dim" }, t("Corps modifié (couleurs ou taille)")) : "",
            d.before && d.after
              ? h("div", { class: "swap" }, skinSide(d.before, d.after, d.before.guessed ? t("Avant (corps estimé)") : t("Avant"), "out"), h("span", { class: "arrow" }, "→"), skinSide(d.after, d.before, t("Après"), "in"))
              : h("div", { class: "its" }, (d.added || []).map((x) => chip(x, "+", "#6bd68a")), (d.removed || []).map((x) => chip(x, "−", "#ff7a7a")))));
        box.open = openCards.has(ev.id);
        box.addEventListener("toggle", () => { if (box.open) openCards.add(ev.id); else openCards.delete(ev.id); });
        return box;
      }
      case "online": body = [t("En ligne")]; break;
      case "offline": body = [t("Hors ligne")]; break;
      case "offline_game": body = [t("Hors ligne (a quitté le jeu) "), d.placeId ? gico(d.placeId) : "", d.name ? " " + t(d.name) : "", d.dur ? " · " + fmt(d.dur) : ""]; break;
      case "left_game": body = [t("A quitté le jeu "), d.placeId ? gico(d.placeId) : "", d.name ? " " + t(d.name) : "", d.dur ? " · " + fmt(d.dur) : ""]; break;
      case "studio": body = [t("Roblox Studio ouvert")]; break;
      default: body = [ev.type];
    }
    return h("div", { class: "row" }, h("span", { class: "sym", style: "color:" + col }, sym), h("span", { class: "txt" }, body), h("span", { class: "time" }, tm));
  }
  // ---------- une carte par partie ----------
  const openCards = new Set();
  const clock = (ts) => new Date(ts).toLocaleTimeString(RS.locale(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  function sessionCard(c) {
    const d = c.game.data;
    const parts = [t("environ ") + fmt(d.dur)];
    if (c.badges) parts.push(c.badges + t(c.badges > 1 ? " badges obtenus pendant la session" : " badge obtenu pendant la session"));
    if (c.live) parts.push(t("en cours"));
    if (d.remote) parts.push(t("estimé (PC éteint)"));
    const nextDay = !c.live && new Date(c.t).toLocaleDateString("sv") !== new Date(c.end).toLocaleDateString("sv");
    const line = (...x) => h("div", { class: "sline" }, ...x);
    const info = [line(t("De ") + clock(c.t) + t(" à ") + (c.live ? t("maintenant") : clock(c.end)) + (nextDay ? t(" (le lendemain)") : ""))];
    if (d.remote) info.push(line(h("span", { class: "dim" }, t("Vu par le serveur pendant que le PC était éteint : seul le statut est connu."))));
    else {
      const ids = Object.keys(d.with || {});
      if (d.hidden) info.push(line(h("span", { class: "dim" }, t("Serveur masqué : impossible de voir avec qui."))));
      else if (ids.length) info.push(line(t("Avec "), ...ids.flatMap((id, i) => [i ? ", " : "", userLink(id, d.with[id])])));
      // « privé » n'était qu'une déduction : seul « public » (trouvé dans la liste) est établi
      info.push(line(h("span", { class: "dim" }, d.server === "public" ? t("Serveur public") + (d.players ? " · " + d.players + t(" joueurs à l'arrivée") : "") : t("Type de serveur : inconnu"))));
      if (d.full) info.push(line(h("span", { class: "full" }, t("Serveur complet à l'arrivée"))));
    }
    const when = new Date(c.t).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" }) + " · " + clock(c.t);
    const box = h("details", { class: "sess" },
      h("summary", { class: "row" },
        h("span", { class: "sym", style: "color:" + (d.remote ? "#9a9c9e" : "#6bd68a") }, "▶"),
        h("span", { class: "txt" }, d.placeId ? gico(d.placeId) : "", " ", d.placeId ? h("a", { href: "/games/" + d.placeId }, t(d.name)) : h("b", {}, t(d.name)), h("span", { class: "dim" }, " · " + parts.join(" · "))),
        h("span", { class: "time" }, when)),
      h("div", { class: "sbody" }, info, c.inside.map((e) => eventRow(e, false))));
    box.open = openCards.has(c.id);
    box.addEventListener("toggle", () => { if (box.open) openCards.add(c.id); else openCards.delete(c.id); });
    return box;
  }
  function dayLabel(ts) {
    const d = new Date(ts), n = new Date();
    const k = (x) => x.toLocaleDateString("sv");
    if (k(d) === k(n)) return t("Aujourd'hui");
    if (k(d) === k(new Date(n - 86400000))) return t("Hier");
    return d.toLocaleDateString(RS.locale(), { weekday: "long", day: "numeric", month: "long" });
  }

  let panel = null, curUid = null, curName = "", curUser = null, tab = "activity", filter = "all", showCfg = false;

  function buildPanel() {
    const host = document.createElement("div");
    host.id = "rsuivi-panel";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host{all:initial}
      *{box-sizing:border-box}
      .card{background:var(--rs-bg,#1c1e20);color:var(--rs-fg,#f2f4f5);border-radius:12px;font:13px/1.4 "Builder Sans",Arial,sans-serif;overflow:hidden;border:1px solid var(--rs-bd,#3a3d40);border-top:3px solid #ff8a3d;width:100%;box-shadow:0 4px 18px rgba(0,0,0,.35)}
      .card.float{border-top-width:1px}
      .card.float{width:max-content;max-width:100%;box-shadow:0 6px 24px rgba(0,0,0,.5)}
      .card.float.open{width:620px}
      .hd{display:flex;gap:8px;align-items:center;padding:10px 14px;flex-wrap:wrap}
      .card.float .hd{background:#335fff;cursor:default}
      .card.float.open .hd{background:var(--rs-hv,#2a2c2e)}
      .ttl{font-size:15px;cursor:default}.card.float .ttl{cursor:pointer}
      .sp{flex:1}
      .rng{color:var(--rs-mut,#9a9c9e);font-size:12px}.card.float:not(.open) .rng{color:#dfe6ff}
      select.ctl{background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5);border:0;border-radius:8px;padding:5px 8px;font:inherit}
      button{all:unset;cursor:pointer;background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5);padding:5px 12px;border-radius:8px;font-weight:600}
      button:hover{filter:brightness(1.2)}
      button.ic{padding:5px 9px}
      button.orange{background:#ff8a3d;color:#1a1a1a;border-radius:16px}
      button.tab.on{background:var(--rs-fg,#f2f4f5);color:var(--rs-bg,#232527)}
      .card.float:not(.open) .ctl{display:none}
      .card.float:not(.open) .cfg,.card.float:not(.open) .body{display:none}
      .cfg{display:flex;flex-wrap:wrap;gap:8px;padding:0 14px 10px}
      label.f{display:flex;gap:6px;align-items:center;background:var(--rs-hv2,#393b3d);border-radius:20px;padding:4px 12px;cursor:pointer;user-select:none}
      label.f.on{background:#335fff}label.f input{display:none}
      .body{padding:0 14px 12px;max-height:360px;overflow:auto;border-top:1px solid var(--rs-hv,#2f3133)}
      .card.float.open .body{max-height:60vh}
      .row{display:flex;gap:10px;padding:7px 4px;border-bottom:1px solid var(--rs-hv,#2f3133);align-items:center}
      .av{display:inline-block;width:22px;height:22px;border-radius:50%;vertical-align:middle;margin-right:5px;background:var(--rs-hv2,#393b3d);object-fit:cover}
      .gi{display:inline-block;width:28px;height:28px;border-radius:6px;vertical-align:middle;margin:0 2px;background:var(--rs-hv2,#393b3d);object-fit:cover}
      .who{white-space:nowrap;margin-right:2px}
      .txt{min-width:0}
      .swap{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px}
      .arrow{color:var(--rs-mut,#9a9c9e);font-size:20px}
      .side{flex:1 1 250px;display:flex;gap:8px;background:var(--rs-hv,#2f3133);border-radius:10px;padding:8px;min-width:0}
      .pic{flex:none;width:120px;text-align:center}.pic small{color:var(--rs-mut,#9a9c9e)}
      .skin{display:flex;align-items:center;justify-content:center;width:120px;height:120px;border-radius:8px;background:var(--rs-hv2,#393b3d);object-fit:contain;font-style:normal;color:var(--rs-mut,#9a9c9e)}
      .acs{flex:1;min-width:0;max-height:138px;overflow:auto;scrollbar-width:thin}
      .ac{display:flex;gap:6px;align-items:center;font-size:11px;color:inherit;padding:2px 6px;border-radius:5px;opacity:.6}
      .ac.out{opacity:1;box-shadow:inset 3px 0 #ff7a7a}.ac.in{opacity:1;box-shadow:inset 3px 0 #6bd68a}
      .ac img,.ac i{width:22px;height:22px;flex:none;border-radius:5px;background:var(--rs-hv2,#393b3d)}
      .ac span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .its{display:flex;flex-wrap:wrap;gap:6px;margin-top:5px}
      .it{display:inline-flex;align-items:center;gap:5px;background:var(--rs-hv,#2f3133);border-radius:8px;padding:3px 9px 3px 7px;color:inherit;max-width:240px}
      .it span:last-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}
      .sym{width:18px;text-align:center}.txt{flex:1}.time{color:var(--rs-mut,#9a9c9e);font-size:12px;white-space:nowrap}
      .dim{color:var(--rs-mut,#9a9c9e)}a{color:#8fb0ff;text-decoration:none}a:hover{text-decoration:underline}
      .day{color:var(--rs-mut,#9a9c9e);font-weight:700;margin:12px 0 2px;text-transform:capitalize;font-size:12px}
      .tot{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0 14px}
      .tot div{background:var(--rs-hv,#2f3133);border-radius:10px;padding:10px 16px;min-width:130px}.tot b{display:block;font-size:20px}
      .bar{display:grid;grid-template-columns:200px 1fr 80px;gap:10px;align-items:center;margin:6px 0}
      .bar i{display:block;height:10px;background:#335fff;border-radius:5px}
      .empty{color:var(--rs-mut,#9a9c9e);padding:18px 0}
      .warn{color:#ffb86b;font-size:12px;margin-top:10px}
      .wrap{display:flex;flex-direction:column;gap:14px}
      .wrap.fl .fc{display:none}
      .card.fc{border-top-color:#335fff}
      .fh{display:flex;gap:8px;align-items:center;padding:10px 14px}
      .fbody{padding:0 14px 8px;max-height:240px;overflow:auto;border-top:1px solid var(--rs-bd,#3a3d40)}
      .sess summary{list-style:none;cursor:pointer}.sess summary::-webkit-details-marker{display:none}
      .sess summary::after{content:"▾";color:var(--rs-mut,#9a9c9e);font-size:11px}.sess[open] summary::after{content:"▴"}
      .sess summary:hover{background:var(--rs-hv,#2f3133)}
      .skinline{display:flex;align-items:center;gap:7px}
      .mini-skin{flex:none;width:34px;height:34px;border-radius:8px;overflow:hidden;background:var(--rs-hv2,#393b3d)}
      .mini-skin .skin{width:34px;height:34px;border-radius:0;transform:scale(1.35);font-size:11px}
      .skinbody{padding:0 4px 10px 32px;border-bottom:1px solid var(--rs-hv,#2f3133)}
      .sbody{margin:0 0 6px 28px;padding:4px 0 0 10px;border-left:2px solid var(--rs-hv2,#393b3d)}
      .sline{padding:2px 4px}.full{color:#ffb86b}
      .tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap;width:100%}
      .note{color:var(--rs-mut,#9a9c9e);font-size:12px;margin-top:8px}
      button.mini{padding:3px 9px;font-size:12px}button.mini.on{background:#335fff;color:#fff}
    </style>
    <div class="wrap">
      <div class="card fc"><div class="fh"></div><div class="fbody"></div></div>
      <div class="card main"><div class="hd"></div><div class="cfg"></div><div class="body"></div></div>
    </div>`;
    host._root = root;
    return host;
  }

  function setMode(host, m) {
    host._mode = m;
    host._root.querySelector(".card.main").classList.toggle("float", m === "float");
    host._root.querySelector(".wrap").classList.toggle("fl", m === "float");
    host.style.cssText = m === "inline"
      ? "display:block;margin:0 0 28px;width:100%;"
      : "display:block;position:fixed;left:260px;bottom:12px;z-index:2147483000;max-width:calc(100vw - 280px)";
    themeKey = ""; applyTheme(true); // cssText vient d'effacer les variables de thème
  }

  // Intégré à la page, juste sous la section Friends ; sinon pastille flottante
  function placePanel() {
    if (!panel) return;
    // au-dessus de « Currently Wearing » ; à défaut sous Friends
    const top = document.querySelector(".profile-currently-wearing");
    const next = document.getElementById("rsuivi-wear") || top; // nos cartes « portés » et « temps de jeu » suivent le panneau
    const fr = document.querySelector(".react-friends-carousel-container");
    if (next && next.parentElement) {
      if (panel._mode !== "inline") { setMode(panel, "inline"); refresh(); }
      if (panel.nextElementSibling !== next) next.insertAdjacentElement("beforebegin", panel);
    } else if (fr && fr.parentElement) {
      if (panel._mode !== "inline") { setMode(panel, "inline"); refresh(); }
      if (panel.previousElementSibling !== fr) fr.insertAdjacentElement("afterend", panel);
    } else if (panel._mode !== "float" || !panel.isConnected) {
      setMode(panel, "float");
      document.body.append(panel);
      refresh();
    }
  }

  const refresh = () => refreshInner().catch((e) => console.warn("[Roblox Suivi] panneau", e));
  async function refreshInner() {
    if (!panel || !curUid) return;
    const root = panel._root;
    if (root.activeElement && root.activeElement.tagName === "SELECT") return;
    const st = await send({ type: "getState", uid: curUid });
    const card = root.querySelector(".card.main"), hd = root.querySelector(".hd"), cfg = root.querySelector(".cfg"), body = root.querySelector(".body");
    if (!st.ok) { hd.textContent = t("Erreur : ") + st.error; return; }
    // rien de neuf = on ne reconstruit pas le DOM
    // anciennes lignes « a quitté » sans identifiant de jeu : on le reprend du lancement du même jeu
    const placeByName = {};
    for (const e of st.events) {
      if (e.type === "game" && e.data.placeId) placeByName[e.data.name] = e.data.placeId;
      else if ((e.type === "left_game" || e.type === "offline_game") && !e.data.placeId && placeByName[e.data.name]) e.data.placeId = placeByName[e.data.name];
    }
    loadThumbs(st.events.slice(-150));
    const opts = await readOpts();
    const sig = JSON.stringify([Object.keys(TH.u).length, Object.keys(TH.p).length, tab, filter, showCfg, panel._mode, st.tracked, st.counts, st.status, st.pres, st.events.length, st.events[st.events.length - 1], Object.keys(st.stats.days || {}).length, st.sentRequest, opts.presets, !!curUser, st.hidden]);
    if (sig === panel._sig && card.dataset.open === String(card.classList.contains("open"))) return;
    panel._sig = sig;
    card.dataset.open = String(card.classList.contains("open"));
    const features = (st.tracked && st.tracked.features) || {};
    const hhmm = (t) => new Date(t).toLocaleTimeString(RS.locale(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const save = async (nf) => { await send({ type: "setTrack", uid: curUid, name: curName, features: nf }); refresh(); };

    // en-tête : titre, filtre, ⚙, bouton orange, onglets, plage
    // blur : tant qu'un menu a le focus le panneau ne se redessine pas (pour ne pas le fermer sous la souris)
    const sel = h("select", { class: "ctl", onchange: () => { filter = sel.value; tab = "activity"; sel.blur(); body.scrollTop = 0; refresh(); } },
      [["all", t("Tout")], ["game", t("Jeux")], ["status", t("En ligne")], ["social", t("Abonnements") + " / " + t("Abonnés")], ["badge", "Badges"], ["bio", "Bio"], ["name", t("Pseudo affiché")], ["avatar", "Skin"]].map(([k, l]) => { const o = h("option", { value: k }, l); o.selected = k === filter; return o; }));
    hd.replaceChildren(
      h("b", { class: "ttl", onclick: () => card.classList.toggle("open") }, panel._mode === "float" ? t("Roblox Suivi") : t("Activité du joueur")),
      sel,
      h("button", { class: "ctl ic", title: t("Choisir quoi suivre"), onclick: () => { showCfg = !showCfg; refresh(); } }, "⚙"),
      st.tracked
        ? h("button", { class: "ctl orange", onclick: () => save({}) }, t("Arrêter le suivi"))
        : h("button", { class: "ctl orange", onclick: () => save(RS.preset(opts, opts.startPreset || "full")) }, t("Commencer le suivi")),
      h("span", { class: "sp" }),
      ...[["activity", t("Activité")], ["time", t("Temps (30 j)")]].map(([k, l]) => h("button", { class: "ctl tab" + (tab === k ? " on" : ""), onclick: () => { tab = k; refresh(); } }, l)),
      h("span", { class: "rng" }, st.tracked
        ? t("Depuis le ") + new Date(st.tracked.since).toLocaleDateString(RS.locale(), { day: "numeric", month: "short" }) + t(" · relevé ") + (st.status.lastTick ? hhmm(st.status.lastTick) : "—")
        : t("Pas encore suivi")));

    // rectangle « Changements d'amis » : uniquement amis ajoutés / retirés
    const fh = root.querySelector(".fh"), fbody = root.querySelector(".fbody");
    const fev = st.events.filter(isFriendChange).reverse().slice(0, 300);
    const masked = (st.hidden || []).includes("friends");
    fh.replaceChildren(
      h("b", { class: "ttl" }, t("Changements d'amis")),
      features.friends
        ? h("button", { class: "ctl orange", onclick: () => save(Object.assign({}, features, { friends: false })) }, t("Arrêter le suivi des amis"))
        : h("button", { class: "ctl orange", onclick: () => save(Object.assign({}, features, { friends: true })) }, t("Suivre les amis")),
      h("span", { class: "sp" }),
      h("span", { class: "rng" }, features.friends
        ? (st.counts.friends != null ? st.counts.friends + t(" amis · ") : "") + (masked ? t("liste masquée") + " · " : "") + fev.length + t(" changement") + (fev.length > 1 ? "s" : "")
        : t("Suivi des amis désactivé")));
    fbody.replaceChildren(listRows(fev, features.friends
      ? masked ? t("Roblox ne montre pas la liste d'amis de ce profil (sans doute cachée, ou tu es bloqué).") + " " + t("Seul le nombre est suivi : les changements apparaîtront sans nom.")
      : t("Aucun changement d'amis pour l'instant. Les ajouts et retraits apparaîtront ici.")
      : t("Clique sur « Suivre les amis » pour enregistrer les ajouts et retraits d'amis."), true));

    // copie rapide : @pseudo, numéro, lien
    const copy = (label, value) => {
      const b = h("button", { class: "ctl mini", title: value, onclick: () => navigator.clipboard.writeText(value).then(() => { b.textContent = t("Copié ✓"); setTimeout(() => { b.textContent = label; }, 1200); }) }, label);
      return b;
    };
    hd.append(h("div", { class: "tools ctl" }, h("span", { class: "rng" }, t("Copier :")),
      curUser ? copy(t("Pseudo"), curUser.name) : "",
      copy("ID", curUid), copy(t("Lien du profil"), "https://www.roblox.com/users/" + curUid + "/profile"),
      st.sentRequest ? h("span", { class: "rng" }, " · " + t("Demande d'ami envoyée depuis ce profil le ") + new Date(st.sentRequest).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" })) : ""));

    // cases : quoi suivre
    cfg.style.display = showCfg ? "" : "none";
    const same = (a) => FEATURES.every(([k]) => !!features[k] === a[k]);
    const presets = h("div", { class: "tools" }, h("span", { class: "rng" }, t("Préréglages :")),
      RS.PRESETS.map(([key, label]) => h("button", { class: "mini" + (same(RS.preset(opts, key)) ? " on" : ""), onclick: () => save(RS.preset(opts, key)) }, t(label))),
      h("span", { class: "sp" }),
      h("button", { class: "mini", onclick: async () => {
        if (!confirm(t("Effacer tout l'historique de ce joueur ? (ici, et sur ton serveur s'il y en a un)"))) return;
        await send({ type: "clearHistory", uid: curUid }); refresh();
      } }, t("Effacer l'historique")));
    cfg.replaceChildren(presets, ...FEATURES.map(([k, label]) => {
      const cnt = st.counts[k] != null && k !== "presence" ? " (" + st.counts[k] + ")" : "";
      const inp = h("input", { type: "checkbox" });
      inp.checked = !!features[k];
      inp.addEventListener("change", () => save(Object.assign({}, features, { [k]: inp.checked })));
      return h("label", { class: "f" + (features[k] ? " on" : "") }, inp, t(label) + cnt);
    }));

    const scroll = body.scrollTop;
    if (skinSeen) skinSeen.disconnect(); // les anciennes lignes vont être remplacées
    const nodes = [tab === "activity" ? renderActivity(st) : renderTime(st)];
    if (st.status && st.status.error) nodes.push(h("div", { class: "warn" }, t("Dernière erreur : ") + st.status.error));
    nodes.push(h("div", { class: "warn" }, t("Le suivi tourne en arrière-plan tant que Chrome est lancé. Les changements entre deux relevés (1 min pour la présence, la bio, le skin et les amis, 5 à 15 min pour les autres listes, davantage avec beaucoup de profils) peuvent passer inaperçus.")));
    body.replaceChildren(...nodes);
    body.scrollTop = scroll;
  }

  const isFriendChange = (e) => /^friend_(add|remove|count)$/.test(e.type);
  function listRows(evs, emptyText, withDate) {
    const out = [];
    if (!evs.length) out.push(h("div", { class: "empty" }, emptyText));
    let last = "";
    for (const e of evs) {
      const d = dayLabel(e.t);
      if (d !== last) { out.push(h("div", { class: "day" }, d)); last = d; }
      out.push(e.type === "session" ? sessionCard(e) : eventRow(e, withDate));
    }
    return h("div", {}, out);
  }
  function renderActivity(st) {
    // les changements d'amis ont leur propre rectangle (sauf en mode pastille flottante)
    const match = (e) => (!isFriendChange(e) || panel._mode === "float") && (filter === "all" || (filter === "game" && ["game", "left_game", "offline_game", "friend_join", "friend_leave"].includes(e.type)) || (filter === "status" && ["online", "offline", "studio"].includes(e.type)) || (filter === "social" && /^follow/.test(e.type)) || (filter === "badge" && e.type === "badge_new") || (filter === "bio" && e.type === "bio_change") || (filter === "name" && e.type === "name_change") || (filter === "avatar" && e.type === "avatar_change"));
    // « Tout » et « Jeux » : une carte par partie. Les autres filtres montrent chaque ligne.
    const list = filter === "all" || filter === "game" ? RS.group(st.events, { [curUid]: st.pres }).filter((x) => x.type === "session" || match(x)) : st.events.filter(match);
    const evs = list.reverse().slice(0, 200);
    return listRows(evs, st.tracked ? t("Rien à signaler pour l'instant. Les changements apparaîtront ici.") : t("Clique sur « Commencer le suivi » pour enregistrer ce joueur (⚙ pour choisir quoi suivre)."), true);
  }

  function renderTime(st) {
    const days = st.stats.days || {};
    const tot = { online: 0, game: 0, studio: 0, est: 0 }, games = {};
    const limit = new Date(Date.now() - 30 * 86400000).toLocaleDateString("sv");
    for (const d in days) if (d >= limit) {
      tot.online += days[d].online; tot.game += days[d].game; tot.studio += days[d].studio; tot.est += days[d].est || 0;
      for (const g in days[d].games) games[g] = (games[g] || 0) + days[d].games[g];
    }
    const top = Object.entries(games).sort((a, b) => b[1] - a[1]).slice(0, 12);
    const max = top.length ? top[0][1] : 1;
    const out = [h("div", { class: "tot" },
      h("div", {}, h("b", {}, fmt(tot.game)), t("en jeu")),
      h("div", {}, h("b", {}, fmt(tot.online)), t("en ligne (hors jeu)")),
      h("div", {}, h("b", {}, fmt(tot.studio)), t("dans Studio")))];
    if (tot.est >= 1) out.push(h("div", { class: "note" }, t("Dont ") + fmt(tot.est) + t(" estimés d'après le serveur (PC éteint) : statut seul, jeu non identifié. Le reste a été vu par ce PC.")));
    if (!top.length) out.push(h("div", { class: "empty" }, t("Pas encore de temps enregistré. Il est compté à partir du moment où tu actives « En ligne, jeux et temps ».")));
    for (const [n, m] of top) out.push(h("div", { class: "bar" }, h("span", {}, t(n)), h("i", { style: "width:" + Math.max(2, (m / max) * 100) + "%" }), h("span", { class: "dim" }, fmt(m))));
    return h("div", {}, out);
  }

  async function ensurePanel() {
    const m = location.pathname.match(/^\/users\/(\d+)\/profile/);
    if (!m) { if (panel) { panel.remove(); panel = null; curUid = null; } return; }
    if (!document.body) return;
    if (panel && curUid === m[1]) { placePanel(); return; }
    if (panel) panel.remove();
    curUid = m[1];
    curUser = null;
    curName = (document.title || "").replace(/\s*-\s*Roblox.*/, "").trim() || curUid;
    panel = buildPanel();
    setMode(panel, "float");
    document.body.append(panel);
    applyTheme(true);
    placePanel();
    refresh();
    const asked = curUid;
    fetch("https://users.roblox.com/v1/users/" + asked).then((r) => r.json()).then((u) => { if (u && u.name && asked === curUid) { curName = u.name; curUser = u; refresh(); } }).catch(() => {});
  }

  // Demande d'ami envoyée depuis ce profil : notée seulement si Roblox confirme ensuite qu'elle est partie
  const ADD_FRIEND = /^(add friend|add connection|ajouter( en| comme)? (ami|connexion)|ajouter aux amis)/i;
  // sur window, dès le début de page : un script de Roblox ne peut pas avaler le clic avant nous
  window.addEventListener("click", (e) => {
    if (dead || !curUid) return;
    const b = e.composedPath().find((n) => n.tagName === "BUTTON" || n.tagName === "A");
    if (!b || !b.closest(".user-profile-header, .profile-platform-container")) return;
    if (!/AddFriend|AddConnection/i.test(b.id || "") && !ADD_FRIEND.test((b.textContent || "").trim())) return;
    const uid = curUid;
    const check = (again) => send({ type: "request:sent", uid }).then((r) => { if (r.ok) refresh(); else if (again) setTimeout(() => check(false), 5000); });
    setTimeout(() => check(true), 2500);
  }, true);

  // ---------- rejoindre depuis un profil ----------
  // Le bouton n'apparaît que quand Roblox montre la partie. On passe par le lanceur de Roblox (join.js).
  const joinKnown = {};
  function joinable(uid) {
    const k = joinKnown[uid] || (joinKnown[uid] = { join: false, at: 0, asking: false });
    if (!k.asking && !document.hidden && Date.now() - k.at > 30000) {
      k.asking = true;
      send({ type: "join:state", uid: Number(uid) }).then((r) => { k.asking = false; k.at = Date.now(); if (r.ok) k.join = r.join; });
    }
    return k.join;
  }
  function ensureJoin() {
    const m = location.pathname.match(/^\/(?:[a-z]{2}\/)?users\/(\d+)\/profile/);
    const me = document.querySelector('meta[name="user-data"]');
    if (!optsCache || optsCache.joinButton === false || !m || (me && me.dataset.userid === m[1])) return;
    const can = joinable(m[1]);
    for (const box of document.querySelectorAll(".user-profile-header .button-container")) {
      const buttons = [...box.querySelectorAll("button:not([data-rs-join])")];
      let mine = box.querySelector("button[data-rs-join]");
      const theirs = buttons.some((b) => /Join(Experience|Game)?$/i.test(b.id) || /^(join|rejoindre)$/i.test(b.textContent.trim()));
      if (mine && (theirs || !can || mine.dataset.rsJoin !== m[1])) { mine.remove(); mine = null; }
      if (mine || theirs || !can || !buttons.length) continue;
      // copie d'un bouton de Roblox pour avoir son allure ; la copie n'a aucune de ses actions
      const like = buttons[buttons.length - 1], old = like.textContent.trim();
      mine = like.cloneNode(true);
      mine.removeAttribute("id");
      mine.removeAttribute("disabled");
      mine.type = "button";
      const label = [...mine.querySelectorAll("*")].find((x) => !x.children.length && old && x.textContent.trim() === old);
      (label || mine).textContent = t("Rejoindre");
      mine.dataset.rsJoin = m[1];
      mine.title = t("Lance Roblox et te met dans sa partie.");
      mine.addEventListener("click", (e) => {
        e.preventDefault(); e.stopPropagation();
        window.postMessage({ rsuiviJoin: Number(m[1]) }, location.origin);
      });
      box.prepend(mine);
    }
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || !e.data.rsuiviJoinFailed) return;
    for (const b of document.querySelectorAll("button[data-rs-join]")) b.title = t("Impossible de lancer Roblox depuis cette page.");
    alert(t("Impossible de lancer Roblox depuis cette page."));
  });

  // ---------- accueil : « Continue » avant les recommandations ----------
  // On ne déplace rien dans la page (React la reconstruit) : seul l'ordre d'affichage change.
  function ensureContinueFirst() {
    const style = document.getElementById("rsuivi-home-style");
    if (!optsCache || optsCache.continueFirst === false) { if (style) style.remove(); return; }
    if (style) return;
    const row = "div:has(> div > .sdui-home-friends-carousel) > div";
    const st = document.createElement("style");
    st.id = "rsuivi-home-style";
    st.textContent = row + ":has(> .sdui-home-friends-carousel) > *{order:-2!important}" + row + ':has(a[href*="/charts/v2/Continue"]) > *{order:-1!important}';
    RS.hang(st);
  }

  // ---------- serveurs pleins ----------
  // Le nombre en attente vient de Roblox (background.js, queueOf) ; sans réponse, on écrit « File inconnue ».
  const queueKnown = new Map(); // serveur → { t, r }
  function showQueue(b, r) {
    if (r && r.free) { b.removeAttribute("data-rs-queue"); b.removeAttribute("title"); return; }
    const label = r && r.queue ? t("Rejoindre · ") + r.queue + t(" en attente") : r && r.banned ? t("Banni de ce jeu") : t("Rejoindre · File inconnue");
    const title = r && r.queue ? t("Serveur plein : nombre en attente donné par Roblox.") : r && r.banned ? t("Roblox répond que ton compte est banni de ce jeu : pas de file pour toi.") : t("Serveur plein. Roblox n'a pas donné la file") + (r && r.why ? " (" + r.why + ")." : ".");
    if (b.getAttribute("data-rs-queue") !== label) b.setAttribute("data-rs-queue", label);
    if (b.title !== title) b.title = title;
  }
  async function loadQueue(placeId, gameId) {
    const known = queueKnown.get(gameId) || { r: null };
    queueKnown.set(gameId, { t: Date.now(), r: known.r });
    const r = await send({ type: "queue:get", placeId, gameId });
    queueKnown.set(gameId, { t: Date.now(), r: r.ok ? r : { why: r.error || "" } });
    ensureQueue();
  }
  function ensureQueue() {
    if (!optsCache || optsCache.queueLabel === false || !/\/games\/\d+/.test(location.pathname)) return;
    if (!document.getElementById("rsuivi-queue-style")) {
      const style = document.createElement("style");
      style.id = "rsuivi-queue-style";
      style.textContent = ".game-server-join-btn[data-rs-queue]{font-size:0!important;height:auto!important;min-height:28px;white-space:normal!important;line-height:13px!important;padding-top:2px!important;padding-bottom:2px!important}.game-server-join-btn[data-rs-queue]::after{content:attr(data-rs-queue);font-size:11px}";
      RS.hang(style);
    }
    let asked = 0;
    for (const b of document.querySelectorAll(".game-server-join-btn")) {
      const card = b.closest("li"), status = card && card.querySelector(".rbx-game-status");
      const n = status && status.textContent.match(/\d+/g);
      const full = !!n && n.length >= 2 && Number(n[1]) > 0 && Number(n[0]) >= Number(n[1]);
      if (!full) {
        if (b.hasAttribute("data-rs-queue")) { b.removeAttribute("data-rs-queue"); b.removeAttribute("title"); }
        continue;
      }
      const gameId = card.getAttribute("data-gameid"), placeId = Number(card.getAttribute("data-placeid"));
      const known = gameId && queueKnown.get(gameId);
      showQueue(b, known && known.r);
      // on (re)demande seulement les serveurs affichés à l'écran, toutes les 30 s
      const box = b.getBoundingClientRect();
      if (gameId && placeId && asked < 6 && !document.hidden && box.bottom > 0 && box.top < innerHeight && (!known || Date.now() - known.t > 30000)) { asked++; loadQueue(placeId, gameId); }
    }
  }

  // Anciens pseudos, sous le @pseudo du profil
  const oldNames = {};
  async function ensureOldNames() {
    const m = location.pathname.match(/^\/users\/(\d+)\/profile/);
    if (!m) return;
    const uid = m[1];
    const un = document.querySelector(".profile-platform-container .stylistic-alts-username");
    if (!un || !un.parentElement) return;
    if (oldNames[uid] === undefined) {
      // cache 24 h dans localStorage : affiché instantanément aux visites suivantes
      try {
        const c = JSON.parse(localStorage.getItem("rsuivi_old_" + uid) || "null");
        if (c && Date.now() - c.t < 86400000) oldNames[uid] = c.n;
      } catch (e) {}
    }
    if (oldNames[uid] === undefined) {
      oldNames[uid] = null;
      const r = await send({ type: "names:history", uid });
      oldNames[uid] = r.ok ? r.names : [];
      if (r.ok) try { localStorage.setItem("rsuivi_old_" + uid, JSON.stringify({ t: Date.now(), n: r.names })); } catch (e) {}
    }
    const list = oldNames[uid];
    let el = document.getElementById("rsuivi-old");
    if (!list || !list.length) { if (el) el.remove(); return; }
    const txt = t("Anciens pseudos : ") + list.join(", ");
    if (!el || !el.isConnected) {
      el = document.createElement("div");
      el.id = "rsuivi-old";
      el.style.cssText = "font-size:12px;opacity:.7;margin-top:2px;max-width:560px;";
      un.parentElement.insertAdjacentElement("afterend", el);
    }
    if (el.textContent !== txt) el.textContent = txt;
  }

  // ======================================================
  //  Recherche : résultat joueur direct (photo + pseudo) en haut du menu
  // ======================================================
  const srch = { term: "", users: [], timer: null, seq: 0 };
  function onSearchInput(v) {
    const term = v.trim();
    srch.term = term;
    clearTimeout(srch.timer);
    if (term.length < 3) { srch.users = []; renderSearch(); return; }
    srch.timer = setTimeout(async () => {
      const my = ++srch.seq;
      const r = await send({ type: "users:search", term });
      if (my !== srch.seq) return;
      srch.users = r.ok && Array.isArray(r.users) ? r.users : [];
      srch.forTerm = term;
      renderSearch();
    }, 150);
  }
  // Entrée = ouvre le profil du premier résultat joueur (au lieu de la page de recherche).
  // « rs-arrow » : l'utilisateur a pris les flèches du clavier, on rend la main à Roblox.
  // Posé sur window dès document_start : un script de la page prend sinon la touche avant nous.
  let enterTaken = false;
  window.addEventListener("keydown", (e) => {
    if (dead || !e.target || e.target.id !== "navbar-search-input" || e.isComposing) return;
    const page = document.documentElement.classList;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      // 1er appui vers le bas : du joueur on passe à la 1re ligne de Roblox (sans la sauter)
      if (e.key === "ArrowDown" && !page.contains("rs-arrow") && document.querySelector("li.rsuivi-user")) { e.preventDefault(); e.stopImmediatePropagation(); }
      page.add("rs-arrow");
      return;
    }
    if (e.key !== "Enter" || page.contains("rs-arrow")) return;
    const v = e.target.value.trim();
    if (v.length < 3) return;
    const ready = srch.forTerm === v;
    if (ready && !srch.users.length) return; // aucun joueur : Roblox fait sa recherche
    e.preventDefault(); e.stopImmediatePropagation();
    enterTaken = true;
    if (ready) { location.href = "/users/" + srch.users[0].id + "/profile"; return; }
    // Entrée tapée avant l'arrivée des résultats : on les attend
    send({ type: "users:search", term: v }).then((r) => {
      location.href = r.ok && r.users && r.users.length ? "/users/" + r.users[0].id + "/profile" : "/discover/?keyword=" + encodeURIComponent(v);
    });
  }, true);
  for (const type of ["keypress", "keyup"]) {
    window.addEventListener(type, (e) => {
      if (!enterTaken || e.key !== "Enter") return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (type === "keyup") enterTaken = false;
    }, true);
  }
  // Clic sur un joueur de la recherche : on ouvre nous-mêmes son profil dès l'appui. Sinon Roblox
  // (ou une autre extension) peut prendre le clic et lancer la recherche de jeux à la place.
  // Posé sur window dès document_start : passe avant les scripts de la page.
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "auxclick"]) {
    window.addEventListener(type, (e) => {
      const li = e.target && e.target.closest && e.target.closest("li.rsuivi-user");
      const a = li && li.querySelector("a");
      if (!a || dead) return;
      e.stopImmediatePropagation();
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return; // nouvel onglet : le lien fait son travail
      e.preventDefault();
      if (type === "pointerdown" || type === "click") location.href = a.href;
    }, true);
  }
  function renderSearch() {
    const ul = [...document.querySelectorAll("ul.dropdown-menu")].find((u) => u.querySelector(".navbar-search-option"));
    if (!ul) return;
    const mine = [...ul.querySelectorAll("li.rsuivi-user")];
    // si une autre extension (BTR…) affiche déjà un résultat joueur, on ne double pas
    const other = ul.querySelector(".btr-fastsearch-container, .btr-fastsearch");
    const key = srch.term + "|" + srch.users.map((u) => u.id).join(",");
    if (other || !srch.users.length) { mine.forEach((l) => l.remove()); return; }
    if (mine.length && mine[0].dataset.key === key) return;
    mine.forEach((l) => l.remove());
    // le premier joueur est surligné (c'est lui qu'Entrée ouvre), pas « … in Games »
    if (!document.getElementById("rsuivi-search-style")) {
      const st = document.createElement("style");
      st.id = "rsuivi-search-style";
      st.textContent = "html:not(.rs-arrow) ul.dropdown-menu:has(> li.rsuivi-user) > li.navbar-search-option.new-selected:not(.rsuivi-user){background-color:transparent!important}"
        + "html:not(.rs-arrow) ul.dropdown-menu > li.rsuivi-user:not(li.rsuivi-user ~ li){background-color:color-mix(in srgb, currentColor 12%, transparent)!important}";
      document.head.append(st);
    }
    const frag = document.createDocumentFragment();
    srch.users.forEach((u) => {
      const li = document.createElement("li");
      li.className = "navbar-search-option rbx-clickable-li rsuivi-user";
      li.dataset.key = key;
      const a = document.createElement("a");
      a.href = "/users/" + u.id + "/profile";
      a.style.cssText = "display:flex;align-items:center;gap:14px;padding:10px 16px;color:inherit;text-decoration:none;";
      // Roblox ne donne plus la photo d'un compte banni
      const img = document.createElement(u.banned && !u.thumb ? "span" : "img");
      if (img.tagName === "IMG") img.src = u.thumb || ""; else img.textContent = "🚫";
      img.style.cssText = "width:56px;height:56px;border-radius:50%;background:var(--rs-hv2,#393b3d);flex:none;object-fit:cover;display:flex;align-items:center;justify-content:center;font-size:24px;";
      const tt = document.createElement("span");
      tt.style.cssText = "display:flex;flex-direction:column;min-width:0;line-height:1.25;";
      const n1 = document.createElement("b");
      n1.textContent = u.displayName || u.name;
      n1.style.cssText = "font-size:17px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
      const n2 = document.createElement("span");
      n2.textContent = "@" + u.name;
      n2.style.cssText = "font-size:14px;opacity:.7;";
      tt.append(n1, n2);
      if (u.banned) {
        const tag = document.createElement("span");
        tag.textContent = t("Compte banni");
        tag.style.cssText = "font-size:12px;font-weight:700;color:#ff6b6b;";
        tt.append(tag);
      }
      a.append(img, tt);
      li.append(a);
      frag.append(li);
    });
    ul.insertBefore(frag, ul.firstChild);
  }
  document.addEventListener("input", (e) => { if (e.target && e.target.id === "navbar-search-input") { document.documentElement.classList.remove("rs-arrow"); onSearchInput(e.target.value); } }, true);

  // ======================================================
  //  3) Sélecteur de comptes (jusqu'à 100) : clic sur la carte de profil en haut à gauche
  // ======================================================
  let accHost = null;
  function closeAccounts() { if (accHost) { accHost.remove(); accHost = null; } }

  // carte de profil de la barre latérale (photo + pseudo + flèche) ; à défaut le lien photo de l'en-tête
  function accountCard() {
    const b = document.querySelector('button[aria-label="Switch Accounts"]');
    return (b && b.closest("li")) || null;
  }

  async function openAccounts(anchor) {
    if (accHost) return closeAccounts();
    const r0 = anchor.getBoundingClientRect();
    const side = anchor.tagName === "LI";
    accHost = document.createElement("div");
    accHost.style.cssText = side
      ? `position:fixed;top:${Math.round(r0.bottom + 6)}px;left:${Math.round(r0.left)}px;z-index:2147483647;`
      : "position:fixed;top:46px;right:10px;z-index:2147483647;";
    const root = accHost.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      *{box-sizing:border-box}
      .box{width:${side ? Math.max(260, Math.round(r0.width)) : 320}px;max-height:min(80vh,640px);display:flex;flex-direction:column;background:var(--rs-bg,#1f2123);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-radius:14px;box-shadow:0 12px 36px rgba(0,0,0,.6);font:14px/1.25 "Builder Sans",Arial,sans-serif;overflow:hidden}
      input.q{all:unset;box-sizing:border-box;width:calc(100% - 20px);margin:10px 10px 4px;padding:8px 10px;background:var(--rs-hv,#2c2f31);border-radius:8px;font-size:13px}
      .list{overflow:auto;flex:1;min-height:56px;padding:6px 0}
      .acc{display:flex;align-items:center;gap:12px;padding:9px 16px;cursor:pointer}
      .acc:hover{background:var(--rs-hv,#2c2f31)}.acc.cur{background:var(--rs-hv,#2a2d30)}
      .acc img,.acc .ph{width:36px;height:36px;border-radius:50%;background:var(--rs-hv2,#393b3d);flex:none;object-fit:cover}
      .nm{flex:1;min-width:0}.nm b{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .nm span{color:var(--rs-mut,#9a9c9e);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
      .chk{color:#ff8a3d;font-size:16px}
      .tag{font-size:11px;background:#a33;border-radius:10px;padding:2px 8px}
      .del{all:unset;cursor:pointer;color:var(--rs-mut,#9a9c9e);padding:4px 8px;border-radius:6px}.del:hover{color:#ff7a7a;background:var(--rs-hv2,#393b3d)}
      .sep{height:1px;background:var(--rs-bd,#33363a);margin:2px 0}
      .act{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:12px;width:100%;padding:12px 16px;cursor:pointer;color:var(--rs-fg,#dfe2e4);font-size:15px}
      .act:hover{background:var(--rs-hv,#2c2f31)}.act i{font-style:normal;width:20px;text-align:center;color:var(--rs-mut,#9a9c9e)}
      .msg{font-size:12px;color:var(--rs-mut,#9a9c9e);padding:6px 16px}.msg.err{color:#ff7a7a}
      .empty{padding:14px 16px;color:var(--rs-mut,#9a9c9e)}
    </style><div class="box"><input class="q" style="display:none"/><div class="list"></div><div class="msg" style="display:none"></div><div class="sep"></div><div class="ft"></div></div>`;
    document.body.append(accHost);
    applyTheme(true);
    const list = root.querySelector(".list"), msg = root.querySelector(".msg"), ft = root.querySelector(".ft"), q = root.querySelector(".q");
    q.placeholder = t("Rechercher un compte…");
    let data = null, manage = false;
    const say = (t, err) => { msg.style.display = t ? "" : "none"; msg.textContent = t || ""; msg.className = "msg" + (err ? " err" : ""); };

    async function load() {
      if (!data) list.replaceChildren(h("div", { class: "empty" }, t("Chargement…")));
      const r = await send({ type: "accounts:list" });
      if (!accHost) return;
      if (!r.ok) { list.replaceChildren(h("div", { class: "empty" }, t("Erreur : ") + r.error)); return; }
      data = r;
      q.style.display = r.list.length > 5 ? "" : "none";
      draw();
    }
    function draw() {
      const term = q.value.trim().toLowerCase();
      const rows = data.list.filter((a) => !term || (a.name + " " + a.display).toLowerCase().includes(term));
      const nodes = rows.map((a) => {
        const cur = String(a.id) === String(data.currentId);
        return h("div", { class: "acc" + (cur ? " cur" : ""), onclick: () => !manage && !cur && switchTo(a) },
          a.thumb ? h("img", { src: a.thumb, alt: "" }) : h("span", { class: "ph" }),
          h("div", { class: "nm" }, h("b", {}, a.display || a.name), h("span", {}, "@" + a.name)),
          a.status === "expired" ? h("span", { class: "tag" }, t("expiré")) : "",
          manage ? h("button", { class: "del", title: t("Retirer de la liste"), onclick: (e) => { e.stopPropagation(); removeAcc(a); } }, "✕")
            : cur ? h("span", { class: "chk" }, "✓") : "");
      });
      if (!nodes.length) nodes.push(h("div", { class: "empty" }, data.list.length ? t("Aucun résultat.") : t("Aucun compte enregistré.")));
      list.replaceChildren(...nodes);
      const unsaved = data.current && !data.current.saved;
      ft.replaceChildren(
        unsaved ? h("button", { class: "act", onclick: save }, h("i", {}, "💾"), t("Enregistrer le compte actuel")) : "",
        h("button", { class: "act", onclick: addNew }, h("i", {}, "＋"), t("Ajouter un compte")),
        h("button", { class: "act", onclick: () => { manage = !manage; say(manage ? t("Clique sur ✕ pour retirer un compte de la liste (le compte Roblox n'est pas touché).") : ""); draw(); } },
          h("i", {}, "▤"), manage ? t("Terminer") : t("Gérer les comptes (") + data.list.length + "/" + data.max + ")"));
    }
    async function switchTo(a) {
      say(t("Passage sur ") + (a.display || a.name) + "…");
      const r = await send({ type: "accounts:switch", id: a.id });
      if (r.ok) location.reload(); else { say(r.error, true); load(); }
    }
    async function save() {
      const r = await send({ type: "accounts:saveCurrent" });
      if (r.ok) { say(t("Compte enregistré.")); load(); } else say(r.error, true);
    }
    async function addNew() {
      const r = await send({ type: "accounts:addNew" });
      if (r.ok) location.href = "https://www.roblox.com/login"; else say(r.error, true);
    }
    async function removeAcc(a) {
      if (!confirm(t("Retirer ") + (a.display || a.name) + t(" de la liste ? Ça n'affecte pas le compte Roblox lui-même."))) return;
      await send({ type: "accounts:remove", id: a.id });
      load();
    }
    q.addEventListener("input", () => data && draw());
    load();
  }

  // Intercepte le clic sur la carte de profil (haut à gauche) ; sinon sur le lien photo de l'en-tête
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    const card = accountCard();
    let hit = null;
    if (card && card.contains(t)) hit = card;
    else if (!card) { const hl = t.closest("#header li.age-bracket-label"); if (hl) hit = hl; }
    if (hit) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); openAccounts(hit); return; }
    if (accHost && !e.composedPath().includes(accHost)) closeAccounts();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeAccounts(); });
  window.addEventListener("resize", closeAccounts);


  // ======================================================
  //  Thème : on reprend la vraie couleur de fond de la page (suit le thème Roblox)
  // ======================================================
  let hdrHost = null, themeKey = "", themeAt = 0, themeVars = null;
  function parseRGB(s) {
    s = String(s || "");
    const i = s.indexOf("("), j = s.indexOf(")");
    if (i < 0 || j < i) return null;
    const p = s.slice(i + 1, j).split(/[ ,/]+/).filter(Boolean).map(parseFloat);
    if (p.length < 3 || p.slice(0, 3).some((x) => !isFinite(x))) return null;
    return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined || !isFinite(p[3]) ? 1 : p[3] };
  }
  // lire la couleur de fond force Chrome à recalculer les styles de toute la page : on la garde 3 s
  let bgCache = null, bgAt = 0;
  function pageBg(fresh) {
    if (!fresh && bgCache && Date.now() - bgAt < 3000) return bgCache;
    bgCache = pageBgNow(); bgAt = Date.now();
    return bgCache;
  }
  function pageBgNow() {
    for (const el of [document.querySelector(".content"), document.querySelector(".container-main"), document.getElementById("wrap"), document.body, document.documentElement]) {
      if (!el) continue;
      const c = parseRGB(getComputedStyle(el).backgroundColor);
      if (c && c.a > 0.95) return c;
    }
    return null;
  }
  const mixc = (a, b, t) => "rgb(" + [a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t].map((x) => Math.round(x)).join(",") + ")";
  RS.retheme = () => applyTheme(true);
  function applyTheme(force) {
    if (!force && Date.now() - themeAt < 3500) return;
    themeAt = Date.now();
    const bg = pageBg(!force);
    if (!bg) return;
    const lum = (0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b) / 255;
    const fg = lum < 0.5 ? { r: 242, g: 244, b: 245 } : { r: 24, g: 26, b: 28 };
    const vars = {
      "--rs-bg": "rgb(" + bg.r + "," + bg.g + "," + bg.b + ")",
      "--rs-fg": "rgb(" + fg.r + "," + fg.g + "," + fg.b + ")",
      "--rs-mut": mixc(bg, fg, 0.55),
      "--rs-bd": mixc(bg, fg, 0.22),
      "--rs-hv": mixc(bg, fg, 0.09),
      "--rs-hv2": mixc(bg, fg, 0.17),
      // barres de défilement : fond transparent (sinon Chrome les dessine en blanc)
      "scrollbar-color": mixc(bg, fg, 0.3) + " transparent",
    };
    const key = JSON.stringify(vars);
    themeVars = vars;
    // cartes créées par profile.js
    for (const host of document.querySelectorAll(".rs-themed")) if (force || key !== themeKey || !host.style.getPropertyValue("--rs-bg")) for (const k in vars) host.style.setProperty(k, vars[k]);
    if (!force && key === themeKey) return;
    themeKey = key;
    for (const host of [panel, accHost, hdrHost, setHost]) if (host) for (const k in vars) host.style.setProperty(k, vars[k]);
  }

  // ======================================================
  //  Réglages de l'extension (engrenage en bas à gauche) : chaque option peut être activée ou non
  // ======================================================
  let setHost = null, setOpen = false;
  // [clé, nom court, explication au survol, activé par défaut]
  const OPTS = [
    ["french", "Traduction en français", "Tous les textes de l'extension en français, et une icône pour traduire les bios (traducteur de Chrome, la bio ne quitte pas ton PC).", RS.browserFrench()],
    ["profileCards", "Nouveau design des profils", "Fiche du joueur, avatar porté en 3D, temps de jeu, et fiche des comptes bannis.", true],
    ["friendCard", "Carte au survol des amis", "Jeu, serveur et compteurs, sur l'accueil et les profils.", true],
    ["continueFirst", "« Continue » en haut de l'accueil", "La rangée de tes derniers jeux passe avant les recommandations.", true],
    ["wallpaperRelay", "Fond d'écran Wallpaper Engine", "Envoie les ajouts/retraits d'amis et le statut de purrwish à un petit relais sur ce PC (127.0.0.1). À lancer : dossier Roblox-Suivi-relais.", false],
    ["ownHome", "Accueil instantané", "Remplace la page d'accueil par la nôtre : mêmes jeux et amis que Roblox, mais affichée tout de suite, dans le même style que la page des amis.", true],
    ["ownProfile", "Profils rapides", "Les profils des autres joueurs s'affichent tout de suite dans notre style (amis, tenue, jeux, badges, communautés). La page complète de Roblox reste accessible depuis le menu ⋯.", true],
    ["ownSelf", "Mon profil instantané", "Ton propre profil s'affiche aussi avec notre page. Les ajouts de RoPro sur ton profil (badges, j'aime, Edit Theme) ne s'y voient pas : désactive-le pour les retrouver.", true],
    ["ownCharts", "Charts instantanés", "La page des classements de jeux est la nôtre : affichée tout de suite, avec la dernière version vue.", true],
    ["ownCatalog", "Marketplace instantané", "Le Marketplace est le nôtre (catégories, recherche, tri, prix, essayage au survol). Les fiches d'objets et les achats restent chez Roblox.", true],
    ["ownInv", "Inventaire instantané", "L'inventaire est le nôtre : catégories, filtre par nom, affichage immédiat.", true],
    ["ownComms", "Communautés instantanées", "Ta liste, la page d'une communauté et la recherche sont les nôtres. Le forum et l'adhésion restent chez Roblox.", true],
    ["ownMore", "Messages, échanges, transactions… instantanés", "Messages, échanges, transactions, favoris, badges et pass sur nos pages. Répondre, échanger et acheter restent chez Roblox.", true],
    ["ownAvatar", "Page Avatar instantanée", "Tes objets, tes tenues et ton corps sur notre page, avec l'aperçu 3D à côté. La page Roblox reste accessible en bas.", true],
    ["ownItem", "Fiches d'objets instantanées", "La fiche d'un objet ou d'un pack est la nôtre. L'achat se fait sur la page de Roblox.", true],
    ["ownSearch", "Recherche de joueurs instantanée", "Les résultats de recherche de joueurs sont les nôtres.", true],
    ["spaProfile", "Ouverture instantanée des profils", "Un clic sur un profil l'affiche tout de suite, sans recharger la page de Roblox ; le bouton « retour » te ramène à la page d'avant. Désactive-le si une page se comporte bizarrement.", true],
    ["ownGame", "Page de jeu instantanée", "La page d'un jeu s'affiche tout de suite dans notre style (images, Jouer, chiffres, passes, badges, serveurs, amis présents). Les achats, les serveurs privés et les événements restent sur la page de Roblox (bouton en bas).", true],
    ["ownSide", "Menu de gauche instantané", "Le menu de gauche est le nôtre : il est là dès le premier affichage, avec les mêmes entrées et les mêmes compteurs que celui de Roblox.", true],
    ["ownTop", "Barre du haut instantanée", "La barre du haut est la nôtre : liens et boutons visibles tout de suite, et une recherche qui propose joueurs et jeux pendant que tu tapes. Les menus (notifications, Robux, réglages) restent ceux de Roblox.", true],
    ["wearPlus", "Plusieurs cheveux / accessoires dans l'éditeur", "Dans l'éditeur d'avatar, un clic sur un chapeau, cheveu ou accessoire l'ajoute à ce que tu portes déjà au lieu de remplacer celui du même type (la page se recharge ensuite). Désactive-le pour retrouver le comportement de Roblox.", true],
    ["lightBg", "Défilement fluide avec RoPro", "Rend le fond d'un thème RoPro transparent pendant que tu défiles (il revient en fondu) : le défilement passe d'environ 80 à plus de 130 images par seconde.", true],
    ["tryOn", "Essayage au survol du Marketplace", "Montre ton avatar avec l'objet sur lequel tu passes la souris : il remplace ce que tu portes du même type (cheveux, haut, accessoire…). Rien n'est équipé.", true],
    ["preload", "Pages préparées à l'avance", "Quand ta souris reste sur un lien de Roblox, Chrome prépare la page en arrière-plan : au clic elle s'affiche tout de suite. Décoche si ton PC rame.", true],
    ["friendRequests", "Demandes d'amis en cartes", "Page des demandes : cartes avec le jeu d'origine, les amis en commun, l'âge du compte, recherche, tri et filtres.", true],
    ["friendsPanel", "Liste d'amis en bas", "Tes amis rangés par jeu et par serveur, à droite du chat de Roblox (le chat se décale).", true],
    ["gameTiles", "Boutons au survol des jeux", "Épingler, masquer, voir les serveurs et jouer depuis la vignette.", true],
    ["robuxStats", "Bilan Robux", "Résumé et courbe du solde sur la page Transactions.", true],
    ["joinButton", "Bouton « Rejoindre »", "Sur les profils et les cartes, seulement quand Roblox montre la partie.", true],
    ["preview3d", "Avatar en 3D", "Remplace la vignette de l'éditeur d'avatar par un aperçu 3D.", true],
    ["outfitDate", "Dater les nouvelles tenues", "Chaque nouvelle tenue enregistrée est renommée « numéro JJ-MM-AAAA ».", false],
    ["queueLabel", "File des serveurs pleins", "Affiche « Rejoindre · 7 en attente » : demande la file à Roblox comme le fait son application.", true],
    ["iconCount", "Compteur sur l'icône", "Nombre de nouveautés depuis la dernière ouverture de la fenêtre.", true],
  ];
  let optsCache = null;
  function syncFrench(o) {
    if (typeof o.french === "boolean") try { localStorage.setItem("rsuivi_french", o.french ? "1" : "0"); } catch (e) {}
  }
  // Profils sans nos cartes : l'icône se place à droite de la bio de Roblox
  function ensureBioTranslate() {
    if (!optsCache || !RS.translationOn(optsCache) || optsCache.profileCards !== false) return;
    const pre = document.querySelector(".user-profile-header pre.description-content:not(.rsuivi-translation), .profile-about pre:not(.rsuivi-translation)");
    if (!pre) return;
    const box = pre.parentElement, text = pre.textContent.trim(), old = box.querySelector(".rsuivi-translate");
    if (old && old.dataset.bio === text) return;
    if (old) { old.remove(); box.querySelector(".rsuivi-translation").remove(); pre.style.display = ""; }
    if (!text) return;
    // on ne touche pas au texte de Roblox : la traduction va dans une copie, affichée à sa place
    const copy = pre.cloneNode(false);
    copy.classList.add("rsuivi-translation");
    copy.style.display = "none";
    const icon = RS.translateIcon(text, (v) => { copy.textContent = v === null ? "" : v; copy.style.display = v === null ? "none" : ""; pre.style.display = v === null ? "" : "none"; });
    icon.className = "rsuivi-translate";
    icon.dataset.bio = text;
    icon.style.cssText = "float:right;margin-left:8px";
    pre.before(icon);
    pre.after(copy);
  }
  async function readOpts() {
    try { const r = await chrome.storage.local.get("opts"); optsCache = r.opts || {}; } catch (e) { optsCache = optsCache || {}; }
    return optsCache;
  }
  function installSettings() {
    if (setHost && setHost.isConnected) return;
    if (!document.body) return;
    setHost = document.createElement("div");
    setHost.id = "rsuivi-settings";
    setHost.style.cssText = "position:fixed;left:10px;bottom:10px;z-index:2147483000;";
    const root = setHost.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      *{box-sizing:border-box}
      .g{all:unset;cursor:pointer;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--rs-bg,#1c1e20);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);font:16px/1 Arial;opacity:.55}
      .g:hover{opacity:1}
      .p{position:absolute;left:0;bottom:38px;width:270px;max-height:calc(100vh - 80px);overflow:auto;background:var(--rs-bg,#1c1e20);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-radius:12px;padding:12px 14px;font:13px/1.4 "Builder Sans",Arial,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);display:none}
      .p.o{display:block}
      .p>b{display:block;font-size:14px;margin-bottom:4px}
      label{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:7px 0;cursor:pointer}
      label small{display:block;color:var(--rs-mut,#9a9c9e);font-size:11.5px}
      input{appearance:none;flex:none;margin:0;width:32px;height:18px;border-radius:9px;background:var(--rs-hv2,#393b3d);position:relative;cursor:pointer}
      input::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s}
      input:checked{background:#335fff}input:checked::after{left:16px}
      input:focus-visible,summary:focus-visible,button:focus-visible{outline:2px solid #8fb0ff}
      .reload[hidden]{display:none!important}
      .reload{all:unset;box-sizing:border-box;display:block;width:100%;text-align:center;cursor:pointer;margin-top:8px;padding:7px;border-radius:8px;background:#335fff;color:#fff;font-weight:700}
      details{border-top:1px solid var(--rs-hv2,#393b3d);margin-top:8px;padding-top:8px}
      summary{cursor:pointer;color:var(--rs-mut,#9a9c9e);font-size:12px}
      .pre{padding:7px 0 0}.pre>span{display:block;margin-bottom:5px}
      .chips{display:flex;flex-wrap:wrap;gap:4px}
      .chips button{all:unset;cursor:pointer;padding:2px 8px;border-radius:12px;font-size:11.5px;background:var(--rs-hv2,#393b3d)}
      .chips button.on{background:#335fff;color:#fff}.chips button:focus-visible{outline:2px solid #8fb0ff}
      select{background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5);border:0;border-radius:8px;padding:4px 8px;font:inherit}
    </style><button class="g" title="Roblox Tracker">⚙</button><div class="p"></div>`;
    const pop = root.querySelector(".p"), btn = root.querySelector(".g");
    let changedSomething = false, presetsOpen = false, hiddenOpen = false;
    const draw = async () => {
      const o = await readOpts();
      let hidden = [];
      try { hidden = (await chrome.storage.local.get("hiddenGames")).hiddenGames || []; } catch (e) {}
      const reload = h("button", { class: "reload", onclick: () => location.reload() }, t("Recharger la page pour appliquer"));
      reload.hidden = !changedSomething;
      pop.replaceChildren(h("b", {}, t("Réglages")), ...OPTS.map(([k, label, desc, def]) => {
        const inp = h("input", { type: "checkbox" });
        inp.checked = k in o ? !!o[k] : def;
        inp.addEventListener("change", async () => {
          const cur = await readOpts();
          cur[k] = inp.checked; optsCache = cur;
          try { await chrome.storage.local.set({ opts: cur }); } catch (e) {}
          if (k === "french") syncFrench(cur);
          changedSomething = true;
          reload.hidden = false;
        });
        const hint = k === "french" ? h("small", {}, t("Textes de l'extension et bios")) : "";
        return h("label", { title: t(desc) }, h("span", {}, t(label), hint), inp);
      }), reload, hiddenBox(hidden), presetBox(o));
    };
    // jeux masqués depuis leur vignette : un clic sur un nom le fait réapparaître
    const hiddenBox = (list) => {
      if (!list.length) return "";
      const show = async (next) => { try { await chrome.storage.local.set({ hiddenGames: next }); } catch (e) {} draw(); };
      const box = h("details", {}, h("summary", {}, t("Jeux masqués") + " (" + list.length + ")"),
        h("div", { class: "pre chips" }, list.map((g) => h("button", { onclick: () => show(list.filter((x) => x.id !== g.id)) }, (g.name || String(g.id)) + " ✕")),
          h("button", { class: "on", onclick: () => show([]) }, t("Tout réafficher"))));
      box.open = hiddenOpen;
      box.addEventListener("toggle", () => { hiddenOpen = box.open; });
      return box;
    };
    // les trois préréglages sont modifiables ; au moins une case chacun
    const keep = async (change) => {
      const cur = await readOpts();
      change(cur);
      optsCache = cur;
      try { await chrome.storage.local.set({ opts: cur }); } catch (e) {}
    };
    // replié par défaut : on n'en a besoin que pour changer ce que « Commencer le suivi » coche
    const presetBox = (o) => {
      const start = h("select", { onchange: () => keep((cur) => { cur.startPreset = start.value; }) },
        RS.PRESETS.map(([key, label]) => { const x = h("option", { value: key }, t(label)); x.selected = key === (o.startPreset || "full"); return x; }));
      const box = h("details", {}, h("summary", {}, t("Préréglages de suivi")),
        h("div", { class: "pre" }, h("span", {}, t("« Commencer le suivi » utilise")), start),
        ...RS.PRESETS.map(([key, label]) => {
          const on = RS.preset(o, key);
          return h("div", { class: "pre" }, h("span", {}, t(label)), h("div", { class: "chips" }, RS.FEATURES.map(([k, l]) => h("button", { class: on[k] ? "on" : "", onclick: async () => {
            await keep((cur) => {
              const next = RS.preset(cur, key);
              next[k] = !next[k];
              const list = Object.keys(next).filter((x) => next[x]);
              if (list.length) cur.presets = Object.assign({}, cur.presets, { [key]: list });
            });
            draw();
          } }, t(l)))));
        }));
      box.open = presetsOpen;
      box.addEventListener("toggle", () => { presetsOpen = box.open; });
      return box;
    };
    btn.addEventListener("click", () => { setOpen = !setOpen; pop.classList.toggle("o", setOpen); if (setOpen) draw(); });
    document.addEventListener("click", (e) => { if (setOpen && !e.composedPath().includes(setHost)) { setOpen = false; pop.classList.remove("o"); } }, true);
    document.body.append(setHost);
    themeKey = ""; applyTheme(true);
  }

  // ======================================================
  //  Boucle de maintien (Roblox est une SPA)
  // ======================================================
  // Robux en attente, affichés entre parenthèses à droite du solde
  // dernière valeur connue gardée dans localStorage : affichée tout de suite au chargement
  let pendingVal = null, pendingAt = 0, pendingBusy = false;
  try {
    const c = JSON.parse(localStorage.getItem("rsuivi_pending") || "null");
    if (c && typeof c.v === "number") { pendingVal = c.v; pendingAt = c.t || 0; }
  } catch (e) {}
  function showPending() {
    const amt = document.getElementById("nav-robux-amount");
    if (!amt || pendingVal == null) return;
    let sp = document.getElementById("rsuivi-pending");
    const txt = "(+" + pendingVal.toLocaleString("en-US") + ")";
    if (!sp || !sp.isConnected) {
      sp = document.createElement("span");
      sp.id = "rsuivi-pending";
      sp.className = amt.className;
      sp.style.cssText = "margin-left:5px;opacity:.75;white-space:nowrap;";
      sp.title = t("Robux en attente");
      amt.insertAdjacentElement("afterend", sp);
    }
    if (sp.textContent !== txt) sp.textContent = txt;
  }
  async function updatePending() {
    if (pendingBusy || Date.now() - pendingAt < 120000 || !document.getElementById("nav-robux-amount")) return;
    pendingBusy = true;
    const r = await send({ type: "pending:get" });
    pendingBusy = false;
    pendingAt = Date.now();
    if (r.ok) {
      pendingVal = r.pending;
      try { localStorage.setItem("rsuivi_pending", JSON.stringify({ v: r.pending, t: Date.now() })); } catch (e) {}
    }
  }

  // Page « Demandes d'amis » : date d'envoi + comment la personne t'a trouvé
  const REQ = { map: null, at: 0, busy: false };
  const REQ_SRC = { PlayerSearch: "trouvé via la recherche", UserProfile: "depuis ton profil", InGame: "depuis un jeu", FriendRecommendations: "ami suggéré", PhoneContactImporter: "via les contacts", QrCode: "via un QR code" };
  async function enhanceRequests() {
    if (location.pathname.indexOf("/users/friends") !== 0 || location.hash.indexOf("friend-requests") < 0) return;
    const cards = [...document.querySelectorAll("li.list-item.avatar-card")].filter((li) => li.id && !li.dataset.rsReq && li.querySelector(".accept-friend"));
    if (!cards.length) return;
    if (!REQ.map || Date.now() - REQ.at > 60000) {
      if (REQ.busy) return;
      REQ.busy = true;
      const r = await send({ type: "requests:get" });
      REQ.busy = false; REQ.at = Date.now();
      if (!r || !r.ok) return;
      REQ.map = r.map;
    }
    for (const li of cards) {
      const info = REQ.map[li.id];
      if (!info || !info.t) continue;
      const when = new Date(info.t).toLocaleString(RS.locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      const src = " · " + t(REQ_SRC[info.kind] || "origine inconnue");
      const el = document.createElement("div");
      el.className = "rs-req";
      el.style.cssText = "font-size:12px;line-height:1.3;opacity:.85;margin-top:2px";
      el.textContent = t("Envoyée le ") + when + src;
      const cap = li.querySelector(".avatar-card-caption") || li.querySelector(".avatar-card-content");
      if (!cap) continue;
      cap.append(el);
      li.dataset.rsReq = "1";
    }
  }

  // Page « Creations » : vignettes de tenues restées grises. Pending/échec → on réessaie ; Blocked → on l'indique au survol.
  const OT = { tries: {}, seen: {}, busy: false };
  async function fixOutfitThumbs() {
    if (OT.busy) return;
    const all = document.querySelectorAll('.item-card-thumb[data-thumbnail-type="Outfit"]');
    if (!all.length) return;
    // si Roblox a fini par charger sa propre image, on retire la nôtre (jamais deux images dans la même case)
    for (const n of all) {
      const imgs = n.querySelectorAll("span.thumbnail-2d-container img");
      if (imgs.length > 1) for (const im of imgs) if (im.dataset.rs === "1") im.remove();
    }
    const now = Date.now();
    const nodes = [...all].filter((n) => {
      const sp = n.querySelector("span.thumbnail-2d-container"), id = n.dataset.thumbnailTargetId;
      if (!sp || sp.querySelector("img") || n.dataset.rsBlocked || (OT.tries[id] || 0) >= 6) return false;
      // case grise (bloquée) tout de suite ; case vide seulement si elle reste vide plus de 6 s (sinon Roblox est juste en train de charger)
      if (sp.classList.contains("icon-blocked")) return true;
      if (!OT.seen[id]) OT.seen[id] = now;
      return now - OT.seen[id] > 6000;
    });
    if (!nodes.length) {
      const waiting = [...all].some((n) => { const sp = n.querySelector("span.thumbnail-2d-container"); return sp && !sp.querySelector("img") && !n.dataset.rsBlocked && (OT.tries[n.dataset.thumbnailTargetId] || 0) < 6; });
      if (waiting && !OT.timer) OT.timer = setTimeout(() => { OT.timer = 0; if (!dead) loop(); }, 7000);
      return;
    }
    OT.busy = true;
    try {
      const ids = nodes.map((n) => n.dataset.thumbnailTargetId);
      const r = await send({ type: "outfits:thumbs", ids });
      if (!r || !r.ok) return;
      for (const n of nodes) {
        const id = n.dataset.thumbnailTargetId, x = r.map[id], sp = n.querySelector("span.thumbnail-2d-container");
        OT.tries[id] = (OT.tries[id] || 0) + 1;
        if (!x || !sp) continue;
        if (x.s === "Completed" && x.u && !sp.querySelector("img")) {
          sp.classList.remove("icon-blocked");
          const img = document.createElement("img");
          img.className = "size-full"; img.alt = ""; img.dataset.rs = "1"; img.src = x.u;
          sp.append(img);
        } else if (x.s === "Blocked") {
          n.dataset.rsBlocked = "1";
          n.title = t("Vignette indisponible : cette tenue contient un objet que Roblox ne permet plus d'afficher.");
        }
      }
    } finally { OT.busy = false; }
    // les « Pending » se réessaient un peu plus tard
    setTimeout(() => { if (!dead) loop(); }, 4000);
  }

  function loop() {
    if (dead) return;
    try { fixOutfitThumbs().catch(() => {}); } catch (e) {}
    try { enhanceRequests().catch(() => {}); } catch (e) {}
    try { installSettings(); } catch (e) { console.warn("[Roblox Suivi] réglages", e); }
    try { ensureBioTranslate(); } catch (e) {}
    try { ensureContinueFirst(); ensureJoin(); ensureQueue(); } catch (e) { console.warn("[Roblox Suivi] rejoindre", e); }
    try { applyTheme(); } catch (e) {}
    try { updatePending(); showPending(); } catch (e) { console.warn("[Roblox Suivi] robux", e); }
    try { installHeader(); } catch (e) { console.warn("[Roblox Suivi] header", e); }
    try { ensurePanel(); } catch (e) { console.warn("[Roblox Suivi] panel", e); }
    try { ensureOldNames(); } catch (e) { console.warn("[Roblox Suivi] pseudos", e); }
    if (srch.term) try { renderSearch(); } catch (e) {}
  }
  // Au lieu de sonder la page toutes les 1,5 s : on réagit dès que Roblox ajoute des éléments
  // (une seule exécution par image affichée), + un filet de sécurité toutes les 3 s.
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    // au plus une exécution toutes les 400 ms, jamais pendant que l'onglet est caché
    setTimeout(() => { queued = false; if (!document.hidden) loop(); }, 400);
  };
  readOpts().then(syncFrench);
  observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  timers.push(setInterval(loop, 3000));
  loop();
  // rafraîchit le panneau seulement quand les données utiles changent (au plus 2 fois / s)
  try {
    chrome.storage.onChanged.addListener((ch) => {
      if (dead || !panel || !(ch.events || ch.pres || ch.tracked || ch.status || ch.stats)) return;
      clearTimeout(chgTimer);
      chgTimer = setTimeout(refresh, 500);
    });
  } catch (e) { die(); }
})();
