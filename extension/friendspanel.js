// Liste d'amis en bas des pages, dans le coin, de la même taille que le chat de Roblox et repliable comme lui.
// Le chat est décalé vers la gauche pour que la liste soit à sa droite.
// Liste d'amis, liste du chat et fenêtres de discussion s'agrandissent en tirant leur bord haut ou gauche (double-clic : taille d'origine).
// Les amis sont rangés par jeu ; ceux qui sont dans le même serveur sont reliés par un trait.
(() => {
  "use strict";
  if (window.__rsFriendsPanel) return;
  window.__rsFriendsPanel = true;

  const W = 286, OPEN_H = 360, HEAD_H = 48, GAP = 8;
  // tailles : fw/fh liste d'amis, cw/ch liste du chat de Roblox, dw/dh fenêtres de discussion
  const DEF = { fw: W, fh: OPEN_H, cw: 286, ch: 360, dw: 260, dh: 360 };
  const size = Object.assign({}, DEF);
  try { const o = JSON.parse(localStorage.getItem("rsFpSizes") || "{}"); for (const k in DEF) if (Number(o[k])) size[k] = Number(o[k]); } catch (e) {}
  // aucune limite arbitraire : jusqu'aux bords de la fenêtre (sous la barre du haut de Roblox pour la hauteur)
  const lim = (k) => (k[1] === "w" ? [DEF[k], Math.max(DEF[k], innerWidth - 30)] : [200, Math.max(360, innerHeight - 52)]);
  const sz = (k) => { const [a, b] = lim(k); return Math.round(Math.min(Math.max(Number(size[k]) || DEF[k], a), b)); };
  const saveSizes = () => { try { localStorage.setItem("rsFpSizes", JSON.stringify(size)); } catch (e) {} };
  let opts = {}, host = null, root = null, data = null, sig = "";
  const KEY = "rsFpOpen", KEY_OFF = "rsFpOffline";
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v ? "1" : "0"); } catch (e) {} };
  const on = () => opts.friendsPanel !== false;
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
  function ago(ts) {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return t("à l'instant");
    const [n, u] = m < 60 ? [m, "min"] : m < 1440 ? [Math.floor(m / 60), "h"] : [Math.floor(m / 1440), RS.lang() === "fr" ? "j" : "d"];
    return RS.lang() === "fr" ? "il y a " + n + " " + u : n + " " + u + " ago";
  }
  const isOpen = () => store(KEY) !== "0";
  const offlineOpen = () => store(KEY_OFF) === "1";

  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box}
    .box{position:relative;width:${W}px;height:${HEAD_H}px;display:flex;flex-direction:column;background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-bottom:0;border-radius:10px 10px 0 0;box-shadow:0 -2px 14px rgba(0,0,0,.35);font:14px/1.3 "Builder Sans",Arial,sans-serif;overflow:hidden}
    .box.open{width:var(--fw,${W}px);height:var(--fh,${OPEN_H}px)}
    .rz{position:absolute;z-index:5;touch-action:none}.rz:hover{background:rgba(143,176,255,.35)}
    .rz.t{top:0;left:14px;right:0;height:6px;cursor:ns-resize}.rz.l{left:0;top:14px;bottom:0;width:6px;cursor:ew-resize}.rz.c{top:0;left:0;width:14px;height:14px;cursor:nwse-resize}
    .box:not(.open) .rz{display:none}
    .hd{all:unset;box-sizing:border-box;flex:none;height:${HEAD_H - 1}px;display:flex;align-items:center;gap:8px;padding:0 14px;cursor:pointer;font-weight:700;color:var(--rs-fg,#f2f4f5)}
    .hd:hover{background:var(--rs-hv,#2f3133)}.hd:focus-visible{outline:2px solid #8fb0ff;outline-offset:-2px}
    .hd .sp{flex:1}.hd small{font-weight:400;color:var(--rs-mut,#9a9c9e)}
    .hd svg{width:16px;height:16px;fill:currentColor;transition:transform .15s}.box.open .hd svg{transform:rotate(180deg)}
    .list{flex:1;min-height:0;overflow:auto;scrollbar-width:thin;padding:2px 0 8px;border-top:1px solid var(--rs-hv2,#393b3d)}
    .sec{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;width:100%;padding:9px 14px 4px;font-weight:700;font-size:12px;color:var(--rs-mut,#9a9c9e)}
    button.sec{cursor:pointer}button.sec:hover{color:var(--rs-fg,#f2f4f5)}
    .sec img,.sec i{width:20px;height:20px;border-radius:5px;background:var(--rs-hv2,#393b3d);flex:none}
    .sec span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sec em{font-style:normal;font-weight:400;margin-left:auto}
    .srv{margin:0 0 2px 22px;border-left:2px solid var(--rs-mut,#9a9c9e);border-radius:8px 0 0 8px}
    .srv>.row{padding-left:8px}
    .row{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;width:100%;padding:5px 14px;cursor:pointer}
    .sec.cat{border-top:1px solid var(--rs-hv2,#393b3d);margin-top:6px}
    .row:hover{background:var(--rs-hv,#2f3133)}.row:focus-visible{outline:2px solid #8fb0ff;outline-offset:-2px}
    .ph{position:relative;flex:none;width:34px;height:34px}
    .ph img,.ph i{display:block;width:34px;height:34px;border-radius:50%;background:var(--rs-hv2,#393b3d)}
    .dot{position:absolute;right:-1px;bottom:-1px;width:12px;height:12px;border-radius:50%;background:var(--c,#9a9c9e);border:2px solid var(--rs-bg,#232527)}
    .nm{min-width:0;flex:1}.nm b,.nm small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nm b{font-size:13px;font-weight:600}
    .nm small{font-size:11.5px;color:var(--rs-mut,#9a9c9e)}.nm small.g{color:#3fbf6e}.nm small.pl{font-size:10.5px;opacity:.85}.nm small.lk{width:fit-content;max-width:100%;cursor:pointer}.nm small.lk:hover{text-decoration:underline}
    a.sec.lnk{cursor:pointer;text-decoration:none}a.sec.lnk:hover span{text-decoration:underline;color:var(--rs-fg,#f2f4f5)}a.sec.lnk:focus-visible{outline:2px solid #8fb0ff;outline-offset:-2px}.un{font-weight:400;color:var(--rs-mut,#9a9c9e);font-size:12px}
    .cat{padding-top:12px;font-size:12.5px;color:var(--rs-fg,#f2f4f5);text-transform:none}
    .off .ph img,.off .ph i{opacity:.55}.off .nm b{color:var(--rs-mut,#9a9c9e)}
    .empty{padding:14px;color:var(--rs-mut,#9a9c9e);font-size:12.5px}
    .more{all:unset;cursor:pointer;display:block;padding:6px 14px;color:#8fb0ff;font-size:12px;font-weight:600}.more:hover{text-decoration:underline}
  `;
  const COLOR = { 1: "#00a2ff", 2: "#02b757", 3: "#f68802", 0: "#9a9c9e" };
  const ARROW = "M7 10l5 5 5-5z";

  function build() {
    host = el("div", { id: "rsuivi-fpanel", class: "rs-themed" });
    host.style.cssText = "position:fixed;bottom:0;right:var(--margin-small,20px);z-index:2147482000;display:none";
    root = host.attachShadow({ mode: "open" });
    root.innerHTML = "<style>" + CSS + '</style><div class="box"><button class="hd" type="button"></button><div class="list"></div></div>';
    root.querySelector(".hd").addEventListener("click", () => { store(KEY, !isOpen()); draw(true); poll(); });
    handles(root.querySelector(".box"), "fw", "fh", "rz");
    document.documentElement.append(host);
  }

  // poignées d'agrandissement : bord haut (hauteur), bord gauche (largeur), coin (les deux) ; ancrées en bas à droite
  function handles(box, kw, kh, pre) {
    for (const [cls, dw, dh] of [["t", 0, 1], ["l", 1, 0], ["c", 1, 1]]) {
      const h = el("div", { class: pre + " " + cls, title: t("Tirer pour agrandir (double-clic : taille d'origine)") });
      h.addEventListener("pointerdown", (ev) => {
        if (ev.button) return;
        ev.preventDefault(); ev.stopPropagation();
        const x0 = ev.clientX, y0 = ev.clientY, w0 = sz(kw), h0 = sz(kh);
        const mv = (m) => { if (dw) size[kw] = w0 + (x0 - m.clientX); if (dh) size[kh] = h0 + (y0 - m.clientY); layout(); };
        const up = () => { window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); document.documentElement.style.userSelect = ""; saveSizes(); };
        document.documentElement.style.userSelect = "none";
        window.addEventListener("pointermove", mv, true);
        window.addEventListener("pointerup", up, true);
      });
      h.addEventListener("dblclick", (ev) => { ev.stopPropagation(); if (dw) size[kw] = DEF[kw]; if (dh) size[kh] = DEF[kh]; saveSizes(); layout(); });
      box.append(h);
    }
  }

  // Disposition du chat de Roblox : décalé à gauche de la liste d'amis, et agrandissable.
  // Ses fenêtres de discussion sont « fixed » par rapport à la fenêtre du navigateur : on les décale par leur marge droite.
  let lastCss = "";
  function layout() {
    if (!document.documentElement) return;
    const shown = !!(on() && host && host.style.display !== "none");
    // replié, chaque bandeau garde sa taille d'origine ; la taille choisie ne vaut que déplié
    const fw = sz("fw"), shift = shown ? (isOpen() ? fw : W) + GAP : 0;
    const sec = document.querySelector(".react-chat-root>section"), cOpen = !!(sec && /height-\[360px\]/.test(sec.className));
    const dx = shift + (cOpen ? sz("cw") - DEF.cw : 0);
    if (host) { host.style.setProperty("--fw", fw + "px"); host.style.setProperty("--fh", sz("fh") + "px"); }
    const css = (shift ? `.react-chat-root{right:calc(var(--margin-small,20px) + ${shift}px)!important}` : "")
      + (dx ? `.react-chat-root>.fixed{margin-right:${dx}px!important}` : "")
      + `.react-chat-root>section[class*="width-[286px]"][class*="height-[360px]"]{width:${sz("cw")}px!important;height:${sz("ch")}px!important}`
      // seulement une conversation dépliée : repliée (clic sur son en-tête), elle reprend la taille de Roblox, sinon elle resterait un grand cadre vide
      + `.react-chat-dialog-shell[class*="height-[360px]"]{width:${sz("dw")}px!important;height:${sz("dh")}px!important}`
      + `.react-chat-root>section,.react-chat-dialog-shell{position:relative}`
      + `.rs-rz{position:absolute;z-index:5;touch-action:none}.rs-rz:hover{background:rgba(143,176,255,.35)}`
      + `.rs-rz.t{top:0;left:14px;right:0;height:6px;cursor:ns-resize}.rs-rz.l{left:0;top:14px;bottom:0;width:6px;cursor:ew-resize}.rs-rz.c{top:0;left:0;width:14px;height:14px;cursor:nwse-resize}`
      + `.react-chat-root>section[class*="height-[48px]"]>.rs-rz,.react-chat-dialog-shell:not([class*="height-[360px]"])>.rs-rz{display:none}`;
    let st = document.getElementById("rsuivi-fp-style");
    if (!st) { st = el("style", { id: "rsuivi-fp-style" }); RS.hang(st); lastCss = ""; }
    if (css !== lastCss) { st.textContent = css; lastCss = css; }
  }
  // poignées sur la liste du chat et sur chaque fenêtre de discussion (Roblox les recrée : on les remet à chaque passage)
  function chatHandles() {
    for (const [e, kw, kh] of [...document.querySelectorAll(".react-chat-root>section")].map((x) => [x, "cw", "ch"]).concat([...document.querySelectorAll(".react-chat-dialog-shell")].map((x) => [x, "dw", "dh"]))) {
      if (!e.querySelector(":scope>.rs-rz")) handles(e, kw, kh, "rs-rz");
    }
  }

  // ---- serveurs d'un lieu précis (« Blade Ball: Voice Server ») : seulement ceux de CE lieu, avec les amis qui y sont
  const SRV_CSS = `
    :host{all:initial}*{box-sizing:border-box}
    .dim{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}
    .dlg{width:min(980px,100%);max-height:min(90vh,820px);display:flex;flex-direction:column;background:var(--rs-bg,#232527);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-hv2,#393b3d);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.6);font:13px/1.35 "Builder Sans",Arial,sans-serif}
    .hd{display:flex;align-items:flex-start;gap:10px;padding:16px 18px 10px}.hd div{flex:1;min-width:0}
    .hd h3{margin:0;font-size:16px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hd small{color:var(--rs-mut,#9a9c9e);font-weight:700}
    .x{all:unset;cursor:pointer;width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:8px;color:var(--rs-mut,#9a9c9e);font-size:18px}.x:hover{background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5)}.x:focus-visible,.join:focus-visible,select:focus-visible,a:focus-visible{outline:2px solid #8fb0ff}
    .tools{display:flex;gap:10px;align-items:center;padding:0 18px 10px}
    select{font:inherit;font-weight:700;color:var(--rs-fg,#f2f4f5);background:var(--rs-bg,#232527);border:1px solid var(--rs-bd,#3a3d40);border-radius:10px;padding:7px 10px}
    .note{padding:0 18px 8px;font-weight:700;color:var(--rs-mut,#9a9c9e)}.note.err{color:#ff7a7a}
    .list{overflow:auto;padding:12px;scrollbar-width:thin;border-top:1px solid var(--rs-hv2,#393b3d);display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:8px;align-content:start}
    .s{display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--rs-hv,#2f3133);border:1px solid transparent;border-radius:12px}.s.fr{border-color:#3fbf6e}
    .inf{flex:1;min-width:0}.inf b{font-weight:800}.inf small{display:block;color:var(--rs-mut,#9a9c9e);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.inf .fl{color:#3fbf6e;font-weight:700}
    .hs{display:flex;align-items:center;margin:7px 0 2px;min-height:32px}.hs img{width:32px;height:32px;border-radius:50%;margin-right:-7px;border:2px solid var(--rs-hv,#2f3133);background:var(--rs-hv2,#393b3d);object-fit:cover}.hs img.fa{border-color:#3fbf6e;position:relative}.hs .mo{margin-left:14px;font-weight:800;color:var(--rs-mut,#9a9c9e)}
    .bar{height:4px;border-radius:2px;background:var(--rs-hv2,#393b3d);margin-top:6px;overflow:hidden}.bar i{display:block;height:100%;background:#3fbf6e}
    .join{all:unset;cursor:pointer;background:#02b757;color:#fff;font-weight:800;padding:7px 14px;border-radius:8px}.join:hover{filter:brightness(1.1)}
    .ft{padding:10px 18px 14px;border-top:1px solid var(--rs-hv2,#393b3d)}.rf{all:unset;cursor:pointer;font-weight:800;color:var(--rs-fg,#f2f4f5);background:var(--rs-hv2,#393b3d);padding:7px 14px;border-radius:8px}.rf:hover{filter:brightness(1.15)}.rf:focus-visible{outline:2px solid #8fb0ff}
    .empty{padding:22px 0;text-align:center;color:var(--rs-mut,#9a9c9e);font-weight:700}
  `;
  let srvHost = null;
  function closeServers() { if (srvHost) { srvHost.remove(); srvHost = null; } document.removeEventListener("keydown", srvKey, true); }
  function srvKey(ev) { if (ev.key === "Escape") closeServers(); }
  async function openServers(placeId, name) {
    placeId = Number(placeId);
    if (!placeId) return;
    closeServers();
    RS.friendCard.close();
    srvHost = el("div", { id: "rsuivi-srv", class: "rs-themed" });
    srvHost.style.cssText = "position:fixed;inset:0;z-index:2147483000";
    const sr = srvHost.attachShadow({ mode: "open" });
    const title = el("h3", {}, name || t("Serveurs")), count = el("small"), note = el("div", { class: "note" }, t("Chargement…")), list = el("div", { class: "list" });
    let servers = [], mode = "friends", hmap = {};
    const sel = el("select", { "aria-label": t("Trier"), onchange: () => { mode = sel.value; paint(); } },
      ...[["friends", "Amis d'abord"], ["few", "Moins de joueurs"], ["many", "Plus de joueurs"], ["ping", "Meilleur ping"]].map(([v, l]) => el("option", { value: v }, t(l))));
    const dlg = el("div", { class: "dlg", role: "dialog", "aria-label": name || t("Serveurs") },
      el("div", { class: "hd" }, el("div", {}, title, count), el("button", { class: "x", type: "button", title: t("Fermer"), "aria-label": t("Fermer"), onclick: closeServers }, "✕")),
      el("div", { class: "tools" }, sel), note, list,
      el("div", { class: "ft" }, el("button", { class: "rf", type: "button", onclick: () => loadList(true) }, t("Actualiser"))));
    sr.append(el("style", {}, SRV_CSS), el("div", { class: "dim", onclick: (ev) => { if (ev.target.classList.contains("dim")) closeServers(); } }, dlg));
    document.documentElement.append(srvHost);
    document.addEventListener("keydown", srvKey, true);
    sel.focus();
    const mine = () => ((data && data.list) || []).filter((f) => f.type === 2 && String(f.placeId) === String(placeId) && f.server);
    function paint() {
      const byId = new Map();
      for (const f of mine()) (byId.get(f.server) || byId.set(f.server, []).get(f.server)).push(f);
      const all = servers.slice();
      // le serveur d'un ami qui n'est pas dans la liste publique (réservé, plein…) apparaît quand même
      for (const [id] of byId) if (!all.some((x) => x.id === id)) all.push({ id, n: 0, max: 0, ping: null, fps: 0, hidden: true });
      const fr = (x) => (byId.get(x.id) || []).length;
      const order = { friends: (a, b) => fr(b) - fr(a) || a.n - b.n, few: (a, b) => a.n - b.n, many: (a, b) => b.n - a.n, ping: (a, b) => (a.ping == null) - (b.ping == null) || a.ping - b.ping }[mode];
      all.sort((a, b) => (mode === "friends" ? 0 : fr(b) - fr(a)) || order(a, b));
      count.textContent = all.length + " " + t("serveurs");
      list.replaceChildren(...(all.length ? all.map((x) => {
        const fs = byId.get(x.id) || [];
        const meta = x.hidden ? t("Serveur d'un ami, non listé") : [x.ping != null ? x.ping + " ms" : "", x.fps ? x.fps + " FPS" : ""].filter(Boolean).join(" · ");
        // têtes des joueurs : Roblox n'en donne que 5 par serveur ; les amis présents passent devant (bord vert)
        const tk = (x.tokens || []).map((k) => hmap[k]).filter(Boolean);
        const more = x.hidden ? 0 : x.n - (x.tokens || []).length;
        return el("div", { class: "s" + (fs.length ? " fr" : "") },
          el("div", { class: "inf" },
            el("b", {}, x.hidden ? "?" : x.n + " / " + x.max), " " + (x.hidden ? "" : t("joueurs")),
            el("small", {}, meta),
            fs.length ? el("small", { class: "fl" }, t("Ami : ") + fs.map((f) => f.display).join(", ")) : "",
            fs.length || tk.length || more > 0 ? el("div", { class: "hs" },
              fs.slice(0, 4).map((f) => el("img", { class: "fa", src: f.thumb || false, alt: f.display, title: f.display })),
              tk.map((u) => el("img", { src: u, alt: "" })),
              more > 0 ? el("span", { class: "mo" }, "+" + more) : "") : "",
            x.max ? el("div", { class: "bar" }, el("i", { style: "width:" + Math.min(100, Math.round(x.n / x.max * 100)) + "%" })) : ""),
          el("button", { class: "join", type: "button", onclick: () => { note.className = "note"; note.textContent = ""; window.postMessage({ rsuiviServer: { place: placeId, id: x.id } }, location.origin); } }, t("Rejoindre")));
      }) : [el("div", { class: "empty" }, t("Aucun serveur public pour ce lieu."))]));
    }
    const onMsg = (ev) => { if (srvHost && ev.source === window && ev.data && ev.data.rsuiviJoinFailed != null) { note.className = "note err"; note.textContent = t("Impossible de lancer Roblox depuis cette page."); } };
    window.addEventListener("message", onMsg);
    async function loadList(force) {
      note.className = "note"; note.textContent = t("Chargement…");
      const r = await send({ type: "servers:list", placeId, force: !!force });
      if (!srvHost) return;
      if (!r.ok) { note.className = "note err"; note.textContent = t("Impossible de charger les serveurs : ") + (r.error || "?"); paint(); return; }
      servers = r.servers || []; hmap = r.heads || {};
      note.textContent = "";
      paint();
    }
    await loadList(false);
  }

  // une ligne par ami : nom (@pseudo), puis où il est : lieu exact en jeu (« Pro Server »…), Studio, site, ou dernière connexion
  function row(f, how) {
    // le jeu et le lieu (« Voice Server ») sont des liens dans la ligne ; le reste de la ligne ouvre le profil
    const go = (ev, path) => { ev.stopPropagation(); ev.preventDefault(); RS.friendCard.close(); location.assign(path); };
    const gname = f.type === 2 ? f.gname || f.game : "";
    // « Blade Ball » puis « Blade Ball: Voice Server » ; « Tower of Hell » puis « Pro Tower of Hell » (la 2e ligne seulement si le lieu a un autre nom que le jeu)
    const pn = f.pname || (f.gname && f.game !== f.gname ? f.game : "");
    const place = f.type === 2 && gname && pn && pn.trim().toLowerCase() !== gname.trim().toLowerCase() ? pn : "";
    const where = f.type === 2 ? gname || t("En jeu") : f.type === 3 ? t("Dans Studio") : f.type === 1 ? t("En ligne") : f.seen ? t("Vu ") + ago(f.seen) : t("Hors ligne");
    const b = el("button", { class: "row" + (f.type ? "" : " off"), type: "button", title: f.name + (f.type === 2 && gname ? " · " + gname + (place ? " · " + place : "") : "") + (f.server && how && how.srv ? " · " + t("même serveur") : ""), onclick: () => { RS.friendCard.close(); location.assign("/users/" + f.id + "/profile"); } },
      el("span", { class: "ph", style: "--c:" + COLOR[f.type] }, f.thumb ? el("img", { src: f.thumb, alt: "", loading: "lazy" }) : el("i"), el("span", { class: "dot" })),
      el("span", { class: "nm" }, el("b", {}, f.display, f.name && f.name !== f.display ? el("span", { class: "un" }, " (@" + f.name + ")") : ""), el("small", Object.assign({ class: f.type === 2 ? "g" : "" }, f.type === 2 && f.place ? { class: "g lk", role: "link", title: t("Ouvrir la page du jeu"), onclick: (ev) => go(ev, "/games/" + f.place) } : {}), where),
        place ? el("small", { class: "pl lk", role: "link", title: t("Voir les serveurs de ce lieu"), onclick: (ev) => { ev.stopPropagation(); ev.preventDefault(); openServers(f.placeId || f.place, f.pname || place); } }, place) : ""));
    b.addEventListener("mouseenter", () => RS.friendCard.over({ id: f.id, name: f.name, display: f.display, thumb: f.thumb, type: f.type, seen: f.seen }, b, { chat: true }));
    b.addEventListener("mouseleave", () => RS.friendCard.leave());
    return b;
  }
  const section = (label, n, extra, cls) => el("div", { class: "sec" + (cls ? " " + cls : "") }, extra || "", el("span", {}, label), n != null ? el("em", {}, String(n)) : "");

  function groups(list) {
    // jeu → serveur → amis ; les amis dont le jeu est caché restent à part
    const games = new Map(), hidden = [];
    for (const f of list.filter((x) => x.type === 2)) {
      if (!f.place) { hidden.push(f); continue; }
      const key = f.uni || f.place; // les « Pro Server » d'un jeu sont d'autres lieux du même univers
      const g = games.get(key) || { place: f.place, name: f.gname || f.game, servers: new Map(), n: 0 };
      if (!g.name) g.name = f.game;
      const sk = f.server || "solo-" + f.id;
      (g.servers.get(sk) || g.servers.set(sk, []).get(sk)).push(f);
      g.n++;
      games.set(key, g);
    }
    return { games: [...games.values()].sort((a, b) => b.n - a.n || String(a.name).localeCompare(String(b.name))), hidden };
  }

  function draw(force) {
    if (!host) return;
    const open = isOpen(), box = root.querySelector(".box"), hd = root.querySelector(".hd"), list = root.querySelector(".list");
    box.classList.toggle("open", open);
    const friends = (data && data.list) || [];
    const online = friends.filter((f) => f.type).length;
    hd.replaceChildren(el("span", {}, t("Amis")), data && !data.hidden ? el("small", {}, online + " " + t("en ligne")) : "", el("span", { class: "sp" }),
      (() => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", ARROW); s.append(p); return s; })());
    hd.setAttribute("aria-expanded", String(open));
    hd.title = open ? t("Replier") : t("Déplier");
    const next = JSON.stringify([open, offlineOpen(), data && [data.hidden, data.list, data.icons]]);
    if (!force && next === sig) return;
    sig = next;
    if (!open) { list.replaceChildren(); return; }
    if (!data) { list.replaceChildren(el("div", { class: "empty" }, t("Chargement…"))); return; }
    if (data.hidden || !friends.length) { list.replaceChildren(el("div", { class: "empty" }, data.hidden ? t("Roblox cache ta liste d'amis.") : t("Aucun ami."))); return; }
    const out = [], { games, hidden } = groups(friends), icons = data.icons || {};
    const byName = (a, b) => a.display.localeCompare(b.display);
    // les quatre catégories sont toujours là, même vides
    const inGame = friends.filter((x) => x.type === 2);
    out.push(section(t("En jeu"), inGame.length, null, "cat"));
    for (const g of games) {
      const gh = section(g.name || t("Jeu inconnu"), g.n, icons[g.place] ? el("img", { src: icons[g.place], alt: "" }) : el("i"));
      // lien vers la page du jeu (lieu principal) : jamais la page d'un lieu annexe comme « Voice Server »
      const link = el("a", { class: gh.className + " lnk", href: "/games/" + g.place, title: t("Ouvrir la page du jeu") });
      link.append(...gh.childNodes);
      out.push(link);
      const servers = [...g.servers.values()].sort((a, b) => b.length - a.length);
      for (const s of servers) {
        const rows = s.map((f) => row(f, { srv: s.length > 1 }));
        out.push(s.length > 1 ? el("div", { class: "srv", title: t("Dans le même serveur") }, ...rows) : rows[0]);
      }
    }
    if (hidden.length) { out.push(section(t("Jeu inconnu"), hidden.length)); out.push(...hidden.sort(byName).map((f) => row(f))); }
    const studio = friends.filter((x) => x.type === 3).sort(byName);
    out.push(section(t("Dans Studio"), studio.length, null, "cat"), ...studio.map((x) => row(x)));
    const web = friends.filter((x) => x.type === 1).sort(byName);
    out.push(section(t("En ligne"), web.length, null, "cat"), ...web.map((x) => row(x)));
    const off = friends.filter((x) => !x.type).sort((a, b) => (b.seen || 0) - (a.seen || 0));
    out.push(el("button", { class: "sec cat", type: "button", onclick: () => { store(KEY_OFF, !offlineOpen()); draw(true); } }, el("span", {}, (offlineOpen() ? "▾ " : "▸ ") + t("Hors ligne")), el("em", {}, String(off.length))));
    if (offlineOpen()) out.push(...off.slice(0, 60).map((x) => row(x)), off.length > 60 ? el("div", { class: "empty" }, "+" + (off.length - 60)) : "");
    const top = list.scrollTop;
    list.replaceChildren(...out);
    list.scrollTop = top;
  }

  let busy = false;
  // dernière liste vue : le panneau s'affiche tout de suite, puis se met à jour avec les vrais statuts
  let snapAt = 0;
  function saveSnap(r) {
    if (Date.now() - snapAt < 15000) return;
    snapAt = Date.now();
    try { chrome.storage.local.set({ fpSnap: { t: Date.now(), r: { ok: true, list: (r.list || []).slice(0, 300), icons: r.icons || {} } } }); } catch (e) {}
  }
  async function restoreSnap() {
    try {
      const o = await chrome.storage.local.get("fpSnap");
      if (!data && host && o.fpSnap && Date.now() - o.fpSnap.t < 6 * 3600000) { data = o.fpSnap.r; host.style.display = ""; draw(); }
    } catch (e) {}
  }
  async function poll() {
    if (busy || !host || !on() || document.hidden) return;
    busy = true;
    try {
      const r = await send({ type: "panel:friends" });
      if (r.ok && r.signedOut) { host.style.display = "none"; data = null; }
      else if (r.ok) { data = r; host.style.display = ""; saveSnap(r); }
      else if (data) host.style.display = ""; // erreur passagère : on garde ce qu'on a
    } finally { busy = false; }
    draw();
  }

  function sync() {
    chatHandles();
    if (!on()) { if (host) { host.style.display = "none"; RS.friendCard.close(); } layout(); return; }
    if (!document.body) { layout(); return; }
    if (!host) { build(); draw(true); restoreSnap(); poll(); }
    else if (host.style.display === "none" && data) host.style.display = "";
    if (!host.isConnected) document.documentElement.append(host);
    layout();
  }
  function start() {
    setInterval(() => { try { sync(); } catch (e) { console.warn("[Roblox Suivi] amis", e); } }, 1000);
    setInterval(() => { try { if (host && on()) poll(); } catch (e) {} }, 20000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && host) poll(); });
    // ouvrir ou replier le chat change sa taille : on remet la disposition tout de suite
    document.addEventListener("click", () => { for (const ms of [60, 400]) setTimeout(() => { try { layout(); } catch (e) {} }, ms); }, true);
    try {
      chrome.storage.local.get("opts").then((r) => { opts = r.opts || {}; sync(); }, () => sync());
      chrome.storage.onChanged.addListener((ch) => { if (ch.opts) { opts = ch.opts.newValue || {}; sync(); if (on() && host) poll(); } });
    } catch (e) { /* extension rechargée */ }
  }
  start();
})();
