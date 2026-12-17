// Fenêtre de l'icône de l'extension. Français si le réglage le demande, sinon la langue de Roblox
// (mémorisée par le script de page).
function el(tag, text, attrs) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
  return e;
}
const $ = (id) => document.getElementById(id);
const profileUrl = (id) => "https://www.roblox.com/users/" + id + "/profile";

chrome.storage.local.get(["lang", "opts"]).then((s) => {
  const french = s.opts && typeof s.opts.french === "boolean" ? s.opts.french : RS.browserFrench();
  RS.forced = french || s.lang === "fr" ? "fr" : "en";
  document.documentElement.lang = RS.forced;
  $("h-users").textContent = t("Profils suivis");
  $("h-feed").textContent = t("Dernière activité");
  $("q").placeholder = t("Chercher un joueur (même un ancien pseudo) · ↑ ↓ Entrée");
  serverBox();
  chrome.runtime.sendMessage({ type: "getAll", lang: RS.forced }, (r) => {
    if (!r || !r.ok) return;
    if (r.status && r.status.error) $("status").append(el("div", t("Erreur : ") + r.status.error, { class: "st" }));
    userList(r);
    feed(r);
  });
});

// ---------- joueurs : recherche et navigation au clavier ----------
function userList(r) {
  const PRES = [t("Hors ligne"), t("En ligne"), t("En jeu"), t("Dans Studio")];
  const box = $("users"), input = $("q");
  let rows = [], sel = 0, found = [], timer = 0, seq = 0;
  const open = (id) => chrome.tabs.create({ url: profileUrl(id) });
  // un joueur suivi correspond par son nom, son numéro ou n'importe quel ancien nom
  function matches(q) {
    return Object.keys(r.tracked).map((id) => {
      const name = r.tracked[id].name || id, old = r.aliases[id] || [];
      if (!q || String(name).toLowerCase().includes(q) || id === q) return { id, name, was: "" };
      const hit = old.find((a) => a.display.toLowerCase().includes(q) || a.name.toLowerCase().includes(q));
      return hit ? { id, name, was: hit.display.toLowerCase().includes(q) ? hit.display : "@" + hit.name } : null;
    }).filter(Boolean);
  }
  function draw() {
    const q = input.value.trim().toLowerCase();
    rows = matches(q);
    for (const u of found) if (!rows.some((x) => x.id === String(u.id))) rows.push({ id: String(u.id), name: u.displayName || u.name, other: "@" + u.name, was: u.was || "" });
    if (sel >= rows.length) sel = Math.max(0, rows.length - 1);
    box.replaceChildren(...rows.map((x, i) => {
      const row = el("div", null, { class: "u" + (q && i === sel ? " sel" : "") });
      const left = el("span", null);
      left.append(el("a", x.name, { href: profileUrl(x.id), target: "_blank" }));
      if (x.was && x.was !== x.name) left.append(el("small", "  " + t("ancien : ") + x.was));
      const p = r.pres[x.id];
      row.append(left, el("small", x.other || (p ? PRES[p.type] + (p.type === 2 ? " – " + t(p.name) : "") : "…")));
      row.addEventListener("click", (e) => { e.preventDefault(); open(x.id); });
      return row;
    }));
    if (!rows.length) box.append(el("div", q ? t("Aucun joueur trouvé.") : t("Aucun profil suivi. Ouvre un profil Roblox et clique sur « Commencer le suivi »."), { class: "empty" }));
    const cur = box.children[sel];
    if (q && cur && cur.scrollIntoView) cur.scrollIntoView({ block: "nearest" });
  }
  input.addEventListener("input", () => {
    sel = 0; found = [];
    draw();
    clearTimeout(timer);
    const term = input.value.trim(), mine = ++seq;
    if (term.length < 3) return;
    timer = setTimeout(() => chrome.runtime.sendMessage({ type: "users:search", term, lang: RS.forced }, (s) => {
      if (mine !== seq || !s || !s.ok) return;
      found = s.users;
      draw();
    }), 200);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!rows.length) return;
      // champ vide : la première flèche montre juste la sélection
      if (!input.value.trim() && !box.querySelector(".sel")) sel = e.key === "ArrowDown" ? 0 : rows.length - 1;
      else sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
      [...box.children].forEach((c, i) => c.classList.toggle("sel", i === sel));
      box.children[sel].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && rows[sel] && (input.value.trim() || box.querySelector(".sel"))) {
      e.preventDefault();
      open(rows[sel].id);
    } else if (e.key === "Escape" && input.value) {
      e.preventDefault();
      input.value = ""; found = []; sel = 0;
      draw();
    }
  });
  draw();
  input.focus();
}

