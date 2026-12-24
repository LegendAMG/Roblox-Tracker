// Éditeur d'avatar : aperçu 3D en temps réel (modèle réel Roblox, membres animés, marche au clavier).
// Chargé uniquement sur /my/avatar. Nécessite three-bundle.js (window.RSTHREE) et i18n.js (t()).
(() => {
  "use strict";
  if (window.__rsAvatar3d || !window.RSTHREE) return;
  window.__rsAvatar3d = true;
  const T = window.RSTHREE;
  const LS = "rsAv3dOff";
  // connexions ouvertes d'avance vers les serveurs d'images et de modèles (chaque « t0…t7 » a la sienne) : quelques centaines de ms gagnées au premier modèle
  try {
    const add = (u) => { const l = document.createElement("link"); l.rel = "preconnect"; l.href = u; l.crossOrigin = "anonymous"; (document.head || document.documentElement).append(l); };
    ["https://thumbnails.roblox.com", "https://avatar.roblox.com", "https://tr.rbxcdn.com", ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => "https://t" + i + ".rbxcdn.com")].forEach(add);
  } catch (e) { /* tant pis */ }
  const hostId = "rsuivi-av3d";

  // ---------- réseau ----------
  const cdn = (h) => { let i = 31; for (let k = 0; k < h.length; k++) i ^= h.charCodeAt(k); return "https://t" + (i % 8) + ".rbxcdn.com/" + h; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // attente entre deux demandes à Roblox : courte au début (le rendu est souvent déjà prêt), plus longue ensuite
  const nap = (i) => sleep(Math.min(1000, 150 + i * 150));
  const getJSON = async (u, cred) => { const r = await fetch(u, cred ? { credentials: "include" } : undefined); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); };
  let myId = null;
  async function meId() {
    if (myId) return myId;
    const m = document.querySelector('meta[name="user-data"]');
    if (m && m.dataset.userid) return (myId = m.dataset.userid);
    return (myId = (await getJSON("https://users.roblox.com/v1/users/authenticated", true)).id);
  }
  const texCache = new Map();
  async function texture(hash) {
    if (texCache.has(hash)) return texCache.get(hash);
    const p = (async () => {
      const blob = await (await fetch(cdn(hash))).blob();
      const bmp = await createImageBitmap(blob, { imageOrientation: "flipY", premultiplyAlpha: "none" });
      const tx = new T.Texture(bmp);
      tx.colorSpace = T.SRGBColorSpace; tx.flipY = false; tx.anisotropy = 4; tx.needsUpdate = true;
      return tx;
    })();
    texCache.set(hash, p);
    p.catch(() => texCache.delete(hash));
    return p;
  }
  function parseMtl(txt) {
    const out = {}; let cur = null;
    for (const raw of txt.split("\n")) {
      const l = raw.trim(); if (!l) continue;
      const [k, ...r] = l.split(/\s+/);
      if (k === "newmtl") cur = out[r[0]] = { kd: [1, 1, 1], map: null };
      else if (cur && k === "Kd") cur.kd = r.slice(0, 3).map(Number);
      else if (cur && k === "map_Kd") cur.map = r[0];
    }
    return out;
  }

  // Charge un modèle 3D à partir de son fichier de description ; renvoie { meta, obj, url }
  async function loadModel(url) {
        const meta = await getJSON(url);
        const [objTxt, mtlTxt] = await Promise.all([fetch(cdn(meta.obj)).then((r) => r.text()), fetch(cdn(meta.mtl)).then((r) => (r.ok ? r.text() : ""))]);
        const mats = parseMtl(mtlTxt);
        // fichier des couleurs refusé par Roblox (ça arrive pour certains avatars) : le modèle serait tout gris
        if (!Object.keys(mats).length) throw Object.assign(new Error(t("3D sans couleurs")), { noColors: true });
        const texs = {};
        await Promise.all(Object.values(mats).filter((m) => m.map).map(async (m) => { texs[m.map] = await texture(m.map); }));
        const obj = new T.OBJLoader().parse(objTxt);
        obj.traverse((o) => {
          if (!o.isMesh) return;
          const src = Array.isArray(o.material) ? o.material[0] : o.material;
          const def = mats[src && src.name] || { kd: [1, 1, 1], map: null };
          const map = def.map ? texs[def.map] : null;
          o.material = new T.MeshStandardMaterial({
            map, color: map ? 0xffffff : new T.Color(def.kd[0], def.kd[1], def.kd[2]).convertSRGBToLinear(),
            roughness: 0.78, metalness: 0, side: T.DoubleSide, alphaTest: map ? 0.3 : 0,
          });
          o.castShadow = true;
        });
        return { meta, obj, url };
  }
  // Modèle 3D du joueur tel que Roblox l'affiche sur son profil
  const fetchModel = (uid, notUrl) => model3d("avatar-3d?userId=" + uid, notUrl);
  async function model3d(query, notUrl) {
    for (let i = 0; i < 25; i++) {
      const d = await getJSON("https://thumbnails.roblox.com/v1/users/" + query, true);
      // si seule l'animation a changé, le modèle reste le même : on le reprend après quelques essais
      if (d.state === "Completed" && d.imageUrl && (d.imageUrl !== notUrl || i >= 8)) {
        try { return await loadModel(d.imageUrl); }
        catch (e) {
          const id = /(userId|outfitId)=(\d+)/.exec(query);
          if (!e.noColors || !id) throw e;
          // on demande à Roblox un rendu neuf du même avatar, dont le fichier est lisible
          const a = await getJSON("https://avatar.roblox.com/" + (id[1] === "userId" ? "v2/avatar/users/" + id[2] + "/avatar" : "v3/outfits/" + id[2] + "/details"), true);
          return Object.assign(await render3d(definition(a)), { url: d.imageUrl });
        }
      }
      if (d.state === "Error" || d.state === "Blocked") throw new Error("3D " + d.state);
      await nap(i);
    }
    throw new Error("timeout");
  }

  // ---------- mémoire des modèles ----------
  // Le modèle affiché pour un avatar donné est retenu (adresse de son fichier : elle ne change pas tant que l'avatar est le même).
  // La fois suivante il apparaît tout de suite, sans attendre que Roblox le « fabrique » de nouveau ; l'avatar est ensuite revérifié.
  const MKEY = "rsMdl2", MAGE = 20 * 3600000;
  const hash = (str) => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + str.length.toString(36); };
  // description d'avatar de Roblox → clé (les objets, leurs réglages, les couleurs, les proportions, R6/R15)
  const memKey = (a) => { if (!a) return ""; return hash(JSON.stringify([a.playerAvatarType, (a.assets || []).map((x) => x.id + (x.meta ? JSON.stringify(x.meta) : "")).sort(), a.bodyColor3s || a.bodyColors || null, a.scales || a.scale || null])); };
  const memRead = () => { try { return JSON.parse(localStorage.getItem(MKEY) || "{}"); } catch (e) { return {}; } };
  const memGet = (k) => { const e = k && memRead()[k]; return e && Date.now() - e.t < MAGE ? e : null; };
  function memPut(look, uid, m) {
    const key = memKey(look);
    if (!key || !m || !m.url) return;
    try {
      const o = memRead(), e = { url: m.url, hide: !!m.hid, key, t: Date.now() };
      o[key] = e;
      if (uid) o["u" + uid] = e;
      const keep = Object.entries(o).sort((a, b) => b[1].t - a[1].t).slice(0, 40);
      localStorage.setItem(MKEY, JSON.stringify(Object.fromEntries(keep)));
    } catch (e) { /* stockage plein : tant pis */ }
  }
  // recharge un modèle retenu (null s'il n'est plus lisible)
  async function memLoad(e) {
    if (!e) return null;
    try {
      const m = await loadModel(e.url);
      if (e.hide) { const h = headOf(m.obj); if (h) h.visible = false; m.hid = true; }
      return m;
    } catch (x) { return null; }
  }

  // ---------- pose debout ----------
  // Certaines têtes (headless) font sortir le modèle 3D de Roblox assis : on redemande alors un rendu debout.
  function isPosed(obj) {
    const box = new T.Box3(); let n = 0;
    obj.traverse((o) => { if (o.isMesh && /^Player\d+$/.test(o.name)) { box.expandByObject(o); n++; } });
    if (!n) return false;
    const s = box.getSize(new T.Vector3());
    return s.y < 1.8 * Math.min(s.x, s.z);
  }
  let csrf = "";
  async function render3d(def) {
    const body = JSON.stringify({ thumbnailConfig: { thumbnailId: 3, thumbnailType: "3d", size: "420x420" }, avatarDefinition: def });
    const send = () => fetch("https://avatar.roblox.com/v1/avatar/render", { method: "POST", credentials: "include", headers: { "content-type": "application/json", "x-csrf-token": csrf }, body });
    for (let i = 0; i < 20; i++) {
      let r = await send();
      if (r.status === 403) { csrf = r.headers.get("x-csrf-token") || csrf; r = await send(); }
      if (!r.ok) throw new Error("HTTP " + r.status);
      const d = await r.json();
      if (d.state === "Completed" && d.imageUrl) return loadModel(d.imageUrl);
      if (d.state === "Error" || d.state === "Blocked") throw new Error("3D " + d.state);
      // un rendu prend environ 2 secondes : on redemande serré à ce moment-là pour l'afficher dès qu'il est prêt
      await sleep(i === 0 ? 700 : i < 12 ? 250 : 900);
    }
    throw new Error("timeout");
  }
  const bodyMeshes = (obj) => { const l = []; obj.traverse((o) => { if (o.isMesh && /^Player\d+$/.test(o.name)) l.push(o); }); return l; };
  // la pièce du corps la plus haute : la tête (Roblox ne numérote pas toujours les pièces dans le même ordre)
  const headOf = (obj) => {
    const list = bodyMeshes(obj).map((o) => ({ o, c: new T.Box3().setFromObject(o).getCenter(new T.Vector3()) }));
    const all = new T.Box3(); list.forEach((p) => all.expandByObject(p.o));
    const midX = (all.min.x + all.max.x) / 2;
    const top = list.filter((p) => Math.abs(p.c.x - midX) <= 0.12).sort((a, b) => b.c.y - a.c.y)[0];
    return top ? top.o : null;
  };
  // Roblox sort le modèle 3D dans la pose d'attente du pack porté (torse de travers, membres écartés) : le squelette
  // ne s'y retrouve plus. On demande donc le rendu sans ces animations, et on les rejoue nous-mêmes.
  const POSE_ANIM = /^(?!Mood)\w*Animation$/;
  const typeName = (x) => (x.assetType && x.assetType.name) || "";
  const posesWith = (a) => !!a && (a.assets || []).some((x) => POSE_ANIM.test(typeName(x)));
  // description d'avatar de Roblox → ce que demande le rendu
  function definition(a, noHead) {
    const c = a.bodyColor3s || {};
    const hex = (v) => "#" + String(v || "A3A2A5").replace("#", "");
    return {
      assets: (a.assets || []).filter((x) => !POSE_ANIM.test(typeName(x)) && !(noHead && /^(DynamicHead|Head)$/.test(typeName(x)))).map((x) => (x.meta ? { id: x.id, meta: x.meta } : { id: x.id })),
      bodyColors: { headColor: hex(c.headColor3), torsoColor: hex(c.torsoColor3), rightArmColor: hex(c.rightArmColor3), leftArmColor: hex(c.leftArmColor3), rightLegColor: hex(c.rightLegColor3), leftLegColor: hex(c.leftLegColor3) },
      playerAvatarType: { playerAvatarType: a.playerAvatarType },
      scales: a.scales || a.scale,
    };
  }
  // renvoie le modèle debout, ou null si Roblox ne sait pas le rendre autrement.
  // avatarUrl : description de l'avatar (le mien par défaut, celui d'un autre joueur ou d'une tenue)
  // early : rendu debout déjà demandé en parallèle (sans tête retirée) ; il ne sert que si l'avatar n'est pas headless
  const standingEarly = (look) => render3d(definition(look)).catch(() => null);
  async function standingModel(posed, avatarUrl, early) {
    const a = typeof avatarUrl === "object" && avatarUrl ? avatarUrl : await getJSON(avatarUrl || "https://avatar.roblox.com/v2/avatar/avatar", true);
    const headless = bodyMeshes(posed.obj).some((o) => o.geometry.attributes.position.count < 60); // tête réduite à quelques points
    const m = (!headless && early && (await early)) || await render3d(definition(a, headless));
    if (isPosed(m.obj)) return null;
    if (headless) { const h = headOf(m.obj); if (h) h.visible = false; m.hid = true; }
    return m;
  }

  // ---------- squelette R15 complet (pour rejouer les vraies animations) ----------
  // Les articulations sont déduites des boîtes des 15 parties de l'avatar debout.
  // objet tenu (gear) : il touche la main et dépasse nettement vers l'avant
  const holds = (item, hand, fwd, min) => item.b.intersectsBox(hand.b.clone().expandByScalar(0.15)) && item.c.clone().sub(hand.c).dot(fwd) > min;
  function skeleton(obj, parts, acc, right) {
    if (parts.length < 9) return null;
    const all = new T.Box3(); parts.forEach((p) => all.union(p.b));
    const midX = (all.min.x + all.max.x) / 2;
    const mid = parts.filter((p) => Math.abs(p.c.x - midX) <= 0.12).sort((a, b) => b.c.y - a.c.y);
    if (mid.length !== 3) return null;
    const [head, upper, lower] = mid;
    const named = { Head: head, UpperTorso: upper, LowerTorso: lower };
    // les bras sont en dehors du torse, les jambes dessous
    const torsoW = upper.b.max.x - upper.b.min.x, ground = all.min.y, hips = lower.b.min.y;
    const LEGS = [["UpperLeg", 0.55, 1], ["LowerLeg", 0.15, 0.55], ["Foot", 0, 0.15]];
    const fwd = new T.Vector3(right.z, 0, -right.x), raised = {};
    const spread = (list, f) => Math.max(...list.map(f)) - Math.min(...list.map(f));
    for (const sign of [-1, 1]) {
      const s = parts.filter((p) => (p.c.x - midX) * sign > 0.12);
      const arm = s.filter((p) => Math.abs(p.c.x - midX) > torsoW * 0.4);
      if (arm.length !== 3) return null;
      const side = sign * right.x > 0 ? "Right" : "Left";
      // Roblox sort souvent l'avatar avec le bras déjà tendu (gear) : on le range alors d'arrière en avant, pas de haut en bas
      const ahead = (p) => p.c.dot(fwd);
      raised[side] = spread(arm, ahead) > spread(arm, (p) => p.c.y);
      arm.sort(raised[side] ? (a, b) => ahead(a) - ahead(b) : (a, b) => b.c.y - a.c.y);
      ["UpperArm", "LowerArm", "Hand"].forEach((n, i) => { named[side + n] = arm[i]; });
      // jambe complète (3 pièces) : rangée de haut en bas. Un pied haut (corps « bacon ») monte assez pour être pris
      // pour un mollet si on se fie à sa hauteur, qui ne sert que quand des pièces sont invisibles (Korblox).
      const legs = s.filter((p) => !arm.includes(p)).sort((a, b) => b.c.y - a.c.y);
      legs.forEach((p, i) => {
        const h = (p.c.y - ground) / ((hips - ground) || 1);
        named[side + (legs.length === 3 ? LEGS[i] : LEGS.find((l) => h > l[1] || !l[1]))[0]] = p;
      });
    }
    // pièces de jambe invisibles : on reprend celles de l'autre côté, en miroir
    for (const side of ["Left", "Right"]) {
      for (const [n, from, to] of LEGS) {
        if (named[side + n]) continue;
        const other = named[(side === "Left" ? "Right" : "Left") + n];
        const x = (side === "Right" ? 1 : -1) * right.x * torsoW * 0.25;
        const b = other && other.o ? new T.Box3(new T.Vector3(2 * midX - other.b.max.x, other.b.min.y, other.b.min.z), new T.Vector3(2 * midX - other.b.min.x, other.b.max.y, other.b.max.z))
          : new T.Box3(new T.Vector3(midX + x - torsoW * 0.24, ground + from * (hips - ground), lower.b.min.z), new T.Vector3(midX + x + torsoW * 0.24, ground + to * (hips - ground), lower.b.max.z));
        named[side + n] = { o: null, b, c: b.getCenter(new T.Vector3()) };
      }
    }
    const bones = {};
    const at = (x, y, z) => new T.Vector3(x, y, z);
    const between = (a, b) => at(b.c.x, (a.b.min.y + b.b.max.y) / 2, b.c.z);
    const make = (name, pivot, parent) => {
      const par = parent ? bones[parent] : null;
      const g = new T.Group();
      g.position.copy(par ? pivot.clone().sub(par.pivot) : pivot);
      (par ? par.g : obj).add(g);
      bones[name] = { g, pivot, rest: g.position.clone() };
    };
    make("LowerTorso", lower.c.clone(), null);
    make("UpperTorso", at(upper.c.x, (lower.b.max.y + upper.b.min.y) / 2, lower.c.z), "LowerTorso");
    make("Head", at(head.c.x, upper.b.max.y, upper.c.z), "UpperTorso");
    for (const side of ["Left", "Right"]) {
      const ua = named[side + "UpperArm"], la = named[side + "LowerArm"], hand = named[side + "Hand"];
      const ul = named[side + "UpperLeg"], ll = named[side + "LowerLeg"], foot = named[side + "Foot"];
      const w = ua.b.max.x - ua.b.min.x;
      make(side + "UpperArm", at(ua.c.x - Math.sign(ua.c.x - midX) * w * 0.2, ua.b.max.y - w * 0.3, ua.c.z), "UpperTorso");
      make(side + "LowerArm", between(ua, la), side + "UpperArm");
      make(side + "Hand", between(la, hand), side + "LowerArm");
      make(side + "UpperLeg", at(ul.c.x, ul.b.max.y - 0.15, ul.c.z), "LowerTorso");
      make(side + "LowerLeg", between(ul, ll), side + "UpperLeg");
      make(side + "Foot", between(ll, foot), side + "LowerLeg");
    }
    const hang = (mesh, name) => { mesh.position.copy(bones[name].pivot).negate(); bones[name].g.add(mesh); };
    const keys = Object.keys(named);
    const nearest = (pt) => {
      let best = "UpperTorso", score = Infinity;
      for (const k of keys) {
        const d = named[k].b.distanceToPoint(pt) + 0.05 * named[k].c.distanceTo(pt);
        if (d < score) { score = d; best = k; }
      }
      return best;
    };
    for (const k of keys) if (named[k].o) hang(named[k].o, k);
    const v = new T.Vector3();
    let held = false;
    for (const a of acc) {
      if (holds(a, named.RightHand, fwd, raised.Right ? 0 : 0.3)) { hang(a.o, "RightHand"); held = true; continue; }
      const pos = a.o.geometry.attributes.position, size = a.b.getSize(new T.Vector3());
      const step = Math.max(1, Math.floor(pos.count / 150));
      let near = 0, total = 0;
      for (let i = 0; i < pos.count; i += step) { v.fromBufferAttribute(pos, i); total++; if (keys.some((k) => named[k].b.distanceToPoint(v) < 0.25)) near++; }
      // vêtement 3D qui colle au corps (veste, pantalon…) : découpé pour que les manches et les jambes suivent
      if (near > total * 0.9 && size.y > 1.3 && a.c.y < head.b.min.y) split(a.o, nearest, hang);
      else if (a.c.y > head.b.min.y - 0.15 && Math.hypot(a.c.x - head.c.x, a.c.z - head.c.z) < 1.2) hang(a.o, "Head"); // cheveux, chapeaux
      else hang(a.o, nearest(a.c));
    }
    // bras déjà tendu : on le laisse tel quel ; bras baissé avec un objet : on le tend devant comme en jeu
    const hold = raised.Right ? new T.Group().quaternion : held ? new T.Group().quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), fwd) : null;
    return { bones, hold };
  }
  function split(mesh, nearest, hang) {
    const geo = mesh.geometry, pos = geo.attributes.position, groups = {};
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    for (let i = 0; i + 2 < pos.count; i += 3) {
      a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
      const k = nearest(a.add(b).add(c).divideScalar(3));
      (groups[k] = groups[k] || []).push(i, i + 1, i + 2);
    }
    for (const k in groups) {
      const g = new geo.constructor();
      for (const name in geo.attributes) {
        const src = geo.attributes[name], n = src.itemSize, arr = new Float32Array(groups[k].length * n);
        groups[k].forEach((vi, j) => { for (let q = 0; q < n; q++) arr[j * n + q] = src.array[vi * n + q]; });
        g.setAttribute(name, new src.constructor(arr, n));
      }
      const m = new mesh.constructor(g, mesh.material);
      m.castShadow = true;
      hang(m, k);
    }
    if (mesh.parent) mesh.parent.remove(mesh);
    geo.dispose();
  }

  // ---------- squelette : sépare bras / jambes (R15 : 15 parties Player1..15) ----------
  function rig(obj, right) {
    const parts = [], acc = [];
    obj.traverse((o) => {
      if (!o.isMesh) return;
      const b = new T.Box3().setFromObject(o);
      (/^Player\d+$/.test(o.name) ? parts : acc).push({ o, b, c: b.getCenter(new T.Vector3()) });
    });
    const out = { arms: [], legs: [], legsOk: true };
    if (parts.length < 6) { out.legsOk = false; return out; } // corps invisible : simple balancement
    const all = new T.Box3(); parts.forEach((p) => all.union(p.b));
    const midX = (all.min.x + all.max.x) / 2, midZ = (all.min.z + all.max.z) / 2;
    const sides = parts.filter((p) => Math.abs(p.c.x - midX) > 0.12);
    // tête / haut du torse / bas du torse : les pièces centrales, de haut en bas (sert à placer les particules)
    const mid = parts.filter((p) => Math.abs(p.c.x - midX) <= 0.12).sort((a, b) => b.c.y - a.c.y);
    out.body = { head: mid[0] && mid[0].b.clone(), upper: mid[1] && mid[1].b.clone(), lower: mid[2] && mid[2].b.clone() };
    if (mid.length < 3) { out.legsOk = false; return out; }
    // avatar R15 debout : squelette complet, les vraies animations Roblox s'appliquent
    if (right && !isPosed(obj)) {
      const sk = skeleton(obj, parts, acc, right);
      if (sk) { out.bones = sk.bones; out.hold = sk.hold; return out; }
    }
    for (const sign of [-1, 1]) {
      const s = sides.filter((p) => (p.c.x - midX) * sign > 0).sort((a, b) => Math.abs(b.c.x - midX) - Math.abs(a.c.x - midX));
      const half = Math.floor(s.length / 2);
      if (!half) continue;
      out.arms.push({ list: s.slice(0, half), sign });
      out.legs.push({ list: s.slice(half), sign });
    }
    for (const kind of ["arms", "legs"]) {
      out[kind] = out[kind].map((ch) => {
        const box = new T.Box3(); ch.list.forEach((p) => box.union(p.b));
        const pivot = new T.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2);
        // pose « debout » = membre plus haut que profond ; sinon (assis, bras tendu…) on ne le fait pas pivoter
        const ok = (box.max.y - box.min.y) >= 1.5 * (box.max.z - box.min.z);
        if (!ok && kind === "legs") out.legsOk = false;
        const g = new T.Group(); g.position.copy(pivot);
        const take = (p) => { p.o.position.sub(pivot); g.add(p.o); };
        ch.list.forEach(take);
        // accessoires posés sur le membre (gants, chaussures…) : ils le suivent
        for (const a of acc) if (a.o.parent === obj && box.containsPoint(a.c)) { a.o.position.sub(pivot); g.add(a.o); }
        obj.add(g);
        return { g, sign: ch.sign, ok };
      });
    }
    return out;
  }

  // ---------- particules des accessoires ----------
  const FX_KEY = "rsAv3dFx";
  const ACC_RE = /Accessory$|^Hat$/;
  const emCache = new Map(), imgCache = new Map();
  const isPng = (u) => u.length > 4 && u[0] === 0x89 && u[1] === 0x50;
  const isImg = (u) => isPng(u) || (u[0] === 0xff && u[1] === 0xd8) || (u[0] === 0x52 && u[1] === 0x49) || (u[0] === 0x47 && u[1] === 0x49);
  async function assetBytes(id) {
    const d = await getJSON("https://assetdelivery.roblox.com/v2/assetId/" + id, true);
    const loc = d.locations && d.locations[0] && d.locations[0].location;
    if (!loc) throw new Error("no location");
    let u = new Uint8Array(await (await fetch(loc)).arrayBuffer());
    if (u[0] === 0x1f && u[1] === 0x8b && typeof DecompressionStream === "function") {
      u = new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    }
    return u;
  }
  // Texture de particule : l'identifiant peut être une Image (fichier direct) ou un Decal (qui renvoie vers une Image)
  function particleTexture(ref) {
    const m = /(\d{4,})/.exec(ref || "");
    if (!m) return Promise.resolve(null);
    const id = m[1];
    if (imgCache.has(id)) return imgCache.get(id);
    const p = (async () => {
      let u = await assetBytes(id);
      if (!isImg(u)) {
        const m2 = /(?:rbxassetid:\/\/|id=)(\d+)/.exec(new TextDecoder().decode(u.subarray(0, 4000)));
        if (!m2) return null;
        u = await assetBytes(m2[1]);
        if (!isImg(u)) return null;
      }
      const bmp = await createImageBitmap(new Blob([u]), { imageOrientation: "flipY", premultiplyAlpha: "none" });
      const tx = new T.Texture(bmp); tx.colorSpace = T.SRGBColorSpace; tx.flipY = false; tx.needsUpdate = true;
      return tx;
    })().catch(() => null);
    imgCache.set(id, p);
    return p;
  }
  let softTex = null;
  function soft() {
    if (softTex) return softTex;
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    softTex = new T.CanvasTexture(c); softTex.colorSpace = T.SRGBColorSpace;
    return softTex;
  }
  async function accessoryEmitters(id) {
    if (emCache.has(id)) return emCache.get(id);
    const p = (async () => {
      if (!window.RSRBX) return [];
      const list = window.RSRBX.emitters(await assetBytes(id));
      for (const e of list) e.tex = await particleTexture(e.texture);
      return list;
    })().catch(() => []);
    emCache.set(id, p);
    return p;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function seq(a, t) { // [[temps, valeur]…] → valeur
    if (a.length === 1 || t <= a[0][0]) return a[0][1];
    for (let i = 1; i < a.length; i++) if (t <= a[i][0]) { const k = (t - a[i - 1][0]) / (a[i][0] - a[i - 1][0] || 1); return a[i - 1][1] + (a[i][1] - a[i - 1][1]) * k; }
    return a[a.length - 1][1];
  }
  function cseq(a, t, out) { // [[temps, r, g, b]…]
    let i = 1;
    if (a.length === 1 || t <= a[0][0]) { out[0] = a[0][1]; out[1] = a[0][2]; out[2] = a[0][3]; return; }
    for (; i < a.length; i++) if (t <= a[i][0]) break;
    if (i >= a.length) { const l = a[a.length - 1]; out[0] = l[1]; out[1] = l[2]; out[2] = l[3]; return; }
    const k = (t - a[i - 1][0]) / (a[i][0] - a[i - 1][0] || 1);
    for (let j = 1; j <= 3; j++) out[j - 1] = a[i - 1][j] + (a[i][j] - a[i - 1][j]) * k;
  }

  // ---------- environnements ----------
  const ENVS = {
    studio: { name: "Studio", bg: [0x16181b, 0x2a2e33], ground: 0x23262a, fog: 0x16181b, hemi: [0xdfe6ff, 0x30343a, 1.5], sun: [0xffffff, 2.4] },
    night: { name: "Nuit", bg: [0x05070f, 0x141b33], ground: 0x0e1424, fog: 0x070a14, hemi: [0x7e8fd6, 0x10131f, 1.1], sun: [0xaec0ff, 1.6] },
    day: { name: "Jour", bg: [0x6fb3ff, 0xd6ecff], ground: 0x6aa84f, fog: 0xcfe6ff, hemi: [0xffffff, 0x8a8f78, 1.9], sun: [0xfff3d6, 2.8] },
    sunset: { name: "Coucher de soleil", bg: [0x2b1740, 0xff9a5a], ground: 0x3a2a3e, fog: 0x7a3f55, hemi: [0xffc9a0, 0x30203a, 1.4], sun: [0xffb070, 2.6] },
  };
  const VIEWS = { front: 0, three: Math.PI / 5, side: Math.PI / 2, back: Math.PI };

  // ---------- paillettes peintes en 3D ----------
  // Beaucoup d'objets « particules » (filtres de visage…) n'ont aucun émetteur : ce sont des centaines de points
  // minuscules modelés en 3D. En image fixe ils disparaissent sur la peau : on les fait scintiller.
  function dotCloud(geo) {
    const pos = geo && geo.attributes && geo.attributes.position;
    if (!pos || pos.count < 240 || pos.count > 120000) return null;
    const ids = new Map(), parent = [], vert = new Array(pos.count);
    const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    const a = pos.array, step = pos.itemSize || 3;
    for (let i = 0; i < pos.count; i++) {
      const key = Math.round(a[i * step] * 2000) + "," + Math.round(a[i * step + 1] * 2000) + "," + Math.round(a[i * step + 2] * 2000);
      let id = ids.get(key);
      if (id === undefined) { id = parent.length; parent.push(id); ids.set(key, id); }
      vert[i] = id;
    }
    for (let i = 0; i + 2 < pos.count; i += 3) { const x = find(vert[i]); parent[find(vert[i + 1])] = x; parent[find(vert[i + 2])] = x; }
    const dots = new Map();
    for (let i = 0; i < pos.count; i++) {
      const r = find(vert[i]);
      let d = dots.get(r);
      if (!d) dots.set(r, (d = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }));
      for (let k = 0; k < 3; k++) { const v = a[i * step + k]; if (v < d.min[k]) d.min[k] = v; if (v > d.max[k]) d.max[k] = v; }
    }
    const list = [...dots.values()];
    // au moins 60 morceaux, tous minuscules et très simples (des perles ou une chaîne ont bien plus de faces)
    if (list.length < 60 || pos.count / 3 / list.length > 24) return null;
    if (list.filter((d) => Math.max(d.max[0] - d.min[0], d.max[1] - d.min[1], d.max[2] - d.min[2]) < 0.08).length < list.length * 0.95) return null;
    return list.map((d) => [(d.min[0] + d.max[0]) / 2, (d.min[1] + d.max[1]) / 2, (d.min[2] + d.max[2]) / 2]);
  }
  let glintTex = null;
  function glint() {
    if (glintTex) return glintTex;
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.18, "rgba(255,255,255,.95)");
    g.addColorStop(0.4, "rgba(130,185,255,.55)"); g.addColorStop(1, "rgba(130,185,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    // petite étoile à quatre branches
    x.fillStyle = "rgba(190,220,255,.9)";
    x.beginPath(); x.moveTo(32, 0); x.lineTo(35, 29); x.lineTo(64, 32); x.lineTo(35, 35); x.lineTo(32, 64); x.lineTo(29, 35); x.lineTo(0, 32); x.lineTo(29, 29); x.fill();
    glintTex = new T.CanvasTexture(c); glintTex.colorSpace = T.SRGBColorSpace;
    return glintTex;
  }
  // ajoute les éclats sur les nuages de points du modèle ; renvoie la liste à animer
  function addGlints(obj) {
    const clouds = [], old = [], out = [];
    obj.traverse((o) => { if (o.userData && o.userData.glint) old.push(o); else if (o.isMesh && /^Handle/.test(o.name)) clouds.push(o); });
    old.forEach((o) => o.parent.remove(o));
    for (const mesh of clouds) {
      const dots = dotCloud(mesh.geometry);
      if (!dots) continue;
      // les points eux-mêmes brillent : plus d'ombre ni de lumière dessus
      const m = mesh.material;
      mesh.material = new T.MeshBasicMaterial({ map: m.map || null, color: m.map ? 0xffffff : m.color, side: T.DoubleSide, alphaTest: m.map ? 0.3 : 0 });
      mesh.castShadow = false;
      const n = Math.min(36, dots.length);
      for (let i = 0; i < n; i++) {
        const d = dots[Math.floor((i + Math.random()) * dots.length / n) % dots.length];
        const s = new T.Sprite(new T.SpriteMaterial({ map: glint(), depthWrite: false, transparent: true, fog: false, opacity: 0 }));
        s.position.set(d[0], d[1], d[2]);
        s.userData.glint = true;
        mesh.add(s);
        out.push({ s, phase: Math.random() * Math.PI * 2, speed: 2 + Math.random() * 3 });
      }
    }
    return out;
  }

  // ---------- visionneuse ----------
  function Viewer(canvas) {
    const R = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: false });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
    const scene = new T.Scene();
    const cam = new T.PerspectiveCamera(28, 1, 0.1, 200);
    const hemi = new T.HemisphereLight(0xffffff, 0x333333, 1.5); scene.add(hemi);
    const sun = new T.DirectionalLight(0xffffff, 2.4); sun.position.set(5, 9, 6); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left = -8; sun.shadow.camera.right = 8; sun.shadow.camera.top = 8; sun.shadow.camera.bottom = -8; sun.shadow.camera.far = 40; sun.shadow.bias = -0.0004;
    scene.add(sun); scene.add(sun.target);
    const ground = new T.Mesh(new T.CircleGeometry(16, 64), new T.MeshStandardMaterial({ color: 0x23262a, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const avatar = new T.Group(); scene.add(avatar);

    const fxRoot = new T.Group(); scene.add(fxRoot);
    const S = { fxOn: true, fxList: null, parts: [], pool: [], obj: null, turn: 0, yaw: 0.35, pitch: 0.12, dist: 14, h: 5.5, pos: new T.Vector3(), face: 0, faceT: 0, walk: false, keys: new Set(), phase: 0, speed: 0, rig: null, dirty: true, inner: null, anims: null, slow: false, tMove: 0, tIdle: 0, frameQ: new T.Group().quaternion };
    let raf = 0, bgTex = null;

    function setEnv(k) {
      const e = ENVS[k] || ENVS.studio;
      const c = document.createElement("canvas"); c.width = 2; c.height = 256;
      const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, "#" + e.bg[0].toString(16).padStart(6, "0")); g.addColorStop(1, "#" + e.bg[1].toString(16).padStart(6, "0"));
      x.fillStyle = g; x.fillRect(0, 0, 2, 256);
      if (bgTex) bgTex.dispose();
      bgTex = new T.CanvasTexture(c); bgTex.colorSpace = T.SRGBColorSpace;
      scene.background = bgTex; scene.fog = new T.Fog(e.fog, 22, 48);
      ground.material.color.setHex(e.ground);
      hemi.color.setHex(e.hemi[0]); hemi.groundColor.setHex(e.hemi[1]); hemi.intensity = e.hemi[2];
      sun.color.setHex(e.sun[0]); sun.intensity = e.sun[1];
      S.dirty = true; kick();
    }
    function resize() {
      const w = canvas.clientWidth, hh = canvas.clientHeight;
      if (!w || !hh) return;
      R.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix(); S.dirty = true; kick();
    }
    function setModel(m) {
      while (avatar.children.length) { const o = avatar.children[0]; avatar.remove(o); o.traverse((n) => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); }); }
      const obj = m.obj;
      // l'avatar regarde vers la caméra de la vignette Roblox : on l'oriente pour qu'il regarde +Z
      const bb = new T.Box3().setFromObject(obj);
      const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      const cp = m.meta.camera.position, fx = cp.x - cx, fz = cp.z - cz;
      const turn = Math.round(Math.atan2(-fx, fz) / (Math.PI / 2)) * (Math.PI / 2);
      // repère du personnage dans le modèle (devant = vers la caméra de la vignette)
      S.turn = turn;
      S.rig = rig(obj, basis().r);
      S.frameQ.setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI - turn);
      const inner = new T.Group(); inner.add(obj);
      obj.position.set(-cx, -bb.min.y, -cz);
      inner.rotation.y = turn;
      avatar.add(inner);
      S.inner = inner; S.obj = obj; S.turn = turn;
      S.fxList = null; S.bb = bb; clearFx(); // les particules appartiennent à l'ancien modèle
      try { S.glints = addGlints(obj); } catch (e) { S.glints = []; console.warn("[Roblox Suivi] paillettes", e); }
      S.h = Math.max(2, bb.max.y - bb.min.y);
      if (!S.fitted) { S.dist = S.h * 2.7; S.fitted = true; }
      S.dirty = true; kick();
    }

    // ----- particules -----
    function clearFx() { for (const p of S.parts) { p.s.visible = false; S.pool.push(p.s); } S.parts.length = 0; }
    function basis() { const f = new T.Vector3(-Math.sin(S.turn), 0, Math.cos(S.turn)); return { f, r: new T.Vector3(-f.z, 0, f.x), u: new T.Vector3(0, 1, 0) }; }
    // point d'attache du corps (repère du modèle) d'après les pièces du corps de l'avatar ; devant = vers la caméra de la vignette
    function anchorOf(name) {
      const B = (S.rig && S.rig.body) || {}, { f, r } = basis(), sz = new T.Vector3();
      const mid = (b) => b.getCenter(new T.Vector3());
      const depth = (b) => { b.getSize(sz); return Math.abs(f.x) * sz.x + Math.abs(f.z) * sz.z; };
      const width = (b) => { b.getSize(sz); return Math.abs(r.x) * sz.x + Math.abs(r.z) * sz.z; };
      const head = B.head, up = B.upper || B.head, low = B.lower || up;
      if (!up) return S.bb ? mid(S.bb) : new T.Vector3();
      const top = (b) => { const c = mid(b); c.y = b.max.y; return c; };
      switch (name) {
        case "HatAttachment": case "HairAttachment": return head ? top(head) : top(up);
        case "FaceFrontAttachment": return head ? mid(head).addScaledVector(f, depth(head) / 2) : mid(up);
        case "FaceCenterAttachment": return head ? mid(head) : mid(up);
        case "NeckAttachment": return top(up);
        case "BodyFrontAttachment": return mid(up).addScaledVector(f, depth(up) / 2);
        case "BodyBackAttachment": return mid(up).addScaledVector(f, -depth(up) / 2);
        case "WaistFrontAttachment": return mid(low).addScaledVector(f, depth(low) / 2);
        case "WaistBackAttachment": return mid(low).addScaledVector(f, -depth(low) / 2);
        case "WaistCenterAttachment": return mid(low);
        case "LeftShoulderAttachment": return top(up).addScaledVector(r, -width(up) / 2);
        case "RightShoulderAttachment": return top(up).addScaledVector(r, width(up) / 2);
        default: return mid(up);
      }
    }
    function setFx(list) {
      clearFx();
      S.fxList = list.map((e) => Object.assign({}, e, { acc: 0, anchor: anchorOf(e.anchorName) }));
      S.dirty = true; kick();
    }
    const tmpC = [1, 1, 1];
    function spawn(em) {
      const { f, r, u } = basis();
      let s = S.pool.pop();
      if (!s) { s = new T.Sprite(new T.SpriteMaterial({ depthWrite: false, transparent: true, fog: false })); fxRoot.add(s); }
      const bl = em.light >= 0.5 ? T.AdditiveBlending : T.NormalBlending;
      s.material.map = em.tex || soft();
      if (s.material.blending !== bl) { s.material.blending = bl; s.material.needsUpdate = true; }
      s.visible = true;
      const off = new T.Vector3().addScaledVector(r, em.pos[0] - em.anchorPos[0]).addScaledVector(u, em.pos[1] - em.anchorPos[1]).addScaledVector(f, -(em.pos[2] - em.anchorPos[2]));
      const pos = S.obj.localToWorld(em.anchor.clone().add(off));
      const d0 = new T.Vector3().addScaledVector(r, em.dir[0]).addScaledVector(u, em.dir[1]).addScaledVector(f, -em.dir[2]).transformDirection(S.obj.matrixWorld);
      const a = Math.abs(d0.y) < 0.9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0);
      const p1 = new T.Vector3().crossVectors(d0, a).normalize(), p2 = new T.Vector3().crossVectors(d0, p1);
      const sp = Math.min(Math.PI, Math.max(em.spread[0], em.spread[1]) * Math.PI / 180);
      const ct = 1 - Math.random() * (1 - Math.cos(sp)), st = Math.sqrt(1 - ct * ct), ph = Math.random() * Math.PI * 2;
      const vel = d0.multiplyScalar(ct).addScaledVector(p1, Math.cos(ph) * st).addScaledVector(p2, Math.sin(ph) * st).multiplyScalar(rnd(em.speed[0], em.speed[1]));
      S.parts.push({ s, em, pos, vel, age: 0, life: Math.max(0.05, rnd(em.life[0], em.life[1])), rot: rnd(em.rot[0], em.rot[1]) * Math.PI / 180, rs: rnd(em.rotSpeed[0], em.rotSpeed[1]) * Math.PI / 180 });
    }
    function stepFx(dt) {
      if (!S.fxOn || !S.fxList || !S.obj) { if (S.parts.length) clearFx(); return; }
      S.obj.updateWorldMatrix(true, false);
      for (const em of S.fxList) {
        em.acc = Math.min(em.acc + dt * em.rate * em.timeScale, 4);
        while (em.acc >= 1) { em.acc -= 1; if (S.parts.length < 400) spawn(em); }
      }
      for (let i = S.parts.length - 1; i >= 0; i--) {
        const p = S.parts[i], em = p.em;
        p.age += dt * em.timeScale;
        if (p.age >= p.life) { p.s.visible = false; S.pool.push(p.s); S.parts.splice(i, 1); continue; }
        const k = p.age / p.life;
        p.vel.multiplyScalar(Math.exp(-em.drag * dt)).x += em.accel[0] * dt; p.vel.y += em.accel[1] * dt; p.vel.z += em.accel[2] * dt;
        p.pos.addScaledVector(p.vel, dt);
        p.s.position.copy(p.pos);
        const sz = Math.max(0.001, seq(em.size, k));
        p.s.scale.set(sz, sz, 1);
        cseq(em.color, k, tmpC);
        p.s.material.color.setRGB(tmpC[0], tmpC[1], tmpC[2], T.SRGBColorSpace);
        p.s.material.opacity = Math.max(0, Math.min(1, 1 - seq(em.trans, k)));
        p.s.material.rotation = p.rot + p.rs * p.age;
      }
    }

    // touches physiques : sur un clavier AZERTY, KeyW est la touche Z et KeyA la touche Q
    const dirKeys = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
    let last = 0;
    function frame(ts) {
      raf = 0;
      const dt = Math.min((ts - last) / 1000 || 0.016, 0.05); last = ts;
      let moving = false;
      if (S.walk) {
        let ix = 0, iz = 0;
        S.keys.forEach((k) => { const d = dirKeys[k]; if (d) { ix += d[0]; iz += d[1]; } });
        if (ix || iz) {
          const n = Math.hypot(ix, iz); ix /= n; iz /= n;
          const dx = Math.cos(S.yaw) * ix - Math.sin(S.yaw) * iz, dz = -Math.sin(S.yaw) * ix - Math.cos(S.yaw) * iz;
          // avec le squelette : course comme en jeu (Maj = marche)
          const sp = (S.rig && S.rig.bones && S.anims ? (S.slow ? 5 : 10) : 5.5) * dt;
          S.pos.x += dx * sp; S.pos.z += dz * sp;
          const r = Math.hypot(S.pos.x, S.pos.z); if (r > 13) { S.pos.x *= 13 / r; S.pos.z *= 13 / r; }
          S.faceT = Math.atan2(dx, dz); moving = true;
        }
      }
      // rotation douce vers la direction de marche
      let df = S.faceT - S.face; df = Math.atan2(Math.sin(df), Math.cos(df));
      S.face += df * Math.min(1, dt * 12);
      S.speed += ((moving ? 1 : 0) - S.speed) * Math.min(1, dt * 10);
      if (S.speed > 0.01) S.phase += dt * 9 * Math.max(S.speed, 0.3);
      const sw = Math.sin(S.phase) * 0.75 * S.speed;
      const rg = S.rig;
      if (rg && !rg.bones) {
        rg.arms.forEach((a) => { a.g.rotation.x = rg.legsOk && a.ok ? sw * a.sign : 0; });
        rg.legs.forEach((l) => { l.g.rotation.x = rg.legsOk ? -sw * l.sign : 0; });
      }
      const played = !!(rg && rg.bones && S.anims && S.walk);
      if (rg && rg.bones) pose(rg.bones, dt, played, sw);
      // pose figée par Roblox (assis…) : on balance tout le corps au lieu de plier des membres déjà pliés
      const still = !rg || (!rg.bones && !rg.legsOk);
      avatar.position.set(S.pos.x, played ? 0 : Math.abs(Math.sin(S.phase)) * (still ? 0.22 : 0.12) * S.speed, S.pos.z);
      if (S.inner) S.inner.rotation.z = still ? Math.sin(S.phase) * 0.07 * S.speed : 0;
      avatar.rotation.y = S.face;
      const tx = S.pos.x, ty = S.h * 0.48, tz = S.pos.z, cp = Math.cos(S.pitch);
      cam.position.set(tx + Math.sin(S.yaw) * cp * S.dist, ty + Math.sin(S.pitch) * S.dist, tz + Math.cos(S.yaw) * cp * S.dist);
      cam.lookAt(tx, ty, tz);
      sun.position.set(tx + 5, 9, tz + 6); sun.target.position.set(tx, 0, tz);
      try { stepFx(dt); } catch (e) { S.fxList = null; clearFx(); console.warn("[Roblox Suivi] particules", e); }
      for (const g of S.glints || []) {
        const k = S.fxOn ? Math.pow(Math.max(0, Math.sin(ts / 1000 * g.speed + g.phase)), 3) : 0;
        g.s.material.opacity = k;
        g.s.scale.setScalar(0.04 + 0.09 * k);
      }
      R.render(scene, cam);
      S.dirty = false;
      if (moving || played || S.speed > 0.01 || S.parts.length || (S.fxOn && ((S.fxList && S.fxList.length) || (S.glints && S.glints.length)))) kick();
    }
    // applique la pose de l'instant : attente (idle) mélangée à la course / marche selon la vitesse
    const q = new T.Group().quaternion, inv = new T.Group().quaternion, off = new T.Vector3();
    function pose(bones, dt, played, sw) {
      if (played) { S.tIdle += dt; if (S.speed > 0.01) S.tMove += dt; else S.tMove = 0; }
      inv.copy(S.frameQ).invert();
      const move = S.anims && ((S.slow ? S.anims.walk : S.anims.run) || S.anims.walk);
      for (const name in bones) {
        const b = bones[name];
        b.g.quaternion.set(0, 0, 0, 1);
        b.g.position.copy(b.rest);
        if (S.walk && S.rig.hold && /^Right(UpperArm|LowerArm|Hand)$/.test(name)) {
          if (name === "RightUpperArm") b.g.quaternion.copy(S.rig.hold);
          continue;
        }
        if (!played) {
          // animations pas encore chargées : simple balancement
          if (S.walk && /Upper(Arm|Leg)$/.test(name)) b.g.rotation.x = sw * (/^Left/.test(name) ? -1 : 1) * (/Leg$/.test(name) ? -1 : 1);
          continue;
        }
        const idle = window.RSANIM.sample(S.anims.idle, name, S.tIdle), run = S.speed > 0.01 ? window.RSANIM.sample(move, name, S.tMove) : null;
        const p = idle && run ? window.RSANIM.mix(idle, run, Math.min(1, S.speed)) : run || idle;
        if (!p) continue;
        q.set(p.q[0], p.q[1], p.q[2], p.q[3]);
        b.g.quaternion.copy(S.frameQ).multiply(q).multiply(inv);
        b.g.position.add(off.set(p.pos[0], p.pos[1], p.pos[2]).applyQuaternion(S.frameQ));
      }
    }
    function kick() { if (!raf && !S.hidden) raf = requestAnimationFrame(frame); }
    setEnv("studio");
    return {
      S, setEnv, resize, setModel, kick, setFx,
      setAnims(a) { S.anims = a; S.dirty = true; kick(); },
      fxEnable(on) { S.fxOn = on; if (!on) clearFx(); S.dirty = true; kick(); },
      snapshot() { frame(performance.now()); return canvas.toDataURL("image/png"); },
      view(k) { S.yaw = VIEWS[k] != null ? VIEWS[k] : 0; S.dirty = true; kick(); },
      reset() { S.pos.set(0, 0, 0); S.face = 0; S.faceT = 0; S.yaw = 0.35; S.dirty = true; kick(); },
      visible(v) { S.hidden = !v; if (v) kick(); },
    };
  }

  // ---------- interface ----------
  function build() {
    const host = document.createElement("div");
    host.id = hostId;
    host.style.cssText = "display:block;width:100%;margin:0 0 10px";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
      :host{all:initial}
      *{box-sizing:border-box}
      .box{font:12px/1.4 "Builder Sans",Arial,sans-serif;color:var(--fg,#f2f4f5);background:var(--bg,#1c1e20);border:1px solid var(--bd,#3a3d40);border-radius:16px;overflow:hidden}
      .top{display:flex;gap:8px;align-items:center;padding:8px 10px}
      .top b{flex:1;font-size:13px}
      .box{width:100%;min-width:0}
      .top b{white-space:nowrap}
      .top button{white-space:nowrap}
      .stage{position:relative;height:400px;background:#111;touch-action:none}
      canvas{display:block;width:100%;height:100%;outline:none;cursor:grab}
      canvas:active{cursor:grabbing}
      .chip{position:absolute;left:8px;top:8px;background:rgba(0,0,0,.65);color:#fff;border-radius:14px;padding:3px 10px;font-size:11px;pointer-events:none;opacity:0;transition:opacity .2s}
      .chip.on{opacity:1}
      .hint{position:absolute;left:0;right:0;bottom:6px;text-align:center;color:#fff;font-size:11px;text-shadow:0 1px 3px #000;pointer-events:none}
      .bar{display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px;align-items:center}
      button,select{all:unset;box-sizing:border-box;cursor:pointer;background:var(--bg,#232527);color:var(--fg,#f2f4f5);border:1px solid var(--bd,#3a3d40);padding:6px 12px;border-radius:10px;font-weight:800;font-size:12.5px}
      select{padding-right:6px}
      button:hover,select:hover{background:var(--hv2,#393b3d)}
      button.on{background:var(--fg,#f2f4f5);color:var(--bg,#16181a);border-color:transparent}
      .sm{color:var(--mut,#9a9c9e);font-size:11px;padding:0 10px 8px}
      .err{color:#ffb86b}
      .draft{border-top:1px solid var(--bd,#3a3d40);padding:0 10px}
      .draft summary{cursor:pointer;padding:8px 0;font-weight:700}
      .try{display:flex;gap:6px}
      .try input{flex:1;min-width:0;background:var(--hv2,#393b3d);color:var(--fg,#f2f4f5);border:0;border-radius:8px;padding:5px 8px;font:inherit}
      .msg{min-height:0;color:#ffb86b;font-size:11px;padding-top:4px}
      .items{max-height:170px;overflow:auto;scrollbar-width:thin;margin:6px 0}
      .it{display:flex;gap:6px;align-items:center;padding:2px 0}
      .it label{flex:1;min-width:0;display:flex;gap:6px;align-items:center;cursor:pointer}
      .it span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .it.off span{opacity:.45;text-decoration:line-through}
      .it.new span{color:#8fb0ff}
      .it button{padding:0 6px}
      .foot{display:flex;flex-wrap:wrap;gap:6px;padding-bottom:6px}
      .cost{padding-bottom:8px;color:var(--mut,#9a9c9e);font-size:11px}
    </style>
    <div class="box">
      <div class="top"><b></b><button class="b-3d on"></button></div>
      <div class="stage"><canvas tabindex="0"></canvas><div class="chip"></div><div class="hint"></div></div>
      <div class="bar"></div>
      <div class="sm"></div>
      <details class="draft"><summary></summary>
        <div class="try"><input type="text" spellcheck="false"><button class="b-try"></button></div>
        <div class="msg"></div>
        <div class="items"></div>
        <div class="foot"><button class="b-cmp"></button><button class="b-clear"></button></div>
        <div class="cost"></div>
      </details>
    </div>`;
    return host;
  }

  let host = null, V = null, pollTimer = 0, sig = "", lastUrl = "", busy = false, started = false;

  // ---------- brouillon : essayer / masquer sans rien équiper ----------
  // Gardé par compte Roblox : on le retrouve après avoir fermé l'onglet.
  let draft = { off: [], add: [] }, original = false, again = false, mine = null;
  const draftOn = () => !!(draft.off.length || draft.add.length);
  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false, error: (chrome.runtime.lastError || {}).message })); }
    catch (e) { res({ ok: false, error: e.message }); }
  });
  async function loadDraft() {
    try {
      const uid = await meId();
      const all = (await chrome.storage.local.get("draft")).draft || {};
      if (all[uid]) draft = { off: all[uid].off || [], add: all[uid].add || [] };
    } catch (e) { /* pas de brouillon */ }
  }
  async function saveDraft() {
    try {
      const uid = await meId();
      const all = (await chrome.storage.local.get("draft")).draft || {};
      if (draftOn()) all[uid] = draft; else delete all[uid];
      await chrome.storage.local.set({ draft: all });
    } catch (e) { /* extension rechargée */ }
  }
  // un seul objet par emplacement pour les vêtements, le corps, le visage et les animations ; les accessoires s'ajoutent
  const SINGLE = new Set([2, 11, 12, 17, 18, 19, 27, 28, 29, 30, 31, 48, 49, 50, 51, 52, 53, 54, 55, 56, 64, 65, 66, 67, 68, 69, 70, 71, 72, 76, 77, 79]);
  const slotOf = (type) => (type === 79 ? 17 : type);
  function applyDraft(a) {
    const taken = new Set(draft.add.filter((x) => SINGLE.has(x.type) && !draft.off.includes(x.id)).map((x) => slotOf(x.type)));
    const kept = (a.assets || []).filter((x) => !draft.off.includes(x.id) && !taken.has(slotOf(x.assetType && x.assetType.id)));
    const added = draft.add.filter((x) => !draft.off.includes(x.id)).map((x, i) => (x.type >= 64 && x.type <= 72 ? { id: x.id, meta: { order: 20 + i, version: 1 } } : { id: x.id }));
    return Object.assign({}, a, { assets: kept.concat(added) });
  }
  // Roblox ignore les vêtements 3D sur un corps R6 : dès qu'on en essaie un, tout l'aperçu passe en R15 (et le dit)
  const needsR15 = () => !!mine && mine.playerAvatarType === "R6" && draft.add.some((x) => x.type >= 64 && x.type <= 72 && !draft.off.includes(x.id));
  const body = (a) => (needsR15() ? Object.assign({}, a, { playerAvatarType: "R15" }) : a);
  const draftNote = () => (needsR15() ? t("Vêtement 3D : aperçu en R15, car Roblox ne l'affiche pas en R6") + " · " : "")
    + (draftOn() && !original ? t("Brouillon (rien n'est équipé sur ton compte)") + " · " : "");
  // un rendu par combinaison, gardé : revenir en arrière ou comparer est immédiat
  const renders = new Map();
  // ce qui change l'apparence : type, objets, couleurs, tailles (l'ordre et les réglages fins n'y comptent pas)
  const lookKey = (a) => JSON.stringify([a.playerAvatarType, (a.assets || []).map((x) => x.id).sort(), a.bodyColor3s || null, a.scales || a.scale || null]);
  function renderLook(a) {
    const key = lookKey(a);
    let p = renders.get(key);
    if (!p) {
      p = (async () => {
        const known = await memLoad(memGet(memKey(a))); // look déjà vu : son fichier est encore là
        if (known) return known;
        let m = await render3d(definition(a));
        if (isPosed(m.obj)) m = (await standingModel(m, a).catch(() => null)) || m;
        return m;
      })();
      renders.set(key, p);
      p.catch(() => renders.delete(key));
      if (renders.size > 12) renders.delete(renders.keys().next().value);
    }
    return p;
  }

  // ---------- changement demandé sur la page : on dessine le résultat sans attendre Roblox ----------
  let held = 0, turn = 0, chain = null, targetKey = "", preparing = false, coolUntil = 0;
  async function nextLook(base, m) {
    const assets = base.assets || [];
    if (m.type === "av:remove") return Object.assign({}, base, { assets: assets.filter((x) => x.id !== Number(m.id)) });
    if (m.type === "av:type") return Object.assign({}, base, { playerAvatarType: m.value });
    if (m.type === "av:scales") return Object.assign({}, base, { scales: Object.assign({}, base.scales, m.scales) });
    if (m.type === "av:wear") {
      const r = await send({ type: "av:plan", id: m.id, bundle: !!m.bundle, base: assets.map((x) => ({ id: x.id, t: (x.assetType && x.assetType.id) || 0, meta: x.meta })) });
      if (!r.ok || !r.assets) return null;
      return Object.assign({}, base, { assets: r.assets.map((x) => ({ id: x.id, meta: x.meta, assetType: { id: x.t, name: x.name } })) });
    }
    if (m.type === "av:outfit:wear") {
      const d = await getJSON("https://avatar.roblox.com/v3/outfits/" + Number(m.id) + "/details", true);
      return Object.assign({}, base, { assets: d.assets || [], bodyColor3s: d.bodyColor3s || base.bodyColor3s, scales: d.scale || base.scales, playerAvatarType: d.playerAvatarType || base.playerAvatarType });
    }
    return null;
  }
  const canPreview = () => V && mine && !draftOn() && host && host.isConnected && localStorage.getItem(LS) !== "1";
  // clic : le rendu part en même temps que l'enregistrement chez Roblox
  function intent(m) {
    if (!canPreview()) return;
    held++;
    const my = ++turn, chip = host.shadowRoot.querySelector(".chip");
    chip.textContent = t("Mise à jour de ton look…"); chip.classList.add("on");
    // plusieurs clics rapides : chacun part du résultat du précédent
    chain = (chain || Promise.resolve(mine)).then(async (base) => (await nextLook(base, m).catch(() => null)) || base);
    chain.then(async (look) => {
      if (my !== turn) return;
      targetKey = lookKey(look);
      const model = await renderLook(look);
      if (my !== turn) return;
      V.setModel(copyOf(model));
      memPut(look, await meId(), model);
      chip.classList.remove("on");
    }).catch((e) => { console.warn("[Roblox Suivi] aperçu", e); if (my === turn) { targetKey = ""; chip.classList.remove("on"); } });
  }
  // souris posée sur un objet : son rendu se prépare, le clic sera alors presque immédiat
  async function prepare(m) {
    if (preparing || held || Date.now() < coolUntil || !canPreview()) return;
    preparing = true;
    try {
      const look = await nextLook(mine, m);
      if (look) await renderLook(look);
    } catch (e) {
      if (/429/.test(e && e.message)) coolUntil = Date.now() + 60000;
    }
    preparing = false;
  }
  // Roblox a répondu : on vérifie que ce qui est porté est bien ce qu'on dessine
  async function settle() {
    if (!V || !host || !host.isConnected) return;
    held = 0; chain = null;
    try {
      await loadMine();
      sig = await avatarSig();
      if (targetKey === lookKey(mine)) return;
      turn++; targetKey = "";
      await refreshModel(false);
    } catch (e) { /* la surveillance reprendra */ }
  }
  // l'affichage reçoit une copie : le rendu gardé reste intact
  const copyOf = (m) => Object.assign({}, m, { obj: m.obj.clone(true) });

  function drawDraft() {
    if (!host || !mine) return;
    const root = host.shadowRoot, box = root.querySelector(".items");
    const row = (x, isNew) => {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = !draft.off.includes(x.id);
      input.addEventListener("change", () => {
        draft.off = input.checked ? draft.off.filter((id) => id !== x.id) : draft.off.concat(x.id);
        changeDraft();
      });
      const label = document.createElement("label"), name = document.createElement("span"), line = document.createElement("div");
      name.textContent = x.name || String(x.id);
      name.title = (isNew ? t("Essayé (pas porté) : ") : "") + name.textContent;
      label.append(input, name);
      line.className = "it" + (input.checked ? "" : " off") + (isNew ? " new" : "");
      line.append(label);
      if (isNew) {
        const x2 = document.createElement("button");
        x2.textContent = "✕";
        x2.title = t("Retirer de l'essai");
        x2.addEventListener("click", () => { draft.add = draft.add.filter((y) => y.id !== x.id); draft.off = draft.off.filter((id) => id !== x.id); changeDraft(); });
        line.append(x2);
      }
      return line;
    };
    box.replaceChildren(...draft.add.map((x) => row(x, true)), ...(mine.assets || []).map((x) => row(x, false)));
    const cmp = root.querySelector(".b-cmp");
    cmp.textContent = original ? t("Voir le brouillon") : t("Voir sans le brouillon");
    cmp.classList.toggle("on", original);
    cmp.style.display = root.querySelector(".b-clear").style.display = draftOn() ? "" : "none";
    root.querySelector(".draft summary").textContent = t("Essayer / masquer") + (draftOn() ? " · " + t("brouillon en cours") : "");
  }
  let costToken = 0;
  async function draftCost() {
    const out = host.shadowRoot.querySelector(".cost"), my = ++costToken;
    const ids = draft.add.filter((x) => !draft.off.includes(x.id)).map((x) => x.id);
    if (!ids.length) { out.textContent = ""; return; }
    out.textContent = t("Calcul du prix restant…");
    const r = await send({ type: "price:missing", ids });
    if (my !== costToken) return;
    if (!r.ok) { out.textContent = t("Calcul impossible : ") + (r.error || ""); return; }
    const unknown = r.unknown ? r.unknown + t(r.unknown > 1 ? " objets sans prix connu" : " objet sans prix connu") : "";
    out.textContent = !r.missing && !r.unsure ? t("Tu as déjà tous les objets essayés.")
      : t("À acheter pour ce brouillon : ") + (r.missing > r.unknown ? r.total.toLocaleString(RS.locale()) + " Robux" + (unknown ? " + " + unknown : "") : unknown || t("prix inconnu"))
        + (r.unsure ? " · " + t("possession inconnue pour ") + r.unsure : "");
  }
  function changeDraft() {
    original = false;
    saveDraft(); drawDraft(); draftCost();
    refreshModel(false);
  }
  async function tryItem() {
    const root = host.shadowRoot, input = root.querySelector(".try input"), msg = root.querySelector(".msg"), button = root.querySelector(".b-try");
    if (!input.value.trim()) return;
    button.textContent = "…";
    const r = await send({ type: "item:info", ref: input.value });
    button.textContent = t("Essayer");
    if (!r.ok) { msg.textContent = r.error || t("Objet introuvable"); return; }
    const worn = new Set(((mine && mine.assets) || []).map((x) => x.id));
    const fresh = r.items.filter((x) => !worn.has(x.id));
    msg.textContent = fresh.length ? "" : t("Tu le portes déjà.");
    for (const x of fresh) {
      draft.add = draft.add.filter((y) => y.id !== x.id && !(SINGLE.has(x.type) && slotOf(y.type) === slotOf(x.type)));
      draft.add.push(x);
      draft.off = draft.off.filter((id) => id !== x.id);
    }
    input.value = "";
    if (fresh.length) changeDraft();
  }
  // ce que je porte vraiment ; un objet essayé puis équipé sort du brouillon
  async function loadMine() {
    mine = await getJSON("https://avatar.roblox.com/v2/avatar/avatar", true);
    const worn = new Set((mine.assets || []).map((x) => x.id));
    const before = JSON.stringify(draft);
    draft.add = draft.add.filter((x) => !worn.has(x.id));
    draft.off = draft.off.filter((id) => worn.has(id) || draft.add.some((x) => x.id === id));
    if (before !== JSON.stringify(draft)) saveDraft();
    drawDraft();
  }
  const cssVars = ["--bg", "--fg", "--mut", "--bd", "--hv2"];
  function theme() {
    if (!host) return;
    const bgc = getComputedStyle(document.body).backgroundColor;
    const m = bgc.match(/\d+(\.\d+)?/g);
    const rgb = m ? m.slice(0, 3).map(Number) : [28, 30, 32];
    const a = m && m[3] != null ? Number(m[3]) : 1;
    const base = a < 0.05 ? [28, 30, 32] : rgb;
    const lum = (0.299 * base[0] + 0.587 * base[1] + 0.114 * base[2]) / 255;
    const mix = (c, to, p) => "rgb(" + c.map((v, i) => Math.round(v + (to[i] - v) * p)).join(",") + ")";
    const dark = lum < 0.5, up = dark ? [255, 255, 255] : [0, 0, 0];
    const set = (k, v) => host.style.setProperty(k, v);
    set("--bg", "rgb(" + base.join(",") + ")"); set("--fg", dark ? "#f2f4f5" : "#1c1e20");
    set("--mut", dark ? "#9a9c9e" : "#5a5d60"); set("--bd", mix(base, up, 0.18)); set("--hv2", mix(base, up, 0.16));
    set("scrollbar-color", mix(base, up, 0.3) + " transparent");
  }

  async function avatarSig() {
    const a = await getJSON("https://avatar.roblox.com/v1/avatar", true);
    return JSON.stringify([a.playerAvatarType, (a.assets || []).map((x) => x.id).sort(), a.bodyColors, a.scales]);
  }

  // particules : on lit le fichier de chaque accessoire porté et on rejoue ses ParticleEmitter
  let fxToken = 0;
  async function loadFx(shownAssets) {
    const my = ++fxToken;
    if (!window.RSRBX) return;
    const a = await getJSON("https://avatar.roblox.com/v1/avatar", true);
    // brouillon : particules des seuls accessoires affichés (les objets essayés n'ont pas de type : tentés aussi)
    const ids = shownAssets
      ? shownAssets.filter((x) => !x.assetType || ACC_RE.test(x.assetType.name || "")).map((x) => x.id)
      : (a.assets || []).filter((x) => ACC_RE.test((x.assetType && x.assetType.name) || "")).map((x) => x.id);
    loadAnims(a.assets).catch((e) => console.warn("[Roblox Suivi] démarche", e));
    const lists = await Promise.all(ids.map(accessoryEmitters));
    if (my !== fxToken) return;
    V.setFx([].concat(...lists));
  }

  const wornList = (assets) => (assets || []).map((x) => ({ id: x.id, type: (x.assetType && x.assetType.name) || x.type || "" }));
  const animsFor = (assets) => window.RSANIM.forAssets(wornList(assets), assetBytes);
  async function loadAnims(assets) {
    if (!window.RSANIM) return;
    const a = await animsFor(assets);
    V.setAnims(a);
    const sm = host.shadowRoot.querySelector(".sm");
    sm.textContent = draftNote() + t("Glisser pour tourner · molette pour zoomer · activer « Marcher » puis Z Q S D / flèches") + " · " + t("Maj = marcher lentement") + " — " + t(a.own ? "Démarche : ton pack équipé" : "Démarche : celle de Roblox par défaut (aucun pack équipé)");
  }

  async function refreshModel(initial) {
    if (busy) { again = true; return; }
    busy = true;
    const root = host.shadowRoot, chip = root.querySelector(".chip"), sm = root.querySelector(".sm");
    chip.textContent = initial ? t("Chargement de l'avatar…") : t("Mise à jour de ton look…"); chip.classList.add("on");
    const help = t("Glisser pour tourner · molette pour zoomer · activer « Marcher » puis Z Q S D / flèches");
    try {
      // à l'ouverture : le dernier modèle connu s'affiche tout de suite, pendant qu'on relit l'avatar (plus rien à refaire s'il n'a pas changé)
      let spec = null, specP = null;
      if (initial && !draftOn()) { spec = memGet("u" + await meId().catch(() => "")); specP = spec ? memLoad(spec) : null; }
      let loaded = false;
      await loadMine().then(() => { loaded = true; }, (e) => { if (draftOn()) throw e; });
      let shown;
      if (draftOn()) {
        const look = body(original ? mine : applyDraft(mine));
        shown = await renderLook(look);
        V.setModel(copyOf(shown));
        loadFx(original ? null : look.assets).catch((e) => console.warn("[Roblox Suivi] particules", e));
      } else {
        const uid = await meId();
        const look = loaded ? mine : null, key = look ? memKey(look) : "";
        let early = null;
        const old = specP ? await specP : null; // modèle déjà affiché d'après la mémoire
        if (old) { V.setModel(old); chip.textContent = t("Mise à jour de ton look…"); }
        if (old && spec.key === key) shown = old; // avatar inchangé : fini
        else {
          shown = key ? await memLoad(memGet(key)) : null; // déjà vu avec ce look (tenue précédente remise)
          // l'avatar a changé : Roblox met longtemps à refaire son image de profil, on fait dessiner le look exact
          if (!shown && look && (!initial || (spec && spec.key !== key))) shown = await renderLook(look).then(copyOf, () => null);
          if (!shown) {
            // avatar à pose d'attente : le rendu debout est demandé tout de suite, pendant que le modèle de Roblox se prépare
            if (look && posesWith(look)) early = standingEarly(look);
            const m = await fetchModel(uid, initial ? "" : lastUrl);
            lastUrl = m.url;
            shown = m;
            if (isPosed(m.obj) || posesWith(look)) shown = (await standingModel(m, look || "https://avatar.roblox.com/v2/avatar/avatar", early).catch((e) => { console.warn("[Roblox Suivi] pose debout", e); return null; })) || m;
          }
          V.setModel(shown);
        }
        if (look) { memPut(look, uid, shown); targetKey = lookKey(look); }
        loadFx().catch((e) => console.warn("[Roblox Suivi] particules", e));
      }
      sm.textContent = draftNote() + help; sm.classList.remove("err");
    } catch (e) {
      sm.textContent = t("Impossible de charger le modèle 3D : ") + (e && e.message || e); sm.classList.add("err");
    }
    chip.classList.remove("on");
    busy = false;
    if (again) { again = false; refreshModel(false); }
  }

  // détecte un changement de tenue (toutes les 3 s, plus vite juste après un clic)
  async function poll() {
    clearTimeout(pollTimer);
    try {
      if (!document.hidden && host && host.isConnected && !held) {
        const s = await avatarSig();
        if (sig && s !== sig) { sig = s; await refreshModel(false); }
        sig = s;
      }
    } catch (e) { /* réseau : on réessaie */ }
    pollTimer = setTimeout(poll, 3000);
  }
  function pollSoon() { clearTimeout(pollTimer); pollTimer = setTimeout(poll, 700); setTimeout(poll, 2200); }

  function mount() {
    const uav = document.getElementById("UserAvatar");
    // la vignette (.avatar-thumbnail) est décalée par transform et rognée par .avatar-back : on se place à côté, dans .avatar-back
    const ua = uav && (uav.closest(".avatar-thumbnail") || uav.parentElement);
    if (!ua || !ua.parentElement) return false;
    if (host && host.isConnected) return true;
    const off = localStorage.getItem(LS) === "1";
    host = build();
    ua.parentElement.insertBefore(host, ua);
    theme();
    const root = host.shadowRoot, canvas = root.querySelector("canvas");
    const mk = (tag, text, fn, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; if (fn) e.addEventListener("click", fn); return e; };
    root.querySelector(".top b").textContent = t("Aperçu 3D en direct");
    const hint = root.querySelector(".hint"); hint.textContent = t("Clique + Z Q S D pour marcher");
    V = Viewer(canvas);
    if (window.__RS_DEBUG) window.__rsV = V;
    const bar = root.querySelector(".bar");
    const walkBtn = mk("button", t("Marcher"), () => { V.S.walk = !V.S.walk; walkBtn.classList.toggle("on", V.S.walk); if (V.S.walk) canvas.focus(); V.S.keys.clear(); V.kick(); });
    const reset = mk("button", t("Réinitialiser la position"), () => V.reset());
    const viewSel = document.createElement("select");
    [["three", "3/4"], ["front", t("Face")], ["side", t("Profil")], ["back", t("Dos")]].forEach(([k, l]) => { const o = document.createElement("option"); o.value = k; o.textContent = l; viewSel.append(o); });
    viewSel.addEventListener("change", () => V.view(viewSel.value));
    const envSel = document.createElement("select");
    Object.keys(ENVS).forEach((k) => { const o = document.createElement("option"); o.value = k; o.textContent = t(ENVS[k].name); envSel.append(o); });
    envSel.value = localStorage.getItem("rsAv3dEnv") || "studio";
    envSel.addEventListener("change", () => { V.setEnv(envSel.value); localStorage.setItem("rsAv3dEnv", envSel.value); });
    V.setEnv(envSel.value);
    const png = mk("button", t("Télécharger en PNG"), () => { const a = document.createElement("a"); a.href = V.snapshot(); a.download = "avatar.png"; a.click(); });
    const fxOn = localStorage.getItem(FX_KEY) !== "0";
    const fxBtn = mk("button", t("Particules"), () => { const on = !fxBtn.classList.contains("on"); fxBtn.classList.toggle("on", on); V.fxEnable(on); localStorage.setItem(FX_KEY, on ? "1" : "0"); }, fxOn ? "on" : "");
    V.fxEnable(fxOn);
    bar.append(walkBtn, fxBtn, reset, viewSel, envSel, png);
    // bouton « version Roblox »
    const orig = root.querySelector(".b-3d");
    const apply = (on) => { ua.style.display = on ? "none" : ""; root.querySelector(".stage").style.display = on ? "" : "none"; bar.style.display = on ? "" : "none"; root.querySelector(".sm").style.display = on ? "" : "none"; orig.classList.toggle("on", on); orig.textContent = on ? t("Version Roblox") : t("Aperçu 3D"); V.visible(on); localStorage.setItem(LS, on ? "0" : "1"); if (on) V.resize(); };
    orig.addEventListener("click", () => apply(ua.style.display === "none" ? false : true));
    apply(!off);

    const input = root.querySelector(".try input");
    input.placeholder = t("Lien du catalogue ou numéro d'un objet");
    const tryButton = root.querySelector(".b-try");
    tryButton.textContent = t("Essayer");
    tryButton.addEventListener("click", tryItem);
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") tryItem(); });
    root.querySelector(".draft summary").textContent = t("Essayer / masquer");
    root.querySelector(".b-cmp").addEventListener("click", () => { original = !original; drawDraft(); refreshModel(false); });
    const clear = root.querySelector(".b-clear");
    clear.textContent = t("Vider le brouillon");
    clear.addEventListener("click", () => { draft = { off: [], add: [] }; changeDraft(); });

    bindControls(V, canvas, host);
    new IntersectionObserver((en) => { if (localStorage.getItem(LS) !== "1") V.visible(en[0].isIntersecting); }).observe(host);
    document.addEventListener("visibilitychange", () => V.visible(!document.hidden));
    document.addEventListener("click", (e) => { if (!host.contains(e.target)) pollSoon(); }, true);
    new MutationObserver(() => theme()).observe(document.body, { attributes: true, attributeFilter: ["class", "style"] });

    V.resize();
    if (!started) {
      started = true;
      const sigP = avatarSig().then((s) => { sig = s; }).catch(() => {}); // en même temps que le reste, plus avant
      loadDraft().then(() => { if (draftOn()) { root.querySelector(".draft").open = true; draftCost(); } })
        .then(() => refreshModel(true)).then(() => sigP).then(() => { pollTimer = setTimeout(poll, 3000); });
    } else drawDraft();
    return true;
  }

  // glisser pour tourner, molette pour zoomer, Z Q S D / flèches pour marcher
  function bindControls(V, canvas, host) {
    let drag = null, hover = false;
    canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); canvas.focus(); });
    canvas.addEventListener("pointermove", (e) => { if (!drag) return; V.S.yaw -= (e.clientX - drag.x) * 0.01; V.S.pitch = Math.max(-0.2, Math.min(1.1, V.S.pitch + (e.clientY - drag.y) * 0.008)); drag = { x: e.clientX, y: e.clientY }; V.S.dirty = true; V.kick(); });
    canvas.addEventListener("pointerup", () => { drag = null; });
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); V.S.dist = Math.max(V.S.h * 1.2, Math.min(V.S.h * 6, V.S.dist * (1 + Math.sign(e.deltaY) * 0.08))); V.S.dirty = true; V.kick(); }, { passive: false });
    const typing = (e) => { const x = (e.composedPath && e.composedPath()[0]) || e.target; return x && (x.tagName === "INPUT" || x.tagName === "TEXTAREA" || x.isContentEditable); };
    const active = () => V.S.walk && (host.shadowRoot.activeElement === canvas || hover);
    canvas.addEventListener("pointerenter", () => { hover = true; }); canvas.addEventListener("pointerleave", () => { hover = false; });
    window.addEventListener("keydown", (e) => { if (!host.isConnected || typing(e) || !active() || e.ctrlKey || e.metaKey || e.altKey) return; if (/^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)) { e.preventDefault(); V.S.keys.add(e.code); V.kick(); } });
    window.addEventListener("keydown", (e) => { if (e.key === "Shift") V.S.slow = true; });
    window.addEventListener("keyup", (e) => { if (e.key === "Shift") V.S.slow = false; V.S.keys.delete(e.code); });
    window.addEventListener("blur", () => V.S.keys.clear());
    new ResizeObserver(() => V.resize()).observe(canvas);
  }

  // utilisé par profile.js (avatar des autres joueurs)
  window.RSAV = {
    intent, prepare, settle,
    posesWith, Viewer, ENVS, bindControls, model3d, isPosed, standingModel, standingEarly, animsFor, memKey, memGet, memPut, memLoad,
    emitters: async (ids) => [].concat(...(await Promise.all(ids.map(accessoryEmitters)))),
  };

  // la page est construite en JS : on attend l'élément, et on le remet s'il est recréé
  let sched = 0;
  const tryMount = () => { sched = 0; try { mount(); } catch (e) { console.warn("[Roblox Suivi] avatar 3D", e); } };
  const obs = new MutationObserver(() => { if (!sched && !(host && host.isConnected)) sched = setTimeout(tryMount, 200); });
  const start = () => { obs.observe(document.documentElement, { childList: true, subtree: true }); tryMount(); };
  // réglage « Aperçu 3D » (engrenage en bas à gauche) : actif par défaut
  const begin = () => { if (document.body) start(); else document.addEventListener("DOMContentLoaded", start); };
  if (/\/my\/avatar/.test(location.pathname)) {
    try { chrome.storage.local.get("opts").then((r) => { if (!(r.opts && r.opts.preview3d === false)) begin(); }, begin); } catch (e) { begin(); }
  }
})();
