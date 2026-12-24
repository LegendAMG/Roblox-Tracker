// Roblox Suivi - service worker
// Données dans chrome.storage.local :
//  tracked {uid:{name,since,features:{friends,following,followers,badges,bio,name,avatar,presence},from:{catégorie:ts}}}
//  aliases {uid:[{display,name,first,last}]} : noms affichés vus au fil du temps
//  news    [id d'événement] pas encore lus (compteur sur l'icône)
//  server  {url,secret,secretFor,invite,registered,sent,...} : le secret est propre à CETTE installation
//  snap    {uid:{friends:{id:name},following:{},followers:{},badges:{},last:{friends:ts,...}}}
//  events  [{id,t,uid,type,data}]
//  stats   {uid:{days:{YYYY-MM-DD:{online,game,studio,games:{nom:min}}}}}
//  pres    {uid:{type,name,placeId,gameId,ts,session}}
//  status  {lastTick,error}

const INTERVALS = { friends: 5, following: 10, followers: 15, badges: 10 }; // minutes
// Amis : relevés chaque minute tant qu'il reste de la place, sans jamais passer devant un relevé normal en retard.
const FAST = { friends: 1 }; // minutes
const COUNT_EVENT = { friends: "friend_count", following: "follow_count", followers: "follower_count" };
// Historique : chaque sorte a sa place, le va-et-vient (en ligne, jeux) ne chasse plus les changements d'amis.
const CAPS = { chatter: 5000, kept: 20000, followers: 5000, badges: 1000 }; // les badges comptent le moins
const bucketOf = (e) => (e.type === "badge_new" ? "badges" : /^follower_/.test(e.type) ? "followers" : /^(friend_(add|remove|count)$|follow_|bio_change|name_change|avatar_change)/.test(e.type) ? "kept" : "chatter");
const isRare = (e) => bucketOf(e) === "kept" || bucketOf(e) === "followers"; // le morceau « kept » du disque
function trimEvents(list) { // garde les plus récents de chaque sorte, sans changer l'ordre
  const n = { chatter: 0, kept: 0, followers: 0, badges: 0 }, out = [];
  for (let i = list.length - 1; i >= 0; i--) { const b = bucketOf(list[i]); if (n[b]++ < CAPS[b]) out.push(list[i]); }
  return out.reverse();
}
const KEEP_DAYS = 400; // historique du temps de jeu (carte « Temps de jeu » : 7 j / 30 j / tout)
const MAX_PAGES = 20;

// ---------- utilitaires ----------
let chain = Promise.resolve();
function lock(fn) {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}
// Cache mémoire : on lit le stockage UNE fois par réveil du service worker,
// ensuite get() est instantané et set() n'écrit que les clés données.
const mem = {};
let memReady = null;
// Sur le disque, l'historique est en deux morceaux : « events » (réécrit souvent) et « kept » (les changements
// rares, bien plus longs, réécrits seulement quand il y en a un nouveau). En mémoire : une seule liste.
let keptSig = "";
const sigOf = (list) => list.length + "|" + (list.length ? list[0].id + "|" + list[list.length - 1].id : "");
const loadMem = () => memReady || (memReady = chrome.storage.local.get(null).then((all) => {
  Object.assign(mem, all);
  if (all.kept) mem.events = (all.events || []).concat(all.kept).sort((a, b) => a.t - b.t);
  keptSig = sigOf(all.kept || []);
  delete mem.kept;
}));
async function get(k) {
  await loadMem();
  const o = {};
  for (const x of Array.isArray(k) ? k : [k]) if (x in mem) o[x] = mem[x];
  return o;
}
async function set(o) {
  await loadMem();
  Object.assign(mem, o);
  if (!o.events) return chrome.storage.local.set(o);
  const kept = o.events.filter(isRare), sig = sigOf(kept);
  const out = Object.assign({}, o, { events: o.events.filter((e) => !isRare(e)) });
  if (sig !== keptSig) out.kept = kept;
  await chrome.storage.local.set(out);
  keptSig = sig;
}
// textes d'erreur dans la langue de Roblox (envoyée par la page, mémorisée dans storage.lang)
const L = (fr, en) => ((mem.lang || "en") === "fr" ? fr : en);
const today = () => new Date().toLocaleDateString("sv");
const uidOf = (x) => String(x);
// exécute des tâches avec au plus n requêtes en même temps
async function pool(tasks, n = 6) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => {
    while (i < tasks.length) await tasks[i++]();
  }));
}

// jeton CSRF gardé aussi dans storage.session pour éviter l'aller-retour 403 à chaque réveil
let csrf = "", csrfLoaded = false;
const cool = {}; // site Roblox → pause jusqu'à… (après « trop de demandes »)
const BUDGET = 30; // relevés par minute et par service Roblox, au maximum (statut en ligne non compris)
const rate = {}; // site Roblox → budget actuel : baisse quand il refuse, remonte ensuite d'un cran par minute
function setCsrf(v) { csrf = v; csrfLoaded = true; try { chrome.storage.session.set({ csrf: v }); } catch (e) {} }
async function api(url, opts = {}, retry = true) {
  if (!csrfLoaded) {
    try { csrf = (await chrome.storage.session.get("csrf")).csrf || ""; } catch (e) {}
    csrfLoaded = true;
  }
  const headers = Object.assign({ Accept: "application/json" }, opts.headers || {});
  if (opts.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  if (csrf) headers["x-csrf-token"] = csrf;
  // une demande à Roblox ne reste jamais sans réponse : au bout de 12 s elle échoue (et la page affiche autre chose que des cases grises)
  const res = await fetch(url, Object.assign({ signal: AbortSignal.timeout(12000) }, opts, { headers, credentials: "include" }));
  const tok = res.headers.get("x-csrf-token");
  if (res.status === 403 && tok && retry) {
    setCsrf(tok);
    return api(url, opts, false);
  }
  if (res.status === 429) {
    const host = url.split("/")[2];
    if (!(cool[host] > Date.now())) rate[host] = Math.max(8, Math.floor((rate[host] || BUDGET) * 0.6)); // un cran par refus
    cool[host] = Date.now() + Math.min(Number(res.headers.get("retry-after")) || 120, 600) * 1000;
  }
  if (!res.ok) {
    const e = new Error("HTTP " + res.status + " " + url);
    e.status = res.status;
    e.challenge = res.headers.get("rblx-challenge-type") || "";
    // ce que Roblox répond pour expliquer le refus (utile pour les réglages) : jamais le contenu de la demande
    try {
      const d = JSON.parse(await res.text());
      const m = d && ((d.errors && d.errors[0] && (d.errors[0].userFacingMessage || d.errors[0].message)) || d.message || d.error);
      if (m) e.detail = String(m).slice(0, 200);
    } catch (x) { /* pas de détail */ }
    throw e;
  }
  const txt = await res.text();
  return txt ? JSON.parse(txt) : {};
}

async function paged(base, max = MAX_PAGES) {
  const out = [];
  let cursor = "";
  for (let i = 0; i < max; i++) {
    const d = await api(base + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    out.push(...(d.data || []));
    cursor = d.nextPageCursor;
    if (!cursor) break;
  }
  return out;
}

function diff(oldMap, newMap) {
  const added = [], removed = [];
  for (const id in newMap) if (!(id in oldMap)) added.push([id, newMap[id]]);
  for (const id in oldMap) if (!(id in newMap)) removed.push([id, oldMap[id]]);
  return { added, removed };
}

function pushEvent(S, uid, type, data, t) {
  const ev = { id: (t || Date.now()) + "-" + Math.random().toString(36).slice(2, 6), t: t || Date.now(), uid, type, data: data || {} };
  S.events.push(ev);
  return ev;
}

// ---------- collecteurs ----------
// L'API renvoie souvent les amis / following sans pseudo : on ne garde que les ids
// et on résout les pseudos à la demande (cache dans storage.names).
let nameCache = null;
async function resolveNames(ids) {
  if (!nameCache) nameCache = (await get("names")).names || {};
  const need = [...new Set(ids.map(String))].filter((i) => !nameCache[i]);
  try {
    for (let i = 0; i < need.length; i += 100) {
      const chunk = need.slice(i, i + 100).map(Number);
      const d = await api("https://users.roblox.com/v1/users", { method: "POST", body: JSON.stringify({ userIds: chunk, excludeBannedUsers: false }) });
      for (const u of d.data || []) nameCache[u.id] = u.displayName && u.displayName !== u.name ? `${u.displayName} (@${u.name})` : u.name;
    }
    if (need.length) await set({ names: nameCache });
  } catch (e) { /* on affichera l'id */ }
  return nameCache;
}
const nameOf = (id) => (nameCache && nameCache[id]) || String(id);

async function getFriends(uid) {
  const d = await api(`https://friends.roblox.com/v1/users/${uid}/friends`);
  const m = {};
  for (const u of d.data || []) m[u.id] = u.name || "";
  return m;
}
async function getList(uid, kind) {
  const rows = await paged(`https://friends.roblox.com/v1/users/${uid}/${kind}?limit=100&sortOrder=Desc`);
  const m = {};
  for (const u of rows) m[u.id] = u.name || "";
  return m;
}
async function getBadges(uid) {
  const d = await api(`https://badges.roblox.com/v1/users/${uid}/badges?limit=100&sortOrder=Desc`);
  const m = {};
  for (const b of d.data || []) m[b.id] = b.name;
  return m;
}

async function checkList(S, uid, key, fetcher, evAdd, evRemove, now) {
  const snap = (S.snap[uid] = S.snap[uid] || { last: {} });
  snap.last = snap.last || {};
  const iv = (FAST[key] || INTERVALS[key] || 5) * 60000;
  if (snap.last[key] && now - snap.last[key] < iv - 15000) return;
  const was = snap.hidden && snap.hidden[key];
  let fresh = null;
  if (!was || now - was.tried >= HIDDEN_RETRY) {
    try { fresh = await fetcher(uid); }
    catch (e) { if (e.status !== 403 || !COUNT_EVENT[key]) throw e; }
  }
  if (fresh === null) return checkHidden(S, snap, uid, key, was, now);
  if (was) { // liste de nouveau visible : nouveau point de départ (les changements entre-temps ont été comptés)
    delete snap.hidden[key];
    delete snap[key];
    snapChanged = true;
  }
  if (snap[key]) {
    const { added, removed } = diff(snap[key], fresh);
    if (added.length || removed.length) snapChanged = true;
    // Sécurité : liste soudain vide ou gros changement = probablement une erreur/limite, on ignore
    const old = Object.keys(snap[key]).length;
    if (!(old > 5 && Object.keys(fresh).length === 0)) {
      if (key !== "badges") await resolveNames([...added, ...removed].map((x) => x[0]));
      const nm = (id, n) => (key === "badges" ? n : nameOf(id));
      const when = snap.when && snap.when[key]; // heures notées par le serveur pendant que le PC était éteint
      const got = key === "badges" && added.length ? await awardedDates(uid, added.map((x) => x[0])) : {};
      for (const [id, name] of added) {
        const t = got[id];
        // badge ancien qui réapparaît dans la liste (un autre a été supprimé) : ce n'est pas une nouveauté
        if (t && snap.last[key] && t < snap.last[key] - 86400000) continue;
        pushEvent(S, uid, evAdd, { id, name: nm(id, name) }, t || (when && when.up.shift()) || now);
      }
      for (const [id, name] of removed) if (evRemove) pushEvent(S, uid, evRemove, { id, name: nm(id, name) }, (when && when.down.shift()) || now);
      if (when) {
        // le nombre a bougé sans qu'aucun nom l'explique (retiré puis rajouté...) : ligne sans nom, à l'heure vue par le serveur
        for (const [times, sign] of [[when.up, 1], [when.down, -1]]) {
          for (const t of new Set(times)) pushEvent(S, uid, COUNT_EVENT[key], { n: sign * times.filter((x) => x === t).length }, t);
        }
        delete snap.when[key];
        snapChanged = true;
      }
    }
  }
  if (!snap[key]) snapChanged = true;
  snap[key] = fresh;
  snap.last[key] = now;
}
let snapChanged = false;

// Liste refusée pour ce joueur seulement (403 : il la cache, ou t'a bloqué) : ce n'est pas une panne. On suit
// alors son nombre, que Roblox donne quand même, et on redemande la liste une fois par heure.
const HIDDEN_RETRY = 60 * 60000;
async function checkHidden(S, snap, uid, key, was, now) {
  const kind = key === "following" ? "followings" : key;
  const { count } = await api(`https://friends.roblox.com/v1/users/${uid}/${kind}/count`);
  const retried = !was || now - was.tried >= HIDDEN_RETRY;
  const when = snap.when && snap.when[key]; // changements notés par le serveur pendant que le PC était éteint
  if (when) {
    for (const [times, sign] of [[when.up, 1], [when.down, -1]]) {
      for (const t of new Set(times)) pushEvent(S, uid, COUNT_EVENT[key], { n: sign * times.filter((x) => x === t).length, hidden: true }, t);
    }
    delete snap.when[key];
  } else if (was && was.count !== count) pushEvent(S, uid, COUNT_EVENT[key], { n: count - was.count, hidden: true }, now);
  if (retried || when || was.count !== count) snapChanged = true;
  snap.hidden = Object.assign({}, snap.hidden, { [key]: { count, tried: retried ? now : was.tried } });
  snap.last[key] = now;
}

// Roblox donne la date d'obtention d'un badge : il tombe ainsi dans la bonne session de jeu
async function awardedDates(uid, ids) {
  const out = {};
  try {
    const d = await api(`https://badges.roblox.com/v1/users/${uid}/badges/awarded-dates?badgeIds=${ids.slice(0, 100).join(",")}`);
    for (const x of d.data || []) { const t = Date.parse(x.awardedDate); if (t && t <= Date.now()) out[x.badgeId] = t; }
  } catch (e) { /* on gardera l'heure du relevé */ }
  return out;
}

// Pseudo affiché (et @pseudo) : 100 personnes par demande, toutes les 5 minutes
async function nameTick(S, sched, now) {
  const ids = Object.keys(S.tracked).filter((u) => {
    const last = Math.max((S.snap[u] && S.snap[u].last && S.snap[u].last.name) || 0, (sched[u] && sched[u].name) || 0);
    return S.tracked[u].features.name && now - last >= 5 * 60000 - 15000;
  });
  for (let i = 0; i < ids.length && !(cool["users.roblox.com"] > Date.now()); i += 100) {
    const d = await api("https://users.roblox.com/v1/users", { method: "POST", body: JSON.stringify({ userIds: ids.slice(i, i + 100).map(Number), excludeBannedUsers: false }) });
    for (const u of d.data || []) {
      const uid = String(u.id);
      if (!S.tracked[uid] || !u.name) continue;
      noteName(S, uid, u.displayName || u.name, u.name, now);
      (sched[uid] = sched[uid] || {}).name = now;
    }
  }
}
function noteName(S, uid, display, name, now) {
  const snap = (S.snap[uid] = S.snap[uid] || { last: {} });
  snap.last = snap.last || {};
  const was = snap.name;
  if (was && (was.display !== display || was.name !== name)) {
    pushEvent(S, uid, "name_change", { old: was.display, new: display, oldName: was.name, newName: name }, now);
    if (S.tracked[uid]) { S.tracked[uid].name = display; S.renamed = true; }
  }
  if (!was || was.display !== display || was.name !== name) snapChanged = true;
  snap.name = { display, name };
  snap.last.name = now;
  noteAlias(S, uid, display, name, now);
}
// chaque nom vu est gardé : on retrouve la personne même après plusieurs changements
function noteAlias(S, uid, display, name, now) {
  if (!S.aliases) return;
  const list = S.aliases[uid] || (S.aliases[uid] = []);
  const last = list[list.length - 1];
  if (last && last.display === display && last.name === name) {
    if (now - last.last > 6 * 3600000) { last.last = now; S.aliasChanged = true; }
    return;
  }
  list.push({ display, name, first: now, last: now });
  if (list.length > 60) list.shift();
  S.aliasChanged = true;
}

// la bio n'est plus dans users/v1/users/{id} : Roblox la donne avec le reste du profil (null = pas de réponse)
async function bioOf(uid) {
  const d = await api("https://apis.roblox.com/profile-platform-api/v1/profiles/get", { method: "POST", body: JSON.stringify({ profileId: String(uid), profileType: "User", components: [{ component: "About" }], includeComponentOrdering: false }) });
  const about = d && d.components && d.components.About;
  return about ? String(about.description || "") : null;
}

// Bio : un événement à chaque modification de la description du profil
async function checkBio(S, uid, now) {
  const snap = (S.snap[uid] = S.snap[uid] || { last: {} });
  snap.last = snap.last || {};
  if (snap.last.bio && now - snap.last.bio < 45000) return; // à chaque relevé (1 min)
  const [d, bio] = await Promise.all([api(`https://users.roblox.com/v1/users/${uid}`), bioOf(uid)]);
  if (bio !== null) noteBio(S, uid, bio, now);
  if (d.name && S.tracked[uid] && S.tracked[uid].features.name) noteName(S, uid, d.displayName || d.name, d.name, now);
}
function noteBio(S, uid, text, now) {
  const snap = (S.snap[uid] = S.snap[uid] || { last: {} });
  snap.last = snap.last || {};
  if (typeof snap.bio === "string" && snap.bio !== text) pushEvent(S, uid, "bio_change", { old: snap.bio.slice(0, 600), new: text.slice(0, 600) }, now);
  if (snap.bio !== text) snapChanged = true;
  snap.bio = text;
  snap.last.bio = now;
}

// Skin : un événement à chaque changement d'objets ou de corps + liste des objets portés récemment
async function checkAvatar(S, uid, now) {
  const snap = (S.snap[uid] = S.snap[uid] || { last: {} });
  snap.last = snap.last || {};
  if (snap.last.avatar && now - snap.last.avatar < 2 * 60000 - 15000) return;
  const a = await api(`https://avatar.roblox.com/v1/users/${uid}/avatar`);
  if (!a || !Array.isArray(a.assets)) return;
  const items = {};
  for (const x of a.assets) items[x.id] = x.name || "";
  noteAvatar(S, uid, items, JSON.stringify([a.bodyColors, a.playerAvatarType, a.scales]), now);
}
// Skins surveillés en groupe : une image par personne, 100 par demande. L'image change = relevé détaillé tout de suite.
// Renvoie les profils surveillés ; les autres (image pas prête, Roblox refuse) gardent le relevé détaillé fréquent.
async function lookTick(S, sched) {
  const seen = new Set();
  const ids = Object.keys(S.tracked).filter((u) => S.tracked[u].features.avatar);
  for (let i = 0; i < ids.length && !(cool["thumbnails.roblox.com"] > Date.now()); i += 100) {
    const d = await api(`https://thumbnails.roblox.com/v1/users/avatar?userIds=${ids.slice(i, i + 100).join(",")}&size=150x150&format=Png`);
    for (const x of d.data || []) {
      const uid = String(x.targetId);
      if (!S.tracked[uid] || x.state !== "Completed" || !x.imageUrl) continue;
      seen.add(uid);
      const snap = (S.snap[uid] = S.snap[uid] || { last: {} });
      if (snap.look === x.imageUrl) continue;
      if (snap.look) { // a changé : passe devant tout le monde
        if (snap.last) delete snap.last.avatar;
        if (sched[uid]) delete sched[uid].avatar;
      }
      snap.look = x.imageUrl;
      snapChanged = true;
    }
  }
  return seen;
}
function noteAvatar(S, uid, items, body, now) {
  const snap = (S.snap[uid] = S.snap[uid] || { last: {} });
  snap.last = snap.last || {};
  let worn = snap.worn || [];
  const wear = (id, name) => { worn = [{ id: String(id), name, t: now }].concat(worn.filter((w) => w.id !== String(id))); };
  if (snap.avatar) {
    const { added, removed } = diff(snap.avatar.items, items);
    // liste soudain vide = probablement une erreur de Roblox : on ne conclut rien
    if (!Object.keys(items).length && removed.length > 2) return;
    const bodyChanged = snap.avatar.body !== body;
    const list = (l) => l.slice(0, 60).map(([id, name]) => ({ id: String(id), name }));
    if (added.length || removed.length || bodyChanged) pushEvent(S, uid, "avatar_change", Object.assign({ added: list(added), removed: list(removed), body: bodyChanged }, bodyChanged ? { bodyWas: snap.avatar.body } : null), now);
    for (const [id, name] of added) wear(id, name);
  } else for (const id in items) wear(id, items[id]);
  const next = { items, body };
  if (JSON.stringify(snap.avatar) !== JSON.stringify(next)) snapChanged = true;
  snap.avatar = next;
  snap.worn = worn.slice(0, 60);
  snap.last.avatar = now;
}

// ---------- présence ----------
async function fetchPresence(ids) {
  const out = {};
  ids = ids.map(Number);
  const chunks = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const res = await Promise.all(chunks.map((c) => api("https://presence.roblox.com/v1/presence/users", { method: "POST", body: JSON.stringify({ userIds: c }) })));
  for (const d of res) for (const p of d.userPresences || []) out[p.userId] = p;
  return out;
}

// ---------- page « Demandes d'amis » en cartes ----------
// Toutes les demandes reçues (une seule lecture, gardée 45 s) : id, date d'envoi, origine, jeu d'origine, amis en commun (pseudos).
let reqFirst = null;
async function loadRequests(me, firstOnly) {
  if (reqCache && reqCache.id === me.id && Date.now() - reqCache.t < 120000 && reqCache.list) return reqCache;
  if (firstOnly && reqFirst && reqFirst.id === me.id && Date.now() - reqFirst.t < 120000) return reqFirst;
  const map = {}, list = [];
  let cursor = "";
  for (let i = 0; i < (firstOnly ? 1 : 8); i++) {
    const d = await api(`https://friends.roblox.com/v1/my/friends/requests?limit=100&sortOrder=Desc${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`);
    for (const x of d.data || []) {
      const f = x.friendRequest || {};
      const e = { id: x.id, t: Date.parse(f.sentAt) || 0, kind: f.originSourceType || "", uni: f.sourceUniverseId || null, mut: (x.mutualFriendsList || []).slice(0, 30) };
      map[x.id] = { t: e.t, kind: e.kind, game: e.uni };
      list.push(e);
    }
    cursor = d.nextPageCursor;
    if (!cursor) break;
  }
  if (firstOnly) return (reqFirst = { id: me.id, t: Date.now(), map, list });
  return (reqCache = { id: me.id, t: Date.now(), map, list });
}
const peopleCache = new Map();
const homeCache = new Map(), profFastCache = new Map(), profMoreCache = new Map(), profExtraCache = new Map();
const reqProf = new Map(), reqGame = new Map(), headCache = new Map(), nameIdCache = new Map();
// pseudo, nom affiché, coche bleue : 200 par demande, en parallèle. Un compte absent de la réponse est supprimé.
async function profilesFor(ids) {
  const need = ids.filter((id) => !reqProf.has(id));
  const failed = new Set();
  const chunks = [];
  for (let i = 0; i < need.length; i += 200) chunks.push(need.slice(i, i + 200));
  await Promise.all(chunks.map(async (c) => {
    try {
      const d = await api("https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles", { method: "POST", body: JSON.stringify({ userIds: c, fields: ["names.username", "names.combinedName", "isVerified"] }) });
      const got = new Set();
      for (const p of d.profileDetails || []) { got.add(p.userId); reqProf.set(p.userId, { n: (p.names && p.names.username) || "", d: (p.names && p.names.combinedName) || "", v: !!p.isVerified }); }
      for (const id of c) if (!got.has(id)) reqProf.set(id, null);
    } catch (e) { for (const id of c) failed.add(id); }
  }));
  return { failed };
}
// nom et icône des jeux d'origine : 50 par demande
async function gamesFor(unis) {
  const need = unis.filter((u) => !reqGame.has(u));
  const chunks = [];
  for (let i = 0; i < need.length; i += 50) chunks.push(need.slice(i, i + 50));
  await Promise.all(chunks.map(async (c) => {
    const [g, ic] = await Promise.all([
      api(`https://games.roblox.com/v1/games?universeIds=${c.join(",")}`).catch(() => null),
      api(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${c.join(",")}&size=50x50&format=Png&isCircular=false`).catch(() => null),
    ]);
    if (!g) return; // on réessaiera à la prochaine lecture
    const icons = {};
    for (const x of (ic && ic.data) || []) if (x.state === "Completed" && x.imageUrl) icons[x.targetId] = x.imageUrl;
    for (const x of g.data || []) reqGame.set(x.id, { n: x.name, i: icons[x.id] || "" });
    for (const u of c) if (!reqGame.has(u)) reqGame.set(u, { n: "", i: "" });
  }));
  const out = {};
  for (const u of unis) if (reqGame.get(u)) out[u] = reqGame.get(u);
  return out;
}
async function headsFor(ids, size, circ) {
  const key = (id) => size + (circ ? "c" : "") + id;
  const need = ids.filter((id) => !headCache.has(key(id)));
  const chunks = [];
  for (let i = 0; i < need.length; i += 100) chunks.push(need.slice(i, i + 100));
  await Promise.all(chunks.map(async (c) => {
    try {
      const d = await api(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${c.join(",")}&size=${size}&format=Png&isCircular=${circ ? "true" : "false"}`);
      const got = new Set();
      for (const x of d.data || []) { got.add(x.targetId); headCache.set(key(x.targetId), x.state === "Completed" ? x.imageUrl || "" : ""); }
      for (const id of c) if (!got.has(id)) headCache.set(key(id), "");
    } catch (e) { /* pas de miniature : on réessaiera */ }
  }));
  const out = {};
  for (const id of ids) if (headCache.has(key(id))) out[id] = headCache.get(key(id));
  return out;
}
// date d'inscription : une demande par compte (jamais refaite, gardée dans le stockage) ; on s'arrête si Roblox ralentit
let ucreated = null;
async function createdFor(ids) {
  if (!ucreated) ucreated = (await chrome.storage.local.get("ucreated")).ucreated || {};
  const need = ids.filter((id) => !ucreated[id]);
  let i = 0, fails = 0, dirty = false;
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (i < need.length && fails < 3) {
      const id = need[i++];
      try {
        const d = await api(`https://users.roblox.com/v1/users/${id}`);
        ucreated[id] = d && d.created ? String(d.created).slice(0, 10) : "0";
        dirty = true;
      } catch (e) {
        if (e.status === 404) { ucreated[id] = "0"; dirty = true; } else fails++;
      }
    }
  }));
  if (dirty) {
    const keys = Object.keys(ucreated);
    if (keys.length > 6000) for (const k of keys.slice(0, keys.length - 6000)) delete ucreated[k];
    try { await chrome.storage.local.set({ ucreated }); } catch (e) {}
  }
  const out = {};
  for (const id of ids) if (ucreated[id] && ucreated[id] !== "0") out[id] = ucreated[id];
  return out;
}
// photos des amis en commun (on ne connaît que leurs pseudos)
async function mutualAvatars(names) {
  names = [...new Set(names)].slice(0, 200);
  const need = names.filter((n) => !nameIdCache.has(n.toLowerCase()));
  if (need.length) {
    try {
      const d = await api("https://users.roblox.com/v1/usernames/users", { method: "POST", body: JSON.stringify({ usernames: need, excludeBannedUsers: false }) });
      for (const x of d.data || []) nameIdCache.set(String(x.requestedUsername || x.name).toLowerCase(), x.id);
      for (const n of need) if (!nameIdCache.has(n.toLowerCase())) nameIdCache.set(n.toLowerCase(), 0);
    } catch (e) { return {}; }
  }
  const ids = names.map((n) => nameIdCache.get(n.toLowerCase())).filter(Boolean);
  const heads = await headsFor(ids, "48x48", true);
  const out = {};
  for (const n of names) { const id = nameIdCache.get(n.toLowerCase()); if (id && heads[id]) out[n] = heads[id]; }
  return out;
}

// Cherche le serveur dans la liste publique. Trouvé = public, avec son remplissage. Introuvable = on ne conclut rien
// (privé, réservé ou pas encore listé : rien ne permet de trancher). Roblox ne publie pas la longueur de la file d'attente.
async function findServer(rootPlaceId, gameId) {
  let cursor = "";
  for (let i = 0; i < 10; i++) {
    const d = await api(`https://games.roblox.com/v1/games/${rootPlaceId}/servers/Public?limit=100${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`);
    const s = (d.data || []).find((x) => x.id === gameId);
    if (s) return { players: `${s.playing}/${s.maxPlayers}`, kind: "public", full: s.playing >= s.maxPlayers };
    cursor = d.nextPageCursor;
    if (!cursor) break;
  }
  return { players: null, kind: null, full: false };
}

// ---------- file d'attente d'un serveur plein ----------
// Roblox ne donne la place dans la file qu'à son application : la demande « rejoindre ce serveur » est faite en
// se présentant comme elle (même méthode que RoSeal ou RoPlus). La réponse dit « en file, position N » ; on
// n'ouvre rien et on ne lance pas le jeu. Seulement pour des serveurs déjà pleins.
const JOIN_URL = "https://gamejoin.roblox.com/v1/join-game-instance";
let queueRule = null;
function asRobloxApp() {
  if (!queueRule) {
    queueRule = chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [1],
      addRules: [{
        id: 1, priority: 1,
        action: { type: "modifyHeaders", requestHeaders: [
          { header: "user-agent", operation: "set", value: "Roblox/WinInet" },
          { header: "origin", operation: "set", value: "https://www.roblox.com" },
          { header: "referer", operation: "set", value: "https://www.roblox.com/" },
        ] },
        // seulement les demandes de cette extension, jamais celles des pages
        condition: { urlFilter: "||gamejoin.roblox.com/v1/join-game-instance", resourceTypes: ["xmlhttprequest"], initiatorDomains: [chrome.runtime.id], tabIds: [chrome.tabs.TAB_ID_NONE] },
      }],
    }).catch((e) => { queueRule = null; throw e; });
  }
  return queueRule;
}
// { queue: nombre ou null, free: il reste de la place, why: pourquoi on ne sait pas }
async function askQueue(placeId, gameId) {
  try {
    await asRobloxApp();
    for (let i = 0; i < 4; i++) {
      const d = await api(JOIN_URL, { method: "POST", body: JSON.stringify({ placeId, gameId, gameJoinAttemptId: crypto.randomUUID(), joinOrigin: "publicServerListJoin" }) });
      if (d.queuePosition > 0) return { queue: d.queuePosition };
      if (d.status === 2) return { queue: null, free: true };
      if (d.status === 23) return { queue: null, banned: true }; // le créateur du jeu a banni ce compte
      if (d.status !== 0 && d.status !== 1) return { queue: null, why: "code " + d.status + (d.message ? " : " + String(d.message).slice(0, 120) : "") };
      await new Promise((r) => setTimeout(r, 1200));
    }
    return { queue: null, why: "pas de réponse définitive" };
  } catch (e) {
    return { queue: null, why: e.status ? "HTTP " + e.status : String((e && e.message) || e).slice(0, 120) };
  }
}
// une demande à la fois, réponse gardée 20 s
const queueSeen = new Map();
let queueTurn = Promise.resolve();
function queueOf(placeId, gameId) {
  const hit = queueSeen.get(gameId);
  if (hit && Date.now() - hit.t < 20000) return hit.p;
  const p = queueTurn.then(() => askQueue(placeId, gameId));
  queueTurn = p.catch(() => {});
  queueSeen.set(gameId, { t: Date.now(), p });
  if (queueSeen.size > 80) queueSeen.delete(queueSeen.keys().next().value);
  return p;
}

// Qui est dans le même serveur que les joueurs suivis ? Une seule demande groupée pour tous ceux qui jouent ;
// s'il y a trop d'amis à regarder d'un coup, chacun passe à son tour (les moins récemment regardés d'abord).
const FRIEND_LOOK = 1000; // amis regardés au maximum par relevé (10 demandes)
async function lookAround(S, ids, pp) {
  const playing = [];
  for (const uid of ids) {
    const p = pp[uid];
    if (!p || p.userPresenceType !== 2 || !p.gameId) continue;
    const sess = S.pres[uid] && S.pres[uid].session;
    const same = sess && !(sess.gameId && sess.gameId !== p.gameId);
    playing.push({ uid, sess: same ? sess : null, looked: (same && sess.looked) || 0 });
  }
  playing.sort((a, b) => a.looked - b.looked);
  const wanted = new Set(), out = {};
  for (const x of playing) {
    if (wanted.size >= FRIEND_LOOK) break;
    let map = (x.sess && x.sess.friendMap) || (S.snap[x.uid] && S.snap[x.uid].friends);
    if (!map) { try { map = await friendsOf(Number(x.uid)); } catch (e) { continue; } }
    const friends = Object.keys(map).filter((id) => String(id) !== String(x.uid));
    for (const id of friends) wanted.add(Number(id));
    out[x.uid] = { map, friends };
  }
  let near = {};
  try { if (wanted.size) near = await fetchPresence([...wanted]); } catch (e) { return {}; } // erreur : on ne conclut rien
  for (const uid in out) {
    const here = {};
    for (const id of out[uid].friends) {
      const p = near[id];
      if (p && p.userPresenceType === 2 && p.gameId === pp[uid].gameId) here[id] = "";
    }
    await resolveNames(Object.keys(here));
    for (const id in here) here[id] = nameOf(id);
    out[uid].here = here;
  }
  return out;
}

