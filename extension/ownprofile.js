// Profils (le tien et ceux des autres) : page à nous, affichée tout de suite (cases grises puis les données dès qu'elles arrivent).
// Les données viennent des mêmes services publics de Roblox que sa page ; le dernier état vu de chaque profil est gardé sur ton PC.
// Si une option est coupée, la page de Roblox reste. « ?rs=orig » force la page de Roblox.
(() => {
  "use strict";
  if (window.__rsProf) return;
  window.__rsProf = true;

  const html = document.documentElement;
  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false })); } catch (e) { res({ ok: false, error: "extension" }); }
  });
  let opts = {}, optsReady = false;

  // ---------- préchargement : le survol d'un lien de profil prépare ses données avant le clic ----------
  const warmed = new Map();
  document.addEventListener("mouseover", (ev) => {
    if (!optsReady || opts.ownProfile === false) return;
    let a = null;
    for (const n of ev.composedPath ? ev.composedPath() : []) { if (n && n.tagName === "A" && n.href) { a = n; break; } }
    const m = a && /\/users\/(\d+)\/profile/.exec(a.getAttribute("href") || "");
    if (!m) return;
    const uid = Number(m[1]);
    saveHint(a, uid);
    if (Date.now() - (warmed.get(uid) || 0) < 50000) return;
    warmed.set(uid, Date.now());
    send({ type: "profile:fast", uid });
    send({ type: "profile:extra", uid });
    // le reste (amis, tenue) seulement si la souris reste dessus, pour ne pas bombarder Roblox en balayant une liste
    const link = a;
    setTimeout(() => { if (link.matches(":hover")) { send({ type: "profile:friends", uid }); send({ type: "profile:info", uid }); } }, 180);
    if (!window.__rsProfile && opts.spaProfile !== false) (window.requestIdleCallback || setTimeout)(() => ensureScripts());
  }, { passive: true });
  // nom et photo vus sur le lien cliqué : le profil s'ouvre tout de suite avec eux, le reste arrive ensuite
  function saveHint(a, uid) {
    try {
      const box = a.closest("li,[class*=tile],[class*=card],.fr,div") || a;
      const img = a.querySelector("img") || box.querySelector("img");
      const src = img && (img.currentSrc || img.src) || "";
      const nm = a.querySelector("b,[class*=name]") || box.querySelector("b,[class*=name]");
      let d = ((nm && nm.textContent) || a.getAttribute("aria-label") || (a.innerText || "").split("\n")[0] || "").replace(/\s+/g, " ").trim();
      if (d.length > 40) d = "";
      sessionStorage.setItem("rsHint", JSON.stringify({ id: uid, d, h: /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(src) ? src : "", t: Date.now() }));
    } catch (e) { /* pas de stockage */ }
  }
  const readHint = (uid) => { try { const h = JSON.parse(sessionStorage.getItem("rsHint") || "null"); return h && h.id === uid && Date.now() - h.t < 20000 && h.d ? h : null; } catch (e) { return null; } };
  document.addEventListener("mousedown", (ev) => {
    for (const n of ev.composedPath ? ev.composedPath() : []) {
      if (n && n.tagName === "A" && n.href) { const m = /\/users\/(\d+)\/profile/.exec(n.getAttribute("href") || ""); if (m) saveHint(n, Number(m[1])); return; }
    }
  }, { capture: true, passive: true });

  const parseProf = (p) => /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/users\/(\d+)\/profile\/?$/i.exec(p);
  const pm = parseProf(location.pathname);
  const direct = !!pm && !/[?&]rs=orig\b/.test(location.search); // page ouverte directement sur un profil
  let UID = pm ? Number(pm[1]) : 0;
  let wrap = null, host = null, root = null, ui = {}, P = null, built = false, active = false, snapAll = {}, myId = 0, fails = 0, prevTitle = "", ensuring = false;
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
    chev: '<path d="m9 6 6 6-6 6"/>',
    more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
    ok: '<path d="m4 12.5 5 5L20 6.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    vf: '<path d="M12 2.5 14.6 5l3.6-.2.9 3.5 3 2-1.4 3.3 1.4 3.3-3 2-.9 3.5-3.600-.2L12 21.500 9.400 19l-3.600.2-.9-3.500-3-2L3.300 10.400 1.900 7.100l3-2 .9-3.500L9.400 5z" fill="currentColor" stroke="none"/><path d="m8.500 12.200 2.500 2.500 4.500-5" stroke="#fff" stroke-width="2.200"/>',
  };
  const okImg = (u) => typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.(rbxcdn\.com|roblox\.com)\//i.test(u);
  const num = (n) => (n == null ? "—" : Number(n).toLocaleString(RS.locale()));
  const fmtDate = (v) => (v ? new Date(v).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" }) : "—");
  function ago(ts) {
    const m = Math.max(0, Math.floor((Date.now() - ts) / 60000)), fr = RS.lang() === "fr";
    if (m < 1) return t("à l'instant");
    const u = m < 60 ? [m, "min", "m"] : m < 1440 ? [Math.floor(m / 60), "h", "h"] : m < 10080 ? [Math.floor(m / 1440), "j", "d"] : m < 43200 ? [Math.floor(m / 10080), "sem.", "w"] : m < 525600 ? [Math.floor(m / 43200), "mois", "mo"] : [Math.floor(m / 525600), "an", "y"];
    return fr ? "il y a " + u[0] + " " + u[1] : u[0] + u[2] + " ago";
  }

  const CSS = `
    :host{all:initial;display:block}
    *{box-sizing:border-box}[hidden]{display:none!important}
    .wrap{font:13px/1.35 "Builder Sans",Arial,sans-serif;color:var(--rs-fg,#f2f4f5);padding:2px 0 40px}
    a{color:inherit}
    .hero{position:relative;z-index:5;border-radius:16px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);margin:0 0 14px}
    .ban{height:230px;overflow:hidden;border-radius:15px 15px 0 0;background:linear-gradient(120deg,var(--rs-hv2,#393b3d),var(--rs-bd,#3a3d40));position:relative}
    .ban .bl{display:block;width:100%;height:100%;object-fit:cover;filter:blur(22px) saturate(1.5);transform:scale(1.6);opacity:.9}
    .ban.hasbg{background-size:cover;background-position:50% 62%;background-repeat:no-repeat}
    .ban .body{position:absolute;left:0;right:0;top:0;height:calc(100% - 24px);width:100%;object-fit:contain;object-position:50% 100%;pointer-events:none}
    .ban::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.05),var(--rs-hv,#2a2c2e))}
    .ban.hasbg::after{background:linear-gradient(180deg,rgba(0,0,0,0) 60%,rgba(0,0,0,.35))}
    .hb{display:flex;gap:18px;align-items:flex-end;flex-wrap:wrap;padding:0 20px 18px;margin-top:-34px;position:relative}
    .av{position:relative;flex:none;width:132px;height:132px}
    .av img,.av i{display:block;width:132px;height:132px;border-radius:50%;object-fit:cover;background:var(--rs-hv2,#393b3d);border:4px solid var(--rs-hv,#2a2c2e)}
    .av .dot{position:absolute;right:8px;bottom:8px;width:22px;height:22px;border-radius:50%;background:#7b7e82;border:4px solid var(--rs-hv,#2a2c2e)}.av .dot.on{background:#2f8cff}.av .dot.gm{background:#02b757}
    .id{flex:1 1 260px;min-width:0;padding-bottom:6px}
    .id h1{margin:0;font-size:28px;font-weight:800;display:flex;align-items:center;gap:8px;line-height:1.15;word-break:break-word}
    .id h1 svg{flex:none;width:22px;height:22px;color:#3b82f6}
    .id .un{color:var(--rs-mut,#9a9c9e);font-size:14px;font-weight:700;margin-top:2px}
    .id .stt{margin-top:6px;font-size:13px;font-weight:700;color:var(--rs-mut,#9a9c9e);display:flex;align-items:center;gap:8px;flex-wrap:wrap}.id .stt.gm{color:#6bd68a}.id .stt.on{color:#7db4ff}
    .id .ban2{display:inline-block;margin-top:6px;padding:2px 10px;border-radius:10px;background:rgba(255,107,107,.18);color:#ff8d8d;font-weight:800;font-size:12px}
    .acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-bottom:6px;position:relative}
    .b{all:unset;cursor:pointer;box-sizing:border-box;min-height:38px;padding:0 16px;display:flex;align-items:center;gap:7px;border-radius:10px;font-weight:800;font-size:12.5px;background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);white-space:nowrap}
    .b:hover:not(:disabled){background:var(--rs-hv2,#393b3d)}.b:disabled{opacity:.5;cursor:progress}.b:focus-visible{outline:2px solid #8fb0ff}
    .b svg{width:15px;height:15px}.b.red{background:#ff6b6b;border-color:#ff6b6b;color:#1a0b0b}.b.red:hover:not(:disabled){background:#ff8585}
    .b.grn{background:#2fb35a;border-color:#2fb35a;color:#fff}.b.grn:hover:not(:disabled){filter:brightness(1.1)}.b.on{border-color:#ff8a3d;color:#ffae73}
    .b.ic{padding:0;width:38px;justify-content:center}
    input.alias{box-sizing:border-box;min-height:38px;min-width:220px;padding:0 14px;border-radius:10px;border:1px solid var(--rs-bd,#3a3d40);background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5);font:700 13px inherit}
    .menu{position:absolute;right:0;top:calc(100% + 4px);z-index:20;min-width:210px;background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40);border-radius:12px;padding:6px;box-shadow:0 12px 28px rgba(0,0,0,.5)}
    .menu a,.menu button{all:unset;box-sizing:border-box;display:block;width:100%;cursor:pointer;padding:9px 12px;border-radius:8px;font-weight:700;font-size:12.5px;color:var(--rs-fg,#f2f4f5)}
    .menu a:hover,.menu button:hover{background:var(--rs-hv2,#393b3d)}
    .toast{margin:0 0 12px;padding:9px 14px;border-radius:10px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);font-weight:700}.toast.err{border-color:#ff6b6b;color:#ff9a9a}.toast.ok{border-color:#02b757;color:#6bd68a}
    .cols{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:14px;margin:0 0 20px}
    @media(max-width:900px){.cols{grid-template-columns:1fr}}
    .box{background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);border-radius:14px;padding:14px 16px;min-width:0}
    .box h3{margin:0 0 10px;font-size:15px;font-weight:800}
    .bio{white-space:pre-wrap;word-break:break-word;max-height:180px;overflow:auto;color:var(--rs-fg,#f2f4f5)}.bio.none{color:var(--rs-mut,#9a9c9e)}
    .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:14px 10px;text-align:center}
    .stats div{min-width:0}.stats small{display:block;color:var(--rs-mut,#9a9c9e);font-size:11px;font-weight:700;margin-bottom:2px}.stats b{display:block;font-size:15px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .stats a{text-decoration:none}.stats a:hover b{text-decoration:underline}
    .sec{margin:0 0 24px}
    .hd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 10px}
    .hd h3{margin:0;font-size:19px;font-weight:800;display:flex;align-items:center;gap:6px}.hd h3 a{color:inherit;text-decoration:none;display:flex;align-items:center;gap:4px}.hd h3 a:hover{text-decoration:underline}
    .hd h3 svg{width:18px;height:18px;color:var(--rs-mut,#9a9c9e)}.hd h3 small{font-size:12px;font-weight:700;color:var(--rs-mut,#9a9c9e);margin-left:6px}
    .pg{display:flex;gap:8px}
    .pg button{all:unset;cursor:pointer;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);color:var(--rs-fg,#f2f4f5)}
    .pg button:hover:not(:disabled){background:var(--rs-hv2,#393b3d)}.pg button:disabled{opacity:.35;cursor:default}.pg button svg{width:16px;height:16px}.pg .prev svg{transform:rotate(180deg)}
    .sc{display:flex;gap:12px;overflow-x:auto;scrollbar-width:none;scroll-behavior:smooth;padding:2px 2px 14px;margin:0 -2px;overscroll-behavior-x:contain}.sc::-webkit-scrollbar{display:none}
    .sk{flex:none;width:150px;height:190px;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);animation:skp 1s ease-in-out infinite alternate}.sk.f{width:112px;height:150px}.sk.hero{display:block;width:auto;height:240px;margin:0 0 14px}
    @keyframes skp{from{opacity:.45}to{opacity:1}}
    .g{position:relative;flex:none;width:150px;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);overflow:hidden;color:inherit;text-decoration:none;display:block}.g:hover{border-color:var(--rs-mut,#9a9c9e)}
    .g .im{width:100%;aspect-ratio:1;background:var(--rs-hv2,#393b3d)}.g .im img{display:block;width:100%;height:100%;object-fit:cover}
    .g .tx{padding:8px 10px 9px}.g b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;font-size:12.5px;line-height:1.25;font-weight:800;min-height:31px}
    .g small{display:block;margin-top:5px;color:var(--rs-mut,#9a9c9e);font-size:11.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .fr{position:relative;flex:none;width:112px;border-radius:14px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);padding:12px 8px 10px;text-align:center;color:inherit;text-decoration:none;display:block}.fr:hover{border-color:var(--rs-mut,#9a9c9e)}
    .fr .ph{position:relative;width:72px;height:72px;margin:0 auto 7px}.fr .ph img,.fr .ph i{display:block;width:72px;height:72px;border-radius:50%;object-fit:cover;background:var(--rs-hv2,#393b3d)}
    .fr .dot{position:absolute;right:1px;bottom:1px;width:15px;height:15px;border-radius:50%;background:#7b7e82;border:2.5px solid var(--rs-hv,#2a2c2e)}.fr.on .dot{background:#2f8cff}.fr.ig .dot{background:#02b757}
    .fr b{display:block;font-size:12.5px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .fr small{display:block;margin-top:2px;color:var(--rs-mut,#9a9c9e);font-size:11px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fr.ig small{color:#6bd68a}
    .worn{display:grid;grid-template-columns:minmax(0,220px) minmax(0,1fr);gap:16px;align-items:start}
    @media(max-width:700px){.worn{grid-template-columns:1fr}}
    .body img{display:block;width:100%;max-width:260px;border-radius:14px;background:var(--rs-hv2,#393b3d)}
    .items{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px}
    .items .g{width:auto}
    .feed .r{display:flex;align-items:center;gap:10px;padding:7px 2px;border-top:1px solid var(--rs-bd,#3a3d40)}.feed .r:first-child{border-top:0}
    .feed .ic{flex:none;width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;background:var(--rs-hv2,#393b3d)}.feed .ic.add{color:#6bd68a}.feed .ic.rm{color:#ff8d8d}
    .feed .tx{flex:1;min-width:0}.feed .dt{flex:none;color:var(--rs-mut,#9a9c9e);font-size:11.5px;font-weight:700}
    .hint{color:var(--rs-mut,#9a9c9e);font-weight:700;padding:8px 0}
    .msg{background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);border-radius:14px;padding:18px;margin:0 0 20px;font-weight:700}.msg p{margin:0 0 12px}.msg .row{display:flex;gap:10px;flex-wrap:wrap}
  `;

  // ---------- construction ----------
  function build() {
    wrap = el("div", { id: "rsuivi-prof-wrap" });
    host = el("div", { id: "rsuivi-prof", class: "rs-themed" });
    host.style.cssText = "position:relative;z-index:30"; // le menu ⋯ passe au-dessus des cartes en dessous
    root = host.attachShadow({ mode: "open" });
    ui.msg = el("div", { class: "msg", hidden: true });
    ui.toast = el("div", { class: "toast", hidden: true });
    ui.hero = el("div");
    root.addEventListener("click", () => { const m = root.querySelector(".menu"); if (m) m.hidden = true; });
    root.append(el("style", {}, CSS), el("div", { class: "wrap" }, ui.msg, ui.toast, ui.hero));
    // les cartes de l'extension (à propos, amis, suivi, tenue 3D, temps de jeu, limiteds, sections) se placent ici comme avant (profile.js)
    ui.content = el("div", { class: "profile-content", id: "rsuivi-prof-content" });
    ui.content.style.cssText = "display:flex;flex-direction:column;gap:16px;margin:0;padding:0;max-width:none;width:100%";
    wrap.append(host, ui.content);
  }
  const origUrl = () => location.pathname + "?rs=orig";

  function note(text, kind) {
    ui.toast.hidden = false; ui.toast.className = "toast " + (kind || ""); ui.toast.textContent = text;
    clearTimeout(note.t); note.t = setTimeout(() => { ui.toast.hidden = true; }, 6000);
  }

  // ---------- en-tête ----------
  function statusOf(p) {
    if (!p) return { cls: "", text: "" };
    if (p.t === 2) return { cls: "gm", text: p.loc ? t("En jeu") + " : " + p.loc : t("En jeu") };
    if (p.t === 1) return { cls: "on", text: t("En ligne") };
    if (p.t === 3) return { cls: "on", text: "Studio" };
    return { cls: "", text: p.seen ? t("Hors ligne") + " · " + ago(p.seen) : t("Hors ligne") };
  }
  async function act(kind, btn, ask) {
    if (ask && btn.dataset.ask !== "1") { btn.dataset.ask = "1"; const old = btn.textContent; btn.textContent = t("Confirmer ?"); setTimeout(() => { if (btn.dataset.ask === "1") { btn.dataset.ask = ""; btn.textContent = old; } }, 4000); return; }
    btn.disabled = true;
    const r = await send({ type: "profile:act", uid: UID, act: kind });
    if (r.ok) {
      if (kind === "friend") { note(t("Demande d'ami envoyée."), "ok"); setTimeout(() => send({ type: "request:sent", uid: UID }), 2500); }
      if (kind === "unfriend") { P.isFriend = false; note(t("Retiré de tes amis."), "ok"); }
      if (kind === "follow") { P.isFollowing = true; note(t("Tu suis ce joueur."), "ok"); }
      if (kind === "unfollow") { P.isFollowing = false; note(t("Tu ne suis plus ce joueur."), "ok"); }
      if (kind === "friend") P.requested = true;
      if (kind === "block") { P.blocked = true; P.isFriend = false; P.isFollowing = false; note(t("Joueur bloqué."), "ok"); persist(); }
      if (kind === "unblock") { P.blocked = false; note(t("Joueur débloqué."), "ok"); persist(); }
      drawHero();
    } else { btn.disabled = false; note((r.error && r.error !== "extension" ? r.error + " — " : "") + t("Action refusée par Roblox. Essaie sur sa page."), "err"); }
  }
  async function saveAlias(value, btn) {
    btn.disabled = true;
    const r = await send({ type: "profile:act", uid: UID, act: "alias", value });
    if (r.ok) { P.alias = value.trim(); P.renaming = false; note(t("Surnom enregistré."), "ok"); persist(); drawHero(); }
    else { btn.disabled = false; note((r.error && r.error !== "extension" ? r.error + " — " : "") + t("Action refusée par Roblox. Essaie sur sa page."), "err"); }
  }
  function aliasForm() {
    const input = el("input", { class: "alias", type: "text", maxlength: 20, value: P.alias || "", placeholder: t("Surnom (vide pour l'enlever)"), "aria-label": t("Surnom") });
    const save = el("button", { class: "b", type: "button", onclick: (e) => saveAlias(input.value, e.currentTarget) }, t("Enregistrer"));
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save.click(); });
    setTimeout(() => input.focus(), 0);
    return el("div", { class: "acts" }, input, save, el("button", { class: "b", type: "button", onclick: () => { P.renaming = false; drawHero(); } }, t("Annuler")));
  }
  // pseudo affiché : Roblox n'accepte qu'un changement tous les 7 jours
  function nameForm() {
    const input = el("input", { class: "alias", type: "text", maxlength: 20, value: P.user.display || "", placeholder: t("Nouveau pseudo affiché"), "aria-label": t("Nouveau pseudo affiché") });
    const save = el("button", { class: "b", type: "button", onclick: async (e) => {
      if (!e.isTrusted) return;
      const btn = e.currentTarget, value = input.value.trim();
      if (!value || value === P.user.display) return;
      btn.disabled = true;
      const r = await send({ type: "act:name", id: UID, name: value });
      if (r.ok) { P.user.display = value; P.naming = false; note(t("Pseudo affiché changé."), "ok"); persist(); drawHero(); }
      else { btn.disabled = false; note(r.error || t("Roblox a refusé ce changement."), "err"); }
    } }, t("Enregistrer"));
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save.click(); });
    setTimeout(() => input.focus(), 0);
    return el("div", { class: "acts" }, input, save, el("button", { class: "b", type: "button", onclick: () => { P.naming = false; drawHero(); } }, t("Annuler")), el("small", {}, t("Un seul changement tous les 7 jours.")));
  }
  function drawHero() {
    const u = P.user, st = statusOf(P.pres), isMe = P.me && P.me === UID, other = !isMe && P.me;
    const copy = (text, done) => () => { navigator.clipboard.writeText(text).then(() => note(done, "ok"), () => {}); };
    // les mêmes actions que le « ⋯ » de Roblox
    const menu = el("div", { class: "menu", hidden: true },
      // Roblox lui-même ne le fait pas sur son site : ce lien ouvre son application sur l'écran d'envoi
      other ? el("button", { type: "button", onclick: (e) => { if (e.isTrusted) location.assign("roblox://navigation/currency_transfer?direction=send&userid=" + UID + "&transferorigination=profile"); } }, t("Envoyer des Robux (application)")) : false,
      other && P.isFriend ? el("button", { type: "button", onclick: () => { P.renaming = true; drawHero(); } }, t("Renommer (surnom)")) : false,
      el("a", { href: "/users/" + UID + "/inventory" }, t("Inventaire")),
      el("a", { href: "/users/" + UID + "/favorites" }, t("Favoris")),
      other && P.isFriend ? el("a", { href: "/users/" + UID + "/trade" }, t("Échanger des objets")) : false,
      other ? el("button", { type: "button", onclick: (e) => { e.stopPropagation(); act(P.blocked ? "unblock" : "block", e.currentTarget, true); } }, P.blocked ? t("Débloquer") : t("Bloquer")) : false,
      other ? el("a", { href: "/report-abuse/?targetId=" + UID + "&submitterId=" + P.me + "&abuseVector=userprofile" }, t("Signaler")) : false,
      el("button", { type: "button", onclick: copy(location.origin + "/users/" + UID + "/profile", t("Lien copié ✓")) }, t("Copier le lien")),
      el("button", { type: "button", onclick: copy(String(UID), t("ID copié : ") + UID) }, t("Copier l'ID")),
      el("a", { href: origUrl() }, t("Page Roblox d'origine")));
    const more = el("button", { class: "b ic", type: "button", title: "…", "aria-label": "…", onclick: (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; } }, window.RSIcons.make("regular-three-dots-horizontal", "17px", svg(ICO.more)));
    const b = [];
    if (!isMe && P.me && !P.ex) b.push(el("span", { class: "b", style: "opacity:.45;min-width:150px;justify-content:center" }, "…"));
    else if (!isMe && P.me) {
      if (P.pres && P.pres.t === 2 && P.isFriend) b.push(el("button", { class: "b grn", type: "button", onclick: () => window.postMessage({ rsuiviJoin: UID }, location.origin) }, t("Rejoindre")));
      b.push(P.isFriend ? el("button", { class: "b red", type: "button", onclick: (e) => act("unfriend", e.currentTarget, true) }, t("Retirer des amis"))
        : P.requested ? el("button", { class: "b", type: "button", disabled: true }, t("Demande envoyée"))
        : el("button", { class: "b red", type: "button", onclick: (e) => act("friend", e.currentTarget, false) }, t("Ajouter en ami")));
      b.push(el("button", { class: "b", type: "button", onclick: (e) => act(P.isFollowing ? "unfollow" : "follow", e.currentTarget, false) }, P.isFollowing ? t("Ne plus suivre") : t("Suivre")));
      if (P.isFriend) b.push(el("button", { class: "b", type: "button", onclick: () => window.postMessage({ rsuiviChat: UID }, location.origin) }, t("Discuter")));
      b.push(el("button", { class: "b", type: "button", onclick: async (e) => {
        if (!e.isTrusted) return;
        const btn = e.currentTarget; btn.disabled = true;
        const r = await send({ type: "act:trust", id: UID });
        if (r.ok) { btn.textContent = t("Demande envoyée"); note(t("Demande d'ami de confiance envoyée."), "ok"); }
        else { btn.disabled = false; note(r.error || t("Action refusée par Roblox. Essaie sur sa page."), "err"); }
      } }, t("Ami de confiance")));
    }
    if (isMe) b.push(el("button", { class: "b", type: "button", onclick: () => { P.naming = !P.naming; drawHero(); } }, t("Changer de pseudo affiché")));
    if (isMe) b.push(el("a", { class: "b", href: "/my/avatar" }, t("Modifier l'avatar")));
    b.push(more);
    ui.hero.replaceChildren(el("div", { class: "hero" },
      el("div", { class: "ban" + (okImg(P.bg) ? " hasbg" : ""), style: okImg(P.bg) ? "background-image:url(\"" + P.bg + "\")" : "" },
        !okImg(P.bg) && okImg(P.head) ? el("img", { class: "bl", src: P.head, alt: "" }) : false,
        okImg(P.body) ? el("img", { class: "body", src: P.body, alt: "" }) : false),
      el("div", { class: "hb" },
        el("div", { class: "av" }, okImg(P.head) ? el("img", { src: P.head, alt: "" }) : el("i"), el("span", { class: "dot " + st.cls })),
        el("div", { class: "id" },
          el("h1", {}, u.display, window.RSBadges.list(Object.assign({}, u.flags, { verified: u.verified || !!(u.flags && u.flags.verified) }), "0.75em")),
          u.name ? el("div", { class: "un" }, "@" + u.name) : false,
          P.alias ? el("div", { class: "un" }, t("Surnom") + " : " + P.alias) : false,
          P.blocked ? el("span", { class: "ban2" }, t("Joueur bloqué")) : false,
          st.text ? el("div", { class: "stt " + st.cls }, st.text) : false,
          u.banned ? el("span", { class: "ban2" }, t("Compte banni")) : false),
        P.renaming ? aliasForm() : P.naming && isMe ? nameForm() : el("div", { class: "acts" }, b, menu))));
    document.title = u.display + " - Roblox";
  }
  const draw = () => { if (!P || !P.user) return; drawHero(); };

  // ---------- données ----------
  function skeleton() {
    ui.hero.replaceChildren(el("div", { class: "sk hero" }));
  }
  function showFail(r) {
    ui.msg.hidden = false;
    const gone = r.status === 404 || r.status === 400;
    ui.msg.replaceChildren(el("p", {}, gone ? t("Ce profil n'existe pas ou n'est pas disponible.") : t("Le profil n'a pas pu être chargé.") + (r.error && r.error !== "extension" ? " (" + r.error + ")" : "")),
      el("div", { class: "row" }, gone ? false : el("button", { class: "b", type: "button", onclick: () => { ui.msg.hidden = true; load(true); } }, t("Réessayer")), el("a", { class: "b", href: origUrl() }, t("Page Roblox d'origine"))));
  }
  function persist() {
    if (!P || !P.user || !P.user.name) return;
    try {
      const keep = Object.assign({}, snapAll);
      keep[UID] = { t: Date.now(), d: { user: P.user, friends: P.friends, followers: P.followers, following: P.following, pres: P.pres, head: P.head, body: P.body, bg: P.bg, isFriend: P.isFriend, isFollowing: P.isFollowing, blocked: P.blocked, alias: P.alias, me: P.me } };
      const ids = Object.keys(keep).sort((a, b) => keep[b].t - keep[a].t).slice(0, 40);
      snapAll = Object.fromEntries(ids.map((k) => [k, keep[k]]));
      chrome.storage.local.set({ profSnap: snapAll });
    } catch (e) {}
  }
  async function load(force) {
    // le reste (relation avec toi, skin en pied, fond) arrive à part : l'en-tête n'attend pas
    const ex = send({ type: "profile:extra", uid: UID, force: !!force }).then((r) => {
      if (r.ok) { P = Object.assign(P || {}, r, { ex: true }); if (P.user && P.user.name) { draw(); persist(); } }
    });
    const f = await send({ type: "profile:fast", uid: UID, force: !!force });
    if (!f.ok) { if (!P || !P.user || !P.user.name) showFail(f); else if (++fails < 2) setTimeout(() => load(true), 2000); return; }
    ui.msg.hidden = true;
    P = Object.assign(P || {}, f, { hint: false, me: (P && P.me) || myId });
    draw(); persist();
    await ex;
  }

  // ---------- mise en place ----------
  const spots = () => ({ main: document.getElementById("container-main"), content: document.getElementById("content") });
  const meId = () => { const um = document.querySelector('meta[name="user-data"]'); return um ? Number(um.getAttribute("data-userid")) || 0 : 0; };
  function mount() {
    ensureStyle();
    const { main, content } = spots();
    if (!built) { build(); built = true; }
    const bg = getComputedStyle(content).backgroundColor;
    wrap.style.cssText = "display:block;margin:0 16px;padding:20px 0 0" + (bg && bg !== "rgba(0, 0, 0, 0)" ? ";background:" + bg : "");
    if (wrap.parentNode !== main) main.insertBefore(wrap, content);
    html.classList.add("rs-oprof");
    active = true;
    P = null; fails = 0; ui.msg.hidden = true; ui.toast.hidden = true;
    ui.content.replaceChildren(); // les cartes de l'extension (profile.js) se remettent ici pour ce joueur
    const snap = (snapAll[UID] && Date.now() - snapAll[UID].t < 14 * 86400000) ? snapAll[UID].d : null;
    if (snap && snap.user) { P = Object.assign({}, snap, { ex: true }); draw(); }
    else {
      const h = readHint(UID);
      if (h) { P = { user: { id: UID, name: "", display: h.d, verified: false, banned: false }, head: h.h, pres: null, hint: true, me: myId }; draw(); } else skeleton();
    }
    // la page de Roblox n'est plus nécessaire : on l'empêche de se construire
    const r = content.querySelector(".profile-platform-container");
    if (r) r.remove();
    load(myId === UID); // ton profil : toujours à jour après une modification
    // jamais de chargement sans fin : sans réponse au bout de 7 s, on ouvre la page de Roblox
    const uid = UID;
    setTimeout(() => { if (active && UID === uid && !(P && P.user && P.user.name) && ui.msg.hidden) location.replace(location.pathname + "?rs=orig"); }, 7000);
    try { window.dispatchEvent(new Event("rsuivi-kick")); } catch (e) {}
  }
  function leave() {
    if (!active) return;
    active = false;
    html.classList.remove("rs-oprof");
    if (wrap) wrap.remove();
    if (prevTitle) document.title = prevTitle;
    try { window.dispatchEvent(new Event("rsuivi-kick")); } catch (e) {}
  }
  function tick() {
    if (active || !optsReady || !direct) return;
    if (opts.ownProfile === false) { mo.disconnect(); return; }
    const { main, content } = spots();
    if (!main || !content) return;
    myId = meId();
    if (!myId) return;
    if (myId === UID && opts.ownSelf === false) { mo.disconnect(); return; } // ton profil : celui de Roblox
    mo.disconnect();
    mount();
  }

  // ---------- ouverture sans recharger la page ----------
  // Un clic sur un profil depuis une autre page de Roblox : on affiche le nôtre à la place, sans rien recharger ; « retour » ramène la page d'avant.
  const NOSPA = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:users\/(?:\d+\/)?friends|my\/avatar|my\/account|login|logout)/i;
  function ensureScripts() {
    if (window.__rsProfile || ensuring) return;
    ensuring = true;
    send({ type: "prof:ensure" }).then(() => { ensuring = false; try { window.dispatchEvent(new Event("rsuivi-kick")); } catch (e) {} });
  }
  function go(href) {
    try {
      if (!optsReady || opts.ownProfile === false || opts.spaProfile === false) return false;
      const u = new URL(href, location.href);
      // « Profil » dans le menu pointe sur /users/profile : c'est le tien
      if (meId() && /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/users\/profile\/?$/i.test(u.pathname)) u.pathname = "/users/" + meId() + "/profile";
      const m = parseProf(u.pathname);
      if (u.origin !== location.origin || !m || /[?&]rs=orig\b/.test(u.search)) return false;
      if (!active && NOSPA.test(location.pathname)) return false;
      const { main, content } = spots();
      myId = meId();
      const uid = Number(m[1]);
      if (!main || !content || !myId || (uid === myId && opts.ownSelf === false)) return false;
      if (active && uid === UID) return true;
      if (!active) prevTitle = document.title;
      history.pushState({ rsProf: 1 }, "", u.pathname);
      UID = uid;
      mount();
      window.scrollTo(0, 0);
      ensureScripts();
      return true;
    } catch (e) { return false; }
  }
  document.addEventListener("click", (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    for (const n of ev.composedPath ? ev.composedPath() : []) {
      if (n && n.tagName === "A" && n.getAttribute && n.getAttribute("href") != null) {
        if (n.target && n.target !== "_self") return;
        if (go(n.href)) { ev.preventDefault(); ev.stopPropagation(); }
        return;
      }
    }
  }, true);
  function sync() {
    if (!optsReady || opts.ownProfile === false) return;
    const m = parseProf(location.pathname);
    if (m && !/[?&]rs=orig\b/.test(location.search)) {
      const uid = Number(m[1]);
      if (!spots().main || !spots().content) return;
      myId = meId();
      if (myId && uid === myId && opts.ownSelf === false) { location.reload(); return; }
      if (active && UID === uid) return;
      if (!active) prevTitle = prevTitle || document.title;
      UID = uid; mount(); ensureScripts();
    } else if (active) leave();
  }
  addEventListener("popstate", sync);
  // la page de Roblox peut changer d'adresse sans « retour » (ses propres liens) : on se retire dès qu'on n'est plus sur ce profil
  setInterval(() => { if (active) { const m = parseProf(location.pathname); if (!m || /[?&]rs=orig\b/.test(location.search) || Number(m[1]) !== UID) sync(); } }, 400);
  window.RS = window.RS || {};
  RS.openProfile = go;

  // la feuille de style n'est posée que quand le profil de l'extension s'affiche (jamais sur les autres pages)
  function ensureStyle() {
    if (document.getElementById("rsuivi-prof-css")) return;
    const style = document.createElement("style");
    style.id = "rsuivi-prof-css";
    style.textContent = "html.rs-oprof #content{display:none!important}html.rs-oprof #rsuivi-home{display:none!important}";
    RS.hang(style);
  }
  if (direct) ensureStyle();
  const mo = new MutationObserver(() => { try { tick(); } catch (e) { console.warn("[Roblox Suivi] profil", e); } });
  if (direct) mo.observe(html, { childList: true, subtree: true });
  try {
    chrome.storage.local.get(["opts", "profSnap"]).then((r) => { opts = r.opts || {}; snapAll = r.profSnap || {}; optsReady = true; if (direct) tick(); }, () => { optsReady = true; if (direct) tick(); });
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { opts = ch.opts.newValue || {}; if (host && opts.ownProfile === false) location.reload(); } });
  } catch (e) { optsReady = true; }
})();
