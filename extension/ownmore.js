// Nos pages : Messages, Échanges, Transactions, Favoris, fiche d'un badge et d'un pass. Lecture seulement : répondre,
// accepter un échange ou acheter restent sur les pages de Roblox. Le cadre vient d'ownpages.js.
// Les messages, échanges et transactions ne sont jamais gardés sur le disque.
(() => {
  "use strict";
  const CSS = `
    .tabs{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 14px;border-bottom:1px solid var(--rs-bd,#3a3d40)}
    .tb{all:unset;cursor:pointer;padding:10px 16px;font-weight:800;font-size:14px;color:var(--rs-mut,#9a9c9e);border-bottom:2px solid transparent;margin-bottom:-1px}
    .tb:hover{color:var(--rs-fg,#f2f4f5)}.tb.on{color:var(--rs-fg,#f2f4f5);border-bottom-color:var(--rs-fg,#f2f4f5)}
    .rows{display:flex;flex-direction:column;gap:8px}
    .r{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);cursor:pointer;width:100%}
    .r:hover{border-color:var(--rs-mut,#9a9c9e)}.r.on{border-color:var(--rs-fg,#f2f4f5)}
    .r>img,.r>i{width:44px;height:44px;border-radius:50%;flex:none;background:var(--rs-hv2,#393b3d)}
    .r .m{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
    .r b{font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .r small{color:var(--rs-mut,#9a9c9e);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .r em{font-style:normal;font-weight:800;flex:none;text-align:right}
    .r.unread b{color:var(--rs-fg,#fff)}.dot{width:9px;height:9px;border-radius:50%;background:#335fff;flex:none}
    .split{display:grid;grid-template-columns:minmax(260px,420px) minmax(0,1fr);gap:16px;align-items:start}
    @media(max-width:1000px){.split{grid-template-columns:1fr}}
    .panel{padding:18px;border-radius:16px;border:1px solid var(--rs-bd,#3a3d40);background:color-mix(in srgb,var(--rs-bg,#16181a) 90%,transparent);position:sticky;top:56px}
    .panel h2{margin:0 0 4px;overflow-wrap:anywhere}
    .body{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.55;margin:14px 0}
    .mut{color:var(--rs-mut,#9a9c9e)}
    .stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin:0 0 14px}
    .st{padding:12px 14px;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40)}
    .st small{display:block;color:var(--rs-mut,#9a9c9e);font-weight:700;font-size:12px}.st b{font-size:20px;font-weight:800}
    .two{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:800px){.two{grid-template-columns:1fr}}
    .one{display:grid;grid-template-columns:minmax(200px,300px) minmax(0,1fr);gap:22px;align-items:start}@media(max-width:800px){.one{grid-template-columns:1fr}}
    .art{aspect-ratio:1;border-radius:18px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);overflow:hidden}.art img{display:block;width:100%;height:100%;object-fit:contain}
    .one h1{font-size:30px;margin:0 0 6px;overflow-wrap:anywhere}
    .price{font-size:26px;font-weight:800;margin:12px 0}
    .buy{background:#335fff;border-color:transparent;color:#fff}.buy:hover{background:#4a72ff}
  `;
  const style = (el) => el("style", {}, CSS);
  const day = (v, time) => (v ? new Date(v).toLocaleString(RS.locale(), Object.assign({ day: "numeric", month: "short", year: "numeric" }, time ? { hour: "2-digit", minute: "2-digit" } : {})) : "");
  // texte d'un message de Roblox : on n'en garde que le texte, jamais le HTML
  const plain = (v) => new DOMParser().parseFromString(String(v || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n"), "text/html").body.textContent || "";
  const badge = (k, size) => window.RSBadges.one(k, size);

  function tabs(el, list, current, pick) {
    return el("div", { class: "tabs" }, list.map(([k, label]) => el("button", { type: "button", class: "tb" + (k === current ? " on" : ""), onclick: () => pick(k) }, label)));
  }
  const avatarImg = (ctx, u) => (ctx.okImg(u) ? ctx.el("img", { src: u, alt: "", loading: "lazy" }) : ctx.el("i"));
  const moreButton = (ctx, onclick) => ctx.el("button", { class: "b", type: "button", onclick }, t("Voir plus"));
  const failed = (ctx, text, r, retry) => ctx.empty(text + ctx.why(r), retry);

  // ---------- Messages ----------
  function messages(ctx) {
    const { el, body, send, done, orig } = ctx;
    let tab = "Inbox", page = 0, token = 0;
    const top = el("div"), rows = el("div", { class: "rows" }), foot = el("div"), panel = el("div", { class: "panel" });
    body.replaceChildren(style(el), el("div", { class: "hd" }, el("h1", {}, t("Messages"))), top, el("div", { class: "split" }, el("div", {}, rows, foot), panel));
    const empty = () => panel.replaceChildren(el("div", { class: "mut" }, t("Choisis un message à gauche.")));
    function open(m, row) {
      for (const x of rows.children) x.classList.remove("on");
      row.classList.add("on");
      const who = tab === "Sent" ? m.to : m.from;
      panel.replaceChildren(el("h2", {}, m.subject || t("(sans objet)")),
        el("div", { class: "mut" }, (tab === "Sent" ? t("À") : t("De")) + " ", el("a", { href: "/users/" + who.id + "/profile" }, who.n), who.v ? badge("verified") : false, who.id === 1 ? badge("admin") : false, " · " + day(m.created, true)),
        el("div", { class: "body" }, plain(m.body)),
        el("button", { class: "b", type: "button", onclick: async (e) => {
          const b = e.currentTarget, undo = tab === "Archive";
          b.disabled = true;
          const r = await send({ type: "act:archive", id: m.id, undo });
          if (!r.ok) { b.disabled = false; b.textContent = r.error || t("Roblox a refusé ce changement."); return; }
          row.remove(); empty();
        } }, tab === "Archive" ? t("Désarchiver") : t("Archiver")));
      if (!m.read && tab === "Inbox") { m.read = true; row.classList.remove("unread"); const d = row.querySelector(".dot"); if (d) d.remove(); send({ type: "page:msgread", id: m.id }); }
    }
    function row(m) {
      const who = tab === "Sent" ? m.to : m.from, unread = tab === "Inbox" && !m.read;
      const b = el("button", { type: "button", class: "r" + (unread ? " unread" : "") }, avatarImg(ctx, who.i),
        el("span", { class: "m" }, el("b", {}, m.subject || t("(sans objet)")), el("small", {}, who.n, who.v ? badge("verified") : false, who.id === 1 ? badge("admin") : false, " · " + day(m.created)), el("small", {}, plain(m.body).slice(0, 90))),
        unread ? el("span", { class: "dot" }) : false);
      b.addEventListener("click", () => open(m, b));
      return b;
    }
    async function load(fresh) {
      const mine = fresh ? ++token : token;
      if (fresh) { page = 0; rows.replaceChildren(); empty(); }
      foot.replaceChildren(el("div", { class: "mut" }, t("Chargement…")));
      const r = await send({ type: "page:msgs", tab, page });
      if (mine !== token) return;
      done();
      if (!r.ok) { foot.replaceChildren(failed(ctx, t("Les messages n'ont pas pu être chargés."), r, () => load(fresh))); return; }
      rows.append(...r.items.map(row));
      page++;
      foot.replaceChildren(!rows.childElementCount ? el("div", { class: "mut" }, t("Aucun message.")) : page < r.pages ? moreButton(ctx, () => load(false)) : "");
    }
    function pick(k) { tab = k; top.replaceChildren(tabs(el, [["Inbox", t("Reçus")], ["Sent", t("Envoyés")], ["Archive", t("Archivés")]], tab, pick)); load(true); }
    pick("Inbox");
  }

  // ---------- Échanges ----------
  const TRADE_STATUS = { Open: "En attente", Pending: "En attente", Completed: "Terminé", Expired: "Expiré", Declined: "Refusé", RejectedDueToError: "Refusé", Countered: "Contre-proposé", Processing: "En cours" };
  function trades(ctx) {
    const { el, body, send, done, orig, num, slug, card } = ctx;
    let tab = "inbound", cursor = "", token = 0;
    const top = el("div"), rows = el("div", { class: "rows" }), foot = el("div"), panel = el("div", { class: "panel" });
    body.replaceChildren(style(el), el("div", { class: "hd" }, el("h1", {}, t("Échanges")), el("span", { class: "sp" })), top,
      el("div", { class: "split" }, el("div", {}, rows, foot), panel));
    const empty = () => panel.replaceChildren(el("div", { class: "mut" }, t("Choisis un échange à gauche.")));
    // deux clics : le premier demande confirmation ; « isTrusted » : seul un vrai clic de ta part compte
    function tradeActions(x, row, partner) {
      if (!/^(Open|Pending)$/.test(x.status) || (tab !== "inbound" && tab !== "outbound")) return false;
      const err = el("small", { style: "color:#ff8a84;font-weight:700", role: "status" });
      const act = (action, label, cls) => {
        let armed = 0;
        const b = el("button", { type: "button", class: cls }, label);
        b.addEventListener("click", async (e) => {
          if (!e.isTrusted) return;
          if (!armed) { b.textContent = t("Confirmer ?"); armed = setTimeout(() => { armed = 0; b.textContent = label; }, 5000); return; }
          clearTimeout(armed); armed = 0; b.disabled = true; b.textContent = t("Envoi…");
          const r = await send({ type: "act:trade", id: x.id, action });
          if (!r.ok) { b.disabled = false; b.textContent = label; err.textContent = r.error || t("Roblox a refusé ce changement."); return; }
          row.remove(); panel.replaceChildren(el("div", { class: "mut" }, action === "accept" ? t("Échange accepté ✓") : t("Échange refusé ✓")));
        });
        return b;
      };
      return el("div", { style: "display:flex;gap:8px;flex-wrap:wrap;align-items:center" },
        tab === "inbound" && partner ? el("a", { class: "b", href: "/users/" + partner + "/trade?counter=" + x.id }, t("Contre-proposer")) : false,
        tab === "inbound" ? act("accept", t("Accepter l'échange"), "b buy") : false,
        act("decline", tab === "inbound" ? t("Refuser") : t("Annuler l'échange"), "b"), err);
    }
    async function open(x, row) {
      for (const y of rows.children) y.classList.remove("on");
      row.classList.add("on");
      panel.replaceChildren(el("div", { class: "mut" }, t("Chargement…")));
      const r = await send({ type: "page:trade", id: x.id });
      if (!row.classList.contains("on")) return;
      if (!r.ok) { panel.replaceChildren(failed(ctx, t("Cet échange n'a pas pu être chargé."), r, () => open(x, row))); return; }
      const side = (o) => el("div", {}, el("h2", {}, o.mine ? t("Tu donnes") : t("Tu reçois")),
        el("div", { class: "mut" }, window.RSIcons.robux(t("Valeur") + " : R$ " + num(o.value) + (o.robux ? " + " + num(o.robux) + " Robux" : ""))),
        el("div", { class: "grid" }, o.items.map((i) => card(i.id ? "/catalog/" + i.id + "/" + slug(i.n) : "#", i.i, i.n, i.rap ? window.RSIcons.robux("RAP R$ " + num(i.rap)) : "", { limited: true }))));
      const give = r.offers.find((o) => o.mine) || r.offers[0], get = r.offers.find((o) => o !== give);
      panel.replaceChildren(el("h2", {}, x.n, x.v ? badge("verified") : false),
        el("div", { class: "mut" }, (TRADE_STATUS[x.status] ? t(TRADE_STATUS[x.status]) : x.status) + " · " + day(x.created, true)),
        el("div", { class: "two" }, give ? side(give) : false, get ? side(get) : false),
        tradeActions(x, row, r.partner));
    }
    function row(x) {
      const b = el("button", { type: "button", class: "r" }, avatarImg(ctx, x.i),
        el("span", { class: "m" }, el("b", {}, x.n, x.v ? badge("verified") : false), el("small", {}, (TRADE_STATUS[x.status] ? t(TRADE_STATUS[x.status]) : x.status) + " · " + day(x.created))));
      b.addEventListener("click", () => open(x, b));
      return b;
    }
    async function load(fresh) {
      const mine = fresh ? ++token : token;
      if (fresh) { cursor = ""; rows.replaceChildren(); empty(); }
      foot.replaceChildren(el("div", { class: "mut" }, t("Chargement…")));
      const r = await send({ type: "page:trades", tab, cursor });
      if (mine !== token) return;
      done();
      if (!r.ok) { foot.replaceChildren(failed(ctx, t("Les échanges n'ont pas pu être chargés."), r, () => load(fresh))); return; }
      rows.append(...r.items.map(row));
      cursor = r.next;
      foot.replaceChildren(!rows.childElementCount ? el("div", { class: "mut" }, t("Aucun échange.")) : cursor ? moreButton(ctx, () => load(false)) : "");
    }
    function pick(k) { tab = k; top.replaceChildren(tabs(el, [["inbound", t("Reçus")], ["outbound", t("Envoyés")], ["completed", t("Terminés")], ["inactive", t("Inactifs")]], tab, pick)); load(true); }
    pick("inbound");
  }

  // ---------- Transactions ----------
  function transactions(ctx) {
    const { el, body, send, done, num, slug } = ctx;
    let tab = "Purchase", span = "Month", cursor = "", token = 0, tokenSum = 0;
    const sums = el("div", { class: "stats" }), top = el("div"), rows = el("div", { class: "rows" }), foot = el("div");
    const pickSpan = el("select", { "aria-label": t("Période") }, [["Day", t("24 heures")], ["Week", t("7 jours")], ["Month", t("30 jours")], ["Year", t("1 an")]].map(([v, l]) => el("option", { value: v, selected: v === span }, l)));
    body.replaceChildren(style(el), el("div", { class: "hd" }, el("h1", {}, t("Transactions")), el("span", { class: "sp" }), pickSpan, el("a", { class: "b", href: "/upgrades/robux" }, t("Acheter des Robux"))), sums, top, rows, foot);
    async function summary() {
      const mine = ++tokenSum;
      const r = await send({ type: "page:txsum", span });
      if (mine !== tokenSum || !r.ok) return;
      const box = (label, v) => el("div", { class: "st" }, el("small", {}, label), el("b", {}, window.RSIcons.robux(num(v) + " R$")));
      sums.replaceChildren(box(t("Ventes"), r.sales), box(t("Achats"), r.purchases), box(t("Paiements de communauté"), r.group), box(t("Robux achetés"), r.bought), box(t("Commissions"), r.affiliate), box(t("Allocations"), r.stipend));
    }
    const link = (x) => (x.itemType === "Asset" || x.itemType === "Bundle" ? (x.itemType === "Bundle" ? "/bundles/" : "/catalog/") + x.itemId + "/" + slug(x.name) : x.itemType === "GamePass" ? "/game-pass/" + x.itemId : x.itemType === "Place" ? "/games/" + x.itemId : "");
    function row(x) {
      const href = x.itemId ? link(x) : "";
      const who = x.agentId ? el("a", { href: (x.agentType === "Group" ? "/communities/" : "/users/") + x.agentId + (x.agentType === "Group" ? "/x" : "/profile") }, x.agent) : x.agent;
      return el("div", { class: "r" }, avatarImg(ctx, x.i),
        el("span", { class: "m" }, el("b", {}, href ? el("a", { href }, x.name || t("Robux")) : x.name || t("Robux")), el("small", {}, who, x.place ? " · " + x.place : "", " · " + day(x.created, true), x.pending ? " · " + t("En attente") : "")),
        el("em", {}, window.RSIcons.robux((x.amount > 0 ? "+" : "") + num(x.amount) + " R$")));
    }
    async function load(fresh) {
      const mine = fresh ? ++token : token;
      if (fresh) { cursor = ""; rows.replaceChildren(); }
      foot.replaceChildren(el("div", { class: "mut" }, t("Chargement…")));
      const r = await send({ type: "page:tx", tab, cursor });
      if (mine !== token) return;
      done();
      if (!r.ok) { foot.replaceChildren(failed(ctx, t("Les transactions n'ont pas pu être chargées."), r, () => load(fresh))); return; }
      rows.append(...r.items.map(row));
      cursor = r.next;
      foot.replaceChildren(!rows.childElementCount ? el("div", { class: "mut" }, t("Aucune transaction.")) : cursor ? moreButton(ctx, () => load(false)) : "");
    }
    function pick(k) { tab = k; top.replaceChildren(tabs(el, [["Purchase", t("Achats")], ["Sale", t("Ventes")], ["CurrencyPurchase", t("Robux achetés")], ["GroupPayout", t("Paiements de communauté")], ["TradeRobux", t("Échanges")], ["PremiumStipend", t("Allocations")]], tab, pick)); load(true); }
    pickSpan.addEventListener("change", () => { span = pickSpan.value; summary(); });
    pick("Purchase");
    summary();
  }

  // ---------- Favoris (jeux) ----------
  function favorites(ctx, userId) {
    const { el, body, send, done, num, slug, card, orig } = ctx;
    let cursor = "";
    const grid = el("div", { class: "grid" }), foot = el("div");
    body.replaceChildren(style(el), el("div", { class: "hd" }, el("h1", {}, t("Jeux favoris")), el("span", { class: "sp" }),
      el("a", { class: "b", href: "/users/" + userId + "/profile" }, t("Voir le profil")), el("a", { class: "b", href: orig }, t("Autres favoris sur Roblox"))), grid, foot);
    async function load() {
      foot.replaceChildren(el("div", { class: "mut" }, t("Chargement…")));
      const r = await send({ type: "page:favgames", uid: userId, cursor });
      done();
      if (!r.ok) { foot.replaceChildren(failed(ctx, t("Les favoris n'ont pas pu être chargés."), r, load)); return; }
      cursor = r.next;
      grid.append(...r.items.map((g) => card("/games/" + g.p + "/" + slug(g.n), g.i, g.n, num(g.visits) + " " + t("visites"))));
      foot.replaceChildren(!grid.childElementCount ? el("div", { class: "mut" }, t("Aucun jeu favori visible.")) : cursor ? moreButton(ctx, load) : "");
    }
    load();
  }

  // ---------- recherche de jeux ----------
  function games(ctx, keyword) {
    const { el, body, send, done, num, slug, card } = ctx;
    let cursor = "", session = "", term = keyword, token = 0;
    const seen = new Set();
    const input = el("input", { class: "q", type: "search", placeholder: t("Rechercher un jeu"), value: keyword, maxlength: 50 });
    const grid = el("div", { class: "grid" }), foot = el("div");
    const others = el("span", { style: "display:contents" });
    const go = () => { const v = input.value.trim(); if (v) location.assign("/discover/?Keyword=" + encodeURIComponent(v)); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    body.replaceChildren(style(el), el("div", { class: "hd" }, el("h1", {}, t("Jeux")), input, el("button", { class: "b", type: "button", onclick: go }, t("Rechercher")), el("span", { class: "sp" }), others), grid, foot);
    others.append(el("a", { class: "b", href: "/search/users?keyword=" + encodeURIComponent(term) }, t("Dans les joueurs")), el("a", { class: "b", href: "/catalog?Keyword=" + encodeURIComponent(term) }, "Marketplace"),
      el("a", { class: "b", href: "/search/communities?keyword=" + encodeURIComponent(term) }, t("Dans les communautés")));
    async function load() {
      const mine = ++token;
      foot.replaceChildren(el("div", { class: "mut" }, t("Chargement…")));
      const r = await send({ type: "page:gamesearch", keyword: term, cursor, session });
      if (mine !== token) return;
      done();
      if (!r.ok) { foot.replaceChildren(failed(ctx, t("La recherche n'a pas pu être faite."), r, load)); return; }
      cursor = r.next; session = r.session || session;
      for (const g of r.items) {
        if (seen.has(g.u)) continue;
        seen.add(g.u);
        const votes = g.up + g.down;
        grid.append(card("/games/" + g.p + "/" + slug(g.n), g.i, g.n, (votes ? "👍 " + Math.round((100 * g.up) / votes) + " %  " : "") + "👤 " + num(g.pc), { tag: g.ad ? t("Pub") : "", badges: g.verified ? badge("verified") : false }));
      }
      foot.replaceChildren(!grid.childElementCount ? el("div", { class: "mut" }, t("Aucun jeu trouvé.")) : cursor ? moreButton(ctx, load) : "");
    }
    load();
  }

  // ---------- fiche d'un badge ou d'un pass ----------
  function sheet(ctx, type, id) {
    const { el, body, send, done, num, slug, okImg, orig, recall, remember } = ctx;
    const box = el("div"), key = type + ":" + id;
    body.replaceChildren(style(el), box);
    const stat = (label, v) => el("div", { class: "st" }, el("small", {}, label), el("b", {}, v));
    function paint(x) {
      document.title = x.n + " - Roblox";
      const art = el("div", { class: "art" }, okImg(x.i) ? el("img", { src: x.i, alt: "" }) : false);
      const game = x.gameId ? el("a", { class: "b", href: "/games/" + x.gameId + "/" + slug(x.game || "x") }, x.game || t("Voir le jeu")) : false;
      const right = type === "badge"
        ? [el("h1", {}, x.n), el("div", { class: "body" }, x.desc || t("Pas encore de description.")),
            el("div", { class: "stats" }, stat(t("Rareté"), x.rate != null ? (Math.round(x.rate * 1000) / 10) + " %" : "—"), stat(t("Obtenu au total"), num(x.total)), stat(t("Obtenu hier"), num(x.yesterday)), stat(t("Créé le"), day(x.created))),
            el("div", { class: "price" }, x.owned ? t("Tu l'as") + (x.awarded ? " · " + day(x.awarded) : "") + " ✓" : t("Tu ne l'as pas encore")), game]
        : [el("h1", {}, x.n), el("div", { class: "mut" }, x.creatorId ? [t("Par") + " ", el("a", { href: (x.creatorGroup ? "/communities/" : "/users/") + x.creatorId + (x.creatorGroup ? "/x" : "/profile") }, x.creator), x.verified ? badge("verified") : false] : ""),
            el("div", { class: "price" }, x.owned ? t("Tu l'as") + " ✓" : x.sale ? (x.price > 0 ? window.RSIcons.robux("R$ " + num(x.price)) : t("Gratuit")) : t("Hors vente")),
            x.owned || !x.sale ? false : window.RSShop.buy(ctx, { kind: "pass", id, price: x.price > 0 ? x.price : 0, done: () => { x.owned = true; setTimeout(() => paint(x), 1500); } }),
            el("div", { class: "body" }, x.desc || t("Pas encore de description.")), game];
      box.replaceChildren(el("div", { class: "one" }, art, el("div", {}, right)));
    }
    async function load() {
      const old = recall(key);
      if (old) { done(); paint(old); }
      const r = await send({ type: type === "badge" ? "page:badge" : "page:pass", id });
      done();
      if (!r.ok) { if (!old) box.replaceChildren(failed(ctx, t("Cette page n'a pas pu être chargée."), r, load)); return; }
      remember(key, r);
      paint(r);
    }
    load();
  }

  // ---------- proposer un échange ----------
  async function tradesend(ctx, partner) {
    const { el, body, send, done, num, okImg } = ctx;
    const robux = (s) => window.RSIcons.robux(s);
    const counter = Number(new URLSearchParams(location.search).get("counter")) || 0;
    const box = el("div");
    body.replaceChildren(style(el), box);
    box.replaceChildren(el("div", { class: "mut" }, t("Chargement…")));
    const r = await send({ type: "act:trade-load", id: partner });
    done();
    if (!r.ok) { box.replaceChildren(failed(ctx, t("L'échange n'a pas pu être préparé."), r, () => tradesend(ctx, partner))); return; }
    document.title = t("Échange avec") + " " + r.name + " - Roblox";
    const give = new Set(), get = new Set();
    const total = el("div", { class: "mut" }), err = el("div", { style: "color:#ff8a84;font-weight:700", role: "status" });
    const giveR = el("input", { type: "number", min: 0, value: 0, "aria-label": t("Robux que tu ajoutes") }), getR = el("input", { type: "number", min: 0, value: 0, "aria-label": t("Robux demandés") });
    const sum = (items, set) => items.filter((x) => set.has(x.inst)).reduce((s, x) => s + x.rap, 0);
    const paint = () => total.replaceChildren(robux(t("Tu donnes") + " : R$ " + num(sum(r.mine, give)) + " (" + give.size + "/4) · " + t("Tu reçois") + " : R$ " + num(sum(r.theirs, get)) + " (" + get.size + "/4)"));
    function side(title, items, set, extra) {
      const grid = el("div", { style: "display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;max-height:420px;overflow:auto;padding:2px" });
      const draw = (word) => grid.replaceChildren(...items.filter((x) => !word || x.n.toLowerCase().includes(word)).map((x) => {
        const b = el("button", { type: "button", class: "b", title: x.n, disabled: x.hold, "aria-pressed": set.has(x.inst) ? "true" : "false", style: "display:flex;flex-direction:column;align-items:center;gap:4px;border-radius:14px;padding:8px;" + (set.has(x.inst) ? "outline:2px solid #3fbf6b" : "") },
          okImg(x.i) ? el("img", { src: x.i, alt: "", loading: "lazy", style: "width:100%;aspect-ratio:1;border-radius:10px" }) : false,
          el("span", { style: "font-size:12px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" }, x.n),
          el("small", {}, robux("R$ " + num(x.rap)), x.serial ? " #" + x.serial : "", x.hold ? " · " + t("bloqué") : ""));
        b.addEventListener("click", () => {
          if (set.has(x.inst)) set.delete(x.inst); else if (set.size < 4) set.add(x.inst); else return;
          draw(word); paint();
        });
        return b;
      }));
      const find = el("input", { type: "search", placeholder: t("Filtrer par nom"), "aria-label": t("Filtrer par nom"), oninput: (e) => draw(e.target.value.trim().toLowerCase()) });
      draw("");
      return el("div", { style: "display:flex;flex-direction:column;gap:8px;min-width:0" }, el("h2", {}, title), find, items.length ? grid : el("div", { class: "mut" }, t("Aucun objet échangeable.")), extra);
    }
    let armed = 0;
    const go = el("button", { type: "button", class: "b buy" }, counter ? t("Envoyer la contre-proposition") : t("Envoyer l'échange"));
    const label = go.textContent;
    go.addEventListener("click", async (e) => {
      if (!e.isTrusted) return;
      err.textContent = "";
      if (!give.size || !get.size) { err.textContent = t("Choisis de 1 à 4 objets de chaque côté."); return; }
      if (!armed) { go.textContent = t("Confirmer l'envoi ?"); armed = setTimeout(() => { armed = 0; go.textContent = label; }, 5000); return; }
      clearTimeout(armed); armed = 0; go.disabled = true; go.textContent = t("Envoi…");
      const s = await send({ type: "act:trade-send", id: partner, give: [...give], get: [...get], giveRobux: Number(giveR.value) || 0, getRobux: Number(getR.value) || 0, counter });
      if (s.ok) { go.textContent = t("Échange envoyé ✓"); return; }
      go.disabled = false; go.textContent = label; err.textContent = s.error || t("Roblox a refusé ce changement.");
    });
    // changer quelque chose après le premier clic annule la confirmation
    const disarm = () => { if (armed) { clearTimeout(armed); armed = 0; go.textContent = label; } };
    box.addEventListener("click", (e) => { if (!e.composedPath().includes(go)) disarm(); });
    box.addEventListener("input", disarm);
    const money = (input, text) => el("label", { class: "mut", style: "display:flex;gap:8px;align-items:center" }, text, input);
    box.replaceChildren(
      el("div", { class: "hd" }, el("h1", {}, t("Échange avec") + " " + r.name), el("span", { class: "sp" }), el("a", { class: "b", href: "/trades" }, t("Échanges"))),
      r.can ? "" : el("div", { class: "mut" }, t("Roblox n'autorise pas l'échange avec ce joueur.") + " (" + r.why + ")"),
      el("div", { class: "two" }, side(t("Tu donnes"), r.mine, give, money(giveR, t("Robux que tu ajoutes"))), side(t("Tu reçois"), r.theirs, get, money(getR, t("Robux demandés")))),
      total, el("div", { style: "display:flex;gap:12px;align-items:center;flex-wrap:wrap" }, go, err));
    paint();
  }

  window.RSOwnMore = { tradesend, messages, trades, transactions, favorites, games, badge: (ctx, id) => sheet(ctx, "badge", id), pass: (ctx, id) => sheet(ctx, "pass", id) };
})();
