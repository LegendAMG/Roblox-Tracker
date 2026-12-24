// Profils : fiche du joueur, tenue portée (3D) et temps de jeu.
// Données publiques de Roblox + historique du suivi. Nécessite i18n.js, three-bundle.js, rbxm.js et avatar3d.js.
(() => {
  "use strict";
  if (window.__rsProfile) return;
  window.__rsProfile = true;

  const uidNow = () => { const m = location.pathname.match(/\/users\/(\d+)\/profile/); return m ? m[1] : null; };
  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false, error: (chrome.runtime.lastError || {}).message })); }
    catch (e) { res({ ok: false, error: e.message }); }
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
  const me = () => { const x = document.querySelector('meta[name="user-data"]'); return x ? x.dataset.userid : null; };
  const num = (v) => (v == null ? "—" : v.toLocaleString(RS.locale()));
  const day = (v) => new Date(v).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" });
  const dur = (m) => { m = Math.round(m); return m < 60 ? m + "m" : Math.floor(m / 60) + "h " + (m % 60) + "m"; };
  function ago(ts) {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return t("à l'instant");
    const [n, u] = m < 60 ? [m, "min"] : m < 1440 ? [Math.floor(m / 60), "h"] : [Math.floor(m / 1440), RS.lang() === "fr" ? "j" : "d"];
    return RS.lang() === "fr" ? "il y a " + n + " " + u : n + " " + u + " ago";
  }

  const sessions = (n) => n + " session" + (n > 1 ? "s" : "");

  const CSS = `
    :host{all:initial;display:block;margin:0 0 20px;width:100%}
    *{box-sizing:border-box}
    .card{background:var(--rs-bg,#1c1e20);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-radius:12px;font:13px/1.4 "Builder Sans",Arial,sans-serif;overflow:hidden}
    .hd{display:flex;gap:18px;align-items:center;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid var(--rs-hv2,#393b3d)}
    .hd>b{font-size:15px}.sp{flex:1}.mut{color:var(--rs-mut,#9a9c9e)}
    button,select{all:unset;box-sizing:border-box;cursor:pointer;background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5);padding:4px 11px;border-radius:14px;font:600 12px "Builder Sans",Arial,sans-serif}
    button:hover,select:hover{filter:brightness(1.2)}
    button.on{background:#ff8a3d;color:#1a1a1a}
    a{color:inherit;text-decoration:none}
    .two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:stretch}
    .bio-card{overflow:visible}.a-tools{display:flex;align-items:center;gap:8px;line-height:0;margin:-6px -6px -6px 0}
    .bio-edit{line-height:normal}
    .bio-area{display:block;width:100%;box-sizing:border-box;resize:vertical;min-height:90px;max-height:160px;padding:9px 11px;border-radius:9px;border:1px solid var(--rs-hv2,#393b3d);background:rgba(0,0,0,.18);color:inherit;font:inherit;font-size:14px;line-height:1.5}
    .bio-row{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px}.bio-msg{margin-top:6px;font-size:12px;color:#ff9a9a}.bio-msg:empty{display:none}
    .about{padding:14px;max-height:230px;overflow:auto;scrollbar-width:thin}
    .bio{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.5}
    .names{margin-top:14px;font-size:12px;word-break:break-word}.names b{margin-right:10px}.names span{color:var(--rs-mut,#9a9c9e)}
    .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:20px 8px;padding:18px 14px;text-align:center;align-content:center;height:100%}
    .stats a:hover b{text-decoration:underline}
    .friends{display:flex;flex-wrap:wrap;gap:14px 8px;padding:16px 14px;max-height:330px;overflow:auto;scrollbar-width:thin}
    .fr{width:92px;text-align:center;display:block}
    .fr .ph{position:relative;width:66px;height:66px;margin:0 auto 6px}
    .fr img,.fr .ph>i{display:block;width:66px;height:66px;border-radius:50%;background:var(--rs-hv2,#393b3d);border:2px solid var(--ring,var(--rs-bd,#3a3d40))}
    .fr .dot{position:absolute;right:1px;bottom:1px;width:15px;height:15px;border-radius:50%;background:var(--ring);border:3px solid var(--rs-bg,#1c1e20)}
    .fr b,.fr small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fr b{font-size:12px}
    .fr small{font-size:11px;color:var(--rs-mut,#9a9c9e)}
    a.see{color:#ff8a3d;font-weight:700;font-size:12px}
    .stats span{display:block;color:var(--rs-mut,#9a9c9e);font-size:12px}.stats b{display:block;font-size:17px}
    .grid{display:grid;grid-template-columns:230px minmax(0,1fr) 250px;height:440px}
    .col{display:flex;flex-direction:column;min-height:0;padding:10px}
    .sec{font-weight:700;font-size:12px;padding:2px 4px 6px}.sec span{color:var(--rs-mut,#9a9c9e);font-weight:400;margin-left:4px}
    .list{flex:1;min-height:0;overflow:auto;scrollbar-width:thin}
    .li{display:flex;gap:9px;align-items:center;padding:5px 4px;border-radius:8px;cursor:pointer}
    .li:hover,.li.sel{background:var(--rs-hv,#2f3133)}
    .li img,.li i{width:40px;height:40px;border-radius:8px;background:var(--rs-hv,#2f3133);flex:none;object-fit:cover}
    .li div{min-width:0}.li b,.li small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px}
    .li small{color:var(--rs-mut,#9a9c9e);font-weight:400}
    .empty{color:var(--rs-mut,#9a9c9e);padding:6px 4px;font-size:12px}.empty button{display:block;margin-top:8px;width:max-content}
    .total{border-top:1px solid var(--rs-hv2,#393b3d);padding:8px 4px 0;text-align:right;color:var(--rs-mut,#9a9c9e);font-size:12px}.total b,.ltdsum b{color:var(--rs-fg,#f2f4f5)}
    .lnk{all:unset;cursor:pointer;color:#8fb0ff;font-size:11.5px;font-weight:600}.lnk:hover{text-decoration:underline}.lnk:focus-visible{outline:2px solid #8fb0ff}
    .sec .lnk{float:right}.cost{margin-top:3px;color:var(--rs-fg,#f2f4f5);white-space:normal}.li small.dup{color:#ffb86b}
    .stage{position:relative;margin:10px 0;border-radius:10px;overflow:hidden;background:#111;touch-action:none;min-width:0}
    .stage canvas,.stage img{position:absolute;inset:0;display:block;width:100%;height:100%;outline:none}
    .stage canvas{cursor:grab}.stage img{object-fit:contain;background:#15171a}
    .tools{position:absolute;right:8px;top:8px;display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
    .chip{position:absolute;left:8px;bottom:8px;background:rgba(0,0,0,.7);color:#fff;border-radius:14px;padding:4px 10px;font-size:11px;display:none;max-width:70%}
    .back{position:absolute;left:8px;top:8px;display:none}
    .kv span{display:block;color:var(--rs-mut,#9a9c9e);font-size:11px}.kv b{font-size:15px}.kv small{color:var(--rs-mut,#9a9c9e);margin-left:6px}
    .body{padding:12px 14px}
    .hours{display:grid;grid-template-columns:repeat(24,1fr);gap:3px;margin:8px 0 3px}.hours i{height:26px;border-radius:4px;background:#ff8a3d}
    .axis{display:grid;grid-template-columns:repeat(4,1fr);color:var(--rs-mut,#9a9c9e);font-size:11px}
    .game{display:grid;grid-template-columns:34px minmax(0,1fr) 80px;gap:10px;align-items:center;margin-top:10px}
    .game img,.game>i{width:34px;height:34px;border-radius:8px;background:var(--rs-hv2,#393b3d)}
    .game .bar{height:4px;border-radius:2px;background:#ff8a3d;margin-top:3px}.game small{color:var(--rs-mut,#9a9c9e);display:block}
    .game>span{text-align:right}
    .sx{display:flex;flex-direction:column;gap:14px}.sx2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:stretch}
    .sxhd{display:flex;align-items:center;gap:8px}.sxhd i{font-style:normal;color:var(--rs-mut,#9a9c9e);font-size:13px}.sxhd b{font-size:14px}.sxhd .sp{flex:1}
    .sxbody{padding:14px}
    .arrow{all:unset;cursor:pointer;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5);font:700 15px/1 Arial}.arrow:hover{filter:brightness(1.2)}
    .car2{display:flex;gap:16px;overflow-x:auto;scroll-behavior:smooth;scrollbar-width:none}.car2::-webkit-scrollbar{display:none}.car2.all{flex-wrap:wrap}
    .sit{flex:none;display:block;text-align:center;width:104px}.sit:hover .sph{filter:brightness(1.15)}
    .sph{display:block;width:100px;height:100px;margin:0 auto 8px;border-radius:10px;background:var(--rs-hv,#2f3133);overflow:hidden}.sph img{display:block;width:100%;height:100%;object-fit:cover}
    .sit.rnd .sph{width:76px;height:76px;border-radius:50%;border:2px solid #7a4a2a}
    .sit b{display:block;font-size:12px;line-height:1.25;height:2.5em;overflow:hidden;word-break:break-word}
    .sit .pr{display:block;margin-top:3px;font-size:12px;font-weight:700}.sit small{display:block;margin-top:3px;color:var(--rs-mut,#9a9c9e);font-size:11px}
    .sit .pill{display:inline-block;margin-top:4px;padding:1px 8px;border-radius:9px;background:rgba(255,138,61,.22);color:#ffb27a;font-size:10.5px;font-weight:700;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .sit.wide{width:116px}
    .vhd{display:flex;align-items:center;gap:8px;background:linear-gradient(90deg,rgba(255,138,61,.10),transparent 60%)}.vhd i{color:#ff8a3d;font-style:normal;font-size:13px}.vhd b{font-size:14px}
    .vtiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
    .vt{border:1px solid var(--rs-hv2,#393b3d);border-radius:10px;padding:12px 14px;background:rgba(255,255,255,.02)}
    .vt span{display:block;color:var(--rs-mut,#9a9c9e);font-size:11px}.vt b{display:block;margin-top:6px;font-size:19px}.vt small{display:block;margin-top:4px;color:var(--rs-mut,#9a9c9e);font-size:11px}
    .vt.hot{border-color:#ff8a3d;background:rgba(255,138,61,.12)}.vt.hot b,.vt.hot small{color:#ffb27a}
    .vsub{margin:16px 0 10px;font-size:12px;font-weight:700}
    .vitems{display:flex;flex-wrap:wrap;gap:12px 22px}
    .vi{display:block;width:76px}.vi:hover .vph{filter:brightness(1.15)}
    .vph{position:relative;display:block;width:76px;height:76px;border-radius:9px;overflow:hidden;background:var(--rs-hv,#2f3133)}
    .vph img{display:block;width:100%;height:100%;object-fit:contain}
    .vph em{position:absolute;left:5px;bottom:5px;font-style:normal;font-size:7.5px;font-weight:800;letter-spacing:.3px;padding:1px 5px;border-radius:5px;background:#0d2b18;color:#4be08a;border:1px solid #2f9e5f}
    .vi b{display:block;margin-top:6px;font-size:11px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .vi .v{display:block;margin-top:2px;color:#ff9a52;font-size:11px;font-weight:700}
    @media (max-width:700px){.vtiles{grid-template-columns:1fr}}
    @media (max-width:900px){.sx2{grid-template-columns:1fr}.grid{grid-template-columns:1fr;height:auto}.col{height:260px}.stage{height:380px;margin:0 10px}.two{grid-template-columns:1fr}}
  `;
  function mk(id, html) {
    const host = el("div", { id, class: "rs-themed" });
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + CSS + "</style>" + html;
    return host;
  }

  let hosts = null, V = null, opts = {};
  const S = { uid: null, info: null, st: null, range: 30, outfit: null, flat: false, thumbsA: {}, thumbsO: {}, thumbsP: {}, shownSig: "", loadToken: 0, seen: false, sig: {} };

  // ---------- dernier état vu de chaque profil, gardé sur ton PC : les cartes s'affichent tout de suite, puis se mettent à jour ----------
  let cards = {}, keepT = 0;
  function remember() {
    const uid = S.uid;
    if (!uid) return;
    const c = Object.assign({}, cards[uid], { t: Date.now() });
    if (S.info) c.info = S.info;
    if (S.friends) { c.friends = S.friends; c.friendsHidden = !!S.friendsHidden; }
    if (S.fits && S.fits.list && !S.fits.partial) c.fits = S.fits;
    if (S.sec) c.sec = S.sec;
    if (S.ltd) c.ltd = S.ltd.items && S.ltd.items.length > 80 ? Object.assign({}, S.ltd, { items: S.ltd.items.slice(0, 80) }) : S.ltd;
    cards[uid] = c;
    cards = Object.fromEntries(Object.keys(cards).sort((a, b) => cards[b].t - cards[a].t).slice(0, 20).map((k) => [k, cards[k]]));
    clearTimeout(keepT);
    keepT = setTimeout(() => { try { chrome.storage.local.set({ profCards: cards }); } catch (e) { /* extension rechargée */ } }, 700);
  }
  function restore(uid) {
    const c = cards[uid];
    if (!c || Date.now() - c.t > 14 * 86400000) return;
    Object.assign(S, { info: c.info || null, friends: c.friends || null, friendsHidden: !!c.friendsHidden, fits: c.fits || null, sec: c.sec || null, ltd: c.ltd || null });
  }

  // ---------- création des trois cartes (une seule fois) ----------
  function build() {
    const stats = mk("rsuivi-stats", '<div class="two"><div class="card bio-card"><div class="hd"><b class="a-title"></b><span class="sp"></span><span class="a-tools"></span></div><div class="about"></div></div><div class="card"><div class="stats"></div></div></div>');
    stats.shadowRoot.querySelector(".a-title").textContent = t("À propos");
    const friends = mk("rsuivi-friends", '<div class="card"><div class="hd"><b class="f-title"></b><span class="mut f-count"></span><span class="sp"></span><a class="see"></a></div><div class="friends"></div></div>');
    friends.shadowRoot.querySelector(".f-title").textContent = t("Amis");
    friends.shadowRoot.querySelector(".see").textContent = t("Voir tout");
    const wear = mk("rsuivi-wear", `<div class="card"><div class="hd"><b class="title"></b></div><div class="grid">
      <div class="col"><div class="sec s-worn"></div><div class="list worn"></div><div class="sec s-fits" style="margin-top:8px"></div><div class="list fits"></div></div>
      <div class="stage"><canvas tabindex="0"></canvas><img class="flat" alt="" style="display:none"><div class="tools"></div><button class="back"></button><div class="chip"></div></div>
      <div class="col"><div class="sec s-eq"></div><div class="list eq"></div><div class="total"></div></div></div></div>`);
    const play = mk("rsuivi-play", '<div class="card"><div class="hd"></div><div class="body"></div></div>');
    const ltd = mk("rsuivi-ltd", '<div class="card"><div class="hd"></div><div class="body"></div></div>');
    const sec = mk("rsuivi-sec", '<div class="sx"></div>');
    const root = wear.shadowRoot, canvas = root.querySelector("canvas"), flat = root.querySelector(".flat");
    root.querySelector(".title").textContent = t("Tenue actuelle");
    const back = root.querySelector(".back");
    back.textContent = t("Revenir à l'avatar actuel");
    back.addEventListener("click", () => { S.outfit = null; S.cost = null; renderFits(true); renderEquipped(); show3d(); });

    V = window.RSAV.Viewer(canvas);
    if (window.__RS_DEBUG) window.__rsP = V;
    window.RSAV.bindControls(V, canvas, wear);
    const env = el("select", {}, Object.keys(window.RSAV.ENVS).map((k) => el("option", { value: k }, t(window.RSAV.ENVS[k].name))));
    env.value = localStorage.getItem("rsAv3dEnv") || "studio";
    env.addEventListener("change", () => { V.setEnv(env.value); localStorage.setItem("rsAv3dEnv", env.value); });
    V.setEnv(env.value);
    const walk = el("button", { onclick: () => { V.S.walk = !V.S.walk; walk.classList.toggle("on", V.S.walk); V.S.keys.clear(); if (V.S.walk) { canvas.focus(); V.kick(); } else V.reset(); } }, t("Marcher"));
    const two = el("button", { onclick: async () => {
      S.flat = !S.flat; two.classList.toggle("on", S.flat);
      flat.style.display = S.flat ? "" : "none"; canvas.style.display = S.flat ? "none" : "";
      V.visible(!S.flat);
      if (S.flat) load2d();
    } }, "2D");
    const png = el("button", { onclick: () => { const a = el("a", { href: S.flat ? flat.src : V.snapshot(), download: "avatar-" + S.uid + ".png", target: "_blank" }); a.click(); } }, "PNG");
    root.querySelector(".tools").append(env, walk, two, png);
    // le modèle 3D n'est téléchargé que quand la carte arrive à l'écran
    new IntersectionObserver((en) => {
      const vis = en[0].isIntersecting;
      V.visible(vis && !S.flat);
      if (vis) { V.resize(); if (!S.seen) { S.seen = true; show3d(); } }
    }).observe(wear);
    hosts = { stats, friends, wear, play, ltd, sec };
    // boutique, favoris, badges et communautés : demandés quand la zone approche de l'écran
    new IntersectionObserver((en) => { if (en[0].isIntersecting && !S.secSeen) { S.secSeen = true; loadSections(); } }, { rootMargin: "500px" }).observe(sec);
    // les limiteds ne sont demandés que quand la carte arrive à l'écran
    new IntersectionObserver((en) => { if (en[0].isIntersecting && !S.ltdSeen) { S.ltdSeen = true; loadLimiteds(); } }).observe(ltd);
  }

  async function load2d() {
    const flat = hosts.wear.shadowRoot.querySelector(".flat");
    const q = S.outfit ? "users/outfits?userOutfitIds=" + S.outfit : "users/avatar?userIds=" + S.uid;
    try {
      const d = await (await fetch("https://thumbnails.roblox.com/v1/" + q + "&size=420x420&format=Png", { credentials: "include" })).json();
      flat.src = (d.data && d.data[0] && d.data[0].imageUrl) || "";
    } catch (e) { /* image indisponible */ }
  }

  async function show3d() {
    if (S.flat) load2d();
    if (!S.seen) return;
    const mine = ++S.loadToken, uid = S.uid, outfit = S.outfit;
    const root = hosts.wear.shadowRoot, chip = root.querySelector(".chip");
    root.querySelector(".back").style.display = outfit ? "block" : "none";
    chip.textContent = t("Chargement du modèle 3D…"); chip.style.display = "block";
    try {
      const desc = outfit ? "https://avatar.roblox.com/v3/outfits/" + outfit + "/details" : "https://avatar.roblox.com/v2/avatar/users/" + uid + "/avatar";
      const query = outfit ? "outfit-3d?outfitId=" + outfit : "avatar-3d?userId=" + uid, A = window.RSAV;
      const lookP = fetch(desc, { credentials: "include" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      // déjà vu : le dernier modèle de ce joueur s'affiche tout de suite, pendant qu'on relit son avatar
      const spec = outfit ? null : A.memGet("u" + uid), specP = spec ? A.memLoad(spec) : null;
      // première visite : le modèle de Roblox se prépare déjà pendant qu'on lit la description de l'avatar
      let modelP = spec ? null : A.model3d(query, "");
      if (modelP) modelP.catch(() => {});
      let shown = null, onScreen = null;
      const put = (m) => { if (mine !== S.loadToken || m === onScreen) return; onScreen = m; if (!S.flat) root.querySelector(".flat").style.display = "none"; V.setModel(m); V.resize(); chip.style.display = "none"; };
      if (specP) specP.then((m) => { if (m && !shown) put(m); });
      // première visite : l'image en pied du joueur, tout de suite, le temps que le modèle 3D arrive
      const flat = root.querySelector(".flat");
      if (!spec && !outfit && !S.flat) { flat.removeAttribute("src"); flat.style.display = ""; load2d(); }
      const look = await lookP, key = look ? A.memKey(look) : "";
      if (spec && look && spec.key === key) { const m = await specP; if (m) shown = m; }
      if (!shown && key) shown = await A.memLoad(A.memGet(key)); // déjà vu avec cette tenue
      if (!shown) {
        // avatar à pose d'attente : le rendu debout est demandé tout de suite, sans attendre le modèle de Roblox
        const early = look && A.posesWith(look) ? A.standingEarly(look) : null;
        modelP = modelP || A.model3d(query, "");
        const m = await modelP;
        shown = m;
        if (A.isPosed(m.obj) || A.posesWith(look)) {
          const standing = A.standingModel(m, look || desc, early).catch(() => null);
          // pose d'attente (pas assis) : on le montre ainsi pendant que la version debout se dessine
          if (!A.isPosed(m.obj)) put(Object.assign({}, m, { obj: m.obj.clone(true) }));
          shown = (await standing) || m;
        }
      }
      if (mine !== S.loadToken) return;
      put(shown);
      if (look && shown.url) A.memPut(look, outfit ? null : uid, shown);
      A.animsFor((look && look.assets) || (S.info && S.info.items) || []).then((a) => { if (mine === S.loadToken) V.setAnims(a); }).catch(() => {});
      chip.style.display = "none";
      const acc = outfit ? [] : ((S.info && S.info.items) || []).filter((x) => /Accessory$|^Hat$/.test(x.type)).map((x) => x.id);
      if (acc.length) A.emitters(acc).then((list) => { if (mine === S.loadToken) V.setFx(list); }).catch(() => {});
    } catch (e) {
      if (mine !== S.loadToken) return;
      chip.textContent = t("Impossible de charger le modèle 3D : ") + (e && e.message || e);
    }
  }

  // ---------- fiche ----------
  function lastOnline() {
    const st = S.st;
    if (!st || !st.tracked || !st.tracked.features.presence) return t("non suivi");
    const p = st.pres;
    if (!p) return "—";
    if (p.type === 1) return t("En ligne maintenant");
    if (p.type === 2) return t("En jeu maintenant");
    if (p.type === 3) return t("Dans Studio maintenant");
    return p.lastOnline ? ago(p.lastOnline) : t("pas encore vu");
  }
  const listLink = (tab) => "/users/" + S.uid + "/friends#!/" + tab;
  function renderStats() {
    const i = S.info || {};
    const cells = [
      [t("Amis"), num(i.friends), S.friendsHidden ? null : listLink("friends")], [t("Abonnés"), num(i.followers), listLink("followers")], [t("Abonnements"), num(i.following), listLink("followings")],
      [t("Amis en commun"), num(i.mutual)], [t("Visites des jeux"), num(i.visits)], [t("Inscription"), i.created ? day(i.created) : "—"],
      [t("Dernière connexion"), lastOnline()], [t("Suivi depuis"), S.st && S.st.tracked ? day(S.st.tracked.since) : "—"],
    ];
    hosts.stats.shadowRoot.querySelector(".stats").replaceChildren(...cells.map(([l, v, href]) => el(href ? "a" : "div", { href: href || false }, el("span", {}, l), el("b", {}, v))));
  }
  function renderAbout() {
    const i = S.info;
    const names = (i && i.names) || [];
    // noms affichés vus depuis que tu suis ce joueur (Roblox n'en donne pas l'historique)
    const shown = [...new Set(((S.st && S.st.aliases) || []).map((a) => a.display))];
    const current = shown.pop();
    const before = shown.filter((n) => n !== current);
    document.documentElement.classList.toggle("rs-about", !!(i && i.bio !== null));
    // on ne redessine que si ça change, pour ne pas effacer une traduction affichée
    const translation = RS.translationOn(opts);
    if (S.editing === S.uid) return; // tu es en train d'écrire : on ne redessine pas par-dessus
    S.editing = 0;
    const own = me() === String(S.uid);
    if (!changed("about", [!i, i && i.bio, names, before, translation, own])) return;
    const bio = el("div", { class: i && i.bio ? "bio" : "bio mut" }, !i ? "…" : i.bio || t("Pas de bio."));
    const root = hosts.stats.shadowRoot;
    root.querySelector(".a-tools").replaceChildren(
      i && i.bio && translation ? RS.translateIcon(i.bio, (v) => { bio.textContent = v === null ? i.bio : v; }) : "",
      own && i && i.bio !== null ? el("button", { type: "button", class: "bio-edit", onclick: () => editBio(i.bio) }, t("Modifier")) : "");
    root.querySelector(".about").replaceChildren(
      bio,
      before.length ? el("div", { class: "names" }, el("b", {}, t("Anciens noms affichés")), el("span", {}, before.join(", "))) : "",
      names.length ? el("div", { class: "names" }, el("b", {}, t("Anciens pseudos")), el("span", {}, names.join(", "))) : "");
  }

  // ta propre bio se modifie ici, sans passer par la page des réglages
  function editBio(text) {
    const uid = S.uid, root = hosts.stats.shadowRoot;
    S.editing = uid;
    const area = el("textarea", { class: "bio-area", maxlength: "1000", rows: "5", "aria-label": t("À propos") });
    area.value = text;
    // les raccourcis clavier de la page ne doivent pas prendre ce que tu tapes
    for (const k of ["keydown", "keyup", "keypress"]) area.addEventListener(k, (e) => e.stopPropagation());
    const count = el("span", { class: "mut" }), msg = el("div", { class: "bio-msg" });
    const tick = () => { count.textContent = area.value.length + " / 1000"; };
    area.addEventListener("input", tick);
    const close = () => { S.editing = 0; S.sig.about = null; renderAbout(); };
    const cancel = el("button", { type: "button", onclick: close }, t("Annuler la saisie"));
    const save = el("button", { type: "button", class: "on", onclick: async () => {
      save.disabled = cancel.disabled = area.disabled = true;
      msg.textContent = t("Enregistrement…");
      const r = await send({ type: "profile:setbio", text: area.value });
      if (uid !== S.uid) return;
      if (r.ok) { S.info = Object.assign({}, S.info, { bio: r.bio }); remember(); close(); return; }
      save.disabled = cancel.disabled = area.disabled = false;
      msg.textContent = (r.error && r.error !== "extension" ? r.error + " — " : "") + t("Roblox a refusé ta bio. Essaie sur sa page.");
    } }, t("Enregistrer"));
    root.querySelector(".a-tools").replaceChildren();
    root.querySelector(".about").replaceChildren(area, el("div", { class: "bio-row" }, count, el("span", { class: "sp" }), cancel, save), msg);
    tick();
    area.focus();
  }

  // ---------- tous les amis ----------
  const RING = ["", "#4c8dff", "#35c759", "#ff9f0a"]; // hors ligne, en ligne, en jeu, Studio

  function renderFriends() {
    const root = hosts.friends.shadowRoot, list = S.friends;
    const total = S.friendsHidden && S.info ? S.info.friends : null;
    if (!changed("friends", [list, !!S.friendsFail, !!S.friendsHidden, total, Math.floor(Date.now() / 60000)])) return;
    root.querySelector(".f-count").textContent = S.friendsHidden ? (total != null ? total : "—") : list ? list.length : "…";
    root.querySelector(".see").setAttribute("href", listLink("friends"));
    const status = (f) => (f.type === 2 ? f.game || t("En jeu") : f.type === 1 ? t("En ligne") : f.type === 3 ? "Studio" : f.seen ? t("Vu ") + ago(f.seen) : t("Hors ligne"));
    const order = (f) => (f.type === 2 ? 0 : f.type === 3 ? 1 : f.type === 1 ? 2 : 3);
    const box = root.querySelector(".friends"), scroll = box.scrollTop;
    const waiting = S.friendsFail
      ? el("div", { class: "empty" }, t("Roblox n'a pas donné la liste d'amis (trop de demandes)."), el("button", { onclick: () => { S.friendsFail = 0; renderFriends(); loadFriends(); } }, t("Réessayer")))
      : el("div", { class: "empty" }, "…");
    box.replaceChildren(...(!list ? [waiting] : !list.length ? [el("div", { class: "empty" }, S.friendsHidden ? t("Roblox ne montre pas la liste d'amis de ce profil (sans doute cachée, ou tu es bloqué).") : t("Aucun ami visible."))]
      : [...list].sort((a, b) => order(a) - order(b) || a.display.localeCompare(b.display)).map((f) => {
        const ring = RING[f.type] || "";
        const over = (e) => RS.friendCard.over(f, e.currentTarget, { chat: me() === S.uid });
        const leaveCard = () => RS.friendCard.leave();
        return el("a", { class: "fr", href: "/users/" + f.id + "/profile", "aria-label": f.display + " (@" + f.name + "), " + status(f), style: ring ? "--ring:" + ring : false, onmouseenter: over, onfocus: over, onmouseleave: leaveCard, onblur: leaveCard },
          el("div", { class: "ph" }, f.thumb ? el("img", { src: f.thumb, alt: "", loading: "lazy" }) : el("i"), ring ? el("span", { class: "dot" }) : ""),
          el("b", {}, f.display),
          el("small", { style: f.type ? "color:" + ring : false }, status(f)));
      })));
    box.scrollTop = scroll;
    document.documentElement.classList.toggle("rs-friends", !!list);
  }
  async function loadFriends() {
    const uid = S.uid;
    const r = await send({ type: "profile:friends", uid });
    if (uid !== S.uid) return;
    if (!r.ok) {
      if (S.friends) return; // on garde la liste déjà affichée
      S.friendsFail = (S.friendsFail || 0) + 1;
      renderFriends();
      // nouvel essai tout seul, de plus en plus espacé
      if (S.friendsFail <= 3) setTimeout(() => { if (uid === S.uid && !S.friends) loadFriends(); }, 5000 * S.friendsFail);
      return;
    }
    const wasHidden = !!S.friendsHidden;
    S.friends = r.list; S.friendsHidden = !!r.hidden; S.friendsAt = Date.now(); S.friendsFail = 0;
    remember();
    // liste cachée : le compteur d'amis n'est plus un lien (la page de Roblox serait vide)
    if (wasHidden !== S.friendsHidden) renderStats();
    renderFriends();
  }

  // ---------- tenue : portés récemment, tenues enregistrées, équipé ----------
  async function enable(feature) {
    const features = Object.assign({}, S.st && S.st.tracked && S.st.tracked.features, { [feature]: true });
    const name = (document.title || "").replace(/\s*-\s*Roblox.*/, "").trim() || S.uid;
    await send({ type: "setTrack", uid: S.uid, name, features });
    loadState();
  }
  const tracks = (f) => !!(S.st && S.st.tracked && S.st.tracked.features[f]);
  const pic = (url) => (url ? el("img", { src: url, alt: "" }) : el("i"));
  const changed = (key, value) => { const s = JSON.stringify(value); if (S.sig[key] === s) return false; S.sig[key] = s; return true; };

  async function needAssetThumbs(ids) {
    const need = ids.filter((i) => S.thumbsA[i] === undefined).slice(0, 100);
    if (!need.length) return;
    need.forEach((i) => (S.thumbsA[i] = ""));
    const r = await send({ type: "thumbs:get", a: need });
    if (r.ok) { Object.assign(S.thumbsA, r.a); renderWorn(); }
  }
  function renderWorn() {
    const root = hosts.wear.shadowRoot, list = (S.st && S.st.worn) || [];
    needAssetThumbs(list.map((w) => w.id));
    if (!changed("worn", [list, tracks("avatar"), list.map((w) => S.thumbsA[w.id]), Math.floor(Date.now() / 60000)])) return;
    root.querySelector(".s-worn").replaceChildren(t("Portés récemment"), el("span", {}, list.length || ""));
    root.querySelector(".worn").replaceChildren(...(list.length
      ? list.map((w) => el("a", { class: "li", href: "/catalog/" + w.id, title: w.name }, pic(S.thumbsA[w.id]), el("div", {}, el("b", {}, w.name), el("small", {}, ago(w.t)))))
      : [el("div", { class: "empty" }, t("Suis ce joueur (skin) pour voir ce qu'il porte au fil du temps."), tracks("avatar") ? "" : el("button", { onclick: () => enable("avatar") }, t("Commencer le suivi")))]));
  }
  function renderFits(force) {
    const root = hosts.wear.shadowRoot, list = (S.fits && S.fits.list) || [];
    const failed = !!(S.fits && (!S.fits.list || S.fits.partial));
    const dup = S.dups;
    if (!changed("fits", [list, failed, S.fits, S.outfit, S.thumbsO, dup]) && !force) return;
    root.querySelector(".s-fits").replaceChildren(t("Tenues enregistrées"), el("span", {}, S.fits ? list.length : "…"),
      list.length > 1 && (!dup || dup.done) ? el("button", { class: "lnk", title: t("Repérer les tenues composées des mêmes objets"), onclick: findDuplicates }, t("Doublons ?")) : "");
    const box = root.querySelector(".fits"), scroll = box.scrollTop;
    const pick = (id) => { S.outfit = id; S.cost = null; renderFits(true); renderEquipped(); show3d(); root.querySelector(".stage").scrollIntoView({ block: "nearest", behavior: "smooth" }); };
    const group = (o) => (dup && dup.done && dup.group[o.id]) || 0;
    // les doublons passent en tête, groupés
    const sorted = [...list].sort((a, b) => (group(a) || 1e9) - (group(b) || 1e9));
    box.replaceChildren(...sorted.map((o) => el("div", { class: "li" + (S.outfit === o.id ? " sel" : ""), title: o.name, onclick: () => pick(o.id) }, pic(S.thumbsO[o.id]),
      el("div", {}, el("b", {}, o.name), group(o) ? el("small", { class: "dup" }, t("Doublon, groupe ") + group(o)) : ""))));
    if (dup) {
      box.prepend(el("div", { class: "empty" }, !dup.done
        ? t("Analyse des tenues… ") + dup.read + " / " + list.length
        : (dup.groups ? dup.groups + t(" groupe(s) de tenues identiques") : t("Aucun doublon")) + (dup.unread ? " · " + dup.unread + t(" tenue(s) illisible(s), non comparée(s)") : "")));
    }
    if (failed) box.append(el("div", { class: "empty" }, t("Roblox n'a pas donné toutes les tenues (trop de demandes)."), el("button", { onclick: () => loadInfo(true) }, t("Réessayer"))));
    else if (!list.length) box.append(el("div", { class: "empty" }, S.fits ? t("Aucune tenue enregistrée visible.") : "…"));
    box.scrollTop = scroll;
  }
  async function findDuplicates() {
    const uid = S.uid, ids = ((S.fits && S.fits.list) || []).map((o) => String(o.id));
    S.dups = { done: false, read: 0 };
    renderFits(true);
    const items = {};
    for (let i = 0; i < ids.length; i += 12) {
      const r = await send({ type: "outfits:items", ids: ids.slice(i, i + 12) });
      if (uid !== S.uid) return;
      if (r.ok) Object.assign(items, r.map);
      S.dups = { done: false, read: Math.min(ids.length, i + 12) };
      renderFits(true);
    }
    const same = {};
    for (const id of ids) if (items[id] && items[id].length) (same[items[id].join(",")] = same[items[id].join(",")] || []).push(id);
    const group = {};
    let n = 0;
    for (const list of Object.values(same)) if (list.length > 1) { n++; for (const id of list) group[id] = n; }
    S.dups = { done: true, groups: n, group, unread: ids.filter((id) => !items[id]).length };
    renderFits(true);
  }
  // images des tenues par paquets ; celles encore en cours de calcul chez Roblox sont redemandées
  async function loadOutfitThumbs(attempt = 0) {
    const uid = S.uid, blocked = new Set();
    const ids = ((S.fits && S.fits.list) || []).map((o) => o.id).filter((i) => !S.thumbsO[i]);
    const chunks = [];
    for (let i = 0; i < ids.length; i += 40) chunks.push(ids.slice(i, i + 40));
    await Promise.all(chunks.map(async (c) => {
      const r = await send({ type: "outfits:thumbs", ids: c });
      if (uid !== S.uid || !r.ok) return;
      for (const id in r.map) { if (r.map[id].u) S.thumbsO[id] = r.map[id].u; else if (r.map[id].s === "Blocked") blocked.add(id); }
      renderFits();
    }));
    if (uid !== S.uid) return;
    if (attempt < 4 && ids.some((i) => !S.thumbsO[i] && !blocked.has(i))) setTimeout(() => { if (uid === S.uid) loadOutfitThumbs(attempt + 1); }, 3000 * (attempt + 1));
  }
  const things = (n) => n + t(n > 1 ? " objets sans prix connu" : " objet sans prix connu");
  // valeur de ce qui est porté : un pack n'est compté qu'une fois ; les objets sans valeur connue sont laissés de côté
  function worth(items) {
    const packs = new Set();
    let sum = 0, unknown = 0;
    for (const x of items) {
      if (x.value == null) { unknown++; continue; }
      if (x.pack) { if (packs.has(x.pack)) continue; packs.add(x.pack); }
      sum += x.value;
    }
    return { sum, unknown };
  }
  function totalText(items) {
    const w = worth(items);
    return w.unknown === items.length ? [t("Valeur : inconnue")] : [t("Valeur : "), el("b", {}, num(w.sum) + " Robux")];
  }
  function costText(r) {
    if (!r.ok) return t("Calcul impossible : ") + (r.error || "");
    const parts = [];
    if (!r.missing) parts.push(r.unsure ? t("Rien à acheter parmi les objets vérifiés") : t("Tu as déjà tous les objets"));
    else {
      parts.push(t("Il te manque ") + r.missing + t(r.missing > 1 ? " objets" : " objet") + " : " + (r.unknown < r.missing ? num(r.total) + " Robux" : t("prix inconnu")) + (r.unknown && r.unknown < r.missing ? " + " + things(r.unknown) : ""));
    }
    if (r.unsure) parts.push(t("possession inconnue pour ") + r.unsure);
    return parts.join(" · ");
  }
  async function computeCost() {
    const uid = S.uid, outfit = S.outfit;
    const same = () => uid === S.uid && outfit === S.outfit;
    S.cost = t("Calcul…"); renderEquipped();
    let ids = ((S.info && S.info.items) || []).map((x) => x.id);
    if (outfit) {
      const r = await send({ type: "outfits:items", ids: [outfit] });
      if (!same()) return;
      ids = (r.ok && r.map[outfit]) || null;
    }
    const r = ids ? await send({ type: "price:missing", ids }) : { ok: false, error: t("tenue illisible") };
    if (!same()) return;
    S.cost = costText(r); renderEquipped();
  }
  function renderEquipped() {
    const root = hosts.wear.shadowRoot, items = (S.info && S.info.items) || [];
    if (!changed("eq", [items, !!S.info, S.cost, S.outfit])) return;
    const price = (x) => (x.kind === "limited" ? t("Valeur ") + num(x.value) + (x.rap ? " · RAP " + num(x.rap) : "")
      : x.kind === "pack" ? t("Hors vente") + " (" + num(x.value) + " Robux · " + t("pack") + ")"
      : x.kind === "off" ? t("Hors vente") + " (" + (x.value === 0 ? t("Gratuit") : num(x.value) + " Robux") + ")"
      : x.value === 0 ? t("Gratuit") : x.value != null ? num(x.value) + " Robux" : x.off ? t("Hors vente") : t("Prix inconnu"));
    root.querySelector(".s-eq").replaceChildren(t("Équipé"), el("span", {}, S.info ? items.length : "…"));
    root.querySelector(".eq").replaceChildren(...items.map((x) => el("a", { class: "li", href: "/catalog/" + x.id, title: x.name }, pic(x.thumb), el("div", {}, el("b", {}, x.name), el("small", {}, price(x))))));
    root.querySelector(".total").replaceChildren(...(S.info && items.length ? [
      el("div", { title: worth(items).unknown ? worth(items).unknown + t(" sans valeur connue, non comptés") : false }, totalText(items)),
      el("button", { class: "lnk", onclick: computeCost }, S.outfit ? t("Prix restant pour la tenue choisie") : t("Prix restant pour moi")),
      S.cost ? el("div", { class: "cost" }, S.cost) : "",
    ] : []));
  }

  // ---------- temps de jeu ----------
  async function needPlaceThumbs(ids) {
    const need = ids.filter((i) => i && S.thumbsP[i] === undefined).slice(0, 50);
    if (!need.length) return;
    need.forEach((i) => (S.thumbsP[i] = ""));
    const r = await send({ type: "thumbs:get", p: need });
    if (r.ok) { Object.assign(S.thumbsP, r.p); renderPlay(); }
  }
  function totals() {
    const stats = (S.st && S.st.stats) || { days: {} };
    const limit = S.range ? new Date(Date.now() - (S.range - 1) * 86400000).toLocaleDateString("sv") : "";
    const out = { online: 0, game: 0, studio: 0, est: 0, sessions: 0, games: {}, hours: new Array(24).fill(0) };
    for (const d in stats.days) {
      if (d < limit) continue;
      const x = stats.days[d];
      out.online += x.online || 0; out.game += x.game || 0; out.studio += x.studio || 0; out.est += x.est || 0;
      for (const h in x.hours || {}) out.hours[h] += x.hours[h];
      for (const n in x.games || {}) (out.games[n] = out.games[n] || { min: 0, sess: 0 }).min += x.games[n];
      for (const n in x.sess || {}) { (out.games[n] = out.games[n] || { min: 0, sess: 0 }).sess += x.sess[n]; out.sessions += x.sess[n]; }
    }
    const info = stats.info || {};
    for (const n in out.games) Object.assign(out.games[n], info[n]);
    // jeux enregistrés avant l'ajout de ces infos : on retrouve l'icône dans l'historique
    for (const e of (S.st && S.st.events) || []) if (e.type === "game" && out.games[e.data.name] && !out.games[e.data.name].placeId) out.games[e.data.name].placeId = e.data.placeId;
    return out;
  }
  // « Depuis le … » : le début du suivi (ou le plus ancien relevé gardé), jamais au-delà des 400 jours conservés
  function firstDay() {
    const days = Object.keys((S.st && S.st.stats && S.st.stats.days) || {}).sort();
    const tr = S.st && S.st.tracked;
    const starts = [];
    if (days.length) starts.push(new Date(days[0] + "T12:00:00").getTime());
    if (tr && tr.features.presence) starts.push((tr.from && tr.from.presence) || tr.since);
    if (!starts.length) return null;
    const from = new Date(Math.max(Math.min(...starts.filter(Boolean)), Date.now() - 400 * 86400000));
    return from.toLocaleDateString(RS.locale(), Object.assign({ day: "numeric", month: "short" }, from.getFullYear() === new Date().getFullYear() ? null : { year: "numeric" }));
  }
  // plage d'heures autour du pic (au moins la moitié du pic)
  function peak(hours) {
    const max = Math.max(...hours);
    if (!max) return null;
    let a = hours.indexOf(max), b = a, n = 1;
    while (n < 24 && hours[(a + 23) % 24] >= max / 2) { a = (a + 23) % 24; n++; }
    while (n < 24 && hours[(b + 1) % 24] >= max / 2) { b = (b + 1) % 24; n++; }
    const f = (h) => String(h % 24).padStart(2, "0") + ":00";
    return f(a) + " – " + f(b + 1);
  }
  function renderPlay() {
    const root = hosts.play.shadowRoot, hd = root.querySelector(".hd"), body = root.querySelector(".body");
    const T = totals();
    const games = Object.entries(T.games).sort((a, b) => b[1].min - a[1].min).slice(0, 8);
    needPlaceThumbs(games.map(([, g]) => g.placeId));
    const since = firstDay();
    if (!changed("play", [S.range, T, since, tracks("presence"), games.map(([, g]) => S.thumbsP[g.placeId])])) return;
    const kv = (l, v, extra) => el("div", { class: "kv" }, el("span", {}, l), el("b", {}, v), extra ? el("small", {}, extra) : "");
    hd.replaceChildren(
      el("b", {}, t("Temps de jeu")),
      kv(t("Temps suivi"), dur(T.online + T.game + T.studio), T.est >= 1 ? t("dont ") + dur(T.est) + t(" estimé") : ""), kv(t("En ligne"), dur(T.online)), kv(t("Dans Studio"), dur(T.studio)),
      kv(t("Jeux joués"), String(Object.keys(T.games).filter((n) => n !== "Jeu non identifié").length), T.sessions ? sessions(T.sessions) : ""),
      el("span", { class: "sp" }),
      ...[[7, t("7 j")], [30, t("30 j")], [0, since ? t("Depuis le ") + since : t("Depuis le début")]].map(([v, l]) => el("button", { class: S.range === v ? "on" : "", onclick: () => { S.range = v; renderPlay(); } }, l)));
    const out = [];
    if (T.est >= 1) out.push(el("div", { class: "mut", style: "margin-bottom:8px" }, t("Observé par ce PC : ") + dur(Math.max(0, T.online + T.game + T.studio - T.est)) + " · " + t("estimé d'après le serveur (PC éteint, jeu non identifié) : ") + dur(T.est)));
    const max = Math.max(...T.hours);
    if (max) {
      out.push(el("div", { class: "mut" }, t("Heures habituelles")),
        el("div", { class: "hours" }, T.hours.map((v, h) => el("i", { style: "opacity:" + (0.1 + 0.9 * v / max).toFixed(2), title: h + ":00 · " + dur(v) }))),
        el("div", { class: "axis" }, ["00:00", "06:00", "12:00", "18:00"].map((x) => el("span", {}, x))),
        el("div", { class: "mut", style: "margin-top:4px" }, t("Surtout actif entre ") + peak(T.hours)));
    }
    const top = games.length ? games[0][1].min || 1 : 1;
    for (const [name, g] of games) {
      out.push(el("div", { class: "game" }, pic(S.thumbsP[g.placeId]),
        el("div", {}, el("a", { href: g.placeId ? "/games/" + g.placeId : false }, t(name)),
          el("div", { class: "bar", style: "width:" + Math.max(2, (g.min / top) * 100) + "%" }),
          el("small", {}, [g.sess ? sessions(g.sess) : "", g.last ? t("Dernière fois ") + ago(g.last) : ""].filter(Boolean).join(" · "))),
        el("span", { class: "mut" }, dur(g.min))));
    }
    if (!max && !games.length) out.push(el("div", { class: "empty" }, t("Le temps est compté à partir du moment où le suivi « En ligne, jeux et temps » est activé."), tracks("presence") ? "" : el("button", { onclick: () => enable("presence") }, t("Suivre le temps de jeu"))));
    body.replaceChildren(...out);
  }

  // ---------- limiteds ----------
  async function loadLimiteds() {
    const uid = S.uid;
    S.ltdFail = false; renderLtd();
    const r = await send({ type: "profile:limiteds", uid });
    if (uid !== S.uid) return;
    if (!r.ok) { S.ltdFail = true; renderLtd(); return; }
    S.ltd = r; renderLtd(); remember();
  }
  function renderLtd() {
    const root = hosts.ltd.shadowRoot, hd = root.querySelector(".hd"), body = root.querySelector(".body"), L = S.ltd;
    if (!changed("ltd", [L, S.ltdFail, S.ltdAll])) return;
    hd.className = "hd vhd";
    hd.replaceChildren(el("i", {}, "◆"), el("b", {}, t("Valeur")));
    if (!L) { body.replaceChildren(S.ltdFail ? el("div", { class: "empty" }, t("Roblox n'a pas donné les limiteds."), el("button", { onclick: loadLimiteds }, t("Réessayer"))) : el("div", { class: "empty" }, t("Chargement…"))); return; }
    if (L.private) { body.replaceChildren(el("div", { class: "empty" }, t("Inventaire privé : impossible de voir ses limiteds."))); return; }
    const tile = (label, value, sub, hot) => el("div", { class: "vt" + (hot ? " hot" : "") }, el("span", {}, label), el("b", {}, value), sub ? el("small", {}, sub) : "");
    const out = [el("div", { class: "vtiles" },
      tile(t("Valeur communautaire"), num(L.value), t("au moins"), true),
      tile(t("RAP total"), num(L.rap)),
      tile("Limiteds", num(L.count)))];
    if (!L.count) { out.push(el("div", { class: "empty" }, t("Aucun limited."))); body.replaceChildren(...out); return; }
    const shown = S.ltdAll ? L.items : L.items.slice(0, 40);
    out.push(el("div", { class: "vsub" }, t("Objets de collection")),
      el("div", { class: "vitems" }, ...shown.map((x) => el("a", { class: "vi", href: "/catalog/" + x.id, title: x.name + (x.n > 1 ? " ×" + x.n : "") + " · " + t("Valeur ") + num(x.value) + (x.rap ? " · RAP " + num(x.rap) : "") },
        el("span", { class: "vph" }, x.thumb ? el("img", { src: x.thumb, alt: "", loading: "lazy" }) : "", el("em", {}, x.src === "rolimons" ? "LIMITED" : "UGC")),
        el("b", {}, x.name),
        el("span", { class: "v" }, num(x.value * x.n) + (x.n > 1 ? " (×" + x.n + ")" : ""))))),
      L.items.length > 40 ? el("button", { style: "margin-top:12px", onclick: () => { S.ltdAll = !S.ltdAll; renderLtd(); } }, S.ltdAll ? t("Réduire") : t("Voir les ") + (L.items.length - 40) + t(" autres")) : "",
      L.offline ? el("div", { class: "empty" }, t("Rolimons injoignable : RAP de Roblox à la place.")) : "");
    body.replaceChildren(...out);
  }

  // ---------- boutique, favoris, badges, communautés ----------
  const SECTION_CLASS = ["rs-s-store", "rs-s-fav", "rs-s-badges", "rs-s-comms", "rs-s-coll"];
  async function loadSections() {
    const uid = S.uid;
    S.secFail = false;
    const r = await send({ type: "profile:sections", uid });
    if (uid !== S.uid) return;
    if (!r.ok) S.secFail = true;
    else {
      const old = S.sec || {}; // une partie refusée cette fois : on garde celle d'avant
      S.sec = Object.assign({}, r, { store: r.store || old.store, fav: r.fav || old.fav, badges: r.badges || old.badges, groups: r.groups || old.groups, coll: r.coll || old.coll });
      remember();
    }
    renderSections();
    // une section refusée ou limitée par Roblox : on retente deux fois, la page de Roblox reste en place en attendant
    if ((S.secFail || (S.sec && !(S.sec.store && S.sec.fav && S.sec.badges && S.sec.groups))) && (S.secTry = (S.secTry || 0) + 1) < 3) setTimeout(() => { if (uid === S.uid) loadSections(); }, 20000);
  }
  function renderSections() {
    const root = hosts.sec.shadowRoot, box = root.querySelector(".sx"), sec = S.sec, page = document.documentElement.classList;
    SECTION_CLASS.forEach((c, i) => page.toggle(c, !!sec && !![sec.store, sec.fav, sec.badges, sec.groups, sec.coll && sec.coll.length][i]));
    if (!changed("sec", [sec, S.secAll, S.bsort])) return;
    if (!sec) { box.replaceChildren(); return; }
    const all = S.secAll = S.secAll || {};
    const card = (key, icon, title, count, items, mk, empty, extra) => {
      const car = el("div", { class: "car2" + (all[key] ? " all" : "") }, ...items.map(mk));
      const move = (d) => car.scrollBy({ left: d * car.clientWidth * 0.8 });
      return el("div", { class: "card" },
        el("div", { class: "hd sxhd" }, el("i", {}, icon), el("b", {}, title), count != null ? el("span", { class: "mut" }, count) : "", el("span", { class: "sp" }), extra || "",
          ...(items.length > 5 ? [el("button", { class: all[key] ? "on" : "", onclick: () => { all[key] = !all[key]; renderSections(); } }, all[key] ? t("Réduire") : t("Tout voir"))] : []),
          ...(items.length > 5 && !all[key] ? [el("button", { class: "arrow", "aria-label": "‹", onclick: () => move(-1) }, "‹"), el("button", { class: "arrow", "aria-label": "›", onclick: () => move(1) }, "›")] : [])),
        el("div", { class: "sxbody" }, items.length ? car : el("div", { class: "empty" }, empty)));
    };
    const link = (href, cls, kids) => el("a", { class: "sit " + cls, href }, ...kids);
    const out = [];
    if (sec.store && sec.store.length) out.push(card("store", "🛍", t("Boutique"), sec.store.length, sec.store, (x) =>
      link((x.bundle ? "/bundles/" : "/catalog/") + x.id, "", [el("span", { class: "sph" }, x.thumb ? el("img", { src: x.thumb, alt: "", loading: "lazy" }) : ""), el("b", { title: x.name }, x.name), el("span", { class: "pr" }, x.price === 0 ? t("Gratuit") : x.price != null ? window.RSIcons.robux(num(x.price) + " R$") : t("Hors vente"))])));
    if (sec.fav && sec.fav.items.length) out.push(card("fav", "★", t("Jeux favoris"), sec.fav.more ? sec.fav.items.length + "+" : sec.fav.items.length, sec.fav.items, (x) =>
      link("/games/" + (x.place || x.id), "", [el("span", { class: "sph" }, x.thumb ? el("img", { src: x.thumb, alt: "", loading: "lazy" }) : ""), el("b", { title: x.name }, x.name)])));
    if (sec.coll && sec.coll.length) out.push(card("coll", "◆", "Collections", sec.coll.length, sec.coll, (x) =>
      link((x.bundle ? "/bundles/" : "/catalog/") + x.id, "", [el("span", { class: "sph" }, x.thumb ? el("img", { src: x.thumb, alt: "", loading: "lazy" }) : ""), el("b", { title: x.name }, x.name)])));
    const two = [];
    if (sec.badges) {
      const items = sec.badges.items.slice(), mode = S.bsort || "recent";
      if (mode === "rare") items.sort((a, b) => (a.rate == null) - (b.rate == null) || a.rate - b.rate);
      else if (mode === "common") items.sort((a, b) => (a.rate == null) - (b.rate == null) || b.rate - a.rate);
      const sel = el("select", { onchange: (e) => { S.bsort = e.target.value; renderSections(); }, "aria-label": t("Trier") }, [["recent", t("Récents")], ["rare", t("Plus rares")], ["common", t("Plus courants")]].map(([v, l]) => { const o = el("option", { value: v }, l); o.selected = v === mode; return o; }));
      two.push(card("badges", "🏅", "Badges", sec.badges.more ? sec.badges.items.length + "+" : sec.badges.items.length, items, (x) =>
        link("/badges/" + x.id, "rnd wide", [el("span", { class: "sph" }, x.thumb ? el("img", { src: x.thumb, alt: "", loading: "lazy" }) : ""), el("b", { title: x.name }, x.name),
          x.rate != null ? el("span", { class: "pill" }, (x.rate >= 10 ? Math.round(x.rate) : Math.round(x.rate * 10) / 10) + "%" + t(" obtenu")) : "", x.t ? el("small", {}, t("Obtenu le ") + day(x.t)) : ""]), t("Aucun badge visible."), sec.badges.items.length > 1 ? sel : ""));
    }
    if (sec.groups) two.push(card("comms", "👥", t("Communautés"), sec.groups.length, sec.groups, (x) =>
      link("/communities/" + x.id, "wide", [el("span", { class: "sph" }, x.thumb ? el("img", { src: x.thumb, alt: "", loading: "lazy" }) : ""), el("b", { title: x.name }, x.name + (x.verified ? " ✔" : "")),
        el("small", {}, num(x.members) + " " + t("membres")), x.role ? el("span", { class: "pill" }, x.role) : ""]), t("Aucune communauté.")));
    if (two.length) out.push(el("div", { class: "sx2" }, ...two));
    box.replaceChildren(...out);
  }

  // ---------- données ----------
  async function loadState() {
    const uid = S.uid;
    const st = await send({ type: "getState", uid });
    if (uid !== S.uid || !st.ok) return;
    S.st = st;
    renderStats(); renderAbout(); renderWorn(); renderPlay();
    // le joueur vient de changer de skin : on recharge ce qu'il porte
    const last = [...st.events].reverse().find((e) => e.type === "avatar_change");
    if (last && S.lastChange !== undefined && S.lastChange !== last.id) loadInfo(true);
    S.lastChange = last ? last.id : null;
  }
  // valeurs précises (Rolimons, prix des packs) : demandées après coup pour ne pas retarder l'affichage du profil
  async function upgradeValues() {
    const uid = S.uid, items = (S.info && S.info.items) || [];
    if (!items.length) return;
    const r = await send({ type: "profile:values", ids: items.map((x) => x.id) });
    if (uid !== S.uid || !r.ok || !S.info || !S.info.items) return;
    S.info = Object.assign({}, S.info, { items: S.info.items.map((x) => (r.values[x.id] ? Object.assign({}, x, r.values[x.id]) : x)) });
    renderEquipped();
  }
  // tenues enregistrées : demandées à part, elles s'affichent dès qu'elles arrivent (et se redemandent seules si Roblox refuse)
  async function loadFits(force, n) {
    const uid = S.uid;
    const r = await send({ type: "profile:outfits", uid, force: !!force });
    if (uid !== S.uid) return;
    if (r.ok) S.fits = { list: r.list || [], partial: !!r.partial };
    else if (!(S.fits && S.fits.list)) S.fits = { list: null, partial: false }; // refus : on garde la liste déjà affichée
    renderFits(); loadOutfitThumbs(); remember();
    if ((!r.ok || r.partial) && (n || 0) < 3) setTimeout(() => { if (uid === S.uid && S.fits && (!S.fits.list || S.fits.partial)) loadFits(true, (n || 0) + 1); }, 6000 * ((n || 0) + 1));
  }
  async function loadInfo(force) {
    const uid = S.uid;
    loadFits(force);
    const r = await send({ type: "profile:info", uid, force: !!force });
    if (uid !== S.uid || !r.ok) return;
    S.info = r; S.infoAt = Date.now();
    remember();
    renderStats(); renderAbout(); renderFits(); renderEquipped(); upgradeValues();
    const sig = JSON.stringify((r.items || []).map((x) => x.id).sort());
    if (S.shownSig !== sig) { const first = !S.shownSig; S.shownSig = sig; if (!first || (r.items || []).length) { if (!S.outfit) show3d(); } }
  }

  // ---------- placement dans la page ----------
  // masque les blocs de Roblox remplacés par nos cartes (seulement quand elles ont leurs données)
  function pageStyle() {
    if (document.getElementById("rsuivi-profile-style")) return;
    document.head.append(el("style", { id: "rsuivi-profile-style" }, `
      html.rs-prof .profile-content > .profile-currently-wearing{display:none!important}
      /* Roblox descend Join / Chat de 33 px et compte sur la bio en dessous : sans elle, nos cartes passaient dessous */
      html.rs-prof .user-profile-header .buttons-show-on-desktop{top:0!important}
      html.rs-friends .profile-content > .react-friends-carousel-container{display:none!important}
      html.rs-about .user-profile-header > div:has(> pre.description-content){display:none!important}
      html.rs-about .user-profile-header > div.flex-nowrap.gap-small.flex{display:none!important}
      html.rs-s-store .profile-content > .profile-store{display:none!important}
      html.rs-s-fav .profile-content > .profile-favorite-experiences{display:none!important}
      html.rs-s-comms .profile-content > .profile-communities{display:none!important}
      html.rs-s-badges .profile-content > .profile-carousel{display:none!important}
      html.rs-s-coll .profile-content > .profile-collections{display:none!important}
      html.rs-about #rsuivi-old{display:none!important}`));
  }
  function place() {
    const content = document.querySelector(".profile-content");
    if (!content) return false;
    // page de Roblox (option coupée) : on attend qu'elle soit construite avant d'y ajouter nos cartes
    if (content.id !== "rsuivi-prof-content" && document.readyState === "loading") return false;
    if (!hosts) build();
    pageStyle();
    // tout en haut, dans l'ordre : à propos + chiffres, amis, panneau de suivi, tenue, temps de jeu
    const want = [hosts.stats, hosts.friends, document.getElementById("rsuivi-panel"), hosts.wear, hosts.play, hosts.ltd, hosts.sec].filter(Boolean);
    if (!want.every((n, i) => content.children[i] === n)) content.prepend(...want);
    return true;
  }
  function loop() {
    const uid = uidNow();
    const page = document.documentElement.classList;
    if (!uid) { if (hosts) for (const h of Object.values(hosts)) h.remove(); S.uid = null; page.remove("rs-prof", "rs-about", "rs-friends", ...SECTION_CLASS); return; }
    if (!document.body || !place()) return;
    page.add("rs-prof");
    if (S.uid !== uid) {
      RS.friendCard.close();
      Object.assign(S, { uid, info: null, fits: null, st: null, friends: null, friendsFail: 0, friendsHidden: false, outfit: null, dups: null, cost: null, shownSig: "", sig: {}, lastChange: undefined, infoAt: Date.now(), friendsAt: Date.now() });
      page.remove("rs-about", "rs-friends", ...SECTION_CLASS);
      Object.assign(S, { ltd: null, ltdFail: false, ltdAll: false, sec: null, secFail: false, secTry: 0, secAll: {} });
      restore(uid);
      renderStats(); renderAbout(); renderFriends(); renderFits(true); renderEquipped(); renderPlay(); renderLtd();
      loadState(); loadInfo(); loadFriends();
      if (S.ltdSeen) loadLimiteds();
      if (S.secSeen) loadSections();
      renderSections();
      if (S.fits) loadOutfitThumbs();
      if (S.seen) show3d();
    } else if (!document.hidden) {
      if (Date.now() - S.infoAt > 120000) { S.infoAt = Date.now(); loadInfo(); loadState(); }
      if (Date.now() - S.friendsAt > 60000) { S.friendsAt = Date.now(); loadFriends(); } // statuts des amis
    }
  }

  function start() {
    const run = () => { try { loop(); } catch (e) { console.warn("[Roblox Suivi] profil", e); } };
    setInterval(run, 800);
    window.addEventListener("rsuivi-kick", run);
    // notre page de profil vient d'apparaître : les cartes s'y posent tout de suite
    new MutationObserver(() => { const uid = uidNow(); if (uid && uid !== S.uid && document.getElementById("rsuivi-prof-content")) run(); }).observe(document.documentElement, { childList: true, subtree: true });
    run();
    let timer = 0;
    try {
      chrome.storage.onChanged.addListener((ch) => {
        if (ch.opts) { opts = ch.opts.newValue || {}; if (S.uid && hosts) renderAbout(); }
        if (!S.uid || !(ch.events || ch.pres || ch.tracked || ch.stats || ch.snap)) return;
        clearTimeout(timer);
        timer = setTimeout(loadState, 600);
      });
    } catch (e) { /* extension rechargée */ }
  }
  // réglage « Nouvelle présentation des profils » : actif par défaut
  if (window.RSAV) {
    try { chrome.storage.local.get(["opts", "profCards"]).then((r) => { opts = r.opts || {}; cards = r.profCards || {}; if (opts.profileCards !== false) start(); }, start); } catch (e) { start(); }
  }
})();
