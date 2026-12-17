// Notre page Avatar : ce que tu portes, tes objets, tes tenues et ton corps. L'aperçu 3D (avatar3d.js) se place à gauche.
// Rien ne change sur ton compte sans un clic de ta part. Le cadre de la page vient d'ownpages.js.
(() => {
  "use strict";
  const CATS = [
    ["Accessoires", [["Cheveux", 41], ["Tête", 8], ["Visage (accessoire)", 42], ["Cou", 43], ["Épaules", 44], ["Devant", 45], ["Dos", 46], ["Taille", 47]]],
    ["Vêtements", [["Chemises classiques", 11], ["Pantalons classiques", 12], ["T-shirts classiques", 2], ["T-shirts", 64], ["Hauts", 65], ["Pulls", 68], ["Vestes", 67], ["Pantalons", 66], ["Shorts", 69], ["Robes et jupes", 72], ["Chaussure gauche", 70], ["Chaussure droite", 71]]],
    ["Corps", [["Têtes animées", 79], ["Têtes", 17], ["Visages", 18], ["Sourcils", 76], ["Cils", 77]]],
    ["Packs", [["Packs", "bundles"]]],
    ["Matériel", [["Matériel", 19]]],
    ["Animations", [["Course", 53], ["Marche", 54], ["Saut", 52], ["Chute", 50], ["Repos", 51], ["Nage", 55], ["Escalade", 48], ["Humeur", 78]]],
  ];
  const SCALES = [["height", "Hauteur"], ["width", "Largeur"], ["head", "Tête"], ["proportion", "Proportions"], ["bodyType", "Type de corps"]];

  const CSS = `
    .av{display:grid;grid-template-columns:minmax(300px,400px) minmax(0,1fr);gap:18px;align-items:start}
    .left{position:sticky;top:56px;min-width:0}
    @media(max-width:1000px){.av{grid-template-columns:1fr}.left{position:static}}
    .tabs{display:flex;gap:8px;margin:0 0 14px}
    .worn{display:flex;flex-wrap:wrap;gap:8px}
    .w{position:relative;width:66px;height:66px;border-radius:10px;background:var(--rs-hv2,#393b3d);overflow:hidden}
    .w img{display:block;width:100%;height:100%;object-fit:cover}
    .x{all:unset;cursor:pointer;position:absolute;right:3px;top:3px;width:18px;height:18px;border-radius:9px;background:rgba(0,0,0,.72);color:#fff;font:700 12px/18px Arial;text-align:center}
    .x:hover,.x.ask{background:#e0443e}.x.ask{width:auto;padding:0 7px}.x:focus-visible{outline:2px solid #8fb0ff}
    button.c{all:unset;box-sizing:border-box;display:block;cursor:pointer;min-width:0;width:100%;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:2px solid var(--rs-bd,#3a3d40);overflow:hidden;padding:0 0 8px;content-visibility:auto;contain-intrinsic-size:auto 200px}
    button.c:hover{border-color:var(--rs-mut,#9a9c9e)}button.c:focus-visible{outline:2px solid #8fb0ff}
    button.c.on{border-color:#35c759}
    button.c.on .im::after{content:"✓";position:absolute;right:6px;top:6px;width:22px;height:22px;border-radius:11px;background:#35c759;color:#0b1f10;font:800 14px/22px Arial;text-align:center}
    button.c.wait{opacity:.45;cursor:progress}
    .cell{position:relative;min-width:0}.cell>.x{right:8px;top:8px}
    .msg{position:sticky;top:52px;z-index:3;margin:0 0 10px;padding:9px 14px;border-radius:10px;background:var(--rs-hv2,#393b3d);font-weight:700}
    .msg.err{background:#4a2320;color:#ffb4ae}
    .pal{display:flex;flex-wrap:wrap;gap:7px}
    .pal button{all:unset;cursor:pointer;width:30px;height:30px;border-radius:15px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
    .pal button.on{outline:3px solid #35c759;outline-offset:1px}.pal button:focus-visible{outline:3px solid #8fb0ff}
    .sl{display:grid;grid-template-columns:130px minmax(0,1fr) 52px;gap:12px;align-items:center;margin:8px 0;font-weight:700}
    .sl input{padding:0;background:transparent;border:0}
  `;

  window.RSOwnAvatar = (ctx) => {
    const { host, body, send, el, okImg, empty, why, recall, remember, whenNear, done } = ctx;
    let state = null, tab = "items", group = 0, cat = CATS[0][1][0][1], busy = false, token = 0;
    let items = [], cursor = "", loading = false, filter = "", outfits = null, outNext = "";

    // l'aperçu 3D cherche « UserAvatar » dans la page : il est posé ici, hors de la partie isolée
    const thumb = el("img", { alt: "", style: "display:none;width:100%;border-radius:12px;background:#2a2c2e" });
    host.append(el("div", { slot: "av" }, el("div", {}, el("div", { id: "UserAvatar" }, thumb))));

    const msg = el("div", { class: "msg", hidden: true, role: "status" });
    const worn = el("div", { class: "worn" }), count = el("span", { class: "sp" });
    const panel = el("div");
    const tabs = [["items", "Objets"], ["outfits", "Tenues"], ["body", "Corps"]].map(([k, l]) => el("button", { class: "b", type: "button", "data-k": k, onclick: () => { tab = k; open(); } }, t(l)));
    body.replaceChildren(el("style", {}, CSS), el("div", { class: "hd" }, el("h1", {}, "Avatar"), el("span", { class: "sp" }), el("a", { class: "b", href: "/catalog" }, "Marketplace")),
      el("div", { class: "av" }, el("div", { class: "left" }, el("slot", { name: "av" })),
        el("div", {}, msg, el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Porté actuellement")), count), worn), el("div", { class: "tabs" }, tabs), panel)));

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
      marks();
    }
    function setState(s) {
      state = s;
      remember("av:state", s);
      paintState();
      if (tab === "body") open();
    }
    // un changement à la fois ; la réponse contient ce que tu portes maintenant
    async function change(m, node) {
      if (busy) return false;
      busy = true;
      if (node) node.classList.add("wait");
      say(t("Changement en cours…"));
      const r = await send(m);
      busy = false;
      if (node) node.classList.remove("wait");
      if (r.state) setState(r.state);
      if (r.ok) { say(""); return true; }
      say((r.error && r.error !== "extension" ? r.error : t("Roblox a refusé ce changement.")), true);
      refresh();
      return false;
    }
    async function refresh(first) {
      const r = await send({ type: "av:state" });
      done();
      if (r.ok) setState(r);
      else if (first && !state) say(t("Ton avatar n'a pas pu être chargé.") + why(r), true);
    }

    // ---------- objets ----------
    let grid = null, foot = null, chips = null, sentinel = null, check = null;
    const match = (x) => !filter || x.n.toLowerCase().includes(filter);
    function itemCard(x) {
      const bundle = x.kind === "bundle";
      return el("button", { class: "c", type: "button", title: x.n, "data-id": x.id, "data-kind": x.kind, onclick: (e) => {
        const b = e.currentTarget;
        change(b.classList.contains("on") ? { type: "av:remove", id: x.id } : { type: "av:wear", id: x.id, bundle }, b);
      } }, el("span", { class: "im" }, okImg(x.i) ? el("img", { src: x.i, alt: "", loading: "lazy", decoding: "async" }) : false), el("b", {}, x.n));
    }
    function paintItems() {
      grid.replaceChildren(...items.filter(match).map(itemCard));
      foot.replaceChildren(!loading && !grid.childElementCount ? empty(filter ? t("Aucun objet de ce nom parmi ceux chargés.") : t("Rien dans cette catégorie.")) : "");
      marks();
    }
    function paintChips() {
      chips.replaceChildren(
        el("div", { class: "chips" }, CATS.map(([name], i) => el("button", { type: "button", class: "b" + (i === group ? " on" : ""), onclick: () => { group = i; cat = CATS[i][1][0][1]; loadItems(); } }, t(name)))),
        CATS[group][1].length > 1 ? el("div", { class: "chips" }, CATS[group][1].map(([name, c]) => el("button", { type: "button", class: "b" + (c === cat ? " on" : ""), onclick: () => { cat = c; loadItems(); } }, t(name)))) : "");
    }
    async function loadItems() {
      const mine = ++token, key = "av:items:" + cat;
      cursor = ""; loading = true; items = [];
      paintChips();
      const old = recall(key);
      foot.replaceChildren();
      if (old) { items = old.items; paintItems(); } else grid.replaceChildren(...Array.from({ length: 12 }, () => el("div", { class: "sk" })));
      const r = await send({ type: "av:items", cat });
      if (mine !== token || tab !== "items") return;
      loading = false;
      if (!r.ok) { if (!old) { grid.replaceChildren(); foot.replaceChildren(empty(t("L'inventaire n'a pas pu être chargé.") + why(r), loadItems)); } return; }
      remember(key, r);
      items = r.items; cursor = r.next;
      if (!old || JSON.stringify(old.items.map((x) => x.id)) !== JSON.stringify(items.map((x) => x.id))) paintItems();
      check();
    }
    async function nextItems() {
      if (tab !== "items" || loading || !cursor || items.length >= 1000) return;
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
      chips = el("div"); grid = el("div", { class: "grid" }); foot = el("div"); sentinel = el("div", { class: "more" });
      panel.replaceChildren(chips, el("div", { class: "hd" }, find), grid, foot, sentinel);
      check = whenNear(sentinel, nextItems);
      loadItems();
    }

    // ---------- tenues ----------
    function openOutfits() {
      const name = el("input", { class: "q", type: "text", maxlength: 25, placeholder: t("Nom de la tenue (facultatif)") });
      const save = el("button", { class: "b", type: "button", onclick: async () => {
        if (await change({ type: "av:outfit:save", name: name.value })) { name.value = ""; loadOutfits(); }
      } }, t("Enregistrer mon look"));
      name.addEventListener("keydown", (e) => { if (e.key === "Enter") save.click(); });
      const list = el("div", { class: "grid" }), more = el("div", { class: "foot" });
      panel.replaceChildren(el("div", { class: "hd" }, name, save), list, more);
      const cell = (o) => {
        const del = el("button", { class: "x", type: "button", title: t("Supprimer"), "aria-label": t("Supprimer") + " " + o.n, onclick: async () => {
          if (!del.classList.contains("ask")) {
            del.classList.add("ask"); del.textContent = t("Supprimer ?");
            setTimeout(() => { del.classList.remove("ask"); del.textContent = "×"; }, 3000);
            return;
          }
          if (await change({ type: "av:outfit:delete", id: o.id })) { outfits = outfits.filter((y) => y.id !== o.id); remember("av:outfits", { items: outfits, next: outNext }); box.remove(); }
        } }, "×");
        const box = el("div", { class: "cell" },
          el("button", { class: "c", type: "button", title: o.n, onclick: (e) => change({ type: "av:outfit:wear", id: o.id }, e.currentTarget) },
            el("span", { class: "im" }, okImg(o.i) ? el("img", { src: o.i, alt: "", loading: "lazy", decoding: "async" }) : false), el("b", {}, o.n)),
          del);
        return box;
      };
      function paint() {
        list.replaceChildren(...outfits.map(cell));
        more.replaceChildren(!outfits.length ? empty(t("Aucune tenue enregistrée.")) : outNext ? el("button", { class: "b", type: "button", onclick: moreOutfits }, t("Voir plus")) : "");
      }
      async function moreOutfits() {
        const r = await send({ type: "av:outfits", cursor: outNext });
        if (!r.ok || tab !== "outfits") return;
        outfits = outfits.concat(r.items); outNext = r.next; paint();
      }
      async function loadOutfits() {
        const old = recall("av:outfits");
        if (old) { outfits = old.items; outNext = old.next; paint(); } else list.replaceChildren(...Array.from({ length: 12 }, () => el("div", { class: "sk" })));
        const r = await send({ type: "av:outfits" });
        if (tab !== "outfits" || !list.isConnected) return;
        if (!r.ok) { if (!old) { list.replaceChildren(); more.replaceChildren(empty(t("Les tenues n'ont pas pu être chargées.") + why(r), loadOutfits)); } return; }
        remember("av:outfits", r);
        outfits = r.items; outNext = r.next; paint();
      }
      loadOutfits();
    }

    // ---------- corps ----------
    function openBody() {
      if (!state) { panel.replaceChildren(empty(t("Chargement…"))); return; }
      const type = el("div", { class: "chips" }, ["R6", "R15"].map((v) => el("button", { type: "button", class: "b" + (state.type === v ? " on" : ""), onclick: () => { if (state.type !== v) change({ type: "av:type", value: v }); } }, v)));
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
      const colors = el("div", { class: "pal" }, state.palette.map((c) => el("button", { type: "button", class: c.hex === state.color ? "on" : false, title: c.n, "aria-label": c.n, style: "background:#" + c.hex.replace(/[^0-9A-F]/g, ""), onclick: () => change({ type: "av:color", color: c.id }) })));
      panel.replaceChildren(
        el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Type d'avatar"))), type),
        sliders.length && state.type === "R15" ? el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Tailles"))), sliders) : "",
        el("div", { class: "sec" }, el("div", { class: "hd" }, el("h2", {}, t("Couleur de peau"))), colors));
    }

    function open() {
      token++;
      for (const b of tabs) b.classList.toggle("on", b.dataset.k === tab);
      if (tab === "items") openItems(); else if (tab === "outfits") openOutfits(); else openBody();
    }

    const last = recall("av:state");
    if (last) { state = last; paintState(); done(); }
    open();
    refresh(true);
    // changement fait ailleurs (jeu, téléphone, autre onglet) : relu quand tu reviens sur l'onglet
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !busy) refresh(); });
  };
})();