const dayOf = (t) => (t ? new Date(t).toLocaleDateString("sv") : today());
function addMinutes(S, uid, type, name, mins, at, est) {
  const st = (S.stats[uid] = S.stats[uid] || { days: {} });
  const d = (st.days[dayOf(at)] = st.days[dayOf(at)] || { online: 0, game: 0, studio: 0, games: {} });
  if (type >= 1 && type <= 3) { // heures habituelles de connexion
    const h = (at ? new Date(at) : new Date()).getHours();
    d.hours = d.hours || {};
    d.hours[h] = (d.hours[h] || 0) + mins;
  }
  // « estimé » : reconstitué d'après le serveur (statut seul), pas vu par ce PC
  if (est && type >= 1 && type <= 3) d.est = (d.est || 0) + mins;
  if (type === 1) d.online += mins;
  else if (type === 2) {
    d.game += mins;
    const n = name || "Jeu inconnu";
    d.games[n] = (d.games[n] || 0) + mins;
  } else if (type === 3) d.studio += mins;
}
// jeux : nombre de sessions par jour + dernière fois joué (pour la carte « Temps de jeu »)
function noteGame(S, uid, name, placeId, now, newSession) {
  const st = (S.stats[uid] = S.stats[uid] || { days: {} });
  st.info = st.info || {};
  st.info[name] = { placeId: placeId || (st.info[name] && st.info[name].placeId) || null, last: now };
  if (!newSession) return;
  const d = (st.days[dayOf(now)] = st.days[dayOf(now)] || { online: 0, game: 0, studio: 0, games: {} });
  d.sess = d.sess || {};
  d.sess[name] = (d.sess[name] || 0) + 1;
}

async function presenceTick(S, now) {
  const ids = Object.keys(S.tracked).filter((u) => S.tracked[u].features.presence);
  if (!ids.length) return;
  // ce qu'on voit dépend du compte connecté : après un changement de compte, on repart d'une base neuve
  let switched = false;
  try {
    const me = await getMe();
    const id = me ? me.id : 0;
    const was = (await get("viewer")).viewer;
    switched = was !== undefined && was !== id;
    if (was !== id) await set({ viewer: id });
  } catch (e) { /* identité inconnue pour ce relevé : on ne conclut rien */ }
  const pp = await fetchPresence(ids);
  const around = await lookAround(S, ids, pp);
  let searches = 0; // listes de serveurs parcourues pendant ce relevé
  for (const uid of ids) {
    const p = pp[uid];
    if (!p) continue;
    const type = p.userPresenceType; // 0 hors ligne, 1 en ligne, 2 en jeu, 3 Studio
    const prev = S.pres[uid];
    const gap = !!prev && now - prev.ts > GAP; // rien vu depuis un moment : on ne suppose rien sur ce temps-là
    const name = type === 2 ? p.lastLocation || "Jeu masqué" : "";
    // réparti heure par heure : une partie à cheval sur minuit compte sur les deux jours
    if (prev && !gap && !switched) countTime(S, uid, prev, prev.ts, now);

    let sess = prev && prev.session ? prev.session : null;
    // après une coupure, la partie s'arrête au dernier moment où on l'a vue
    if (sess && gap) { endSession(S, sess, prev.ts); sess = null; }
    if (sess && switched && !(type === 2 && p.gameId && p.gameId === sess.gameId)) { endSession(S, sess, prev.ts); sess = null; }

    // fin de session si on quitte le jeu ou change de serveur
    if (sess && (type !== 2 || (p.gameId && sess.gameId && p.gameId !== sess.gameId) || (p.placeId !== sess.placeId && !p.gameId))) {
      endSession(S, sess, now);
      if (type !== 2) pushEvent(S, uid, type === 0 ? "offline_game" : "left_game", { name: sess.name, placeId: sess.placeId, dur: Math.round((now - sess.start) / 60000) }, now);
      sess = null;
    }

    // changement de statut en ligne / hors ligne
    const pt = prev ? prev.type : null;
    if (prev && pt !== type && !switched) {
      if (pt === 0 && type >= 1) pushEvent(S, uid, "online", {}, now);
      else if (pt !== 0 && type === 0 && !(prev.session && !gap)) pushEvent(S, uid, "offline", {}, now);
      if (type === 3) pushEvent(S, uid, "studio", {}, now);
    }

    if (type === 2) noteGame(S, uid, name, p.placeId, now, !sess);
    // début de session de jeu
    if (type === 2 && !sess) {
      const look = around[uid];
      let players = null, server = null, full = false;
      try { if (p.gameId && searches < 3) { searches++; const f = await findServer(p.rootPlaceId || p.placeId, p.gameId); players = f.players; server = f.kind; full = f.full; } } catch (e) {}
      const ev = pushEvent(S, uid, "game", { name, placeId: p.placeId, with: look ? Object.assign({}, look.here) : {}, hidden: !p.gameId, players, server, full, dur: 0 }, now);
      // here = null : serveur pas encore regardé (personne ne sera annoncé « a rejoint » au premier regard)
      sess = { start: now, name, placeId: p.placeId, gameId: p.gameId || null, eventId: ev.id, friendMap: look ? look.map : null, here: look ? look.here : p.gameId ? null : {}, looked: look ? now : 0 };
    } else if (type === 2 && sess) {
      // à chaque relevé : durée + qui est dans le serveur. Un ami qui arrive = « X a rejoint », qui part = « X a quitté ».
      const ev = S.events.find((e) => e.id === sess.eventId);
      if (ev) ev.data.dur = Math.round((now - sess.start) / 60000);
      const look = around[uid]; // absent : pas son tour, ou erreur réseau (personne n'est marqué « parti »)
      if (look) {
        const before = switched ? null : sess.here;
        if (before) {
          for (const id in look.here) if (!(id in before)) pushEvent(S, uid, "friend_join", { id, name: look.here[id], game: sess.name, placeId: sess.placeId }, now);
          for (const id in before) if (!(id in look.here)) pushEvent(S, uid, "friend_leave", { id, name: before[id], game: sess.name, placeId: sess.placeId }, now);
        }
        sess.here = look.here;
        sess.friendMap = look.map;
        sess.looked = now;
        if (ev) {
          ev.data.with = Object.assign({}, ev.data.with, look.here);
          ev.data.hidden = false;
        }
      }
    }

    S.pres[uid] = { type, name, placeId: p.placeId || null, gameId: p.gameId || null, ts: now, session: sess, lastOnline: type > 0 ? now : (prev && prev.lastOnline) || null };
  }
}

// ---------- serveur « PC éteint » (facultatif : dossier Roblox-Suivi-serveur) ----------
const GAP = 3 * 60000; // plus long entre deux relevés : Chrome ou le PC était éteint
const UNKNOWN_GAME = "Jeu non identifié";
const SERVER_FLAGS = ["presence", "bio", "name", "avatar", "friends", "following", "followers"];
const randomHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
async function askServer(s, path, opts = {}) {
  // fetch simple : jamais de cookie ni de jeton Roblox vers le serveur. Le secret identifie cette installation seule.
  const r = await fetch(s.url + path, Object.assign({ headers: { authorization: "Bearer " + s.secret, "content-type": "application/json" }, signal: AbortSignal.timeout(8000) }, opts));
  const d = await r.json().catch(() => ({}));
  if (!d.v && (r.ok || r.status === 401 || r.status === 404)) throw new Error(L("Le serveur n'est pas à jour : colle le nouveau worker.js dans Cloudflare", "The server is out of date: paste the new worker.js into Cloudflare"));
  if (!r.ok) {
    const e = new Error(d.error || "HTTP " + r.status);
    e.unknown = !!d.unknown;
    throw e;
  }
  return d;
}
const register = (s) => askServer(s, "/v2/register", { method: "POST", body: JSON.stringify({ invite: s.invite || "" }) }).then(() => { s.registered = true; });
// catégorie cochée → sa date de début chez moi (le serveur ne peut que l'avancer, jamais la reculer)
const serverList = (tracked) => {
  const users = {};
  for (const uid in tracked) {
    const f = tracked[uid].features, from = tracked[uid].from || {};
    const mine = Object.fromEntries(SERVER_FLAGS.filter((k) => f[k]).map((k) => [k, from[k] || 1]));
    if (Object.keys(mine).length) users[uid] = mine;
  }
  return users;
};
async function pushList(s, tracked) {
  const users = serverList(tracked), sig = JSON.stringify(users);
  if (s.sent === sig) return;
  await askServer(s, "/v2/list", { method: "PUT", body: JSON.stringify({ users }) });
  s.sent = sig;
  s.pushed = Date.now();
}
async function serverSync(S, now) {
  const s = Object.assign({}, (await get("server")).server);
  if (!s.url) return;
  if (!s.secret) { // réglage d'avant la 1.0 : la clé partagée devient le code d'invitation de cette installation
    if (!s.key) return;
    Object.assign(s, { secret: randomHex(32), secretFor: s.url, invite: s.key, registered: false, sent: undefined });
    delete s.key;
  }
  let gaps = ((await get("gaps")).gaps || []).filter((g) => now - g.to < 14 * 86400000);
  const last = S.status && S.status.lastTick;
  if (last && now - last > GAP) {
    // on note où en était chacun au moment de la coupure, même si la réponse du serveur arrive plus tard
    const pres = {};
    for (const uid in S.tracked) {
      const p = S.pres[uid];
      if (S.tracked[uid].features.presence && p) pres[uid] = Object.assign({}, p, { session: p.session ? { eventId: p.session.eventId, start: p.session.start } : null });
    }
    gaps.push({ from: last, to: now, pres });
  }
  gaps = gaps.slice(-10);
  try {
    // toutes les 6 h on redonne la liste : le serveur nous sait toujours là, et on sait s'il nous a oubliés
    if (s.pushed && now - s.pushed > 6 * 3600000) s.sent = undefined;
    if (!s.registered) { await register(s); s.sent = undefined; }
    await pushList(s, S.tracked);
    while (gaps.length) {
      const d = await askServer(s, `/v2/log?from=${gaps[0].from}&to=${gaps[0].to}`);
      replay(S, d, gaps.shift(), now);
      s.remote = d.error || "";
      s.skipped = d.skipped || 0;
    }
    s.lastOk = now;
    s.error = "";
  } catch (e) { s.error = e.message; if (e.unknown) s.registered = false; } // les périodes restantes seront redemandées
  await set({ server: s, gaps });
}
// L'extension a relevé avant que le serveur réponde : la même nouveauté existe déjà, on lui donne l'heure du serveur
function redate(S, uid, gap, match, t) {
  const ev = S.events.find((x) => x.uid === uid && x.t >= gap.to && x.t <= gap.to + 15 * 60000 && !x.merged && match(x));
  if (!ev) return false;
  ev.t = t;
  ev.merged = true;
  return true;
}
// rejoue, avec leurs vraies heures, les changements notés par le serveur pendant une coupure
function replay(S, d, gap, now) {
  const entries = [];
  for (const row of d.rows || []) for (const e of row.entries) entries.push(Object.assign({ t: row.t }, e));
  const sched = mem.sched || {};
  for (const uid in S.tracked) {
    const f = S.tracked[uid].features, from = S.tracked[uid].from || {};
    const after = (key) => (e) => e.t > (from[key] || 0); // historique effacé ou catégorie recochée depuis : on ignore
    const mine = entries.filter((e) => e.uid === uid);
    const already = (key) => !!sched[uid] && sched[uid][key] >= gap.to; // l'extension a déjà relevé depuis (dès le rallumage compris)
    const bios = f.bio ? mine.filter((e) => e.type === "bio").filter(after("bio")) : [];
    if (!already("bio")) for (const e of bios) noteBio(S, uid, e.data.new, e.t);
    else if (bios.length) { const e = bios[bios.length - 1]; redate(S, uid, gap, (x) => x.type === "bio_change" && x.data.new === e.data.new.slice(0, 600), e.t); }
    const names = f.name ? mine.filter((e) => e.type === "name").filter(after("name")) : [];
    if (!already("name")) for (const e of names) noteName(S, uid, e.data.display, e.data.name, e.t);
    else if (names.length) { const e = names[names.length - 1]; redate(S, uid, gap, (x) => x.type === "name_change" && x.data.new === e.data.display, e.t); }
    const looks = f.avatar ? mine.filter((e) => e.type === "avatar").filter(after("avatar")) : [];
    if (!already("avatar")) for (const e of looks) noteAvatar(S, uid, e.data.items, e.data.body, e.t);
    else if (looks.length) redate(S, uid, gap, (x) => x.type === "avatar_change", looks[looks.length - 1].t);
    for (const key of ["friends", "following", "followers"]) {
      const snap = S.snap[uid];
      if (!f[key] || !snap || !snap[key]) continue;
      const ev = COUNT_EVENT[key].replace("_count", "");
      const checked = already(key);
      // changements déjà vus avant la coupure : le serveur peut les remarquer un peu après nous
      const known = S.events.filter((x) => x.uid === uid && x.t <= gap.from + 60000 && (x.type === ev + "_add" || x.type === ev + "_remove"));
      const up = [], down = [];
      for (const e of mine) {
        if (e.type !== "count" || e.data.key !== key || !after(key)(e)) continue;
        const n = e.data.count - e.data.was;
        const kind = ev + (n > 0 ? "_add" : "_remove");
        for (let i = 0; i < Math.min(Math.abs(n), 50); i++) {
          const j = known.findIndex((x) => x.type === kind && x.t > e.t - (INTERVALS[key] + 1) * 60000);
          if (j >= 0) known.splice(j, 1);
          else if (!(checked && redate(S, uid, gap, (x) => x.type === kind, e.t))) (n > 0 ? up : down).push(e.t);
        }
      }
      if (!up.length && !down.length) continue;
      if (checked) { // déjà relevé et aucun nom pour l'expliquer : lignes sans nom
        for (const [times, sign] of [[up, 1], [down, -1]]) for (const t of new Set(times)) pushEvent(S, uid, COUNT_EVENT[key], { n: sign * times.filter((x) => x === t).length }, t);
        continue;
      }
      const old = (snap.when && snap.when[key]) || { up: [], down: [] }; // coupure précédente pas encore relevée
      snap.when = Object.assign({}, snap.when, { [key]: { up: old.up.concat(up), down: old.down.concat(down) } });
      if (snap.last) delete snap.last[key]; // à relever tout de suite
      if (sched[uid]) delete sched[uid][key];
      snapChanged = true;
    }
    if (f.presence) replayPresence(S, uid, entries.filter((e) => e.type === "down" || (e.uid === uid && e.type === "pres")), d, gap, now);
  }
  S.events.sort((a, b) => a.t - b.t);
}
// Le serveur ne voit que le statut : le temps en jeu devient un créneau « jeu non identifié », marqué estimé.
// On ne prolonge jamais le dernier jeu vu par le PC.
function replayPresence(S, uid, entries, d, gap, now) {
  const server = d.since && d.since[uid] && d.since[uid].presence;
  if (server === undefined) return; // le serveur ne suit pas ce profil pour moi
  const current = S.pres[uid];
  const live = !!current && current.ts <= gap.from + 60000; // rien relevé ici depuis la coupure
  const base = (gap.pres && gap.pres[uid]) || (live ? current : null);
  if (!base) return;
  if (live && base.session) endSession(S, base.session, gap.from); // vu jusqu'à l'extinction, pas au-delà
  const start = Math.max(gap.from, server, (S.tracked[uid].from || {}).presence || 0);
  const end = Math.min(gap.to, d.lastRun ? d.lastRun + 60000 : gap.to); // serveur arrêté entre-temps : on s'arrête avec lui
  entries = entries.filter((e) => e.t > start && e.t <= end);
  // certains cachent leur statut au public : si le serveur ne voyait pas la même chose que toi au départ, on n'invente rien
  const first = entries.find((e) => e.type === "pres");
  const seen = first ? first.data.was : d.pres && d.pres[uid];
  const mark = S.events.length;
  let cur = seen === base.type ? { type: base.type, name: base.type === 2 ? UNKNOWN_GAME : "", session: null, lastOnline: base.lastOnline || null } : null;
  if (cur && cur.type === 2 && start < end) cur.session = openSlot(S, uid, "", null, start);
  let at = start;
  for (const e of entries) {
    countTime(S, uid, cur, at, e.t, true);
    if (e.type === "down") { if (cur && cur.session) endSession(S, cur.session, e.t); cur = null; }
    else cur = presenceChange(S, uid, cur, e.data, e.t);
    at = e.t;
  }
  countTime(S, uid, cur, at, end, true);
  if (cur && cur.session) endSession(S, cur.session, end);
  if (!live) { // le PC avait déjà annoncé « en ligne » ou « hors ligne » au rallumage : le serveur sait quand, on retire le doublon
    const made = new Set(S.events.slice(mark).map((x) => x.type));
    for (let i = mark - 1; i >= 0; i--) {
      const x = S.events[i];
      if (x.uid === uid && x.t === gap.to && /^(online|offline|studio)$/.test(x.type) && (made.has(x.type) || (x.type === "offline" && made.has("offline_game")))) S.events.splice(i, 1);
    }
    return;
  }
  // l'état laissé par le serveur sert de point de départ au relevé du PC (sans partie en cours)
  S.pres[uid] = cur
    ? { type: cur.type, name: cur.name, placeId: null, gameId: null, session: null, ts: now, lastOnline: cur.type > 0 ? end : cur.lastOnline || null }
    : Object.assign({}, base, { session: null, ts: gap.from });
}
// temps en ligne / en jeu, réparti heure par heure (donc aussi jour par jour)
function countTime(S, uid, state, from, to, est) {
  if (!state || !state.type) return;
  for (let t = from; t < to; ) {
    const h = new Date(t);
    h.setMinutes(60, 0, 0);
    const end = Math.min(to, h.getTime());
    addMinutes(S, uid, state.type, state.name, (end - t) / 60000, t, est);
    t = end;
  }
}
function endSession(S, sess, t) {
  const ev = S.events.find((e) => e.id === sess.eventId);
  if (ev) { ev.data.dur = Math.max(0, Math.round((t - sess.start) / 60000)); ev.data.ended = true; }
}
// partie vue par le serveur : son nom seulement s'il l'a donné
function openSlot(S, uid, name, placeId, t) {
  const ev = pushEvent(S, uid, "game", { name: name || UNKNOWN_GAME, placeId: placeId || null, with: {}, hidden: false, players: null, server: null, dur: 0, remote: true }, t);
  if (name) noteGame(S, uid, name, placeId, t, true);
  return { start: t, name: name || UNKNOWN_GAME, placeId: placeId || null, eventId: ev.id };
}
function presenceChange(S, uid, cur, next, t) {
  const type = next.type;
  const state = { type, name: type === 2 ? next.name || UNKNOWN_GAME : "", placeId: next.placeId || null, gameId: next.gameId || null, session: null, lastOnline: type > 0 ? t : (cur && cur.lastOnline) || null };
  if (cur && type === 2 && cur.type === 2 && (cur.placeId || null) === state.placeId && (cur.gameId || null) === state.gameId) return cur;
  if (cur) {
    const sess = cur.session || null;
    if (sess) {
      endSession(S, sess, t);
      if (type !== 2) pushEvent(S, uid, type === 0 ? "offline_game" : "left_game", { name: sess.name, placeId: sess.placeId, dur: Math.round((t - sess.start) / 60000) }, t);
    }
    if (cur.type !== type) {
      if (cur.type === 0 && type >= 1) pushEvent(S, uid, "online", {}, t);
      else if (cur.type !== 0 && type === 0 && !sess) pushEvent(S, uid, "offline", {}, t);
      if (type === 3) pushEvent(S, uid, "studio", {}, t);
    }
  }
  if (type === 2) state.session = openSlot(S, uid, next.name || "", state.placeId, t);
  return state;
}
async function serverInfo() {
  const s = (await get("server")).server || {};
  return { url: s.url || "", invite: s.invite || s.key || "", lastOk: s.lastOk || null, error: s.error || "", remote: s.remote || "", skipped: s.skipped || 0 };
}
async function serverSave(url, code) {
  url = String(url || "").trim().replace(/\/+$/, "");
  if (url && !/^https?:\/\//.test(url)) url = "https://" + url;
  if (!/^https:\/\/[^/\s]+$/.test(url)) throw new Error(L("Adresse du serveur invalide", "Invalid server address"));
  const s = (await get("server")).server || {};
  const invite = String(code || "").trim() || s.invite || s.key || "";
  const same = !!s.secret && s.secretFor === url; // autre serveur = autre secret
  if (!invite && !same) throw new Error(L("Entre le code d'invitation (ou crées-en un)", "Enter the invite code (or create one)"));
  const next = { url, secret: same ? s.secret : randomHex(32), secretFor: url, invite };
  await register(next);
  await pushList(next, (await get("tracked")).tracked || {});
  Object.assign(next, { lastOk: Date.now(), error: "" });
  await set({ server: next, gaps: [] });
}
// désactiver = retirer cette installation du serveur ; les autres ne changent pas
async function serverOff() {
  const s = (await get("server")).server || {};
  let kept = false;
  if (s.url && s.secret && s.registered) {
    try { await askServer(s, "/v2/me", { method: "DELETE" }); } catch (e) { kept = true; }
  }
  await set({ server: { url: "", secret: s.secret, secretFor: s.secretFor, invite: s.invite || s.key || "" }, gaps: [] });
  return kept;
}
// code d'invitation : à coller une fois dans Cloudflare (nom KEY), puis à donner aux amis
async function serverNewKey() {
  const s = (await get("server")).server || {};
  await set({ server: Object.assign({}, s, { invite: randomHex(24) }) });
}

// ---------- rythme des relevés ----------
// Trop de demandes d'un coup et Roblox refuse : chaque minute les relevés les plus en retard passent d'abord, les autres
// attendent le tour suivant. Avec peu de profils suivis, rien ne change ; avec beaucoup, tout s'espace d'autant.
const listCheck = (key, fetcher, add, remove) => (S, uid, now) => checkList(S, uid, key, fetcher, add, remove, now);
const CHECKS = {
  bio: { min: 1, host: "users.roblox.com", run: checkBio },
  avatar: { min: 2, host: "avatar.roblox.com", run: checkAvatar },
  friends: { min: INTERVALS.friends, host: "friends.roblox.com", run: listCheck("friends", getFriends, "friend_add", "friend_remove") },
  following: { min: INTERVALS.following, host: "friends.roblox.com", paged: true, run: listCheck("following", (u) => getList(u, "followings"), "follow_add", "follow_remove") },
  followers: { min: INTERVALS.followers, host: "friends.roblox.com", paged: true, run: listCheck("followers", (u) => getList(u, "followers"), "follower_add", "follower_remove") },
  badges: { min: INTERVALS.badges, host: "badges.roblox.com", run: listCheck("badges", getBadges, "badge_new", null) },
};
// Quelqu'un de hors ligne ne change presque rien lui-même : quand le budget manque, ses relevés attendent plus.
// Seulement si on l'a déjà vu en ligne (sinon son statut est peut-être caché). Les abonnés bougent sans lui : inchangé.
const AWAY = { bio: 5, avatar: 5, following: 5, badges: 5, friends: 2 };
const isAway = (p, now) => !!p && p.type === 0 && !!p.lastOnline && now - p.lastOnline > 10 * 60000;
function plan(S, sched, now, watched) {
  const due = [];
  for (const uid in S.tracked) {
    const snap = S.snap[uid] || {};
    for (const key in CHECKS) {
      const c = CHECKS[key];
      if (!S.tracked[uid].features[key] || cool[c.host] > now) continue;
      const last = Math.max((sched[uid] && sched[uid][key]) || 0, (snap.last && snap.last[key]) || 0);
      // skin surveillé par son image : le relevé détaillé n'est plus qu'une vérification de temps en temps
      const min = key === "avatar" && watched && watched.has(uid) ? 15 : c.min;
      if (last && now - last < (FAST[key] || min) * 60000 - 15000) continue;
      const extra = !!last && now - last < min * 60000 - 15000; // en avance sur son rythme normal : seulement s'il reste de la place
      // les longues listes coûtent une demande par tranche de 100
      const cost = c.paged && snap[key] ? Math.max(1, Math.ceil(Object.keys(snap[key]).length / 100)) : 1;
      // les badges passent en dernier : quand le budget manque, ils attendent 4 fois plus que le reste
      const away = last && S.tracked[uid].features.presence && isAway((S.pres || {})[uid], now) ? AWAY[key] || 1 : 1;
      const late = (last ? (now - last) / (min * 60000) : 1e9) / (key === "badges" ? 4 : 1) / away;
      due.push({ uid, key, cost, late, extra });
    }
  }
  due.sort((a, b) => b.late - a.late);
  const spent = {}; // chaque service a son budget : la bio ne prend plus la place des amis
  return due.filter((j) => {
    const host = CHECKS[j.key].host, used = spent[host] || 0;
    // les relevés en avance s'arrêtent aux deux tiers : le reste du service reste libre pour le site lui-même
    if (used >= (rate[host] || BUDGET) * (j.extra ? 2 / 3 : 1)) return false;
    spent[host] = used + j.cost;
    return true;
  });
}

// ---------- compteur sur l'icône ----------
// ce qui compte comme une nouveauté (pas les allées et venues en ligne / hors ligne)
const isNews = (e) => !/^(online|offline|studio|left_game|offline_game|friend_join|friend_leave)$/.test(e.type);
async function paintBadge() {
  if (!chrome.action) return;
  await loadMem();
  const n = (mem.opts || {}).iconCount === false ? 0 : (mem.news || []).length;
  try {
    await chrome.action.setBadgeText({ text: n ? (n > 99 ? "99+" : String(n)) : "" });
    await chrome.action.setBadgeBackgroundColor({ color: "#335fff" });
  } catch (e) { /* icône indisponible */ }
}

// ---------- relais local pour Wallpaper Engine (option « wallpaperRelay ») ----------
// Envoie à un petit programme local (127.0.0.1) : ajouts/retraits d'amis de tous les joueurs suivis, et connexions/déconnexions
// de purrwish. Aucun cookie, aucun secret : seulement des pseudos et des 0/1. Les événements en attente survivent à un relais éteint.
const RELAY_URL = "http://127.0.0.1:17382/evenements";
const RELAY_WATCH = "purrwish";
const pseudoRe = /\(@([^)]+)\)\s*$/;
function pseudosOf(S, uid) {
  const sn = S.snap && S.snap[uid] && S.snap[uid].name, al = (S.aliases && S.aliases[uid]) || [];
  const out = [sn && sn.name, al.length && al[al.length - 1].name, S.tracked[uid] && S.tracked[uid].name].filter(Boolean).map((x) => String(pseudoRe.exec(x) ? pseudoRe.exec(x)[1] : x));
  return [...new Set(out)];
}
const relayWatched = (S) => Object.keys(S.tracked || {}).find((u) => pseudosOf(S, u).some((n) => n.toLowerCase() === RELAY_WATCH));
function relayMap(S, e, watched) {
  if (!S.tracked[e.uid]) return null;
  if (e.type === "friend_add" || e.type === "friend_remove") {
    const joueur = pseudosOf(S, e.uid)[0], raw = String((e.data && e.data.name) || "");
    const ami = pseudoRe.exec(raw) ? pseudoRe.exec(raw)[1] : raw;
    if (!joueur || !ami) return null;
    return { id: e.id, type: e.type === "friend_add" ? "ajout" : "retrait", joueur, ami, t: e.t };
  }
  if ((e.type === "online" || e.type === "offline") && watched && e.uid === watched) return { id: e.id, type: "presence", joueur: RELAY_WATCH, enLigne: e.type === "online", t: e.t };
  return null;
}
// nouveaux événements de ce relevé → file d'attente ; renvoie ce qu'il faut écrire dans le stockage
async function relayScan(S, had) {
  const on = !!(mem.opts || {}).wallpaperRelay;
  const st = (await get("relay")).relay || { queue: [], init: false };
  if (!on) return st.queue.length || st.init ? { relay: { queue: [], init: false } } : {};
  const watched = relayWatched(S), out = [];
  for (const e of S.events) { if (had.has(e.id)) continue; const m = relayMap(S, e, watched); if (m) out.push(m); }
  let init = st.init;
  // premier relevé du statut : à afficher sans déclencher d'alerte
  if (!init && watched && S.pres[watched]) {
    out.push({ id: "init-" + Date.now().toString(36), type: "presence", joueur: RELAY_WATCH, enLigne: S.pres[watched].type > 0, initial: true, t: Date.now() });
    init = true;
  }
  if (!out.length && init === st.init) return {};
  return { relay: { queue: st.queue.concat(out).slice(-300), init } };
}
async function relayFlush() {
  const st = (await get("relay")).relay;
  if (!st || !st.queue.length || !(mem.opts || {}).wallpaperRelay) return;
  try {
    const r = await fetch(RELAY_URL, { method: "POST", credentials: "omit", headers: { "content-type": "application/json" }, body: JSON.stringify({ evenements: st.queue }), signal: AbortSignal.timeout(3000) });
    if (!r.ok) return;
    const sent = new Set(st.queue.map((x) => x.id)), cur = (await get("relay")).relay || { queue: [], init: true };
    await set({ relay: Object.assign({}, cur, { queue: (cur.queue || []).filter((x) => !sent.has(x.id)) }) });
  } catch (e) { /* relais éteint : on réessaiera au prochain relevé */ }
}

// ---------- boucle principale ----------
async function tick() {
  return lock(async () => {
    const S = await get(["tracked", "snap", "events", "stats", "pres", "status", "aliases"]);
    S.tracked = S.tracked || {};
    S.snap = S.snap || {};
    S.events = S.events || [];
    S.stats = S.stats || {};
    S.pres = S.pres || {};
    S.aliases = S.aliases || {};
    const had = new Set(S.events.map((e) => e.id));
    let lpTarget = null;
    try { lpTarget = legendPixelBridge.resolve(S); } catch {}
    const now = Date.now();
    const errors = [];
    // profils suivis « en entier » avant l'ajout du suivi du skin : on l'active pour eux
    let migrated = false;
    for (const u in S.tracked) {
      const f = S.tracked[u].features;
      if (f.avatar === undefined && f.presence && f.badges) { f.avatar = true; migrated = true; }
      if (f.name === undefined && f.presence && f.badges && f.bio) { f.name = true; migrated = true; }
    }
    // PC éteint : d'abord ce que le serveur a noté, avant les relevés habituels
    try { await serverSync(S, now); } catch (e) { console.warn("[Roblox Suivi] serveur", e); }
    // toujours : présence (groupée), compte actif, nouvelles tenues ; puis les relevés prévus pour cette minute
    const sched = (await get("sched")).sched || {};
    const saved = (await get("cool")).cool || {};
    for (const h in saved) cool[h] = Math.max(cool[h] || 0, saved[h]);
    const slowed = (await get("rate")).rate || {};
    for (const h in slowed) rate[h] = Math.min(rate[h] || BUDGET, slowed[h]);
    // plus de refus depuis 5 min : on remonte doucement (écrit aussitôt, pour que la ligne du dessus ne le défasse pas)
    for (const h in rate) if (now - (cool[h] || 0) > 5 * 60000) rate[h] = Math.min(BUDGET, rate[h] + 1);
    for (const u in sched) if (!S.tracked[u]) delete sched[u];
    const tasks = [
      async () => { try { await presenceTick(S, now); } catch (e) { errors.push(L("présence: ", "presence: ") + e.message); } },
      async () => { try { await alock(syncCookieIfChanged); } catch (e) { /* silencieux */ } },
      async () => { try { await outfitsTick(now); } catch (e) { /* silencieux : réessaie au prochain relevé */ } },
    ];
    const done = (j) => { (sched[j.uid] = sched[j.uid] || {})[j.key] = now; };
    let watched = null;
    try { watched = await lookTick(S, sched); } catch (e) { /* relevé détaillé comme d'habitude */ }
    try { await nameTick(S, sched, now); } catch (e) { /* au prochain relevé */ }
    for (const job of plan(S, sched, now, watched)) {
      tasks.push(async () => {
        const c = CHECKS[job.key];
        await new Promise((r) => setTimeout(r, 150)); // pas toutes les demandes dans la même seconde
        if (cool[c.host] > Date.now()) return; // Roblox vient de refuser : reporté
        try { await c.run(S, job.uid, now); done(job); }
        catch (e) { if (e.status !== 429) { done(job); errors.push(job.key + ": " + e.message); } }
      });
    }
    await pool(tasks, 6);
    // nettoyage
    S.events.sort((a, b) => a.t - b.t); // certains sont datés du moment où le serveur les a vus
    S.events = trimEvents(S.events);
    const limit = new Date(Date.now() - KEEP_DAYS * 86400000).toLocaleDateString("sv");
    for (const u in S.stats) for (const d in S.stats[u].days) if (d < limit) delete S.stats[u].days[d];
    const refused = Object.values(cool).some((t) => t > now);
    const shown = [...new Set(errors.filter((e) => !/HTTP 429/.test(e)))].slice(0, 3);
    if (refused) shown.unshift(L("Roblox demande de ralentir : certains relevés sont reportés de quelques minutes.", "Roblox asks to slow down: some checks are postponed for a few minutes."));
    S.status = { lastTick: now, error: shown.join(" | ") };
    // n'écrit que ce qui a changé (snap = le plus gros, seulement si une liste a été relevée)
    const out = { events: S.events, stats: S.stats, pres: S.pres, status: S.status, sched, cool: Object.assign({}, cool), rate: Object.assign({}, rate) };
    if (snapChanged) out.snap = S.snap;
    if (migrated || S.renamed) out.tracked = S.tracked;
    if (S.aliasChanged) out.aliases = S.aliases;
    const fresh = S.events.filter((e) => !had.has(e.id) && isNews(e)).map((e) => e.id);
    if (fresh.length) out.news = (mem.news || []).concat(fresh).slice(-200);
    try { Object.assign(out, await relayScan(S, had)); } catch (e) { /* le relais ne doit jamais gêner le suivi */ }
    snapChanged = false;
    try {
      const relay = legendPixelBridge;
      const state = relay.prepare(S, had, lpTarget, mem[relay.KEY]);
      if (state) out[relay.KEY] = state;
    } catch { /* Le connecteur reste facultatif. */ }
    await set(out);
    try { await legendPixelBridge.send(out[legendPixelBridge.KEY], set); }
    catch { /* Réessayer lors du prochain relevé. */ }
    if (fresh.length) await paintBadge();
    relayFlush().catch(() => {});
  });
}