// ---------- dernière activité ----------
function feed(r) {
  const LABEL = {
    friend_add: t("nouvel ami"), friend_remove: t("ami retiré"), follow_add: t("suit"), follow_remove: t("ne suit plus"),
    follower_add: t("nouvel abonné"), follower_remove: t("abonné perdu"), badge_new: t("badge"), online: t("en ligne"),
    offline: t("hors ligne"), studio: "Studio", left_game: t("a quitté le jeu"), offline_game: t("hors ligne"),
    friend_join: t("a rejoint"), friend_leave: t("a quitté"), bio_change: t("bio modifiée"), avatar_change: t("a changé de skin"),
    name_change: t("nouveau pseudo"),
  };
  const fresh = new Set(r.news);
  const who = (e) => (r.tracked[e.uid] && r.tracked[e.uid].name) || e.uid;
  const when = (ts) => new Date(ts).toLocaleString(RS.locale(), { hourCycle: "h23" });
  const clock = (ts) => new Date(ts).toLocaleTimeString(RS.locale(), { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const dur = (m) => { m = Math.round(m || 0); return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0"); };
  const text = (e) => {
    const d = e.data || {};
    if (/_count$/.test(e.type)) return t(RS.countText(e.type, d.n)) + (Math.abs(d.n) > 1 ? " ×" + Math.abs(d.n) : "") + (d.hidden ? t(" · liste masquée") : t(" · nom inconnu (vu PC éteint)"));
    const label = LABEL[e.type] || e.type;
    if (e.type === "friend_join" || e.type === "friend_leave") return (d.name || "?") + " " + label + (d.game ? " " + t(d.game) : "");
    if (e.type === "name_change") return label + " : " + (d.old !== d.new ? d.old + " → " + d.new : "@" + d.oldName + " → @" + d.newName);
    return label + (d.name ? " : " + t(d.name) : "");
  };
  const row = (e) => {
    const line = el("div", null, { class: "e" + (fresh.has(e.id) ? " new" : "") });
    line.append(el("b", who(e) + " "), document.createTextNode(text(e) + " "), el("small", when(e.t)));
    return line;
  };
  const card = (c) => {
    const d = c.game.data, box = el("details", null, { class: "e" }), head = el("summary", null);
    const parts = [t(d.name), t("environ ") + dur(d.dur)];
    if (c.badges) parts.push(c.badges + t(c.badges > 1 ? " badges obtenus pendant la session" : " badge obtenu pendant la session"));
    if (c.live) parts.push(t("en cours"));
    if (d.remote) parts.push(t("estimé (PC éteint)"));
    if (fresh.has(c.id) || c.inside.some((e) => fresh.has(e.id))) head.className = "new";
    head.append(el("b", who(c) + " "), document.createTextNode(parts.join(" · ") + " "), el("small", when(c.t)));
    box.append(head, el("div", t("De ") + clock(c.t) + t(" à ") + (c.live ? t("maintenant") : clock(c.end))));
    const withNames = Object.values(d.with || {});
    if (withNames.length) box.append(el("div", t("Avec ") + withNames.join(", ")));
    if (d.full) box.append(el("div", t("Serveur complet à l'arrivée")));
    for (const e of c.inside) box.append(el("div", clock(e.t) + " · " + text(e)));
    return box;
  };
  const items = RS.group(r.events, r.pres).slice(-30).reverse();
  if (!items.length) $("feed").append(el("div", t("Rien pour l'instant."), { class: "empty" }));
  for (const x of items) $("feed").append(x.type === "session" ? card(x) : row(x));
}

// Réglage « PC éteint » : l'adresse du serveur et le code d'invitation. L'identité de cette installation est
// créée toute seule et n'est jamais affichée.
function serverBox() {
  const texts = { "sv-title": "PC éteint (serveur)", "sv-help": "Facultatif. Un petit serveur gratuit relève le statut, la bio, le pseudo, le skin et les changements d'amis quand ton PC est éteint. Tes amis peuvent utiliser le même : personne ne voit la liste ni l'historique des autres (seul le propriétaire du compte Cloudflare peut lire la base).", "sv-lkey": "Code d'invitation (c'est le secret KEY dans Cloudflare)", "sv-new": "Créer un code", "sv-copy": "Copier le code", "sv-lurl": "Adresse du serveur", "sv-save": "Enregistrer et tester", "sv-off": "Désactiver" };
  for (const id in texts) $(id).textContent = t(texts[id]);
  let info = {};
  const state = (text, good) => { $("sv-state").textContent = text; $("sv-state").style.color = good ? "#35c759" : "#ffb86b"; };
  const show = (r) => {
    if (!r) return;
    if (!r.ok) return state(r.error || t("Erreur"), false);
    info = r;
    if (document.activeElement !== $("sv-key")) $("sv-key").value = r.invite;
    if (document.activeElement !== $("sv-url") && r.url) $("sv-url").value = r.url;
    if (r.kept) state(t("Désactivé ici, mais le serveur n'a pas répondu : tes données y sont encore. Rebranche puis désactive pour les effacer."), false);
    else if (!r.url) state(t("Pas encore branché."), false);
    else if (r.error) state(t("Erreur : ") + r.error, false);
    else if (r.remote) state(t("Branché, mais le serveur signale : ") + r.remote, false);
    else if (r.skipped) state(t("Branché, mais le serveur est plein : ") + r.skipped + t(" profil(s) non relevé(s) PC éteint."), false);
    else state(t("Branché."), true);
  };
  const ask = (m) => chrome.runtime.sendMessage(Object.assign({ lang: RS.forced }, m), show);
  $("sv-new").onclick = () => { if (!info.invite || confirm(t("Remplacer le code ? Il faudra le recoller dans Cloudflare."))) ask({ type: "server:newkey" }); };
  $("sv-copy").onclick = () => { const v = $("sv-key").value; if (v) navigator.clipboard.writeText(v).then(() => state(t("Code copié."), true)); };
  $("sv-save").onclick = () => { state("…", true); ask({ type: "server:save", url: $("sv-url").value, code: $("sv-key").value }); };
  $("sv-off").onclick = () => {
    if (info.url && !confirm(t("Désactiver ? Tes relevés gardés sur le serveur seront effacés. Ceux des autres ne changent pas."))) return;
    $("sv-url").value = "";
    ask({ type: "server:off" });
  };
  ask({ type: "server:get" });
}
