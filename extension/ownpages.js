// Pages Charts, Marketplace, Inventaire, Communautés et Avatar (ownavatar.js) : les nôtres. La dernière version vue est gardée sur ton PC et affichée
// tout de suite, puis mise à jour. Fiches d'objets, communautés et recherche sont dans ownitem.js. Les achats restent chez Roblox.
// « ?rs=orig » force la page de Roblox.
(() => {
  "use strict";
  if (window.__rsPages) return;
  window.__rsPages = true;

  const path = location.pathname.replace(/^\/(en|fr|de|es|pt|it|ja|ko|zh|id|ru|tr|pl|th|vi|ar)(-[a-z]{2})?(?=\/)/i, "").replace(/\/+$/, "");
  const qs = new URLSearchParams(location.search);
  if (qs.get("rs") === "orig") return;
  const low = new Map([...qs].map(([k, v]) => [k.toLowerCase(), v]));
  let KIND = "", INVUID = 0, ID = 0, BUNDLE = false, m;
  if (path === "/charts") KIND = "charts";
  else if (path === "/catalog") KIND = "catalog";
  else if (path === "/communities") KIND = "comms";
  else if (path === "/my/avatar") KIND = "avatar";
  else if ((m = /^\/users\/(\d+)\/inventory$/i.exec(path))) { KIND = "inv"; INVUID = Number(m[1]); }
  else if ((m = /^\/(catalog|bundles)\/(\d+)(\/[^/]*)?$/i.exec(path))) { KIND = "item"; BUNDLE = m[1].toLowerCase() === "bundles"; ID = Number(m[2]); }
  // le forum, la boutique… d'une communauté restent ceux de Roblox (adresse après « #! »)
  else if ((m = /^\/communities\/(\d+)(\/[^/]*)?$/i.exec(path)) && (!location.hash || /^#!\/about\b/.test(location.hash))) { KIND = "group"; ID = Number(m[1]); }
  else if ((m = /^\/search\/(users|communities)$/i.exec(path))) { KIND = "search"; ID = m[1].toLowerCase(); }
  else if (path === "/my/messages") KIND = "messages";
  else if (path === "/discover" && low.get("keyword")) { KIND = "games"; ID = low.get("keyword").slice(0, 50); }
  else if (path === "/trades") KIND = "trades";
  else if ((m = /^\/users\/(\d+)\/trade$/i.exec(path))) { KIND = "tradesend"; ID = Number(m[1]); }
  else if (path === "/transactions") KIND = "transactions";
  else if ((m = /^\/badges\/(\d+)(\/[^/]*)?$/i.exec(path))) { KIND = "badge"; ID = Number(m[1]); }
  else if ((m = /^\/game-pass\/(\d+)(\/[^/]*)?$/i.exec(path))) { KIND = "pass"; ID = Number(m[1]); }
  else if ((m = /^\/users\/(\d+)\/favorites$/i.exec(path)) && (!location.hash || /^#!\/places\b/.test(location.hash))) { KIND = "favorites"; ID = Number(m[1]); }
  if (!KIND) return;
  // « voir la page de Roblox » : Roblox perd parfois « ?rs=orig » en route, on s'en souvient quelques secondes
  const ORIG = KIND + ":" + ID;
  try {
    const mark = (sessionStorage.getItem("rsOrig") || "").split("|");
    if (mark[0] === ORIG && Date.now() - Number(mark[1]) < 20000) { sessionStorage.removeItem("rsOrig"); return; }
  } catch (e) { /* stockage bloqué */ }
  // un filtre du Marketplace qu'on ne connaît pas : on laisse sa page à Roblox
  if (KIND === "catalog" && [...low].some(([k, v]) => !(["keyword", "taxonomy", "sorttype", "salestypefilter", "creatorname", "includenotforsale", "topics", "triggeredbytopicdiscovery"].includes(k) || (k === "category" && (v === "1" || v === "All"))))) return;
  const OPT = { charts: "ownCharts", catalog: "ownCatalog", inv: "ownInv", comms: "ownComms", avatar: "ownAvatar", item: "ownItem", group: "ownComms", search: ID === "users" ? "ownSearch" : "ownComms", messages: "ownMore", trades: "ownMore", tradesend: "ownMore", transactions: "ownMore", badge: "ownMore", pass: "ownMore", favorites: "ownMore", games: "ownMore" }[KIND];
  // ces pages de Roblox n'ont pas toujours ton identifiant : le service le demande lui-même
  const NOID = /^(avatar|messages|trades|tradesend|transactions|badge|pass|favorites|games)$/.test(KIND);

  const html = document.documentElement;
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
  const okImg = (u) => typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.(rbxcdn\.com|roblox\.com)\//i.test(u);
  const short = (n) => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M" : n >= 1000 ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "K" : String(n || 0);
  const num = (n) => Number(n || 0).toLocaleString(RS.locale());
  const meId = () => { const m = document.querySelector('meta[name="user-data"]'); return m ? Number(m.getAttribute("data-userid")) || 0 : 0; };
  const slug = (n) => encodeURIComponent(String(n || "x").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "x");

  const CSS = `
    :host{all:initial;display:block}
    *{box-sizing:border-box}[hidden]{display:none!important}
    .wrap{font:13px/1.35 "Builder Sans",Arial,sans-serif;color:var(--rs-fg,#f2f4f5);padding:2px 0 40px;max-width:1500px;margin:0 auto}
    a{color:inherit;text-decoration:none}
    .hd{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0 0 14px}
    h1{margin:0 8px 0 0;font-size:28px;font-weight:800}
    h2{margin:0;font-size:19px;font-weight:800}
    .sp{flex:1}
    .b,select,input{font:inherit;color:var(--rs-fg,#f2f4f5);background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);border-radius:20px;padding:8px 14px}
    .b{cursor:pointer;font-weight:700;display:inline-flex;align-items:center;gap:6px}
    .b:hover{background:var(--rs-hv2,#393b3d)}
    .b.on{background:var(--rs-fg,#f2f4f5);color:var(--rs-bg,#16181a);border-color:transparent}
    .b:focus-visible,select:focus-visible,input:focus-visible,.c:focus-visible{outline:2px solid #8fb0ff;outline-offset:1px}
    select{cursor:pointer;font-weight:700}select option{background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5)}
    input{min-width:0}input.q{flex:1 1 240px;max-width:460px}input.pr{width:110px}input.mk{width:230px}
    .flt{gap:8px}.mut{color:var(--rs-mut,#9a9c9e);font-weight:700;align-self:center}
    .chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
    .sec{margin:0 0 16px;padding:14px 16px 16px;border-radius:16px;background:color-mix(in srgb,var(--rs-bg,#16181a) 90%,transparent);border:1px solid var(--rs-bd,#3a3d40)}
    .sec .hd{margin:0 0 10px}
    .row{display:flex;gap:12px;overflow-x:auto;scrollbar-width:none;scroll-behavior:smooth;padding:2px 2px 4px;overscroll-behavior-x:contain}.row::-webkit-scrollbar{display:none}
    .row>.c{flex:none;width:158px}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px}
    .c{display:block;min-width:0;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);overflow:hidden;padding:0 0 9px;content-visibility:auto;contain-intrinsic-size:auto 230px}
    .c:hover{border-color:var(--rs-mut,#9a9c9e)}
    .c .im{display:block;position:relative;width:100%;aspect-ratio:1;background:var(--rs-hv2,#393b3d)}
    .c .im img{display:block;width:100%;height:100%;object-fit:cover}
    .c .im .lim{position:absolute;left:6px;bottom:6px;display:flex}
    .c .im em{position:absolute;left:6px;bottom:6px;font-style:normal;font-size:10px;font-weight:800;padding:2px 6px;border-radius:6px;background:rgba(0,0,0,.75);color:#fff}
    .c b{display:block;padding:8px 9px 0;font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .c small{display:block;padding:2px 9px 0;font-size:12px;color:var(--rs-mut,#9a9c9e);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .c small.p{color:var(--rs-fg,#f2f4f5);font-weight:800}
    .since{display:flex;flex-direction:column;align-items:flex-start;gap:6px;margin:0 0 12px}.since[hidden]{display:none}
    .side{display:flex;gap:16px;align-items:flex-start}
    .menu{flex:none;width:190px;display:flex;flex-direction:column;gap:4px;position:sticky;top:56px}
    .menu button{all:unset;cursor:pointer;padding:9px 12px;border-radius:10px;font-weight:700}
    .menu button:hover{background:var(--rs-hv,#2a2c2e)}.menu button.on{background:var(--rs-hv2,#393b3d)}.menu button:focus-visible{outline:2px solid #8fb0ff}
    .main{flex:1 1 0;min-width:0}
    .empty{padding:40px 16px;text-align:center;color:var(--rs-mut,#9a9c9e);font-size:15px}
    .empty .b{margin-top:14px}
    .sk{border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);aspect-ratio:3/4;animation:skp 1s ease-in-out infinite alternate}
    @keyframes skp{from{opacity:.45}to{opacity:1}}
    .foot{margin-top:20px;text-align:center}
    .more{height:1px}
    @media(max-width:800px){.side{flex-direction:column}.menu{width:100%;flex-direction:row;flex-wrap:wrap;position:static}}
  `;

  let opts = {}, optsReady = false, started = false, host = null, root = null, body = null, drawn = false, uid = 0;
  let saved = {}, keepT = 0;

  // ---------- dernière version vue, gardée sur ton PC ----------
  function remember(key, d) {
    saved[key] = { t: Date.now(), d };
    saved = Object.fromEntries(Object.keys(saved).sort((a, b) => saved[b].t - saved[a].t).slice(0, 24).map((k) => [k, saved[k]]));
    clearTimeout(keepT);
    keepT = setTimeout(() => { try { chrome.storage.local.set({ pages: saved }); } catch (e) { /* extension rechargée */ } }, 700);
  }
  const recall = (key) => (saved[key] && Date.now() - saved[key].t < 7 * 86400000 ? saved[key].d : null);

  // ---------- briques communes ----------
  // survol d'un joueur : la même carte que sur l'accueil (jeu, serveur, compteurs)
  function hover(a, href, img, name, sub) {
    const m = /^\/users\/(\d+)\/profile$/.exec(href);
    if (!m) return a;
    const who = { id: Number(m[1]), name: String(typeof sub === "string" && sub[0] === "@" ? sub.slice(1) : name), display: String(name), thumb: okImg(img) ? img : "" };
    a.addEventListener("mouseenter", () => { if (window.RS && RS.friendCard) RS.friendCard.over(who, a, { below: true, chat: false }); });
    a.addEventListener("mouseleave", () => { if (window.RS && RS.friendCard) RS.friendCard.leave(); });
    return a;
  }
  const card = (href, img, name, sub, o) => hover(el("a", { class: "c" + (o && o.cls ? " " + o.cls : ""), href },
    el("span", { class: "im" }, okImg(img) ? el("img", { src: img, alt: "", loading: "lazy", decoding: "async" }) : false, o && o.tag ? el("em", {}, o.tag) : false, o && o.limited ? el("span", { class: "lim" }, window.RSBadges.limited(o.unique)) : false),
    el("b", { title: name }, name, o && o.badges),
    o && o.price != null ? el("small", { class: "p" }, o.price) : false,
    sub ? el("small", {}, sub) : false,
    [].concat((o && o.extra) || []).map((x) => el("small", { title: x }, x))), href, img, name, sub);
  // « Depuis quand je suis dedans ? » : proposé tant qu'une communauté n'a pas sa date ; deux clics, le second lance
  function sinceBox(after) {
    const note = el("div", { class: "note", role: "status" });
    const btn = el("button", { class: "b", type: "button", onclick: async (e) => {
      if (!e.isTrusted) return;
      if (btn.dataset.ok !== "1") {
        btn.dataset.ok = "1"; btn.textContent = t("Confirmer ?"); note.className = "note";
        note.textContent = t("Roblox ne donne cette date qu'à une « clé API ». Le bouton en crée une temporaire sur ton compte (lecture seule), lit les dates, puis la supprime.");
        return;
      }
      btn.disabled = true; btn.textContent = t("Lecture des dates…");
      const r = await send({ type: "act:since" });
      btn.disabled = false; btn.dataset.ok = ""; btn.textContent = t("Depuis quand je suis dedans ?");
      note.className = "note" + (r.ok ? "" : " err"); note.textContent = r.ok ? "" : r.error || t("Roblox a refusé ce changement.");
      if (r.ok) after();
    } }, t("Depuis quand je suis dedans ?"));
    const node = el("div", { class: "since", hidden: true }, btn, note);
    return { node, show: (groups) => { node.hidden = !groups.some((g) => g.since === undefined || g.since === null); } };
  }
  const skeleton = (n) => el("div", { class: "grid" }, Array.from({ length: n }, () => el("div", { class: "sk" })));
  const empty = (text, retry) => el("div", { class: "empty" }, text, retry ? el("div", {}, el("button", { class: "b", type: "button", onclick: retry }, t("Réessayer"))) : false);
  const why = (r) => (r && r.error && r.error !== "extension" ? " (" + r.error + ")" : "");
  const origUrl = () => { const u = new URL(location.href); u.searchParams.set("rs", "orig"); return u.pathname + u.search + u.hash; };
  // quand le bas de la liste approche de l'écran ; « check » revérifie après un remplissage (grand écran : la liste ne déborde pas encore)
  function whenNear(node, cb) {
    const check = () => setTimeout(() => { if (node.isConnected && node.getBoundingClientRect().top < innerHeight + 900) cb(); }, 60);
    new IntersectionObserver((en) => { if (en[0].isIntersecting) cb(); }, { rootMargin: "900px" }).observe(node);
    addEventListener("scroll", () => { if (node.getBoundingClientRect().top < innerHeight + 900) cb(); }, { passive: true });
    return check;
  }

  // ---------- Charts ----------
  function charts() {
    let world = false, all = {}, token = 0, last = "";
    const bMine = el("button", { class: "b on", type: "button" }, t("Mon pays")), bWorld = el("button", { class: "b", type: "button" }, t("Monde"));
    const list = el("div", {}, el("div", { class: "sec" }, skeleton(8)));
    body.replaceChildren(el("div", { class: "hd" }, el("h1", {}, "Charts"), bMine, bWorld), list);
    function draw(d, force) {
      const sig = JSON.stringify(d.sorts.map((s) => [s.id, s.games.map((g) => [g.u, g.i])]));
      drawn = true;
      if (sig === last && !force) return; // rien de neuf : on ne fait pas clignoter la page
      last = sig;
      list.replaceChildren(...(d.sorts.length ? d.sorts.map((s) => {
        const games = s.games.map((g) => {
          const votes = g.up + g.down;
          return card("/games/" + g.p + "/" + slug(g.n), g.i, g.n, (votes ? "👍 " + Math.round((100 * g.up) / votes) + " %  " : "") + "👤 " + short(g.pc));
        });
        const box = el("div", { class: all[s.id] ? "grid" : "row" }, all[s.id] ? games : games.slice(0, 30));
        const move = (k) => box.scrollBy({ left: k * box.clientWidth * 0.85 });
        return el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, s.name), el("span", { class: "sp" }),
          el("button", { class: "b" + (all[s.id] ? " on" : ""), type: "button", onclick: () => { all[s.id] = !all[s.id]; draw(d, true); } }, all[s.id] ? t("Réduire") : t("Tout voir")),
          all[s.id] ? false : el("button", { class: "b", type: "button", "aria-label": "‹", onclick: () => move(-1) }, "‹"),
          all[s.id] ? false : el("button", { class: "b", type: "button", "aria-label": "›", onclick: () => move(1) }, "›")), box);
      }) : [empty(t("Roblox n'a renvoyé aucun classement."), load)]));
    }
    async function load() {
      const mine = ++token, key = "charts:" + (world ? "all" : "me");
      const old = recall(key);
      if (old) draw(old, true); else { last = ""; list.replaceChildren(el("div", { class: "sec" }, skeleton(8))); }
      const r = await send({ type: "page:charts", world });
      if (mine !== token) return;
      if (r.ok) { remember(key, r); draw(r); } else if (!old) { drawn = true; list.replaceChildren(empty(t("Les classements n'ont pas pu être chargés.") + why(r), load)); }
    }
    const pick = (w) => { if (world === w) return; world = w; bMine.classList.toggle("on", !w); bWorld.classList.toggle("on", w); load(); };
    bMine.addEventListener("click", () => pick(false));
    bWorld.addEventListener("click", () => pick(true));
    load();
  }

  // ---------- Marketplace ----------
  function catalog() {
    const ctxShop = { el, uid, num, slug, okImg, send };
    const q = {
      taxonomy: low.get("taxonomy") || "", keyword: (low.get("keyword") || "").slice(0, 60),
      sortType: Number(low.get("sorttype")) || 0, sales: Number(low.get("salestypefilter")) || 1, min: "", max: "",
      creator: (low.get("creatorname") || "").slice(0, 50), unavailable: low.get("includenotforsale") === "true",
      topics: (low.get("topics") || "").split(",").filter(Boolean).slice(0, 8),
    };
    const topics = el("div", { class: "chips" });
    let topicToken = 0;
    // les mots proposés par Roblox sous les filtres ; ceux que tu choisis s'ajoutent à la recherche
    async function loadTopics(found) {
      const mine = ++topicToken, key = "topics:" + q.topics.join(",");
      const paint = (list) => topics.replaceChildren(
        ...q.topics.map((v) => el("button", { class: "b on", type: "button", "aria-label": t("Retirer") + " " + v, onclick: () => { q.topics = q.topics.filter((x) => x !== v); search(); } }, v + " ×")),
        ...list.filter((x) => !q.topics.includes(x.n)).slice(0, 30).map((x) => el("button", { class: "b", type: "button", onclick: () => { if (q.topics.length < 8) { q.topics = q.topics.concat(x.n); search(); } } }, x.n)));
      const old = recall(key);
      paint(old ? old.topics : []);
      if (!found) return; // Roblox propose les mots d'après les objets trouvés
      const r = await send({ type: "page:topics", selected: q.topics, items: found.slice(0, 30).map((x) => ({ id: x.id, type: x.bundle ? "Bundle" : "Asset" })) });
      if (mine !== topicToken || !r.ok) return;
      remember(key, r);
      if (!old || JSON.stringify(old.topics) !== JSON.stringify(r.topics)) paint(r.topics);
    }
    let menu = recall("menu"), token = 0, cursor = "", busy = false, shown = 0, check = null;
    const input = el("input", { class: "q", type: "search", placeholder: t("Chercher un objet"), maxlength: 60, value: q.keyword || false });
    const sort = el("select", { "aria-label": t("Trier") }, [[0, t("Pertinence")], [1, t("Les plus aimés")], [2, t("Meilleures ventes")], [3, t("Plus récents")], [5, t("Prix décroissant")], [4, t("Prix croissant")]].map(([v, l]) => el("option", { value: v, selected: v === q.sortType }, l)));
    const sales = el("select", { "aria-label": t("Type de vente") }, [[1, t("Toutes les ventes")], [2, t("Objets de collection")], [3, "Premium"]].map(([v, l]) => el("option", { value: v, selected: v === q.sales }, l)));
    const avail = el("select", { "aria-label": t("Objets indisponibles") }, [[0, t("Indisponibles : masqués")], [1, t("Indisponibles : affichés")]].map(([v, l]) => el("option", { value: v, selected: !!v === q.unavailable }, l)));
    const min = el("input", { class: "pr", type: "number", min: 0, placeholder: t("Prix min") }), max = el("input", { class: "pr", type: "number", min: 0, placeholder: t("Prix max") });
    const maker = el("input", { class: "pr mk", type: "search", maxlength: 50, placeholder: t("Créateur (pseudo ou communauté)"), value: q.creator || false });
    const reset = el("button", { class: "b", type: "button", hidden: true }, t("Réinitialiser les filtres"));
    // un clic : créateur Roblox, objets indisponibles affichés, plus récents d'abord
    const fresh = el("button", { class: "b", type: "button", title: t("Créateur : Roblox · Indisponibles : affichés · Récemment publiés") }, t("Nouveautés Roblox"));
    const recents = el("div", { class: "chips" });
    const cats = el("div", { class: "chips" }), subs = el("div", { class: "chips" }), grid = el("div", { class: "grid" }), foot = el("div"), sentinel = el("div", { class: "more" });
    body.replaceChildren(
      el("div", { class: "hd" }, el("h1", {}, "Marketplace"), input, el("span", { class: "sp" }), fresh, el("a", { class: "b", href: "/upgrades/robux" }, t("Acheter des Robux")), window.RSShop.cartButton(ctxShop)),
      el("div", { class: "hd flt" }, maker, min, max, sort, sales, avail, reset),
      cats, subs, topics, recents, grid, foot, sentinel, window.RSShop.style(el));
    // dernières recherches faites ici (gardées dans la page seulement)
    const RK = "rsCatRecent";
    const readRecent = () => { try { return JSON.parse(localStorage.getItem(RK) || "[]").filter((x) => typeof x === "string").slice(0, 12); } catch (e) { return []; } };
    function noteRecent(w) {
      w = String(w || "").trim().slice(0, 60);
      if (w.length < 2) return;
      try { localStorage.setItem(RK, JSON.stringify([w].concat(readRecent().filter((x) => x.toLowerCase() !== w.toLowerCase())).slice(0, 12))); } catch (e) { /* tant pis */ }
    }
    function drawRecent() {
      const list = readRecent();
      recents.replaceChildren(...(list.length ? [el("small", { class: "mut" }, t("Récent") + " :")] : []), ...list.map((w) => el("button", { class: "b", type: "button", onclick: () => { input.value = w; q.keyword = w; search(); } }, w)));
    }

    const price = (x) => (x.price === 0 ? t("Gratuit") : x.price == null ? t("Hors vente") : window.RSIcons.robux("R$ " + num(x.price)));
    const withCart = (x, node) => (x.price > 0 && x.raw ? el("div", { class: "cell" }, node, window.RSShop.toggle(ctxShop, x.raw, "add")) : node);
    const cardOf0 = (x) => card((x.bundle ? "/bundles/" : "/catalog/") + x.id + "/" + slug(x.n), x.i, x.n, x.creator ? [x.creator, x.verified ? window.RSBadges.one("verified") : false] : "", { price: price(x), limited: x.limited, unique: x.u, cls: "item-card-link" });
    function chips() {
      if (!menu) return;
      const top = menu.cats.find((c) => c.tax === q.taxonomy || c.subs.some((s) => s.tax === q.taxonomy));
      const chip = (name, tax, on) => el("button", { class: "b" + (on ? " on" : ""), type: "button", onclick: () => { q.taxonomy = tax; search(); } }, name);
      cats.replaceChildren(...menu.cats.map((c) => chip(c.name === "All" ? t("Tout") : c.name, c.name === "All" ? "" : c.tax, c.name === "All" ? !q.taxonomy || top === c : top === c)));
      subs.replaceChildren(...(top && top.name !== "All" ? top.subs.map((s) => chip(s.name, s.tax, s.tax === q.taxonomy)) : []));
    }
    const cardOf = (x) => withCart(x, cardOf0(x));
    const msg = () => ({ type: "page:catalog", topics: q.topics, taxonomy: q.taxonomy, keyword: q.keyword, sortType: q.sortType, sales: q.sales, min: q.min, max: q.max, creator: q.creator, unavailable: q.unavailable });
    const keyOf = () => "cat:" + [q.topics.join(","), q.taxonomy, q.keyword, q.sortType, q.sales, q.min, q.max, q.creator, q.unavailable ? 1 : 0].join("|");
    function fill(items, append) {
      if (!append) grid.replaceChildren();
      grid.append(...items.map(cardOf));
      shown = grid.childElementCount;
    }
    async function search() {
      const mine = ++token, key = keyOf();
      cursor = ""; busy = true;
      chips();
      loadTopics(null);
      fresh.classList.toggle("on", q.creator.toLowerCase() === "roblox" && q.unavailable && q.sortType === 3);
      reset.hidden = !(q.topics.length || q.keyword || q.taxonomy || q.sortType || q.sales !== 1 || q.min !== "" || q.max !== "" || q.creator || q.unavailable);
      const u = new URL(location.href);
      u.search = "";
      if (q.keyword) u.searchParams.set("Keyword", q.keyword);
      if (q.topics.length) u.searchParams.set("topics", q.topics.join(","));
      if (q.taxonomy) u.searchParams.set("taxonomy", q.taxonomy);
      if (q.sortType) u.searchParams.set("sortType", q.sortType);
      if (q.sales !== 1) u.searchParams.set("salesTypeFilter", q.sales);
      if (q.creator) u.searchParams.set("creatorName", q.creator);
      if (q.unavailable) u.searchParams.set("includeNotForSale", "true");
      history.replaceState(history.state, "", u.pathname + u.search);
      const old = recall(key);
      foot.replaceChildren();
      if (old) { fill(old.items); drawn = true; } else grid.replaceChildren(...skeleton(18).children);
      const r = await send(msg());
      if (mine !== token) return;
      busy = false; drawn = true;
      if (!r.ok) {
        if (!old) { grid.replaceChildren(); foot.replaceChildren(empty(r.status === 429 ? t("Roblox demande de patienter un peu.") : t("Le Marketplace n'a pas pu être chargé.") + why(r), search)); }
        return;
      }
      if (r.creatorMissing) { grid.replaceChildren(); foot.replaceChildren(empty(t("Créateur introuvable : écris un pseudo ou le nom d'une communauté."))); return; }
      remember(key, r);
      loadTopics(r.items);
      cursor = r.next;
      // mêmes objets qu'à l'écran : on ne redessine pas sous la souris
      if (!old || JSON.stringify(old.items.map((x) => [x.id, x.price])) !== JSON.stringify(r.items.map((x) => [x.id, x.price]))) fill(r.items);
      if (!r.items.length) foot.replaceChildren(empty(t("Aucun objet trouvé.")));
      else check();
    }
    async function next() {
      if (busy || !cursor || shown >= 600) return;
      const mine = token;
      busy = true;
      const r = await send(Object.assign(msg(), { cursor }));
      if (mine !== token) return;
      busy = false;
      if (!r.ok) { foot.replaceChildren(empty(t("La suite n'a pas pu être chargée.") + why(r), () => { foot.replaceChildren(); next(); })); return; }
      cursor = r.next;
      fill(r.items, true);
      check();
    }
    let typing = 0;
    const typed = () => { clearTimeout(typing); const v = input.value.trim(); if (v !== q.keyword) { q.keyword = v; search(); noteRecent(v); drawRecent(); } };
    input.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(typed, 450); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") typed(); });
    sort.addEventListener("change", () => { q.sortType = Number(sort.value); search(); });
    sales.addEventListener("change", () => { q.sales = Number(sales.value); search(); });
    const prices = () => { q.min = min.value; q.max = max.value; search(); };
    min.addEventListener("change", prices);
    max.addEventListener("change", prices);
    avail.addEventListener("change", () => { q.unavailable = avail.value === "1"; search(); });
    const makerGo = () => { const v = maker.value.trim(); if (v !== q.creator) { q.creator = v; search(); } };
    maker.addEventListener("change", makerGo);
    maker.addEventListener("keydown", (e) => { if (e.key === "Enter") makerGo(); });
    reset.addEventListener("click", () => {
      Object.assign(q, { taxonomy: "", keyword: "", sortType: 0, sales: 1, min: "", max: "", creator: "", unavailable: false, topics: [] });
      input.value = ""; maker.value = ""; min.value = ""; max.value = ""; sort.value = "0"; sales.value = "1"; avail.value = "0";
      search();
    });
    fresh.addEventListener("click", () => {
      Object.assign(q, { creator: "Roblox", unavailable: true, sortType: 3 });
      maker.value = "Roblox"; avail.value = "1"; sort.value = "3";
      search();
    });
    drawRecent();
    check = whenNear(sentinel, next);
    search();
    send({ type: "page:menu" }).then((r) => { if (r.ok) { menu = r; remember("menu", r); chips(); } });
  }

  // ---------- Inventaire ----------
  const INV = [
    ["Accessoires", [["Tête", 8], ["Cheveux", 41], ["Visage (accessoire)", 42], ["Cou", 43], ["Épaules", 44], ["Devant", 45], ["Dos", 46], ["Taille", 47]]],
    ["Vêtements", [["Hauts", 65], ["T-shirts", 64], ["Pulls", 68], ["Vestes", 67], ["Pantalons", 66], ["Shorts", 69], ["Robes et jupes", 72], ["Chemises classiques", 11], ["Pantalons classiques", 12], ["T-shirts classiques", 2]]],
    ["Corps", [["Têtes animées", 79], ["Têtes", 17], ["Visages", 18]]],
    ["Packs", [["Packs", "bundles"]]],
    ["Matériel", [["Matériel", 19]]],
    ["Animations", [["Emotes", 61], ["Course", 53], ["Marche", 54], ["Saut", 52], ["Chute", 50], ["Repos", 51], ["Nage", 55], ["Escalade", 48]]],
    ["Badges", [["Badges", "badges"]]],
    ["Passes", [["Passes", "passes"]]],
    ["Créations", [["Places", 9], ["Modèles", 10], ["Images", 13], ["Sons", 3]]],
  ];
  function inventory() {
    let group = 0, cat = INV[0][1][0][1], token = 0, cursor = "", busy = false, items = [], filter = "", check = null;
    const mine = INVUID === uid;
    const menu = el("div", { class: "menu" }), chips = el("div", { class: "chips" }), grid = el("div", { class: "grid" }), foot = el("div"), sentinel = el("div", { class: "more" });
    const find = el("input", { class: "q", type: "search", placeholder: t("Filtrer par nom") });
    body.replaceChildren(el("div", { class: "hd" }, el("h1", {}, mine ? t("Mon inventaire") : t("Inventaire")),
      mine ? false : el("a", { class: "b", href: "/users/" + INVUID + "/profile" }, t("Voir le profil")), find, el("span", { class: "sp" }), el("a", { class: "b", href: "/catalog" }, "Marketplace")),
      el("div", { class: "side" }, menu, el("div", { class: "main" }, chips, grid, foot, sentinel)));

    const cardOf = (x) => card((x.kind === "pass" ? "/game-pass/" : x.kind === "badge" ? "/badges/" : x.kind === "bundle" ? "/bundles/" : x.kind === "place" ? "/games/" : "/catalog/") + x.id + "/" + slug(x.n), x.i, x.n,
      x.creator || "", { price: x.price === 0 ? t("Gratuit") : x.price > 0 ? window.RSIcons.robux("R$ " + num(x.price)) : null, tag: x.serial ? "#" + x.serial : "" });
    const match = (x) => !filter || x.n.toLowerCase().includes(filter);
    function paint() {
      grid.replaceChildren(...items.filter(match).map(cardOf));
      foot.replaceChildren(!busy && !grid.childElementCount ? empty(filter ? t("Aucun objet de ce nom parmi ceux chargés.") : t("Rien dans cette catégorie.")) : "");
    }
    function chrome_() {
      menu.replaceChildren(...INV.map(([name], i) => el("button", { type: "button", class: i === group ? "on" : false, onclick: () => { group = i; cat = INV[i][1][0][1]; load(); } }, t(name))));
      chips.replaceChildren(...(INV[group][1].length > 1 ? INV[group][1].map(([name, c]) => el("button", { type: "button", class: "b" + (c === cat ? " on" : ""), onclick: () => { cat = c; load(); } }, t(name))) : []));
    }
    async function load() {
      const mineT = ++token, key = "inv:" + INVUID + ":" + cat;
      cursor = ""; busy = true; items = [];
      chrome_();
      const old = recall(key);
      foot.replaceChildren();
      if (old) { items = old.items; drawn = true; paint(); } else grid.replaceChildren(...skeleton(12).children);
      const r = await send({ type: "page:inv", uid: INVUID, cat });
      if (mineT !== token) return;
      busy = false; drawn = true;
      if (!r.ok) { if (!old) { grid.replaceChildren(); foot.replaceChildren(empty(t("L'inventaire n'a pas pu être chargé.") + why(r), load)); } return; }
      if (r.private) { items = []; grid.replaceChildren(); foot.replaceChildren(empty(t("Cet inventaire est privé."))); return; }
      remember(key, r);
      items = r.items; cursor = r.next;
      if (!old || JSON.stringify(old.items.map((x) => x.id)) !== JSON.stringify(items.map((x) => x.id))) paint();
      check();
    }
    async function next() {
      if (busy || !cursor || items.length >= 1000) return;
      const mineT = token;
      busy = true;
      const r = await send({ type: "page:inv", uid: INVUID, cat, cursor });
      if (mineT !== token) return;
      busy = false;
      if (!r.ok) return;
      cursor = r.next;
      items = items.concat(r.items || []);
      grid.append(...(r.items || []).filter(match).map(cardOf));
      check();
    }
    find.addEventListener("input", () => { filter = find.value.trim().toLowerCase(); paint(); });
    check = whenNear(sentinel, next);
    load();
  }

  // ---------- Communautés ----------
  function communities() {
    let data = null, filter = "";
    const since = sinceBox(() => load());
    const find = el("input", { class: "q", type: "search", placeholder: t("Filtrer mes communautés") });
    const grid = el("div", { class: "grid" }), foot = el("div");
    body.replaceChildren(el("div", { class: "hd" }, el("h1", {}, t("Communautés")), find, el("span", { class: "sp" }),
      el("button", { class: "b", type: "button", onclick: () => window.RSGroups && window.RSGroups.open() }, t("Quitter plusieurs communautés")),
      el("a", { class: "b", href: "/search/communities?keyword=" }, t("Découvrir d'autres communautés"))), since.node, grid, foot);
    function paint() {
      const list = data.groups.filter((g) => !filter || g.n.toLowerCase().includes(filter));
      since.show(data.groups);
      grid.replaceChildren(...list.map((g) => card("/communities/" + g.id + "/" + slug(g.n), g.i, g.n, num(g.m) + " " + t("membres"), { extra: g.since ? [window.RS.since(g.since, true), new Date(g.since).toLocaleDateString(window.RS.locale())] : g.since === 0 ? t("Date d'arrivée cachée") : "", price: g.role, badges: [g.v ? window.RSBadges.one("verified") : false, g.own ? window.RSBadges.one("owner") : false] })));
      foot.replaceChildren(list.length ? "" : empty(data.groups.length ? t("Aucune communauté de ce nom.") : t("Aucune communauté.")));
      drawn = true;
    }
    async function load() {
      const key = "comms:" + uid, old = recall(key);
      if (old) { data = old; paint(); } else grid.replaceChildren(...skeleton(12).children);
      const r = await send({ type: "page:comms", uid });
      if (r.ok) { remember(key, r); const same = old && JSON.stringify(old.groups) === JSON.stringify(r.groups); data = r; if (!same) paint(); }
      else if (!old) { drawn = true; grid.replaceChildren(); foot.replaceChildren(empty(t("Les communautés n'ont pas pu être chargées.") + why(r), load)); }
    }
    find.addEventListener("input", () => { filter = find.value.trim().toLowerCase(); if (data) paint(); });
    load();
  }

  // ---------- mise en place ----------
  const TITLES = { charts: "Charts", catalog: "Marketplace", inv: "Inventaire", comms: "Communautés", avatar: "Avatar", item: "Marketplace", group: "Communautés", search: ID === "users" ? "Joueurs" : "Communautés", messages: "Messages", trades: "Échanges", tradesend: "Échanges", transactions: "Transactions", badge: "Badges", pass: "Pass", favorites: "Jeux favoris", games: "Jeux" };
  function tick() {
    if (started || !optsReady) return;
    if (opts[OPT] === false) { mo.disconnect(); return; }
    const main = document.getElementById("container-main"), content = document.getElementById("content");
    if (!main) return;
    // la page Avatar de Roblox n'a ni « #content » ni ton identifiant : la nôtre se pose alors directement dans la page
    const bare = !content;
    if (bare && KIND !== "avatar" && document.readyState === "loading") return;
    uid = meId();
    if (!uid && !NOID) return;
    started = true; mo.disconnect();
    host = el("div", { id: "rsuivi-page", class: "rs-themed" });
    root = host.attachShadow({ mode: "open" });
    body = el("div");
    root.append(el("style", {}, CSS), el("div", { class: "wrap" }, body, el("div", { class: "foot" }, el("a", { class: "b", href: origUrl() }, t("Page Roblox complète")))));
    // tout lien vers la page de Roblox de cette même adresse laisse la marque
    root.addEventListener("click", (e) => {
      const a = e.composedPath().find((n) => n.tagName === "A");
      if (a && /[?&]rs=orig/.test(a.getAttribute("href") || "")) { try { sessionStorage.setItem("rsOrig", ORIG + "|" + Date.now()); } catch (x) { /* stockage bloqué */ } }
    });
    // les touches tapées dans nos champs ne déclenchent pas les raccourcis de Roblox
    // (seulement dans un champ : l'aperçu 3D de l'avatar a besoin des touches pour marcher)
    for (const k of ["keydown", "keyup", "keypress"]) host.addEventListener(k, (e) => { const x = (e.composedPath && e.composedPath()[0]) || e.target; if (x && /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName)) e.stopPropagation(); });
    const bg = getComputedStyle(content || main).backgroundColor;
    host.style.cssText = "display:block;margin:0 16px;padding:20px 0 0;min-height:80vh" + (bare ? ";flex:1 1 0;min-width:0" : "") + (bg && bg !== "rgba(0, 0, 0, 0)" ? ";background:" + bg : "");
    if (bare) main.prepend(host); else main.insertBefore(host, content);
    host.dataset.at = Math.round(performance.now());
    html.classList.add("rs-page");
    if (bare) {
      // Roblox peut reconstruire la page juste après : la nôtre reprend sa place, et la sienne reste cachée
      const stay = () => {
        const now = document.getElementById("container-main");
        if (now && host.parentElement !== now) now.prepend(host);
        if (!html.classList.contains("rs-bare")) html.classList.add("rs-page", "rs-bare");
      };
      stay();
      new MutationObserver(stay).observe(html, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    } else {
      // la page de Roblox n'est pas nécessaire : on l'empêche de se construire
      const clear = () => { if (content.firstChild) content.replaceChildren(); };
      clear();
      const keepClear = new MutationObserver(clear);
      keepClear.observe(content, { childList: true });
      addEventListener("load", () => setTimeout(() => keepClear.disconnect(), 3000), { once: true });
    }
    document.title = t(TITLES[KIND]) + " - Roblox";
    const ctx = { uid, host, body, send, el, okImg, empty, why, recall, remember, whenNear, card, num, slug, sinceBox, orig: origUrl(), done: () => { drawn = true; } };
    const avatar = () => window.RSOwnAvatar(ctx);
    ({ charts, catalog, inv: inventory, comms: communities, avatar,
      item: () => window.RSOwnItem.item(ctx, ID, BUNDLE), group: () => window.RSOwnItem.group(ctx, ID), search: () => window.RSOwnItem.search(ctx, ID, (low.get("keyword") || "").slice(0, 50)),
      messages: () => window.RSOwnMore.messages(ctx), trades: () => window.RSOwnMore.trades(ctx), tradesend: () => window.RSOwnMore.tradesend(ctx, ID), transactions: () => window.RSOwnMore.transactions(ctx),
      badge: () => window.RSOwnMore.badge(ctx, ID), pass: () => window.RSOwnMore.pass(ctx, ID), favorites: () => window.RSOwnMore.favorites(ctx, ID), games: () => window.RSOwnMore.games(ctx, ID) })[KIND]();
    // jamais de chargement sans fin : sans rien au bout de 9 s, la page de Roblox reprend la place
    setTimeout(() => { if (!drawn) location.replace(origUrl()); }, 9000);
  }

  const style = document.createElement("style");
  style.id = "rsuivi-page-css";
  style.textContent = "html.rs-page #content{display:none!important}html.rs-bare #container-main>div:not(#rsuivi-page){display:none!important}html.rs-bare #container-main{display:block!important;height:auto!important;min-height:calc(100vh - 40px)!important}html.rs-oprof #rsuivi-page{display:none!important}";
  RS.hang(style);
  const run = () => { try { tick(); } catch (e) { console.warn("[Roblox Suivi] page", e); } };
  const mo = new MutationObserver(run);
  mo.observe(html, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", run, { once: true });
  try {
    chrome.storage.local.get(["opts", "pages"]).then((r) => { opts = r.opts || {}; saved = r.pages || {}; optsReady = true; tick(); }, () => { optsReady = true; tick(); });
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { opts = ch.opts.newValue || {}; if (host && opts[OPT] === false) location.reload(); } });
  } catch (e) { optsReady = true; }
})();
