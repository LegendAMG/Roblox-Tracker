// Nos pages : fiche d'un objet ou d'un pack, page d'une communauté, recherche de joueurs et de communautés.
// Acheter, rejoindre une communauté et son forum restent sur les pages de Roblox. Le cadre vient d'ownpages.js.
(() => {
  "use strict";
  const CSS = `
    .it{display:grid;grid-template-columns:minmax(260px,420px) minmax(0,1fr);gap:22px;align-items:start}
    @media(max-width:900px){.it{grid-template-columns:1fr}}
    .big{position:relative;aspect-ratio:1;border-radius:18px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);overflow:hidden}
    .big img{display:block;width:100%;height:100%;object-fit:contain}
    .big .b{position:absolute;left:10px;bottom:10px;background:rgba(0,0,0,.7);color:#fff}
    .big .wait{position:absolute;left:10px;top:10px;padding:4px 10px;border-radius:12px;background:rgba(0,0,0,.7);color:#fff;font-weight:700}
    .it h1{font-size:30px;margin:0 0 6px;overflow-wrap:anywhere}
    .by{color:var(--rs-mut,#9a9c9e);font-size:14px}.by a{color:var(--rs-fg,#f2f4f5);font-weight:800}.by a:hover{text-decoration:underline}
    .price{font-size:26px;font-weight:800;margin:14px 0 4px}
    .tags{display:flex;gap:8px;flex-wrap:wrap}.tag{padding:3px 9px;border-radius:8px;background:var(--rs-hv2,#393b3d);font-size:11px;font-weight:800}
    .acts{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0 6px}
    .buy{background:#335fff;border-color:transparent;color:#fff}.buy:hover{background:#4a72ff}
    .note{min-height:18px;color:var(--rs-mut,#9a9c9e);font-weight:700}.note.err{color:#ffb4ae}
    .txt{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.55}
    .info{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:6px 18px;margin:0}.info dt{color:var(--rs-mut,#9a9c9e)}.info dd{margin:0;font-weight:700}
    .gh{display:flex;gap:18px;align-items:center;flex-wrap:wrap;margin:0 0 16px}
    .gh>img{width:120px;height:120px;border-radius:20px;background:var(--rs-hv2,#393b3d)}
    .gh h1{font-size:30px;margin:0 0 4px;overflow-wrap:anywhere}
    .gh>div{flex:1 1 260px;min-width:0}
    .gs{display:flex;gap:18px;align-items:flex-start}.gs>.gm{flex:1 1 0;min-width:0}
    .gl{flex:none;width:240px;position:sticky;top:56px;max-height:calc(100vh - 70px);overflow:auto;scrollbar-width:thin;display:flex;flex-direction:column;gap:4px}
    .gl input{flex:none;margin:0 0 6px}
    .gl h3{margin:0 0 6px;font-size:19px;font-weight:800}.gl h4{margin:10px 8px 2px;font-size:12px;font-weight:800;color:var(--rs-mut,#9a9c9e)}
    .gl a span{display:flex;flex-direction:column;min-width:0}.gl a span b{font-size:13px;font-weight:800;overflow:hidden;text-overflow:ellipsis}.gl a span small{font-size:11px;font-weight:600;color:var(--rs-mut,#9a9c9e);overflow:hidden;text-overflow:ellipsis}
    .gl button.b{flex:none;justify-content:center;margin:0;padding:0 16px;min-height:38px;border-radius:10px;font-weight:800;font-size:12.5px;background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40)}
    .gl a.b{justify-content:center;margin:10px 0 2px;padding:0 16px;min-height:38px;border-radius:10px;font-weight:800;font-size:12.5px;background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40)}
    .tags{margin:8px 0 0}
    .nums{display:flex;flex-wrap:wrap;gap:28px;margin:10px 0 0}.nums small{display:block;color:var(--rs-mut,#9a9c9e);font-size:12px;font-weight:700}.nums b{font-size:17px;font-weight:800}
    .gh>.more-menu{flex:none;position:relative;align-self:flex-start}.dots{font-size:18px;min-width:44px;justify-content:center}
    .pop{position:absolute;right:0;top:calc(100% + 4px);z-index:20;min-width:230px;padding:6px;background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40);border-radius:12px;box-shadow:0 12px 28px rgba(0,0,0,.5)}
    .pop[hidden]{display:none}.pop a,.pop button{all:unset;box-sizing:border-box;display:block;width:100%;cursor:pointer;padding:9px 12px;border-radius:8px;font-weight:700;font-size:12.5px;color:var(--rs-fg,#f2f4f5)}
    .pop a:hover,.pop button:hover,.pop a:focus-visible,.pop button:focus-visible{background:var(--rs-hv2,#393b3d)}.pop button.ask{background:#e0443e;color:#fff}
    .bio{margin:0 0 4px;max-width:760px}.bio.cut{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
    .lnk{all:unset;cursor:pointer;font-weight:800;font-size:13px;margin:0 0 12px;color:var(--rs-fg,#f2f4f5);text-decoration:underline}
    .gtabs{display:flex;gap:4px;margin:10px 0 16px;border-bottom:1px solid var(--rs-bd,#3a3d40)}
    .gt{all:unset;cursor:pointer;padding:10px 18px;font-weight:800;font-size:14px;color:var(--rs-mut,#9a9c9e);border-bottom:2px solid transparent;margin-bottom:-1px}
    .gt:hover{color:var(--rs-fg,#f2f4f5)}.gt.on{color:var(--rs-fg,#f2f4f5);border-bottom-color:var(--rs-fg,#f2f4f5)}
    .pay{display:flex;flex-direction:column;gap:6px}
    .pay a,.pay .row{display:flex;align-items:center;gap:12px;padding:8px 12px;border-radius:12px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40)}
    .pay .row span{flex:1;min-width:0;display:flex;flex-direction:column}.pay a:hover,.pay .row:hover{border-color:var(--rs-mut,#9a9c9e)}.pay img,.pay i{width:40px;height:40px;border-radius:50%;flex:none;background:var(--rs-hv2,#393b3d)}
    .pay span{flex:1;min-width:0;display:flex;flex-direction:column}.pay b{font-weight:800}.pay small{color:var(--rs-mut,#9a9c9e);font-size:12px}.pay em{font-style:normal;font-weight:800}
    .gl a{display:flex;flex:none;gap:10px;align-items:center;padding:6px 8px;border-radius:10px;font-weight:700}
    .gl a:hover{background:var(--rs-hv,#2a2c2e)}.gl a.on{background:var(--rs-hv2,#393b3d)}
    .gl a img,.gl a i{width:34px;height:34px;border-radius:8px;flex:none;background:var(--rs-hv2,#393b3d)}
    .gl a span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    @media(max-width:900px){.gs{flex-direction:column}.gl{position:static;width:100%;max-height:220px}}
  `;
  const style = (el) => el("style", {}, CSS);
  const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M" : n >= 1000 ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "K" : String(n));
  const day = (v) => (v ? new Date(v).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" }) : "");

  // ---------- fiche d'un objet ----------
  function item(ctx, id, bundle) {
    const shopStyle = window.RSShop.style(ctx.el), extra = ctx.el("div"), cart = window.RSShop.cartButton(ctx);
    let extraFor = "";
    // sous la fiche : contenu du pack, prix et revendeurs, recommandations (chargés à part, la fiche n'attend pas)
    async function extras(x) {
      const { el, send, num, slug, okImg, card } = ctx;
      const key = [id, x.cid, x.assetType].join("|");
      if (extraFor === key) return;
      extraFor = key;
      const parts = el("div"), market = el("div"), recs = el("div");
      extra.replaceChildren(parts, market, recs);
      if (x.parts && x.parts.length) parts.replaceChildren(el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Contenu du pack"))),
        el("div", { class: "grid" }, x.parts.map((p) => card("/catalog/" + p.id + "/" + slug(p.n), p.i, p.n, "")))));
      if (x.limited && x.cid) send({ type: "page:resale", cid: x.cid }).then((r) => {
        if (!r.ok || extraFor !== key) return;
        const stat = (label, v) => el("div", {}, el("small", {}, label), el("b", {}, v));
        market.replaceChildren(el("div", { class: "sec" }, window.RSShop.chart(ctx, r),
          el("div", { class: "nums" }, stat(t("Quantité vendue"), r.sold ? num(r.sold) : "—"), stat(t("Prix d'origine"), r.original != null ? window.RSIcons.robux("R$ " + num(r.original)) : t("Indisponible")), stat(t("Prix moyen"), r.average ? window.RSIcons.robux("R$ " + num(r.average)) : "—"))),
          el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Revendeurs"))),
            r.sellers.length ? el("div", { class: "pay" }, r.sellers.map((s) => el("div", { class: "row" }, el("span", {}, el("a", { href: (s.group ? "/communities/" + s.id + "/x" : "/users/" + s.id + "/profile") }, el("b", {}, s.n, s.verified ? window.RSBadges.one("verified") : false)), el("small", {}, s.serial ? "#" + num(s.serial) : "")), window.RSShop.buy(ctx, { kind: bundle ? "bundle" : "asset", id, price: s.price, resale: true, instance: s.instance, cls: "b" }))))
              : el("small", {}, t("Aucun revendeur visible pour le moment."))));
      });
      if (x.assetType) send({ type: "page:recs", id, assetType: x.assetType }).then((r) => {
        if (!r.ok || extraFor !== key || !r.items.length) return;
        recs.replaceChildren(el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Recommandations"))),
          el("div", { class: "grid" }, r.items.map((p) => card("/catalog/" + p.id + "/" + slug(p.n), p.i, p.n, p.creator ? [p.creator, p.verified ? window.RSBadges.one("verified") : false] : "", { price: p.price === 0 ? t("Gratuit") : p.price > 0 ? window.RSIcons.robux("R$ " + num(p.price)) : t("Hors vente") })))));
      });
    }
    const { body, send, el, okImg, empty, why, recall, remember, done, num, slug, orig } = ctx;
    const box = el("div"), key = (bundle ? "bundle:" : "item:") + id;
    body.replaceChildren(style(el), shopStyle, el("div", { class: "hd" }, el("span", { class: "sp" }), cart), box, extra);
    let data = null, onMe = "", showMe = false, waiting = false, note = null, busy = false;
    const say = (text, err) => { if (note) { note.textContent = text || ""; note.className = "note" + (err ? " err" : ""); } };
    async function toggleMe() {
      if (showMe) { showMe = false; return paint(); }
      if (!onMe) {
        waiting = true; paint();
        const r = await send({ type: "tryon:get", kind: bundle ? "Bundle" : "Asset", id });
        waiting = false;
        if (!r.ok || !r.img) { paint(); return say(t("Pas d'aperçu pour cet objet."), true); }
        onMe = r.img;
      }
      showMe = true; paint();
    }
    async function wear(btn) {
      if (busy) return;
      busy = true; btn.disabled = true; say(t("Changement en cours…"));
      const r = await send({ type: "av:wear", id, bundle });
      busy = false; btn.disabled = false;
      say(r.ok ? t("Porté ✓") : r.error || t("Roblox a refusé ce changement."), !r.ok);
    }
    async function favorite() {
      if (busy) return;
      busy = true;
      const on = !data.fav;
      const r = await send({ type: "page:fav", id, bundle, on });
      busy = false;
      if (!r.ok) return say(why(r) || t("Roblox a refusé ce changement."), true);
      data.fav = on; data.favorites = Math.max(0, data.favorites + (on ? 1 : -1));
      remember(key, data); paint();
    }
    function paint() {
      const x = data;
      // un Limited épuisé s'achète à un revendeur (le moins cher), sinon c'est l'achat normal
      const resale = x.limited && x.lowest > 0 && !(x.units > 0);
      const price = x.limited && x.lowest > 0 ? window.RSIcons.robux(t("À partir de") + " R$ " + num(x.lowest)) : x.price === 0 ? t("Gratuit") : x.price > 0 ? window.RSIcons.robux("R$ " + num(x.price)) : t("Hors vente");
      const creator = x.creatorId ? el("a", { href: x.creatorGroup ? "/communities/" + x.creatorId + "/" + slug(x.creator) : "/users/" + x.creatorId + "/profile" }, x.creator) : x.creator;
      const img = showMe ? onMe : x.i;
      note = el("div", { class: "note", role: "status" });
      document.title = x.n + " - Roblox";
      box.replaceChildren(el("div", { class: "it" },
        el("div", { class: "big" }, okImg(img) ? el("img", { src: img, alt: x.n }) : false, waiting ? el("span", { class: "wait" }, t("Chargement…")) : false,
          x.wearable ? el("button", { class: "b", type: "button", onclick: toggleMe }, showMe ? t("Voir l'objet") : t("Voir sur moi")) : false),
        el("div", {},
          el("h1", {}, x.n),
          el("div", { class: "by" }, t("par") + " ", creator, x.verified ? window.RSBadges.one("verified") : ""),
          el("div", { class: "price" }, price),
          el("div", { class: "tags" }, x.limited ? window.RSBadges.limited(x.unique) : false, x.units != null && x.limited ? el("span", { class: "tag" }, num(x.units) + " " + t("restants")) : false, x.owned ? el("span", { class: "tag" }, t("Tu le possèdes")) : false),
          el("div", { class: "acts" },
            x.owned && x.wearable ? el("button", { class: "b buy", type: "button", onclick: (e) => wear(e.currentTarget) }, t("Porter")) : false,
            x.owned ? el("button", { class: "b", type: "button", onclick: async (e) => { const b = e.currentTarget; b.disabled = true; const r = await send({ type: "act:collect", id, bundle }); if (r.ok) b.textContent = t("Ajouté au profil ✓"); else { b.disabled = false; say(r.error || t("Roblox a refusé ce changement."), true); } } }, t("Ajouter au profil")) : false,
            x.buyable && (resale ? x.lowest : x.price) != null ? window.RSShop.buy(ctx, { kind: bundle ? "bundle" : "asset", id, price: resale ? x.lowest : x.price, resale, cls: "b" + (x.owned ? "" : " buy"), done: () => setTimeout(load, 1500) }) : false,
            x.buyable && x.raw && (x.price > 0 || x.lowest > 0) ? window.RSShop.toggle(ctx, x.raw, "b") : false,
            el("button", { class: "b", type: "button", onclick: (e) => { const b = e.currentTarget; navigator.clipboard.writeText(location.origin + location.pathname).then(() => { b.textContent = t("Lien copié ✓"); }, () => {}); } }, t("Copier le lien")),
            el("button", { class: "b" + (x.fav ? " on" : ""), type: "button", "aria-pressed": x.fav ? "true" : "false", onclick: favorite }, window.RSIcons.make(x.fav ? "filled-star" : "regular-star", "17px", document.createTextNode(x.fav ? "★" : "☆")), " " + num(x.favorites)),
            el("a", { class: "b", href: "/my/avatar" }, "Avatar")),
          note,
          x.desc ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Description"))), el("div", { class: "txt" }, x.desc)) : "",
          el("div", { class: "sec" }, el("dl", { class: "info" },
            x.type ? [el("dt", {}, t("Type")), el("dd", {}, x.type)] : [],
            x.category ? [el("dt", {}, t("Catégorie")), el("dd", {}, x.category)] : [],
            x.created ? [el("dt", {}, t("Créé le")), el("dd", {}, day(x.created))] : [])))));
    }
    async function load() {
      const old = recall(key);
      if (old) { data = old; done(); paint(); } else box.replaceChildren(el("div", { class: "it" }, el("div", { class: "big sk" }), el("div", {})));
      const r = await send({ type: "page:item", id, bundle });
      done();
      if (!r.ok) { if (!old) box.replaceChildren(empty(t("Cet objet n'a pas pu être chargé.") + why(r), load)); return; }
      remember(key, r);
      const same = old && JSON.stringify(old) === JSON.stringify(Object.assign({}, r, { ok: old.ok }));
      data = r;
      if (!same) paint();
      extras(data);
    }
    load();
  }

  // ---------- page d'une communauté ----------
  function group(ctx, id) {
    const { uid, body, send, el, okImg, empty, why, recall, remember, done, num, slug, orig, card } = ctx;
    const box = el("div", { class: "gm" }), side = el("nav", { class: "gl", hidden: true }), key = "group:" + id;
    body.replaceChildren(style(el), el("div", { class: "gs" }, side, box));
    let data = null, tab = "home", more = false;
    const base = "/communities/" + id + "/" + (location.pathname.split("/")[3] || "x");
    // tes communautés sur le côté : « Communautés » chez Roblox ouvre directement l'une d'elles
    const find = el("input", { class: "q", type: "search", placeholder: t("Filtrer mes communautés") }), links = el("div", { class: "gl-list", style: "display:contents" });
    let mine = [], joined = 0;
    const since = ctx.sinceBox(() => loadMine());
    const row = (g) => el("a", { href: "/communities/" + g.id + "/" + slug(g.n), class: g.id === id ? "on" : false, title: g.n },
      okImg(g.i) ? el("img", { src: g.i, alt: "", loading: "lazy" }) : el("i"),
      el("span", {}, el("b", {}, g.n, g.v ? window.RSBadges.one("verified") : false, g.own ? window.RSBadges.one("owner") : false), el("small", {}, short(g.m || 0) + " " + t("membres") + (g.own ? " · " + t("Propriétaire") : "")), g.since ? el("small", { title: window.RS.since(g.since) }, window.RS.since(g.since, true)) : false));
    function list() {
      const word = find.value.trim().toLowerCase();
      const all = mine.filter((g) => !word || g.n.toLowerCase().includes(word));
      const main = all.filter((g) => g.main), rest = all.filter((g) => !g.main).sort((x, y) => (y.own - x.own) || x.n.localeCompare(y.n));
      links.replaceChildren(...(main.length ? [el("h4", {}, t("Principale")), ...main.map(row)] : []), ...(rest.length ? [el("h4", {}, t("Mes communautés")), ...rest.map(row)] : []));
      side.hidden = !mine.length;
      since.show(mine);
      const here = mine.find((g) => g.id === id), at = (here && here.since) || 0;
      if (at !== joined) { joined = at; if (data) paint(); }
    }
    find.addEventListener("input", list);
    side.append(el("h3", {}, t("Communautés")), find, since.node, links,
      el("a", { class: "b", href: "/communities/create" }, t("Créer une communauté")),
      el("button", { class: "b", type: "button", onclick: () => window.RSGroups && window.RSGroups.open() }, t("Quitter plusieurs communautés")),
      el("a", { href: "/search/communities?keyword=" }, el("span", {}, t("Découvrir d'autres communautés"))));
    async function loadMine() {
      if (!uid) return;
      const k = "comms:" + uid, old = recall(k);
      if (old) { mine = old.groups; list(); }
      const r = await send({ type: "page:comms", uid });
      if (!r.ok) return;
      remember(k, r);
      if (!old || JSON.stringify(old.groups) !== JSON.stringify(r.groups)) { mine = r.groups; list(); }
    }
    loadMine();

    // ----- onglets : Accueil (annonce, jeux, paiements, liens, alliés), Posts (forum de Roblox), Boutique, Membres
    const pane = el("div", { class: "gp" });
    function tabs() {
      const t1 = (k, label) => el("button", { type: "button", class: "gt" + (tab === k ? " on" : ""), onclick: () => { if (tab !== k) { tab = k; tabs(); show(); } } }, label);
      return el("div", { class: "gtabs" }, t1("home", t("Accueil")),
        t1("forum", t("Forum")), t1("store", t("Boutique")), t1("members", t("Membres")),
        data && (data.manage || data.canShout || data.canAccept || data.canRank || data.canKick) ? t1("manage", t("Gérer")) : false);
    }
    const tabBar = el("div");
    function show() {
      tabBar.replaceChildren(tabs());
      if (!data) return;
      if (tab === "store") return store();
      if (tab === "members") return members();
      if (tab === "forum") return window.RSGroupMore.forum(ctx, id, data, pane);
      if (tab === "manage") return window.RSGroupMore.manage(ctx, id, data, pane, () => load());
      home();
    }
    const pct = (g) => (g.like >= 0 ? "👍 " + g.like + "%  " : "") + "👤 " + num(g.playing || 0);
    function home() {
      const x = data;
      pane.replaceChildren(
        el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Annonces")), x.canShout ? [el("span", { class: "sp" }), el("button", { class: "b", type: "button", onclick: () => { tab = "manage"; tabs(); show(); } }, t("Créer une annonce"))] : false),
          x.shout ? [el("div", { class: "txt" }, x.shout), el("div", { class: "by" }, x.shoutBy + (x.shoutAt ? " · " + day(x.shoutAt) : ""))] : el("div", { class: "by" }, t("Pas encore d'annonce."))),
        x.games.length ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Expériences"))), el("div", { class: "grid" }, x.games.map((g) => card("/games/" + g.p + "/" + slug(g.n), g.i, g.n, pct(g) + " · " + num(g.visits) + " " + t("visites"))))) : "",
        x.pay && x.pay.length ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Paiements"))),
          el("div", { class: "pay" }, x.pay.map((p) => el("a", { href: "/users/" + p.id + "/profile" }, okImg(p.i) ? el("img", { src: p.i, alt: "" }) : el("i"),
            el("span", {}, el("b", {}, p.n), p.role ? el("small", {}, p.role) : false), el("em", {}, p.pct + "%"))))) : "",
        x.links && x.links.length ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Liens"))),
          el("div", { class: "chips" }, x.links.map((l) => el("a", { class: "b", href: l.u, target: "_blank", rel: "noopener noreferrer" }, (l.t || l.u.replace(/^https?:\/\//, "").slice(0, 30)) + " ↗")))) : "",
        x.allies && x.allies.length ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Alliés"))),
          el("div", { class: "grid" }, x.allies.map((g) => card("/communities/" + g.id + "/" + slug(g.n), g.i, g.n, num(g.m) + " " + t("membres"))))) : "");
    }
    // boutique : les objets de la communauté, avec « Voir plus »
    function store() {
      const grid = el("div", { class: "grid" }), foot = el("div"), sec = el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Boutique"))), grid, foot);
      pane.replaceChildren(sec);
      let cursor = "", busy = false;
      const price = (x) => (x.price === 0 ? t("Gratuit") : x.price == null ? t("Hors vente") : window.RSIcons.robux("R$ " + num(x.price)));
      async function next() {
        if (busy) return;
        busy = true; foot.replaceChildren(el("div", { class: "by" }, t("Chargement…")));
        const r = await send({ type: "page:catalog", groupId: id, sortType: 3, sales: 1, cursor });
        busy = false;
        if (tab !== "store") return;
        if (!r.ok) { foot.replaceChildren(empty(t("La boutique n'a pas pu être chargée.") + why(r), () => { foot.replaceChildren(); next(); })); return; }
        cursor = r.next;
        grid.append(...r.items.map((x) => card((x.bundle ? "/bundles/" : "/catalog/") + x.id + "/" + slug(x.n), x.i, x.n, "", { price: price(x), limited: x.limited, unique: x.u })));
        foot.replaceChildren(!grid.childElementCount ? empty(t("Aucun objet en vente dans cette communauté.")) : cursor ? el("button", { class: "b", type: "button", onclick: next }, t("Voir plus")) : "");
      }
      next();
    }
    // membres, par rôle
    function members() {
      const roles = data.roles || [];
      const grid = el("div", { class: "grid" }), foot = el("div");
      const pick = el("select", { "aria-label": t("Rôle") }, roles.map((r) => el("option", { value: r.id }, r.n + " (" + num(r.m) + ")")));
      pane.replaceChildren(el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Membres")), pick), grid, foot));
      if (!roles.length) { foot.replaceChildren(empty(t("Aucun membre à afficher."))); return; }
      let cursor = "", busy = false, token = 0;
      async function next(fresh) {
        if (busy && !fresh) return;
        const mineT = fresh ? ++token : token;
        if (fresh) { grid.replaceChildren(); cursor = ""; }
        busy = true; foot.replaceChildren(el("div", { class: "by" }, t("Chargement…")));
        const r = await send({ type: "page:gmembers", id, role: Number(pick.value), cursor });
        if (mineT !== token) return;
        busy = false;
        if (!r.ok) { foot.replaceChildren(empty(t("Les membres n'ont pas pu être chargés.") + why(r), () => next(true))); return; }
        cursor = r.next;
        grid.append(...r.items.map((m) => card("/users/" + m.id + "/profile", m.i, m.n, "@" + m.user, { badges: [m.verified ? window.RSBadges.one("verified") : false, m.id === data.ownerId ? window.RSBadges.one("owner") : false] })));
        foot.replaceChildren(!grid.childElementCount ? empty(t("Aucun membre à afficher.")) : cursor ? el("button", { class: "b", type: "button", onclick: () => next(false) }, t("Voir plus")) : "");
      }
      pick.addEventListener("change", () => next(true));
      next(true);
    }

    // « ⋯ » : les mêmes actions que chez Roblox, selon ton rôle
    let menuNote = "";
    function groupMenu() {
      const x = data, pop = el("div", { class: "pop" });
      pop.hidden = true;
      const link = (label, href, out) => el("a", { href, target: out ? "_blank" : false, rel: out ? "noopener noreferrer" : false }, label);
      const act = (label, kind, confirm, apply) => {
        const b = el("button", { type: "button", onclick: async () => {
          if (confirm && !b.classList.contains("ask")) { b.classList.add("ask"); b.textContent = t("Confirmer ?"); return; }
          b.disabled = true;
          const r = await send({ type: "page:gact", id, act: kind });
          if (r.ok) { apply(); menuNote = ""; remember(key, data); } else menuNote = t("Roblox a refusé ce changement.") + why(r);
          paint();
          if (r.ok) loadMine();
        } }, label);
        return b;
      };
      pop.append(...[
        x.member ? (x.primary
          ? act(t("Retirer la communauté principale"), "unprimary", false, () => { data.primary = false; })
          : act(t("Rendre principale"), "primary", false, () => { data.primary = true; })) : null,
        x.member && x.rank !== 255 ? act(t("Quitter la communauté"), "leave", true, () => Object.assign(data, { member: false, primary: false, manage: false, canShout: false, role: "", rank: 0 })) : null,
        el("button", { type: "button", onclick: (e) => { const b = e.currentTarget; navigator.clipboard.writeText(location.origin + location.pathname).then(() => { b.textContent = t("Lien copié ✓"); }, () => {}); } }, t("Copier le lien")),
        uid ? link(t("Signaler"), "/report-abuse/?targetId=" + id + "&submitterId=" + uid + "&abuseVector=group") : null,
      ].filter(Boolean));
      const btn = el("button", { class: "b dots", type: "button", title: t("Plus d'actions"), "aria-label": t("Plus d'actions"), "aria-haspopup": "true", onclick: () => { pop.hidden = !pop.hidden; } }, window.RSIcons.make("regular-three-dots-horizontal", "20px", document.createTextNode("⋯")));
      const wrap = el("div", { class: "more-menu", onfocusout: (e) => { if (e.relatedTarget && !wrap.contains(e.relatedTarget)) pop.hidden = true; }, onkeydown: (e) => { if (e.key === "Escape") pop.hidden = true; } }, btn, pop);
      return wrap;
    }

    function paint() {
      const x = data;
      document.title = x.n + " - Roblox";
      const bio = x.desc || "";
      const long = bio.length > 160 || bio.split("\n").length > 3;
      const bioEl = el("div", { class: "txt bio" + (long && !more ? " cut" : "") }, bio || t("Pas encore de description."));
      box.replaceChildren(
        el("div", { class: "gh" }, okImg(x.i) ? el("img", { src: x.i, alt: "" }) : false,
          el("div", {}, el("h1", {}, x.n, x.verified ? window.RSBadges.one("verified", "0.75em") : false, x.rank === 255 ? window.RSBadges.one("owner", "0.75em") : false),
            el("div", { class: "by" }, x.ownerId ? [t("Par") + " ", el("a", { href: "/users/" + x.ownerId + "/profile" }, x.owner)] : ""),
            el("div", { class: "tags" }, el("span", { class: "tag" }, num(x.members) + " " + t("membres")), el("span", { class: "tag" }, x.open ? t("Ouverte à tous") : t("Sur demande")), x.role ? el("span", { class: "tag" }, x.role) : false, x.role && joined ? el("span", { class: "tag" }, window.RS.since(joined)) : false)),
          x.role ? false : el("button", { class: "b buy", type: "button", onclick: async (e) => { if (!e.isTrusted) return; const b = e.currentTarget; b.disabled = true; b.textContent = t("Envoi…"); const r = await send({ type: "act:join", id }); if (r.ok) { menuNote = ""; b.textContent = x.open ? t("Communauté rejointe ✓") : t("Demande envoyée ✓"); setTimeout(load, 1200); } else { menuNote = r.error || t("Roblox a refusé ce changement."); paint(); } } }, t("Rejoindre")),
          groupMenu()),
        menuNote ? el("div", { class: "note err", role: "status" }, menuNote) : "",
        bioEl, long ? el("button", { class: "lnk", type: "button", onclick: () => { more = !more; paint(); } }, more ? t("moins") : t("plus")) : "",
        tabBar, pane);
      show();
    }
    async function load() {
      const old = recall(key);
      if (old) { done(); data = old; paint(); } else box.replaceChildren(el("div", { class: "grid" }, Array.from({ length: 6 }, () => el("div", { class: "sk" }))));
      const r = await send({ type: "page:group", id });
      done();
      if (!r.ok) { if (!old) box.replaceChildren(empty(t("Cette communauté n'a pas pu être chargée.") + why(r), load)); return; }
      remember(key, r);
      if (!old || JSON.stringify(old) !== JSON.stringify(Object.assign({}, r, { ok: old.ok }))) { data = r; paint(); }
    }
    load();
  }

  // ---------- recherche de joueurs ou de communautés ----------
  function search(ctx, kind, start) {
    const { body, send, el, empty, why, done, num, slug, card } = ctx;
    const users = kind === "users";
    const input = el("input", { class: "q", type: "search", maxlength: 50, placeholder: users ? t("Chercher un joueur") : t("Chercher une communauté"), value: start || false });
    const grid = el("div", { class: "grid" }), foot = el("div");
    let token = 0, typing = 0, last = null;
    body.replaceChildren(style(el), el("div", { class: "hd" }, el("h1", {}, users ? t("Joueurs") : t("Communautés")), input,
      el("a", { class: "b", href: users ? "/search/communities?keyword=" : "/communities" }, users ? t("Communautés") : t("Mes communautés"))), grid, foot);
    async function run() {
      const word = input.value.trim();
      if (word === last) return;
      last = word;
      const mine = ++token;
      history.replaceState(history.state, "", location.pathname + (word ? "?keyword=" + encodeURIComponent(word) : ""));
      grid.replaceChildren();
      if (word.length < 3) { done(); foot.replaceChildren(empty(t("Tape au moins 3 lettres."))); return; }
      foot.replaceChildren(empty(t("Recherche…")));
      const r = await send({ type: "page:search", kind, keyword: word });
      if (mine !== token) return;
      done();
      if (!r.ok) { last = null; foot.replaceChildren(empty((r.status === 429 ? t("Roblox demande de patienter un peu.") : t("La recherche a échoué.") + why(r)), run)); return; }
      foot.replaceChildren(r.items.length ? "" : empty(t("Aucun résultat.")));
      grid.replaceChildren(...r.items.map((x) => (users
        ? card("/users/" + x.id + "/profile", x.i, x.n, "@" + x.user, { badges: x.verified ? window.RSBadges.one("verified") : false })
        : card("/communities/" + x.id + "/" + slug(x.n), x.i, x.n, num(x.members) + " " + t("membres"), { badges: x.verified ? window.RSBadges.one("verified") : false }))));
    }
    input.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(run, 600); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(typing); run(); } });
    run();
    if (!start) input.focus();
  }

  window.RSOwnItem = { item, group, search };
})();
