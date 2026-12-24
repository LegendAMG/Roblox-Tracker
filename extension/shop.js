// Ce que la boutique de Roblox a en plus : le panier (le même que celui de Roblox, gardé dans le navigateur), le
// graphique des prix et les revendeurs d'un objet de collection. L'achat reste sur la page de Roblox.
(() => {
  "use strict";
  if (window.RSShop) return;
  const MAX = 20;
  const keyOf = (uid) => "Roblox.AvatarMarketplace.Cart:" + (uid || "");
  const listeners = new Set();
  const changed = () => { for (const f of [...listeners]) f(); };
  function read(uid) {
    try {
      const c = JSON.parse(localStorage.getItem(keyOf(uid)));
      if (c && Array.isArray(c.items)) return c;
    } catch (e) { /* panier illisible : on repart d'un vide */ }
    return { totalPrice: null, currentUserBalance: null, items: [], selectedItems: {}, resellers: {}, purchaseParams: {}, itemDetails: {} };
  }
  const priceOf = (d) => (!d || d.priceStatus === "Free" ? 0 : Number(d.lowestPrice) || Number(d.price) || 0);
  function write(uid, c) {
    for (const k of ["selectedItems", "resellers", "itemDetails", "purchaseParams"]) if (!c[k]) c[k] = {};
    c.totalPrice = c.items.reduce((s, x) => s + priceOf(c.itemDetails[x.itemId]), 0);
    try { localStorage.setItem(keyOf(uid), JSON.stringify(c)); } catch (e) { return false; }
    changed();
    return true;
  }
  const items = (uid) => read(uid).items;
  const has = (uid, type, id) => read(uid).items.some((x) => x.itemId === id && x.itemType === type);
  // « raw » : la ligne telle que le catalogue de Roblox la donne
  function add(uid, raw) {
    const c = read(uid), id = Number(raw && raw.id), type = raw && raw.itemType === "Bundle" ? "Bundle" : "Asset";
    if (!id) return "error";
    if (c.items.some((x) => x.itemId === id && x.itemType === type)) return "ok";
    if (c.items.length >= MAX) return "full";
    c.items.push({ itemId: id, itemType: type, itemName: raw.name || "", addedToCardAt: Date.now(), collectibleItemId: raw.collectibleItemId });
    c.selectedItems = c.selectedItems || {};
    c.itemDetails = c.itemDetails || {};
    c.resellers = c.resellers || {};
    c.selectedItems[type.toLowerCase() + id] = true;
    c.itemDetails[id] = raw;
    c.resellers[id] = [];
    return write(uid, c) ? "ok" : "error";
  }
  function remove(uid, type, id) {
    const c = read(uid);
    c.items = c.items.filter((x) => !(x.itemId === id && x.itemType === type));
    if (c.selectedItems) delete c.selectedItems[String(type).toLowerCase() + id];
    if (c.itemDetails) delete c.itemDetails[id];
    if (c.resellers) delete c.resellers[id];
    write(uid, c);
  }
  addEventListener("storage", (e) => { if (e.key && e.key.startsWith("Roblox.AvatarMarketplace.Cart:")) changed(); });

  const CSS = `
    .cartbtn{position:relative}
    .cartbtn i{font-style:normal;margin-left:6px;min-width:18px;padding:0 5px;border-radius:9px;background:#335fff;color:#fff;font-size:11px;line-height:18px;text-align:center;display:inline-block}
    .cart{position:fixed;right:16px;top:56px;z-index:2147483000;width:min(360px,calc(100vw - 32px));max-height:calc(100vh - 80px);display:flex;flex-direction:column;border-radius:16px;background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);box-shadow:0 12px 40px rgba(0,0,0,.5);padding:14px}
    .cart h2{margin:0 0 8px;font-size:17px;display:flex;justify-content:space-between;align-items:center}
    .cart .l{overflow:auto;display:flex;flex-direction:column;gap:8px}
    .cart .it2{display:flex;gap:10px;align-items:center}
    .cart .it2 img,.cart .it2 u{width:52px;height:52px;border-radius:10px;background:var(--rs-hv2,#393b3d);flex:none;text-decoration:none}
    .cart .it2 span{flex:1;min-width:0;display:flex;flex-direction:column}.cart .it2 a{font-weight:800;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .cart .it2 small{color:var(--rs-mut,#9a9c9e);font-weight:700}
    .cart .tot{display:flex;justify-content:space-between;font-weight:800;margin:12px 0 8px}
    .cart .buy{background:#335fff;border-color:transparent;color:#fff;justify-content:center}
    .add{all:unset;box-sizing:border-box;cursor:pointer;position:absolute;left:8px;right:8px;top:0;margin-top:calc(100% - 44px);height:36px;border-radius:10px;background:rgba(20,21,23,.92);color:#fff;border:1px solid rgba(255,255,255,.16);font:800 12.5px/36px inherit;text-align:center;opacity:0;transition:opacity .12s}
    .cell:hover .add,.add:focus-visible,.add.in{opacity:1}
    .add.in{background:#335fff;border-color:transparent}
    .cell{position:relative;min-width:0;display:flex;flex-direction:column}.cell>.c{flex:1}
    .chart{margin:0 0 6px}
    .chart svg{display:block;width:100%;height:auto;overflow:visible}
    .chart text{fill:var(--rs-mut,#9a9c9e);font-size:11px}
    .tip{min-height:18px;font-size:12px;font-weight:700;color:var(--rs-mut,#9a9c9e)}
  `;
  const style = (el) => el("style", {}, CSS);

  // bouton « panier » et sa fenêtre
  function cartButton(ctx) {
    const { el, uid, num, slug, okImg, send } = ctx;
    const count = el("i", {}), btn = el("button", { class: "b cartbtn", type: "button", "aria-expanded": "false" }, window.RSIcons.make("regular-shopping-basket", "17px"), t("Panier"), count);
    const holder = el("span", { style: "display:contents" }, btn);
    let panel = null, icons = {};
    const close = () => { if (panel) panel.remove(); panel = null; btn.setAttribute("aria-expanded", "false"); };
    function paint() {
      const list = items(uid);
      count.textContent = String(list.length);
      count.hidden = !list.length;
      if (!panel) return;
      const c = read(uid);
      const rows = list.map((x) => {
        const d = (c.itemDetails || {})[x.itemId], key = x.itemType + x.itemId;
        return el("div", { class: "it2" }, okImg(icons[key]) ? el("img", { src: icons[key], alt: "" }) : el("u"),
          el("span", {}, el("a", { href: (x.itemType === "Bundle" ? "/bundles/" : "/catalog/") + x.itemId + "/" + slug(x.itemName || "x") }, x.itemName || String(x.itemId)), el("small", {}, d ? window.RSIcons.robux("R$ " + num(priceOf(d))) : "")),
          d ? buy(ctx, { kind: x.itemType === "Bundle" ? "bundle" : "asset", id: x.itemId, price: priceOf(d), resale: Number(d.lowestPrice) > 0 && !(d.unitsAvailableForConsumption > 0), cls: "b", done: () => setTimeout(() => remove(uid, x.itemType, x.itemId), 1500) }) : false,
          el("button", { class: "b", type: "button", "aria-label": t("Retirer") + " " + x.itemName, onclick: () => remove(uid, x.itemType, x.itemId) }, "×"));
      });
      panel.replaceChildren(el("h2", {}, t("Panier") + " (" + list.length + ")", el("button", { class: "b", type: "button", onclick: close }, t("Fermer"))),
        el("div", { class: "l" }, rows.length ? rows : el("small", {}, t("Ton panier est vide."))),
        list.length ? el("div", { class: "tot" }, el("span", {}, t("Total")), el("span", {}, window.RSIcons.robux("R$ " + num(c.totalPrice || 0)))) : false);
    }
    async function pictures() {
      const need = items(uid).filter((x) => !icons[x.itemType + x.itemId]);
      if (!need.length) return;
      const r = await send({ type: "page:thumbs", items: need.map((x) => ({ id: x.itemId, type: x.itemType })) });
      if (r.ok) { Object.assign(icons, r.icons); paint(); }
    }
    btn.addEventListener("click", () => {
      if (panel) return close();
      panel = el("div", { class: "cart", role: "dialog", "aria-label": t("Panier") });
      holder.append(panel);
      btn.setAttribute("aria-expanded", "true");
      paint();
      pictures();
    });
    const listen = () => { if (btn.isConnected) { paint(); pictures(); } else listeners.delete(listen); };
    listeners.add(listen);
    paint();
    return holder;
  }

  // bouton « Ajouter / Retirer du panier » ; « cls » : « add » sur une carte, « b » sur une fiche
  function toggle(ctx, raw, cls) {
    const { el, uid } = ctx, type = raw.itemType === "Bundle" ? "Bundle" : "Asset";
    const b = el("button", { type: "button", class: cls });
    function paint() {
      const in_ = has(uid, type, raw.id);
      b.textContent = in_ ? t("Retirer du panier") : cls === "add" ? t("Ajouter") : t("Ajouter au panier");
      b.classList.toggle("in", in_);
    }
    b.addEventListener("click", (e) => {
      e.preventDefault(); e.stopPropagation();
      if (has(uid, type, raw.id)) return remove(uid, type, raw.id);
      const r = add(uid, raw);
      if (r === "full") { b.textContent = t("Panier plein"); setTimeout(paint, 2000); }
    });
    const listen = () => { if (b.isConnected) paint(); else listeners.delete(listen); }; // carte redessinée : on l'oublie
    listeners.add(listen);
    paint();
    return b;
  }

  // graphique des prix : une courbe (prix moyen de revente), les volumes à part en dessous, jamais deux échelles
  function chart(ctx, data) {
    const { el, num } = ctx;
    const NS = "http://www.w3.org/2000/svg";
    const svg = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
    const box = el("div", { class: "chart" }), plot = el("div"), tip = el("div", { class: "tip" });
    const span = el("select", { "aria-label": t("Période") }, [[30, t("30 jours")], [90, t("90 jours")], [180, t("180 jours")], [365, t("1 an")]].map(([v, l]) => el("option", { value: v, selected: v === 180 }, l)));
    const day = (v) => new Date(v).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" });
    function draw() {
      const from = Date.now() - Number(span.value) * 86400000;
      const pts = data.price.filter((p) => p[0] >= from).sort((a, b) => a[0] - b[0]);
      const vol = new Map(data.volume.map((p) => [p[0], p[1]]));
      tip.textContent = "";
      if (pts.length < 2) { plot.replaceChildren(el("div", { class: "tip" }, t("Pas assez de ventes sur cette période."))); return; }
      const W = 1200, H = 190, L = 52, R = 8, VH = 34;
      const min = Math.min(...pts.map((p) => p[1])), max = Math.max(...pts.map((p) => p[1])), pad = (max - min) * 0.08 || 1;
      const lo = Math.max(0, min - pad), hi = max + pad, t0 = pts[0][0], t1 = pts[pts.length - 1][0];
      const x = (v) => L + ((v - t0) / (t1 - t0 || 1)) * (W - L - R), y = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 24);
      const root = svg("svg", { viewBox: "0 0 " + W + " " + (H + VH + 6), role: "img", "aria-label": t("Prix moyen de revente") });
      for (let i = 0; i < 3; i++) {
        const v = lo + ((hi - lo) * i) / 2;
        root.append(svg("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: "currentColor", "stroke-opacity": ".12" }));
        const label = svg("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end" });
        label.textContent = v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1000 ? Math.round(v / 1000) + "K" : String(Math.round(v));
        root.append(label);
      }
      for (const [v, anchor] of [[t0, "start"], [t1, "end"]]) {
        const label = svg("text", { x: x(v), y: H - 2, "text-anchor": anchor });
        label.textContent = day(v);
        root.append(label);
      }
      root.append(svg("path", { d: pts.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join(""), fill: "none", stroke: "#2fbf6b", "stroke-width": "2", "stroke-linejoin": "round" }));
      const vmax = Math.max(1, ...pts.map((p) => vol.get(p[0]) || 0)), bw = Math.max(1, (W - L - R) / pts.length - 1);
      for (const p of pts) {
        const h = ((vol.get(p[0]) || 0) / vmax) * VH;
        if (h) root.append(svg("rect", { x: x(p[0]) - bw / 2, y: H + 6 + VH - h, width: bw, height: h, fill: "currentColor", "fill-opacity": ".3" }));
      }
      const hair = svg("line", { y1: 8, y2: H + 6 + VH, stroke: "currentColor", "stroke-opacity": ".5", visibility: "hidden" }), dot = svg("circle", { r: 4, fill: "#2fbf6b", visibility: "hidden" });
      root.append(hair, dot);
      root.addEventListener("pointermove", (e) => {
        const box2 = root.getBoundingClientRect(), at = ((e.clientX - box2.left) / box2.width) * W;
        const p = pts.reduce((best, q) => (Math.abs(x(q[0]) - at) < Math.abs(x(best[0]) - at) ? q : best), pts[0]);
        hair.setAttribute("x1", x(p[0])); hair.setAttribute("x2", x(p[0]));
        dot.setAttribute("cx", x(p[0])); dot.setAttribute("cy", y(p[1]));
        hair.setAttribute("visibility", "visible"); dot.setAttribute("visibility", "visible");
        tip.textContent = day(p[0]) + " · R$ " + num(p[1]) + " · " + num(vol.get(p[0]) || 0) + " " + t("vendus");
      });
      root.addEventListener("pointerleave", () => { hair.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.textContent = ""; });
      plot.replaceChildren(root);
    }
    span.addEventListener("change", draw);
    box.append(el("div", { class: "hd" }, el("h2", {}, t("Graphique des prix")), el("span", { class: "sp" }), span), plot, tip);
    draw();
    return box;
  }

  // « Acheter sur Roblox » depuis le panier : sur la page de Roblox, on ouvre son panier (ouvrir n'achète rien)
  if (location.hash === "#rscart") {
    let tries = 0;
    const timer = setInterval(() => {
      const icon = document.querySelector("button.shopping-cart-btn");
      if (icon) { clearInterval(timer); icon.click(); }
      else if (++tries > 40) clearInterval(timer);
    }, 250);
  }

  // bouton d'achat : un premier clic montre le prix, le second achète. « isTrusted » : seul un vrai clic de ta part compte.
  const robux = (s) => window.RSIcons.robux(s);
  const amount = (n) => Number(n).toLocaleString();
  function buy(ctx, spec) {
    const { el, send } = ctx;
    const face = () => (spec.price === 0 ? t("Obtenir") : robux(t("Acheter") + " R$ " + amount(spec.price)));
    let armed = 0;
    const err = el("small", { style: "display:block;max-width:320px;color:#ff8a84;font-weight:700", role: "status" });
    const btn = el("button", { class: spec.cls || "b buy", type: "button" }, face());
    const reset = () => { armed = 0; btn.style.background = btn.style.color = ""; btn.replaceChildren(face()); };
    btn.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (!e.isTrusted) return;
      err.textContent = "";
      if (!armed) {
        armed = setTimeout(reset, 5000);
        btn.style.background = "#e0443e"; btn.style.color = "#fff";
        btn.replaceChildren(spec.price === 0 ? t("Confirmer ?") : robux(t("Confirmer") + " : R$ " + amount(spec.price)));
        return;
      }
      clearTimeout(armed); armed = 0;
      btn.disabled = true; btn.textContent = t("Achat…");
      const r = await send({ type: "act:buy", kind: spec.kind, id: spec.id, price: spec.price, resale: !!spec.resale, instance: spec.instance || "" });
      if (r.ok) { btn.textContent = t("Acheté ✓"); btn.style.background = btn.style.color = ""; if (spec.done) spec.done(); return; }
      btn.disabled = false; reset();
      err.textContent = r.error || t("Roblox a refusé l'achat.");
    });
    return el("span", { style: "display:inline-flex;flex-direction:column;gap:4px;align-items:flex-start" }, btn, err);
  }

  window.RSShop = { items, has, add, remove, toggle, cartButton, chart, style, buy };
})();
