// Pages « Demandes d'amis », « Abonnés » et « Abonnements » en cartes : photo, nom, jeu d'origine, amis en commun ou date d'inscription, présence.
// Recherche, tri, filtres (certifiés, âge du compte pour les demandes), 20 à 200 cartes par page. Accepter / ignorer au survol, « Tout ignorer » après confirmation.
// La liste de Roblox est cachée seulement quand cette page a bien reçu ses données ; sinon on garde celle de Roblox.
(() => {
  "use strict";
  if (window.__rsReq) return;
  window.__rsReq = true;

  const DAY = 86400000;
  const PERS = [20, 50, 100, 200];
  const fresh = () => ({ items: null, games: {}, partial: false, more: false, rest: false, tries: 0, errAt: 0, priv: false });
  const busy = new Set();
  const S = Object.assign(fresh(), {
    q: "", sort: "new", ver: false, age: "any", page: 0, x: {}, asked: new Set(), askedC: new Set(), ageBusy: false, ageDone: 0, ageNeed: 0, noDate: new Set(), confirm: false, note: null,
    mode: "requests", uid: 0, key: "", saved: {}, per: 100,
  });
  try { const p = Number(localStorage.getItem("rsReqPer")); if (PERS.indexOf(p) >= 0) S.per = p; } catch (e) {}
  let opts = {}, host = null, root = null, ui = {}, drawT = 0;
  const people = () => S.mode !== "requests";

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
    user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.5-5.4 7-5.4s6.2 1.8 7 5.4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    game: '<rect x="3" y="7" width="18" height="11" rx="4"/><path d="M8 10.5v4M6 12.5h4"/>',
    people: '<circle cx="9" cy="9" r="3"/><path d="M3.5 19c.6-3 2.7-4.6 5.5-4.6s4.9 1.6 5.5 4.6M16 6.5a3 3 0 0 1 0 5.6M18 14.8c1.6.6 2.7 2 3 4.2"/>',
    cal: '<rect x="4" y="5.5" width="16" height="14" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14v2"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
  };
  const SRC_ICO = { UserProfile: "user", PlayerSearch: "search", FriendRecommendations: "people", PhoneContactImporter: "people", QrCode: "qr", InGame: "game" };

  function ago(ts) {
    const m = Math.max(0, Math.floor((Date.now() - ts) / 60000));
    const fr = RS.lang() === "fr";
    const u = m < 60 ? [m, "min", "m"] : m < 1440 ? [Math.floor(m / 60), "h", "h"] : m < 10080 ? [Math.floor(m / 1440), "j", "d"] : m < 43200 ? [Math.floor(m / 10080), "sem.", "w"] : m < 525600 ? [Math.floor(m / 43200), "mois", "mo"] : [Math.floor(m / 525600), "an", "y"];
    if (m < 1) return t("à l'instant");
    return fr ? "il y a " + u[0] + " " + u[1] : u[0] + u[2] + " ago";
  }
  const fmtDate = (ts) => new Date(ts).toLocaleString(RS.locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const fmtMonth = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString(RS.locale(), { month: "short", year: "numeric" });

  const CSS = `
    :host{all:initial;display:block}
    *{box-sizing:border-box}[hidden]{display:none!important}
    h1{margin:0 0 6px;font-size:28px;font-weight:800}
    .tabs{display:flex;gap:2px;border-bottom:1px solid var(--rs-bd,#3a3d40);margin:0 0 18px;overflow-x:auto;scrollbar-width:none}
    .tabs a{padding:10px 22px;font-weight:700;font-size:14px;color:var(--rs-mut,#9a9c9e);text-decoration:none;border-bottom:3px solid transparent;white-space:nowrap;margin-bottom:-1px}
    .tabs a:hover{color:var(--rs-fg,#f2f4f5)}.tabs a.on{color:var(--rs-fg,#f2f4f5);border-bottom-color:var(--rs-fg,#f2f4f5)}.tabs a:focus-visible{outline:2px solid #8fb0ff}
    .sk{height:128px;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);animation:skp 1s ease-in-out infinite alternate}
    @keyframes skp{from{opacity:.45}to{opacity:1}}
    .wrap{font:13px/1.35 "Builder Sans",Arial,sans-serif;color:var(--rs-fg,#f2f4f5);padding:2px 0 28px}
    .hd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}
    .hd h3{margin:0;font-size:19px;font-weight:800}.hd h3 small{font-size:12px;font-weight:700;color:var(--rs-mut,#9a9c9e);margin-left:8px}
    .pg{display:flex;align-items:center;gap:8px;font-weight:700;font-size:12px}
    .pg button{all:unset;cursor:pointer;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);color:var(--rs-fg,#f2f4f5)}
    .pg button:hover:not(:disabled){background:var(--rs-hv2,#393b3d)}.pg button:disabled{opacity:.35;cursor:default}.pg button:focus-visible{outline:2px solid #8fb0ff}
    .pg button svg{width:16px;height:16px}.pg .prev svg{transform:rotate(180deg)}
    .pg.bot{justify-content:center;margin-top:16px}
    .bar{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);border-radius:14px;padding:12px 14px;margin:0 0 14px}
    .f{display:flex;flex-direction:column;gap:5px;font-size:11px;font-weight:700;color:var(--rs-mut,#9a9c9e)}
    .f.grow{flex:1 1 150px;min-width:140px}
    input[type=search],select{font:inherit;font-size:13px;font-weight:600;color:var(--rs-fg,#f2f4f5);background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40);border-radius:10px;padding:9px 12px;min-height:38px}
    input[type=search]{width:100%}select{cursor:pointer;padding-right:8px;max-width:200px}
    input:focus-visible,select:focus-visible{outline:2px solid #8fb0ff;outline-offset:1px}
    select option{background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5)}
    .ck{display:flex;align-items:center;gap:7px;min-height:38px;font-size:12px;font-weight:700;color:var(--rs-fg,#f2f4f5);cursor:pointer;user-select:none}
    .ck input{width:16px;height:16px;accent-color:#ff6b6b;margin:0}
    .b{all:unset;cursor:pointer;box-sizing:border-box;min-height:38px;padding:0 16px;display:flex;align-items:center;border-radius:10px;font-weight:800;font-size:12.5px;background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40)}
    .b:hover:not(:disabled){background:var(--rs-hv2,#393b3d)}.b:disabled{opacity:.5;cursor:progress}.b:focus-visible{outline:2px solid #8fb0ff}
    .b.red{background:#ff6b6b;border-color:#ff6b6b;color:#1a0b0b}.b.red:hover:not(:disabled){background:#ff8585}
    .cf{display:flex;flex-wrap:wrap;align-items:center;gap:12px;background:rgba(255,107,107,.12);border:1px solid #ff6b6b;border-radius:12px;padding:10px 14px;margin:0 0 14px;font-weight:700}
    .cf span{flex:1 1 260px}
    .note{margin:0 0 12px;font-size:12px;font-weight:700;color:var(--rs-mut,#9a9c9e)}.note.ok{color:#6bd68a}.note.err{color:#ff7a7a}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px;align-items:start}
    .cell{position:relative}.cell:hover{z-index:6}
    .card{content-visibility:auto;contain-intrinsic-size:auto 150px;position:relative;overflow:hidden;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);min-height:128px}
    .card.on{border-color:#02b757;box-shadow:0 0 0 1px rgba(2,183,87,.45)}
    .cell:hover .card.hasact{border-bottom-left-radius:0;border-bottom-right-radius:0;border-bottom-color:transparent;box-shadow:none}
    .card.gone{opacity:.6}
    .ban{position:absolute;left:0;right:0;top:0;height:54px;overflow:hidden;background:linear-gradient(120deg,var(--rs-hv2,#393b3d),var(--rs-bd,#3a3d40))}
    .ban img{display:block;width:100%;height:100%;object-fit:cover;filter:blur(7px) saturate(1.3);transform:scale(1.4);opacity:.95}
    .ban::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.08),var(--rs-hv,#2a2c2e))}
    .ago{position:absolute;top:7px;right:7px;z-index:2;background:rgba(0,0,0,.58);color:#fff;border-radius:10px;padding:1px 8px;font-size:11px;font-weight:700;max-width:calc(100% - 14px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .top{position:relative;display:flex;gap:10px;align-items:flex-end;padding:20px 10px 0}
    .ph{position:relative;flex:none;width:48px;height:48px}
    .ph img,.ph i{display:block;width:48px;height:48px;border-radius:50%;object-fit:cover;background:var(--rs-hv2,#393b3d);border:2px solid var(--rs-hv,#2a2c2e)}
    .dot{position:absolute;right:-2px;bottom:-1px;width:13px;height:13px;border-radius:50%;background:#7b7e82;border:2px solid var(--rs-hv,#2a2c2e)}
    .card.on .dot{background:#02b757}
    .nm{min-width:0;flex:1;padding-bottom:1px}
    .nm b{display:flex;align-items:flex-start;gap:3px;font-size:13.5px;line-height:1.2;font-weight:800}.nm b span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
    .nm small{display:block;color:var(--rs-mut,#9a9c9e);font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .vf{flex:none;width:14px;height:14px;color:#3b82f6;margin-top:1px}
    .inf{position:relative;margin:9px 10px 10px;background:rgba(0,0,0,.28);border-radius:9px;padding:6px 8px;font-size:12px;font-weight:600;display:flex;flex-direction:column;gap:4px;min-height:38px}
    .inf div{display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap}.inf div span{overflow:hidden;text-overflow:ellipsis}
    .inf div.src{align-items:flex-start;white-space:normal}.inf div.src span{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
    .inf svg{flex:none;width:14px;height:14px;color:var(--rs-mut,#9a9c9e)}.inf div.src svg,.inf div.src .gi{margin-top:1px}
    .gi{flex:none;width:15px;height:15px;border-radius:4px;object-fit:cover;background:var(--rs-hv2,#393b3d)}
    .mv{display:flex;flex:none}.mv img{width:16px;height:16px;border-radius:50%;margin-left:-5px;border:1.5px solid var(--rs-hv,#2a2c2e);background:var(--rs-hv2,#393b3d)}.mv img:first-child{margin-left:0}
    .ov{position:absolute;inset:0;z-index:1;border-radius:14px}.ov:focus-visible{outline:2px solid #8fb0ff;outline-offset:-2px}
    .act{display:none;position:absolute;left:0;right:0;top:calc(100% - 1px);gap:8px;padding:2px 10px 10px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);border-top:0;border-radius:0 0 14px 14px;box-shadow:0 12px 24px rgba(0,0,0,.5)}
    .cell.on .act{border-color:#02b757}
    .cell:hover .act,.cell:focus-within .act{display:flex}
    .act button{all:unset;box-sizing:border-box;cursor:pointer;flex:1;text-align:center;padding:9px 0;border-radius:8px;font-weight:800;font-size:12.5px}
    .act .ok{background:#e2491d;color:#fff}.act .no{background:transparent;color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40)}
    .act button:hover:not(:disabled){filter:brightness(1.15)}.act button:disabled{opacity:.5;cursor:progress}.act button:focus-visible{outline:2px solid #8fb0ff}
    .tip{display:none;position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);z-index:9;background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-radius:12px;padding:5px 12px;font-size:12px;font-weight:700;white-space:nowrap;pointer-events:none;box-shadow:0 6px 18px rgba(0,0,0,.5)}
    .cell:has(.ago:hover) .tip{display:block}
    @media (hover:none){.act{display:flex}}
    .empty{grid-column:1/-1;color:var(--rs-mut,#9a9c9e);font-weight:700;padding:34px 0;text-align:center}
    @media (hover:none){.act{opacity:1;pointer-events:auto}}
  `;

  const SORTS = {
    requests: [["new", "Date de la demande"], ["old", "Date de la demande (anciennes d'abord)"], ["name", "Nom"], ["mut", "Amis en commun"]],
    people: [["new", "Plus récents d'abord"], ["old", "Plus anciens d'abord"], ["name", "Nom"]],
    friends: [["online", "En ligne d'abord"], ["name", "Nom"]],
  };
  function fillSort() {
    const list = SORTS[S.mode === "friends" ? "friends" : people() ? "people" : "requests"];
    if (!list.some(([v]) => v === S.sort)) S.sort = list[0][0];
    if (!list.some(([v]) => v === S.sort)) S.sort = "new";
    ui.sort.replaceChildren(...list.map(([v, l]) => el("option", { value: v, selected: v === S.sort }, t(l))));
  }

  function build() {
    host = el("div", { id: "rsuivi-req", class: "rs-themed" });
    root = host.attachShadow({ mode: "open" });
    const sel = (opts2, cur, on) => {
      const s = el("select", { onchange: () => on(s.value) }, opts2.map(([v, l]) => el("option", { value: v, selected: v === cur }, t(l))));
      return s;
    };
    ui.title = el("h3");
    ui.pgTop = el("div", { class: "pg top" });
    ui.pgBot = el("div", { class: "pg bot" });
    ui.q = el("input", { type: "search", placeholder: t("Rechercher quelqu'un"), "aria-label": t("Rechercher"), oninput: () => { clearTimeout(drawT); drawT = setTimeout(() => { S.q = ui.q.value; S.page = 0; draw(); }, 140); } });
    ui.sort = el("select", { onchange: () => { S.sort = ui.sort.value; S.page = 0; draw(); } });
    ui.age = sel([["any", "Tous les âges"], ["m1", "Moins d'un mois"], ["m6", "Moins de 6 mois"], ["y1", "Moins d'un an"], ["y1p", "Un an ou plus"], ["y3p", "3 ans ou plus"]], S.age, (v) => { S.age = v; S.page = 0; draw(); ensureAges(); });
    ui.ageBox = el("label", { class: "f" }, t("Âge du compte"), ui.age);
    ui.per = el("select", { onchange: () => { S.per = Number(ui.per.value); S.page = 0; try { localStorage.setItem("rsReqPer", String(S.per)); } catch (e) {} draw(); } },
      PERS.map((n) => el("option", { value: n, selected: n === S.per }, String(n))));
    ui.ver = el("input", { type: "checkbox", onchange: () => { S.ver = ui.ver.checked; S.page = 0; draw(); } });
    ui.refresh = el("button", { class: "b", type: "button", onclick: () => load(true) }, t("Actualiser"));
    ui.all = el("button", { class: "b red", type: "button", onclick: () => { S.confirm = true; draw(); } }, t("Tout ignorer"));
    ui.cf = el("div", { class: "cf", hidden: true });
    ui.note = el("div", { class: "note", hidden: true });
    ui.grid = el("div", { class: "grid" });
    ui.grid.addEventListener("click", (ev) => {
      const b = ev.target.closest && ev.target.closest("button[data-act]");
      if (b) act(Number(b.dataset.id), b.dataset.act, b);
    });
    fillSort();
    ui.h1 = el("h1");
    ui.tabs = el("nav", { class: "tabs" });
    ui.trk = el("div", { hidden: true });
    ui.main = el("div", {},
      el("div", { class: "hd" }, ui.title, ui.pgTop),
      el("div", { class: "bar" },
        el("label", { class: "f grow" }, t("Rechercher"), ui.q),
        ui.refresh,
        el("label", { class: "f" }, t("Trier"), ui.sort),
        el("label", { class: "f" }, t("Par page"), ui.per),
        el("label", { class: "ck" }, ui.ver, t("Certifiés seulement")),
        ui.ageBox,
        ui.all),
      ui.cf, ui.note, ui.grid, ui.pgBot);
    root.append(el("style", {}, CSS), el("div", { class: "wrap" }, ui.h1, ui.tabs, ui.main, ui.trk));
  }
  // ---------- en-tête et onglets (la page remplace celle de Roblox : rien n'attend son chargement) ----------
  let trk = false, optsReady = false;
  const HASH = { friends: "#!/friends", followings: "#!/following", followers: "#!/followers", requests: "#!/friend-requests", tracked: "#!/tracked" };
  function go(view) {
    trk = view === "tracked";
    try { history.pushState(null, "", location.pathname + location.search + HASH[view]); } catch (e) { location.hash = HASH[view]; }
    tick();
  }
  function drawTabs(mode, uid) {
    const list = [["friends", "Amis"], ["followings", "Abonnements"], ["followers", "Abonnés"]];
    if (!uid) list.push(["requests", "Demandes"], ["tracked", "Suivi"]);
    ui.tabs.replaceChildren(...list.map(([v, l]) => el("a", { href: HASH[v], class: v === mode ? "on" : false, onclick: (ev) => { ev.preventDefault(); go(v); } }, t(l))));
    ui.h1.textContent = uid ? t("Amis") : t("Mes amis");
  }

  let noteT = 0, prefetched = false;
  function setNote(text, cls) {
    S.note = text ? { text, cls: cls || "" } : null;
    clearTimeout(noteT);
    if (text) noteT = setTimeout(() => { S.note = null; draw(); }, 7000);
  }

  // ---------- données ----------
  // chaque page (demandes, abonnés, abonnements d'un joueur) garde ses propres données quand on change d'onglet
  function activate(key, mode, uid) {
    if (S.key === key) return false;
    if (S.key) S.saved[S.key] = { items: S.items, games: S.games, partial: S.partial, more: S.more, rest: S.rest, tries: S.tries, errAt: S.errAt, priv: S.priv };
    Object.assign(S, fresh(), S.saved[key] || {}, { key, mode, uid, q: "", sort: mode === "friends" ? "online" : "new", ver: false, age: "any", page: 0, confirm: false, note: null });
    if (ui.q) {
      ui.q.value = ""; ui.ver.checked = false; ui.age.value = "any";
      fillSort();
      ui.ageBox.hidden = people(); ui.all.hidden = people();
    }
    return true;
  }
  // dernière liste vue gardée sur le disque : à la visite suivante les cartes sont là avant la fin de la lecture
  async function readSnap(key) {
    try { const o = await chrome.storage.local.get("rsSnap"); const e = (o.rsSnap || {})[key]; return e && Date.now() - e.t < 7 * DAY ? e : null; } catch (e) { return null; }
  }
  const snapT = {};
  function saveSnap(key, T) {
    clearTimeout(snapT[key]);
    snapT[key] = setTimeout(async () => {
      try {
        if (!T.items || !T.items.length) return;
        const items = T.items.slice(0, 500), x = {};
        for (const e of items.slice(0, 200)) { const v = S.x[e.id]; if (v && (v.head || v.created)) x[e.id] = { h: v.head || "", c: v.created || "" }; }
        const games = {};
        for (const e of items) if (e.uni && T.games[e.uni]) games[e.uni] = T.games[e.uni];
        const o = await chrome.storage.local.get("rsSnap"), all = o.rsSnap || {};
        all[key] = { t: Date.now(), items, games, x, more: T.more };
        await chrome.storage.local.set({ rsSnap: all });
      } catch (e) { /* stockage plein ou extension rechargée : tant pis */ }
    }, 2500);
  }
  // Affichage en deux temps : les 100 premières tout de suite, puis le reste en arrière-plan.
  async function load(force, o) {
    const key = o ? o.key : S.key, mode = o ? o.mode : S.mode, uid = o ? o.uid : S.uid;
    if (busy.has(key)) return;
    busy.add(key);
    if (key === S.key && ui.refresh) ui.refresh.disabled = true;
    const tgt = () => (key === S.key ? S : (S.saved[key] = S.saved[key] || fresh()));
    const ask = (first) => send(mode === "requests" ? { type: "requests:list", force: !!force && !first, first } : { type: "people:list", kind: mode === "followers" ? "followers" : mode === "friends" ? "friends" : "followings", uid, force: !!force && !first, first });
    const take = (r, rest, fromSnap) => {
      const T = tgt();
      T.items = r.items; T.games = r.games || {}; T.partial = !!r.partial; T.more = !!r.more; T.rest = rest; T.tries = 0;
      for (const e of r.items) if (e.c && !(S.x[e.id] && S.x[e.id].created)) (S.x[e.id] || (S.x[e.id] = {})).created = e.c;
      if (key === S.key) draw();
      if (!fromSnap) saveSnap(key, T);
    };
    try {
      let snapUsed = false;
      if (!tgt().items) {
        // dernière liste vue (gardée sur le disque) : affichée tout de suite, remplacée par la liste à jour ensuite
        const sn = await readSnap(key);
        if (sn && sn.items && sn.items.length && !tgt().items) {
          for (const id in sn.x || {}) { const x = S.x[id] || (S.x[id] = {}); if (!x.head) x.head = sn.x[id].h || ""; if (!x.created && sn.x[id].c) x.created = sn.x[id].c; }
          take({ items: sn.items, games: sn.games || {}, more: sn.more }, true, true);
          snapUsed = true;
        }
      }
      if (!tgt().items || (!snapUsed && !tgt().items)) {
        const r1 = await ask(true);
        if (r1.ok && r1.items) take(r1, true);
      }
      if (o && o.firstOnly && tgt().items) return;
      const r = await ask(false);
      if (!r.ok || !r.items) {
        const T = tgt();
        // Roblox refuse (liste privée ou compte indisponible) : on le dit tout de suite au lieu de laisser les cases grises tourner
        if (mode !== "requests" && uid && /HTTP 40[034]\b/.test(r.error || "")) {
          T.items = []; T.priv = true; T.rest = false;
          if (key === S.key) draw();
          return;
        }
        T.tries++; T.errAt = Date.now(); T.rest = false;
        if (key === S.key) { if (T.items) setNote(t("Impossible de charger la liste : ") + (r.error || "?"), "err"); draw(); }
        return;
      }
      take(r, false);
      if (force && key === S.key) { S.asked = new Set(); S.askedC = new Set(); for (const id in S.x) delete S.x[id].pres; setNote(""); draw(); }
    } finally {
      busy.delete(key);
      if (key === S.key && ui.refresh) ui.refresh.disabled = false;
    }
  }
  async function loadExtra(ids) {
    ids = ids.filter((id) => !S.asked.has(id));
    if (!ids.length) return;
    for (const id of ids) S.asked.add(id);
    const chunks = [];
    for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
    await Promise.all(chunks.map(async (c) => {
      const r = await send({ type: "requests:enrich", ids: c, nocreated: true });
      if (!r.ok) { for (const id of c) S.asked.delete(id); return; }
      for (const id of c) {
        const x = S.x[id] || (S.x[id] = {});
        x.head = (r.heads || {})[id] || "";
        x.pres = (r.pres || {})[id] || 0;
        x.got = true;
      }
      S.mav = Object.assign(S.mav || {}, r.mav || {});
      draw(true);
    }));
  }
  // dates d'inscription : par petits paquets l'un après l'autre, les cartes se complètent au fur et à mesure
  let datesBusy = false;
  const dateQ = [];
  async function fillDates(ids) {
    for (const id of ids) if (!(S.x[id] && S.x[id].created) && !S.askedC.has(id)) { S.askedC.add(id); dateQ.push(id); }
    if (datesBusy) return;
    datesBusy = true;
    try {
      while (dateQ.length) {
        const chunk = dateQ.splice(0, 20);
        const r = await send({ type: "requests:enrich", ids: chunk, light: true });
        for (const id of chunk) {
          const x = S.x[id] || (S.x[id] = {});
          if (r.ok && (r.created || {})[id]) x.created = r.created[id];
          x.cdone = true;
        }
        draw(true);
      }
    } finally { datesBusy = false; }
  }
  // dates d'inscription de toutes les demandes : seulement quand un filtre d'âge est choisi
  async function ensureAges() {
    if (S.age === "any" || S.ageBusy || !S.items || people()) return;
    S.ageBusy = true;
    const key = S.key;
    try {
      while (S.age !== "any" && !document.hidden && key === S.key) {
        const todo = S.items.map((e) => e.id).filter((id) => !(S.x[id] && S.x[id].created) && !S.noDate.has(id));
        S.ageNeed = S.items.length; S.ageDone = S.items.length - todo.length;
        if (!todo.length) break;
        const chunk = todo.slice(0, 40);
        const r = await send({ type: "requests:enrich", ids: chunk, light: true });
        if (!r.ok) { S.ageNeed = 0; break; }
        for (const id of chunk) {
          if ((r.created || {})[id]) (S.x[id] || (S.x[id] = {})).created = r.created[id];
          else S.noDate.add(id);
        }
        draw(true);
      }
    } finally { S.ageBusy = false; S.ageNeed = 0; draw(true); }
  }

  // ---------- affichage ----------
  function ageOk(c) {
    if (!c) return false;
    const a = Date.now() - Date.parse(c);
    return { m1: a < 30 * DAY, m6: a < 182 * DAY, y1: a < 365 * DAY, y1p: a >= 365 * DAY, y3p: a >= 3 * 365 * DAY }[S.age];
  }
  const pres = (e) => (e.p != null ? e.p : (S.x[e.id] || {}).pres || 0);
  function view() {
    let a = S.items.map((e, i) => (e.order === undefined ? Object.assign({}, e, { order: i }) : e));
    const q = S.q.trim().toLowerCase();
    if (q) a = a.filter((e) => (e.n || "").toLowerCase().indexOf(q) >= 0 || (e.d || "").toLowerCase().indexOf(q) >= 0);
    if (S.ver) a = a.filter((e) => e.v);
    if (S.age !== "any" && !people()) a = a.filter((e) => ageOk((S.x[e.id] || {}).created));
    const nm = (e) => e.d || e.n || String(e.id);
    // demandes : par date d'envoi ; abonnés / abonnements : dans l'ordre de Roblox (les plus récents d'abord)
    const newest = people() ? (p, q2) => p.order - q2.order : (p, q2) => q2.t - p.t;
    if (S.sort === "old") a.sort((p, q2) => newest(q2, p));
    else if (S.sort === "online") {
      const rk = (e) => { const p = pres(e); return p === 2 ? 0 : p === 1 ? 1 : p === 3 ? 2 : 3; };
      a.sort((p, q2) => rk(p) - rk(q2) || (q2.seen || 0) - (p.seen || 0) || nm(p).localeCompare(nm(q2), RS.locale(), { sensitivity: "base" }));
    } else if (S.sort === "name") a.sort((p, q2) => nm(p).localeCompare(nm(q2), RS.locale(), { sensitivity: "base" }));
    else if (S.sort === "mut") a.sort((p, q2) => q2.mut.length - p.mut.length || q2.t - p.t);
    else a.sort(newest);
    return a;
  }
  function pager(box, page, pages) {
    const mk = (cls, label, dis, to) => el("button", { type: "button", class: cls, disabled: dis, "aria-label": label, title: label, onclick: () => { S.page = to; draw(); ui.grid.scrollIntoView({ block: "nearest" }); } }, svg(ICO.chev));
    box.replaceChildren(mk("prev", t("Page précédente"), page <= 0, page - 1), el("span", {}, t("Page ") + (page + 1) + " / " + pages), mk("next", t("Page suivante"), page >= pages - 1, page + 1));
  }
  function card(e) {
    const x = S.x[e.id] || {};
    const on = pres(e) >= 1;
    const nm = e.gone ? t("Compte supprimé") : e.d || e.n || "ID " + e.id;
    const c = el("div", { class: "card" + (e.gone ? " gone" : "") + (people() ? "" : " hasact") });
    const lines = [];
    if (!people()) {
      const src = srcInfo(e);
      lines.push(el("div", { class: "src", title: src.txt }, src.icon ? el("img", { class: "gi", src: src.icon, alt: "" }) : svg(ICO[src.ico] || ICO.user), el("span", {}, src.txt)));
    }
    if (S.mode === "friends") lines.push(statusLine(e));
    lines.push(line2(e, x));
    c.append(
      el("div", { class: "ban" }, x.head ? el("img", { src: x.head, alt: "", loading: "lazy", decoding: "async" }) : ""),
      !people() && e.t ? el("span", { class: "ago" }, ago(e.t)) : "",
      el("div", { class: "top" },
        el("div", { class: "ph" }, x.head ? el("img", { src: x.head, alt: "", loading: "lazy", decoding: "async" }) : el("i"), el("span", { class: "dot" })),
        el("div", { class: "nm" },
          el("b", { title: nm }, el("span", {}, nm), e.v ? svg('<path d="M12 2.8 14.4 5l3.2-.3.8 3.1 2.8 1.6-1.2 3 1.2 3-2.8 1.6-.8 3.1-3.2-.3L12 21.2 9.6 19l-3.2.3-.8-3.1L2.8 14.6 4 11.6l-1.2-3 2.8-1.6.8-3.1L9.6 5 12 2.8z" fill="currentColor" stroke="none"/><path d="m8.6 12.2 2.4 2.4 4.4-4.8" stroke="#fff" stroke-width="2.2"/>', "vf") : ""),
          el("small", {}, e.n ? "@" + e.n : ""))),
      el("div", { class: "inf" }, ...lines));
    c.append(el("a", { class: "ov", href: "/users/" + e.id + "/profile", "aria-label": t("Ouvrir le profil") + " " + nm }));
    const cell = el("div", { class: "cell" + (on ? " on" : ""), "data-id": e.id }, c);
    if (on) c.classList.add("on");
    if (!people()) {
      if (e.t) cell.append(el("div", { class: "tip" }, t("Demande reçue le ") + fmtDate(e.t).replace(", ", " - ")));
      cell.append(el("div", { class: "act" },
        el("button", { type: "button", class: "no", "data-act": "decline", "data-id": e.id }, t("Ignorer")),
        el("button", { type: "button", class: "ok", "data-act": "accept", "data-id": e.id }, t("Accepter"))));
    }
    return cell;
  }
  function srcInfo(e) {
    const g = e.uni && S.games[e.uni];
    const m = {
      InGame: g && g.n ? { txt: t("Depuis ") + g.n, icon: g.i } : { txt: t("Depuis une expérience") },
      UserProfile: { txt: t("Depuis ton profil") },
      PlayerSearch: { txt: t("Depuis la recherche") },
      FriendRecommendations: { txt: t("Depuis les suggestions") },
      PhoneContactImporter: { txt: t("Depuis les contacts") },
      QrCode: { txt: t("Depuis un QR code") },
    }[e.kind] || { txt: t("Origine inconnue") };
    m.ico = SRC_ICO[e.kind] || "user";
    return m;
  }
  function statusLine(e) {
    const p = pres(e);
    if (p === 2) return el("div", { title: e.loc || "" }, svg(ICO.game), el("span", {}, e.loc || t("En jeu")));
    if (p === 1) return el("div", {}, svg(ICO.user), el("span", {}, t("En ligne")));
    if (p === 3) return el("div", {}, svg(ICO.game), el("span", {}, "Studio"));
    return el("div", {}, svg(ICO.user), el("span", {}, e.seen ? t("Vu ") + ago(e.seen) : t("Hors ligne")));
  }
  function line2(e, x) {
    if (e.mut && e.mut.length) {
      const n = e.mut.length, av = e.mut.slice(0, 3).map((u) => (S.mav || {})[u]).filter(Boolean);
      return el("div", { title: e.mut.join(", ") },
        av.length ? el("span", { class: "mv" }, av.map((u) => el("img", { src: u, alt: "" }))) : svg(ICO.people),
        el("span", {}, n + " " + t(n > 1 ? "amis en commun" : "ami en commun")));
    }
    if (x.created) return el("div", {}, svg(ICO.cal), el("span", {}, t("Inscrit en ") + fmtMonth(x.created)));
    return el("div", {}, svg(ICO.cal), el("span", {}, x.cdone ? "—" : "…"));
  }

  let drawing = false, io = null;
  function draw(keepScroll) {
    if (!root || !S.items) return;
    if (drawing) return;
    drawing = true;
    try {
      const all = view();
      const pages = Math.max(1, Math.ceil(all.length / S.per));
      S.page = Math.min(Math.max(S.page, 0), pages - 1);
      const slice = all.slice(S.page * S.per, S.page * S.per + S.per);
      const total = S.items.length;
      const label = S.mode === "requests" ? t("Demandes") : S.mode === "followers" ? t("Abonnés") : S.mode === "friends" ? t("Amis") : t("Abonnements");
      ui.title.replaceChildren(label + " (" + (all.length === total ? total : all.length + " / " + total) + (S.more || S.rest ? "+" : "") + ")");
      pager(ui.pgTop, S.page, pages); pager(ui.pgBot, S.page, pages);
      ui.pgTop.hidden = ui.pgBot.hidden = pages < 2;
      // confirmation « Tout ignorer »
      ui.cf.hidden = !S.confirm || people();
      if (S.confirm && !people()) {
        ui.cf.replaceChildren(el("span", {}, t("Ignorer les") + " " + total + " " + t("demandes ? Cette action ne peut pas être annulée.")),
          el("button", { class: "b", type: "button", onclick: () => { S.confirm = false; draw(); } }, t("Annuler")),
          el("button", { class: "b red", type: "button", onclick: ignoreAll }, t("Oui, tout ignorer")));
      }
      const hint = S.age !== "any" && S.ageNeed && S.ageDone < S.ageNeed ? t("Lecture des dates d'inscription… ") + S.ageDone + " / " + S.ageNeed
        : S.rest && !S.note ? t("Chargement de la suite…")
        : S.more && !S.note ? t("Seuls les 3 000 plus récents sont chargés.")
        : S.partial && !S.note ? t("Certains noms n'ont pas pu être chargés : actualise pour réessayer.") : "";
      const note = S.note || (hint ? { text: hint, cls: "" } : null);
      ui.note.hidden = !note;
      if (note) { ui.note.textContent = note.text; ui.note.className = "note " + note.cls; }
      ui.all.disabled = !total || S.rest;
      ui.grid.replaceChildren(...(slice.length ? slice.map(card) : [el("div", { class: "empty" }, t(S.priv ? "La liste de ce joueur est privée ou indisponible." : total ? "Aucun résultat." : people() ? "Personne dans cette liste." : "Aucune demande en attente."))]));
      loadExtra(slice.map((e) => e.id));
      // les dates d'inscription ne se chargent que pour les cartes visibles (ou presque) : bien plus rapide
      if (io) io.disconnect();
      if (!io && "IntersectionObserver" in window) io = new IntersectionObserver((ents) => {
        const ids = [];
        for (const en of ents) if (en.isIntersecting) { ids.push(Number(en.target.dataset.id)); io.unobserve(en.target); }
        if (ids.length) fillDates(ids);
      }, { rootMargin: "400px 0px" });
      if (io) for (const c of ui.grid.children) { const id = Number(c.dataset.id); if (id && !(S.x[id] && S.x[id].created)) io.observe(c); }
      else fillDates(slice.map((e) => e.id));
    } finally { drawing = false; }
  }

  // ---------- actions ----------
  async function act(id, what, btn) {
    if (!id || people()) return;
    for (const b of btn.parentElement.querySelectorAll("button")) b.disabled = true;
    const it = (S.items || []).find((e) => e.id === id);
    const r = await send({ type: "requests:act", id, act: what, name: it ? it.d || it.n || "" : "" });
    if (r.ok) {
      S.items = S.items.filter((e) => e.id !== id);
      setNote(what === "accept" ? t("Demande acceptée.") : t("Demande ignorée."), "ok");
    } else setNote(t("Échec : ") + (r.error || "inconnu"), "err");
    draw();
  }
  async function ignoreAll() {
    if (people()) return;
    S.confirm = false;
    ui.all.disabled = true;
    const r = await send({ type: "requests:act", act: "declineAll", count: (S.items || []).length });
    if (r.ok) { S.items = []; setNote(t("Toutes les demandes ont été ignorées."), "ok"); }
    else setNote(t("Échec : ") + (r.error || "inconnu"), "err");
    draw();
  }

  // ---------- installation dans la page ----------
  // quelle liste est affichée : demandes (ta page seulement), abonnés ou abonnements (les tiens, ou ceux d'un autre joueur)
  const onFriends = () => /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/users\/(?:\d+\/)?friends\/?$/i.test(location.pathname);
  function where() {
    const m = /\/users\/(?:(\d+)\/)?friends/i.exec(location.pathname);
    const um = document.querySelector('meta[name="user-data"]'), meId = um ? Number(um.getAttribute("data-userid")) || 0 : 0;
    let uid = Number(m && m[1]) || 0;
    if (uid && uid === meId) uid = 0; // /users/<ton id>/friends = ta propre page (Demandes et Suivi comprises)
    const h = location.hash;
    if (!trk && /#!\/tracked/.test(h) && !uid && !where.seen) trk = true;
    where.seen = true;
    if (trk && !uid) return { mode: "tracked", uid: 0 };
    if (/friend-requests/.test(h)) return uid ? { mode: "friends", uid } : { mode: "requests", uid: 0 };
    if (/#!\/followers/.test(h)) return { mode: "followers", uid };
    if (/#!\/following/.test(h)) return { mode: "followings", uid };
    return { mode: "friends", uid };
  }
  function showSkeleton() {
    if (ui.grid.dataset.sk === S.key) return;
    ui.grid.dataset.sk = S.key;
    ui.skAt = Date.now();
    ui.grid.replaceChildren(...Array.from({ length: 24 }, () => el("div", { class: "sk" })));
    ui.title.textContent = "";
    ui.pgTop.hidden = ui.pgBot.hidden = true;
  }
  function tick() {
    if (!optsReady) return;
    const html = document.documentElement;
    const on = opts.friendRequests !== false && onFriends();
    html.classList.toggle("rs-wide", on);
    if (!on) { html.classList.remove("rs-own"); if (host) host.style.display = "none"; return; }
    const content = document.getElementById("content");
    if (!content) return;
    if (!host) build();
    if (host.parentElement !== content) content.prepend(host);
    const w = where();
    drawTabs(w.mode, w.uid);
    if (w.mode === "tracked") {
      html.classList.add("rs-own"); host.style.display = "";
      ui.main.hidden = true; ui.trk.hidden = false;
      if (window.__rsTrk) window.__rsTrk.mount(ui.trk);
      return;
    }
    ui.main.hidden = false; ui.trk.hidden = true;
    const changed = activate(w.mode + ":" + w.uid, w.mode, w.uid);
    ui.ageBox.hidden = people(); ui.all.hidden = people();
    // jamais de cases grises plus de 6 s : la page de Roblox reprend la place (la nôtre revient si la liste finit par arriver)
    if (!S.items && ui.grid.dataset.sk === S.key && Date.now() - ui.skAt > 6000) S.tries = 3;
    // si la liste ne peut pas être lue (liste privée, Roblox en panne), la page de Roblox reste visible
    if (!S.items && S.tries >= 3) { html.classList.remove("rs-own"); host.style.display = "none"; return; }
    html.classList.add("rs-own"); host.style.display = "";
    if (!S.items) showSkeleton();
    if ((!S.items || S.rest) && !busy.has(S.key) && S.tries < 3 && Date.now() - S.errAt > 20000) load();
    else if (S.items && !drawing && ui.grid && (changed || ui.grid.dataset.sk || !ui.grid.children.length)) { delete ui.grid.dataset.sk; draw(); }
    // une fois la page courante prête, on prépare les autres onglets (prêts quand tu cliques dessus)
    if (!prefetched && S.items && !S.rest && !w.uid) {
      prefetched = true;
      const jobs = [["requests:0", "requests"], ["followers:0", "followers"], ["followings:0", "followings"], ["friends:0", "friends"]].filter(([k]) => k !== S.key);
      (async () => { for (const [key, mode] of jobs) await load(false, { key, mode, uid: 0, firstOnly: mode !== "friends" && mode !== "requests" }); })();
    }
  }
  function start() {
    const st = document.createElement("style");
    st.id = "rsuivi-req-css";
    st.textContent = "html.rs-own #friends-web-app{display:none!important}" +
      "html.rs-wide #content{max-width:none!important;width:auto!important;margin-left:16px!important;margin-right:16px!important}";
    RS.hang(st);
    // la page apparaît dès que le conteneur de Roblox existe, sans attendre son code
    const mo = new MutationObserver(() => { if (document.getElementById("content")) { try { tick(); } catch (e) {} if (host && host.isConnected) mo.disconnect(); } });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    setInterval(() => { try { tick(); } catch (e) { console.warn("[Roblox Suivi] listes", e); } }, 800);
    window.addEventListener("hashchange", () => { try { tick(); } catch (e) {} });
    window.addEventListener("popstate", () => { try { trk = /#!\/tracked/.test(location.hash); tick(); } catch (e) {} });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { try { ensureAges(); } catch (e) {} } });
    try {
      chrome.storage.local.get("opts").then((r) => { opts = r.opts || {}; optsReady = true; tick(); }, () => { optsReady = true; tick(); });
      chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { opts = ch.opts.newValue || {}; tick(); } });
    } catch (e) { optsReady = true; }
  }
  start();
})();