function ensureAlarm() {
  chrome.alarms.get("tick", (a) => {
    if (!a) chrome.alarms.create("tick", { periodInMinutes: 1, delayInMinutes: 0.1 });
  });
}
chrome.runtime.onInstalled.addListener(() => { ensureAlarm(); tick().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { ensureAlarm(); tick().catch(() => {}); });
// les réglages (engrenage de la page) sont écrits par le script de page : on garde le cache à jour
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.opts) { mem.opts = ch.opts.newValue; paintBadge(); } });

// Nouvelles tenues : renommées « numéro JJ-MM-AAAA » (réglage « outfitDate », désactivé par défaut)
async function outfitsTick(now) {
  await loadMem();
  const opts = mem.opts || {};
  if (!opts.outfitDate) return;
  const me = await getMe();
  if (!me) return;
  const list = async (pages) => {
    let all = [], tok = "";
    for (let i = 0; i < pages; i++) {
      const d = await api(`https://avatar.roblox.com/v2/avatar/users/${me.id}/outfits?itemsPerPage=50&outfitType=Avatar&isEditable=true${tok ? "&paginationToken=" + encodeURIComponent(tok) : ""}`);
      all = all.concat(d.data || []);
      tok = d.paginationToken;
      if (!tok || !(d.data || []).length) break;
    }
    return all;
  };
  const st = Object.assign({}, mem.outfitSeen || {});
  let rec = st[me.id];
  if (!rec) { // première fois : les tenues existantes sont la base, on n'y touche pas
    const all = await list(30);
    st[me.id] = { ids: all.map((o) => String(o.id)), n: all.length, last: now };
    return set({ outfitSeen: st });
  }
  if (now - (rec.last || 0) < 110000) return;
  const first = await list(1);
  const seen = new Set(rec.ids);
  const fresh = first.filter((o) => !seen.has(String(o.id))).reverse(); // la plus ancienne d'abord
  const pad = (x) => String(x).padStart(2, "0");
  const d = new Date(now), stamp = pad(d.getDate()) + "-" + pad(d.getMonth() + 1) + "-" + d.getFullYear();
  // plus de 5 « nouvelles » d'un coup = liste incohérente : on les note sans rien renommer
  const doRename = fresh.length <= 5;
  for (const o of fresh) {
    if (doRename) {
      rec.n++;
      try { await api(`https://avatar.roblox.com/v3/outfits/${o.id}`, { method: "PATCH", body: JSON.stringify({ name: rec.n + " " + stamp }) }); } catch (e) { /* tenue non renommable (objet indisponible) */ }
    }
    rec.ids.push(String(o.id));
  }
  rec.last = now;
  st[me.id] = rec;
  await set({ outfitSeen: st });
}

chrome.alarms.onAlarm.addListener((a) => { if (a.name === "tick") tick().catch(() => {}); });

// Mise à jour automatique : quand les fichiers de l'extension changent sur le PC (programme de mise à jour ou modification),
// la version du manifest sur le disque diffère de celle chargée → l'extension se recharge toute seule.
// Une seule tentative par version, pour ne jamais boucler.
async function selfUpdate() {
  try {
    const disk = (await (await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })).json()).version;
    if (!disk || disk === chrome.runtime.getManifest().version) return;
    const { reloadedFor } = await chrome.storage.local.get("reloadedFor");
    if (reloadedFor === disk) return;
    await chrome.storage.local.set({ reloadedFor: disk });
    chrome.runtime.reload();
  } catch (e) { /* fichiers en cours d'écriture : au prochain tour */ }
}
chrome.alarms.create("maj", { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "maj") selfUpdate(); });
ensureAlarm();
paintBadge();

// ---------- comptes multiples (jusqu'à 100) ----------
// Un compte = son cookie de session .ROBLOSECURITY, enregistré localement (storage.local).
// Changer de compte = remettre ce cookie dans Chrome. Rien n'est envoyé ailleurs qu'à roblox.com.
const COOKIE_URL = "https://www.roblox.com";
const COOKIE_NAME = ".ROBLOSECURITY";
const MAX_ACCOUNTS = 100;
let achain = Promise.resolve();
function alock(fn) {
  const run = achain.then(fn, fn);
  achain = run.catch(() => {});
  return run;
}
async function readCookie() {
  const c = await chrome.cookies.get({ url: COOKIE_URL, name: COOKIE_NAME });
  if (!c) return null;
  return { value: c.value, domain: c.domain, path: c.path, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, expirationDate: c.expirationDate };
}
async function writeCookie(c) {
  const d = { url: COOKIE_URL, name: COOKIE_NAME, value: c.value, path: c.path || "/", secure: true, httpOnly: c.httpOnly !== false, sameSite: c.sameSite || "no_restriction" };
  if (c.domain) d.domain = c.domain;
  if (c.expirationDate) d.expirationDate = c.expirationDate;
  const r = await chrome.cookies.set(d);
  if (!r) throw new Error(L("Chrome a refusé d'écrire le cookie", "Chrome refused to write the cookie"));
  setCsrf("");
  meCache = null;
}
// identité du compte connecté, mémorisée tant que le cookie ne change pas (évite un aller-retour réseau)
let meCache = null;
async function getMe(ck) {
  ck = ck || (await readCookie());
  if (!ck) return null;
  if (meCache && meCache.cookie === ck.value) return meCache.me;
  const me = await whoAmI();
  meCache = me ? { cookie: ck.value, me } : null;
  return me;
}
async function whoAmI() {
  try {
    const d = await api("https://users.roblox.com/v1/users/authenticated");
    return d && d.id ? d : null;
  } catch (e) {
    if (e.status === 401) return null;
    throw e;
  }
}
// met à jour le cookie enregistré du compte actuellement connecté (le cookie peut tourner)
async function syncCurrent() {
  const ck = await readCookie();
  if (!ck) return null;
  const me = await getMe(ck);
  if (!me) return null;
  const { accounts = {} } = await get("accounts");
  const a = accounts[me.id];
  if (a) {
    a.cookie = ck; a.name = me.name; a.display = me.displayName; a.status = "ok"; a.checked = Date.now();
    await set({ accounts });
  }
  return me;
}
let lastCookieValue = null;
async function syncCookieIfChanged() {
  const ck = await readCookie();
  const v = ck ? ck.value : null;
  if (v === lastCookieValue) return;
  lastCookieValue = v;
  if (v) await syncCurrent();
}
// photos de profil mises en cache 12 h : la liste s'ouvre instantanément
async function thumbsFor(ids) {
  const { thumbs: cache = {} } = await get("thumbs");
  const now = Date.now();
  const need = ids.filter((id) => !cache[id] || now - cache[id].ts > 12 * 3600000);
  const fetched = [];
  for (let i = 0; i < need.length; i += 100) fetched.push(need.slice(i, i + 100));
  try {
    const res = await Promise.all(fetched.map((c) => api(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${c.join(",")}&size=48x48&format=Png&isCircular=true`)));
    for (const d of res) for (const t of d.data || []) if (t.imageUrl) cache[t.targetId] = { url: t.imageUrl, ts: now };
    if (need.length) await set({ thumbs: cache });
  } catch (e) {}
  const out = {};
  for (const id of ids) out[id] = cache[id] ? cache[id].url : "";
  return out;
}
// icônes de jeux (cache 7 jours)
async function placeThumbsFor(ids) {
  const { pthumbs: cache = {} } = await get("pthumbs");
  const now = Date.now();
  const need = ids.filter((id) => !cache[id] || now - cache[id].ts > 7 * 86400000);
  const chunks = [];
  for (let i = 0; i < need.length; i += 100) chunks.push(need.slice(i, i + 100));
  try {
    const res = await Promise.all(chunks.map((c) => api(`https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${c.join(",")}&returnPolicy=PlaceHolder&size=50x50&format=Png&isCircular=false`)));
    for (const d of res) for (const t of d.data || []) if (t.imageUrl) cache[t.targetId] = { url: t.imageUrl, ts: now };
    if (need.length) await set({ pthumbs: cache });
  } catch (e) {}
  const out = {};
  for (const id of ids) out[id] = cache[id] ? cache[id].url : "";
  return out;
}
// vignettes d'objets (gardées en mémoire le temps du réveil)
const athumbs = new Map();
let athumbsLoaded = null;
async function assetThumbsFor(ids) {
  // gardées 7 jours dans le stockage : les vignettes apparaissent d'un coup aux visites suivantes
  if (!athumbsLoaded) athumbsLoaded = get("athumbs").then((r) => { const c = r.athumbs || {}; for (const k in c) if (Date.now() - c[k].ts < 7 * 86400000 && !athumbs.has(Number(k))) athumbs.set(Number(k), c[k].url); }).catch(() => {});
  await athumbsLoaded;
  const need = ids.filter((id) => !athumbs.has(id));
  const chunks = [];
  for (let i = 0; i < need.length; i += 100) chunks.push(need.slice(i, i + 100));
  // tous les paquets en même temps
  const fresh = {};
  await Promise.all(chunks.map(async (c) => {
    try {
      const d = await api(`https://thumbnails.roblox.com/v1/assets?assetIds=${c.join(",")}&size=75x75&format=Png`);
      for (const x of d.data || []) if (x.imageUrl) { athumbs.set(x.targetId, x.imageUrl); fresh[x.targetId] = { url: x.imageUrl, ts: Date.now() }; }
    } catch (e) {}
  }));
  if (Object.keys(fresh).length) {
    try {
      const r = (await get("athumbs")).athumbs || {};
      const all = Object.assign(r, fresh);
      const keep = Object.entries(all).sort((a, b) => b[1].ts - a[1].ts).slice(0, 1500);
      await set({ athumbs: Object.fromEntries(keep) });
    } catch (e) {}
  }
  const out = {};
  for (const id of ids) out[id] = athumbs.get(id) || "";
  return out;
}

// ---------- fiche d'un profil (données publiques de Roblox) ----------
// liste d'amis pour la fiche : une seule demande partagée, gardée 1 min, relancée si Roblox dit « trop de demandes »
const idsCache = new Map();
function friendsOf(uid) {
  const hit = idsCache.get(uid);
  if (hit && Date.now() - hit.t < 60000) return hit.p;
  const p = (async () => {
    for (let wait = 1; ; wait++) {
      try { return await getFriends(uid); }
      catch (e) { if (e.status !== 429 || wait > 3) throw e; await new Promise((r) => setTimeout(r, 1500 * wait)); }
    }
  })();
  idsCache.set(uid, { t: Date.now(), p });
  p.catch(() => idsCache.delete(uid));
  if (idsCache.size > 30) idsCache.delete(idsCache.keys().next().value);
  return p;
}
const profCache = new Map();
// TOUTES les tenues enregistrées, page par page ; « trop de demandes » (429) = on patiente et on reprend.
// Séparé du reste du profil : ni l'un ni l'autre n'attend l'autre.
const outfitListCache = new Map();
async function outfitsOf(uid, force) {
  const hit = outfitListCache.get(uid);
  if (!force && hit && Date.now() - hit.t < 120000) return hit.v;
  let all = [], tok = "", waits = 0, partial = false;
  for (let i = 0; i < 40; i++) {
    let d;
    try {
      d = await api(`https://avatar.roblox.com/v2/avatar/users/${uid}/outfits?itemsPerPage=50&isEditable=true${tok ? "&paginationToken=" + encodeURIComponent(tok) : ""}`);
    } catch (e) {
      if (e.status === 429 && waits < 5) { waits++; await new Promise((r) => setTimeout(r, 1500 * waits)); i--; continue; }
      if (!all.length) throw e;
      partial = true;
      break;
    }
    all = all.concat((d.data || []).map((o) => ({ id: String(o.id), name: o.name })));
    tok = d.paginationToken;
    if (!tok || !(d.data || []).length) break;
  }
  const v = { list: all, partial };
  if (!partial) { outfitListCache.set(uid, { t: Date.now(), v }); if (outfitListCache.size > 20) outfitListCache.delete(outfitListCache.keys().next().value); }
  return v;
}

async function profileInfo(uid, force) {
  const hit = profCache.get(uid);
  if (!force && hit && Date.now() - hit.t < 60000) return hit.v;
  const soft = (p) => p.catch(() => null);
  const me = await getMe().catch(() => null);
  const count = (k) => soft(api(`https://friends.roblox.com/v1/users/${uid}/${k}/count`).then((d) => d.count));
  const visits = async () => {
    const games = await paged(`https://games.roblox.com/v2/users/${uid}/games?limit=50&sortOrder=Asc`, 4);
    return games.reduce((n, g) => n + (g.placeVisits || 0), 0);
  };
  const [user, friends, followers, following, theirs, mine, vis, avatar, history, bio] = await Promise.all([
    soft(api(`https://users.roblox.com/v1/users/${uid}`)),
    count("friends"), count("followers"), count("followings"),
    soft(friendsOf(uid)),
    me && me.id !== uid ? soft(friendsOf(me.id)) : null,
    soft(visits()),
    soft(api(`https://avatar.roblox.com/v1/users/${uid}/avatar`)),
    soft(api(`https://users.roblox.com/v1/users/${uid}/username-history?limit=100&sortOrder=Desc`)),
    soft(bioOf(uid)),
  ]);
  let items = null;
  if (avatar && avatar.assets) {
    items = avatar.assets.map((x) => ({ id: x.id, name: x.name, type: (x.assetType && x.assetType.name) || "", price: null, off: false }));
    if (items.length) {
      // affichage rapide avec les prix de Roblox ; Rolimons et les packs arrivent ensuite (profile:values)
      const [prices, th] = await Promise.all([pricesFor(items.map((x) => x.id)).catch(() => ({})), assetThumbsFor(items.map((x) => x.id)).catch(() => ({}))]);
      for (const id in prices) { const p = prices[id]; Object.assign(p, p.off && p.base != null ? { kind: "off", value: p.base } : p.price != null ? { kind: "sale", value: p.price } : { kind: "unknown", value: null }); }
      for (const x of items) Object.assign(x, prices[x.id], { thumb: th[x.id] || "" });
    }
  }
  const v = {
    created: (user && user.created) || null,
    bio,
    names: history ? (history.data || []).map((x) => x.name) : [],
    friends, followers, following,
    mutual: theirs && mine ? Object.keys(theirs).filter((i) => i in mine).length : null,
    visits: vis,
    items,
  };
  // liste de tenues refusée ou incomplète : pas de cache, on redemandera
  if (theirs) profCache.set(uid, { t: Date.now(), v });
  if (profCache.size > 30) profCache.delete(profCache.keys().next().value);
  return v;
}

// prix connus des objets : {id:{price,off}} ; price null = Roblox ne le donne pas
async function pricesFor(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 100) {
    let det = null;
    try { det = await api("https://catalog.roblox.com/v1/catalog/items/details", { method: "POST", body: JSON.stringify({ items: ids.slice(i, i + 100).map((id) => ({ itemType: "Asset", id: Number(id) })) }) }); } catch (e) {}
    for (const d of (det && det.data) || []) {
      // hors vente : Roblox laisse un prix de façade (0 ou 1 Robux) qui ne veut rien dire, on ne le prend pas
      const offSale = !!(d.isOffSale || d.priceStatus === "Off Sale" || d.priceStatus === "OffSale");
      let price = typeof d.price === "number" ? d.price : typeof d.lowestPrice === "number" && d.lowestPrice > 0 ? d.lowestPrice : null;
      if (d.priceStatus === "Free") price = 0;
      const base = price; // prix de base : montré entre parenthèses pour un objet hors vente
      if (offSale) price = null;
      out[d.id] = {
        price, base, off: offSale, coll: !!d.collectibleItemId,
        restr: d.itemRestrictions || [], resale: typeof d.lowestResalePrice === "number" && d.lowestResalePrice > 0 ? d.lowestResalePrice : 0,
      };
    }
  }
  for (const id of ids) if (!out[id]) out[id] = { price: null, base: null, off: false, coll: false, restr: [], resale: 0 };
  return out;
}

