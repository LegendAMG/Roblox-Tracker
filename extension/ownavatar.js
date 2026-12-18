// Notre page Avatar, dans l'ordre de celle de Roblox : Récent, Avatars, Corps, Maquillage, Vêtements, Accessoires, Animations.
// L'aperçu 3D (avatar3d.js) et « Porté actuellement » sont à gauche, comme chez Roblox. Rien ne change sur ton compte sans un clic.
// Le cadre de la page vient d'ownpages.js.
(() => {
  "use strict";
  // [nom, catégorie, groupe] — la catégorie est un numéro de type d'objet, ou un mot pour les vues spéciales
  const NAV = [
    ["Récent", [["Récemment ajouté", "recent"]]],
    ["Avatars", [["Achetés", "bundles"], ["Créations", "outfits"]]],
    ["Corps", [["Têtes", 79], ["Têtes classiques", 17], ["Teinte de peau", "skin"], ["Cheveux", 41], ["Torse", 27], ["Bras gauches", 29], ["Bras droits", 28], ["Jambes gauches", 30], ["Jambes droites", 31], ["Échelle", "scale"]]],
    ["Maquillage", [["Visage", 18], ["Cils", 77], ["Sourcils", 76]]],
    ["Vêtements", [["T-shirts", 64, "Parties hautes"], ["Hauts", 65, "Parties hautes"], ["Pulls", 68, "Parties hautes"], ["Vestes", 67, "Vêtements d'extérieur"],
      ["Pantalons", 66, "Bas"], ["Shorts", 69, "Bas"], ["Robes et jupes", 72, "Bas"], ["Chaussure gauche", 70, "Chaussures"], ["Chaussure droite", 71, "Chaussures"],
      ["Chemises classiques", 11, "Classiques"], ["Pantalons classiques", 12, "Classiques"], ["T-shirts classiques", 2, "Classiques"]]],
    ["Accessoires", [["Tête", 8], ["Visage (accessoire)", 42], ["Cou", 43], ["Épaules", 44], ["Devant", 45], ["Dos", 46], ["Taille (accessoire)", 47], ["Matériel", 19]]],
    ["Animations", [["Emotes", "emotes"], ["Marche", 54], ["Course", 53], ["Chute", 50], ["Saut", 52], ["Nage", 55], ["Escalade", 48], ["Repos", 51]]],
  ];
  const SCALES = [["height", "Hauteur"], ["width", "Largeur"], ["head", "Tête"], ["proportion", "Proportions"], ["bodyType", "Type de corps"]];

  const CSS = `
    .av{display:grid;grid-template-columns:minmax(300px,420px) minmax(0,1fr);gap:20px;align-items:start}
    .left{position:sticky;top:56px;min-width:0;max-height:calc(100vh - 64px);overflow:auto;scrollbar-width:thin}
    @media(max-width:1000px){.av{grid-template-columns:1fr}.left{position:static;max-height:none}}
    .bar{border-radius:14px;background:var(--rs-ac,var(--rs-hv2,#393b3d));color:var(--rs-acfg,#fff);margin:0 0 14px;overflow:hidden}
    .top{display:flex;gap:0;overflow-x:auto;scrollbar-width:none}.top::-webkit-scrollbar{display:none}
    .top button{all:unset;box-sizing:border-box;cursor:pointer;flex:none;padding:13px 20px 10px;font-weight:700;font-size:15px;border-bottom:3px solid transparent;opacity:.85}
    .top button:hover{opacity:1}.top button.on{opacity:1;border-bottom-color:currentColor}.top button:focus-visible{outline:2px solid #8fb0ff;outline-offset:-3px}
    .sub{display:flex;flex-direction:column;gap:2px;padding:6px 12px 10px;border-top:1px solid color-mix(in srgb,currentColor 18%,transparent)}
    .sg{display:flex;flex-wrap:wrap;gap:2px 6px;align-items:center}
    .sg>span{width:130px;flex:none;font-size:12px;font-weight:800;opacity:.6;padding-left:8px}
    .sub button{all:unset;cursor:pointer;padding:5px 10px;border-radius:7px;font-size:13px;font-weight:700;opacity:.85}
    .sub button:hover{opacity:1;background:color-mix(in srgb,currentColor 12%,transparent)}.sub button.on{opacity:1;background:color-mix(in srgb,currentColor 20%,transparent)}
    .sub button:focus-visible{outline:2px solid #8fb0ff}
    .tools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 12px}
    .grid{grid-template-columns:repeat(auto-fill,minmax(104px,1fr))!important;gap:12px 10px!important}
    button.c{all:unset;box-sizing:border-box;display:block;cursor:pointer;min-width:0;width:100%;content-visibility:auto;contain-intrinsic-size:auto 150px}
    button.c .im{display:block;position:relative;width:100%;aspect-ratio:1;border-radius:9px;overflow:hidden;background:var(--rs-hv,#2a2c2e)}
    button.c .im img{display:block;width:100%;height:100%;object-fit:cover}
    button.c:hover .im{background:var(--rs-hv2,#393b3d)}button.c:focus-visible .im{outline:2px solid #8fb0ff}
    button.c b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal;overflow:hidden;padding:6px 2px 0;font-size:12px;line-height:1.25;font-weight:700}
    button.c.on .im{box-shadow:inset 0 0 0 2px var(--rs-fg,#fff)}
    button.c.on .im::after{content:"✓";position:absolute;right:5px;top:5px;width:20px;height:20px;border-radius:10px;background:var(--rs-fg,#fff);color:var(--rs-bg,#111);font:800 13px/20px Arial;text-align:center}
    button.c.wait{opacity:.45;cursor:progress}
    .cell{position:relative;min-width:0}
    .x{all:unset;cursor:pointer;position:absolute;right:4px;top:4px;width:18px;height:18px;border-radius:9px;background:rgba(0,0,0,.75);color:#fff;font:700 12px/18px Arial;text-align:center;z-index:1}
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
  `;

  window.RSOwnAvatar = (ctx) => {
    const { host, body, send, el, okImg, empty, why, recall, remember, whenNear, done, orig } = ctx;
    let state = null, ti = 0, cat = NAV[0][1][0][1], busy = false, token = 0;
    let items = [], cursor = "", loading = false, filter = "", outfits = null, outNext = "";

    // la couleur de la barre est celle de ton thème (l'en-tête de Roblox)
    const lumOf = (c) => { const m = /\d+(\.\d+)?/g, v = (String(c).match(m) || []).map(Number); return v.length < 3 ? 0 : (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]) / 255; };
    function accent() {
      const h = document.getElementById("header");
      const c = h ? getComputedStyle(h).backgroundColor : "";
      const a = (String(c).match(/[\d.]+/g) || []).map(Number);
      if (a.length < 3 || (a.length > 3 && a[3] < 0.5)) return;
      host.style.setProperty("--rs-ac", c);
      host.style.setProperty("--rs-acfg", lumOf(c) < 0.55 ? "#fff" : "#16181a");
    }
    accent(); setTimeout(accent, 1500); setTimeout(accent, 5000);

    // l'aperçu 3D cherche « UserAvatar » dans la page : il est posé ici, hors de la partie isolée
    const thumb = el("img", { alt: "", style: "display:none;width:100%;border-radius:12px;background:#2a2c2e" });
    host.append(el("div", { slot: "av" }, el("div", {}, el("div", { id: "UserAvatar" }, thumb))));

    const msg = el("div", { class: "msg", hidden: true, role: "status" });
    const worn = el("div", { class: "worn" });
    const typeRow = el("div", { class: "chips", style: "margin:10px 0 0" });
    const top = el("div", { class: "top" }), sub = el("div", { class: "sub" });
    const panel = el("div");
    body.replaceChildren(el("style", {}, CSS),
      el("div", { class: "hd" }, el("h1", {}, "Avatar"), el("span", { class: "sp" }), el("a", { class: "b", href: "/catalog" }, t("Obtenir plus"))),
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

    // ---------- barre des catégories ----------
    function paintBar() {
      top.replaceChildren(...NAV.map(([name], i) => el("button", { type: "button", class: i === ti ? "on" : false, onclick: () => { if (i !== ti) { ti = i; cat = NAV[i][1][0][1]; paintBar(); view(); } } }, t(name))));
      const rows = [], groups = new Map();
      for (const [name, c, g] of NAV[ti][1]) {
        const b = el("button", { type: "button", class: c === cat ? "on" : false, onclick: () => { cat = c; paintBar(); view(); } }, t(name));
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
      const name = el("input", { class: "q", type: "text", maxlength: 25, placeholder: t("Nom de la tenue (facultatif)") });
      const save = el("button", { class: "b", type: "button", onclick: async () => {
        if (await change({ type: "av:outfit:save", name: name.value })) { name.value = ""; loadOutfits(); }
      } }, t("Enregistrer mon look"));
      name.addEventListener("keydown", (e) => { if (e.key === "Enter") save.click(); });
      const list = el("div", { class: "grid" }), more = el("div", { class: "foot" });
      panel.replaceChildren(el("div", { class: "tools" }, name, save), list, more);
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

    function view() {
      token++;
      if (cat === "outfits") openOutfits();
      else if (cat === "skin") openSkin();
      else if (cat === "scale") openScale();
      else if (cat === "emotes") panel.replaceChildren(empty(t("Les emotes se règlent sur la page de Roblox."), false), el("div", { class: "foot" }, el("a", { class: "b", href: orig }, t("Ouvrir la page Roblox"))));
      else openItems();
    }

    const last = recall("av:state");
    if (last) { state = last; paintState(); done(); }
    paintBar();
    view();
    refresh(true);
    // changement fait ailleurs (jeu, téléphone, autre onglet) : relu quand tu reviens sur l'onglet
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !busy) refresh(); });
  };
})();
