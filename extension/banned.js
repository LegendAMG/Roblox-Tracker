// Compte banni : Roblox remplace son profil par une page « 404 ». Quand l'erreur vient du profil d'un compte banni,
// on affiche à la place sa photo et son dernier skin. Roblox bloque ses images : on les redessine à partir des objets
// qu'il portait (comme un essayage, rien n'est équipé). La raison du ban n'est donnée à personne d'autre que lui.
(() => {
  "use strict";
  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false })); } catch (e) { res({ ok: false }); }
  });
  const getJSON = (url) => fetch(url, { credentials: "include" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const el = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const k in attrs || {}) { if (k === "onclick") e.onclick = attrs[k]; else e.setAttribute(k, attrs[k]); }
    e.append(...kids.filter((x) => x !== "" && x != null));
    return e;
  };

  // photo ronde : on découpe la tête (et ce qu'elle porte) dans l'image du personnage entier
  function headshot(url) {
    return new Promise((res) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onerror = () => res(url);
      img.onload = () => {
        try {
          const W = img.width, H = img.height, c = document.createElement("canvas");
          c.width = W; c.height = H;
          const g = c.getContext("2d");
          g.drawImage(img, 0, 0);
          const px = g.getImageData(0, 0, W, H).data, solid = (x, y) => px[(y * W + x) * 4 + 3] > 40;
          let top = -1, bottom = 0, left = W, right = 0;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (solid(x, y)) { if (top < 0) top = y; bottom = y; if (x < left) left = x; if (x > right) right = x; }
          // personnage assis (sans tête…) : image plus ramassée, la tête en occupe une plus grande part
          const side = Math.round((bottom - top) * ((right - left) / (bottom - top) > 0.62 ? 0.55 : 0.42));
          let sum = 0, n = 0;
          for (let y = top; y < top + side * 0.7; y++) for (let x = 0; x < W; x++) if (solid(x, y)) { sum += x; n++; }
          if (top < 0 || side < 20 || !n) return res(url);
          const out = document.createElement("canvas");
          out.width = out.height = 320;
          out.getContext("2d").drawImage(img, sum / n - side / 2, top - side * 0.04, side, side, 0, 0, 320, 320);
          res(out.toDataURL());
        } catch (e) { res(url); }
      };
      img.src = url;
    });
  }

  const CSS = `
    :host{all:initial;display:block;width:100%}
    *{box-sizing:border-box}
    .w{display:flex;flex-direction:column;align-items:center;gap:8px;padding:28px 16px;color:var(--rs-fg,#f2f4f5);font:14px/1.45 "Builder Sans",Arial,sans-serif;text-align:center}
    .pp{width:168px;height:168px;border-radius:50%;border:3px solid #ff5c5c;background:var(--rs-hv2,#393b3d);object-fit:cover;object-position:top}
    h1{margin:6px 0 0;font-size:26px;line-height:1.2;word-break:break-word}
    .mut{color:var(--rs-mut,#9a9c9e)}
    .tag{background:#ff5c5c;color:#1a1a1a;font-weight:700;border-radius:14px;padding:3px 14px;font-size:13px}
    .bio{max-width:560px;max-height:150px;overflow:auto;white-space:pre-wrap;word-break:break-word}
    h2{margin:18px 0 0;font-size:16px}
    .skin{width:320px;height:320px;max-width:100%;object-fit:contain;border-radius:14px;background:var(--rs-hv,#2f3133)}
    div.skin{display:flex;align-items:center;justify-content:center;color:var(--rs-mut,#9a9c9e)}
    .items{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;max-width:640px}
    .it{width:96px;color:inherit;text-decoration:none;font-size:11.5px}
    .it img,.it i{display:block;width:96px;height:96px;border-radius:10px;background:var(--rs-hv,#2f3133)}
    .it span{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;margin-top:3px}
    .it:hover span{text-decoration:underline}
    .btns{display:flex;gap:8px;margin-top:16px}
    button{all:unset;cursor:pointer;padding:8px 26px;border-radius:8px;font-weight:700;background:var(--rs-hv2,#393b3d)}
    button:hover{filter:brightness(1.2)}button:focus-visible{outline:2px solid #8fb0ff}
  `;

  async function start() {
    const { opts } = await chrome.storage.local.get("opts");
    if (opts && opts.profileCards === false) return;
    let uid = (await send({ type: "gone:get" })).uid;
    if (!uid) { await new Promise((r) => setTimeout(r, 800)); uid = (await send({ type: "gone:get" })).uid; }
    if (!uid) return;
    const user = await getJSON("https://users.roblox.com/v1/users/" + uid);
    if (!user || !user.isBanned) return; // autre erreur : on laisse la page de Roblox

    const host = el("div", { id: "rsuivi-banned", class: "rs-themed" });
    const root = host.attachShadow({ mode: "open" });
    const style = el("style", {}, CSS);
    const pp = el("img", { class: "pp", alt: "" });
    const meta = el("div", { class: "mut" });
    const look = el("div", { class: "skin" }, t("Chargement…"));
    const items = el("div", { class: "items" });
    root.append(style, el("div", { class: "w" },
      pp,
      el("h1", {}, user.displayName || user.name),
      el("div", { class: "mut" }, "@" + user.name),
      el("div", { class: "tag" }, t("Compte banni")),
      meta,
      user.description ? el("div", { class: "bio" }, user.description) : "",
      el("h2", {}, t("Dernier skin")),
      look, items,
      el("div", { class: "mut" }, t("Raison du ban : Roblox ne la communique pas.")),
      el("div", { class: "btns" },
        el("button", { type: "button", onclick: () => history.back() }, t("Retour")),
        el("button", { type: "button", onclick: () => { location.href = "/home"; } }, t("Accueil")))));
    const page = document.querySelector(".request-error-page-content") || document.getElementById("content") || document.body;
    const roblox = page.querySelector(".default-error-page");
    if (roblox) roblox.style.display = "none";
    page.append(host);
    document.title = (user.displayName || user.name) + " - " + t("Compte banni");

    const since = user.created ? t("Inscription : ") + new Date(user.created).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: "numeric" }) : "";
    meta.textContent = since;
    const count = (kind, label) => getJSON("https://friends.roblox.com/v1/users/" + uid + "/" + kind + "/count").then((r) => (r ? t(label) + " : " + r.count.toLocaleString(RS.locale()) : ""));
    Promise.all([count("friends", "Amis"), count("followers", "Abonnés"), count("followings", "Abonnements")])
      .then((list) => { meta.textContent = [since, ...list].filter(Boolean).join(" · "); });

    const avatar = await getJSON("https://avatar.roblox.com/v1/users/" + uid + "/avatar");
    if (!avatar || !Array.isArray(avatar.assets)) { look.textContent = t("Image indisponible"); return; }
    const thumbs = avatar.assets.length ? await send({ type: "thumbs:get", a: avatar.assets.map((x) => x.id) }) : {};
    items.append(...avatar.assets.map((x) => {
      const src = thumbs.a && thumbs.a[x.id];
      return el("a", { class: "it", href: "/catalog/" + x.id, title: x.name }, src ? el("img", { src, alt: "" }) : el("i"), el("span", {}, x.name));
    }));
    const render = (items) => RS.renderSkin({ items, body: JSON.stringify([avatar.bodyColors, avatar.playerAvatarType, avatar.scales]) });
    try {
      const url = await render(avatar.assets);
      look.replaceWith(el("img", { class: "skin", src: url, alt: "" }));
      // pour la photo : sans les objets qui dépassent (ballons, ailes…), sinon c'est eux qu'on cadre au lieu de la tête
      const head = avatar.assets.filter((x) => !/^(Gear|(Back|Waist|Shoulder|Front)Accessory)$/.test((x.assetType && x.assetType.name) || ""));
      const bare = head.length === avatar.assets.length ? url : await render(head).catch(() => url);
      pp.src = await headshot(bare);
    } catch (e) { if (look.isConnected) look.textContent = t("Image indisponible"); }
  }
  start().catch((e) => console.warn("[Roblox Suivi] compte banni", e));
})();