// ---------- sections du profil : boutique, favoris, badges, communautés ----------
// Chacune échoue seule (liste privée, trop de demandes) : null = on laisse la section de Roblox en place.
const secCache = new Map();
async function iconsFor(kind, key, ids, size) {
  const out = {};
  for (let i = 0; i < ids.length; i += 100) {
    try {
      const d = await api(`https://thumbnails.roblox.com/v1/${kind}?${key}=${ids.slice(i, i + 100).join(",")}&size=${size}&format=Png&isCircular=false`);
      for (const x of d.data || []) if (x.imageUrl) out[x.targetId] = x.imageUrl;
    } catch (e) {}
  }
  return out;
}
async function storeOf(uid) {
  const d = await api(`https://catalog.roblox.com/v1/search/items/details?creatorTargetId=${uid}&creatorType=User&limit=30&sortType=3`);
  const rows = (d.data || []).filter((x) => x.id);
  const th = await Promise.all([
    iconsFor("assets", "assetIds", rows.filter((x) => x.itemType !== "Bundle").map((x) => x.id), "150x150"),
    iconsFor("bundles/thumbnails", "bundleIds", rows.filter((x) => x.itemType === "Bundle").map((x) => x.id), "150x150"),
  ]);
  return rows.map((x) => ({
    id: x.id, bundle: x.itemType === "Bundle", name: x.name,
    price: x.priceStatus === "Free" ? 0 : typeof x.price === "number" ? x.price : typeof x.lowestPrice === "number" ? x.lowestPrice : null,
    thumb: (x.itemType === "Bundle" ? th[1] : th[0])[x.id] || "",
  }));
}
async function favoritesOf(uid) {
  const d = await api(`https://games.roblox.com/v2/users/${uid}/favorite/games?limit=50&sortOrder=Desc`);
  const rows = d.data || [];
  const icons = await iconsFor("games/icons", "universeIds", rows.map((x) => x.id), "150x150");
  return { items: rows.map((x) => ({ id: x.id, place: x.rootPlace && x.rootPlace.id, name: x.name, thumb: icons[x.id] || "" })), more: !!d.nextPageCursor };
}
async function badgesOf(uid) {
  const rows = [];
  let cursor = "", more = false;
  for (let i = 0; i < 3; i++) {
    const d = await api(`https://badges.roblox.com/v1/users/${uid}/badges?limit=100&sortOrder=Desc` + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    rows.push(...(d.data || []));
    cursor = d.nextPageCursor;
    if (!cursor) break;
    if (i === 2) more = true;
  }
  const ids = rows.map((x) => x.id), chunks = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const dates = {};
  const [icons] = await Promise.all([
    iconsFor("badges/icons", "badgeIds", ids, "150x150"),
    pool(chunks.map((c) => async () => {
      try { const d = await api(`https://badges.roblox.com/v1/users/${uid}/badges/awarded-dates?badgeIds=${c.join(",")}`); for (const x of d.data || []) dates[x.badgeId] = Date.parse(x.awardedDate) || 0; } catch (e) {}
    }), 3),
  ]);
  return {
    more,
    items: rows.map((x) => ({ id: x.id, name: x.displayName || x.name, rate: x.statistics && typeof x.statistics.winRatePercentage === "number" ? x.statistics.winRatePercentage * 100 : null, t: dates[x.id] || 0, thumb: icons[x.id] || "" }))
      .sort((a, b) => b.t - a.t),
  };
}
async function groupsOf(uid) {
  const d = await api(`https://groups.roblox.com/v2/users/${uid}/groups/roles?includeLocked=true`);
  const rows = (d.data || []).filter((x) => x.group);
  const icons = await iconsFor("groups/icons", "groupIds", rows.map((x) => x.group.id), "150x150");
  return rows.map((x) => ({ id: x.group.id, name: x.group.name, members: x.group.memberCount, verified: !!x.group.hasVerifiedBadge, role: x.role && x.role.name, owner: !!(x.role && x.role.rank === 255), thumb: icons[x.group.id] || "" }));
}
// ---------- profil « rapide » : l'essentiel d'un joueur en quelques demandes parallèles ----------
// l'essentiel d'abord, sans rien attendre d'autre : nom, compteurs, présence, tête (une seule vague de requêtes en parallèle)
// badges d'un profil, en une seule demande : vérifié, administrateur Roblox, Roblox Plus, Premium
const flagMem = new Map();
async function profileFlags(uid) {
  return cached(flagMem, uid, 600000, async () => {
    const d = await api("https://apis.roblox.com/profile-platform-api/v1/profiles/get", { method: "POST", body: JSON.stringify({ profileId: String(uid), profileType: "User", components: [{ component: "UserProfileHeader" }], includeComponentOrdering: false }) });
    const h = (d && d.components && d.components.UserProfileHeader) || null;
    return h ? { verified: !!h.isVerified, admin: !!h.isRobloxAdmin, plus: !!h.isRobloxPlus, premium: !!h.isPremium } : {};
  });
}
async function profileFast(uid) {
  const soft = (p) => p.catch(() => null);
  const count = (k) => soft(api(`https://friends.roblox.com/v1/users/${uid}/${k}/count`).then((d) => d.count));
  const [user, friends, followers, following, pres, head, flags] = await Promise.all([
    api(`https://users.roblox.com/v1/users/${uid}`),
    count("friends"), count("followers"), count("followings"),
    soft(fetchPresence([uid])),
    soft(api(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${uid}&size=420x420&format=Webp&isCircular=false`)),
    soft(profileFlags(uid)),
  ]);
  const p = pres && pres[uid];
  return {
    user: { id: uid, name: user.name, display: user.displayName || user.name, verified: !!user.hasVerifiedBadge, banned: !!user.isBanned, created: user.created || null, flags: flags || {} },
    friends, followers, following,
    pres: p ? { t: p.userPresenceType || 0, loc: p.userPresenceType === 2 ? p.lastLocation || "" : "", place: p.userPresenceType === 2 ? p.rootPlaceId || p.placeId || 0 : 0, seen: p.lastOnline ? Date.parse(p.lastOnline) || 0 : 0 } : null,
    head: head && head.data && head.data[0] && head.data[0].imageUrl || "",
  };
}
// ce qui peut arriver juste après : relation avec toi (ami, abonné), skin en pied et fond du profil
async function profileExtra(uid) {
  const soft = (p) => p.catch(() => null);
  const me = await getMe().catch(() => null);
  const other = me && me.id !== uid;
  // fond de profil (si le joueur en a un) : composant ProfileBackground -> vignette de l'objet
  const bgOf = async () => {
    const d = await api("https://apis.roblox.com/profile-platform-api/v1/profiles/get", { method: "POST", body: JSON.stringify({ profileId: String(uid), profileType: "User", components: [{ component: "ProfileBackground" }], includeComponentOrdering: false }) });
    const id = d && d.components && d.components.ProfileBackground && d.components.ProfileBackground.assetId;
    if (!id) return "";
    const th = await api(`https://thumbnails.roblox.com/v1/assets?assetIds=${id}&size=420x420&format=Webp`);
    const x = th && th.data && th.data[0];
    return x && x.state === "Completed" && x.imageUrl || "";
  };
  const [blocked, tags, fol, mine, body, bg] = await Promise.all([
    other ? soft(api(`https://apis.roblox.com/user-blocking-api/v1/users/${uid}/is-blocked`)) : null,
    other ? soft(api("https://contacts.roblox.com/v1/user/get-tags", { method: "POST", body: JSON.stringify({ targetUserIds: [uid] }) })) : null,
    other ? soft(api("https://friends.roblox.com/v1/user/following-exists", { method: "POST", body: JSON.stringify({ targetUserIds: [uid] }) })) : null,
    other ? soft(friendsOf(me.id)) : null,
    soft(api(`https://thumbnails.roblox.com/v1/users/avatar?userIds=${uid}&size=720x720&format=Webp`)),
    soft(bgOf()),
  ]);
  return {
    body: body && body.data && body.data[0] && body.data[0].state === "Completed" && body.data[0].imageUrl || "",
    bg: bg || "",
    blocked: blocked === true,
    alias: (Array.isArray(tags) && tags[0] && tags[0].userTag) || "",
    isFriend: !!(mine && Object.prototype.hasOwnProperty.call(mine, uid)),
    isFollowing: !!(fol && fol.followings && fol.followings[0] && fol.followings[0].isFollowing),
    me: me ? me.id : 0,
  };
}
// le reste, plus lent : jeux créés, visites, amis en commun, ce que le joueur porte
async function profileMore(uid) {
  const soft = (p) => p.catch(() => null);
  const me = await getMe().catch(() => null);
  const [games, avatar, body, theirs, mine] = await Promise.all([
    soft(paged(`https://games.roblox.com/v2/users/${uid}/games?limit=50&sortOrder=Asc`, 4)),
    soft(api(`https://avatar.roblox.com/v1/users/${uid}/avatar`)),
    soft(api(`https://thumbnails.roblox.com/v1/users/avatar?userIds=${uid}&size=420x420&format=Webp`)),
    me && me.id !== uid ? soft(friendsOf(uid)) : null,
    me && me.id !== uid ? soft(friendsOf(me.id)) : null,
  ]);
  const icons = games && games.length ? await soft(iconsFor("games/icons", "universeIds", games.slice(0, 50).map((g) => g.id), "150x150")) : {};
  let worn = null;
  if (avatar && avatar.assets) {
    const th = await soft(assetThumbsFor(avatar.assets.map((x) => x.id))) || {};
    worn = avatar.assets.map((x) => ({ id: x.id, name: x.name, type: (x.assetType && x.assetType.name) || "", thumb: th[x.id] || "" }));
  }
  return {
    visits: games ? games.reduce((n, g) => n + (g.placeVisits || 0), 0) : null,
    games: games ? games.slice(0, 50).map((g) => ({ id: g.id, place: g.rootPlace && g.rootPlace.id, name: g.name, visits: g.placeVisits || 0, thumb: (icons || {})[g.id] || "" })) : null,
    mutual: theirs && mine ? Object.keys(theirs).filter((i) => i in mine).length : null,
    worn,
    body: body && body.data && body.data[0] && body.data[0].imageUrl || "",
  };
}

// collections choisies par le joueur sur son profil (les objets qu'il met en avant)
async function collectionsOf(uid) {
  const d = await api("https://apis.roblox.com/profile-platform-api/v1/profiles/get", { method: "POST", body: JSON.stringify({ profileId: String(uid), profileType: "User", components: [{ component: "Collections" }], includeComponentOrdering: false }) });
  const list = ((d && d.components && d.components.Collections && d.components.Collections.assets) || []).slice(0, 30)
    .map((x) => ({ id: Number(x.assetId), bundle: x.itemType === "Bundle" })).filter((x) => x.id);
  if (!list.length) return [];
  const [det, a, b] = await Promise.all([
    api("https://catalog.roblox.com/v1/catalog/items/details", { method: "POST", body: JSON.stringify({ items: list.map((x) => ({ itemType: x.bundle ? "Bundle" : "Asset", id: x.id })) }) }).catch(() => null),
    iconsFor("assets", "assetIds", list.filter((x) => !x.bundle).map((x) => x.id), "150x150"),
    iconsFor("bundles/thumbnails", "bundleIds", list.filter((x) => x.bundle).map((x) => x.id), "150x150"),
  ]);
  const names = new Map(((det && det.data) || []).map((x) => [x.itemType + x.id, x.name]));
  return list.map((x) => ({ id: x.id, bundle: x.bundle, name: names.get((x.bundle ? "Bundle" : "Asset") + x.id) || "", thumb: (x.bundle ? b : a)[x.id] || "" }));
}

// le survol prépare un profil, le clic redemande la même chose aussitôt : une seule série de requêtes à Roblox
const inFlight = new Map();
function together(key, make) {
  let p = inFlight.get(key);
  if (!p) { p = make().finally(() => inFlight.delete(key)); inFlight.set(key, p); }
  return p;
}

// ---------- éditeur d'avatar (notre page /my/avatar) : lectures, puis changements seulement sur tes clics ----------
const AV = "https://avatar.roblox.com";
const AV_LAYERED = new Set([64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77, 88, 89, 90]); // vêtements 3D : Roblox veut un ordre de superposition
const AV_STACK = new Set([8, 41, 42, 43, 44, 45, 46, 47, 64, 65, 66, 67, 68, 69, 72, 88, 89, 90]); // plusieurs à la fois ; les autres se remplacent
const avGroup = (t) => (t === 79 ? 17 : t);
const avSlim = (a) => (a.meta ? { id: a.id, meta: a.meta } : { id: a.id });
const avPost = (path, body, method) => api(AV + path, { method: method || "POST", body: JSON.stringify(body || {}) });
const avRead = async () => (await api(AV + "/v4/avatar?" + [0, 1, 2, 3, 4, 5].map((i) => "selectionTypes=" + i).join("&"))).avatarModel;
const avRulesCache = new Map();
const avRules = () => cached(avRulesCache, "r", 3600000, () => api(AV + "/v1/avatar-rules"));
const avHex = (v) => String(v || "").replace("#", "").toUpperCase();
let avChain = Promise.resolve();
const avQueue = (fn) => { const p = avChain.then(fn); avChain = p.catch(() => {}); return p; }; // un changement à la fois

async function avState() {
  const [m, rules] = await Promise.all([avRead(), avRules().catch(() => null)]);
  const me = await getMe();
  const icons = await iconsFor("assets", "assetIds", m.assets.map((a) => a.id), "150x150");
  const body = await api(`https://thumbnails.roblox.com/v1/users/avatar?userIds=${me.id}&size=420x420&format=Png`).catch(() => null);
  return {
    type: m.playerAvatarType, scales: m.scales, color: avHex(m.bodyColors && m.bodyColors.headColor),
    img: (body && body.data && body.data[0] && body.data[0].imageUrl) || "",
    worn: m.assets.map((a) => ({ id: a.id, n: a.name || "", t: (a.assetType && a.assetType.id) || 0, i: icons[a.id] || "" })),
    scaleRules: (rules && rules.scales) || null,
    palette: ((rules && rules.bodyColorsPalette) || []).map((c) => ({ id: c.brickColorId, hex: avHex(c.hexColor), n: c.name })),
  };
}
async function avSetAssets(assets) {
  await avPost("/v2/avatar/set-wearing-assets", { assets });
}
// ce que tu porterais après avoir ajouté ces objets à la liste actuelle ({ id, t, meta })
function avCompose(base, items) {
  const ids = new Set(items.map((x) => x.id));
  const swap = new Set(items.filter((x) => !AV_STACK.has(x.t)).map((x) => avGroup(x.t)));
  const keep = base.filter((a) => !ids.has(a.id) && !swap.has(avGroup(a.t)));
  let order = Math.max(0, ...keep.map((a) => (a.meta && a.meta.order) || 0));
  return keep.concat(items.map((x) => (AV_LAYERED.has(x.t) ? { id: x.id, t: x.t, meta: { order: ++order, version: 1 } } : { id: x.id, t: x.t })));
}
// pour l'aperçu : la même liste, sans rien enregistrer
async function avPlan(msg) {
  const id = Number(msg.id);
  if (!(Number.isSafeInteger(id) && id > 0)) throw new Error("id");
  const base = (Array.isArray(msg.base) ? msg.base : []).slice(0, 100).map((a) => ({ id: Number(a.id), t: Number(a.t) || 0, meta: a.meta || undefined }));
  const name = (ty) => (ty === 17 ? "Head" : ty === 79 ? "DynamicHead" : ty >= 48 && ty <= 56 ? "PoseAnimation" : "");
  return { assets: avCompose(base, await avItems(id, !!msg.bundle)).map((a) => ({ id: a.id, t: a.t, meta: a.meta, name: name(a.t) })) };
}
async function avAdd(items) {
  if (!items.length) throw new Error(L("Rien à porter.", "Nothing to wear."));
  const m = await avRead();
  const base = m.assets.map((a) => ({ id: a.id, t: (a.assetType && a.assetType.id) || 0, meta: a.meta }));
  await avSetAssets(avCompose(base, items).map(avSlim));
  const have = new Set((await avRead()).assets.map((a) => a.id));
  if (items.every((x) => !have.has(x.id))) throw new Error(L("Roblox n'a pas gardé l'objet (limite atteinte, ou objet que tu ne possèdes pas).", "Roblox did not keep the item (limit reached, or you do not own it)."));
}
const avBundles = new Map();
async function avWear(msg) {
  const id = Number(msg.id);
  if (!(Number.isSafeInteger(id) && id > 0)) throw new Error("id");
  return avAdd(await avItems(id, !!msg.bundle));
}
// les objets ({ id, t }) derrière un objet ou un pack
async function avItems(id, bundle) {
  if (!bundle) {
    const ty = (await tryTypes([id]))[0];
    if (!ty || !ty.typeId) throw new Error(L("Objet inconnu.", "Unknown item."));
    return [{ id, t: ty.typeId }];
  }
  return cached(avBundles, id, 600000, () => avBundleItems(id));
}
async function avBundleItems(id) {
  const b = await api(`https://catalog.roblox.com/v1/bundles/${id}/details`);
  const items = [], assets = [];
  for (const it of b.items || []) {
    if (it.type === "UserOutfit") {
      const o = await api(`${AV}/v1/outfits/${it.id}/details`).catch(() => null);
      for (const a of (o && o.assets) || []) items.push({ id: a.id, t: (a.assetType && a.assetType.id) || 0 });
    } else if (it.type === "Asset") assets.push(it.id);
  }
  if (assets.length) items.push(...(await tryTypes(assets)).map((x) => ({ id: x.id, t: x.typeId })));
  return [...new Map(items.filter((x) => x.t).map((x) => [x.id, x])).values()];
}
async function avRemove(id) {
  const m = await avRead();
  await avSetAssets(m.assets.filter((a) => a.id !== Number(id)).map(avSlim));
}
const AV_PARTS = ["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"];
const avColorIds = (brick) => Object.fromEntries(AV_PARTS.map((p) => [p + "ColorId", brick[p]]));
async function avColor(brickColorId) {
  const id = Number(brickColorId);
  await avPost("/v1/avatar/set-body-colors", avColorIds(Object.fromEntries(AV_PARTS.map((p) => [p, id]))));
}
// les six couleurs d'une tenue (en hexadécimal) ; repli sur la couleur de la palette la plus proche
async function avColorsHex(colors) {
  try { await avPost("/v2/avatar/set-body-colors", Object.fromEntries(AV_PARTS.map((p) => [p + "Color3", avHex(colors[p + "Color"])]))); }
  catch (e) {
    if (e.status !== 404 && e.status !== 400) throw e;
    const palette = (await avRules()).bodyColorsPalette || [];
    const rgb = (h) => [0, 2, 4].map((i) => parseInt(avHex(h).substr(i, 2), 16) || 0);
    const near = (h) => palette.reduce((best, c) => { const d = rgb(c.hexColor).reduce((n, v, i) => n + (v - rgb(h)[i]) ** 2, 0); return d < best.d ? { d, id: c.brickColorId } : best; }, { d: Infinity, id: 0 }).id;
    await avPost("/v1/avatar/set-body-colors", avColorIds(Object.fromEntries(AV_PARTS.map((p) => [p, near(colors[p + "Color"])]))));
  }
}
const avUpdate = (kind, model) => avPost("/v4/avatar", { updateTypes: [kind], avatarDefinition: { updateAvatarModel: model } }, "PATCH");
async function avScales(input) {
  const rules = ((await avRules()) || {}).scales || {};
  const cur = (await avRead()).scales, next = Object.assign({}, cur);
  for (const k of Object.keys(cur)) {
    const v = Number(input && input[k]), r = rules[k];
    if (Number.isFinite(v)) next[k] = r ? Math.min(r.max, Math.max(r.min, v)) : v;
  }
  await avUpdate("UpdateScales", { scales: next });
}
const avType = (type) => avUpdate("UpdateAvatarType", { playerAvatarType: type === "R6" ? "R6" : "R15" });
async function avOutfits(token) {
  const me = await getMe();
  const d = await api(`${AV}/v2/avatar/users/${me.id}/outfits?itemsPerPage=50&outfitType=Avatar&isEditable=true${token ? "&paginationToken=" + encodeURIComponent(String(token).slice(0, 500)) : ""}`);
  const rows = d.data || [], icons = await iconsFor("users/outfits", "userOutfitIds", rows.map((x) => x.id), "150x150");
  return { items: rows.map((x) => ({ id: x.id, n: x.name || "", i: icons[x.id] || "" })), next: rows.length ? d.paginationToken || "" : "" };
}
async function avOutfitWear(id) {
  const m = (await api(`${AV}/v4/outfits/${Number(id)}/details?checkAssetAvailability=true`)).outfitModel;
  const failed = [];
  const step = async (name, fn) => { try { await fn(); } catch (e) { failed.push(name + (e.detail ? " (" + e.detail + ")" : "")); } };
  if (m.playerAvatarType) await step(L("type d'avatar", "avatar type"), () => avType(m.playerAvatarType));
  await step(L("objets", "items"), () => avSetAssets((m.assets || []).filter((a) => !a.availabilityStatus || a.availabilityStatus === "Available").map(avSlim)));
  if (m.bodyColors) await step(L("couleurs", "colors"), () => avColorsHex(m.bodyColors));
  if (m.scale) await step(L("tailles", "scales"), () => avScales(m.scale));
  if (failed.length) throw new Error(L("Tenue portée en partie. Refusé : ", "Outfit partly worn. Refused: ") + failed.join(", "));
}
async function avOutfitSave(name) {
  await loadMem();
  const clean = String(name || "").trim().slice(0, 25);
  // Roblox refuse une tenue sans nom, et on n'en invente pas. Seule exception : si tu dates tes
  // nouvelles tenues, un nom vide reçoit la date puis son numéro au passage suivant.
  if (!clean && !(mem.opts || {}).outfitDate) throw new Error(L("Donne un nom à la tenue.", "Give the outfit a name."));
  const d = new Date(), pad = (x) => String(x).padStart(2, "0"), stamp = pad(d.getDate()) + "-" + pad(d.getMonth() + 1) + "-" + d.getFullYear();
  const m = await avRead(), me = await getMe();
  const ids = async () => (await avOutfits("")).items.map((x) => String(x.id));
  const before = clean ? new Set(await ids()) : null;
  await avPost("/v4/outfits/create", { outfitDefinition: { updateOutfitModel: { name: clean || stamp, bodyColors: m.bodyColors, scale: m.scales, playerAvatarType: m.playerAvatarType, assets: m.assets.map(avSlim) } } });
  // un nom que tu as choisi ne doit pas être remplacé par le renommage automatique des nouvelles tenues
  const rec = before && mem.outfitSeen && mem.outfitSeen[me.id];
  if (rec) {
    const fresh = (await ids()).filter((i) => !before.has(i));
    await set({ outfitSeen: Object.assign({}, mem.outfitSeen, { [me.id]: Object.assign({}, rec, { ids: rec.ids.concat(fresh) }) }) });
  }
}
// renommer et mettre à jour une tenue : Roblox accepte une modification partielle, le reste n'est pas touché
const avOutfit = (id, body) => api(`${AV}/v3/outfits/${Number(id)}`, { method: "PATCH", body: JSON.stringify(body) });
async function avOutfitRename(id, name) {
  const clean = String(name || "").trim().slice(0, 25);
  if (!clean) throw new Error(L("Donne un nom à la tenue.", "Give the outfit a name."));
  await avOutfit(id, { name: clean });
}
async function avOutfitUpdate(id) {
  const now = await api(`${AV}/v2/avatar/avatar`);
  if (!now || !(now.assets || []).length) throw new Error(L("Ton avatar actuel n'a pas pu être lu.", "Your current avatar could not be read."));
  await avOutfit(id, {
    bodyColor3s: now.bodyColor3s, scale: now.scales, playerAvatarType: now.playerAvatarType,
    assets: now.assets.map((a) => ({ id: a.id, name: a.name, assetType: a.assetType, meta: a.meta })),
  });
}
// « Porté récemment » : la même liste que l'éditeur d'avatar de Roblox
const AV_WORN = {
  Clothing: [2, 11, 12, 64, 65, 66, 67, 68, 69, 70, 71, 72],
  Accessories: [19, 8, 42, 43, 44, 45, 46, 47],
  BodyParts: [17, 18, 27, 28, 29, 30, 31, 41, 76, 77, 79, 88, 89, 90],
  AvatarAnimations: [48, 50, 51, 52, 53, 54, 55, 61],
};
async function avRecent(list, cursor) {
  const u = new URL(`${AV}/v1/avatar-inventory`);
  u.searchParams.set("sortOption", "recentEquipped");
  u.searchParams.set("pageLimit", "50");
  (AV_WORN[list] || []).forEach((type, i) => {
    u.searchParams.set(`itemCategories[${i}].ItemSubType`, type);
    u.searchParams.set(`itemCategories[${i}].ItemType`, "Asset");
  });
  if (cursor) u.searchParams.set("pageToken", cursor);
  const d = await api(u.toString());
  const rows = (d.avatarInventoryItems || []).filter((x) => x.itemId && (x.itemCategory || {}).itemType === 1);
  const icons = await iconsFor("assets", "assetIds", rows.map((x) => x.itemId), "150x150");
  return { next: d.nextPageToken || "", items: rows.map((x) => ({ kind: "asset", id: x.itemId, n: x.itemName || "", i: icons[x.itemId] || "" })) };
}
// la roue des huit emotes
async function avEmotes() {
  const d = await api(`${AV}/v1/emotes`);
  const rows = (Array.isArray(d) ? d : d.data || d.emotes || []).filter((x) => x.assetId);
  const icons = await iconsFor("assets", "assetIds", rows.map((x) => x.assetId), "150x150");
  return { slots: rows.map((x) => ({ id: x.assetId, n: x.assetName || "", position: x.position, i: icons[x.assetId] || "" })) };
}
const avSlot = (v) => { const n = Number(v); if (!(Number.isInteger(n) && n >= 1 && n <= 8)) throw new Error("bad request"); return n; };
async function avHandle(msg) {
  const me = await getMe();
  if (!me) throw new Error(L("non connecté", "not signed in"));
  if (msg.type === "av:state") return avState();
  if (msg.type === "av:items") return String(msg.cat).startsWith("worn:") ? avRecent(String(msg.cat).slice(5), msg.cursor) : pgInventory(me.id, msg.cat, msg.cursor);
  if (msg.type === "av:emotes") return avEmotes();
  if (msg.type === "av:outfits") return avOutfits(msg.cursor);
  if (msg.type === "av:plan") return avPlan(msg);
  const writes = {
    "av:wear": () => avWear(msg), "av:remove": () => avRemove(msg.id), "av:color": () => avColor(msg.color),
    "av:scales": () => avScales(msg.scales), "av:type": () => avType(msg.value), "av:outfit:wear": () => avOutfitWear(msg.id),
    "av:emote:set": () => api(`${AV}/v1/emotes/${Number(msg.id)}/${avSlot(msg.position)}`, { method: "POST" }),
    "av:emote:clear": () => api(`${AV}/v1/emotes/${avSlot(msg.position)}`, { method: "DELETE" }),
    "av:redraw": () => avPost("/v1/avatar/redraw-thumbnail", {}),
    "av:outfit:rename": () => avOutfitRename(msg.id, msg.name), "av:outfit:update": () => avOutfitUpdate(msg.id),
    "av:outfit:save": () => avOutfitSave(msg.name), "av:outfit:delete": () => api(`${AV}/v1/outfits/${Number(msg.id)}/delete`, { method: "POST" }),
  };
  if (!Object.hasOwn(writes, msg.type)) throw new Error("bad request");
  return avQueue(async () => {
    await writes[msg.type]();
    tryAvCache.clear();
    return /^av:outfit:(save|delete|rename|update)$/.test(msg.type) ? {} : { state: await avState() };
  });
}

// ---------- pages Charts, Marketplace, Inventaire et Communautés ----------
let pgCountryMem = "";
async function pgCountry() {
  if (!pgCountryMem) { try { pgCountryMem = String((await api("https://users.roblox.com/v1/users/authenticated/country-code")).countryCode || "").toLowerCase(); } catch (e) {} }
  return /^[a-z]{2}$/.test(pgCountryMem) ? pgCountryMem : "all";
}
async function pgCharts(world) {
  const country = world ? "all" : await pgCountry(), session = crypto.randomUUID(), sorts = [];
  let token = "";
  for (let page = 0; page < 3 && sorts.length < 10; page++) {
    let d;
    try { d = await api(`https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=${session}&device=computer&country=${country}` + (token ? "&sortsPageToken=" + encodeURIComponent(token) : "")); }
    catch (e) { if (!sorts.length) throw e; break; }
    for (const s of d.sorts || []) {
      if (s.contentType !== "Games" || sorts.some((x) => x.id === s.sortId)) continue;
      const games = (s.games || []).filter((g) => !g.isSponsored && g.universeId && g.rootPlaceId).slice(0, 60)
        .map((g) => ({ u: g.universeId, p: g.rootPlaceId, n: g.name, pc: g.playerCount || 0, up: g.totalUpVotes || 0, down: g.totalDownVotes || 0 }));
      if (games.length) sorts.push({ id: s.sortId, name: s.sortDisplayName, games });
    }
    token = d.nextSortsPageToken || "";
    if (!token) break;
  }
  const icons = await iconsFor("games/icons", "universeIds", [...new Set(sorts.flatMap((s) => s.games.map((g) => g.u)))], "256x256");
  for (const s of sorts) for (const g of s.games) g.i = icons[g.u] || "";
  return { sorts };
}
async function pgMenu() {
  const d = await api("https://catalog.roblox.com/v1/search/navigation-menu-items");
  const one = (c) => ({ name: c.name, tax: c.taxonomy || "" });
  return { cats: (d.categories || []).filter((c) => c.name && c.taxonomy).map((c) => Object.assign(one(c), { subs: (c.subcategories || []).filter((s) => s.name && s.taxonomy).map(one) })) };
}
let pgAllMem = "";
async function pgAllTax() {
  if (!pgAllMem) { try { const c = (await pgMenu()).cats.find((x) => x.name === "All"); pgAllMem = (c && c.tax) || ""; } catch (e) { /* sans la catégorie */ } }
  return pgAllMem;
}
const pgCreatorMem = new Map();
// « Créateur » du Marketplace : un pseudo de joueur, sinon le nom d'une communauté (nom exact d'abord)
async function pgCreator(name) {
  const word = String(name || "").trim().slice(0, 50), key = word.toLowerCase();
  if (word.length < 3) return null;
  if (pgCreatorMem.has(key)) return pgCreatorMem.get(key);
  let found = null;
  if (/^[A-Za-z0-9_]{3,20}$/.test(word)) {
    const d = await api("https://users.roblox.com/v1/usernames/users", { method: "POST", body: JSON.stringify({ usernames: [word], excludeBannedUsers: false }) }).catch(() => ({}));
    const u = (d.data || [])[0];
    if (u && u.id) found = { type: 1, id: u.id, name: u.name || word };
  }
  if (!found) {
    const d = await api(`https://groups.roblox.com/v1/groups/search?keyword=${encodeURIComponent(word)}&limit=10&prioritizeExactMatch=true`).catch(() => ({}));
    const rows = (d.data || []).filter((x) => x.id);
    const g = rows.find((x) => String(x.name || "").toLowerCase() === key) || rows[0];
    if (g) found = { type: 2, id: g.id, name: g.name || word };
  }
  if (found) pgCreatorMem.set(key, found);
  return found;
}
async function pgCatalog(q) {
  const u = new URL("https://catalog.roblox.com/v2/search/items/details");
  const gid = Number(q.groupId);
  if (Number.isSafeInteger(gid) && gid > 0) {
    u.searchParams.set("creatorType", 2);
    u.searchParams.set("creatorTargetId", gid);
  } else if (String(q.creator || "").trim()) {
    const c = await pgCreator(q.creator);
    if (!c) return { next: "", items: [], creatorMissing: true };
    u.searchParams.set("creatorType", c.type);
    u.searchParams.set("creatorTargetId", c.id);
  }
  if (q.unavailable) u.searchParams.set("includeNotForSale", "true");
  const int = (v, lo, hi) => (v !== "" && v != null && Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.trunc(Number(v)))) : null);
  u.searchParams.set("limit", "30");
  if (/^[A-Za-z0-9_-]{1,40}$/.test(q.taxonomy || "")) u.searchParams.set("taxonomy", q.taxonomy);
  // sans catégorie, Roblox cherche dans « Tout » : sans ça il ne sort que de vieux objets gratuits
  else { const all = await pgAllTax(); if (all) u.searchParams.set("taxonomy", all); }
  if (q.keyword) u.searchParams.set("keyword", String(q.keyword).slice(0, 60));
  const topics = pgTopicList(q.topics);
  if (topics.length) u.searchParams.set("topics", topics.join(","));
  if (int(q.sortType, 0, 5)) u.searchParams.set("sortType", int(q.sortType, 0, 5));
  u.searchParams.set("salesTypeFilter", int(q.sales, 1, 3) || 1);
  if (int(q.min, 0, 1e9) != null) u.searchParams.set("minPrice", int(q.min, 0, 1e9));
  if (int(q.max, 0, 1e9) != null) u.searchParams.set("maxPrice", int(q.max, 0, 1e9));
  if (q.cursor) u.searchParams.set("cursor", String(q.cursor).slice(0, 2000));
  const d = await api(u.href);
  const rows = (d.data || []).filter((x) => x.id);
  const [a, b] = await Promise.all([
    iconsFor("assets", "assetIds", rows.filter((x) => x.itemType !== "Bundle").map((x) => x.id), "420x420"),
    iconsFor("bundles/thumbnails", "bundleIds", rows.filter((x) => x.itemType === "Bundle").map((x) => x.id), "420x420"),
  ]);
  return {
    next: d.nextPageCursor || "",
    items: rows.map((x) => ({
      id: x.id, bundle: x.itemType === "Bundle", n: x.name || "",
      price: x.priceStatus === "Free" ? 0 : typeof x.price === "number" ? x.price : typeof x.lowestPrice === "number" && x.lowestPrice > 0 ? x.lowestPrice : null,
      creator: x.creatorName || "", verified: !!x.creatorHasVerifiedBadge,
      limited: (x.itemRestrictions || []).some((r) => /limited|collectible/i.test(r)), u: (x.itemRestrictions || []).some((r) => /unique/i.test(r)),
      i: (x.itemType === "Bundle" ? b : a)[x.id] || "", raw: x,
    })),
  };
}
const PG_RECENT = "Hat,HairAccessory,FaceAccessory,NeckAccessory,ShoulderAccessory,FrontAccessory,BackAccessory,WaistAccessory,TShirtAccessory,ShirtAccessory,PantsAccessory,JacketAccessory,SweaterAccessory,ShortsAccessory,LeftShoeAccessory,RightShoeAccessory,DressSkirtAccessory,Shirt,Pants,TShirt,Gear,Face,Head,DynamicHead,EyebrowAccessory,EyelashAccessory";
async function pgInventory(uid, cat, cursor) {
  const c = encodeURIComponent(String(cursor || "").slice(0, 500)), next = c ? "&cursor=" + c : "";
  try {
    if (cat === "badges") {
      const d = await api(`https://badges.roblox.com/v1/users/${uid}/badges?limit=100&sortOrder=Desc${next}`);
      const rows = d.data || [], icons = await iconsFor("badges/icons", "badgeIds", rows.map((x) => x.id), "150x150");
      return { next: d.nextPageCursor || "", items: rows.map((x) => ({ kind: "badge", id: x.id, n: x.displayName || x.name || "", i: icons[x.id] || "" })) };
    }
    if (cat === "passes") {
      const d = await api(`https://apis.roblox.com/game-passes/v1/users/${uid}/game-passes?count=100${cursor ? "&exclusiveStartId=" + Number(cursor) : ""}`);
      const rows = (d.gamePasses || []).map((x) => ({ id: x.gamePassId || x.id, n: x.name || x.displayName || "", price: typeof x.price === "number" ? x.price : null })).filter((x) => x.id);
      const icons = await iconsFor("game-passes", "gamePassIds", rows.map((x) => x.id), "150x150");
      return { next: rows.length === 100 ? String(rows[rows.length - 1].id) : "", items: rows.map((x) => Object.assign(x, { kind: "pass", i: icons[x.id] || "" })) };
    }
    if (cat === "bundles") {
      const d = await api(`https://catalog.roblox.com/v1/users/${uid}/bundles?limit=100&sortOrder=Desc${next}`);
      const rows = d.data || [], icons = await iconsFor("bundles/thumbnails", "bundleIds", rows.map((x) => x.id), "150x150");
      return { next: d.nextPageCursor || "", items: rows.map((x) => ({ kind: "bundle", id: x.id, n: x.name || "", i: icons[x.id] || "" })) };
    }
    // « Récemment ajouté » : tout ce qui se porte, du plus récemment obtenu au plus ancien
    const recent = cat === "recent";
    const type = recent ? 0 : Number(cat);
    if (!recent && !(Number.isSafeInteger(type) && type > 0 && type < 200)) throw new Error("bad request");
    const d = await api(recent
      ? `https://inventory.roblox.com/v2/users/${uid}/inventory?assetTypes=${PG_RECENT}&limit=100&sortOrder=Desc${next}`
      : `https://inventory.roblox.com/v2/users/${uid}/inventory/${type}?limit=100&sortOrder=Desc${next}`);
    const rows = (d.data || []).filter((x) => x.assetId);
    const ids = [...new Set(rows.map((x) => x.assetId))], place = type === 9;
    const [icons, det] = await Promise.all([
      place ? iconsFor("places/gameicons", "placeIds", ids, "150x150") : iconsFor("assets", "assetIds", ids, "150x150"),
      place || !ids.length ? null : api("https://catalog.roblox.com/v1/catalog/items/details", { method: "POST", body: JSON.stringify({ items: ids.map((id) => ({ itemType: "Asset", id })) }) }).catch(() => null),
    ]);
    const info = new Map(((det && det.data) || []).map((x) => [x.id, x]));
    return {
      next: d.nextPageCursor || "",
      items: rows.map((x) => {
        const m = info.get(x.assetId) || {};
        return { kind: place ? "place" : "asset", id: x.assetId, n: x.assetName || x.name || m.name || "", serial: x.serialNumber || 0, creator: m.creatorName || "",
          price: m.priceStatus === "Free" ? 0 : typeof m.price === "number" ? m.price : null, i: icons[x.assetId] || "" };
      }),
    };
  } catch (e) {
    if (e.status === 403) return { private: true, items: [], next: "" };
    throw e;
  }
}
async function pgCommunities(uid) {
  const [d, prim] = await Promise.all([
    api(`https://groups.roblox.com/v1/users/${uid}/groups/roles`),
    api(`https://groups.roblox.com/v1/users/${uid}/groups/primary/role`).catch(() => null),
  ]);
  const rows = (d.data || []).filter((x) => x.group);
  const icons = await iconsFor("groups/icons", "groupIds", rows.map((x) => x.group.id), "150x150");
  const main = prim && prim.group && prim.group.id ? prim.group.id : 0;
  // dates d'arrivée déjà lues ; une communauté quittée est oubliée (si tu y reviens, la date change)
  const all = (await chrome.storage.local.get("joinDates")).joinDates || {}, dates = all[uid] || {};
  const here = new Set(rows.map((x) => String(x.group.id))), gone = Object.keys(dates).filter((g) => !here.has(g));
  if (gone.length && rows.length) { for (const g of gone) delete dates[g]; await chrome.storage.local.set({ joinDates: all }); }
  return { groups: rows.map((x) => ({ since: dates[x.group.id], id: x.group.id, n: x.group.name || "", m: x.group.memberCount || 0, v: !!x.group.hasVerifiedBadge, role: (x.role && x.role.name) || "", own: !!(x.role && x.role.rank === 255), main: x.group.id === main, i: icons[x.group.id] || "" })) };
}

// ---------- fiche d'un objet, page d'une communauté, recherche ----------
const PG_WEAR = new Set([2, 8, 11, 12, 17, 18, 19, 41, 42, 43, 44, 45, 46, 47, 48, 50, 51, 52, 53, 54, 55, 64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77, 78, 79, 88, 89, 90, 92]);
function pgTypeName(t) {
  const n = {
    2: ["T-shirt classique", "Classic T-shirt"], 8: ["Chapeau", "Hat"], 11: ["Chemise classique", "Classic shirt"], 12: ["Pantalon classique", "Classic pants"], 17: ["Tête", "Head"], 18: ["Visage", "Face"], 19: ["Matériel", "Gear"],
    41: ["Cheveux", "Hair"], 42: ["Accessoire visage", "Face accessory"], 43: ["Accessoire cou", "Neck accessory"], 44: ["Accessoire épaules", "Shoulder accessory"], 45: ["Accessoire devant", "Front accessory"], 46: ["Accessoire dos", "Back accessory"], 47: ["Accessoire taille", "Waist accessory"],
    61: ["Emote", "Emote"], 64: ["T-shirt", "T-shirt"], 65: ["Haut", "Shirt"], 66: ["Pantalon", "Pants"], 67: ["Veste", "Jacket"], 68: ["Pull", "Sweater"], 69: ["Short", "Shorts"], 70: ["Chaussure gauche", "Left shoe"], 71: ["Chaussure droite", "Right shoe"], 72: ["Robe ou jupe", "Dress or skirt"], 76: ["Sourcils", "Eyebrows"], 77: ["Cils", "Eyelashes"], 79: ["Tête animée", "Dynamic head"],
  }[t];
  return n ? L(n[0], n[1]) : t >= 48 && t <= 55 || t === 78 ? L("Animation", "Animation") : "";
}
async function pgItem(id, bundle) {
  const me = await getMe();
  const d = await api(`https://catalog.roblox.com/v1/catalog/items/${id}/details?itemType=${bundle ? "Bundle" : "Asset"}`);
  if (!d || !d.id) throw new Error(L("introuvable", "not found"));
  const [icons, fav] = await Promise.all([
    bundle ? iconsFor("bundles/thumbnails", "bundleIds", [id], "420x420") : iconsFor("assets", "assetIds", [id], "420x420"),
    me ? api(`https://catalog.roblox.com/v1/favorites/users/${me.id}/${bundle ? "bundles" : "assets"}/${id}/favorite`).catch(() => null) : null,
  ]);
  const limited = (d.itemRestrictions || []).some((r) => /limited|collectible/i.test(r));
  const unique = (d.itemRestrictions || []).some((r) => /unique/i.test(r));
  const off = !!d.isOffSale || d.priceStatus === "Off Sale";
  return {
    n: d.name || "", desc: d.description || "", i: icons[id] || "",
    price: d.priceStatus === "Free" ? 0 : !off && typeof d.price === "number" ? d.price : null,
    lowest: Number(d.lowestPrice) || 0, limited, unique, units: typeof d.unitsAvailableForConsumption === "number" ? d.unitsAvailableForConsumption : null,
    owned: !!d.owned, buyable: !!d.isPurchasable && !(d.owned && !limited),
    wearable: bundle || PG_WEAR.has(Number(d.assetType)),
    creator: d.creatorName || "", creatorId: Number(d.creatorTargetId) || 0, creatorGroup: d.creatorType === "Group", verified: !!d.creatorHasVerifiedBadge,
    favorites: Number(d.favoriteCount) || 0, fav: !!(fav && fav.created),
    type: bundle ? L("Pack", "Bundle") : pgTypeName(Number(d.assetType)), created: d.itemCreatedUtc || "",
    assetType: bundle ? 0 : Number(d.assetType) || 0, cid: d.collectibleItemId || "", resellers: !!d.hasResellers,
    category: (d.taxonomy || []).map((x) => x.taxonomyName).filter(Boolean).join(", "),
    parts: await pgParts(d.bundledItems),
    raw: d,
  };
}
async function pgParts(list) {
  const rows = (list || []).filter((x) => x.type === "Asset" && x.id).slice(0, 30);
  if (!rows.length) return [];
  const icons = await iconsFor("assets", "assetIds", rows.map((x) => x.id), "150x150");
  return rows.map((x) => ({ id: x.id, n: x.name || "", i: icons[x.id] || "" }));
}
const pgTopicList = (v) => (Array.isArray(v) ? v : []).map((x) => String(x).replace(/,/g, " ").trim().slice(0, 40)).filter(Boolean).slice(0, 8);
// boutique : mots-clés sous les filtres, prix et revendeurs, recommandations, images du panier (rien n'est modifié)
async function pgShop(msg) {
  const soft = (p) => p.catch(() => null);
  if (msg.type === "page:topics") {
    const d = await api("https://catalog.roblox.com/v1/topic/get-topics", { method: "POST", body: JSON.stringify({ maxResult: 40, items: (Array.isArray(msg.items) ? msg.items : []).slice(0, 30).filter((x) => x && Number(x.id) > 0).map((x) => ({ itemType: x.type === "Bundle" ? "Bundle" : "Asset", id: Number(x.id) })), selectTopics: pgTopicList(msg.selected) }) });
    return { topics: (d.topics || []).map((x) => ({ n: x.displayName || x.originalTopicName || "" })).filter((x) => x.n) };
  }
  if (msg.type === "page:resale") {
    const cid = String(msg.cid || "");
    if (!/^[0-9a-f-]{36}$/i.test(cid)) throw new Error("bad request");
    const [rd, md, rs] = await Promise.all([
      soft(api(`https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resale-data`)),
      soft(api("https://apis.roblox.com/marketplace-items/v1/items/details", { method: "POST", body: JSON.stringify({ itemIds: [cid] }) })),
      soft(api(`https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resellers?limit=10`)),
    ]);
    const pts = (list) => (list || []).map((p) => [Date.parse(p.date), Number(p.value) || 0]).filter((p) => p[0]);
    const info = (Array.isArray(md) && md[0]) || {};
    return {
      price: pts(rd && rd.priceDataPoints), volume: pts(rd && rd.volumeDataPoints), average: (rd && rd.recentAveragePrice) || 0,
      sold: Number(info.assetStock) || 0, original: typeof info.price === "number" ? info.price : null,
      sellers: ((rs && rs.data) || []).filter((x) => x.seller).map((x) => ({ price: x.price || 0, serial: x.serialNumber || 0, instance: x.collectibleItemInstanceId || "", id: x.seller.sellerId || 0, n: x.seller.name || "", group: x.seller.sellerType === "Group", verified: !!x.seller.hasVerifiedBadge })),
    };
  }
  if (msg.type === "page:recs") {
    const id = Number(msg.id), type = Number(msg.assetType);
    if (!(Number.isSafeInteger(id) && id > 0 && Number.isSafeInteger(type) && type > 0)) throw new Error("bad request");
    const d = await api(`https://catalog.roblox.com/v2/recommendations/assets?assetId=${id}&assetTypeId=${type}&numItems=7`);
    const ids = (d.data || []).filter((x) => Number(x) > 0).slice(0, 12);
    if (!ids.length) return { items: [] };
    const [det, icons] = await Promise.all([
      api("https://catalog.roblox.com/v1/catalog/items/details", { method: "POST", body: JSON.stringify({ items: ids.map((x) => ({ itemType: "Asset", id: x })) }) }),
      iconsFor("assets", "assetIds", ids, "150x150"),
    ]);
    return { items: (det.data || []).map((x) => ({ id: x.id, n: x.name || "", price: x.priceStatus === "Free" ? 0 : typeof x.price === "number" ? x.price : Number(x.lowestPrice) || null, creator: x.creatorName || "", verified: !!x.creatorHasVerifiedBadge, i: icons[x.id] || "" })) };
  }
  if (msg.type === "page:thumbs") {
    const list = (Array.isArray(msg.items) ? msg.items : []).filter((x) => x && Number(x.id) > 0).slice(0, 40);
    const [a, b] = await Promise.all([
      iconsFor("assets", "assetIds", list.filter((x) => x.type !== "Bundle").map((x) => Number(x.id)), "150x150"),
      iconsFor("bundles/thumbnails", "bundleIds", list.filter((x) => x.type === "Bundle").map((x) => Number(x.id)), "150x150"),
    ]);
    const icons = {};
    for (const x of list) icons[(x.type === "Bundle" ? "Bundle" : "Asset") + x.id] = (x.type === "Bundle" ? b : a)[x.id] || "";
    return { icons };
  }
  throw new Error("bad request");
}
async function pgFav(id, bundle, on) {
  const me = await getMe();
  if (!me) throw new Error(L("non connecté", "not signed in"));
  await api(`https://catalog.roblox.com/v1/favorites/users/${me.id}/${bundle ? "bundles" : "assets"}/${id}/favorite`, { method: on ? "POST" : "DELETE" });
  return {};
}
async function pgGroup(id) {
  const me = await getMe();
  const [g, games, roles, icons, membership] = await Promise.all([
    api(`https://groups.roblox.com/v1/groups/${id}`),
    api(`https://games.roblox.com/v2/groups/${id}/games?limit=50&sortOrder=Desc&accessFilter=2`).catch(() => null),
    me ? api(`https://groups.roblox.com/v1/users/${me.id}/groups/roles`).catch(() => null) : null,
    iconsFor("groups/icons", "groupIds", [id], "150x150"),
    me ? api(`https://groups.roblox.com/v1/groups/${id}/membership`).catch(() => null) : null,
  ]);
  if (!g || !g.id) throw new Error(L("introuvable", "not found"));
  const rows = ((games && games.data) || []).filter((x) => x.id && x.rootPlace);
  const ids = rows.map((x) => x.id).slice(0, 50).join(",");
  const soft = (p) => p.catch(() => null);
  const [thumbs, votes, live, pay, links, allies, roleList] = await Promise.all([
    iconsFor("games/icons", "universeIds", rows.map((x) => x.id), "256x256"),
    ids ? soft(api(`https://games.roblox.com/v1/games/votes?universeIds=${ids}`)) : null,
    ids ? soft(api(`https://games.roblox.com/v1/games?universeIds=${ids}`)) : null,
    soft(api(`https://groups.roblox.com/v1/groups/${id}/payouts`)),
    soft(api(`https://groups.roblox.com/v1/groups/${id}/social-links`)),
    soft(api(`https://groups.roblox.com/v1/groups/${id}/relationships/allies?model.startRowIndex=0&model.maxRows=12`)),
    soft(api(`https://groups.roblox.com/v1/groups/${id}/roles`)),
  ]);
  const vote = {}, play = {};
  for (const x of (votes && votes.data) || []) vote[x.id] = x;
  for (const x of (live && live.data) || []) play[x.id] = x;
  const payRows = ((pay && pay.data) || []).filter((x) => x.user && x.user.userId).slice(0, 12);
  const payHeads = await iconsFor("users/avatar-headshot", "userIds", payRows.map((x) => x.user.userId), "150x150");
  // le rôle de chacun, seulement s'ils sont peu nombreux (un appel par personne)
  const payRole = {};
  if (payRows.length && payRows.length <= 8) {
    await Promise.all(payRows.map(async (x) => {
      const r = await soft(api(`https://groups.roblox.com/v1/users/${x.user.userId}/groups/roles`));
      const m = r && (r.data || []).find((y) => y.group && y.group.id === id);
      if (m && m.role) payRole[x.user.userId] = m.role.name || "";
    }));
  }
  const allyRows = ((allies && allies.relatedGroups) || []).filter((x) => x.id).slice(0, 12);
  const allyIcons = allyRows.length ? await iconsFor("groups/icons", "groupIds", allyRows.map((x) => x.id), "150x150") : {};
  const mine = ((roles && roles.data) || []).find((x) => x.group && x.group.id === id);
  const shout = g.shout && g.shout.body ? g.shout : null;
  return {
    n: g.name || "", desc: g.description || "", members: g.memberCount || 0, open: !!g.publicEntryAllowed, verified: !!g.hasVerifiedBadge,
    owner: (g.owner && (g.owner.displayName || g.owner.username)) || "", ownerId: (g.owner && g.owner.userId) || 0,
    role: (mine && mine.role && mine.role.name) || "", i: icons[id] || "",
    shout: shout ? shout.body : "", shoutBy: (shout && shout.poster && shout.poster.displayName) || "", shoutAt: (shout && shout.updated) || "",
    games: rows.map((x) => {
      const v = vote[x.id], up = (v && v.upVotes) || 0, down = (v && v.downVotes) || 0;
      return { p: x.rootPlace.id, n: x.name || "", visits: x.placeVisits || 0, i: thumbs[x.id] || "", like: up + down ? Math.round((up / (up + down)) * 100) : -1, playing: (play[x.id] && play[x.id].playing) || 0 };
    }),
    pay: payRows.map((x) => ({ id: x.user.userId, n: x.user.displayName || x.user.username || "", pct: Number(x.percentage) || 0, role: payRole[x.user.userId] || "", i: payHeads[x.user.userId] || "" })),
    links: ((links && links.data) || []).filter((x) => x.url && /^https?:\/\//i.test(x.url)).slice(0, 8).map((x) => ({ t: x.title || x.type || "", u: x.url })),
    allies: allyRows.map((x) => ({ id: x.id, n: x.name || "", m: x.memberCount || 0, i: allyIcons[x.id] || "" })),
    roles: ((roleList && roleList.roles) || []).filter((x) => x.id && x.rank > 0).sort((a, b) => b.rank - a.rank).map((x) => ({ id: x.id, n: x.name || "", m: x.memberCount || 0, rank: x.rank })),
    rank: (mine && mine.role && mine.role.rank) || 0,
    ...pgRights(membership),
  };
}
// ce que Roblox propose dans le menu « ⋯ » d'une communauté dépend de ton rôle
function pgRights(m) {
  const rank = (m && m.userRole && m.userRole.role && m.userRole.role.rank) || 0;
  const perms = (m && m.permissions) || {};
  const any = ["groupMembershipPermissions", "groupManagementPermissions", "groupEconomyPermissions"]
    .some((k) => Object.entries(perms[k] || {}).some(([name, v]) => v === true && !/^view(GroupPayouts|Analytics)$/.test(name)));
  const can = perms.groupMembershipPermissions || {};
  return { member: rank > 0, primary: !!(m && m.isPrimary), manage: rank === 255 || any, canAccept: !!can.inviteMembers, canRank: !!can.changeRank, canKick: !!can.removeMembers, canShout: !!(perms.groupPostsPermissions && perms.groupPostsPermissions.postToStatus) };
}
async function pgGroupAct(id, act) {
  const me = await getMe();
  if (!me) throw new Error(L("non connecté", "not signed in"));
  const G = "https://groups.roblox.com/v1";
  if (act === "primary") await api(`${G}/user/groups/primary`, { method: "POST", body: JSON.stringify({ groupId: id }) });
  else if (act === "unprimary") await api(`${G}/user/groups/primary`, { method: "DELETE" });
  else if (act === "leave") await api(`${G}/groups/${id}/users/${me.id}`, { method: "DELETE" });
  else throw new Error("bad request");
  return {};
}
// ---------- actions faites depuis nos pages (chacune seulement sur un clic) ----------
async function actBuy(me, id, msg) {
  const price = Number(msg.price);
  if (!(Number.isSafeInteger(price) && price >= 0)) throw new Error("bad request");
  const changed = () => new Error(L("Le prix a changé : recharge la page avant d'acheter.", "The price changed: reload the page before buying."));
  const unsold = () => new Error(L("Cet objet n'est plus en vente.", "This item is no longer on sale."));
  // réponse sans « purchased » : on ne sait pas, donc on ne dit ni « acheté » ni « refusé »
  const done = (r) => {
    if (r && r.purchased) return {};
    if (!r || r.purchased !== false) throw new Error(L("Réponse inattendue de Roblox. Vérifie ton inventaire avant de réessayer.", "Unexpected answer from Roblox. Check your inventory before retrying."));
    throw new Error(r.errorMessage || r.errorMsg || r.reason || L("Roblox a refusé l'achat.", "Roblox refused the purchase."));
  };
  const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body) });
  // ancien circuit : un produit, un vendeur
  const product = async (productId, sellPrice, seller) => {
    if (sellPrice !== price) throw changed();
    if (!productId) throw unsold();
    return done(await post(`https://economy.roblox.com/v1/purchases/products/${productId}`, { expectedCurrency: 1, expectedPrice: price, expectedSellerId: seller }));
  };
  // objets « collectibles » (dont les Limited) : achat neuf, ou à un revendeur
  const collectible = async (cid) => {
    const M = "https://apis.roblox.com/marketplace-sales/v1/item/" + cid;
    const base = { collectibleItemId: cid, expectedCurrency: 1, expectedPrice: price, expectedPurchaserId: me.id, expectedPurchaserType: "User", idempotencyKey: crypto.randomUUID() };
    if (msg.resale) {
      const list = ((await api(M + "/resellers?limit=100")) || {}).data || [];
      const x = list.find((r) => (msg.instance ? r.collectibleItemInstanceId === msg.instance : r.price === price));
      if (!x || x.price !== price || !x.seller) throw changed();
      return done(await post(M + "/purchase-resale", Object.assign(base, { collectibleItemInstanceId: x.collectibleItemInstanceId, collectibleProductId: x.collectibleProductId, expectedSellerId: x.seller.sellerId, expectedSellerType: x.seller.sellerType || "User" })));
    }
    const it = ((await post("https://apis.roblox.com/marketplace-items/v1/items/details", { itemIds: [cid] })) || [])[0];
    if (!it) throw unsold();
    if ((it.price || 0) !== price) throw changed();
    return done(await post(M + "/purchase-item", Object.assign(base, { collectibleProductId: it.collectibleProductId, expectedSellerId: it.creatorId, expectedSellerType: it.creatorType || "User" })));
  };
  if (msg.kind === "pass") {
    const p = await api(`https://apis.roblox.com/game-passes/v1/game-passes/${id}/product-info`);
    if (!p || !p.IsForSale || !p.ProductId) throw unsold();
    if ((p.PriceInRobux || 0) !== price) throw changed();
    // les pass ont leur propre adresse d'achat (celle qu'utilise la page de Roblox)
    return done(await post(`https://apis.roblox.com/game-passes/v1/game-passes/${p.ProductId}/purchase`, { expectedCurrency: 1, expectedPrice: price, expectedSellerId: p.Creator && p.Creator.Id }));
  }
  if (msg.kind === "game") {
    const d = (((await api(`https://games.roblox.com/v1/games/games-product-info?universeIds=${id}`)) || {}).data || [])[0];
    if (!d || !d.isForSale || !d.productId) throw unsold();
    return product(d.productId, d.price || 0, d.sellerId);
  }
  if (msg.kind === "bundle") {
    const c = await api(`https://catalog.roblox.com/v1/catalog/items/${id}/details?itemType=Bundle`);
    if (c && c.collectibleItemId) return collectible(c.collectibleItemId);
    const d = await api(`https://catalog.roblox.com/v1/bundles/${id}/details`), p = (d && d.product) || {};
    if (!(p.isForSale || p.isPublicDomain)) throw unsold();
    return product(p.id, p.isPublicDomain ? 0 : p.priceInRobux, d.creator && d.creator.id);
  }
  if (msg.kind !== "asset") throw new Error("bad request");
  const info = await api(`https://economy.roblox.com/v2/assets/${id}/details`);
  if (info && info.CollectibleItemId) return collectible(info.CollectibleItemId);
  if (!info || !(info.IsForSale || info.IsPublicDomain)) throw unsold();
  return product(info.ProductId, info.IsPublicDomain ? 0 : info.PriceInRobux, info.Creator && info.Creator.Id);
}
async function actHandle(msg) {
  const me = await getMe();
  if (!me) throw new Error(L("non connecté", "not signed in"));
  if (msg.type === "act:since") return together("since:" + me.id, () => actSince(me.id));
  // « me prévenir » d'un événement : son numéro dépasse ce qu'un nombre sait garder, il reste en texte
  if (msg.type === "act:rsvp") {
    if (!/^[0-9]{1,24}$/.test(String(msg.id))) throw new Error("bad request");
    await api(`https://apis.roblox.com/virtual-events/v1/virtual-events/${msg.id}/rsvps`, { method: "POST", body: JSON.stringify({ rsvpStatus: msg.on ? "going" : "notGoing" }) });
    for (const [k] of gpMoreCache) gpMoreCache.delete(k);
    return {};
  }
  const id = Number(msg.id);
  if (!(Number.isSafeInteger(id) && id > 0)) throw new Error("bad request");
  const post = (url, body) => api(url, { method: "POST", body: JSON.stringify(body || {}) });
  if (msg.type === "act:buy") return actBuy(me, id, msg);
  if (/^act:(g|forum)-/.test(msg.type)) return actGroup(me, id, msg);
  if (msg.type === "act:trade-send") return actTradeSend(me, id, msg);
  if (msg.type === "act:trade-load") {
    const [them, can, mine, theirs] = await Promise.all([
      api(`https://users.roblox.com/v1/users/${id}`),
      api(`https://trades.roblox.com/v1/users/${id}/can-trade-with`).catch(() => null),
      actTradeItems(me.id),
      actTradeItems(id).catch(() => []),
    ]);
    return { name: them.displayName || them.name || "", can: !can || !!can.canTrade, why: (can && can.status) || "", mine, theirs };
  }
  const G = "https://games.roblox.com/v1";
  if (msg.type === "act:gameprice") {
    const d = (((await api(`${G}/games/games-product-info?universeIds=${id}`)) || {}).data || [])[0] || {};
    return { price: d.isForSale ? Number(d.price) || 0 : 0 };
  }
  // serveurs privés (id : le lieu pour la liste, l'univers pour créer, le serveur pour le reste)
  if (msg.type === "act:ps-list") {
    const d = await api(`${G}/games/${id}/private-servers?limit=50`);
    return { me: me.id, items: (d.data || []).filter((x) => x.vipServerId).map((x) => ({ id: x.vipServerId, name: x.name || "", code: x.accessCode || "", owner: (x.owner && (x.owner.displayName || x.owner.name)) || "", ownerId: (x.owner && x.owner.id) || 0, n: x.playing || 0, max: x.maxPlayers || 0 })) };
  }
  if (msg.type === "act:ps-get") {
    const d = await api(`${G}/vip-servers/${id}`);
    return { name: d.name || "", active: d.active !== false, link: d.link || "", friends: !!(d.permissions && d.permissions.friendsAllowed) };
  }
  if (msg.type === "act:ps-create") {
    const name = String(msg.name || "").trim().slice(0, 50), price = Number(msg.price);
    if (!name || !(Number.isSafeInteger(price) && price >= 0)) throw new Error("bad request");
    await post(`${G}/games/vip-servers/${id}`, { name, expectedPrice: price, idempotencyKey: crypto.randomUUID() });
    return {};
  }
  if (msg.type === "act:ps-set") {
    const patch = (url, body) => api(url, { method: "PATCH", body: JSON.stringify(body) });
    if (typeof msg.friends === "boolean") await patch(`${G}/vip-servers/${id}/permissions`, { friendsAllowed: msg.friends });
    else if (typeof msg.active === "boolean") await patch(`${G}/vip-servers/${id}`, { active: msg.active });
    else if (msg.newLink) await patch(`${G}/vip-servers/${id}`, { newJoinCode: true });
    else if (String(msg.name || "").trim()) await patch(`${G}/vip-servers/${id}`, { name: String(msg.name).trim().slice(0, 50) });
    else throw new Error("bad request");
    return {};
  }
  if (msg.type === "act:collect") await post(`https://inventory.roblox.com/v1/collections/items/${msg.bundle ? "bundle" : "asset"}/${id}`);
  else if (msg.type === "act:trust") await post(`https://friends.roblox.com/v1/users/${id}/send-trusted-friend-request`);
  else if (msg.type === "act:archive") await post(`https://privatemessages.roblox.com/v1/messages/${msg.undo ? "unarchive" : "archive"}`, { messageIds: [id] });
  else if (msg.type === "act:trade" && (msg.action === "accept" || msg.action === "decline")) await post(`https://trades.roblox.com/v1/trades/${id}/${msg.action}`);
  else if (msg.type === "act:join") await post(`https://groups.roblox.com/v1/groups/${id}/users`);
  else if (msg.type === "act:name") {
    const name = String(msg.name || "").trim();
    if (name.length < 3 || name.length > 20) throw new Error(L("Le nom doit faire 3 à 20 caractères.", "The name must be 3 to 20 characters."));
    await api(`https://users.roblox.com/v1/users/${me.id}/display-names`, { method: "PATCH", body: JSON.stringify({ newDisplayName: name }) });
    profFastCache.delete(me.id); profExtraCache.delete(me.id);
  } else throw new Error("bad request");
  return {};
}
// ---------- communauté : forum et gestion ----------
// le texte d'un message du forum (Roblox le range dans un petit arbre)
function forumText(c) {
  if (!c) return "";
  if (c.plainText) return String(c.plainText);
  if (c.markdown) return String(c.markdown);
  try {
    const walk = (n) => (typeof n.text === "string" ? n.text : (n.children || []).map(walk).join(""));
    const doc = typeof c.slate === "string" ? JSON.parse(c.slate) : c.slate;
    return ((doc && doc.children) || []).map(walk).join("\n");
  } catch (e) { return ""; }
}
async function forumRows(list) {
  const who = list.map((x) => x.createdBy).filter((x) => x > 0);
  const missing = [...new Set(list.filter((x) => !(x.creatorInfo && x.creatorInfo.displayName) && x.createdBy > 0).map((x) => x.createdBy))];
  const names = {};
  if (missing.length) {
    const d = await api("https://users.roblox.com/v1/users", { method: "POST", body: JSON.stringify({ userIds: missing.slice(0, 100), excludeBannedUsers: false }) }).catch(() => null);
    for (const u of (d && d.data) || []) names[u.id] = u.displayName || u.name;
  }
  const heads = await headsOf(who);
  return list.map((x) => {
    const info = x.creatorInfo || {};
    return { by: info.displayName || x.creatorDisplayName || names[x.createdBy] || "?", role: info.groupRoleName || "", i: heads[x.createdBy] || "", when: x.createdAt || "", text: forumText(x.content) };
  });
}
async function actGroup(me, id, msg) {
  const G = "https://groups.roblox.com/v1/groups/" + id;
  const send = (method, url, body) => api(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = (max) => String(msg.text || "").slice(0, max);
  const user = () => { const u = Number(msg.user); if (!(Number.isSafeInteger(u) && u > 0)) throw new Error("bad request"); return u; };
  const uuid = (v) => { if (!/^[\w-]{1,64}$/.test(String(v || ""))) throw new Error("bad request"); return String(v); };
  const cur = msg.cursor ? "&cursor=" + encodeURIComponent(String(msg.cursor).slice(0, 500)) : "";
  const t = msg.type;
  if (t === "act:forum-cats") {
    const d = await api(G + "/forums");
    return { items: (d.data || []).filter((x) => !x.archivedAt).map((x) => ({ id: x.id, name: x.name || "" })) };
  }
  if (t.startsWith("act:forum-")) {
    const F = G + "/forums/" + uuid(msg.cat);
    if (t === "act:forum-posts") {
      const d = await api(F + "/posts?includeCommentCount=true&limit=25&sortOrder=Desc" + cur);
      const list = d.data || [], rows = await forumRows(list.map((p) => Object.assign({}, p.firstComment, { createdBy: (p.firstComment && p.firstComment.createdBy) || p.createdBy, createdAt: p.createdAt })));
      return { next: d.nextPageCursor || "", items: list.map((p, i) => Object.assign(rows[i], { first: (p.firstComment && p.firstComment.id) || "", id: p.id, title: p.name || p.nameToDisplay || "", comments: p.commentCount || 0, pinned: !!p.isPinned, locked: !!p.isLocked })) };
    }
    if (t === "act:forum-comments") {
      const d = await api(F + "/posts/" + uuid(msg.post) + "/comments?limit=25&sortOrder=Asc" + cur);
      const list = (d.data || []).filter((x) => !x.deletedAt), rows = await forumRows(list);
      return { next: d.nextPageCursor || "", items: list.map((x, i) => Object.assign(rows[i], { id: x.id, thread: x.threadId || "", replies: x.threadCommentCount || 0 })) };
    }
    if (!text(2000).trim()) throw new Error("bad request");
    if (t === "act:forum-post") {
      const title = String(msg.title || "").trim().slice(0, 100);
      if (!title) throw new Error("bad request");
      await send("POST", F + "/posts", { title, content: text(2000) });
    } else if (t === "act:forum-reply") await send("POST", F + "/posts/" + uuid(msg.post) + "/comments", { content: text(2000) });
    else throw new Error("bad request");
    return {};
  }
  if (t === "act:g-shout") await send("PATCH", G + "/status", { message: text(255) });
  else if (t === "act:g-desc") await send("PATCH", G + "/description", { description: text(1000) });
  else if (t === "act:g-settings") return { approval: !!(await api(G + "/settings")).isApprovalRequired };
  else if (t === "act:g-approval") await send("PATCH", G + "/settings", { isApprovalRequired: !!msg.on });
  else if (t === "act:g-requests") {
    const d = await api(G + "/join-requests?limit=50&sortOrder=Desc");
    const list = (d.data || []).filter((x) => x.requester && x.requester.userId);
    const heads = await headsOf(list.map((x) => x.requester.userId));
    return { items: list.map((x) => ({ id: x.requester.userId, n: x.requester.displayName || x.requester.username || "", i: heads[x.requester.userId] || "", when: x.created || "" })) };
  } else if (t === "act:g-request") await send(msg.accept ? "POST" : "DELETE", G + "/join-requests/users/" + user());
  else if (t === "act:g-find") {
    const name = String(msg.name || "").trim();
    if (!name) throw new Error(L("Écris un pseudo.", "Type a username."));
    const d = await send("POST", "https://users.roblox.com/v1/usernames/users", { usernames: [name], excludeBannedUsers: false });
    const u = d && d.data && d.data[0];
    if (!u) throw new Error(L("Joueur introuvable.", "Player not found."));
    const roles = await api(`https://groups.roblox.com/v1/users/${u.id}/groups/roles`);
    const mine = (roles.data || []).find((x) => x.group && x.group.id === id);
    if (!mine) throw new Error(L("Ce joueur n'est pas dans la communauté.", "This player isn't in the community."));
    const heads = await headsOf([u.id]);
    return { user: u.id, n: u.displayName || u.name, i: heads[u.id] || "", role: mine.role.id, roleName: mine.role.name || "" };
  } else if (t === "act:g-rank") {
    const role = Number(msg.role);
    if (!(Number.isSafeInteger(role) && role > 0)) throw new Error("bad request");
    await send("PATCH", G + "/users/" + user(), { roleId: role });
  } else if (t === "act:g-kick") await send("DELETE", G + "/users/" + user());
  else if (t === "act:g-owner") await send("POST", G + "/change-owner", { userId: user() });
  else throw new Error("bad request");
  return {};
}
// ---------- proposer un échange ----------
async function actTradeItems(id) {
  const out = [];
  let cursor = "";
  for (let i = 0; i < 4; i++) {
    const d = await api(`https://trades.roblox.com/v2/users/${id}/tradableitems?limit=100&sortBy=CreationTime&sortOrder=Desc` + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    for (const x of d.items || []) {
      for (const y of x.instances || []) {
        const target = y.itemTarget || x.itemTarget || {};
        out.push({ inst: y.collectibleItemInstanceId, n: y.itemName || x.itemName || "", serial: y.serialNumber || 0, rap: y.recentAveragePrice || 0, hold: !!y.isOnHold, asset: Number(target.targetId) || 0, bundle: String(target.itemType) === "Bundle" });
      }
    }
    cursor = d.nextPageCursor || "";
    if (!cursor) break;
  }
  const pick = (b) => out.filter((x) => x.bundle === b && x.asset).map((x) => x.asset);
  const [a, b] = await Promise.all([iconsFor("assets", "assetIds", [...new Set(pick(false))], "150x150"), iconsFor("bundles/thumbnails", "bundleIds", [...new Set(pick(true))], "150x150")]);
  for (const x of out) x.i = (x.bundle ? b[x.asset] : a[x.asset]) || "";
  return out;
}
async function actTradeSend(me, id, msg) {
  const list = (v) => {
    const l = Array.isArray(v) ? [...new Set(v.map(String))] : [];
    if (l.length < 1 || l.length > 4 || !l.every((x) => /^[\w-]{1,64}$/.test(x))) throw new Error(L("Choisis de 1 à 4 objets de chaque côté.", "Pick 1 to 4 items on each side."));
    return l;
  };
  const robux = (v) => { const n = Number(v || 0); if (!(Number.isSafeInteger(n) && n >= 0)) throw new Error("bad request"); return n; };
  const body = { senderOffer: { userId: me.id, robux: robux(msg.giveRobux), collectibleItemInstanceIds: list(msg.give) }, recipientOffer: { userId: id, robux: robux(msg.getRobux), collectibleItemInstanceIds: list(msg.get) } };
  const counter = Number(msg.counter) || 0;
  await api("https://trades.roblox.com/v2/trades/" + (Number.isSafeInteger(counter) && counter > 0 ? counter + "/counter" : "send"), { method: "POST", body: JSON.stringify(body) });
  return {};
}
// Roblox demande parfois un captcha ou un code : seule sa propre fenêtre peut l'afficher
// ---------- depuis quand tu es dans chacune de tes communautés ----------
// Roblox ne donne cette date qu'à une « clé API ». On en crée une temporaire (lecture seule), on lit les
// dates, puis on la supprime : rien ne reste sur le compte. Seulement sur ton clic.
const KEYS = "https://apis.roblox.com/cloud-authentication/v1";
const KEY_NAME = "Roblox Tracker (temporaire)";
let keyRule = null;
function asRobloxSite() {
  if (!keyRule) {
    keyRule = chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [2],
      addRules: [{
        id: 2, priority: 1,
        action: { type: "modifyHeaders", requestHeaders: [
          { header: "origin", operation: "set", value: "https://www.roblox.com" },
          { header: "referer", operation: "set", value: "https://www.roblox.com/" },
        ] },
        condition: { urlFilter: "||apis.roblox.com/cloud-authentication/", resourceTypes: ["xmlhttprequest"], initiatorDomains: [chrome.runtime.id], tabIds: [chrome.tabs.TAB_ID_NONE] },
      }],
    }).catch((e) => { keyRule = null; throw e; });
  }
  return keyRule;
}
const keyDrop = (id) => api(`${KEYS}/apiKey/${encodeURIComponent(id)}`, { method: "DELETE" });
// date d'arrivée dans une communauté : un nombre, 0 si Roblox la cache
async function readSince(gid, uid, secret) {
  const url = `https://apis.roblox.com/cloud/v2/groups/${gid}/memberships?maxPageSize=10&filter=${encodeURIComponent(`user == 'users/${uid}'`)}`;
  let last = "";
  for (let i = 0; i < 6; i++) {
    const res = await fetch(url, { headers: { Accept: "application/json", "x-api-key": secret }, credentials: "omit", signal: AbortSignal.timeout(12000) });
    const d = await res.json().catch(() => null);
    if (res.ok) { const m = ((d && d.groupMemberships) || [])[0]; return (m && Date.parse(m.createTime)) || 0; }
    last = "HTTP " + res.status + " " + String((d && ((d.errors && d.errors[0] && d.errors[0].message) || d.message)) || "").slice(0, 120);
    // une clé toute neuve met quelques secondes à être acceptée ; 429 : Roblox demande de ralentir
    const fresh = res.status === 401 || (res.status === 403 && /authentication|api key/i.test(last));
    if (!fresh && res.status !== 429) break;
    await new Promise((ok) => setTimeout(ok, res.status === 429 ? Math.min(Number(res.headers.get("retry-after")) || 5, 30) * 1000 : 1500));
  }
  const e = new Error(last);
  e.hidden = /^HTTP (403|404)/.test(last) && !/authentication|api key/i.test(last);
  throw e;
}
async function actSince(uid) {
  const [stored, mine] = await Promise.all([
    chrome.storage.local.get(["joinDates", "sinceKey"]),
    api(`https://groups.roblox.com/v1/users/${uid}/groups/roles`),
  ]);
  const all = stored.joinDates || {}, dates = Object.assign({}, all[uid]);
  const todo = (mine.data || []).filter((x) => x.group).map((x) => x.group.id).filter((g) => dates[g] === undefined);
  if (!todo.length && !stored.sinceKey) return { read: 0 };
  await asRobloxSite();
  // une clé restée d'une fois précédente (Chrome fermé en plein milieu…) est supprimée d'abord
  if (stored.sinceKey) { try { await keyDrop(stored.sinceKey); } catch (e) { if (e.status !== 404 && e.status !== 400) throw e; } await chrome.storage.local.remove("sinceKey"); }
  if (!todo.length) return { read: 0 };
  const made = await api(`${KEYS}/apiKey`, { method: "POST", body: JSON.stringify({ cloudAuthUserConfiguredProperties: {
    name: KEY_NAME, description: "Temporaire : dates d'arrivée dans tes communautés. Supprimée aussitôt après.",
    isEnabled: true, allowedCidrs: ["0.0.0.0/0"], scopes: [{ scopeType: "user.inventory-item", targetParts: ["*"], operations: ["read"] }],
  } }) });
  const kid = made && made.cloudAuthInfo && made.cloudAuthInfo.id, secret = made && made.apikeySecret;
  if (kid) await chrome.storage.local.set({ sinceKey: kid });
  let read = 0, hidden = 0, fail = "", left = false;
  try {
    if (!kid || !secret) throw new Error(L("Roblox n'a pas donné de clé.", "Roblox didn't return a key."));
    for (const g of todo) {
      try { dates[g] = await readSince(g, uid, secret); read++; }
      catch (e) {
        fail = e.message;
        if (e.hidden) hidden++; else if (!read) break;
        if (e.hidden) dates[g] = 0;
      }
    }
  } finally {
    if (kid) { try { await keyDrop(kid); await chrome.storage.local.remove("sinceKey"); } catch (e) { left = true; } }
  }
  if (left) throw new Error(L("La clé « " + KEY_NAME + " » n'a pas pu être supprimée : supprime-la sur create.roblox.com/dashboard/credentials.", "The \"" + KEY_NAME + "\" key couldn't be deleted: delete it at create.roblox.com/dashboard/credentials."));
  // rien de lu du tout : on le dit, et on ne note pas « caché » partout
  if (!read) throw new Error(L("Roblox a refusé la lecture des dates", "Roblox refused to read the dates") + (fail ? " (" + fail + ")" : "") + ".");
  if (read >= 3 && !todo.some((g) => dates[g] > 0)) throw new Error(L("Roblox n'a donné aucune date.", "Roblox didn't give any date."));
  await chrome.storage.local.set({ joinDates: Object.assign({}, all, { [uid]: dates }) });
  return { read };
}

