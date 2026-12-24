// Page d'une communauté : le forum et la gestion, sans passer par la page de Roblox.
// Rien ne part sans un clic de ta part ; ce qui ne s'annule pas demande une confirmation.
(() => {
  const CSS = `
    .gf{display:flex;flex-direction:column;gap:12px}
    .gf .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
    .gf input,.gf textarea,.gf select{box-sizing:border-box;padding:9px 12px;border-radius:12px;border:1px solid var(--rs-bd,#3a3d40);background:var(--rs-bg,#191a1d);color:inherit;font:inherit;font-size:14px}
    .gf textarea{width:100%;min-height:80px;resize:vertical}
    .gf input.wide{width:100%}
    .gf .item{display:flex;gap:12px;align-items:flex-start;padding:12px;border-radius:14px;border:1px solid var(--rs-bd,#3a3d40);background:var(--rs-hv,#2a2c2e)}
    .gf button.item{all:unset;box-sizing:border-box;display:flex;gap:12px;align-items:flex-start;width:100%;padding:12px;border-radius:14px;border:1px solid var(--rs-bd,#3a3d40);background:var(--rs-hv,#2a2c2e);cursor:pointer}
    .gf button.item:hover,.gf button.item:focus-visible{border-color:var(--rs-mut,#9a9c9e)}
    .gf .item img,.gf .item i{width:36px;height:36px;border-radius:50%;flex:none;background:var(--rs-hv2,#393b3d)}
    .gf .m{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
    .gf .m p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px}
    .gf small{color:var(--rs-mut,#9a9c9e);font-weight:700}
    .gf .sub{margin-left:44px}
    .gf .err{color:#ff8a84;font-weight:700}
    .gf h3{margin:6px 0 0;font-size:15px}
  `;
  const HOW = () => t("Roblox a refusé ce changement.");

  // bouton à deux clics quand « ask » est donné ; « isTrusted » : seul un vrai clic compte
  function button(el, label, run, ask, cls) {
    let armed = 0;
    const b = el("button", { type: "button", class: cls || "b" }, label);
    b.addEventListener("click", async (e) => {
      if (!e.isTrusted) return;
      if (ask && !armed) { b.textContent = ask; armed = setTimeout(() => { armed = 0; b.textContent = label; }, 5000); return; }
      clearTimeout(armed); armed = 0; b.disabled = true; b.textContent = label;
      await run(b);
      b.disabled = false;
    });
    return b;
  }
  const avatar = (ctx, u) => (ctx.okImg(u) ? ctx.el("img", { src: u, alt: "", loading: "lazy" }) : ctx.el("i"));
  const when = (v) => (v ? new Date(v).toLocaleString() : "");

  // ---------- forum ----------
  function forum(ctx, id, data, pane) {
    const { el, send } = ctx;
    const box = el("div", { class: "gf" });
    pane.replaceChildren(el("style", {}, CSS), el("div", { class: "sec" }, box));
    let cats = [], cat = null;
    const err = (r) => el("div", { class: "err" }, r.error || HOW());
    const wait = () => el("small", {}, t("Chargement…"));

    async function start() {
      box.replaceChildren(wait());
      const r = await send({ type: "act:forum-cats", id });
      if (!r.ok) return box.replaceChildren(err(r));
      cats = r.items;
      if (!cats.length) return box.replaceChildren(el("small", {}, t("Cette communauté n'a pas de forum.")));
      cat = cats[0];
      list();
    }
    const head = () => el("div", { class: "row" }, cats.map((c) => el("button", { type: "button", class: "b" + (c.id === cat.id ? " on" : ""), onclick: () => { cat = c; list(); } }, c.name)));

    async function list(cursor, rows) {
      const here = cat.id;
      if (!rows) {
        rows = el("div", { class: "gf" });
        const title = el("input", { class: "wide", type: "text", maxlength: 100, placeholder: t("Titre de la publication"), "aria-label": t("Titre de la publication") });
        const text = el("textarea", { maxlength: 2000, placeholder: t("Ton message"), "aria-label": t("Ton message") });
        const note = el("div", { class: "err", role: "status" });
        const form = el("div", { class: "gf", hidden: true }, title, text, note, el("div", { class: "row" }, button(el, t("Publier"), async () => {
          if (!title.value.trim() || !text.value.trim()) { note.textContent = t("Il faut un titre et un message."); return; }
          const r = await send({ type: "act:forum-post", id, cat: here, title: title.value, text: text.value });
          if (!r.ok) { note.textContent = r.error || HOW(); return; }
          list();
        }, null, "b buy")));
        box.replaceChildren(head(), el("div", { class: "row" }, el("button", { type: "button", class: "b", onclick: () => { form.hidden = !form.hidden; } }, t("Nouvelle publication"))), form, rows);
      }
      const spin = wait();
      rows.append(spin);
      const r = await send({ type: "act:forum-posts", id, cat: here, cursor: cursor || "" });
      spin.remove();
      if (!cat || cat.id !== here) return;
      if (!r.ok) return rows.append(err(r));
      for (const p of r.items) {
        rows.append(el("button", { type: "button", class: "item", onclick: () => post(p) }, avatar(ctx, p.i),
          el("span", { class: "m" }, el("b", {}, (p.pinned ? "📌 " : "") + (p.locked ? "🔒 " : "") + p.title), el("small", {}, p.by + " · " + when(p.when) + " · " + p.comments + " " + t("réponses")))));
      }
      if (!rows.childElementCount) rows.append(el("small", {}, t("Aucune publication ici.")));
      if (r.next) {
        const more = el("button", { type: "button", class: "b", onclick: () => { more.remove(); list(r.next, rows); } }, t("Voir plus"));
        rows.append(more);
      }
    }

    const message = (c, extra) => el("div", { class: "item" }, avatar(ctx, c.i), el("div", { class: "m" }, el("small", {}, c.by + (c.role ? " · " + c.role : "") + " · " + when(c.when)), el("p", {}, c.text), extra || false));

    async function post(p) {
      const here = cat.id, replies = el("div", { class: "gf" });
      const back = el("button", { type: "button", class: "b", onclick: () => list() }, t("← Retour"));
      const text = el("textarea", { maxlength: 2000, placeholder: t("Répondre"), "aria-label": t("Répondre") });
      const note = el("div", { class: "err", role: "status" });
      const reply = p.locked ? el("small", {}, t("Cette publication est verrouillée.")) : el("div", { class: "gf" }, text, note, el("div", { class: "row" }, button(el, t("Répondre"), async () => {
        if (!text.value.trim()) return;
        const r = await send({ type: "act:forum-reply", id, cat: here, post: p.id, text: text.value });
        if (!r.ok) { note.textContent = r.error || HOW(); return; }
        post(p);
      }, null, "b buy")));
      box.replaceChildren(el("div", { class: "row" }, back), el("h3", {}, p.title), message(p), replies, reply);
      load(replies, p.id, "", p.first);
    }
    async function load(into, postId, cursor, skip) {
      const here = cat.id, spin = wait();
      into.append(spin);
      const r = await send({ type: "act:forum-comments", id, cat: here, post: postId, cursor });
      spin.remove();
      if (!into.isConnected) return;
      if (!r.ok) return into.append(err(r));
      for (const c of r.items) {
        if (skip && c.id === skip) continue; // le message d'origine est déjà affiché au-dessus
        let more = false, sub = false;
        if (c.thread && c.replies) {
          sub = el("div", { class: "gf sub" });
          more = el("button", { type: "button", class: "b", onclick: () => { more.remove(); load(sub, c.thread, ""); } }, t("Voir les réponses") + " (" + c.replies + ")");
        }
        into.append(message(c, more));
        if (sub) into.append(sub);
      }
      if (r.next) {
        const more = el("button", { type: "button", class: "b", onclick: () => { more.remove(); load(into, postId, r.next, skip); } }, t("Voir plus"));
        into.append(more);
      }
    }
    start();
  }

  // ---------- gestion (selon tes droits) ----------
  function manage(ctx, id, data, pane, changed) {
    const { el, send } = ctx;
    const note = el("div", { class: "err", role: "status" });
    const say = (r, ok) => { note.style.color = r.ok ? "#6ee7a0" : ""; note.textContent = r.ok ? ok : r.error || HOW(); return r.ok; };
    const sec = (title, ...kids) => el("div", { class: "sec" }, el("div", { class: "gf" }, el("h3", {}, title), ...kids));
    const out = [el("style", {}, CSS), el("div", { class: "gf" }, note)];
    if (data.canShout) {
      const text = el("textarea", { maxlength: 255, "aria-label": t("Annonce") }, data.shout || "");
      out.push(sec(t("Annonce"), text, el("div", { class: "row" }, button(el, t("Publier l'annonce"), async () => {
        if (say(await send({ type: "act:g-shout", id, text: text.value }), t("Annonce publiée ✓"))) changed();
      }, t("Confirmer ?"), "b buy"))));
    }
    if (data.manage) {
      const desc = el("textarea", { maxlength: 1000, "aria-label": t("Description") }, data.desc || "");
      out.push(sec(t("Description"), desc, el("div", { class: "row" }, button(el, t("Enregistrer"), async () => {
        if (say(await send({ type: "act:g-desc", id, text: desc.value }), t("Description enregistrée ✓"))) changed();
      }, null, "b buy"))));
      const entry = el("div", { class: "row" }, el("small", {}, t("Chargement…")));
      out.push(sec(t("Adhésion"), entry));
      send({ type: "act:g-settings", id }).then((r) => {
        if (!r.ok) return entry.replaceChildren(el("small", {}, r.error || HOW()));
        const draw = (on) => entry.replaceChildren(el("span", {}, on ? t("Sur demande : tu acceptes chaque arrivée.") : t("Ouverte : tout le monde peut entrer.")),
          button(el, on ? t("Ouvrir à tous") : t("Passer sur demande"), async () => { if (say(await send({ type: "act:g-approval", id, on: !on }), t("Enregistré ✓"))) { draw(!on); changed(); } }, t("Confirmer ?")));
        draw(r.approval);
      });
    }
    if (data.canAccept) {
      const rows = el("div", { class: "gf" }, el("small", {}, t("Chargement…")));
      out.push(sec(t("Demandes d'adhésion"), rows));
      send({ type: "act:g-requests", id }).then((r) => {
        if (!r.ok) return rows.replaceChildren(el("small", {}, r.error || HOW()));
        rows.replaceChildren(...r.items.map((u) => {
          const row = el("div", { class: "item" });
          const answer = (accept) => async () => { if (say(await send({ type: "act:g-request", id, user: u.id, accept }), accept ? t("Accepté ✓") : t("Refusé ✓"))) row.remove(); };
          row.append(avatar(ctx, u.i), el("div", { class: "m" }, el("a", { href: "/users/" + u.id + "/profile" }, u.n), el("small", {}, when(u.when))),
            button(el, t("Accepter"), answer(true), null, "b buy"), button(el, t("Refuser"), answer(false), t("Confirmer ?")));
          return row;
        }));
        if (!r.items.length) rows.replaceChildren(el("small", {}, t("Aucune demande en attente.")));
      });
    }
    if (data.canRank || data.canKick) {
      const found = el("div", { class: "gf" });
      const name = el("input", { type: "text", maxlength: 20, placeholder: t("Pseudo du membre"), "aria-label": t("Pseudo du membre") });
      const look = async () => {
        found.replaceChildren(el("small", {}, t("Chargement…")));
        const r = await send({ type: "act:g-find", id, name: name.value });
        if (!r.ok) return found.replaceChildren(el("div", { class: "err" }, r.error || HOW()));
        const row = el("div", { class: "item" });
        const roles = (data.roles || []).filter((x) => x.rank < 255);
        const pick = el("select", { "aria-label": t("Rôle") }, roles.map((x) => el("option", { value: x.id, selected: x.id === r.role ? "selected" : false }, x.n)));
        row.append(avatar(ctx, r.i), el("div", { class: "m" }, el("a", { href: "/users/" + r.user + "/profile" }, r.n), el("small", {}, r.roleName)),
          data.canRank ? pick : "",
          data.canRank ? button(el, t("Changer de rôle"), async () => { if (say(await send({ type: "act:g-rank", id, user: r.user, role: Number(pick.value) }), t("Rôle changé ✓"))) changed(); }, t("Confirmer ?")) : "",
          data.canKick ? button(el, t("Expulser"), async () => { if (say(await send({ type: "act:g-kick", id, user: r.user }), t("Membre expulsé ✓"))) { row.remove(); changed(); } }, t("Confirmer l'expulsion ?")) : "");
        found.replaceChildren(row);
      };
      name.addEventListener("keydown", (e) => { if (e.key === "Enter") look(); });
      out.push(sec(t("Un membre"), el("div", { class: "row" }, name, el("button", { type: "button", class: "b", onclick: look }, t("Chercher"))), found));
    }
    if (data.rank === 255) {
      const who = el("input", { type: "text", maxlength: 20, placeholder: t("Pseudo du nouveau propriétaire"), "aria-label": t("Pseudo du nouveau propriétaire") });
      const sure = el("input", { type: "text", placeholder: t("Retape le nom de la communauté"), "aria-label": t("Retape le nom de la communauté") });
      out.push(sec(t("Transférer la propriété"), el("small", {}, t("Définitif : seul le nouveau propriétaire pourra te la rendre.")), el("div", { class: "row" }, who, sure,
        button(el, t("Transférer"), async () => {
          if (sure.value.trim() !== data.n) return say({ ok: false, error: t("Le nom de la communauté ne correspond pas.") });
          const f = await send({ type: "act:g-find", id, name: who.value });
          if (!f.ok) return say(f);
          if (say(await send({ type: "act:g-owner", id, user: f.user }), t("Propriété transférée ✓"))) changed();
        }, t("Confirmer le transfert ?")))));
    }
    pane.replaceChildren(...out);
  }

  window.RSGroupMore = { forum, manage };
})();
