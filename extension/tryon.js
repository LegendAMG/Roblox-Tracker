// Essayage au Marketplace : en passant la souris sur un objet, ton avatar apparaît avec cet objet (il remplace ce que tu portes du même type).
// Le rendu est fait par Roblox ; rien n'est équipé, ton avatar ne change pas.
(() => {
  "use strict";
  if (window.__rsTryOn) return;
  window.__rsTryOn = true;

  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false })); } catch (e) { res({ ok: false }); }
  });
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === false || v == null) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    e.append(...kids.flat().filter((x) => x !== false && x != null && x !== ""));
    return e;
  }
  const CSS = `
    :host{all:initial;position:fixed;z-index:2147482000;display:block;width:260px;pointer-events:none}
    *{box-sizing:border-box}
    .c{background:var(--rs-bg,#1c1e20);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-radius:14px;overflow:hidden;box-shadow:0 12px 36px rgba(0,0,0,.55);font:13px/1.35 "Builder Sans",Arial,sans-serif}
    .im{position:relative;width:260px;height:260px;background:var(--rs-hv,#2a2c2e);display:flex;align-items:center;justify-content:center}
    .im img{display:block;width:100%;height:100%;object-fit:contain}
    .sp{width:34px;height:34px;border-radius:50%;border:4px solid var(--rs-hv2,#393b3d);border-top-color:var(--rs-fg,#f2f4f5);animation:r .8s linear infinite}
    @keyframes r{to{transform:rotate(360deg)}}
    .tx{padding:9px 12px 11px}
    .tx b{display:block;font-size:13px;font-weight:800}
    .tx small{display:block;margin-top:2px;color:var(--rs-mut,#9a9c9e);font-size:12px;overflow-wrap:anywhere}
    .err{padding:0 14px;text-align:center;color:var(--rs-mut,#9a9c9e);font-size:12px}
  `;

  let opts = {};
  // seulement sur le Marketplace : pas dans l'éditeur d'avatar (qui a son propre aperçu), ni sur les autres pages
  const onPage = () => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:catalog|marketplace|bundles)(?:\/|$)/i.test(location.pathname) || (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:discover|search)/i.test(location.pathname) && !!document.querySelector(".catalog-item-container"));
  const on = () => opts.tryOn !== false && onPage();
  const cur = { host: null, key: "", timer: 0, token: 0 };
  const memo = new Map(); // « Asset:123 » → réponse (reprise tout de suite si on repasse dessus)
  function close() {
    clearTimeout(cur.timer); cur.token++;
    if (cur.host) cur.host.remove();
    cur.host = null; cur.key = "";
  }
  function place(anchor) {
    const host = cur.host;
    if (!host || !anchor.isConnected) return;
    const a = anchor.getBoundingClientRect(), h = host.offsetHeight || 330, w = 260;
    const left = a.right + 10 + w <= innerWidth - 8 ? a.right + 10 : Math.max(8, a.left - 10 - w);
    host.style.left = left + "px";
    host.style.top = Math.max(8, Math.min(a.top, innerHeight - h - 8)) + "px";
  }
  function note(d) {
    if (d.unsupported) return [t("Pas d'aperçu pour cet objet"), d.anim ? t("Les animations ne se voient pas sur une image.") : ""];
    if (d.worn) return [t("Tu le portes déjà"), ""];
    if (d.replaced && d.replaced.length) return [t("Remplace : ") + d.replaced.map((x) => x.name).filter(Boolean).join(", "), ""];
    return [t("S'ajoute à ta tenue"), ""];
  }
  function draw(box, d, anchor) {
    const [line, sub] = d ? note(d) : [t("Chargement de ton avatar…"), ""];
    const im = d && d.img ? el("img", { src: d.img, alt: "" }) : d ? el("div", { class: "err" }, line) : el("div", { class: "sp" });
    box.replaceChildren(el("div", { class: "im" }, im),
      el("div", { class: "tx" }, el("b", {}, t("Toi avec cet objet")), el("small", {}, d && !d.img ? sub : line + (sub ? " · " + sub : ""))));
    place(anchor);
  }
  function open(kind, id, anchor, key) {
    close();
    const host = el("div", { id: "rsuivi-tryon", class: "rs-themed" });
    const root = host.attachShadow({ mode: "open" });
    const box = el("div", { class: "c" });
    root.append(el("style", {}, CSS), box);
    cur.host = host; cur.key = key;
    const token = ++cur.token;
    const have = memo.get(key);
    draw(box, have || null, anchor);
    document.body.append(host);
    if (window.RS && RS.retheme) RS.retheme();
    place(anchor);
    if (have) return;
    send({ type: "tryon:get", kind, id }).then((r) => {
      if (token !== cur.token) return;
      const d = r.ok ? r : { unsupported: true, errText: true };
      if (!r.ok) { box.replaceChildren(el("div", { class: "im" }, el("div", { class: "err" }, t("Aperçu indisponible pour le moment (Roblox ne répond pas)."))), el("div", { class: "tx" }, el("b", {}, t("Toi avec cet objet")))); place(anchor); return; }
      memo.set(key, d);
      if (memo.size > 60) memo.delete(memo.keys().next().value);
      draw(box, d, anchor);
    });
  }

  // les cartes d'objets du Marketplace (et des autres pages qui les reprennent)
  const LINK = "a.item-card-link, .item-card-container a[href], .catalog-item-container a[href]";
  function itemOf(target) {
    const a = target && target.closest ? target.closest(LINK) : null;
    if (!a) return null;
    const m = /\/(catalog|bundles)\/(\d+)/.exec(a.getAttribute("href") || "");
    return m ? { kind: m[1] === "bundles" ? "Bundle" : "Asset", id: Number(m[2]), anchor: a.closest(".item-card-container, .catalog-item-container") || a } : null;
  }
  const real = (e) => (e.composedPath && e.composedPath()[0]) || e.target;
  document.addEventListener("mouseover", (e) => {
    if (!on()) return;
    const it = itemOf(real(e));
    if (!it) return;
    const key = it.kind + ":" + it.id;
    if (cur.key === key && cur.host) { clearTimeout(cur.timer); return; }
    clearTimeout(cur.timer);
    cur.timer = setTimeout(() => open(it.kind, it.id, it.anchor, key), 380);
  }, true);
  document.addEventListener("mouseout", (e) => {
    const it = itemOf(real(e));
    if (!it) return;
    const to = itemOf(e.relatedTarget);
    if (to && to.kind === it.kind && to.id === it.id) return; // reste sur la même carte
    clearTimeout(cur.timer);
    cur.timer = setTimeout(close, 60);
  }, true);
  addEventListener("scroll", () => { if (cur.host) close(); }, { passive: true });
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  try {
    chrome.storage.local.get("opts").then((r) => { opts = r.opts || {}; if (!on()) close(); }, () => {});
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { opts = ch.opts.newValue || {}; if (!on()) close(); } });
  } catch (e) { /* extension rechargée */ }
})();