function actError(e) {
  if (e.challenge) return L("Roblox demande une vérification (captcha ou code) pour cette action : fais-la dans l'application Roblox.", "Roblox asks for a verification (captcha or code) for this action: do it in the Roblox app.");
  if (e.name === "TimeoutError") return L("Pas de réponse de Roblox. Vérifie avant de réessayer : l'action est peut-être passée.", "No answer from Roblox. Check before retrying: the action may have gone through.");
  return e.detail || (e.status ? "HTTP " + e.status : String((e && e.message) || e));
}
// ---------- Messages, Échanges, Transactions, Favoris, Badge, Pass (lecture ; rien n'est gardé sur le disque) ----------
const headsOf = (ids) => iconsFor("users/avatar-headshot", "userIds", [...new Set(ids.filter((x) => x > 0))], "150x150");
async function pgMore(msg) {
  const me = await getMe();
  if (!me) throw new Error(L("non connecté", "not signed in"));
  const id = Number(msg.id), hasId = Number.isSafeInteger(id) && id > 0;
  const cur = msg.cursor ? "&cursor=" + encodeURIComponent(String(msg.cursor).slice(0, 500)) : "";
  const soft = (p) => p.catch(() => null);
  const t = msg.type;
  if (t === "page:msgs") {
    const tab = ["Inbox", "Sent", "Archive"].includes(msg.tab) ? msg.tab : "Inbox", page = Math.max(0, Math.min(500, Number(msg.page) || 0));
    const d = await api(`https://privatemessages.roblox.com/v1/messages?pageNumber=${page}&pageSize=20&messageTab=${tab}`);
    const rows = d.collection || [], heads = await headsOf(rows.flatMap((m) => [m.sender && m.sender.id, m.recipient && m.recipient.id]));
    const who = (u) => ({ id: (u && u.id) || 0, n: (u && (u.displayName || u.name)) || "Roblox", v: !!(u && u.hasVerifiedBadge), i: heads[u && u.id] || "" });
    return { pages: d.totalPages || 0, items: rows.map((m) => ({ id: m.id, from: who(m.sender), to: who(m.recipient), subject: m.subject || "", body: String(m.body || "").slice(0, 20000), created: m.created, read: !!m.isRead })) };
  }
  if (t === "page:msgread" && hasId) { await api("https://privatemessages.roblox.com/v1/messages/mark-read", { method: "POST", body: JSON.stringify({ messageIds: [id] }) }); return {}; }
  if (t === "page:trades") {
    const tab = ["inbound", "outbound", "completed", "inactive"].includes(msg.tab) ? msg.tab : "inbound";
    const d = await api(`https://trades.roblox.com/v1/trades/${tab}?limit=25&sortOrder=Desc${cur}`);
    const rows = d.data || [], heads = await headsOf(rows.map((x) => x.user && x.user.id));
    return { next: d.nextPageCursor || "", items: rows.map((x) => ({ id: x.id, n: (x.user && (x.user.displayName || x.user.name)) || "", v: !!(x.user && x.user.hasVerifiedBadge), i: heads[x.user && x.user.id] || "", status: x.status || "", created: x.created })) };
  }
  if (t === "page:trade" && hasId) {
    const d = await api(`https://trades.roblox.com/v1/trades/${id}`);
    const offers = d.offers || [];
    const all = offers.flatMap((o) => o.userAssets || o.items || []);
    const icons = await iconsFor("assets", "assetIds", all.map((a) => a.assetId).filter(Boolean), "150x150");
    const other = offers.map((o) => o.user && o.user.id).find((x) => x && x !== me.id) || 0;
    return { partner: other, offers: offers.map((o) => {
      const items = (o.userAssets || o.items || []).map((a) => ({ id: a.assetId || 0, n: a.name || a.assetName || "", rap: a.recentAveragePrice || 0, i: icons[a.assetId] || "" }));
      return { mine: !!(o.user && o.user.id === me.id), robux: o.robux || 0, value: items.reduce((s, x) => s + x.rap, 0), items };
    }) };
  }
  if (t === "page:tx") {
    const tab = ["Purchase", "Sale", "CurrencyPurchase", "GroupPayout", "TradeRobux", "PremiumStipend"].includes(msg.tab) ? msg.tab : "Purchase";
    const d = await api(`https://economy.roblox.com/v2/users/${me.id}/transactions?transactionType=${tab}&limit=25${cur}`);
    const rows = d.data || [];
    const det = (x) => x.details || {};
    const ids = (type) => rows.filter((x) => det(x).type === type && det(x).id).map((x) => det(x).id);
    const [a, b, g] = await Promise.all([
      iconsFor("assets", "assetIds", ids("Asset"), "150x150"), iconsFor("bundles/thumbnails", "bundleIds", ids("Bundle"), "150x150"), iconsFor("game-passes", "gamePassIds", ids("GamePass"), "150x150"),
    ]);
    const art = (x) => (det(x).type === "Asset" ? a : det(x).type === "Bundle" ? b : det(x).type === "GamePass" ? g : {})[det(x).id] || "";
    const people = await headsOf(rows.filter((x) => x.agent && x.agent.type === "User" && !art(x)).map((x) => x.agent.id));
    return { next: d.nextPageCursor || "", items: rows.map((x) => ({
      name: det(x).name || "", itemId: det(x).id || 0, itemType: det(x).type || "", place: (det(x).place && det(x).place.name) || "",
      agent: (x.agent && x.agent.name) || "", agentId: (x.agent && x.agent.id) || 0, agentType: (x.agent && x.agent.type) || "",
      amount: (x.currency && x.currency.amount) || 0, created: x.created, pending: !!x.isPending, i: art(x) || people[x.agent && x.agent.id] || "",
    })) };
  }
  if (t === "page:txsum") {
    const span = ["Day", "Week", "Month", "Year"].includes(msg.span) ? msg.span : "Month";
    const d = await api(`https://economy.roblox.com/v2/users/${me.id}/transaction-totals?timeFrame=${span}&transactionType=summary`);
    return { sales: d.salesTotal || 0, purchases: d.purchasesTotal || 0, affiliate: d.affiliateSalesTotal || 0, group: d.groupPayoutsTotal || 0, bought: d.currencyPurchasesTotal || 0, stipend: d.premiumStipendsTotal || 0 };
  }
  if (t === "page:gamesearch") {
    const term = String(msg.keyword || "").slice(0, 50).trim();
    if (!term) return { next: "", items: [] };
    const session = /^[a-z0-9-]{8,40}$/i.test(String(msg.session || "")) ? msg.session : crypto.randomUUID();
    const d = await api(`https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(term)}&pageType=all&sessionId=${session}` + (msg.cursor ? "&pageToken=" + encodeURIComponent(String(msg.cursor).slice(0, 1000)) : ""));
    const rows = (d.searchResults || []).flatMap((g) => (g.contentGroupType === "Game" ? g.contents || [] : [])).filter((x) => x.universeId && x.rootPlaceId);
    const icons = await iconsFor("games/icons", "universeIds", rows.map((x) => x.universeId), "256x256");
    return { next: d.nextPageToken || "", session, items: rows.map((x) => ({ u: x.universeId, p: x.rootPlaceId, n: x.name || "", pc: x.playerCount || 0, up: x.totalUpVotes || 0, down: x.totalDownVotes || 0, creator: x.creatorName || "", verified: !!x.creatorHasVerifiedBadge, ad: !!x.isSponsored, i: icons[x.universeId] || "" })) };
  }
  if (t === "page:favgames") {
    const uid = Number(msg.uid) || me.id;
    const d = await api(`https://games.roblox.com/v2/users/${uid}/favorite/games?accessFilter=2&limit=50&sortOrder=Desc${cur}`);
    const rows = (d.data || []).filter((x) => x.id && x.rootPlace), icons = await iconsFor("games/icons", "universeIds", rows.map((x) => x.id), "256x256");
    return { next: d.nextPageCursor || "", items: rows.map((x) => ({ p: x.rootPlace.id, n: x.name || "", visits: x.placeVisits || 0, i: icons[x.id] || "" })) };
  }
  if (t === "page:badge" && hasId) {
    const [d, icons, has, when] = await Promise.all([
      api(`https://badges.roblox.com/v1/badges/${id}`),
      iconsFor("badges/icons", "badgeIds", [id], "150x150"),
      soft(api(`https://inventory.roblox.com/v1/users/${me.id}/items/Badge/${id}`)),
      soft(api(`https://badges.roblox.com/v1/users/${me.id}/badges/awarded-dates?badgeIds=${id}`)),
    ]);
    if (!d || !d.id) throw new Error(L("introuvable", "not found"));
    const s = d.statistics || {}, u = d.awardingUniverse || {};
    return { n: d.displayName || d.name || "", desc: d.displayDescription || d.description || "", i: icons[id] || "", rate: typeof s.winRatePercentage === "number" ? s.winRatePercentage : null,
      total: s.awardedCount || 0, yesterday: s.pastDayAwardedCount || 0, created: d.created, gameId: u.rootPlaceId || 0, game: u.name || "",
      owned: !!(has && has.data && has.data.length), awarded: (when && when.data && when.data[0] && when.data[0].awardedDate) || "" };
  }
  if (t === "page:pass" && hasId) {
    const [d, icons, has] = await Promise.all([
      api(`https://apis.roblox.com/game-passes/v1/game-passes/${id}/product-info`),
      iconsFor("game-passes", "gamePassIds", [id], "150x150"),
      soft(api(`https://inventory.roblox.com/v1/users/${me.id}/items/GamePass/${id}`)),
    ]);
    if (!d || !d.Name) throw new Error(L("introuvable", "not found"));
    const c = d.Creator || {};
    return { n: d.DisplayName || d.Name || "", desc: d.DisplayDescription || d.Description || "", i: icons[id] || "", price: d.PriceInRobux || 0, sale: !!d.IsForSale,
      creator: c.Name || "", creatorId: c.CreatorTargetId || c.Id || 0, creatorGroup: c.CreatorType === "Group", verified: !!c.HasVerifiedBadge,
      owned: !!(has && has.data && has.data.length), gameId: 0, game: "" };
  }
  throw new Error("bad request");
}
// membres d'une communauté, par rôle (lecture seule)
async function pgGroupMembers(id, roleId, cursor) {
  const d = await api(`https://groups.roblox.com/v1/groups/${id}/roles/${roleId}/users?limit=50&sortOrder=Asc` + (cursor ? "&cursor=" + encodeURIComponent(String(cursor).slice(0, 500)) : ""));
  const rows = (d.data || []).filter((x) => x.userId);
  const heads = await iconsFor("users/avatar-headshot", "userIds", rows.map((x) => x.userId), "150x150");
  return { next: d.nextPageCursor || "", items: rows.map((x) => ({ id: x.userId, n: x.displayName || x.username || "", user: x.username || "", verified: !!x.hasVerifiedBadge, i: heads[x.userId] || "" })) };
}
async function pgSearch(kind, keyword) {
  const word = String(keyword || "").trim().slice(0, 50);
  if (word.length < 3) return { items: [] };
  if (kind === "communities") {
    const d = await api(`https://groups.roblox.com/v1/groups/search?keyword=${encodeURIComponent(word)}&limit=25&prioritizeExactMatch=true`);
    const rows = (d.data || []).filter((x) => x.id), icons = await iconsFor("groups/icons", "groupIds", rows.map((x) => x.id), "150x150");
    return { items: rows.map((x) => ({ id: x.id, n: x.name || "", members: x.memberCount || 0, verified: !!x.hasVerifiedBadge, i: icons[x.id] || "" })) };
  }
  // le pseudo exact d'abord : la recherche de Roblox ne le place pas toujours en tête, et elle refuse vite
  const exact = /^[A-Za-z0-9_]{3,20}$/.test(word)
    ? api("https://users.roblox.com/v1/usernames/users", { method: "POST", body: JSON.stringify({ usernames: [word], excludeBannedUsers: false }) }).then((d) => (d.data || [])[0] || null, () => null)
    : Promise.resolve(null);
  let found = [], error = null;
  try { found = (await api(`https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(word)}&limit=25`)).data || []; }
  catch (e) { error = e; }
  const first = await exact;
  const rows = (first ? [first] : []).concat(found.filter((x) => !first || x.id !== first.id));
  if (!rows.length && error) throw error;
  const icons = await iconsFor("users/avatar-headshot", "userIds", rows.map((x) => x.id), "150x150");
  return { items: rows.map((x) => ({ id: x.id, n: x.displayName || x.name || "", user: x.name || "", verified: !!x.hasVerifiedBadge, i: icons[x.id] || "" })) };
}

