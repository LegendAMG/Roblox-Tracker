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
    .gl a{display:flex;flex:none;gap:10px;align-items:center;padding:6px 8px;border-radius:10px;font-weight:700}
    .gl a:hover{background:var(--rs-hv,#2a2c2e)}.gl a.on{background:var(--rs-hv2,#393b3d)}
    .gl a img,.gl a i{width:34px;height:34px;border-radius:8px;flex:none;background:var(--rs-hv2,#393b3d)}
    .gl a span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    @media(max-width:900px){.gs{flex-direction:column}.gl{position:static;width:100%;max-height:220px}}
  `;
  const style = (el) => el("style", {}, CSS);
  const day = (v) => (v ? new Date(v).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" }) : "");

  // ---------- fiche d'un objet ----------
  function item(ctx, id, bundle) {
    const { body, send, el, okImg, empty, why, recall, remember, done, num, slug, orig } = ctx;
    const box = el("div"), key = (bundle ? "bundle:" : "item:") + id;
    body.replaceChildren(style(el), box);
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
      const price = x.limited && x.lowest > 0 ? t("À partir de") + " R$ " + num(x.lowest) : x.price === 0 ? t("Gratuit") : x.price > 0 ? "R$ " + num(x.price) : t("Hors vente");
      const creator = x.creatorId ? el("a", { href: x.creatorGroup ? "/communities/" + x.creatorId + "/" + slug(x.creator) : "/users/" + x.creatorId + "/profile" }, x.creator) : x.creator;
      const img = showMe ? onMe : x.i;
      note = el("div", { class: "note", role: "status" });
      document.title = x.n + " - Roblox";
      box.replaceChildren(el("div", { class: "it" },
        el("div", { class: "big" }, okImg(img) ? el("img", { src: img, alt: x.n }) : false, waiting ? el("span", { class: "wait" }, t("Chargement…")) : false,
          x.wearable ? el("button", { class: "b", type: "button", onclick: toggleMe }, showMe ? t("Voir l'objet") : t("Voir sur moi")) : false),
        el("div", {},
          el("h1", {}, x.n),
          el("div", { class: "by" }, t("par") + " ", creator, x.verified ? " ✔" : ""),
          el("div", { class: "price" }, price),
          el("div", { class: "tags" }, x.limited ? el("span", { class: "tag" }, "LIMITED") : false, x.units != null && x.limited ? el("span", { class: "tag" }, num(x.units) + " " + t("restants")) : false, x.owned ? el("span", { class: "tag" }, t("Tu le possèdes")) : false),
          el("div", { class: "acts" },
            x.owned && x.wearable ? el("button", { class: "b buy", type: "button", onclick: (e) => wear(e.currentTarget) }, t("Porter")) : false,
            x.buyable ? el("a", { class: "b" + (x.owned ? "" : " buy"), href: orig }, t("Acheter sur Roblox")) : false,
            el("button", { class: "b" + (x.fav ? " on" : ""), type: "button", "aria-pressed": x.fav ? "true" : "false", onclick: favorite }, (x.fav ? "★ " : "☆ ") + num(x.favorites)),
            el("a", { class: "b", href: "/my/avatar" }, "Avatar")),
          note,
          x.desc ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Description"))), el("div", { class: "txt" }, x.desc)) : "",
          el("div", { class: "sec" }, el("dl", { class: "info" },
            x.type ? [el("dt", {}, t("Type")), el("dd", {}, x.type)] : [],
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
    }
    load();
  }

  // ---------- page d'une communauté ----------
  function group(ctx, id) {
    const { uid, body, send, el, okImg, empty, why, recall, remember, done, num, slug, orig, card } = ctx;
    const box = el("div", { class: "gm" }), side = el("nav", { class: "gl", hidden: true }), key = "group:" + id;
    body.replaceChildren(style(el), el("div", { class: "gs" }, side, box));
    // tes communautés sur le côté : « Communautés » chez Roblox ouvre directement l'une d'elles
    const find = el("input", { class: "q", type: "search", placeholder: t("Filtrer mes communautés") }), links = el("div", { class: "gl-list", style: "display:contents" });
    let mine = [];
    function list() {
      const word = find.value.trim().toLowerCase();
      links.replaceChildren(...mine.filter((g) => !word || g.n.toLowerCase().includes(word)).map((g) => el("a", { href: "/communities/" + g.id + "/" + slug(g.n), class: g.id === id ? "on" : false, title: g.n },
        okImg(g.i) ? el("img", { src: g.i, alt: "", loading: "lazy" }) : el("i"), el("span", {}, g.n))));
      side.hidden = !mine.length;
    }
    find.addEventListener("input", list);
    side.append(find, links, el("a", { href: "/search/communities?keyword=" }, el("span", {}, t("Découvrir d'autres communautés"))));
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
    function paint(x) {
      document.title = x.n + " - Roblox";
      box.replaceChildren(
        el("div", { class: "gh" }, okImg(x.i) ? el("img", { src: x.i, alt: "" }) : false,
          el("div", {}, el("h1", {}, x.n + (x.verified ? " ✔" : "")),
            el("div", { class: "by" }, num(x.members) + " " + t("membres") + " · " + (x.open ? t("Ouverte à tous") : t("Sur demande")),
              x.ownerId ? [" · " + t("Propriétaire") + " ", el("a", { href: "/users/" + x.ownerId + "/profile" }, x.owner)] : [],
              x.role ? " · " + t("Ton rôle") + " : " + x.role : "")),
          el("a", { class: "b" + (x.role ? "" : " buy"), href: orig }, x.role ? t("Forum, annonces, boutique") : t("Rejoindre sur Roblox"))),
        x.shout ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Annonce"))), el("div", { class: "txt" }, x.shout), el("div", { class: "by" }, x.shoutBy + (x.shoutAt ? " · " + day(x.shoutAt) : ""))) : "",
        x.desc ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("À propos"))), el("div", { class: "txt" }, x.desc)) : "",
        x.games.length ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Jeux"))), el("div", { class: "grid" }, x.games.map((g) => card("/games/" + g.p + "/" + slug(g.n), g.i, g.n, "👤 " + num(g.visits) + " " + t("visites"))))) : "");
    }
    async function load() {
      const old = recall(key);
      if (old) { done(); paint(old); } else box.replaceChildren(el("div", { class: "grid" }, Array.from({ length: 6 }, () => el("div", { class: "sk" }))));
      const r = await send({ type: "page:group", id });
      done();
      if (!r.ok) { if (!old) box.replaceChildren(empty(t("Cette communauté n'a pas pu être chargée.") + why(r), load)); return; }
      remember(key, r);
      paint(r);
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
        ? card("/users/" + x.id + "/profile", x.i, x.n + (x.verified ? " ✔" : ""), "@" + x.user)
        : card("/communities/" + x.id + "/" + slug(x.n), x.i, x.n + (x.verified ? " ✔" : ""), num(x.members) + " " + t("membres")))));
    }
    input.addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(run, 600); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { clearTimeout(typing); run(); } });
    run();
    if (!start) input.focus();
  }

  window.RSOwnItem = { item, group, search };
})();
