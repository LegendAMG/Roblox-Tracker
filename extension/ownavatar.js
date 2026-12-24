// Notre page Avatar, dans l'ordre de celle de Roblox : Récent, Avatars, Corps, Maquillage, Vêtements, Accessoires, Animations.
// L'aperçu 3D (avatar3d.js) et « Porté actuellement » sont à gauche, comme chez Roblox. Rien ne change sur ton compte sans un clic.
// Le cadre de la page vient d'ownpages.js.
(() => {
  "use strict";
  // [nom, catégorie, groupe] — la catégorie est un numéro de type d'objet, ou un mot pour les vues spéciales
  const NAV = [
    ["Récent", [["Récemment ajouté", "recent"], ["Porté récemment", "worn:All"], ["Vêtements portés", "worn:Clothing"], ["Accessoires portés", "worn:Accessories"], ["Corps portés", "worn:BodyParts"], ["Animations portées", "worn:AvatarAnimations"]]],
    ["Avatars", [["Achetés", "bundles"], ["Créations", "outfits"]]],
    ["Corps", [["Têtes", 79], ["Têtes classiques", 17], ["Visage", 18], ["Teinte de peau", "skin"], ["Cheveux", 41], ["Torse", 27], ["Bras gauches", 29], ["Bras droits", 28], ["Jambes gauches", 30], ["Jambes droites", 31], ["Échelle", "scale"]]],
    ["Maquillage", [["Yeux", 90], ["Lèvres", 89], ["Maquillage du visage", 88], ["Cils", 77], ["Sourcils", 76]]],
    ["Vêtements", [["T-shirts", 64, "Parties hautes"], ["Hauts", 65, "Parties hautes"], ["Pulls", 68, "Parties hautes"], ["Vestes", 67, "Vêtements d'extérieur"],
      ["Pantalons", 66, "Bas"], ["Shorts", 69, "Bas"], ["Robes et jupes", 72, "Bas"], ["Chaussure gauche", 70, "Chaussures"], ["Chaussure droite", 71, "Chaussures"],
      ["Chemises classiques", 11, "Classiques"], ["Pantalons classiques", 12, "Classiques"], ["T-shirts classiques", 2, "Classiques"]]],
    ["Accessoires", [["Tête", 8], ["Visage (accessoire)", 42], ["Cou", 43], ["Épaules", 44], ["Devant", 45], ["Dos", 46], ["Taille (accessoire)", 47], ["Matériel", 19]]],
    ["Arrière-plans", [["Arrière-plans", 92]]],
    ["Animations", [["Emotes", "emotes"], ["Marche", 54], ["Course", 53], ["Chute", 50], ["Saut", 52], ["Nage", 55], ["Escalade", 48], ["Repos", 51]]],
  ];
  const SCALES = [["height", "Hauteur"], ["width", "Largeur"], ["head", "Tête"], ["proportion", "Proportions"], ["bodyType", "Type de corps"]];

  const CSS = `
    .av{display:grid;grid-template-columns:minmax(300px,420px) minmax(0,1fr);gap:20px;align-items:start}
    .left{position:sticky;top:56px;min-width:0;max-height:calc(100vh - 64px);overflow:auto;scrollbar-width:thin;--bg:var(--rs-bg,#232527);--fg:var(--rs-fg,#f2f4f5);--bd:var(--rs-bd,#3a3d40);--hv2:var(--rs-hv2,#393b3d);--mut:var(--rs-mut,#9a9c9e)}
    @media(max-width:1000px){.av{grid-template-columns:1fr}.left{position:static;max-height:none}}
    /* mêmes boutons, mêmes cartes et mêmes panneaux que notre page d'accueil */
    .b{min-height:38px;padding:0 16px;border-radius:10px;font-weight:800;font-size:12.5px;justify-content:center;background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40)}
    .b:hover{background:var(--rs-hv2,#393b3d)}
    .b:disabled,.b:disabled:hover{opacity:.45;cursor:default;background:var(--rs-bg,#232527)}
    .b.on{background:var(--rs-fg,#f2f4f5);color:var(--rs-bg,#16181a);border-color:transparent}
    input.q{min-height:38px;border-radius:10px;font-weight:700;font-size:12.5px;background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40)}
    .bar{margin:0 0 14px;padding:14px 16px;border-radius:16px;background:color-mix(in srgb,var(--rs-bg,#16181a) 90%,transparent);border:1px solid var(--rs-bd,#3a3d40)}
    .top{display:flex;flex-wrap:wrap;gap:8px}
    .sub{display:flex;flex-direction:column;gap:8px;margin:12px 0 0;padding:12px 0 0;border-top:1px solid var(--rs-bd,#3a3d40)}
    .sg{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    .sg>span{width:150px;flex:none;font-size:12px;font-weight:800;color:var(--rs-mut,#9a9c9e)}
    .sub .b{min-height:32px;padding:0 12px}
    .tools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 12px}
    .grid{grid-template-columns:repeat(auto-fill,minmax(136px,1fr))!important;gap:12px!important}
    button.c{all:unset;box-sizing:border-box;display:block;cursor:pointer;min-width:0;width:100%;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);overflow:hidden;content-visibility:auto;contain-intrinsic-size:auto 190px}
    button.c:hover{border-color:var(--rs-mut,#9a9c9e)}button.c:focus-visible{outline:2px solid #8fb0ff}
    button.c .im{display:block;position:relative;width:100%;aspect-ratio:1;background:var(--rs-hv2,#393b3d)}
    button.c .im img{display:block;width:100%;height:100%;object-fit:cover}
    button.c b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;padding:9px 10px 10px;font-size:13px;line-height:1.25;font-weight:800;min-height:calc(2.5em + 19px)}
    button.c.on{border-color:#02b757}
    button.c.on .im::after{content:"✓";position:absolute;right:6px;top:6px;width:22px;height:22px;border-radius:11px;background:#02b757;color:#fff;font:800 14px/22px Arial;text-align:center}
    button.c.wait{opacity:.45;cursor:progress}
    .cell{position:relative;min-width:0}
    .x{all:unset;cursor:pointer;position:absolute;right:4px;top:4px;width:18px;height:18px;border-radius:9px;background:rgba(0,0,0,.75);color:#fff;font:700 12px/18px Arial;text-align:center;z-index:1}
    .x.dots{width:24px;height:24px;border-radius:12px;line-height:22px;font-size:15px}.x.dots:hover{background:#335fff}
    .pop{position:absolute;right:4px;top:30px;z-index:5;width:150px;padding:5px;background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40);border-radius:12px;box-shadow:0 12px 28px rgba(0,0,0,.5)}
    .pop[hidden]{display:none}.pop button{all:unset;box-sizing:border-box;display:block;width:100%;cursor:pointer;padding:8px 10px;border-radius:8px;font-weight:700;font-size:12.5px}
    .pop button:hover,.pop button:focus-visible{background:var(--rs-hv2,#393b3d)}.pop button.ask{background:#e0443e;color:#fff}.pop input.q{width:100%;box-sizing:border-box;margin:0 0 4px}
    .x:hover,.x.ask{background:#e0443e}.x.ask{width:auto;padding:0 7px}.x:focus-visible{outline:2px solid #8fb0ff}
    .worn{display:flex;flex-wrap:wrap;gap:6px}
    .w{position:relative;width:52px;height:52px;border-radius:9px;background:var(--rs-hv,#2a2c2e);overflow:hidden}
    .w img{display:block;width:100%;height:100%;object-fit:cover}
    .w .x{right:2px;top:2px;width:16px;height:16px;border-radius:8px;font-size:11px;line-height:16px;background:#d6393a}
    .msg{position:sticky;top:52px;z-index:3;margin:0 0 10px;padding:9px 14px;border-radius:10px;background:var(--rs-hv2,#393b3d);font-weight:700}
    .msg.err{background:#4a2320;color:#ffb4ae}
    .pal{display:flex;flex-wrap:wrap;gap:8px}
    .pal button{all:unset;cursor:pointer;width:32px;height:32px;border-radius:16px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
    .pal button.on{outline:3px solid var(--rs-fg,#fff);outline-offset:1px}.pal button:focus-visible{outline:3px solid #8fb0ff}
    .sl{display:grid;grid-template-columns:130px minmax(0,1fr) 52px;gap:12px;align-items:center;margin:10px 0;font-weight:700}
    .sl input{padding:0;background:transparent;border:0}
    .lt{margin:0 0 6px;font-size:16px}
    .wheel{margin:0}button.c.sel{border-color:#335fff;box-shadow:0 0 0 2px #335fff}.hint{margin:0 0 10px;color:var(--rs-mut,#9a9c9e);font-size:12.5px;font-weight:700}
  `;

  window.RSOwnAvatar = (ctx) => {
    const { host, body, send, el, okImg, empty, why, recall, remember, whenNear, done, orig } = ctx;
    let state = null, ti = 0, cat = NAV[0][1][0][1], pending = 0, failed = false, token = 0;
    // souris posée un instant sur un objet : son aperçu se prépare
    let hoverT = 0;
    const warm = (make) => ({ onpointerenter: (e) => { const b = e.currentTarget; clearTimeout(hoverT); hoverT = setTimeout(() => { const A = window.RSAV; if (A && A.prepare && !pending) A.prepare(make(b)); }, 180); }, onpointerleave: () => clearTimeout(hoverT) });
    let items = [], cursor = "", loading = false, filter = "", outfits = null, outNext = "";


    // l'aperçu 3D cherche « UserAvatar » dans la page : il est posé ici, hors de la partie isolée
    const thumb = el("img", { alt: "", style: "display:none;width:100%;border-radius:12px;background:#2a2c2e" });
    host.append(el("div", { slot: "av" }, el("div", {}, el("div", { id: "UserAvatar" }, thumb))));

    const msg = el("div", { class: "msg", hidden: true, role: "status" });
    const worn = el("div", { class: "worn" });
    const typeRow = el("div", { class: "chips", style: "margin:10px 0 0" });
    const top = el("div", { class: "top" }), sub = el("div", { class: "sub" });
    const panel = el("div");
    body.replaceChildren(el("style", {}, CSS),
      el("div", { class: "hd" }, el("h1", {}, "Avatar"), el("span", { class: "sp" }),
        el("button", { class: "b", type: "button", onclick: async (e) => { if (await change({ type: "av:redraw" }, e.currentTarget)) say(t("Image de ton avatar redessinée ✓")); } }, t("Redessiner")),
        el("a", { class: "b", href: orig }, t("Looks et ajustements ↗")),
        el("a", { class: "b", href: "/catalog" }, t("Obtenir plus"))),
      el("div", { class: "av" },
        el("div", { class: "left" }, el("slot", { name: "av" }), el("div", { class: "sec", style: "margin:12px 0 0" }, el("h2", { class: "lt" }, t("Porté actuellement")), worn, typeRow)),
        el("div", {}, msg, el("div", { class: "bar" }, top, sub), panel)));

    let msgT = 0;
    function say(text, err) {
      clearTimeout(msgT);
      msg.hidden = !text;
      msg.className = "msg" + (err ? " err" : "");
      msg.textContent = text || "";
      if (err) msgT = setTimeout(() => say(""), 9000);
    }
    const wornIds = () => new Set(((state && state.worn) || []).map((x) => x.id));
    function marks() {
      const ids = wornIds();
      for (const b of panel.querySelectorAll("button.c[data-id]")) b.classList.toggle("on", b.dataset.kind !== "bundle" && ids.has(Number(b.dataset.id)));
    }
    function paintState() {
      if (!state) return;
      if (okImg(state.img)) { thumb.src = state.img; thumb.style.display = "block"; }
      worn.replaceChildren(...state.worn.map((x) => el("div", { class: "w", title: x.n }, okImg(x.i) ? el("img", { src: x.i, alt: x.n }) : false,
        el("button", { class: "x", type: "button", "aria-label": t("Retirer") + " " + x.n, title: t("Retirer"), onclick: () => change({ type: "av:remove", id: x.id }) }, "×"))));
      typeRow.replaceChildren(...["R6", "R15"].map((v) => el("button", { type: "button", class: "b" + (state.type === v ? " on" : ""), onclick: () => { if (state.type !== v) change({ type: "av:type", value: v }); } }, v)));
      marks();
    }
    function setState(s) {
      state = s;
      remember("av:state", s);
      paintState();
      if (cat === "skin" || cat === "scale") view();
    }
    // les clics s'enchaînent sans attendre (le service les envoie un par un) : la page montre le résultat tout de suite,
    // puis la réponse de Roblox confirme ce que tu portes
    async function change(m, node, item) {
      const A = window.RSAV, look = /^av:(wear|remove|type|scales|outfit:wear)$/.test(m.type);
      const touches = !/^av:(outfit:(save|delete|rename|update)|emote:|redraw)/.test(m.type);
      pending++;
      if (A && A.intent && look) A.intent(m);
      if (state && m.type === "av:remove") { state = Object.assign({}, state, { worn: state.worn.filter((w) => w.id !== Number(m.id)) }); paintState(); }
      else if (state && m.type === "av:wear" && item && !m.bundle) { state = Object.assign({}, state, { worn: state.worn.filter((w) => w.id !== item.id).concat({ id: item.id, n: item.n, i: item.i, t: 0 }) }); paintState(); }
      else if (node) node.classList.add("wait");
      say("");
      const r = await send(m);
      pending--;
      if (node) node.classList.remove("wait");
      if (!r.ok) { failed = true; say((r.error && r.error !== "extension" ? r.error : t("Roblox a refusé ce changement.")), true); }
      if (!pending) {
        if (r.state) setState(r.state); else if (!r.ok || failed) refresh();
        failed = false;
        if (A && A.settle && touches) A.settle();
      }
      return r.ok;
    }
    async function refresh(first) {
      const r = await send({ type: "av:state" });
      done();
      if (r.ok && !pending) setState(r);
      else if (first && !state) say(t("Ton avatar n'a pas pu être chargé.") + why(r), true);
    }

    // ---------- barre des catégories ----------
    function paintBar() {
      top.replaceChildren(...NAV.map(([name], i) => el("button", { type: "button", class: "b" + (i === ti ? " on" : ""), onclick: () => { if (i !== ti) { ti = i; cat = NAV[i][1][0][1]; paintBar(); view(); } } }, t(name))));
      const rows = [], groups = new Map();
      for (const [name, c, g] of NAV[ti][1]) {
        const b = el("button", { type: "button", class: "b" + (c === cat ? " on" : ""), onclick: () => { cat = c; paintBar(); view(); } }, t(name));
        if (!g) { rows.push(b); continue; }
        if (!groups.has(g)) { const row = el("div", { class: "sg" }, el("span", {}, t(g))); groups.set(g, row); rows.push(row); }
        groups.get(g).append(b);
      }
      sub.replaceChildren(...(groups.size ? rows : [el("div", { class: "sg" }, rows)]));
    }

    // ---------- objets ----------
    let grid = null, foot = null, sentinel = null, check = null;
    const match = (x) => !filter || x.n.toLowerCase().includes(filter);
    function itemCard(x) {
      const bundle = x.kind === "bundle";
      const wish = (b) => (b.classList.contains("on") ? { type: "av:remove", id: x.id } : { type: "av:wear", id: x.id, bundle });
      return el("button", Object.assign({ class: "c", type: "button", title: x.n, "data-id": x.id, "data-kind": x.kind, onclick: (e) => {
        const b = e.currentTarget;
        change(wish(b), b, x);
      } }, warm(wish)), el("span", { class: "im" }, okImg(x.i) ? el("img", { src: x.i, alt: "", loading: "lazy", decoding: "async" }) : false), el("b", {}, x.n));
    }
    function paintItems() {
      grid.replaceChildren(...items.filter(match).map(itemCard));
      foot.replaceChildren(!loading && !grid.childElementCount ? empty(filter ? t("Aucun objet de ce nom parmi ceux chargés.") : t("Rien dans cette catégorie.")) : "");
      marks();
    }
    async function loadItems() {
      const mine = ++token, key = "av:items:" + cat;
      cursor = ""; loading = true; items = [];
      const old = recall(key);
      foot.replaceChildren();
      if (old) { items = old.items; paintItems(); } else grid.replaceChildren(...Array.from({ length: 14 }, () => el("div", { class: "sk" })));
      const r = await send({ type: "av:items", cat });
      if (mine !== token) return;
      loading = false;
      if (!r.ok) { if (!old) { grid.replaceChildren(); foot.replaceChildren(empty(t("L'inventaire n'a pas pu être chargé.") + why(r), loadItems)); } return; }
      remember(key, r);
      items = r.items; cursor = r.next;
      if (!old || JSON.stringify(old.items.map((x) => x.id)) !== JSON.stringify(items.map((x) => x.id))) paintItems();
      check();
    }
    async function nextItems() {
      if (loading || !cursor || items.length >= 1000 || !grid || !grid.isConnected) return;
      const mine = token;
      loading = true;
      const r = await send({ type: "av:items", cat, cursor });
      if (mine !== token) return;
      loading = false;
      if (!r.ok) return;
      cursor = r.next;
      items = items.concat(r.items || []);
      grid.append(...(r.items || []).filter(match).map(itemCard));
      marks();
      check();
    }
    function openItems() {
      const find = el("input", { class: "q", type: "search", placeholder: t("Filtrer par nom"), value: filter || false });
      find.addEventListener("input", () => { filter = find.value.trim().toLowerCase(); paintItems(); });
      grid = el("div", { class: "grid" }); foot = el("div"); sentinel = el("div", { class: "more" });
      panel.replaceChildren(el("div", { class: "tools" }, find), grid, foot, sentinel);
      check = whenNear(sentinel, nextItems);
      loadItems();
    }

    // ---------- tenues (« Créations ») ----------
    function openOutfits() {
      // comme chez Roblox : pas de nom, pas d'enregistrement (sauf si tu dates tes nouvelles tenues)
      let dated = false;
      const name = el("input", { class: "q", type: "text", maxlength: 25, placeholder: t("Nom de la tenue") });
      const save = el("button", { class: "b", type: "button", disabled: true, onclick: async () => {
        if (await change({ type: "av:outfit:save", name: name.value })) { name.value = ""; ready(); loadOutfits(); }
      } }, t("Enregistrer mon look"));
      const ready = () => { save.disabled = !dated && !name.value.trim(); };
      name.addEventListener("input", ready);
      chrome.storage.local.get("opts").then((s) => {
        dated = !!(s && s.opts && s.opts.outfitDate);
        if (dated) name.placeholder = t("Nom de la tenue (vide : la date)");
        ready();
      }, () => {});
      name.addEventListener("keydown", (e) => { if (e.key === "Enter") save.click(); });
      const list = el("div", { class: "grid" }), more = el("div", { class: "foot" });
      panel.replaceChildren(el("div", { class: "tools" }, name, save), list, more);
      const cell = (o) => {
        // « ⋯ » comme chez Roblox : mettre à jour, renommer, supprimer
        const pop = el("div", { class: "pop" });
        pop.hidden = true;
        const sure = (label, run) => {
          const b = el("button", { type: "button", onclick: () => {
            if (!b.classList.contains("ask")) { b.classList.add("ask"); b.textContent = t("Confirmer ?"); return; }
            pop.hidden = true; run();
          } }, label);
          return b;
        };
        const rename = () => {
          const input = el("input", { class: "q", type: "text", maxlength: 25, value: o.n, "aria-label": t("Renommer") });
          const ok = el("button", { type: "button", onclick: async () => {
            const name = input.value.trim();
            if (!name) return;
            pop.hidden = true;
            if (await change({ type: "av:outfit:rename", id: o.id, name })) { o.n = name; remember("av:outfits", { items: outfits, next: outNext }); paint(); }
          } }, t("Enregistrer"));
          input.addEventListener("keydown", (e) => { if (e.key === "Enter") ok.click(); });
          pop.replaceChildren(input, ok);
          input.focus(); input.select();
        };
        const open = () => {
          if (!pop.hidden) { pop.hidden = true; return; }
          pop.replaceChildren(
            sure(t("Mettre à jour"), async () => { if (await change({ type: "av:outfit:update", id: o.id })) { say(t("Tenue mise à jour ✓")); loadOutfits(); } }),
            el("button", { type: "button", onclick: rename }, t("Renommer")),
            sure(t("Supprimer"), async () => {
              if (await change({ type: "av:outfit:delete", id: o.id })) { outfits = outfits.filter((y) => y.id !== o.id); remember("av:outfits", { items: outfits, next: outNext }); box.remove(); }
            }));
          pop.hidden = false;
        };
        const dots = el("button", { class: "x dots", type: "button", title: t("Plus d'actions"), "aria-label": t("Plus d'actions") + " " + o.n, "aria-haspopup": "true", onclick: open }, window.RSIcons.make("regular-three-dots-horizontal", "14px", document.createTextNode("⋯")));
        const box = el("div", { class: "cell", onfocusout: (e) => { if (e.relatedTarget && !box.contains(e.relatedTarget)) pop.hidden = true; }, onkeydown: (e) => { if (e.key === "Escape") pop.hidden = true; } },
          el("button", Object.assign({ class: "c", type: "button", title: o.n, onclick: (e) => change({ type: "av:outfit:wear", id: o.id }, e.currentTarget) }, warm(() => ({ type: "av:outfit:wear", id: o.id }))),
            el("span", { class: "im" }, okImg(o.i) ? el("img", { src: o.i, alt: "", loading: "lazy", decoding: "async" }) : false), el("b", {}, o.n)),
          dots, pop);
        return box;
      };
      function paint() {
        list.replaceChildren(...outfits.map(cell));
        more.replaceChildren(!outfits.length ? empty(t("Aucune tenue enregistrée.")) : outNext ? el("button", { class: "b", type: "button", onclick: moreOutfits }, t("Voir plus")) : "");
      }
      async function moreOutfits() {
        const r = await send({ type: "av:outfits", cursor: outNext });
        if (!r.ok || cat !== "outfits") return;
        outfits = outfits.concat(r.items); outNext = r.next; paint();
      }
      async function loadOutfits() {
        const old = recall("av:outfits");
        if (old) { outfits = old.items; outNext = old.next; paint(); } else list.replaceChildren(...Array.from({ length: 14 }, () => el("div", { class: "sk" })));
        const r = await send({ type: "av:outfits" });
        if (cat !== "outfits" || !list.isConnected) return;
        if (!r.ok) { if (!old) { list.replaceChildren(); more.replaceChildren(empty(t("Les tenues n'ont pas pu être chargées.") + why(r), loadOutfits)); } return; }
        remember("av:outfits", r);
        outfits = r.items; outNext = r.next; paint();
      }
      loadOutfits();
    }

    // ---------- teinte de peau, échelle ----------
    function openSkin() {
      if (!state) { panel.replaceChildren(empty(t("Chargement…"))); return; }
      panel.replaceChildren(el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Couleur de peau"))),
        el("div", { class: "pal" }, state.palette.map((c) => el("button", { type: "button", class: c.hex === state.color ? "on" : false, title: c.n, "aria-label": c.n, style: "background:#" + c.hex.replace(/[^0-9A-F]/gi, ""), onclick: () => change({ type: "av:color", color: c.id }) })))));
    }
    function openScale() {
      if (!state) { panel.replaceChildren(empty(t("Chargement…"))); return; }
      const rules = state.scaleRules || {};
      const sliders = SCALES.filter(([k]) => rules[k] && state.scales && k in state.scales).map(([k, label]) => {
        const pct = (v) => Math.round(v * 100) + " %";
        const out = el("span", {}, pct(state.scales[k]));
        const input = el("input", { type: "range", min: rules[k].min, max: rules[k].max, step: rules[k].increment || 0.01, "aria-label": t(label) });
        input.value = state.scales[k];
        input.addEventListener("input", () => { out.textContent = pct(Number(input.value)); });
        input.addEventListener("change", () => {
          const v = Number(input.value), scales = { [k]: v };
          if (k === "width") scales.depth = Math.round((1 + v) * 50) / 100; // comme chez Roblox : la profondeur suit la largeur
          change({ type: "av:scales", scales });
        });
        return el("label", { class: "sl" }, el("span", {}, t(label)), input, out);
      });
      panel.replaceChildren(el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Tailles"))),
        sliders.length && state.type === "R15" ? sliders : empty(t("Les tailles se règlent avec un avatar R15."))));
    }

    // ---------- roue des emotes ----------
    function openEmotes() {
      let slots = [], mine = [], pick = 0, next = "";
      const wheel = el("div", { class: "grid wheel" }), list = el("div", { class: "grid" }), more = el("div", { class: "foot" });
      panel.replaceChildren(el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Ta roue d'emotes"))), el("p", { class: "hint" }, t("Choisis une case, puis une emote en dessous.")), wheel),
        list, more);
      const picture = (i) => el("span", { class: "im" }, okImg(i) ? el("img", { src: i, alt: "", loading: "lazy" }) : false);
      function paintWheel() {
        wheel.replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
          const s = slots.find((x) => x.position === n);
          return el("div", { class: "cell" },
            el("button", { class: "c" + (pick === n ? " sel" : ""), type: "button", "aria-pressed": pick === n ? "true" : "false", onclick: () => { pick = pick === n ? 0 : n; paintWheel(); } }, picture(s && s.i), el("b", {}, n + ". " + (s ? s.n : t("Vide")))),
            s ? el("button", { class: "x", type: "button", title: t("Retirer"), "aria-label": t("Retirer") + " " + s.n, onclick: async () => { if (await change({ type: "av:emote:clear", position: n })) loadSlots(); } }, "×") : false);
        }));
      }
      async function put(x, node) {
        const free = [1, 2, 3, 4, 5, 6, 7, 8].find((n) => !slots.some((s) => s.position === n));
        const position = pick || free;
        if (!position) return say(t("Roue pleine : choisis d'abord la case à remplacer."), true);
        if (await change({ type: "av:emote:set", id: x.id, position }, node)) { pick = 0; loadSlots(); }
      }
      const emoteCard = (x) => el("button", { class: "c", type: "button", title: x.n, onclick: (e) => put(x, e.currentTarget) }, picture(x.i), el("b", {}, x.n));
      async function loadSlots() {
        const r = await send({ type: "av:emotes" });
        if (cat !== "emotes" || !wheel.isConnected) return;
        if (!r.ok) return say(t("La roue d'emotes n'a pas pu être chargée.") + why(r), true);
        slots = r.slots; paintWheel();
      }
      async function loadMine(cursor) {
        const r = await send({ type: "av:items", cat: 61, cursor });
        if (cat !== "emotes" || !list.isConnected) return;
        if (!r.ok) { more.replaceChildren(empty(t("L'inventaire n'a pas pu être chargé.") + why(r), () => loadMine(cursor))); return; }
        mine = mine.concat(r.items); next = r.next;
        list.append(...r.items.map(emoteCard));
        more.replaceChildren(!mine.length ? empty(t("Tu n'as pas encore d'emote.")) : next ? el("button", { class: "b", type: "button", onclick: () => loadMine(next) }, t("Voir plus")) : "");
      }
      paintWheel();
      loadSlots();
      loadMine("");
    }

    function view() {
      token++;
      if (cat === "outfits") openOutfits();
      else if (cat === "skin") openSkin();
      else if (cat === "scale") openScale();
      else if (cat === "emotes") openEmotes();
      else openItems();
    }

    const last = recall("av:state");
    if (last) { state = last; paintState(); done(); }
    paintBar();
    view();
    refresh(true);
    // changement fait ailleurs (jeu, téléphone, autre onglet) : relu quand tu reviens sur l'onglet
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !pending) refresh(); });
  };
})();
