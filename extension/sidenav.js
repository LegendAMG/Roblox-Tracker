// Menu de gauche à nous : la dernière version vue est gardée dans la page (lecture immédiate), donc il est là dès le premier
// affichage, avant que Roblox ait construit le sien. Le menu de Roblox reste dans la page, invisible : on y lit les entrées
// (y compris celles d'autres extensions) et les compteurs, et les boutons spéciaux lui sont renvoyés.
(() => {
  "use strict";
  if (window.__rsSide || window.top !== window) return;
  window.__rsSide = true;

  const KEY = "rsSide";
  const html = document.documentElement;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } };
  let C = read();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) {} };

  let style = null, host = null, root = null, box = null, orig = null, origWatch = null, domWatch = null, loaded = false, syncT = 0, drawn = "";

  const meta = () => document.querySelector('meta[name="user-data"]');
  // la page Avatar de Roblox n'a pas la balise « user-data » : on reprend l'identifiant vu sur les autres pages (si on est bien connecté)
  const myId = () => { const m = meta(); const id = m ? Number(m.getAttribute("data-userid")) || 0 : 0; return id || (document.body && document.body.classList.contains("logged-in") && C.user && Number(C.user.id)) || 0; };
  const okImg = (u) => typeof u === "string" && /^https:\/\/[a-z0-9.-]+\.(rbxcdn\.com|roblox\.com)\//i.test(u);
  const pathOf = (href) => { try { const u = new URL(href, location.origin); return u.origin === location.origin ? u.pathname.replace(/^\/(en|fr|de|es|pt|it|ja|ko|zh|id|ru|tr|pl|th|vi|ar)(-[a-z]{2})?(?=\/)/i, "").replace(/\/+$/, "") || "/" : u.href; } catch (e) { return ""; } };

  // dessins simples, un par destination
  const SVG = {
    "/home": '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
    "/users/profile": '<circle cx="12" cy="8" r="3.8"/><path d="M4.500 20c.8-4 3.700-6 7.500-6s6.700 2 7.500 6"/>',
    "/plus": '<path d="M7 3.500h10l3.500 3.500v10L17 20.500H7L3.500 17V7zM12 8v8M8 12h8"/>',
    "/my/messages": '<path d="M4 5h16v11H11l-5 4v-4H4z"/>',
    "/users/friends": '<circle cx="9" cy="9" r="3.200"/><path d="M3 19c.6-3.200 2.900-4.800 6-4.800s5.400 1.600 6 4.800M16 6.200a3.200 3.200 0 0 1 0 6M17.500 14.600c2 .5 3.200 1.900 3.600 4.400"/>',
    "/my/avatar": '<circle cx="12" cy="5.500" r="2.500"/><path d="M5 10h14M12 10v5M12 15l-4 6M12 15l4 6"/>',
    "/users/inventory": '<path d="M4 8h16v12H4zM9 8V5.500h6V8M4 13h16"/>',
    "/sandbox": '<path d="M12 3 20 7.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>',
    "/trades": '<path d="M4 9h13l-3.500-3.500M20 15H7l3.500 3.500"/>',
    "/communities": '<circle cx="12" cy="8" r="3"/><circle cx="5.500" cy="10" r="2.200"/><circle cx="18.500" cy="10" r="2.200"/><path d="M7.500 19c.4-3 2.100-4.800 4.500-4.800s4.100 1.800 4.500 4.800M2.500 17c.3-2 1.500-3.200 3.300-3.200M21.500 17c-.3-2-1.500-3.200-3.300-3.200"/>',
    "/themes": '<path d="M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.500-2.200-.6-1.500.3-2.800 2-2.800H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10z"/><circle cx="8" cy="11" r=".9" fill="currentColor"/><circle cx="12" cy="7.500" r=".9" fill="currentColor"/><circle cx="16" cy="10" r=".9" fill="currentColor"/>',
    news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 13h7M7 16h4"/>',
    store: '<path d="M5 8h14l-1 12H6zM9 8V6.500a3 3 0 0 1 6 0V8"/>',
    "/giftcards-us": '<path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7C9 7 7.500 3 10 3c1.500 0 2 2 2 4zm0 0c3 0 4.500-4 2-4-1.500 0-2 2-2 4z"/>',
    dot: '<circle cx="12" cy="12" r="7"/>',
    chev: '<path d="m7 10 5 5 5-5"/>',
  };
  // le nom de l'icône que Roblox met devant la même entrée
  const NAMES = { "/home": "house", "/users/profile": "person", "/plus": "roblox-plus", "/my/messages": "speech-bubble-align-center", "/users/friends": "two-people",
    "/my/avatar": "person-standing", "/users/inventory": "backpack", "/sandbox": "ropro-sandbox", "/trades": "hand-two-arrows-horizontal", "/communities": "three-people",
    "/themes": "ropro-themes", news: "fountain-pen-nib", store: "building-store", "/giftcards-us": "gift-card" };
  function iconKey(it) {
    const p = it.h ? pathOf(it.h) : "";
    if (/blog\.roblox/.test(p)) return "news";
    if (!p) return "store";
    if (/giftcards/.test(p)) return "/giftcards-us";
    for (const k in SVG) if (k.startsWith("/") && (p === k || p.startsWith(k + "/"))) return k;
    return "dot";
  }
  function svg(key) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "1.9"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    s.innerHTML = SVG[key] || SVG.dot;
    return s;
  }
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

  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box}
    nav{position:fixed;left:0;bottom:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;padding:14px 16px 64px;font:700 16px/1.25 "Builder Sans",Arial,sans-serif}
    nav::-webkit-scrollbar{display:none}
    a,button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:14px;width:100%;min-height:42px;padding:0 10px;border-radius:12px;position:relative}
    a:hover,button:hover{background:rgba(127,127,127,.16)}
    a:focus-visible,button:focus-visible{outline:2px solid #8fb0ff;outline-offset:-2px}
    a.on{background:rgba(127,127,127,.24)}a.on::before{content:"";position:absolute;left:0;top:9px;bottom:9px;width:3px;border-radius:3px;background:currentColor}
    svg{flex:none;width:23px;height:23px}
    span.l{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    b.n{font:800 11px/18px Arial,sans-serif;min-width:18px;height:18px;padding:0 6px;border-radius:9px;background:#335fff;color:#fff;text-align:center}
    .me{display:flex;align-items:center;gap:6px;margin:0 0 10px}
    .me a{flex:1;min-width:0;min-height:62px;padding:4px 6px}
    .me img,.me i{flex:none;width:52px;height:52px;border-radius:50%;background:rgba(127,127,127,.25);display:block}
    .me .who{min-width:0}.me .who span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .me .who small{display:block;font-size:13px;font-weight:600;opacity:.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .me button{flex:none;width:34px;min-height:34px;padding:0;justify-content:center;gap:0}
  `;

  // ---------- dessin ----------
  function current(it, meId) {
    const p = pathOf(it.h), here = pathOf(location.pathname);
    if (!p || /^https?:/.test(p)) return false;
    const mine = (tail) => here === "/users/" + tail || (meId && here === "/users/" + meId + "/" + tail);
    if (p === "/users/profile") return !!meId && here === "/users/" + meId + "/profile";
    if (p === "/users/friends") return mine("friends");
    if (p === "/users/inventory") return mine("inventory");
    const base = p.startsWith("/my/messages") ? "/my/messages" : p;
    return here === base || here.startsWith(base + "/");
  }
  // une entrée spéciale (ajoutée par Roblox ou par une autre extension) : c'est le vrai bouton qui est actionné
  function realOf(it) {
    if (!orig) return null;
    return [...orig.querySelectorAll("nav li")].map((li) => li.querySelector("a,button,[role=button]")).find((e) => e && labelOf(e.closest("li")).l === it.l) || null;
  }
  function item(it, meId) {
    const key = iconKey(it), drawn = svg(key);
    drawn.style.width = drawn.style.height = "100%";
    const kids = [NAMES[key] ? window.RSIcons.make("regular-" + NAMES[key], "23px", drawn) : svg(key), el("span", { class: "l" }, it.l), it.b ? el("b", { class: "n" }, it.b) : ""];
    if (it.btn || !it.h) return el("button", { type: "button", onclick: () => { const r = realOf(it); if (r) r.click(); } }, kids);
    const forward = iconKey(it) === "dot" || iconKey(it) === "/themes" || iconKey(it) === "/sandbox";
    return el("a", { href: it.h, class: current(it, meId) ? "on" : false, "aria-current": current(it, meId) ? "page" : false, onclick: (ev) => {
      if (!forward || ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
      const r = realOf(it);
      if (r) { ev.preventDefault(); r.click(); }
    } }, kids);
  }
  function draw() {
    if (!box) return;
    const meId = myId(), u = C.user && C.user.id === meId ? C.user : null;
    const sig = JSON.stringify([C.items, u, C.flags, location.pathname]);
    if (sig === drawn) return;
    drawn = sig;
    const me = u ? el("div", { class: "me" },
      el("a", { href: "/users/" + u.id + "/profile" }, okImg(u.head) ? el("img", { src: u.head, alt: "", decoding: "async" }) : el("i"),
        el("div", { class: "who" }, el("span", {}, u.display || u.name, window.RSBadges.list(C.flags)), u.name ? el("small", {}, "@" + u.name) : "")),
      u.sw ? el("button", { type: "button", title: t("Changer de compte"), "aria-label": t("Changer de compte"), onclick: () => { const b = orig && orig.querySelector("button"); if (b) b.click(); } }, svg("chev")) : "") : "";
    const top = box.scrollTop;
    box.replaceChildren(me, ...(C.items || []).map((it) => item(u ? it : Object.assign({}, it, { b: "" }), meId)));
    box.scrollTop = top;
  }

  // ---------- place et visibilité ----------
  // Roblox réserve d'abord une colonne trop étroite et ne l'élargit qu'en construisant son menu : sans ceci, le nôtre
  // (déjà là) recouvre le centre puis tout saute. On réserve la bonne largeur tout de suite.
  function reserve() {
    if (!style) return;
    const w = C.mmw === window.innerWidth && C.mm ? C.mm : C.w || 288;
    // invisible mais toujours là : ses fenêtres (changer de compte, boutique) restent utilisables
    const css = "html.rs-side .left-nav{visibility:hidden!important}html.rs-side .left-nav [role=dialog],html.rs-side .left-nav [role=menu]{visibility:visible!important}" +
      "html.rs-side #wrap:not(.left-nav-new-width) #container-main{margin-left:" + Math.round(w) + "px!important}";
    if (style.textContent !== css) style.textContent = css;
  }
  function shown() {
    if (C.off || !(C.items && C.items.length) || !myId()) return false;
    if (orig && orig.isConnected) {
      // Roblox replie son menu sur les petites fenêtres : on fait pareil
      const r = orig.getBoundingClientRect(), vis = getComputedStyle(orig).display !== "none" && r.width > 100 && r.left > -20;
      const iw = window.innerWidth;
      if (vis && (!C.min || iw < C.min)) { C.min = iw; if (C.max >= iw) C.max = 0; save(); }
      if (!vis && (!C.max || iw > C.max)) { C.max = iw; if (C.min && C.min <= iw) C.min = 0; save(); }
      return vis;
    }
    if (loaded) return false; // page sans menu
    const iw = window.innerWidth;
    return C.min ? iw >= C.min : iw > (C.max || 1140);
  }
  function apply() {
    const on = shown();
    reserve();
    html.classList.toggle("rs-side", on);
    if (host) host.style.display = on ? "" : "none";
    if (!on || !box) return;
    const s = box.style;
    s.top = (C.top || 40) + "px";
    s.width = (C.w || 288) + "px";
    s.backgroundColor = C.bg || "#121215";
    s.backgroundImage = C.img || "none";
    s.color = C.fg || "#f7f7f8";
  }

  // ---------- lecture du menu de Roblox ----------
  function labelOf(li) {
    const badge = [...li.querySelectorAll("span, div")].map((n) => (n.children.length ? "" : n.textContent.trim())).find((x) => /^\d[\d.,]*[kKmM]?\+?$/.test(x)) || "";
    let l = li.textContent.trim();
    if (badge && l.endsWith(badge)) l = l.slice(0, -badge.length).trim();
    return { l: l.slice(0, 40), b: badge };
  }
  // tes badges (Roblox Plus, vérifié…) : demandés au plus une fois par heure, gardés dans la page
  let asked = false;
  function flags() {
    if (asked || !myId() || (C.flagsAt && Date.now() - C.flagsAt < 3600000)) return;
    asked = true;
    try {
      chrome.runtime.sendMessage({ type: "page:badges" }, (r) => {
        if (chrome.runtime.lastError || !r || !r.ok) return;
        C.flags = r.flags; C.flagsAt = Date.now(); save(); draw();
      });
    } catch (e) { /* tant pis */ }
  }
  function sync() {
    flags();
    if (!orig || !orig.isConnected) {
      orig = document.querySelector(".left-nav");
      if (origWatch) { origWatch.disconnect(); origWatch = null; }
      if (orig) {
        origWatch = new MutationObserver(later);
        origWatch.observe(orig, { childList: true, subtree: true, characterData: true });
        if (domWatch) { domWatch.disconnect(); domWatch = null; }
      }
    }
    const lis = orig ? [...orig.querySelectorAll("nav li")] : [];
    if (lis.length >= 6) {
      const meId = myId();
      let user = null;
      const items = [];
      for (const li of lis) {
        const a = li.querySelector("a,button,[role=button]");
        if (!a) continue;
        const img = li.querySelector("img");
        if (!items.length && !user && /\/users\//.test(a.getAttribute("href") || "") && (img || /@/.test(li.textContent))) {
          const texts = [...li.querySelectorAll("span, div, p")].filter((n) => !n.children.length && n.textContent.trim()).map((n) => n.textContent.trim());
          const at = texts.find((x) => x.startsWith("@")) || "";
          const m = meta();
          user = { id: meId, display: texts.find((x) => !x.startsWith("@")) || (m && m.getAttribute("data-displayname")) || "", name: at.slice(1) || (m && m.getAttribute("data-name")) || "", head: img && okImg(img.src) ? img.src : (C.user && C.user.head) || "", sw: !!orig.querySelector("button") };
          continue;
        }
        const x = labelOf(li), href = a.getAttribute("href") || "";
        if (x.l) items.push({ l: x.l, h: href === "#" || /^javascript:/i.test(href) ? "" : href, b: x.b, btn: a.tagName !== "A" });
      }
      const cs = getComputedStyle(orig), r = orig.getBoundingClientRect(), link = orig.querySelector("nav li a:not([href*='/users/'])");
      const next = { items, user: user || C.user, top: r.width > 100 && r.top >= 0 ? Math.round(r.top) : C.top, w: r.width > 100 ? Math.round(r.width) : C.w,
        bg: /rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) ? getComputedStyle(document.body).backgroundColor : cs.backgroundColor,
        img: cs.backgroundImage, fg: link ? getComputedStyle(link).color : C.fg };
      const main = document.getElementById("container-main"), wrap = document.getElementById("wrap");
      if (main && wrap && wrap.classList.contains("left-nav-new-width") && r.width > 100) {
        const mm = Math.round(parseFloat(getComputedStyle(main).marginLeft) || 0);
        if (mm > 100) Object.assign(next, { mm, mmw: window.innerWidth });
      }
      if (items.length >= 5 && Object.keys(next).some((k) => JSON.stringify(next[k]) !== JSON.stringify(C[k]))) { Object.assign(C, next); save(); }
    }
    mount();
    apply();
    draw();
  }
  function later() { clearTimeout(syncT); syncT = setTimeout(sync, 60); }

  // ---------- mise en place ----------
  function mount() {
    // React peut retirer notre menu quand il reprend la page : on le remet
    if (host && !host.isConnected) { host = null; root = null; box = null; drawn = ""; }
    if (host || !document.body || C.off || !(C.items && C.items.length) || !myId()) return;
    // pages récentes de Roblox (éditeur d'avatar) : React reprend toute la page, on attend qu'il ait fini
    // (sauf quand le menu de Roblox est déjà complet : il ne bougera plus)
    const built = document.querySelectorAll(".left-nav nav li").length >= 6;
    if (!loaded && !built && (document.getElementById("__next") || /\/my\/avatar/i.test(location.pathname))) return;
    if (!loaded && !built && !document.getElementById("content")) return;
    host = el("div", { id: "rsuivi-side" });
    host.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:1001";
    root = host.attachShadow({ mode: "open" });
    box = el("nav", { "aria-label": "Roblox" });
    root.append(el("style", {}, CSS), box);
    document.body.append(host);
    host.dataset.at = Math.round(performance.now());
    drawn = "";
    apply();
    draw();
  }
  function start() {
    style = document.createElement("style");
    style.id = "rsuivi-side-css";
    reserve();
    RS.hang(style);
    domWatch = new MutationObserver(() => { if (!host) { mount(); if (host) apply(); } if (!orig && document.querySelector(".left-nav")) later(); });
    domWatch.observe(html, { childList: true, subtree: true });
    mount();
    window.addEventListener("load", () => {
      later();
      setTimeout(() => { loaded = true; if (domWatch) { domWatch.disconnect(); domWatch = null; } sync(); }, 4000);
    }, { once: true });
    window.addEventListener("resize", later);
    window.addEventListener("popstate", later);
    setInterval(() => { if (!document.hidden) sync(); }, 2000);
  }

  try {
    chrome.storage.local.get("opts").then((r) => { const off = !!(r.opts && r.opts.ownSide === false); if (off !== !!C.off) { C.off = off; save(); sync(); } }, () => {});
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { C.off = !!(ch.opts.newValue && ch.opts.newValue.ownSide === false); save(); sync(); } });
  } catch (e) {}
  start();
})();
