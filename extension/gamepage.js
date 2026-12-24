// Page d'un jeu à nous : image, Jouer, chiffres, description, passes, badges et serveurs. La dernière version vue est gardée
// sur ton PC et le survol d'un jeu prépare ses données : au clic, la page est déjà là. Les achats, les serveurs privés et
// les événements restent sur la page de Roblox (bouton « Page Roblox complète », ou réglage « ownGame » pour tout lui rendre).
(() => {
  "use strict";
  if (window.__rsGamePage) return;
  window.__rsGamePage = true;

  const html = document.documentElement;
  const GAME = /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/games\/(\d+)(?:\/[^/]*)?\/?$/i;
  let opts = {}, optsReady = false, host = null, started = false, mo = null;

  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false })); } catch (e) { res({ ok: false, error: "extension" }); }
  });
  const okImg = (u) => typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.(rbxcdn\.com|roblox\.com)\//i.test(u);

  // ---------- préparation : la souris sur un jeu (n'importe où sur le site) fait lire ses infos avant le clic ----------
  const asked = new Map();
  let hoverT = 0;
  const linkOf = (ev) => (ev.composedPath ? ev.composedPath() : [ev.target]).find((n) => n && n.tagName === "A" && n.href) || null;
  function placeOf(a) {
    try { const u = new URL(a.href, location.origin); const m = u.origin === location.origin && GAME.exec(u.pathname); return m ? Number(m[1]) : 0; } catch (e) { return 0; }
  }
  function keepHint(place, a) {
    try {
      const img = a.querySelector("img"), name = (a.getAttribute("title") || (a.querySelector("[title]") || {}).title || (a.querySelector(".game-card-name, b, .name") || {}).textContent || "").trim();
      if (!name && !img) return;
      sessionStorage.setItem("rsGameHint", JSON.stringify({ p: place, n: name.slice(0, 120), i: img && okImg(img.src) ? img.src : "" }));
    } catch (e) {}
  }
  function prefetch(place) {
    if (!optsReady || opts.ownGame === false || Date.now() - (asked.get(place) || 0) < 45000) return;
    asked.set(place, Date.now());
    send({ type: "game:get", placeId: place, prefetch: true });
  }
  document.addEventListener("mouseover", (ev) => {
    const a = linkOf(ev), place = a ? placeOf(a) : 0;
    clearTimeout(hoverT);
    if (place) hoverT = setTimeout(() => prefetch(place), 120);
  }, { capture: true, passive: true });
  document.addEventListener("pointerdown", (ev) => {
    const a = linkOf(ev), place = a ? placeOf(a) : 0;
    if (place) { keepHint(place, a); prefetch(place); }
  }, { capture: true, passive: true });

  try {
    chrome.storage.local.get("opts").then((r) => { opts = r.opts || {}; optsReady = true; begin(); }, () => { optsReady = true; begin(); });
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { opts = ch.opts.newValue || {}; if (host && opts.ownGame === false) location.reload(); } });
  } catch (e) { optsReady = true; }

  // ---------- notre page : seulement sur une page de jeu ordinaire ----------
  // Un lien spécial (serveur privé, invitation, données de lancement…) doit passer par la page de Roblox.
  const SPECIAL = /[?&](rs|privateServerLinkCode|linkCode|accessCode|reservedServerAccessCode|gameInstanceId|launchData|shareLinks?|code|type|inviterId|friendId|referredByPlayerId|preopenCreatePrivateServerModal)=/i;
  const match = GAME.exec(location.pathname);
  const HASH = { "": "about", "#": "about", "#!/about": "about", "#!/store": "store", "#!/game-instances": "servers" };
  if (!match || SPECIAL.test(location.search) || !(location.hash in HASH)) return;
  const PID = Number(match[1]);

  let root = null, ui = {}, G = null, ME = null, MORE = null, SRV = null;
  // banni de ce jeu : le texte de Roblox (avec le message des modérateurs) ; « seeAnyway » = voir la page malgré tout
  let BAN = "", seeAnyway = false;
  const myId = () => { const m = document.querySelector('meta[name="user-data"]'); return m ? Number(m.getAttribute("data-userid")) || 0 : 0; };
  const banOf = (me) => (me && !me.signedOut && !me.playable && /\b(banned|banni|bannie|exclue?)\b/i.test(me.playText || "") ? me.playText : "");
  let tab = HASH[location.hash], shot = 0, failed = false, srvSort = "friends", cut = false;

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
  const svg = (inner) => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "2"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    s.innerHTML = inner;
    return s;
  };
  const ICO = {
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>',
    star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.300 4.100 1.1 5.9L12 16.900l-5.3 2.8 1.1-5.9L3.500 9.700l5.9-.8z"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0"/>',
    like: '<path d="M7 11v9H4v-9zM7 11l4-7c1.7 0 2.700 1.200 2.400 2.800L13 10h5.600c1.300 0 2.200 1.200 1.900 2.400l-1.500 6.200c-.2.800-1 1.400-1.900 1.400H7"/>',
    dislike: '<path d="M17 13V4h3v9zM17 13l-4 7c-1.700 0-2.700-1.200-2.400-2.800L11 14H5.400c-1.300 0-2.200-1.200-1.900-2.400L5 5.400C5.200 4.600 6 4 6.900 4H17"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
  };
  const fmtN = (n) => n >= 1e9 ? (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B" : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M" : n >= 1000 ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, "") + "K" : String(n);
  const fmtD = (iso) => { const d = new Date(iso); return isNaN(d) ? "—" : d.toLocaleDateString(RS.lang() === "en" ? "en-US" : "fr-FR", { day: "numeric", month: "short", year: "numeric" }); };
  const slug = () => location.pathname;

  const CSS = `
    :host{all:initial;display:block}
    *{box-sizing:border-box}[hidden]{display:none!important}
    .wrap{font:13px/1.4 "Builder Sans",Arial,sans-serif;color:var(--rs-fg,#f2f4f5);max-width:1160px;margin:0 auto;padding:0 0 60px}
    a{color:inherit}
    button{font:inherit}
    .card{border-radius:16px;background:color-mix(in srgb,var(--rs-bg,#16181a) 90%,transparent);border:1px solid var(--rs-bd,#3a3d40)}
    .hero{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(300px,1fr);gap:18px;padding:16px;margin:0 0 14px}
    @media(max-width:1000px){.hero{grid-template-columns:minmax(0,1fr)}}
    .media{min-width:0}
    .big{position:relative;width:100%;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:var(--rs-hv2,#393b3d)}
    .big img{display:block;width:100%;height:100%;object-fit:cover}
    .big .nav{all:unset;cursor:pointer;position:absolute;top:50%;transform:translateY(-50%);width:36px;height:36px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .1s}
    .big:hover .nav,.big .nav:focus-visible{opacity:1}.big .nav.l{left:10px}.big .nav.r{right:10px}.big .nav svg{width:20px;height:20px}
    .strip{display:flex;gap:8px;margin-top:8px;overflow-x:auto;scrollbar-width:none}.strip::-webkit-scrollbar{display:none}
    .strip button{all:unset;cursor:pointer;flex:none;width:96px;aspect-ratio:16/9;border-radius:8px;overflow:hidden;border:2px solid transparent;opacity:.6}
    .strip button.on{border-color:var(--rs-fg,#f2f4f5);opacity:1}.strip button:hover{opacity:1}.strip img{width:100%;height:100%;object-fit:cover;display:block}
    .side{display:flex;flex-direction:column;gap:12px;min-width:0}
    h1{margin:0;font-size:27px;line-height:1.15;font-weight:800;word-break:break-word}
    .by{color:var(--rs-mut,#9a9c9e);font-weight:700}.by a{color:var(--rs-fg,#f2f4f5);text-decoration:none}.by a:hover{text-decoration:underline}
    .by i{display:inline-block;width:13px;height:13px;border-radius:50%;background:#335fff;color:#fff;font:800 9px/13px Arial;text-align:center;font-style:normal;margin-left:4px}
    .playrow{margin-top:auto}
    .play{all:unset;box-sizing:border-box;cursor:pointer;width:100%;height:56px;border-radius:12px;background:#335fff;color:#fff;display:flex;align-items:center;justify-content:center;gap:10px;font-size:18px;font-weight:800}
    .play:hover{filter:brightness(1.1)}.play:focus-visible{outline:3px solid #8fb0ff;outline-offset:2px}.play svg{width:26px;height:26px}
    .play.off{background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5);font-size:14px;text-align:center;padding:0 12px}
    .acts{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
    .act{all:unset;box-sizing:border-box;cursor:pointer;min-width:0;height:54px;border-radius:12px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:11px;font-weight:700}
    .act:hover:not(:disabled){background:var(--rs-hv2,#393b3d)}.act:focus-visible{outline:2px solid #8fb0ff}.act:disabled{cursor:default;opacity:.55}.act svg{width:19px;height:19px}
    .act.on{border-color:#ffb02e;color:#ffb02e}.act.on svg{fill:currentColor}.act.up.on{border-color:#2fb35a;color:#4fd27a}.act.dn.on{border-color:#f0555f;color:#f0555f}
    .ratio{height:5px;border-radius:3px;background:#f0555f;overflow:hidden}.ratio i{display:block;height:100%;background:#2fb35a}
    .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:12px;margin:0 0 14px}
    @media(max-width:640px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
    .stats div{padding:6px 8px;text-align:center}.stats span{display:block;color:var(--rs-mut,#9a9c9e);font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.03em}.stats b{display:block;font-size:17px;font-weight:800;margin-top:3px}
    .sec{padding:14px 16px 16px;margin:0 0 14px}
    h3{margin:0 0 10px;font-size:18px;font-weight:800;display:flex;align-items:center;gap:8px}h3 small{font-size:12px;color:var(--rs-mut,#9a9c9e)}
    .tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px;margin:0 0 14px}
    .tabs button{all:unset;cursor:pointer;text-align:center;padding:10px 0;border-radius:12px;font-weight:800;font-size:14px;color:var(--rs-mut,#9a9c9e)}
    .tabs button.on{background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5)}.tabs button:hover{color:var(--rs-fg,#f2f4f5)}.tabs button:focus-visible{outline:2px solid #8fb0ff}
    .desc{white-space:pre-wrap;word-break:break-word;margin:0;max-width:900px;font-size:13.5px}
    .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}
    .it{display:block;text-decoration:none;border-radius:12px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);padding:8px;min-width:0;content-visibility:auto;contain-intrinsic-size:auto 200px}
    a.it:hover{border-color:var(--rs-mut,#9a9c9e)}
    .it .im{width:100%;aspect-ratio:1;border-radius:9px;background:var(--rs-hv2,#393b3d);overflow:hidden}.it img{display:block;width:100%;height:100%;object-fit:cover}
    .it b{display:block;margin-top:7px;font-size:12.5px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .it small{display:block;color:var(--rs-mut,#9a9c9e);font-weight:700;font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.it small.ok{color:#4fd27a}
    .friends{display:flex;gap:10px;flex-wrap:wrap}
    .fr{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);min-width:0}
    .fr img,.fr i{width:40px;height:40px;border-radius:50%;background:var(--rs-hv2,#393b3d);display:block}.fr a{text-decoration:none;font-weight:800}.fr small{display:block;color:var(--rs-mut,#9a9c9e);font-weight:600}
    .btn{all:unset;box-sizing:border-box;cursor:pointer;min-height:34px;padding:0 14px;display:inline-flex;align-items:center;justify-content:center;border-radius:10px;font-weight:800;font-size:12.5px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);color:var(--rs-fg,#f2f4f5)}
    .btn:hover{background:var(--rs-hv2,#393b3d)}.btn:focus-visible{outline:2px solid #8fb0ff}.btn.go{background:#2fb35a;border-color:#2fb35a;color:#fff}.btn.go:hover{filter:brightness(1.1)}
    .bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 10px}.bar .sp{flex:1}
    select{font:inherit;font-weight:700;height:34px;border-radius:10px;background:var(--rs-hv,#2a2c2e);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);padding:0 8px}
    .srv{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}
    .s{padding:10px 12px;border-radius:12px;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);display:flex;flex-direction:column;gap:7px;content-visibility:auto;contain-intrinsic-size:auto 140px}
    .s.fr2{border-color:#2fb35a}.s b{font-size:15px}.s small{color:var(--rs-mut,#9a9c9e);font-weight:700}
    .heads{display:flex;align-items:center;min-height:30px}.heads img{width:30px;height:30px;border-radius:50%;margin-right:-6px;background:var(--rs-hv2,#393b3d)}.heads img.f{box-shadow:0 0 0 2px #2fb35a}.heads span{margin-left:12px;color:var(--rs-mut,#9a9c9e);font-weight:700}
    .fill{height:5px;border-radius:3px;background:var(--rs-hv2,#393b3d);overflow:hidden}.fill i{display:block;height:100%;background:#335fff}
    .note{color:var(--rs-mut,#9a9c9e);font-weight:700;padding:14px 0;text-align:center}
    .foot{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:6px}
    .toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:5;padding:10px 16px;border-radius:12px;background:#111;color:#fff;font-weight:700;border:1px solid #444;max-width:90vw}
    .wrap.banned>:not(.ban){display:none!important}
    .ban{max-width:640px;margin:24px auto;padding:30px 26px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:12px;border-color:#f0555f}
    .ban .pic{width:132px;height:132px;border-radius:24px;overflow:hidden;background:var(--rs-hv2,#393b3d);border:3px solid #f0555f}
    .ban .pic img{display:block;width:100%;height:100%;object-fit:cover;filter:grayscale(1)}
    .ban .tag{background:#f0555f;color:#1a1a1a;font-weight:800;border-radius:14px;padding:3px 14px;font-size:12px;text-transform:uppercase;letter-spacing:.05em}
    .ban h2{margin:0;font-size:26px;line-height:1.2;font-weight:800}
    .ban .msg{width:100%;text-align:left;background:var(--rs-hv,#2a2c2e);border:1px solid var(--rs-bd,#3a3d40);border-left:4px solid #f0555f;border-radius:12px;padding:12px 14px}
    .ban .msg span{display:block;color:var(--rs-mut,#9a9c9e);font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;margin-bottom:6px}
    .ban .msg p{margin:0;white-space:pre-wrap;word-break:break-word;font-size:14px}
    .ban .mut{color:var(--rs-mut,#9a9c9e);font-weight:700;margin:0}
    .why{margin:0;color:var(--rs-mut,#9a9c9e);font-weight:700;font-size:12px;white-space:pre-wrap;word-break:break-word}
    .sk{background:var(--rs-hv,#2a2c2e);border-radius:10px;animation:skp 1s ease-in-out infinite alternate}
    @keyframes skp{from{opacity:.45}to{opacity:1}}
  `;

  function toast(text) {
    ui.toast.textContent = text;
    ui.toast.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { ui.toast.hidden = true; }, 5000);
  }

  // ---------- banni : un écran à part, avec ce que Roblox dit du bannissement ----------
  function drawBan() {
    if (!ui.wrap) return;
    const on = !!BAN && !seeAnyway;
    ui.wrap.classList.toggle("banned", on);
    ui.ban.hidden = !on;
    if (!on) return;
    // « Tu es banni… Message de modération : » puis le message : on sépare les deux
    const cut1 = BAN.indexOf("\n"), head = (cut1 < 0 ? BAN : BAN.slice(0, cut1)).trim(), reason = cut1 < 0 ? "" : BAN.slice(cut1).trim();
    const c = (G && G.creator) || {}, pic = G && (G.icon || (G.thumbs || [])[0]);
    const home = c.id ? (c.type === "Group" ? "/communities/" + c.id : "/users/" + c.id + "/profile") : "";
    ui.ban.replaceChildren(
      el("div", { class: "pic" }, okImg(pic) ? el("img", { src: pic, alt: "" }) : ""),
      el("div", { class: "tag" }, t("Banni")),
      el("h2", {}, t("Tu es banni de ce jeu")),
      el("p", { class: "mut" }, (G && G.name) || "", c.name ? " · " + c.name : ""),
      reason ? el("div", { class: "msg" }, el("span", {}, t("Message des modérateurs")), el("p", {}, reason)) : "",
      el("p", { class: "why" }, reason ? head.replace(/(^|[.!?])[^.!?]*:\s*$/, "$1") : head),
      el("p", { class: "mut" }, t("Ce bannissement vient de ce jeu, pas de ton compte Roblox.")),
      el("div", { class: "foot" },
        el("button", { type: "button", class: "btn", onclick: () => history.back() }, t("Retour")),
        el("button", { type: "button", class: "btn", onclick: () => location.assign("/home") }, t("Accueil")),
        home ? el("button", { type: "button", class: "btn", onclick: () => location.assign(home) }, t("Voir les créateurs")) : "",
        el("button", { type: "button", class: "btn", onclick: () => { seeAnyway = true; drawAll(); } }, t("Voir la page du jeu"))));
  }

  // ---------- en-tête ----------
  function drawMedia() {
    const list = (G.thumbs && G.thumbs.length ? G.thumbs : [G.icon]).filter(okImg);
    const key = list.join("|");
    if (ui.media.dataset.k === key && ui.media.firstChild) return;
    ui.media.dataset.k = key;
    shot = 0;
    const big = el("div", { class: "big" }), img = el("img", { alt: G.name || "", decoding: "async", fetchpriority: "high" });
    if (!list.length) { big.classList.add("sk"); ui.media.replaceChildren(big); return; }
    const thumbs = list.map((u, i) => el("button", { type: "button", "aria-label": t("Image ") + (i + 1), onclick: () => show(i) }, el("img", { src: u, alt: "", loading: "lazy", decoding: "async" })));
    function show(i) {
      shot = (i + list.length) % list.length;
      img.src = list[shot];
      thumbs.forEach((b, k) => b.classList.toggle("on", k === shot));
    }
    big.append(img);
    if (list.length > 1) big.append(el("button", { type: "button", class: "nav l", "aria-label": t("Précédent"), onclick: () => show(shot - 1) }, svg(ICO.left)), el("button", { type: "button", class: "nav r", "aria-label": t("Suivant"), onclick: () => show(shot + 1) }, svg(ICO.right)));
    ui.media.replaceChildren(big, list.length > 1 ? el("div", { class: "strip" }, thumbs) : "");
    show(0);
  }

  // jeu payant : on l'achète ici ; sinon on dit pourquoi on ne peut pas jouer
  let priced = false;
  async function cannotPlay() {
    if (ME.playStatus === "PurchaseRequired") {
      const r = await send({ type: "act:gameprice", id: G.u });
      if (r.ok && r.price > 0) {
        const buy = window.RSShop.buy({ el, send }, { kind: "game", id: G.u, price: r.price, cls: "btn go", done: () => setTimeout(() => location.reload(), 1200) });
        if (ui.play.isConnected) ui.play.replaceWith(buy);
        return;
      }
    }
    toast(ME.playText || t("Ce jeu n'est pas jouable pour toi."));
  }

  function play() {
    if (BAN) { seeAnyway = false; drawBan(); return window.scrollTo(0, 0); }
    if (ME && !ME.playable) return cannotPlay();
    ui.playLabel.textContent = t("Lancement…");
    clearTimeout(play.t);
    play.t = setTimeout(() => { ui.playLabel.textContent = t("Jouer"); }, 4000);
    window.postMessage({ rsuiviPlay: PID }, location.origin);
  }

  async function act(name, on, apply, undo) {
    apply();
    drawSide();
    const r = await send({ type: "game:act", universeId: G.u, act: name, on });
    if (!r.ok) { undo(); drawSide(); toast(t("Roblox a refusé : ") + (r.error || "?")); }
  }
  const setFav = () => { const was = ME.fav; act("fav", !was, () => { ME.fav = !was; G.favs += was ? -1 : 1; }, () => { ME.fav = was; G.favs += was ? 1 : -1; }); };
  const setFollow = () => { const was = ME.follow; act("follow", !was, () => { ME.follow = !was; }, () => { ME.follow = was; }); };
  function setVote(up) {
    if (ME.vote === up) return toast(t("Tu as déjà donné cet avis."));
    const was = ME.vote, u0 = G.up, d0 = G.down;
    act("vote", up, () => { ME.vote = up; if (was === true) G.up--; if (was === false) G.down--; if (up) G.up++; else G.down++; }, () => { ME.vote = was; G.up = u0; G.down = d0; });
  }

  // les icônes que Roblox met sur les mêmes boutons
  function actIcon(icon, on) {
    const name = icon === ICO.star ? (on ? "filled-star" : "regular-star") : icon === ICO.bell ? "regular-bell" : "filled-thumb-up";
    const drawn = svg(icon);
    drawn.style.width = drawn.style.height = "100%";
    const n = window.RSIcons.make(name, "19px", drawn);
    if (icon === ICO.dislike && window.RSIcons.has(name)) n.style.transform = "rotate(180deg)";
    return n;
  }
  function actButton(cls, on, icon, label, title, onclick, disabled) {
    return el("button", { type: "button", class: "act " + cls + (on ? " on" : ""), title: title || label, "aria-pressed": on ? "true" : "false", disabled: disabled ? "disabled" : false, onclick }, actIcon(icon, on), el("span", {}, label));
  }

  function drawSide() {
    const c = G.creator || {};
    const href = c.id ? (c.type === "Group" ? "/communities/" + c.id : "/users/" + c.id + "/profile") : "";
    ui.title.textContent = G.name || "";
    ui.by.replaceChildren(...(c.name ? [t("Par "), el("a", { href }, c.name), c.verified ? window.RSBadges.one("verified") : ""] : [""]));

    const blocked = !!BAN || (ME && !ME.playable);
    const why = !blocked ? "" : BAN ? t("Tu es banni de ce jeu") : ME.playStatus === "PurchaseRequired" ? t("Jeu payant") : t("Indisponible pour ton compte");
    ui.playLabel = el("span", {}, blocked ? why : t("Jouer"));
    ui.play.className = "play" + (blocked ? " off" : "");
    ui.play.replaceChildren(blocked ? "" : svg(ICO.play), ui.playLabel);
    // jeu payant : le bouton d'achat remplace « Jouer » dès qu'on connaît le prix
    if (!priced && G && G.u && ME && !BAN && !ME.playable && ME.playStatus === "PurchaseRequired") { priced = true; cannotPlay(); }

    const tot = (G.up || 0) + (G.down || 0), known = !!(ME && !ME.signedOut);
    ui.acts.replaceChildren(
      actButton("", known && ME.fav, ICO.star, known && ME.fav ? t("Favori") : t("Ajouter"), t("Favori"), setFav, !known || ME.fav == null),
      actButton("", known && ME.follow, ICO.bell, known && ME.follow ? t("Activé") : t("Notifier"), t("Notifications de mises à jour"), setFollow, !known || ME.follow == null || !ME.canFollow),
      actButton("up", known && ME.vote === true, ICO.like, tot ? fmtN(G.up) : "—", known && !ME.canVote ? t("Il faut avoir joué pour donner un avis") : t("J'aime"), () => setVote(true), !known || !ME.canVote),
      actButton("dn", known && ME.vote === false, ICO.dislike, tot ? fmtN(G.down) : "—", known && !ME.canVote ? t("Il faut avoir joué pour donner un avis") : t("Je n'aime pas"), () => setVote(false), !known || !ME.canVote),
    );
    ui.ratio.hidden = !tot;
    ui.ratio.title = tot ? Math.round(G.up / tot * 100) + " %" : "";
    if (tot) ui.ratio.firstChild.style.width = (G.up / tot * 100).toFixed(1) + "%";
  }

  function drawStats() {
    const tot = (G.up || 0) + (G.down || 0);
    const cell = (label, value) => el("div", {}, el("span", {}, label), el("b", {}, value));
    ui.stats.hidden = false;
    ui.stats.replaceChildren(
      cell(t("Joueurs en ce moment"), (G.playing || 0).toLocaleString()),
      cell(t("Avis positifs"), tot ? Math.round(G.up / tot * 100) + " %" : "—"),
      cell(t("Visites"), fmtN(G.visits || 0)),
      cell(t("Favoris"), fmtN(G.favs || 0)),
      cell(t("Joueurs par serveur"), G.max || "—"),
      cell(t("Créé le"), fmtD(G.created)),
      cell(t("Mis à jour le"), fmtD(G.updated)),
      G.genre ? cell(t("Genre"), t(G.genre)) : "",
    );
  }

  // ---------- amis présents ----------
  const join = (place, server) => window.postMessage({ rsuiviServer: { place, id: server } }, location.origin);
  function drawFriends() {
    const list = (ME && ME.friends) || [];
    ui.friends.hidden = !list.length;
    if (!list.length) return;
    ui.friends.replaceChildren(el("h3", {}, t("Amis dans ce jeu"), el("small", {}, list.length)), el("div", { class: "friends" }, list.map((f) => el("div", { class: "fr" },
      okImg(f.h) ? el("img", { src: f.h, alt: "" }) : el("i"),
      el("div", {}, el("a", { href: "/users/" + f.id + "/profile" }, f.d), el("small", {}, f.loc || t("En jeu"))),
      f.server && f.place && !BAN ? el("button", { type: "button", class: "btn go", onclick: () => join(f.place, f.server) }, t("Rejoindre")) : ""))));
  }

  // ---------- onglets ----------
  const item = (href, img, name, sub, cls) => el(href ? "a" : "div", { class: "it", href: href || false, title: name }, el("div", { class: "im" }, okImg(img) ? el("img", { src: img, alt: "", loading: "lazy", decoding: "async" }) : ""), el("b", {}, name), sub ? el("small", { class: cls || false }, sub) : "");

  function aboutTab() {
    const out = [el("div", { class: "card sec" }, el("h3", {}, t("Description")), el("p", { class: "desc" }, G.desc || t("Aucune description.")))];
    const invite = new URLSearchParams(location.search).get("privateServerLinkCode");
    if (invite) out.unshift(el("div", { class: "card sec" }, el("h3", {}, t("Invitation à un serveur privé")), el("button", { type: "button", class: "btn go", onclick: () => joinPrivate("", invite) }, t("Rejoindre"))));
    if (MORE && MORE.events && MORE.events.length) out.push(el("div", { class: "card sec" }, el("h3", {}, t("Événements"), el("small", {}, MORE.events.length)), MORE.events.map((ev) => el("div", { style: "border-top:1px solid #3a3d40;padding:10px 0;display:flex;gap:12px;align-items:center;flex-wrap:wrap" },
      el("div", { style: "flex:1;min-width:220px" }, el("b", {}, ev.title), el("small", { style: "display:block" }, new Date(ev.start).toLocaleString() + " → " + new Date(ev.end).toLocaleString()), ev.desc ? el("p", { class: "desc", style: "margin:4px 0 0" }, ev.desc) : false),
      sure(ev.going ? t("Je participe ✓") : t("Me prévenir"), null, async () => { const r = await send({ type: "act:rsvp", id: ev.id, on: !ev.going }); if (r.ok) { ev.going = !ev.going; drawTab(); } return r; })))));
    if (MORE && MORE.badges.length) out.push(el("div", { class: "card sec" }, el("h3", {}, t("Badges"), el("small", {}, MORE.badges.length)), el("div", { class: "grid" }, MORE.badges.map((b) => item("/badges/" + b.id + "/-", b.i, b.n, b.desc)))));
    if (MORE && MORE.recs.length) out.push(el("div", { class: "card sec" }, el("h3", {}, t("Jeux recommandés")), el("div", { class: "grid" }, MORE.recs.map((r) => item("/games/" + r.p + "/-", r.i, r.n, fmtN(r.pc) + " " + t("joueurs"))))));
    return out;
  }
  function storeTab() {
    if (!MORE) return [el("div", { class: "card sec" }, el("div", { class: "note" }, t("Chargement…")))];
    const sale = MORE.passes.filter((p) => p.sale || p.owned);
    return [el("div", { class: "card sec" }, el("h3", {}, t("Passes"), el("small", {}, sale.length)),
      sale.length ? el("div", { class: "grid" }, sale.map((p) => item("/game-pass/" + p.id + "/-", p.i, p.n, p.owned ? t("Possédé") : p.price != null ? window.RSIcons.robux("R$ " + Number(p.price).toLocaleString()) : t("Gratuit"), p.owned ? "ok" : ""))) : el("div", { class: "note" }, t("Ce jeu ne vend aucun passe.")))];
  }

  function serverList() {
    const friends = new Map();
    for (const f of (ME && ME.friends) || []) if (f.server) (friends.get(f.server) || friends.set(f.server, []).get(f.server)).push(f);
    const all = (SRV.servers || []).slice();
    for (const [id, fs] of friends) if (!all.some((x) => x.id === id)) all.push({ id, n: 0, max: 0, hidden: true, place: fs[0].place });
    const fr = (x) => (friends.get(x.id) || []).length;
    const isFull = (x) => (x.max > 0 && x.n >= x.max ? 1 : 0);
    const order = { friends: (a, b) => fr(b) - fr(a) || isFull(a) - isFull(b) || b.n - a.n, few: (a, b) => a.n - b.n, many: (a, b) => b.n - a.n, ping: (a, b) => (a.ping == null) - (b.ping == null) || a.ping - b.ping }[srvSort];
    all.sort(order);
    if (!all.length) return el("div", { class: "note" }, t("Aucun serveur public en ce moment."));
    return el("div", { class: "srv" }, all.slice(0, 60).map((x) => {
      const fs = friends.get(x.id) || [], heads = (x.tokens || []).map((k) => (SRV.heads || {})[k]).filter(okImg);
      const full = !x.hidden && x.max > 0 && x.n >= x.max;
      const b = el("button", { type: "button", class: "btn go", onclick: () => join(x.place || PID, x.id) }, t("Rejoindre"));
      if (full && !BAN) queueLabel(x, b);
      return el("div", { class: "s" + (fs.length ? " fr2" : "") },
        el("div", {}, el("b", {}, x.hidden ? "?" : x.n + " / " + x.max), " " + (x.hidden ? t("Serveur d'un ami, non listé") : t("joueurs"))),
        el("small", {}, fs.length ? t("Ami : ") + fs.map((f) => f.d).join(", ") : [x.ping != null ? x.ping + " ms" : "", x.fps ? x.fps + " FPS" : ""].filter(Boolean).join(" · ") || "—"),
        el("div", { class: "heads" }, fs.slice(0, 3).map((f) => okImg(f.h) ? el("img", { class: "f", src: f.h, alt: f.d, title: f.d }) : ""), heads.map((u) => el("img", { src: u, alt: "", loading: "lazy" })), !x.hidden && x.n > heads.length ? el("span", {}, "+" + (x.n - heads.length)) : ""),
        x.max ? el("div", { class: "fill" }, el("i", { style: "width:" + Math.min(100, Math.round(x.n / x.max * 100)) + "%" })) : "",
        BAN ? "" : b);
    }));
  }
  // serveur plein : nombre en attente donné par Roblox (6 serveurs au plus, pour ne pas le fâcher)
  const queues = new Map();
  function queueLabel(x, b) {
    const set = (r) => { b.textContent = r && r.queue ? t("Rejoindre · ") + r.queue + t(" en attente") : t("Plein : faire la queue"); };
    const known = queues.get(x.id);
    if (known) return known.then(set);
    if (queues.size >= 6) return set(null);
    const p = send({ type: "queue:get", placeId: PID, gameId: x.id }).then((r) => (r.ok ? r : null));
    queues.set(x.id, p);
    p.then(set);
  }

  async function loadServers(force) {
    if (SRV && SRV.loading) return;
    const had = SRV && SRV.servers;
    SRV = Object.assign({}, SRV || {}, { loading: true });
    if (force) queues.clear();
    if (!had) drawTab();
    const r = await send({ type: "servers:list", placeId: PID, pages: 1, force: !!force });
    SRV = r.ok ? { servers: r.servers || [], heads: r.heads || {} } : { servers: had || null, heads: (SRV && SRV.heads) || {}, error: r.error || "?" };
    drawTab();
  }
  function serversTab() {
    if (!SRV) { loadServers(); return [...ui.body.childNodes]; } // loadServers a déjà dessiné « Chargement… »
    const sel = el("select", { "aria-label": t("Trier"), onchange: (ev) => { srvSort = ev.target.value; drawTab(); } },
      ...[["friends", "Amis d'abord"], ["few", "Moins de joueurs"], ["many", "Plus de joueurs"], ["ping", "Meilleur ping"]].map(([v, l]) => el("option", { value: v, selected: v === srvSort ? "selected" : false }, t(l))));
    return [privateCard(), el("div", { class: "card sec" },
      el("div", { class: "bar" }, el("h3", { style: "margin:0" }, t("Serveurs publics")), el("span", { class: "sp" }), sel,
        el("button", { type: "button", class: "btn", onclick: () => loadServers(true) }, SRV.loading ? t("Chargement…") : t("Actualiser"))),
      SRV.error ? el("div", { class: "note" }, t("Impossible de charger les serveurs : ") + SRV.error) : "",
      SRV.servers ? serverList() : SRV.error ? "" : el("div", { class: "note" }, t("Chargement…")))];
  }

  // ---------- serveurs privés ----------
  let PS = null;
  const meta = () => document.getElementById("game-detail-meta-data");
  const joinPrivate = (code, link) => window.postMessage({ rsuiviPrivate: { place: PID, code: code || "", link: link || "" } }, location.origin);
  async function loadPrivate() {
    PS = PS || { loading: true };
    const r = await send({ type: "act:ps-list", id: PID });
    PS = r.ok ? { me: r.me, items: r.items, open: PS.open, draft: PS.draft } : { items: [], error: r.error || "?" };
    drawTab();
  }
  // deux clics pour tout ce qui change quelque chose ; « isTrusted » : seul un vrai clic de ta part compte
  function sure(label, ask, run, cls) {
    let armed = 0;
    const b = el("button", { type: "button", class: cls || "btn" }, label);
    b.addEventListener("click", async (e) => {
      if (!e.isTrusted) return;
      if (ask && !armed) { b.replaceChildren(ask); armed = setTimeout(() => { armed = 0; b.replaceChildren(label); }, 5000); return; }
      clearTimeout(armed); armed = 0; b.disabled = true;
      const r = await run();
      b.disabled = false; b.replaceChildren(label);
      if (r && !r.ok) toast(r.error || t("Roblox a refusé ce changement."));
    });
    return b;
  }
  function manage(x) {
    const o = PS.open;
    if (!o.data) return el("div", { class: "note" }, o.error || t("Chargement…"));
    const d = o.data, name = el("input", { type: "text", maxlength: 50, value: d.name, "aria-label": t("Nom du serveur"), style: "padding:8px 12px;border-radius:10px;border:1px solid #3a3d40;background:transparent;color:inherit;font:inherit" });
    const reload = async () => { await openPrivate(x, true); await loadPrivate(); };
    const set = async (patch) => { const r = await send(Object.assign({ type: "act:ps-set", id: x.id }, patch)); if (r.ok) await reload(); return r; };
    return el("div", { style: "display:flex;gap:8px;flex-wrap:wrap;align-items:center" }, name,
      sure(t("Renommer"), null, () => set({ name: name.value })),
      d.link ? el("button", { type: "button", class: "btn", onclick: () => { navigator.clipboard.writeText(d.link).then(() => toast(t("Lien copié ✓")), () => {}); } }, t("Copier le lien")) : false,
      sure(d.link ? t("Nouveau lien") : t("Créer un lien"), d.link ? t("L'ancien lien ne marchera plus : confirmer ?") : null, () => set({ newLink: true })),
      sure(d.friends ? t("Amis autorisés ✓") : t("Autoriser mes amis"), null, () => set({ friends: !d.friends })),
      sure(d.active ? t("Désactiver") : t("Activer"), d.active ? t("Confirmer la désactivation ?") : null, () => set({ active: !d.active })));
  }
  async function openPrivate(x, keep) {
    if (!keep && PS.open && PS.open.id === x.id) { PS.open = null; return drawTab(); }
    PS.open = { id: x.id, data: keep && PS.open ? PS.open.data : null };
    drawTab();
    const r = await send({ type: "act:ps-get", id: x.id });
    if (!PS.open || PS.open.id !== x.id) return;
    if (r.ok) PS.open.data = r; else PS.open.error = r.error || t("Roblox a refusé ce changement.");
    drawTab();
  }
  function privateCard() {
    if (!PS) { PS = { loading: true }; loadPrivate(); }
    const m = meta(), canCreate = !!m && m.dataset.canCreateServer === "True", price = m ? Number(m.dataset.privateServerPrice) || 0 : 0;
    const name = el("input", { type: "text", maxlength: 50, value: PS.draft || "", oninput: (e) => { PS.draft = e.target.value; }, placeholder: t("Nom du serveur"), "aria-label": t("Nom du serveur"), style: "padding:8px 12px;border-radius:10px;border:1px solid #3a3d40;background:transparent;color:inherit;font:inherit" });
    const robux = (s) => window.RSIcons.robux(s);
    const create = canCreate ? el("div", { style: "display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px" }, name,
      sure(price ? robux(t("Créer") + " · R$ " + price.toLocaleString() + " " + t("par mois")) : t("Créer (gratuit)"), price ? robux(t("Confirmer") + " : R$ " + price.toLocaleString() + " " + t("par mois")) : null, async () => {
        if (!name.value.trim()) return { ok: false, error: t("Donne un nom au serveur.") };
        const r = await send({ type: "act:ps-create", id: G.u, name: name.value, price });
        if (r.ok) await loadPrivate();
        return r;
      }, "btn go")) : false;
    const items = (PS.items || []).map((x) => el("div", { style: "border-top:1px solid #3a3d40;padding:10px 0;display:flex;flex-direction:column;gap:8px" },
      el("div", { style: "display:flex;gap:10px;align-items:center;flex-wrap:wrap" }, el("b", {}, x.name), el("small", {}, x.owner), el("small", {}, x.n + " / " + x.max), el("span", { style: "flex:1" }),
        x.ownerId === PS.me ? el("button", { type: "button", class: "btn", onclick: () => openPrivate(x) }, t("Gérer")) : false,
        x.code ? el("button", { type: "button", class: "btn go", onclick: () => joinPrivate(x.code) }, t("Rejoindre")) : false),
      PS.open && PS.open.id === x.id ? manage(x) : false));
    return el("div", { class: "card sec" }, el("h3", {}, t("Serveurs privés"), PS.items ? el("small", {}, PS.items.length) : false), create,
      PS.error ? el("div", { class: "note" }, t("Impossible de charger les serveurs : ") + PS.error)
        : PS.loading ? el("div", { class: "note" }, t("Chargement…"))
          : items.length ? el("div", {}, items) : el("div", { class: "note" }, canCreate ? t("Tu n'as pas encore de serveur privé ici.") : t("Ce jeu ne propose pas de serveurs privés.")));
  }

  function drawTab() {
    if (!ui.body || !G || !G.u) return;
    for (const b of ui.tabs.children) { const on = b.dataset.t === tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false"); }
    const nodes = tab === "store" ? storeTab() : tab === "servers" ? serversTab() : aboutTab();
    ui.body.replaceChildren(...nodes);
  }
  function setTab(v) {
    tab = v;
    try { history.replaceState(history.state, "", location.pathname + location.search + "#!/" + (v === "servers" ? "game-instances" : v)); } catch (e) {}
    drawTab();
  }

  function drawAll() {
    if (!G) return;
    drawBan();
    drawMedia();
    drawSide();
    if (!G.u) return;
    drawStats();
    drawFriends();
    drawTab();
  }

  // ---------- données ----------
  let store = {};
  function persist() {
    if (!G || !G.u) return;
    store[PID] = { t: Date.now(), g: G, m: MORE, b: BAN ? { u: myId(), x: BAN } : null };
    const keys = Object.keys(store).sort((a, b) => store[b].t - store[a].t);
    for (const k of keys.slice(25)) delete store[k];
    try { chrome.storage.local.set({ rsGames: store }); } catch (e) {}
  }
  const metaUni = () => { const m = document.getElementById("game-detail-meta-data"); return m ? Number(m.dataset.universeId) || 0 : 0; };

  let mineAt = 0, moreAsked = false;
  async function loadMine(u) {
    mineAt = Date.now();
    const r = await send({ type: "game:me", universeId: u });
    if (!r.ok || !G) return;
    ME = r;
    BAN = banOf(r);
    drawBan(); drawSide(); drawFriends();
    if (tab === "servers") drawTab();
    persist();
  }
  async function loadMore(u) {
    if (moreAsked) return;
    moreAsked = true;
    const r = await send({ type: "game:more", universeId: u });
    if (!r.ok) return;
    const next = { passes: r.passes, badges: r.badges, recs: r.recs, events: r.events || [] };
    const same = JSON.stringify(next) === JSON.stringify(MORE);
    MORE = next;
    if (!same && tab !== "servers") drawTab();
    persist();
  }
  async function load() {
    const u = (G && G.u) || metaUni();
    if (u) { loadMine(u); loadMore(u); }
    const r = await send({ type: "game:get", placeId: PID, universeId: u });
    if (!r.ok) { if (!G || !G.u) fail(); return; }
    const first = !G || !G.u;
    G = r.game;
    drawAll();
    persist();
    if (first && !u) { loadMine(G.u); loadMore(G.u); }
  }
  // rien à montrer : la page de Roblox reprend la place
  function fail() {
    if (failed) return;
    failed = true;
    location.replace(slug() + "?rs=orig" + location.hash);
  }

  // ---------- mise en place ----------
  function build() {
    host = el("div", { id: "rsuivi-game", class: "rs-themed" });
    root = host.attachShadow({ mode: "open" });
    ui.ban = el("div", { class: "card ban", role: "alert", hidden: true });
    ui.media = el("div", { class: "media" }, el("div", { class: "big sk" }));
    ui.title = el("h1", {});
    ui.by = el("div", { class: "by" });
    ui.playLabel = el("span", {}, t("Jouer"));
    ui.play = el("button", { type: "button", class: "play", onclick: play }, svg(ICO.play), ui.playLabel);
    ui.acts = el("div", { class: "acts" });
    ui.ratio = el("div", { class: "ratio", hidden: true }, el("i"));
    ui.stats = el("div", { class: "card stats", hidden: true });
    ui.friends = el("div", { class: "card sec", hidden: true });
    ui.tabs = el("div", { class: "card tabs", role: "tablist" }, [["about", "À propos"], ["store", "Boutique"], ["servers", "Serveurs"]].map(([v, l]) => el("button", { type: "button", role: "tab", "data-t": v, onclick: () => setTab(v) }, t(l))));
    ui.body = el("div");
    ui.toast = el("div", { class: "toast", role: "status", hidden: true });
    root.append(el("style", {}, CSS), ui.wrap = el("div", { class: "wrap" }, ui.ban,
      el("div", { class: "card hero" }, ui.media, el("div", { class: "side" }, ui.title, ui.by, el("div", { class: "playrow" }, ui.play), ui.ratio, ui.acts)),
      ui.stats, ui.friends, ui.tabs, ui.body),
      ui.toast);
  }

  // la page de Roblox n'est plus nécessaire : on l'empêche de se construire (c'est elle qui fait ramer)
  function cutRoblox() {
    if (cut) return;
    const page = document.getElementById("game-detail-page"), meta = document.getElementById("game-detail-meta-data");
    if (!page || !meta || (!page.nextElementSibling && document.readyState === "loading")) return;
    cut = true;
    if (page.contains(meta)) { meta.hidden = true; page.parentNode.append(meta); }
    page.remove();
  }

  let saved = null;
  function tick() {
    cutRoblox();
    if (started) { if (mo && (cut || document.readyState === "complete")) mo.disconnect(); return; }
    if (!saved) return;
    const main = document.getElementById("container-main"), content = document.getElementById("content");
    if (!main || !content) return;
    started = true;
    build();
    const bg = getComputedStyle(content).backgroundColor;
    if (bg && bg !== "rgba(0, 0, 0, 0)") host.style.background = bg;
    host.style.cssText += ";display:block;margin:0 16px;padding:20px 0 0";
    main.insertBefore(host, content);
    host.dataset.at = Math.round(performance.now());
    html.classList.add("rs-game");
    const c = saved.c;
    if (c && c.b && c.b.u === myId()) BAN = c.b.x; // déjà banni la dernière fois : l'écran est là tout de suite
    if (c && c.g && c.g.u && Date.now() - c.t < 14 * 86400000) { G = c.g; MORE = c.m || null; drawAll(); }
    else {
      let h = null;
      try { h = JSON.parse(sessionStorage.getItem("rsGameHint") || "null"); } catch (e) {}
      if (h && h.p === PID) { G = { u: 0, name: h.n, icon: h.i, thumbs: [], creator: {} }; drawAll(); }
      else ui.title.textContent = (document.title || "").replace(/ \| .*$/, "").replace(/^Roblox$/i, "") || t("Chargement…");
    }
    load();
    // jamais de chargement sans fin : sans réponse au bout de 7 s, la page de Roblox reprend la place
    setTimeout(() => { if (!G || !G.u) fail(); }, 7000);
    setInterval(() => {
      if (document.hidden || !G || !G.u) return;
      send({ type: "game:get", placeId: PID, universeId: G.u }).then((r) => { if (r.ok) { G = r.game; drawSide(); drawStats(); } });
      if (Date.now() - mineAt > 55000) loadMine(G.u);
    }, 60000);
  }

  function begin() {
    if (opts.ownGame === false || !match || SPECIAL.test(location.search) || !(location.hash in HASH) || started || mo) return;
    const style = document.createElement("style");
    style.id = "rsuivi-game-css";
    style.textContent = "html.rs-game #content{display:none!important}";
    RS.hang(style);
    mo = new MutationObserver(() => { try { tick(); } catch (e) { console.warn("[Roblox Suivi] jeu", e); } });
    mo.observe(html, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", () => { try { tick(); } catch (e) {} }, { once: true });
    window.addEventListener("hashchange", () => { if (location.hash in HASH && HASH[location.hash] !== tab) { tab = HASH[location.hash]; drawTab(); } });
    window.addEventListener("message", (e) => { if (e.source === window && e.data && e.data.rsuiviJoinFailed != null && ui.toast) toast(t("Impossible de lancer Roblox depuis cette page.")); });
    chrome.storage.local.get("rsGames").then((r) => { store = r.rsGames || {}; saved = { c: store[PID] || null }; tick(); }, () => { saved = { c: null }; tick(); });
  }
})();
