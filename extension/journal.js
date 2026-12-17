// Partagé par la page Roblox et la fenêtre de l'extension : cases à suivre, préréglages, et journal par session de jeu.
(() => {
  "use strict";
  RS.FEATURES = [
    ["friends", "Amis"],
    ["following", "Abonnements"],
    ["followers", "Abonnés"],
    ["badges", "Badges"],
    ["bio", "Bio"],
    ["name", "Pseudo affiché"],
    ["avatar", "Skin"],
    ["presence", "En ligne, jeux et temps"],
  ];
  RS.PRESETS = [["avatar", "Avatar"], ["game", "Activité en jeu"], ["full", "Complet"]];
  const DEFAULTS = { avatar: ["avatar"], game: ["presence", "badges"], full: RS.FEATURES.map((f) => f[0]) };
  // cases d'un préréglage : celles choisies dans les réglages, sinon celles par défaut
  RS.preset = (opts, key) => {
    const list = (opts && opts.presets && opts.presets[key]) || DEFAULTS[key] || DEFAULTS.full;
    return Object.fromEntries(RS.FEATURES.map(([k]) => [k, list.includes(k)]));
  };

  // Traducteur intégré à Chrome : le texte est traduit sur le PC, il n'est envoyé nulle part.
  // (La première fois pour une langue, Chrome télécharge son dictionnaire.)
  RS.translate = async (text, target, onProgress) => {
    if (!("Translator" in self) || !("LanguageDetector" in self)) throw new Error(t("Ce Chrome n'a pas de traducteur intégré (il faut une version récente sur ordinateur)."));
    const detector = await LanguageDetector.create();
    const found = (await detector.detect(text))[0];
    const from = found && found.detectedLanguage;
    if (!from || from === "und") throw new Error(t("Langue non reconnue."));
    if (from === target) return { same: true, from };
    const pair = { sourceLanguage: from, targetLanguage: target };
    if ((await Translator.availability(pair)) === "unavailable") throw new Error(t("Chrome ne sait pas traduire cette langue."));
    const translator = await Translator.create(Object.assign({ monitor: (m) => m.addEventListener("downloadprogress", (e) => onProgress && onProgress(e.loaded)) }, pair));
    const lines = [];
    for (const line of text.split("\n")) lines.push(line.trim() ? await translator.translate(line) : line);
    return { text: lines.join("\n"), from };
  };
  // Icône « Traduire » en haut à droite de la bio. La traduction remplace le texte, un second clic remet l'original.
  // show(traduction) remplace le texte affiché, show(null) remet l'original.
  RS.translateIcon = (text, show) => {
    const host = document.createElement("span");
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host{display:inline-block;position:relative;line-height:0}
      button{all:unset;box-sizing:border-box;cursor:pointer;width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;color:var(--rs-mut,#9a9c9e)}
      button:hover,button.on{background:var(--rs-hv2,rgba(127,127,127,.25));color:var(--rs-fg,#f2f4f5)}
      button:focus-visible{outline:2px solid #8fb0ff}
      button.busy{animation:p 1s ease-in-out infinite}@keyframes p{50%{opacity:.3}}
      .tip{position:absolute;right:-6px;bottom:calc(100% + 8px);width:max-content;max-width:240px;padding:7px 12px;border-radius:16px;background:var(--rs-bg,#1c1e20);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);font:700 12px/1.3 "Builder Sans",Arial,sans-serif;display:none;z-index:5;pointer-events:none}
      button:hover+.tip,button:focus-visible+.tip,.tip.show{display:block}
    </style><button type="button"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.87 15.07l-2.54-2.51.03-.03A17.5 17.5 0 0 0 14.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2a19.6 19.6 0 0 0 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7l1.62-4.33L19.12 17h-3.24z"/></svg></button><span class="tip" role="status"></span>`;
    const button = root.querySelector("button"), tip = root.querySelector(".tip");
    let busy = false, on = false, timer = 0;
    const label = (s) => { tip.textContent = s; button.setAttribute("aria-label", s); };
    // message qui reste affiché quelques secondes, puis l'étiquette normale revient
    const flash = (s) => { label(s); tip.classList.add("show"); clearTimeout(timer); timer = setTimeout(() => { tip.classList.remove("show"); label(t("Traduire la bio")); }, 3500); };
    label(t("Traduire la bio"));
    button.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (busy) return;
      clearTimeout(timer); tip.classList.remove("show");
      if (on) { on = false; button.classList.remove("on"); show(null); label(t("Traduire la bio")); return; }
      busy = true; button.classList.add("busy"); label(t("Traduction…"));
      try {
        const r = await RS.translate(text, RS.lang(), (p) => { label(t("Téléchargement du dictionnaire… ") + Math.round(p * 100) + " %"); tip.classList.add("show"); });
        tip.classList.remove("show");
        if (r.same) flash(t("Déjà dans ta langue."));
        else {
          let name = r.from;
          try { name = new Intl.DisplayNames([RS.locale()], { type: "language" }).of(r.from); } catch (x) {}
          on = true; button.classList.add("on"); show(r.text);
          label(t("Voir l'original") + " (" + t("traduit depuis : ") + name + ")");
        }
      } catch (x) { flash((x && x.message) || t("Traduction impossible.")); }
      busy = false; button.classList.remove("busy");
    });
    return host;
  };

  const SLACK = 90000; // les durées sont arrondies à la minute
  RS.sessionEnd = (game, pres) => {
    const live = !game.data.ended && pres && pres[game.uid] && pres[game.uid].session && pres[game.uid].session.eventId === game.id;
    return { live: !!live, end: game.t + (game.data.dur || 0) * 60000 };
  };
  // Une carte par partie : les arrivées / départs d'amis, les badges et les lignes « a quitté » de cette partie
  // rentrent dedans. events : du plus ancien au plus récent. Renvoie le même ordre, parties regroupées.
  RS.group = (events, pres) => {
    const cards = new Map(), taken = new Set(), byUid = {};
    for (const e of events) (byUid[e.uid] = byUid[e.uid] || []).push(e);
    for (const uid in byUid) {
      for (const g of byUid[uid]) {
        if (g.type !== "game") continue;
        const { live, end } = RS.sessionEnd(g, pres);
        const card = { type: "session", id: g.id, uid, t: g.t, end, live, game: g, inside: [], badges: 0 };
        for (const e of byUid[uid]) {
          if (e === g || taken.has(e.id) || e.type === "game") continue;
          const during = e.t >= g.t - 1000 && e.t <= (live ? Infinity : end + SLACK);
          const ok = ((e.type === "friend_join" || e.type === "friend_leave" || e.type === "badge_new") && during)
            || (e.type === "online" && Math.abs(e.t - g.t) <= SLACK)
            || ((e.type === "left_game" || e.type === "offline_game") && !live && Math.abs(e.t - end) <= SLACK);
          if (!ok) continue;
          taken.add(e.id);
          card.inside.push(e);
          if (e.type === "badge_new") card.badges++;
        }
        cards.set(g.id, card);
      }
    }
    return events.filter((e) => !taken.has(e.id)).map((e) => cards.get(e.id) || e);
  };
})();