async function profileSections(uid) {
  const hit = secCache.get(uid);
  if (hit && Date.now() - hit.t < 60000) return hit.v;
  const soft = (p) => p.catch(() => null);
  const [store, fav, badges, groups, coll] = await Promise.all([soft(storeOf(uid)), soft(favoritesOf(uid)), soft(badgesOf(uid)), soft(groupsOf(uid)), soft(collectionsOf(uid))]);
  const v = { store, fav, badges, groups, coll };
  if (store && fav && badges && groups) { secCache.set(uid, { t: Date.now(), v }); if (secCache.size > 15) secCache.delete(secCache.keys().next().value); }
  return v;
}

// ---------- valeur des objets : Rolimons (limiteds), prix de Roblox, prix du pack ----------
// Rolimons : une seule demande pour tous les objets (gardée 1 h) → { id: [RAP, valeur] }, -1 = pas de valeur
const ROLI_URL = "https://api.rolimons.com/items/v1/itemdetails";
let roliMem = null, roliBusy = null, roliFailAt = 0;
async function rolimons() {
  if (!roliMem) roliMem = (await get("rolimons")).rolimons || null;
  if (roliMem && Date.now() - roliMem.t < 3600000) return roliMem.m;
  if (!roliBusy && Date.now() - roliFailAt > 5 * 60000) {
    roliBusy = (async () => {
      try {
        const r = await fetch(ROLI_URL);
        if (!r.ok) throw new Error("HTTP " + r.status);
        const d = await r.json(), m = {};
        for (const id in d.items || {}) m[id] = [d.items[id][2], d.items[id][3]];
        if (!Object.keys(m).length) throw new Error("vide");
        roliMem = { t: Date.now(), m };
        await set({ rolimons: roliMem });
      } catch (e) { roliFailAt = Date.now(); } // on garde l'ancienne liste, et on réessaie dans 5 min
      finally { roliBusy = null; }
    })();
  }
  if (roliBusy) await roliBusy;
  return roliMem ? roliMem.m : null;
}
const roliHas = (r) => !!r && (r[0] > 0 || r[1] > 0);
const roliValue = (r) => (r[1] > 0 ? r[1] : r[0]); // pas de valeur chez Rolimons : son RAP

// Objets hors vente sans prix (Headless…) : le prix est celui du pack qui les contient, même retiré de la vente
const PACK_OF = { 134082579: 201 }; // tête Headless → pack Headless Horseman
const packCache = new Map();
async function packFor(id) {
  if (packCache.has(id)) return packCache.get(id);
  let v = null;
  try {
    let bundle = PACK_OF[id];
    if (!bundle) {
      const d = await api(`https://catalog.roblox.com/v1/assets/${id}/bundles?limit=10`);
      bundle = d.data && d.data[0] && d.data[0].id;
    }
    if (bundle) {
      const det = await api("https://catalog.roblox.com/v1/catalog/items/details", { method: "POST", body: JSON.stringify({ items: [{ itemType: "Bundle", id: Number(bundle) }] }) });
      const b = det.data && det.data[0];
      const price = b && (typeof b.price === "number" ? b.price : typeof b.lowestPrice === "number" ? b.lowestPrice : null);
      if (price) v = { pack: Number(bundle), value: price, name: b.name || "" };
    }
  } catch (e) { return null; } // pas gardé : on réessaiera
  packCache.set(id, v);
  if (packCache.size > 500) packCache.delete(packCache.keys().next().value);
  return v;
}
// pour chaque objet : { price, off, kind, value, rap, pack }
//   limited = connu de Rolimons (valeur + RAP) ; ugc = limité créateur (prix de revente) ; sale = en vente ; pack = hors vente, prix du pack
const valuesMemo = new Map();
async function valuesFor(ids) {
  ids = [...new Set(ids.map(Number))].slice(0, 80);
  const now = Date.now(), out = {}, todo = [];
  for (const id of ids) { const h = valuesMemo.get(id); if (h && now - h.t < 600000) out[id] = h.v; else todo.push(id); }
  if (todo.length) {
    const fresh = await valuesForRaw(todo);
    for (const id in fresh) { out[id] = fresh[id]; valuesMemo.set(Number(id), { t: Date.now(), v: fresh[id] }); }
    if (valuesMemo.size > 600) valuesMemo.delete(valuesMemo.keys().next().value);
  }
  return out;
}
async function valuesForRaw(ids) {
  const [prices, roli] = await Promise.all([pricesFor(ids), rolimons()]);
  const out = {}, lost = [];
  for (const id of ids) {
    const p = prices[id], r = roli && roli[id];
    const limited = (p.restr || []).some((x) => /Limited|Collectible/.test(x));
    if (roliHas(r)) out[id] = Object.assign({}, p, { kind: "limited", value: roliValue(r), rap: r[0] > 0 ? r[0] : null });
    else if ((limited || p.coll) && p.resale) out[id] = Object.assign({}, p, { kind: "ugc", value: p.resale, rap: null });
    else if (limited && p.price) out[id] = Object.assign({}, p, { kind: "ugc", value: p.price, rap: null });
    else if (p.price != null) out[id] = Object.assign({}, p, { kind: "sale", value: p.price, rap: null });
    else {
      // hors vente : valeur = prix de base, sauf si un pack qui le contient a un vrai prix
      out[id] = Object.assign({}, p, p.off && p.base != null ? { kind: "off", value: p.base, rap: null } : { kind: "unknown", value: null, rap: null });
      lost.push(id);
    }
  }
  await pool(lost.map((id) => async () => {
    const k = await packFor(id);
    if (k) Object.assign(out[id], { kind: "pack", value: k.value, pack: k.pack, packName: k.name, off: true });
  }), 3);
  return out;
}

// limiteds d'un joueur (inventaire public) : valeur Rolimons + RAP, regroupés par objet
const ltdCache = new Map();
async function limitedsOf(uid) {
  const hit = ltdCache.get(uid);
  if (hit && Date.now() - hit.t < 5 * 60000) return hit.v;
  const rows = [];
  let cursor = "";
  try {
    for (let page = 0; page < 12; page++) {
      let d = null;
      for (let wait = 1; ; wait++) {
        try { d = await api(`https://inventory.roblox.com/v1/users/${uid}/assets/collectibles?limit=100&sortOrder=Desc` + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "")); break; }
        catch (e) { if (e.status !== 429 || wait > 3) throw e; await new Promise((r) => setTimeout(r, 2000 * wait)); }
      }
      rows.push(...(d.data || []));
      cursor = d.nextPageCursor;
      if (!cursor) break;
    }
  } catch (e) { if (e.status === 403 || e.status === 400) return { private: true }; throw e; }
  const by = new Map();
  for (const x of rows) {
    const g = by.get(x.assetId) || { id: x.assetId, name: x.name, n: 0, robloxRap: x.recentAveragePrice || 0, stock: x.assetStock || null, serials: [] };
    g.n++;
    if (x.serialNumber) g.serials.push(x.serialNumber);
    by.set(x.assetId, g);
  }
  const ids = [...by.keys()], roli = await rolimons();
  const rest = ids.filter((id) => !(roli && roliHas(roli[id])));
  const [prices, thumbs] = await Promise.all([rest.length ? pricesFor(rest) : {}, assetThumbsFor(ids.slice(0, 400))]);
  const items = ids.map((id) => {
    const g = by.get(id), r = roli && roli[id];
    let value, rap, src;
    if (roliHas(r)) { rap = r[0] > 0 ? r[0] : g.robloxRap || null; value = roliValue(r); src = "rolimons"; }
    else { const p = prices[id] || {}; rap = g.robloxRap || null; value = rap || p.resale || p.price || 0; src = "roblox"; }
    return { id, name: g.name, n: g.n, value: value || 0, rap, src, thumb: thumbs[id] || "", stock: g.stock, serials: g.serials.sort((a, c) => a - c).slice(0, 5) };
  }).sort((a, b) => b.value * b.n - a.value * a.n);
  const v = {
    items, count: rows.length, offline: !roli,
    value: items.reduce((s, x) => s + x.value * x.n, 0), rap: items.reduce((s, x) => s + (x.rap || x.value) * x.n, 0),
  };
  ltdCache.set(uid, { t: Date.now(), v });
  if (ltdCache.size > 20) ltdCache.delete(ltdCache.keys().next().value);
  return v;
}
// ce qu'il me resterait à payer pour une tenue : seulement les objets que je n'ai pas
const ownedCache = new Map();
async function missingCost(ids) {
  const me = await getMe();
  if (!me) throw new Error(L("non connecté", "not signed in"));
  ids = [...new Set(ids.map(Number).filter((x) => x > 0))].slice(0, 60);
  const missing = [];
  let unsure = 0;
  await pool(ids.map((id) => async () => {
    const key = me.id + ":" + id;
    let owned = ownedCache.get(key);
    if (!owned || Date.now() - owned.t > 5 * 60000) {
      try { owned = { v: await api(`https://inventory.roblox.com/v1/users/${me.id}/items/Asset/${id}/is-owned`), t: Date.now() }; ownedCache.set(key, owned); }
      catch (e) { unsure++; return; }
    }
    if (owned.v !== true) missing.push(id);
  }), 4);
  if (ownedCache.size > 2000) ownedCache.clear();
  const prices = missing.length ? await pricesFor(missing) : {};
  let total = 0, unknown = 0;
  for (const id of missing) { if (prices[id].price === null) unknown++; else total += prices[id].price; }
  return { missing: missing.length, total, unknown, unsure, count: ids.length };
}
// objets d'une tenue enregistrée (gardés en mémoire) : pour les doublons et le prix
const outfitCache = new Map();
async function outfitItems(ids) {
  const out = {};
  await pool(ids.map((id) => async () => {
    if (!outfitCache.has(id)) {
      for (let wait = 1; ; wait++) {
        try {
          const d = await api(`https://avatar.roblox.com/v3/outfits/${id}/details`);
          outfitCache.set(id, (d.assets || []).map((x) => x.id).sort((a, b) => a - b));
          break;
        } catch (e) {
          if (e.status !== 429 || wait > 3) return; // tenue illisible : laissée de côté, et dite
          await new Promise((r) => setTimeout(r, 2000 * wait));
        }
      }
    }
    out[id] = outfitCache.get(id);
  }), 3);
  if (outfitCache.size > 1500) outfitCache.clear();
  return out;
}
// un lien du catalogue ou un numéro → les objets à essayer (un pack donne tous ses objets)
const WEARABLE = [2, 8, 11, 12, 17, 18, 19, 27, 28, 29, 30, 31, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77, 79];
async function itemInfo(ref) {
  const text = String(ref || "").trim();
  const bundle = /\/bundles\/(\d+)/.exec(text);
  const asset = /\/(?:catalog|library)\/(\d+)/.exec(text) || /^(\d{3,20})$/.exec(text);
  if (!bundle && !asset) throw new Error(L("Colle un lien du catalogue ou un numéro d'objet", "Paste a catalog link or an item id"));
  let ids;
  if (bundle) {
    const d = await api(`https://catalog.roblox.com/v1/bundles/${bundle[1]}/details`);
    ids = (d.items || []).filter((x) => x.type === "Asset").map((x) => x.id);
  } else ids = [Number(asset[1])];
  const items = [];
  for (const id of ids.slice(0, 20)) {
    const d = await api(`https://economy.roblox.com/v2/assets/${id}/details`);
    if (WEARABLE.includes(d.AssetTypeId)) items.push({ id, name: d.Name || String(id), type: d.AssetTypeId });
  }
  if (!items.length) throw new Error(L("Cet article ne se porte pas sur un avatar", "This item can't be worn on an avatar"));
  return items;
}
// joueurs déjà suivis (ou suivis un jour) dont un nom, actuel ou ancien, correspond
function aliasMatches(term) {
  const q = term.toLowerCase(), out = [];
  const aliases = mem.aliases || {}, tracked = mem.tracked || {};
  for (const uid of new Set(Object.keys(aliases).concat(Object.keys(tracked)))) {
    const list = aliases[uid] || [];
    const hit = list.find((a) => a.display.toLowerCase().includes(q) || a.name.toLowerCase().includes(q));
    const named = tracked[uid] && String(tracked[uid].name || "").toLowerCase().includes(q);
    if (!hit && !named) continue;
    const last = list[list.length - 1];
    out.push({ id: Number(uid), name: last ? last.name : tracked[uid].name, displayName: last ? last.display : tracked[uid].name, was: hit && hit.display !== (last && last.display) ? hit.display : "" });
  }
  return out;
}

