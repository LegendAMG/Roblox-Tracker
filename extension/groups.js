// Page Communautés : cocher plusieurs communautés et les quitter d'un coup.
// Rien ne part sans la confirmation ; les communautés dont tu es propriétaire ne peuvent pas être cochées.
(() => {
  "use strict";
  const here = () => /^(\/[a-z]{2}(-[a-z]{2})?)?\/(communities|groups)(\/|$)/i.test(location.pathname);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const myId = () => { const m = document.querySelector('meta[name="user-data"]'); return m ? m.dataset.userid : null; };
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === false || v == null) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    e.append(...kids.flat(Infinity).filter((x) => x !== false && x != null && x !== ""));
    return e;
  }
  const getJSON = async (url) => {
    const r = await fetch(url, { credentials: "include" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  };

  // quitter = la même demande que le menu « Quitter » de Roblox
  let csrf = "";
  async function leave(groupId, userId) {
    const url = "https://groups.roblox.com/v1/groups/" + Number(groupId) + "/users/" + Number(userId);
    for (let i = 0; i < 4; i++) {
      const r = await fetch(url, { method: "DELETE", credentials: "include", headers: csrf ? { "x-csrf-token": csrf } : {} });
      if (r.ok) return "";
      const token = r.headers.get("x-csrf-token");
      if (r.status === 403 && token && token !== csrf) { csrf = token; continue; }
      if (r.status === 429) { await wait(Math.min(Number(r.headers.get("retry-after")) || 8, 30) * 1000); continue; }
      const d = await r.json().catch(() => null);
      return (d && d.errors && d.errors[0] && d.errors[0].message) || "HTTP " + r.status;
    }
    return t("Roblox demande d'attendre");
  }

  const CSS = `
    :host{all:initial;position:fixed;inset:0;z-index:2147483200;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6)}
    *{box-sizing:border-box}
    .box{width:min(520px,calc(100vw - 24px));max-height:min(720px,calc(100vh - 24px));display:flex;flex-direction:column;background:var(--rs-bg,#1c1e20);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-radius:14px;overflow:hidden;font:13px/1.4 "Builder Sans",Arial,sans-serif}
    .hd{padding:14px 16px 10px;display:flex;flex-direction:column;gap:8px}.hd b{font-size:17px}
    .row{display:flex;gap:8px;align-items:center}
    input[type=search]{all:unset;box-sizing:border-box;flex:1;min-width:0;padding:7px 11px;border-radius:8px;background:var(--rs-hv,#2f3133);color:inherit}
    input[type=search]:focus{outline:2px solid #8fb0ff}
    .list{flex:1;min-height:0;overflow:auto;padding:0 8px;scrollbar-width:thin}
    label,.line{display:flex;gap:10px;align-items:center;padding:7px 8px;border-radius:9px}
    label{cursor:pointer}label:hover{background:var(--rs-hv,#2f3133)}label.off{cursor:default;opacity:.5}label.off:hover{background:none}
    input[type=checkbox]{width:17px;height:17px;flex:none;accent-color:#ff5c5c}
    img,i.ph{width:38px;height:38px;border-radius:8px;flex:none;background:var(--rs-hv2,#393b3d)}
    .n{min-width:0}.n b,.n small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.n small,.mut{color:var(--rs-mut,#9a9c9e)}
    .ft{display:flex;gap:8px;justify-content:flex-end;align-items:center;padding:12px 16px;border-top:1px solid var(--rs-hv2,#393b3d)}.ft .mut{flex:1}
    button{all:unset;box-sizing:border-box;cursor:pointer;padding:8px 16px;border-radius:8px;font:700 13px "Builder Sans",Arial,sans-serif;background:var(--rs-hv2,#393b3d);color:var(--rs-fg,#f2f4f5);text-align:center}
    button:hover{filter:brightness(1.15)}button:focus-visible{outline:2px solid #8fb0ff}
    button.red{background:#e5484d;color:#fff}button[disabled]{opacity:.45;cursor:default;filter:none}
    .msg{padding:6px 16px 14px;overflow:auto}
  `;

  let host = null, busy = false;
  function close() {
    if (busy || !host) return;
    host.remove(); host = null;
  }
  async function open() {
    if (host) return;
    const userId = myId();
    host = el("div", { id: "rsuivi-groups", class: "rs-themed" });
    const root = host.attachShadow({ mode: "open" });
    const box = el("div", { class: "box", role: "dialog" });
    root.append(el("style", {}, CSS), box);
    host.addEventListener("click", (e) => { if (e.composedPath()[0] === host) close(); });
    document.body.append(host);
    if (RS.retheme) RS.retheme();

    const title = () => el("b", {}, t("Quitter plusieurs communautés"));
    box.replaceChildren(el("div", { class: "hd" }, title(), el("span", { class: "mut" }, t("Chargement…"))), el("div", { class: "ft" }, el("button", { onclick: close }, t("Fermer"))));

    let groups;
    try {
      if (!userId) throw new Error("?");
      const d = await getJSON("https://groups.roblox.com/v1/users/" + userId + "/groups/roles");
      groups = (d.data || []).map((x) => ({
        id: x.group.id, name: x.group.name, members: x.group.memberCount, open: x.group.publicEntryAllowed,
        owner: x.role.rank === 255 || String((x.group.owner && x.group.owner.userId) || "") === userId, role: x.role.name,
      })).sort((a, b) => a.name.localeCompare(b.name));
    } catch (e) {
      if (host) box.replaceChildren(el("div", { class: "hd" }, title(), el("span", {}, t("Impossible de lire tes communautés."))), el("div", { class: "ft" }, el("button", { onclick: close }, t("Fermer"))));
      return;
    }
    if (!host) return;

    const picked = new Set(), icons = {};
    const search = el("input", { type: "search", placeholder: t("Rechercher") });
    const list = el("div", { class: "list" });
    const count = el("span", { class: "mut" });
    const go = el("button", { class: "red", onclick: () => confirmStep() });
    const shown = () => { const q = search.value.trim().toLowerCase(); return groups.filter((g) => !q || g.name.toLowerCase().includes(q)); };
    const refresh = () => {
      count.textContent = picked.size + t(" cochée(s) sur ") + groups.length;
      go.textContent = t("Quitter") + (picked.size ? " (" + picked.size + ")" : "");
      go.toggleAttribute("disabled", !picked.size);
    };
    const icon = (g) => (icons[g.id] ? el("img", { src: icons[g.id], alt: "", loading: "lazy" }) : el("i", { class: "ph" }));
    function draw() {
      const rows = shown().map((g) => {
        const check = el("input", { type: "checkbox", disabled: g.owner ? "" : false, onchange: () => { if (check.checked) picked.add(g.id); else picked.delete(g.id); refresh(); } });
        check.checked = picked.has(g.id);
        const note = g.owner ? t("Tu en es propriétaire") : [g.role, g.members != null ? g.members.toLocaleString(RS.locale()) + t(" membres") : "", g.open === false ? t("entrée sur demande") : ""].filter(Boolean).join(" · ");
        return el("label", { class: g.owner ? "off" : "", "data-id": g.id }, check, icon(g), el("div", { class: "n" }, el("b", {}, g.name), el("small", {}, note)));
      });
      list.replaceChildren(...(rows.length ? rows : [el("div", { class: "line mut" }, t("Aucune communauté."))]));
      refresh();
    }
    search.addEventListener("input", draw);
    // « tout » porte sur ce que la recherche affiche
    const all = (on) => { for (const g of shown()) if (!g.owner) { if (on) picked.add(g.id); else picked.delete(g.id); } draw(); };
    function chooseStep() {
      box.replaceChildren(
        el("div", { class: "hd" }, title(), el("div", { class: "row" }, search, el("button", { onclick: () => all(true) }, t("Tout cocher")), el("button", { onclick: () => all(false) }, t("Aucune")))),
        list,
        el("div", { class: "ft" }, count, el("button", { onclick: close }, t("Fermer")), go));
      draw();
    }
    function confirmStep() {
      const chosen = groups.filter((g) => picked.has(g.id) && !g.owner);
      if (!chosen.length) return;
      box.replaceChildren(
        el("div", { class: "hd" }, el("b", {}, t("Quitter ces communautés ?") + " (" + chosen.length + ")"),
          el("span", { class: "mut" }, t("Pour revenir il faudra les rejoindre à nouveau ; celles à entrée sur demande peuvent refuser."))),
        el("div", { class: "list" }, chosen.map((g) => el("div", { class: "line" }, icon(g), el("div", { class: "n" }, el("b", {}, g.name), g.open === false ? el("small", {}, t("entrée sur demande")) : "")))),
        el("div", { class: "ft" }, el("button", { onclick: chooseStep }, t("Retour")), el("button", { class: "red", onclick: () => run(chosen) }, t("Oui, quitter"))));
    }
    async function run(chosen) {
      if (busy) return;
      busy = true;
      let stop = false, done = 0;
      const failed = [];
      const progress = el("span", {});
      box.replaceChildren(el("div", { class: "hd" }, title(), progress), el("div", { class: "ft" }, el("button", { onclick: () => { stop = true; } }, t("Arrêter"))));
      for (let i = 0; i < chosen.length && !stop; i++) {
        progress.textContent = t("Départ en cours : ") + (i + 1) + " / " + chosen.length + " · " + chosen[i].name;
        const error = await leave(chosen[i].id, userId).catch((e) => String((e && e.message) || e));
        if (error) failed.push(chosen[i].name + " : " + error); else done++;
        if (i < chosen.length - 1) await wait(600);
      }
      busy = false;
      box.replaceChildren(
        el("div", { class: "hd" }, title(), el("span", {}, done + t(" communauté(s) quittée(s)."))),
        el("div", { class: "msg" }, failed.length ? [el("b", {}, t("Pas quittées :")), failed.map((x) => el("div", { class: "mut" }, x))] : ""),
        el("div", { class: "ft" }, el("button", { onclick: close }, t("Fermer")), el("button", { onclick: () => location.reload() }, t("Recharger la page"))));
    }
    chooseStep();
    // images ensuite, par paquets
    for (let i = 0; i < groups.length; i += 50) {
      try {
        const d = await getJSON("https://thumbnails.roblox.com/v1/groups/icons?groupIds=" + groups.slice(i, i + 50).map((g) => g.id).join(",") + "&size=150x150&format=Png");
        for (const x of d.data || []) {
          if (!x.imageUrl) continue;
          icons[x.targetId] = x.imageUrl;
          const ph = list.querySelector('label[data-id="' + Number(x.targetId) + '"] i.ph');
          if (ph) ph.replaceWith(el("img", { src: x.imageUrl, alt: "" }));
        }
      } catch (e) { /* sans image */ }
    }
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  window.RSGroups = { open };

  // le bouton, sous la recherche « mes communautés » ; ailleurs sur la page des communautés, en bas à droite
  let since = 0;
  function ensureButton() {
    const old = document.getElementById("rsuivi-groups-btn");
    // sur notre page Communautés, le bouton est déjà dans la page
    if (!here() || !myId() || document.getElementById("rsuivi-page")) { if (old) old.remove(); since = 0; return; }
    const search = document.querySelector(".groups-list-search");
    if (old && (old.dataset.fixed !== "1" || !search)) return;
    since = since || Date.now();
    if (!search && Date.now() - since < 4000) return; // la liste de Roblox arrive après la page
    if (old) old.remove();
    const b = el("button", { id: "rsuivi-groups-btn", type: "button", onclick: open }, t("Quitter plusieurs communautés"));
    b.style.cssText = "cursor:pointer;border:1px solid rgba(128,128,128,.45);border-radius:8px;background:transparent;color:inherit;font:600 13px 'Builder Sans',Arial,sans-serif;padding:7px 12px;";
    if (search) { b.style.cssText += "display:block;width:100%;margin:8px 0;flex:none"; search.after(b); }
    else { b.dataset.fixed = "1"; b.style.cssText += "position:fixed;right:16px;bottom:56px;z-index:2147483000;background:#25272a;color:#fff"; document.body.append(b); }
  }
  setInterval(() => { try { ensureButton(); } catch (e) { console.warn("[Roblox Suivi] communautés", e); } }, 1000);
})();