// tous les amis d'un profil : pseudo, photo et statut actuel
const friendCache = new Map();
async function profileFriends(uid) {
  const hit = friendCache.get(uid);
  if (hit && Date.now() - hit.t < 45000) return hit.v;
  const ids = Object.keys(await friendsOf(uid)).map(Number).filter((i) => i > 0);
  const chunks = [];
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
  const info = {}, thumbs = {};
  const [pres] = await Promise.all([
    fetchPresence(ids).catch(() => ({})),
    pool(chunks.map((c) => async () => {
      try { const d = await api("https://users.roblox.com/v1/users", { method: "POST", body: JSON.stringify({ userIds: c, excludeBannedUsers: false }) }); for (const u of d.data || []) info[u.id] = u; } catch (e) {}
    }), 3),
    pool(chunks.map((c) => async () => {
      try { const d = await api(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${c.join(",")}&size=100x100&format=Png&isCircular=true`); for (const x of d.data || []) thumbs[x.targetId] = x.imageUrl || ""; } catch (e) {}
    }), 3),
  ]);
  const tracked = (await get("pres")).pres || {}; // « vu il y a… » : connu seulement pour les profils suivis
  const v = ids.map((id) => {
    const u = info[id] || {}, p = pres[id] || {};
    return { id, name: u.name || String(id), display: u.displayName || u.name || String(id), thumb: thumbs[id] || "", type: p.userPresenceType || 0, game: p.userPresenceType === 2 ? p.lastLocation || "" : "", seen: (tracked[id] && tracked[id].lastOnline) || null };
  });
  friendCache.set(uid, { t: Date.now(), v });
  if (friendCache.size > 10) friendCache.delete(friendCache.keys().next().value);
  return v;
}

// ---------- panneau d'amis (en bas des pages, à côté du chat) ----------
// Mes amis avec leur statut, le jeu et le serveur (gameId) : les amis au même gameId sont dans le même serveur.
// Noms et photos ne changent presque jamais : demandés une seule fois ; seul le statut est redemandé à chaque fois.
const whoCache = new Map(), iconCache = new Map(), uniCache = new Map();
const placeNameCache = new Map();
// ---------- page d'un jeu : ce que notre page affiche (lecture seule, sauf favori / avis / notifications sur ton clic) ----------
const gpCache = new Map(), gpMoreCache = new Map(), gpUni = new Map();
const gpSoft = (p, d) => p.then((v) => v, () => d);
async function gpUniverse(place) {
  if (gpUni.has(place)) return gpUni.get(place);
  const d = await api(`https://apis.roblox.com/universes/v1/places/${place}/universe`);
  const u = Number(d && d.universeId) || 0;
  if (u) gpUni.set(place, u);
  return u;
}
async function gpCore(u) {
  return cached(gpCache, u, 45000, async () => {
    const [info, th, ic, votes] = await Promise.all([
      api(`https://games.roblox.com/v1/games?universeIds=${u}`),
      gpSoft(api(`https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${u}&countPerUniverse=8&defaults=true&size=768x432&format=Png&isCircular=false`), {}),
      gpSoft(api(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${u}&size=150x150&format=Png&isCircular=false`), {}),
      gpSoft(api(`https://games.roblox.com/v1/games/votes?universeIds=${u}`), {}),
    ]);
    const g = (info.data || [])[0];
    if (!g) { const e = new Error("introuvable"); e.status = 404; throw e; }
    const c = g.creator || {}, v = (votes.data || [])[0] || {};
    return {
      u, root: g.rootPlaceId, name: g.name || "", desc: g.description || "",
      creator: { id: c.id, name: c.name || "", type: c.type || "", verified: !!c.hasVerifiedBadge },
      price: g.price || 0, playing: g.playing || 0, visits: g.visits || 0, favs: g.favoritedCount || 0, max: g.maxPlayers || 0,
      created: g.created || "", updated: g.updated || "", genre: g.genre_l1 || g.genre || "",
      up: v.upVotes || 0, down: v.downVotes || 0,
      thumbs: (((th.data || [])[0] || {}).thumbnails || []).filter((x) => x.state === "Completed" && x.imageUrl).map((x) => x.imageUrl),
      icon: ((ic.data || [])[0] || {}).imageUrl || "",
    };
  });
}
// ce qui dépend de toi : favori, avis, notifications, droit de jouer, amis dans ce jeu
async function gpMine(u) {
  const me = await getMe();
  if (!me) return { signedOut: true };
  const [fav, vote, follow, play, friends] = await Promise.all([
    gpSoft(api(`https://games.roblox.com/v1/games/${u}/favorites`), null),
    gpSoft(api(`https://games.roblox.com/v1/games/${u}/votes/user`), null),
    gpSoft(api(`https://followings.roblox.com/v1/users/${me.id}/universes/${u}/status`), null),
    gpSoft(api(`https://games.roblox.com/v1/games/multiget-playability-status?universeIds=${u}`), null),
    gpSoft((async () => {
      const ids = Object.keys(await friendsOf(me.id)).map(Number).filter((i) => i > 0);
      const pres = await fetchPresence(ids);
      const here = ids.filter((id) => pres[id] && pres[id].userPresenceType === 2 && Number(pres[id].universeId) === u);
      if (!here.length) return [];
      const [heads] = await Promise.all([headsFor(here, "150x150", true), profilesFor(here)]);
      return here.map((id) => {
        const p = reqProf.get(id) || {}, q = pres[id];
        return { id, d: p.d || p.n || String(id), n: p.n || "", h: heads[id] || "", place: q.placeId || null, server: q.gameId || "", loc: q.lastLocation || "" };
      });
    })(), []),
  ]);
  const st = play && play[0];
  return {
    fav: fav ? !!fav.isFavorited : null,
    vote: vote ? vote.userVote : null, canVote: vote ? !!vote.canVote : false, whyNot: (vote && vote.reasonForNotVoteable) || "",
    follow: follow ? !!follow.IsFollowing : null, canFollow: follow ? !!(follow.CanFollow || follow.IsFollowing) : false,
    playable: st ? !!st.isPlayable : true, playStatus: (st && st.playabilityStatus) || "", playText: (st && st.unplayableDisplayText) || "",
    friends,
  };
}
// passes, badges et jeux recommandés (sous la ligne de flottaison : arrivent après)
async function gpMore(u) {
  return cached(gpMoreCache, u, 300000, async () => {
    const allPasses = async () => {
      const out = [];
      let token = "";
      for (let i = 0; i < 6; i++) {
        const d = await gpSoft(api(`https://apis.roblox.com/game-passes/v1/universes/${u}/game-passes?passView=Full&pageSize=50` + (token ? "&pageToken=" + encodeURIComponent(token) : "")), {});
        out.push(...(d.gamePasses || []));
        token = d.nextPageToken || "";
        if (!token) break;
      }
      return { gamePasses: out };
    };
    const [pa, ba, re, ev] = await Promise.all([
      allPasses(),
      gpSoft(api(`https://badges.roblox.com/v1/universes/${u}/badges?limit=25&sortOrder=Asc`), {}),
      gpSoft(api(`https://games.roblox.com/v1/games/recommendations/game/${u}?maxRows=14`), {}),
      gpSoft(api(`https://apis.roblox.com/virtual-events/v1/universes/${u}/virtual-events`), {}),
    ]);
    const events = (ev.data || []).filter((e) => e.eventStatus === "active" && Date.parse(e.eventTime && e.eventTime.endUtc) > Date.now()).slice(0, 8)
      .map((e) => ({ id: String(e.id), title: e.displayTitle || e.title || "", desc: e.displayDescription || e.description || "", start: e.eventTime.startUtc, end: e.eventTime.endUtc, going: e.userRsvpStatus === "going" }));
    const passes = (pa.gamePasses || []).map((p) => ({ id: p.id, n: p.displayName || p.name || "", price: p.price, sale: !!p.isForSale, owned: !!p.isOwned }));
    const badges = (ba.data || []).filter((b) => b.enabled !== false).map((b) => ({ id: b.id, n: b.displayName || b.name || "", desc: b.displayDescription || b.description || "" }));
    const recs = (re.games || []).filter((g) => !g.isSponsored).map((g) => ({ u: g.universeId, p: g.placeId, n: g.name, pc: g.playerCount || 0, up: g.totalUpVotes || 0, dn: g.totalDownVotes || 0 }));
    const icons = async (url, ids) => {
      const out = {};
      if (!ids.length) return out;
      const d = await gpSoft(api(url + ids.join(",") + "&size=150x150&format=Png&isCircular=false"), {});
      for (const x of d.data || []) if (x.state === "Completed" && x.imageUrl) out[x.targetId] = x.imageUrl;
      return out;
    };
    const [ip, ib, ir] = await Promise.all([
      icons("https://thumbnails.roblox.com/v1/game-passes?gamePassIds=", passes.map((p) => p.id)),
      icons("https://thumbnails.roblox.com/v1/badges/icons?badgeIds=", badges.map((b) => b.id)),
      icons("https://thumbnails.roblox.com/v1/games/icons?universeIds=", recs.map((r) => r.u)),
    ]);
    for (const p of passes) p.i = ip[p.id] || "";
    for (const b of badges) b.i = ib[b.id] || "";
    for (const r of recs) r.i = ir[r.u] || "";
    return { passes, badges, recs, events };
  });
}
// mêmes actions que les boutons de la page de Roblox, seulement quand tu cliques
async function gpAct(u, act, on) {
  const me = await getMe();
  if (!me) throw new Error(L("non connecté", "not signed in"));
  if (act === "fav") await api(`https://games.roblox.com/v1/games/${u}/favorites`, { method: "POST", body: JSON.stringify({ isFavorited: !!on }) });
  else if (act === "vote") { await api(`https://games.roblox.com/v1/games/${u}/user-votes`, { method: "PATCH", body: JSON.stringify({ vote: !!on }) }); gpCache.delete(u); }
  else if (act === "follow") await api(`https://followings.roblox.com/v1/users/${me.id}/universes/${u}`, { method: on ? "POST" : "DELETE" });
  else throw new Error("bad request");
}
const srvListCache = new Map();
const gameSearchCache = new Map();
// Journal de ta propre liste d'amis : qui est devenu ami, qui ne l'est plus, quelles demandes tu as ignorées.
// On compare à chaque relevé de la liste (seulement navigateur ouvert) ; le premier relevé ne crée aucune ligne.
let mineSig = "";
function logMine(meId, list) {
  const ids = list.map((f) => f.id).sort((a, b) => a - b);
  if (!ids.length) return Promise.resolve(); // liste vide ou illisible : on ne conclut rien
  const sig = meId + ":" + ids.length + ":" + ids[0] + ":" + ids[ids.length - 1] + ":" + ids.reduce((h, i) => (h * 31 + i) % 1000000007, 7);
  if (sig === mineSig) return Promise.resolve();
  return lock(async () => {
    const S = await get(["mine"]);
    let m = S.mine;
    if (!m || m.me !== meId) m = { me: meId, ids: null, names: {}, log: [] };
    const now = Date.now(), cur = new Set(ids), nm = {};
    for (const f of list) nm[f.id] = f.display || f.name || String(f.id);
    if (m.ids) {
      const old = new Set(m.ids);
      for (const id of ids) if (!old.has(id)) m.log.push({ t: now, id, n: nm[id], k: "add" });
      for (const id of m.ids) if (!cur.has(id)) m.log.push({ t: now, id, n: m.names[id] || String(id), k: "remove" });
    }
    m.ids = ids; m.names = nm; m.log = m.log.slice(-500);
    await set({ mine: m });
    mineSig = sig;
  });
}
function mineNote(entry) {
  return lock(async () => {
    const S = await get(["mine"]);
    const m = S.mine || { me: 0, ids: null, names: {}, log: [] };
    m.log.push(Object.assign({ t: Date.now() }, entry));
    m.log = m.log.slice(-500);
    await set({ mine: m });
  }).catch(() => {});
}
async function friendPanel() {
  const me = await getMe();
  if (!me) return { signedOut: true };
  let ids;
  try { ids = Object.keys(await friendsOf(me.id)).map(Number).filter((i) => i > 0); }
  catch (e) { if (e.status === 403) return { list: [], hidden: true }; throw e; }
  const need = ids.filter((i) => !whoCache.has(i)), chunks = [];
  for (let i = 0; i < need.length; i += 100) chunks.push(need.slice(i, i + 100));
  const [pres] = await Promise.all([
    fetchPresence(ids),
    pool(chunks.map((c) => async () => {
      const info = {}, thumbs = {};
      await Promise.all([
        api("https://users.roblox.com/v1/users", { method: "POST", body: JSON.stringify({ userIds: c, excludeBannedUsers: false }) }).then((d) => { for (const u of d.data || []) info[u.id] = u; }).catch(() => {}),
        api(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${c.join(",")}&size=100x100&format=Png&isCircular=true`).then((d) => { for (const x of d.data || []) thumbs[x.targetId] = x.imageUrl || ""; }).catch(() => {}),
      ]);
      for (const id of c) if (info[id]) whoCache.set(id, { name: info[id].name, display: info[id].displayName || info[id].name, thumb: thumbs[id] || "" });
    }), 3),
  ]);
  const list = ids.map((id) => {
    const w = whoCache.get(id) || { name: String(id), display: String(id), thumb: "" }, p = pres[id] || {};
    const type = p.userPresenceType || 0;
    return {
      id, name: w.name, display: w.display, thumb: w.thumb, type, seen: p.lastOnline ? Date.parse(p.lastOnline) || null : null,
      placeId: type === 2 ? p.placeId || null : null,
      game: type === 2 ? p.lastLocation || "" : "", uni: type === 2 ? p.universeId || null : null, place: type === 2 ? p.rootPlaceId || p.placeId || null : null, server: type === 2 ? p.gameId || null : null,
    };
  });
  // icônes des jeux où se trouvent des amis
  const places = [...new Set(list.map((f) => f.place).filter(Boolean))].filter((p) => !iconCache.has(p));
  if (places.length) {
    try {
      const d = await api(`https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${places.slice(0, 100).join(",")}&size=50x50&format=Png&isCircular=false`);
      for (const x of d.data || []) if (x.imageUrl) iconCache.set(x.targetId, x.imageUrl);
    } catch (e) {}
  }
  // nom du jeu (l'univers) : le lieu où se trouve l'ami (« Pro Server »…) s'affiche sous son nom
  const unis = [...new Set(list.map((f) => f.uni).filter(Boolean))].filter((u) => !uniCache.has(u));
  if (unis.length) {
    try { const d = await api(`https://games.roblox.com/v1/games?universeIds=${unis.slice(0, 100).join(",")}`); for (const g of d.data || []) uniCache.set(g.id, g.name); } catch (e) {}
  }
  logMine(me.id, list).catch(() => {});
  for (const f of list) f.gname = (f.uni && uniCache.get(f.uni)) || "";
  // nom exact du lieu (« Blade Ball: Voice Server », « Pro Tower of Hell ») : la présence ne donne que le nom du jeu
  const pids = [...new Set(list.filter((f) => f.type === 2 && f.placeId).map((f) => f.placeId))].filter((p) => !placeNameCache.has(p));
  if (pids.length) {
    for (let i = 0; i < pids.length; i += 50) {
      const c = pids.slice(i, i + 50);
      try {
        const d = await api("https://games.roblox.com/v1/games/multiget-place-details?" + c.map((p) => "placeIds=" + p).join("&"));
        for (const x of Array.isArray(d) ? d : []) placeNameCache.set(x.placeId, x.name || "");
      } catch (e) { break; }
    }
    if (placeNameCache.size > 600) for (const k of [...placeNameCache.keys()].slice(0, 200)) placeNameCache.delete(k);
  }
  for (const f of list) f.pname = (f.placeId && placeNameCache.get(f.placeId)) || "";
  if (uniCache.size > 400) uniCache.delete(uniCache.keys().next().value);
  const icons = {};
  for (const f of list) if (f.place && iconCache.has(f.place)) icons[f.place] = iconCache.get(f.place);
  if (iconCache.size > 400) iconCache.delete(iconCache.keys().next().value);
  return { list, icons };
}

// carte au survol d'un ami : statut, jeu en cours, nombres d'amis et d'abonnés
const cardCache = new Map(), gameCache = new Map(), serverCache = new Map(), joinCache = new Map();
async function cached(map, key, ms, make) {
  const hit = map.get(key);
  if (hit && Date.now() - hit.t < ms) return hit.v;
  const v = await make();
  map.set(key, { t: Date.now(), v });
  if (map.size > 60) map.delete(map.keys().next().value);
  return v;
}
// ---------- essayage au Marketplace : ton avatar avec l'objet survolé ----------
// L'objet s'ajoute s'il reste de la place pour son type (limites de Roblox), sinon il remplace le plus ancien du même type ; Roblox fait le rendu 2D.
const tryAvCache = new Map(), tryTypeCache = new Map(), tryBundleCache = new Map(), tryImgCache = new Map();
const TRY_ANIM = (t) => (t >= 48 && t <= 61) || t === 78;
const TRY_POSE = (t) => t >= 48 && t <= 61; // animations de pose : retirées pour un rendu debout (l'humeur, 78, reste)
const WEAR_MULTI = new Set([8, 41, 42, 43, 44, 45, 46, 47]); // chapeaux et accessoires : le serveur de Roblox accepte plusieurs du même type
const tryGroup = (t) => (t === 71 ? 70 : t === 79 ? 17 : t);
// Limites de Roblox par type d'objet (chapeaux 3, cheveux 1, haut 1…) : on les lit chez lui, comme l'éditeur d'avatar.
const tryRulesCache = new Map();
async function tryMax() {
  const r = await cached(tryRulesCache, "r", 3600000, async () => {
    const d = await api("https://avatar.roblox.com/v1/avatar-rules").catch(() => null);
    const m = {};
    for (const x of (d && d.wearableAssetTypes) || []) m[x.id] = x.maxNumber;
    return m;
  });
  return (tid) => Math.max(1, Number(r[tid]) || 1);
}
async function tryTypes(ids) {
  const out = [], need = [];
  for (const id of ids) { const h = tryTypeCache.get(id); if (h !== undefined) out.push({ id, typeId: h }); else need.push(id); }
  for (let i = 0; i < need.length; i += 50) {
    const part = need.slice(i, i + 50);
    const d = await api("https://catalog.roblox.com/v1/catalog/items/details", { method: "POST", body: JSON.stringify({ items: part.map((id) => ({ itemType: "Asset", id: Number(id) })) }) }).catch(() => null);
    const byId = {};
    for (const x of (d && d.data) || []) byId[x.id] = typeof x.assetType === "number" ? x.assetType : 0;
    for (const id of part) { const tid = byId[id] || 0; if (tid) tryTypeCache.set(id, tid); out.push({ id, typeId: tid }); }
  }
  if (tryTypeCache.size > 3000) tryTypeCache.clear();
  return out;
}
async function tryOn(kind, id) {
  id = Number(id);
  if (!id) throw new Error("id");
  const av = await cached(tryAvCache, "me", 60000, () => api("https://avatar.roblox.com/v2/avatar/avatar"));
  let add = [];
  if (kind === "Bundle") {
    const b = await cached(tryBundleCache, id, 600000, () => api(`https://catalog.roblox.com/v1/bundles/${id}/details`));
    const aids = [];
    for (const it of b.items || []) {
      if (it.type === "UserOutfit") {
        const o = await api(`https://avatar.roblox.com/v1/outfits/${it.id}/details`).catch(() => null);
        for (const x of (o && o.assets) || []) add.push({ id: x.id, typeId: x.assetType && x.assetType.id || 0 });
      } else if (it.type === "Asset") aids.push(it.id);
    }
    if (aids.length) add.push(...await tryTypes(aids));
  } else add = await tryTypes([id]);
  add = add.filter((x) => x.typeId);
  if (!add.length) return { unsupported: true };
  if (add.every((x) => TRY_ANIM(x.typeId))) return { unsupported: true, anim: true };
  add = add.filter((x) => !TRY_ANIM(x.typeId));
  const maxOf = await tryMax();
  const groups = new Set(add.map((x) => tryGroup(x.typeId))), addIds = new Set(add.map((x) => Number(x.id)));
  const addN = {}, left = {};
  for (const x of add) { const g = tryGroup(x.typeId); addN[g] = (addN[g] || 0) + 1; }
  const keep = [], replaced = [];
  // une place libre selon les limites de Roblox : sinon l'objet remplace le plus ancien du même type
  for (const g of groups) {
    const have = (av.assets || []).filter((x) => tryGroup(x.assetType && x.assetType.id || 0) === g && !addIds.has(Number(x.id))).length;
    left[g] = Math.max(0, have + addN[g] - maxOf(g === 70 ? 70 : g));
  }
  for (const x of av.assets || []) {
    const tid = x.assetType && x.assetType.id || 0, g = tryGroup(tid);
    if (addIds.has(Number(x.id))) continue;
    if (groups.has(g) && !TRY_ANIM(tid) && left[g] > 0) { left[g]--; replaced.push({ name: x.name || "", typeId: tid }); continue; }
    keep.push(x);
  }
  const worn = (av.assets || []).some((x) => addIds.has(Number(x.id)));
  const c = av.bodyColor3s || {}, hex = (v) => "#" + String(v || "A3A2A5").replace("#", "");
  const assets = keep.filter((x) => !TRY_POSE(x.assetType && x.assetType.id || 0)).map((x) => (x.meta ? { id: x.id, meta: x.meta } : { id: x.id })).concat(add.map((x) => ({ id: Number(x.id) })));
  const def = {
    assets,
    bodyColors: { headColor: hex(c.headColor3), torsoColor: hex(c.torsoColor3), rightArmColor: hex(c.rightArmColor3), leftArmColor: hex(c.leftArmColor3), rightLegColor: hex(c.rightLegColor3), leftLegColor: hex(c.leftLegColor3) },
    playerAvatarType: { playerAvatarType: av.playerAvatarType },
    scales: av.scales || av.scale,
  };
  const sig = JSON.stringify([assets.map((x) => x.id).sort(), def.bodyColors, def.playerAvatarType, def.scales]);
  const img = await cached(tryImgCache, sig, 5 * 60000, async () => {
    const body = JSON.stringify({ thumbnailConfig: { thumbnailId: 3, thumbnailType: "2d", size: "420x420" }, avatarDefinition: def });
    for (let i = 0; i < 70; i++) {
      const d = await api("https://avatar.roblox.com/v1/avatar/render", { method: "POST", body });
      if (d.state === "Completed" && d.imageUrl) return d.imageUrl;
      if (d.state === "Error" || d.state === "Blocked") throw new Error("render " + d.state);
      await new Promise((r) => setTimeout(r, i < 6 ? 200 : 350));
    }
    throw new Error("timeout");
  });
  return { img, worn, replaced: replaced.slice(0, 4), types: [...new Set(add.map((x) => tryGroup(x.typeId)))] };
}

async function gameCard(universeId) {
  return cached(gameCache, universeId, 5 * 60000, async () => {
    const [info, icon, banner] = await Promise.all([
      api(`https://games.roblox.com/v1/games?universeIds=${universeId}`).catch(() => null),
      api(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${universeId}&size=150x150&format=Png`).catch(() => null),
      api(`https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${universeId}&countPerUniverse=1&size=768x432&format=Png`).catch(() => null),
    ]);
    const g = (info && info.data && info.data[0]) || {};
    const b = banner && banner.data && banner.data[0];
    return {
      name: g.name || "",
      by: g.creator ? (g.creator.type === "Group" ? g.creator.name : "@" + g.creator.name) : "",
      icon: (icon && icon.data && icon.data[0] && icon.data[0].imageUrl) || "",
      banner: (b && b.thumbnails && b.thumbnails[0] && b.thumbnails[0].imageUrl) || "",
    };
  });
}
// on ne propose de rejoindre que si Roblox montre la partie
async function joinState(uid) {
  return cached(joinCache, uid, 15000, async () => {
    const p = (await fetchPresence([uid]))[uid] || {};
    return { join: p.userPresenceType === 2 && !!(p.gameId || p.placeId) };
  });
}
async function friendCard(id) {
  return cached(cardCache, id, 30000, async () => {
    const count = (kind) => api(`https://friends.roblox.com/v1/users/${id}/${kind}/count`).then((d) => d.count, () => null);
    const [pres, friends, followers, following, saved, user, thumbs] = await Promise.all([
      fetchPresence([id]).then((x) => x[id] || null, () => null), count("friends"), count("followers"), count("followings"),
      get("pres").then((x) => (x.pres || {})[id] || null),
      api(`https://users.roblox.com/v1/users/${id}`).catch(() => null), thumbsFor([id]).catch(() => ({})),
    ]);
    const p = pres || {}, type = p.userPresenceType || 0, playing = type === 2;
    const sess = saved && saved.session;
    return {
      type, friends, followers, following,
      name: (user && user.name) || "", display: (user && user.displayName) || "", thumb: thumbs[id] || "",
      location: playing ? p.lastLocation || "" : "",
      // durée connue seulement pour un joueur suivi, et pour la même partie
      since: playing && p.gameId && sess && sess.gameId === p.gameId ? sess.start : null,
      seen: (saved && saved.lastOnline) || null,
      placeId: playing ? p.placeId || p.rootPlaceId || null : null,
      gameId: playing ? p.gameId || null : null,
      game: playing && p.universeId ? await gameCard(p.universeId) : null,
    };
  });
}

async function accountList() {
  await syncCookieIfChanged().catch(() => {});
  const me = await getMe().catch(() => null);
  const { accounts = {} } = await get("accounts");
  const list = Object.values(accounts).map((a) => ({ id: a.id, name: a.name, display: a.display, status: a.status || "ok", saved: a.saved }));
  const thumbs = await thumbsFor(list.map((a) => a.id));
  for (const a of list) a.thumb = thumbs[a.id] || "";
  list.sort((a, b) => (a.display || a.name || "").localeCompare(b.display || b.name || "", "fr", { sensitivity: "base" }));
  return { list, currentId: me ? me.id : null, current: me ? { id: me.id, name: me.name, display: me.displayName, saved: !!accounts[me.id] } : null, max: MAX_ACCOUNTS };
}
async function accountSaveCurrent() {
  const ck = await readCookie();
  if (!ck) throw new Error(L("Aucun compte connecté dans ce Chrome", "No account is signed in on this Chrome"));
  const me = await getMe(ck);
  if (!me) throw new Error(L("Session Roblox invalide", "Invalid Roblox session"));
  const { accounts = {} } = await get("accounts");
  if (!accounts[me.id] && Object.keys(accounts).length >= MAX_ACCOUNTS) throw new Error(L("Limite de " + MAX_ACCOUNTS + " comptes atteinte", "Limit of " + MAX_ACCOUNTS + " accounts reached"));
  accounts[me.id] = { id: me.id, name: me.name, display: me.displayName, cookie: ck, saved: (accounts[me.id] && accounts[me.id].saved) || Date.now(), status: "ok", checked: Date.now() };
  await set({ accounts });
  return me;
}
async function accountSwitch(id) {
  await syncCurrent().catch(() => {});
  const { accounts = {} } = await get("accounts");
  const target = accounts[id];
  if (!target) throw new Error(L("Compte inconnu", "Unknown account"));
  const previous = await readCookie();
  await writeCookie(target.cookie);
  let me = null;
  try { me = await whoAmI(); } catch (e) {}
  if (!me || String(me.id) !== String(id)) {
    if (previous) await writeCookie(previous); else await chrome.cookies.remove({ url: COOKIE_URL, name: COOKIE_NAME });
    target.status = "expired";
    await set({ accounts });
    throw new Error(L("La session de ce compte a expiré. Connecte-toi dessus, puis clique sur « Enregistrer le compte actuel ».", "This account's session has expired. Sign in to it, then click “Save current account”."));
  }
  target.status = "ok"; target.name = me.name; target.display = me.displayName;
  await set({ accounts });
  lastCookieValue = target.cookie.value;
  meCache = { cookie: target.cookie.value, me };
  return me;
}
async function accountAddNew() {
  // enregistre l'actuel pour ne pas le perdre, puis efface le cookie LOCAL (sans se déconnecter côté Roblox)
  const ck = await readCookie();
  if (ck) {
    try { await accountSaveCurrent(); } catch (e) { throw new Error(L("Impossible d'enregistrer le compte actuel avant : ", "Couldn't save the current account first: ") + e.message); }
    await chrome.cookies.remove({ url: COOKIE_URL, name: COOKIE_NAME });
    setCsrf(""); lastCookieValue = null; meCache = null;
  }
}
async function accountRemove(id) {
  const { accounts = {} } = await get("accounts");
  delete accounts[id];
  await set({ accounts });
}

// ---------- messages depuis les pages ----------
// Avant / après de chaque changement de skin : on part du skin actuel et on remonte l'historique (30 derniers).
// Rien de plus à stocker, et ça marche aussi pour les changements déjà enregistrés.
function withSkins(events, avatar) {
  if (!avatar) return events;
  const out = events.slice(), list = (m) => Object.entries(m).map(([id, name]) => ({ id, name }));
  let items = Object.assign({}, avatar.items), body = avatar.body, n = 0;
  for (let i = out.length - 1; i >= 0 && n < 30; i--) {
    const e = out[i];
    if (e.type !== "avatar_change") continue;
    const d = e.data, before = Object.assign({}, items);
    let was = d.bodyWas, guessed = false;
    if (!was && d.body) { // corps d'avant non enregistré (changements d'avant la 0.9.6) : R15, le cas de presque tout le monde
      try { const b = JSON.parse(body); b[1] = "R15"; was = JSON.stringify(b); guessed = true; } catch (err) {}
    }
    was = was || body;
    for (const x of d.added || []) delete before[x.id];
    for (const x of d.removed || []) before[x.id] = x.name;
    out[i] = Object.assign({}, e, { data: Object.assign({}, d, { before: { items: list(before), body: was, guessed }, after: { items: list(items), body } }) });
    items = before; body = was; n++;
  }
  return out;
}
// 300 derniers événements + les plus anciens changements d'amis (leur rectangle) et autres changements rares
function eventsFor(all, uid) {
  const mine = all.filter((e) => e.uid === uid);
  const old = mine.slice(0, -300);
  const friend = (e) => /^friend_(add|remove|count)$/.test(e.type);
  const skins = old.filter((e) => e.type === "avatar_change").slice(-30);
  const pick = new Set(skins.concat(old.filter(friend).slice(-300), old.filter((e) => !friend(e) && isRare(e)).slice(-200)));
  return old.filter((e) => pick.has(e)).concat(mine.slice(-300));
}
const SETTINGS_URL = "https://apis.roblox.com/user-settings-api/v1/user-settings";
const searchCache = new Map();
let pendCache = null, reqCache = null;
// change un réglage de confidentialité, puis relit la valeur enregistrée pour vérifier
// plusieurs réglages peuvent partir dans la même demande : { clé: valeur, ... }
async function setSettings(values) {
  const body = JSON.stringify(values);
  let ok = false, err = "";
  // Roblox change ses réglages en POST (le PATCH est refusé : 400 ou bloqué par CORS selon le contexte)
  for (const method of ["POST", "PATCH"]) {
    try { await api(SETTINGS_URL, { method, body }); ok = true; break; } catch (e) { err = e.message + (e.detail ? " — " + e.detail : ""); if (e.status !== 405 && e.status !== 404) break; }
  }
  if (!ok) return { ok: false, error: err };
  const d = await api(SETTINGS_URL + "/settings-and-options");
  for (const key in values) {
    const cur = d[key] && d[key].currentValue;
    if (cur !== values[key]) return { ok: false, current: cur, error: L("Roblox a gardé la valeur ", "Roblox kept the value ") + cur + " (" + key + ")" };
  }
  return { ok: true };
}
const setSetting = (key, value) => setSettings({ [key]: value });
// valeur du statut en ligne qui correspond à chaque choix de « Jeu en cours »
const ONLINE_FOR = { All: "AllUsers", Followers: "FriendsFollowingAndFollowers", Following: "FriendsAndFollowing", Friends: "Friends", TrustedFriends: "TrustedFriends", NoOne: "NoOne" };

// ---------- comptes bannis ----------
// Roblox renvoie leur profil vers une page « 404 » qui ne dit plus de qui il s'agissait. On retient, par onglet,
// le profil demandé, pour que cette page puisse afficher sa fiche (banned.js).
if (chrome.webRequest) {
  const PAGES = { urls: ["https://www.roblox.com/*"], types: ["main_frame"] };
  chrome.webRequest.onBeforeRequest.addListener((d) => {
    if (!d.url.includes("/request-error")) chrome.storage.session.remove("gone:" + d.tabId);
  }, PAGES);
  chrome.webRequest.onBeforeRedirect.addListener((d) => {
    const m = /^https:\/\/www\.roblox\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/(\d+)\/profile/i.exec(d.url);
    if (m && d.redirectUrl.includes("/request-error")) chrome.storage.session.set({ ["gone:" + d.tabId]: m[1] });
  }, PAGES);
}

chrome.runtime.onMessage.addListener((msg, sender, send) => {
  (async () => {
    try {
      if (msg.type === "gone:get") {
        const key = "gone:" + (sender.tab && sender.tab.id);
        return send({ ok: true, uid: (await chrome.storage.session.get(key))[key] || null });
      }
      await loadMem();
      if (msg.lang && msg.lang !== mem.lang) await set({ lang: msg.lang });
      if (msg.type === "getState") {
        const S = await get(["tracked", "snap", "events", "stats", "pres", "status", "aliases", "sentReq", "viewer"]);
        const uid = uidOf(msg.uid);
        const sent = (S.sentReq || {})[uid];
        const snap = (S.snap || {})[uid] || {};
        send({
          ok: true,
          tracked: (S.tracked || {})[uid] || null,
          events: withSkins(eventsFor(S.events || [], uid), ((S.snap || {})[uid] || {}).avatar),
          stats: (S.stats || {})[uid] || { days: {} },
          aliases: (S.aliases || {})[uid] || [],
          sentRequest: sent && (S.viewer === undefined || sent.by === S.viewer) ? sent.t : null,
          worn: snap.worn || [],
          pres: ((S.pres || {})[uid] || null),
          counts: Object.fromEntries(["friends", "following", "followers", "badges"].map((k) =>
            [k, snap.hidden && snap.hidden[k] ? snap.hidden[k].count : snap[k] ? Object.keys(snap[k]).length : null])),
          hidden: Object.keys(snap.hidden || {}),
          status: S.status || {},
        });
      } else if (msg.type === "getAll") {
        const S = await get(["tracked", "events", "pres", "status", "aliases", "news"]);
        send({ ok: true, tracked: S.tracked || {}, events: (S.events || []).slice(-250), pres: S.pres || {}, status: S.status || {}, aliases: S.aliases || {}, news: S.news || [] });
        if ((S.news || []).length && !msg.peek) { await set({ news: [] }); await paintBadge(); } // lu : le compteur repart de zéro
      } else if (msg.type === "setTrack") {
        await lock(async () => {
          const S = await get(["tracked", "snap"]);
          S.tracked = S.tracked || {};
          const uid = uidOf(msg.uid);
          const f = msg.features || {};
          const any = Object.values(f).some(Boolean);
          if (!any) delete S.tracked[uid];
          else {
            const old = S.tracked[uid] || { since: Date.now() };
            // date de début par catégorie : une catégorie recochée repart de maintenant, ici comme sur le serveur
            const from = Object.assign({}, old.from);
            for (const k in f) { if (!f[k]) delete from[k]; else if (!(old.features && old.features[k])) from[k] = Date.now(); }
            S.tracked[uid] = { name: msg.name || old.name, since: old.since, features: f, from };
            // une fonction réactivée repart d'une nouvelle base
            S.snap = S.snap || {};
            S.snap[uid] = S.snap[uid] || { last: {} };
            for (const k of ["friends", "following", "followers", "badges", "bio", "name", "avatar"]) {
              if (!f[k]) {
                delete S.snap[uid][k];
                if (S.snap[uid].last) delete S.snap[uid].last[k];
                if (mem.sched && mem.sched[uid]) delete mem.sched[uid][k];
              }
            }
          }
          await set({ tracked: S.tracked, snap: S.snap });
        });
        tick().catch(() => {});
        send({ ok: true });
      } else if (msg.type === "clearHistory") {
        await lock(async () => {
          const S = await get(["tracked", "events", "stats", "snap", "pres", "aliases", "news", "sentReq", "gaps"]);
          const uid = uidOf(msg.uid), now = Date.now();
          const gone = new Set((S.events || []).filter((e) => e.uid === uid).map((e) => e.id));
          S.events = (S.events || []).filter((e) => e.uid !== uid);
          if (S.stats) delete S.stats[uid];
          if (S.aliases) delete S.aliases[uid];
          if (S.sentReq) delete S.sentReq[uid];
          if (S.snap && S.snap[uid]) { delete S.snap[uid].worn; delete S.snap[uid].when; }
          if (S.pres && S.pres[uid]) S.pres[uid].session = null;
          for (const g of S.gaps || []) if (g.pres) delete g.pres[uid];
          // les dates de début avancent : le serveur efface aussi ce que MOI SEUL pouvais lire
          const tr = (S.tracked || {})[uid];
          if (tr) { tr.since = now; tr.from = Object.fromEntries(Object.keys(tr.features).filter((k) => tr.features[k]).map((k) => [k, now])); }
          await set({ tracked: S.tracked || {}, events: S.events, stats: S.stats || {}, snap: S.snap || {}, pres: S.pres || {}, aliases: S.aliases || {}, sentReq: S.sentReq || {}, gaps: S.gaps || [], news: (S.news || []).filter((id) => !gone.has(id)) });
          await paintBadge();
        });
        tick().catch(() => {});
        send({ ok: true });
      } else if (msg.type === "settings:get") {
        const d = await api(SETTINGS_URL + "/settings-and-options");
        send({ ok: true, data: d[msg.key] || null });
      } else if (msg.type === "settings:getAll") {
        // les réglages du panneau Confidentialité, en une seule demande
        const d = await api(SETTINGS_URL + "/settings-and-options");
        const data = {};
        for (const k of (msg.keys || []).slice(0, 12)) data[k] = d[k] || null;
        send({ ok: true, data });
      } else if (msg.type === "settings:set") {
        // « Jeu en cours » : Roblox n'accepte une valeur que si le statut en ligne a déjà la même (sinon : HTTP 400).
        // On règle donc TOUJOURS le statut en ligne d'abord, sur la valeur équivalente, puis le jeu en cours.
        let also = "";
        if (msg.key === "whoCanJoinMeInExperiences" && ONLINE_FOR[msg.value]) {
          const d = await api(SETTINGS_URL + "/settings-and-options");
          const on = d.whoCanSeeMyOnlineStatus, want = ONLINE_FOR[msg.value];
          if (on && on.currentValue !== want && (on.options || []).some((o) => o.option && o.option.optionValue === want)) {
            const r1 = await setSetting("whoCanSeeMyOnlineStatus", want);
            if (!r1.ok) return send({ ok: false, error: L("Statut en ligne : ", "Online status: ") + r1.error });
            also = "whoCanSeeMyOnlineStatus";
          }
        }
        const r = await setSetting(msg.key, msg.value);
        send(Object.assign({ also }, r));
      } else if (msg.type === "thumbs:get") {
        const [u, p, a] = await Promise.all([thumbsFor((msg.u || []).slice(0, 200).map(Number)), placeThumbsFor((msg.p || []).slice(0, 200).map(Number)), assetThumbsFor((msg.a || []).slice(0, 200).map(Number))]);
        send({ ok: true, u, p, a });
      } else if (/^server:/.test(msg.type)) {
        let kept = false;
        if (msg.type === "server:newkey") await lock(serverNewKey);
        if (msg.type === "server:save") await lock(() => serverSave(msg.url, msg.code));
        if (msg.type === "server:off") kept = await lock(serverOff);
        send(Object.assign({ ok: true, kept }, await serverInfo()));
      } else if (msg.type === "wear:state") {
        const av = await api("https://avatar.roblox.com/v2/avatar/avatar");
        send({ ok: true, worn: (av.assets || []).map((x) => [x.id, x.assetType && x.assetType.id || 0]) });
      } else if (msg.type === "wear:types") {
        const ids = [...new Set((msg.ids || []).map(Number).filter(Boolean))].slice(0, 120);
        send({ ok: true, types: (await tryTypes(ids)).map((x) => [x.id, x.typeId]) });
      } else if (msg.type === "wear:add") {
        // « Ajouter en plus » dans l'éditeur d'avatar : porte l'objet sans retirer ceux du même type (le serveur de Roblox l'accepte)
        const id = Number(msg.id);
        if (!id) throw new Error("id");
        const ty = (await tryTypes([id]))[0];
        if (!ty || !WEAR_MULTI.has(ty.typeId)) throw new Error(L("Seuls les chapeaux et les accessoires peuvent s'ajouter en plus.", "Only hats and accessories can be added on top."));
        const av = await api("https://avatar.roblox.com/v2/avatar/avatar");
        const cur = (av.assets || []).map((x) => (x.meta ? { id: x.id, meta: x.meta } : { id: x.id }));
        if (cur.some((x) => Number(x.id) === id)) { send({ ok: true, already: true }); return; }
        await api("https://avatar.roblox.com/v2/avatar/set-wearing-assets", { method: "POST", body: JSON.stringify({ assets: cur.concat([{ id }]) }) });
        const after = await api("https://avatar.roblox.com/v2/avatar/avatar");
        const ok = (after.assets || []).some((x) => Number(x.id) === id);
        if (!ok) throw new Error(L("Roblox n'a pas gardé l'objet (le possèdes-tu ?)", "Roblox did not keep the item (do you own it?)"));
        send({ ok: true, count: (after.assets || []).filter((x) => x.assetType && x.assetType.id === ty.typeId).length });
      } else if (msg.type === "prof:ensure") {
        // profil ouvert sans recharger la page : on charge ici les scripts qui ne sont normalement chargés que sur les pages de profil
        const tabId = sender.tab && sender.tab.id;
        if (tabId != null) {
          await chrome.scripting.executeScript({ target: { tabId }, files: ["three-bundle.js", "rbxm.js", "anim.js", "avatar3d.js", "profile.js"] });
        }
        send({ ok: true });
      } else if (msg.type === "profile:fast" || msg.type === "profile:more" || msg.type === "profile:extra") {
        const uid = Number(msg.uid);
        if (!(Number.isSafeInteger(uid) && uid > 0)) return send({ ok: false, error: "bad request" });
        const fast = msg.type === "profile:fast", map = fast ? profFastCache : msg.type === "profile:extra" ? profExtraCache : profMoreCache;
        if (msg.force) map.delete(uid);
        try {
          const v = await cached(map, uid, 60000, () => (fast ? profileFast(uid) : msg.type === "profile:extra" ? profileExtra(uid) : profileMore(uid)));
          send(Object.assign({ ok: true }, v));
        } catch (e) { send({ ok: false, status: e.status || 0, error: e.detail || (e.status ? "HTTP " + e.status : "") }); }
      } else if (msg.type === "profile:act") {
        // ajouter / retirer un ami, suivre / ne plus suivre : seulement sur un clic dans la page du profil
        const me = await getMe();
        if (!me) return send({ ok: false, error: L("non connecté", "not signed in") });
        const uid = Number(msg.uid), path = { friend: "request-friendship", unfriend: "unfriend", follow: "follow", unfollow: "unfollow" }[msg.act];
        // bloquer / débloquer et surnom : mêmes adresses que la page de profil de Roblox
        const other = { block: "block-user", unblock: "unblock-user" }[msg.act];
        if (!(Number.isSafeInteger(uid) && uid > 0) || uid === me.id || !(path || other || msg.act === "alias")) return send({ ok: false, error: "bad request" });
        try {
          // une demande d'ami dit aussi d'où elle vient, comme depuis la page de profil de Roblox
          if (path) await api(`https://friends.roblox.com/v1/users/${uid}/${path}`, msg.act === "friend" ? { method: "POST", body: JSON.stringify({ friendshipOriginSourceType: "UserProfile" }) } : { method: "POST" });
          else if (other) await api(`https://apis.roblox.com/user-blocking-api/v1/users/${uid}/${other}`, { method: "POST" });
          else await api("https://contacts.roblox.com/v1/user/tag", { method: "POST", body: JSON.stringify({ targetUserId: uid, userTag: String(msg.value || "").trim().slice(0, 20) }) });
        }
        catch (e) { return send({ ok: false, error: e.detail || (e.status ? "HTTP " + e.status : "") }); }
        profFastCache.delete(uid); profExtraCache.delete(uid); idsCache.delete(me.id); peopleCache.clear();
        send({ ok: true });
      } else if (msg.type === "profile:friends") {
        // 403 : liste cachée pour ce profil seulement, ce n'est pas « trop de demandes »
        try { send({ ok: true, list: await together("friends:" + Number(msg.uid), () => profileFriends(Number(msg.uid))) }); }
        catch (e) { if (e.status !== 403) throw e; send({ ok: true, list: [], hidden: true }); }
      } else if (msg.type === "servers:list") {
        // serveurs publics d'UN lieu précis (ex. « Blade Ball: Voice Server »), pas ceux du jeu principal
        const place = Number(msg.placeId);
        if (!(Number.isSafeInteger(place) && place > 0)) return send({ ok: false, error: "bad request" });
        // la page d'un jeu ne lit qu'une page (100 serveurs) : affichée tout de suite et sans fâcher Roblox
        const maxPages = Number(msg.pages) === 1 ? 1 : 6, skey = place + ":" + maxPages;
        if (msg.force) srvListCache.delete(skey);
        const got = await cached(srvListCache, skey, 15000, async () => {
          const out = [];
          let cursor = "";
          for (let i = 0; i < maxPages; i++) {
            const d = await api(`https://games.roblox.com/v1/games/${place}/servers/Public?limit=100&sortOrder=Desc${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`);
            // Roblox ne donne que 5 « jetons » de joueurs par serveur : c'est ce qui permet d'afficher leurs têtes
            for (const x of d.data || []) out.push({ id: x.id, n: x.playing || 0, max: x.maxPlayers || 0, ping: x.ping == null ? null : x.ping, fps: x.fps ? Math.round(x.fps) : 0, tokens: (x.playerTokens || []).slice(0, 5) });
            cursor = d.nextPageCursor;
            if (!cursor) break;
          }
          const tokens = out.flatMap((x) => x.tokens), heads = {};
          const chunks = [];
          for (let i = 0; i < tokens.length; i += 100) chunks.push(tokens.slice(i, i + 100));
          await Promise.all(chunks.map(async (c) => {
            try {
              const d = await api("https://thumbnails.roblox.com/v1/batch", { method: "POST", body: JSON.stringify(c.map((t, i) => ({ requestId: String(i), token: t, type: "AvatarHeadshot", size: "150x150", format: "Png", isCircular: true }))) });
              (d.data || []).forEach((x, i) => { if (x.state === "Completed" && x.imageUrl) heads[c[Number(x.requestId)] !== undefined ? c[Number(x.requestId)] : c[i]] = x.imageUrl; });
            } catch (e) { /* pas de têtes : la liste reste utilisable */ }
          }));
          return { servers: out, heads };
        });
        send({ ok: true, servers: got.servers, heads: got.heads });
      } else if (/^act:/.test(msg.type)) {
        try { send(Object.assign({ ok: true }, await actHandle(msg))); }
        catch (e) { send({ ok: false, status: e.status || 0, error: actError(e) }); }
      } else if (/^page:/.test(msg.type)) {
        const uid = Number(msg.uid), id = Number(msg.id), hasId = Number.isSafeInteger(id) && id > 0;
        try {
          let v = null;
          if (msg.type === "page:charts") v = await together("charts:" + !!msg.world, () => pgCharts(!!msg.world));
          else if (msg.type === "page:menu") v = await together("menu", pgMenu);
          else if (msg.type === "page:catalog") v = await pgCatalog(msg);
          else if (msg.type === "page:inv" && Number.isSafeInteger(uid) && uid > 0) v = await pgInventory(uid, msg.cat, msg.cursor);
          else if (msg.type === "page:comms" && Number.isSafeInteger(uid) && uid > 0) v = await pgCommunities(uid);
          else if (msg.type === "page:badges") { const who = Number.isSafeInteger(uid) && uid > 0 ? uid : ((await getMe()) || {}).id; if (who) v = { uid: who, flags: await profileFlags(who) }; }
          else if (msg.type === "page:item" && hasId) v = await pgItem(id, !!msg.bundle);
          else if (msg.type === "page:fav" && hasId) v = await pgFav(id, !!msg.bundle, !!msg.on);
          else if (msg.type === "page:group" && hasId) v = await pgGroup(id);
          else if (msg.type === "page:gact" && hasId) v = await pgGroupAct(id, String(msg.act || ""));
          else if (msg.type === "page:gmembers" && hasId && Number.isSafeInteger(Number(msg.role)) && Number(msg.role) > 0) v = await pgGroupMembers(id, Number(msg.role), msg.cursor);
          else if (msg.type === "page:search" && (msg.kind === "users" || msg.kind === "communities")) v = await pgSearch(msg.kind, msg.keyword);
          else if (/^page:(topics|resale|recs|thumbs)$/.test(msg.type)) v = await pgShop(msg);
          else if (/^page:(msgs|msgread|trades|trade|tx|txsum|favgames|gamesearch|badge|pass)$/.test(msg.type)) v = await pgMore(msg);
          send(v ? Object.assign({ ok: true }, v) : { ok: false, error: "bad request" });
        } catch (e) { send({ ok: false, status: e.status || 0, error: e.status ? "HTTP " + e.status : String((e && e.message) || e) }); }
      } else if (/^av:/.test(msg.type)) {
        try { send(Object.assign({ ok: true }, await avHandle(msg))); }
        catch (e) { send({ ok: false, status: e.status || 0, error: e.detail || (e.status ? "HTTP " + e.status : String((e && e.message) || e)) }); }
      } else if (msg.type === "game:get") {
        const place = Number(msg.placeId);
        if (!(Number.isSafeInteger(place) && place > 0)) return send({ ok: false, error: "bad request" });
        try {
          const u = Number(msg.universeId) > 0 ? Number(msg.universeId) : await gpUniverse(place);
          if (!u) return send({ ok: false, status: 404 });
          gpUni.set(place, u);
          send({ ok: true, game: await gpCore(u) });
        } catch (e) { send({ ok: false, status: e.status || 0, error: e.detail || "" }); }
      } else if (msg.type === "game:me") {
        send(Object.assign({ ok: true }, await gpMine(Number(msg.universeId))));
      } else if (msg.type === "game:more") {
        send(Object.assign({ ok: true }, await gpMore(Number(msg.universeId))));
      } else if (msg.type === "game:act") {
        try { await gpAct(Number(msg.universeId), String(msg.act), !!msg.on); send({ ok: true }); }
        catch (e) { send({ ok: false, error: e.detail || e.message }); }
      } else if (msg.type === "panel:friends") {
        send(Object.assign({ ok: true }, await friendPanel()));
      } else if (msg.type === "tryon:get") {
        try { send(Object.assign({ ok: true }, await tryOn(msg.kind === "Bundle" ? "Bundle" : "Asset", msg.id))); }
        catch (e) { send({ ok: false, error: e.detail || (e.status ? "HTTP " + e.status : String(e.message || e)) }); }
      } else if (msg.type === "profile:card") {
        send(Object.assign({ ok: true }, await friendCard(Number(msg.uid))));
      } else if (msg.type === "join:state") {
        send(Object.assign({ ok: true }, await joinState(Number(msg.uid))));
      } else if (msg.type === "queue:get") {
        send(Object.assign({ ok: true }, await queueOf(Number(msg.placeId), String(msg.gameId))));
      } else if (msg.type === "profile:server") {
        const placeId = Number(msg.placeId), gameId = String(msg.gameId);
        send(Object.assign({ ok: true }, await cached(serverCache, gameId, 20000, () => findServer(placeId, gameId))));
      } else if (msg.type === "profile:sections") {
        send(Object.assign({ ok: true }, await profileSections(Number(msg.uid))));
      } else if (msg.type === "profile:values") {
        send({ ok: true, values: await valuesFor(Array.isArray(msg.ids) ? msg.ids.map(Number).filter(Number.isFinite) : []) });
      } else if (msg.type === "profile:limiteds") {
        send(Object.assign({ ok: true }, await limitedsOf(Number(msg.uid))));
      } else if (msg.type === "profile:outfits") {
        try { send(Object.assign({ ok: true }, await outfitsOf(Number(msg.uid), msg.force))); }
        catch (e) { send({ ok: false, error: e.detail || (e.status ? "HTTP " + e.status : "") }); }
      } else if (msg.type === "profile:info") {
        send(Object.assign({ ok: true }, await together("info:" + Number(msg.uid) + (msg.force ? "!" : ""), () => profileInfo(Number(msg.uid), msg.force))));
      } else if (msg.type === "profile:setbio") {
        // seulement ta propre bio, et seulement quand tu cliques sur « Enregistrer » (même demande que la page de Roblox)
        try {
          const me = await getMe();
          const text = String(msg.text || "").slice(0, 1000);
          await api("https://users.roblox.com/v1/description", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ description: text }).toString() });
          profCache.delete(me.id);
          const saved = await bioOf(me.id).catch(() => null); // ce que Roblox a gardé (mots filtrés compris)
          send({ ok: true, bio: saved === null ? text : saved });
        } catch (e) { send({ ok: false, error: e.detail || (e.status ? "HTTP " + e.status : "") }); }
      } else if (msg.type === "names:history") {
        const d = await api(`https://users.roblox.com/v1/users/${Number(msg.uid)}/username-history?limit=100&sortOrder=Desc`);
        send({ ok: true, names: (d.data || []).map((x) => x.name) });
      } else if (msg.type === "search:games") {
        // jeux proposés pendant que tu tapes dans la barre du haut
        const term = String(msg.term || "").slice(0, 40).trim();
        if (term.length < 3) return send({ ok: true, games: [] });
        const games = await cached(gameSearchCache, term.toLowerCase(), 300000, async () => {
          const d = await api(`https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(term)}&pageType=all&sessionId=${crypto.randomUUID()}`);
          const list = [];
          for (const g of d.searchResults || []) for (const x of (g.contentGroupType === "Game" && g.contents) || []) if (!x.isSponsored && x.rootPlaceId && list.length < 4) list.push({ u: x.universeId, p: x.rootPlaceId, n: x.name, pc: x.playerCount || 0, i: "" });
          if (list.length) {
            const ic = await api(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${list.map((x) => x.u).join(",")}&size=50x50&format=Png&isCircular=false`).catch(() => ({}));
            for (const x of ic.data || []) { const g = list.find((y) => y.u === x.targetId); if (g && x.state === "Completed") g.i = x.imageUrl || ""; }
          }
          return list;
        });
        send({ ok: true, games });
      } else if (msg.type === "users:search") {
        const term = String(msg.term || "").slice(0, 40);
        const key = term.toLowerCase();
        // d'abord les joueurs que j'ai suivis, y compris sous un ancien nom
        const local = term.length >= 3 ? aliasMatches(term).slice(0, 3) : [];
        const merge = async (found) => {
          // le compte au pseudo exact passe devant (même banni), sauf si un joueur suivi porte exactement ce nom
          const same = (u) => [u.name, u.displayName, u.was].some((v) => v && String(v).toLowerCase() === key);
          const list = [];
          for (const u of [...local.filter(same), ...found.filter((x) => x.exact), ...local, ...found]) {
            if (list.length >= 4 || list.some((x) => x.id === u.id)) continue;
            list.push(Object.assign({}, found.find((x) => x.id === u.id), u));
          }
          const th = list.length ? await thumbsFor(list.map((u) => u.id)) : {};
          return list.map((u) => Object.assign({}, u, { thumb: th[u.id] || "" }));
        };
        const hit = searchCache.get(key);
        if (hit && Date.now() - hit.t < 300000) return send({ ok: true, users: await merge(hit.users) });
        // recherche exacte + recherche partielle EN PARALLÈLE
        const [exact, fuzzy] = await Promise.all([
          api("https://users.roblox.com/v1/usernames/users", { method: "POST", body: JSON.stringify({ usernames: [term], excludeBannedUsers: false }) }).catch(() => ({})),
          api(`https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(term)}&limit=10`).catch(() => ({})),
        ]);
        const users = [];
        const wanted = (exact.data || [])[0];
        if (wanted) {
          const banned = await api(`https://users.roblox.com/v1/users/${wanted.id}`).then((d) => !!d.isBanned, () => false);
          users.push({ id: wanted.id, name: wanted.name, displayName: wanted.displayName, exact: true, banned, verified: !!wanted.hasVerifiedBadge });
        }
        for (const u of fuzzy.data || []) if (!users.find((x) => x.id === u.id)) users.push({ id: u.id, name: u.name, displayName: u.displayName, verified: !!u.hasVerifiedBadge });
        const top = users.slice(0, 4);
        searchCache.set(key, { t: Date.now(), users: top });
        if (searchCache.size > 200) searchCache.delete(searchCache.keys().next().value);
        send({ ok: true, users: await merge(top) });
      } else if (msg.type === "request:sent") {
        // on ne note « envoyée depuis ce profil » que si Roblox confirme que la demande est partie
        const me = await getMe();
        const uid = uidOf(msg.uid);
        if (!me) return send({ ok: false });
        const d = await api(`https://friends.roblox.com/v1/users/${me.id}/friends/statuses?userIds=${Number(uid)}`);
        const status = d.data && d.data[0] && d.data[0].status;
        if (status !== "RequestSent") return send({ ok: false });
        await lock(async () => {
          const all = Object.assign({}, (await get("sentReq")).sentReq, { [uid]: { t: Date.now(), by: me.id } });
          await set({ sentReq: all });
        });
        send({ ok: true });
      } else if (msg.type === "price:missing") {
        send(Object.assign({ ok: true }, await missingCost(msg.ids || [])));
      } else if (msg.type === "outfits:items") {
        send({ ok: true, map: await outfitItems((msg.ids || []).map(String).filter((x) => /^\d+$/.test(x)).slice(0, 20)) });
      } else if (msg.type === "item:info") {
        send({ ok: true, items: await itemInfo(msg.ref) });
      } else if (msg.type === "pending:get") {
        const me = await getMe();
        if (!me) return send({ ok: false, error: L("non connecté", "not signed in") });
        if (pendCache && pendCache.id === me.id && Date.now() - pendCache.t < 60000) return send({ ok: true, pending: pendCache.v });
        const t = await api(`https://economy.roblox.com/v2/users/${me.id}/transaction-totals?timeFrame=Month&transactionType=summary`);
        pendCache = { id: me.id, t: Date.now(), v: t.pendingRobuxTotal || 0 };
        send({ ok: true, pending: pendCache.v });
      } else if (msg.type === "outfits:thumbs") {
        // vignettes de tenues à (re)charger : état Completed → image, Pending → à réessayer, Blocked → impossible
        const ids = (msg.ids || []).map(String).filter((x) => /^\d+$/.test(x)).slice(0, 100);
        const map = {};
        const parts = [];
        for (let i = 0; i < ids.length; i += 20) parts.push(ids.slice(i, i + 20));
        for (const d of await Promise.all(parts.map((c) => api(`https://thumbnails.roblox.com/v1/users/outfits?userOutfitIds=${c.join(",")}&size=150x150&format=Png&isCircular=false`)))) // tous les paquets en même temps
          for (const x of d.data || []) map[x.targetId] = { s: x.state, u: x.imageUrl || "" };
        send({ ok: true, map });
      } else if (msg.type === "requests:get") {
        // demandes d'amis reçues : date d'envoi + comment la personne t'a trouvé
        const me = await getMe();
        if (!me) return send({ ok: false, error: L("non connecté", "not signed in") });
        send({ ok: true, map: (await loadRequests(me)).map });
      } else if (msg.type === "requests:list") {
        // page des demandes en cartes : toute la liste avec noms et jeux d'origine (les images viennent après, par page)
        const me = await getMe();
        if (!me) return send({ ok: false, error: L("non connecté", "not signed in") });
        if (msg.force) reqCache = null;
        // first : seulement les 100 premières (affichage immédiat), la suite arrive avec l'appel complet
        const c = await loadRequests(me, !!msg.first && !msg.force);
        const ids = c.list.map((e) => e.id);
        const [pr, games] = await Promise.all([profilesFor(ids), gamesFor([...new Set(c.list.map((e) => e.uni).filter(Boolean))])]);
        const items = c.list.map((e) => {
          const p = reqProf.get(e.id);
          return Object.assign({}, e, p ? { n: p.n, d: p.d, v: p.v } : p === null ? { gone: true } : {});
        });
        send({ ok: true, me: me.id, items, games, partial: pr.failed.size > 0 });
      } else if (msg.type === "mine:get") {
        const S = await get(["mine"]);
        send({ ok: true, log: ((S.mine && S.mine.log) || []).slice(-300).reverse() });
      } else if (msg.type === "home:get") {
        // accueil : tout vient d'UNE requête de Roblox (la même que sa propre page) + les icônes des jeux
        const me = await getMe();
        if (!me) return send({ ok: false, error: L("non connecté", "not signed in") });
        if (msg.force) homeCache.delete(me.id);
        try {
          const d = await cached(homeCache, me.id, 45000, async () => {
            const r = await api("https://apis.roblox.com/discovery-api/omni-recommendation", { method: "POST", body: JSON.stringify({ pageType: "Home", sessionId: crypto.randomUUID(), supportedTreatmentTypes: ["SortlessGrid", "Carousel"] }) });
            const meta = (r.contentMetadata && r.contentMetadata.Game) || {};
            const sorts = [], ids = new Set();
            for (const s of r.sorts || []) {
              const games = [];
              for (const x of s.recommendationList || []) {
                if (x.contentType !== "Game") continue;
                const g = meta[x.contentId];
                if (!g || !g.rootPlaceId) continue;
                games.push({ u: Number(g.universeId || x.contentId), p: Number(g.rootPlaceId), n: String(g.name || "").slice(0, 80), up: g.totalUpVotes | 0, dn: g.totalDownVotes | 0, pc: g.playerCount | 0 });
                if (games.length >= 40) break;
              }
              if (!games.length) continue;
              for (const g of games) ids.add(g.u);
              sorts.push({ id: s.topicId, name: String(s.topic || "").slice(0, 60), games });
            }
            const icons = {}, arr = [...ids];
            const parts = Array.from({ length: Math.ceil(arr.length / 100) }, (_, i) => arr.slice(i * 100, i * 100 + 100));
            await Promise.all(parts.map((c) => api(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${c.join(",")}&returnPolicy=PlaceHolder&size=256x256&format=Webp&isCircular=false`).then((t) => { for (const x of t.data || []) if (x.imageUrl) icons[x.targetId] = x.imageUrl; }).catch(() => {})));
            return { sorts, icons };
          });
          const places = (msg.places || []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0).slice(0, 50), pins = {};
          if (places.length) { // icônes des jeux épinglés (par lieu)
            try { const t = await api(`https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${places.join(",")}&returnPolicy=PlaceHolder&size=256x256&format=Webp&isCircular=false`); for (const x of t.data || []) if (x.imageUrl) pins[x.targetId] = x.imageUrl; } catch (e) {}
          }
          send({ ok: true, sorts: d.sorts, icons: d.icons, pins });
        } catch (e) { send({ ok: false, error: e.detail || (e.status ? "HTTP " + e.status : "") }); }
      } else if (msg.type === "people:list") {
        // abonnés / abonnements en cartes (les tiens ou ceux d'un autre joueur) : ids dans l'ordre de Roblox, puis noms
        const me = await getMe();
        if (!me) return send({ ok: false, error: L("non connecté", "not signed in") });
        const kind = msg.kind === "followers" ? "followers" : msg.kind === "friends" ? "friends" : "followings";
        const uid = Number(msg.uid) || me.id;
        const key = kind + ":" + uid;
        if (msg.force) peopleCache.delete(key);
        const fetchPeople = async (maxPages) => {
          const list = [];
          let cursor = "", more = false;
          if (kind === "friends") { // la liste d'amis arrive d'un seul bloc
            const d = await api(`https://friends.roblox.com/v1/users/${uid}/friends`);
            for (const x of d.data || []) list.push({ id: x.id, n: x.name, d: x.displayName, v: !!x.hasVerifiedBadge });
            return { list, more: false };
          }
          for (let i = 0; i < maxPages; i++) {
            const d = await api(`https://friends.roblox.com/v1/users/${uid}/${kind}?limit=100&sortOrder=Desc${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`);
            for (const x of d.data || []) list.push({ id: x.id, n: x.name, d: x.displayName, v: !!x.hasVerifiedBadge });
            cursor = d.nextPageCursor;
            if (!cursor) break;
            if (i === 29) more = true;
          }
          return { list, more };
        };
        const hit = peopleCache.get(key);
        const c = msg.first && !hit ? await fetchPeople(1) : await cached(peopleCache, key, 120000, () => fetchPeople(30));
        const ids = c.list.map((e) => e.id);
        // amis : la présence (en ligne, en jeu, dernière connexion) arrive avec la liste
        const [pr, pres] = await Promise.all([profilesFor(ids), kind === "friends" ? fetchPresence(ids).catch(() => ({})) : Promise.resolve({})]);
        const items = c.list.map((e) => {
          const p = reqProf.get(e.id), q = pres[e.id];
          const extra = q ? { p: q.userPresenceType || 0, loc: q.userPresenceType === 2 ? q.lastLocation || "" : "", seen: q.lastOnline ? Date.parse(q.lastOnline) || 0 : 0 } : {};
          return Object.assign({}, e, extra, p ? { n: p.n, d: p.d, v: p.v } : p === null ? { gone: true } : {});
        });
        send({ ok: true, items, games: {}, more: c.more, partial: pr.failed.size > 0 });
      } else if (msg.type === "requests:enrich") {
        // images, présence, date d'inscription et photos des amis en commun, pour une page de cartes
        const me = await getMe();
        if (!me) return send({ ok: false, error: L("non connecté", "not signed in") });
        const ids = (msg.ids || []).slice(0, 80).map(Number).filter(Boolean);
        if (msg.light) return send({ ok: true, created: await createdFor(ids) });
        const byId = new Map([...((reqFirst && reqFirst.id === me.id && reqFirst.list) || []), ...((reqCache && reqCache.id === me.id && reqCache.list) || [])].map((e) => [e.id, e]));
        const mutNames = [];
        for (const id of ids) for (const n of ((byId.get(id) || {}).mut || []).slice(0, 3)) mutNames.push(n);
        const [heads, pres, created, mav] = await Promise.all([
          headsFor(ids, "150x150", false),
          fetchPresence(ids).catch(() => ({})),
          msg.nocreated ? Promise.resolve({}) : createdFor(ids), // les dates arrivent après, pour ne pas retarder les photos
          mutualAvatars(mutNames),
        ]);
        const types = {};
        for (const id of ids) types[id] = pres[id] ? pres[id].userPresenceType || 0 : 0;
        send({ ok: true, heads, pres: types, created, mav });
      } else if (msg.type === "requests:act") {
        // accepter / ignorer une demande, ou les ignorer toutes (décision prise dans la page, jamais automatiquement)
        const me = await getMe();
        if (!me) return send({ ok: false, error: L("non connecté", "not signed in") });
        const id = Number(msg.id);
        try {
          if (msg.act === "declineAll") await api("https://friends.roblox.com/v1/user/friend-requests/decline-all", { method: "POST" });
          else if (id && (msg.act === "accept" || msg.act === "decline")) await api(`https://friends.roblox.com/v1/users/${id}/${msg.act === "accept" ? "accept" : "decline"}-friend-request`, { method: "POST" });
          else return send({ ok: false, error: "bad request" });
        } catch (e) { return send({ ok: false, error: e.detail || e.message }); }
        if (reqCache) {
          if (msg.act === "declineAll") reqCache = null;
          else { reqCache.list = (reqCache.list || []).filter((e) => e.id !== id); delete reqCache.map[id]; }
        }
        if (msg.act === "decline") mineNote({ k: "decline", id, n: String(msg.name || "").slice(0, 60) });
        else if (msg.act === "declineAll") mineNote({ k: "declineAll", c: Number(msg.count) || 0 });
        send({ ok: true });
      } else if (msg.type === "accounts:list") {
        send(Object.assign({ ok: true }, await alock(accountList)));
      } else if (msg.type === "accounts:saveCurrent") {
        const me = await alock(accountSaveCurrent);
        send({ ok: true, name: me.name });
      } else if (msg.type === "accounts:switch") {
        const me = await alock(() => accountSwitch(msg.id));
        send({ ok: true, name: me.name });
      } else if (msg.type === "accounts:addNew") {
        await alock(accountAddNew);
        send({ ok: true });
      } else if (msg.type === "accounts:remove") {
        await alock(() => accountRemove(msg.id));
        send({ ok: true });
      } else send({ ok: false, error: "unknown type" });
    } catch (e) {
      send({ ok: false, error: e.message });
    }
  })();
  return true;
});

// Intégration locale facultative pour le service worker de Roblox Tracker.
// Les seules données transmises sont le texte de la notification, son auteur, sa date et son identifiant.
const legendPixelBridge = (() => {
  const TARGET = "1349191741";
  const LABEL = "purrwish";
  const KEY = "legendPixelLocalV2";
  const host = "fr.legendpixel.tracker";
  const clean = (x, max = 265) => {
    const s = String(x ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\s]+/gu, " ").trim();
    return s.length > max ? s.slice(0, max - 1).replace(/[\ud800-\udbff]$/, "") + "…" : s;
  };
  const names = {
    friend_add:"Nouvel ami", friend_remove:"Ami retiré",
    follow_add:"Nouvel abonnement", follow_remove:"Abonnement retiré",
    follower_add:"Nouvel abonné", follower_remove:"Abonné en moins",
    badge_new:"Badge obtenu", online:"En ligne", offline:"Hors ligne", studio:"Sur Roblox Studio",
    game:"En jeu", left_game:"Jeu quitté", offline_game:"Déconnexion du jeu",
    friend_join:"Ami arrivé en jeu", friend_leave:"Ami parti du jeu"
  };
  const counts = { friend_count:"Amis", follow_count:"Abonnements", follower_count:"Abonnés" };
  function describe(e) {
    const k = e.type, d = e.data || {};
    const join = (...v) => v.filter(Boolean).join(" · ");
    if (Object.hasOwn(counts, k)) return join(counts[k], (d.n > 0 ? "+" : "") + d.n);
    if (k === "bio_change") return join("Bio modifiée", clean(d.new) || "Bio effacée");
    if (k === "name_change") {
      const account = d.oldName !== d.newName && d.newName ? "@" + d.oldName + " → @" + d.newName : "";
      const display = d.old !== d.new && d.new ? clean(d.old, 65) + " → " + clean(d.new, 65) : "";
      return join("Nom modifié", account, display);
    }
    if (k === "avatar_change") {
      const parts = (a, sign) => a?.length ? sign + " " + clean(a[0].name, 70) + (a.length > 1 ? " (+" + (a.length - 1) + ")" : "") : "";
      return join("Avatar modifié", parts(d.added, "+"), parts(d.removed, "−"), d.body && "Apparence modifiée");
    }
    if (!Object.hasOwn(names,k)) return join("Changement Roblox",clean(k,70));
    return join(names[k], clean(d.name, 145), clean(d.game, 80),
      (k === "left_game" || k === "offline_game") && Number.isFinite(d.dur) ? d.dur + " min" : "");
  }
  function resolve(S) {
    return Object.hasOwn(S.tracked || {}, TARGET) ? TARGET : null;
  }
  function isActive(tracked) {
    const t = tracked?.[TARGET];
    return !!t && (!t.features || Object.values(t.features).some(Boolean));
  }
  const testKey = "legendPixelLinkIdV3";
  const title = text => chrome.action.setTitle({title:"Roblox Tracker · " + text}).catch(() => {});
  // L'objet enveloppe garde le même format pour un test ou plusieurs événements.
  function deliver(events) {
    return new Promise((resolve,reject) => {
      const port=chrome.runtime.connectNative(host);
      let done=false;
      const close=(err,reply)=>{
        if(done) return;
        done=true;
        clearTimeout(timeout);
        try { port.disconnect(); } catch {}
        if(err) reject(new Error(err)); else resolve(reply);
      };
      const timeout=setTimeout(()=>close("Délai dépassé"),10000);
      port.onMessage.addListener(reply=>close(null,reply));
      port.onDisconnect.addListener(()=>close(chrome.runtime.lastError?.message || "Connexion interrompue"));
      try { port.postMessage({events}); } catch(e) { close(e.message); }
    });
  }
  let testing;
  async function check() {
    // Indépendant de la boucle réseau et des changements du profil.
    const state = await chrome.storage.local.get(["tracked",testKey]);
    const active = isActive(state.tracked);
    const kind = active ? "active" : "missing";
    const hint = active ? "LegendPixel connecté · Suivi actif" : "LegendPixel connecté · Profil non suivi";
    if (state[testKey] === kind) { await title(hint); return; }
    const now = Date.now();
    const res = await deliver([{
      Id:"start-id-"+kind+"-"+now, At:now, Name:"@"+LABEL,
      Text: active ? "Connexion OK · Suivi actif" : "Connexion OK · Active le suivi du profil dans Tracker"
    }]);
    if (res?.ok !== true) throw new Error("refus");
    await chrome.storage.local.set({[testKey]: kind});
    await title(hint);
  }
  function probe() {
    if (!testing) testing = check().catch(e => title("LegendPixel · " + clean(e.message,125))).finally(() => { testing = null; });
    return testing;
  }
  // Appelé dans le verrou de tick(). La file est enregistrée en même temps que les événements.
  function prepare(S, had, before, state) {
    const uid = TARGET;
    if (!isActive(S.tracked)) return state?.pending?.length ? {uid, pending:[]} : null;
    const name = "@" + LABEL;
    const pending = state?.uid === uid ? (state.pending || []).slice() : [];
    const seen = new Set(pending.map(n=>n.Id));
    for (const e of S.events) {
      if (String(e.uid)!==uid || had.has(e.id) || seen.has(e.id) || !/^[0-9]{13}-[a-z0-9]{0,20}$/.test(e.id)) continue;
      seen.add(e.id);
      pending.push({ Id:e.id, At:Math.trunc(e.t), Name:name, Text:clean(describe(e),300) });
    }
    return {uid, pending:pending.slice(-200)};
  }
  async function send(state, save) {
    if (!state?.pending?.length) return;
    let pending = state.pending;
    while (pending.length) {
      const batch = pending.slice(0, 24);
      const ack = await deliver(batch);
      if (ack?.ok !== true) break;
      pending = pending.slice(batch.length);
      await save({[KEY]:{...state, pending}});
    }
  }
  return {resolve, prepare, send, probe, KEY};
})();

// Au rechargement, même si le serveur est indisponible ou que le profil n'a rien modifié.
legendPixelBridge.probe();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.tracked) legendPixelBridge.probe();
});
chrome.alarms.onAlarm.addListener(a => {
  if (a.name === "tick") legendPixelBridge.probe();
});
