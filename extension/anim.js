// Démarche : lit les animations Roblox (pack équipé, sinon celles par défaut) pour les rejouer sur l'avatar 3D.
// Nécessite rbxm.js. Expose RSANIM.forAssets(objetsPortés, téléchargeur) et RSANIM.sample(clip, partie, temps).
(function (root) {
  "use strict";
  // animations R15 de Roblox quand aucun pack n'est équipé
  const DEFAULTS = { run: 507767714, walk: 507777826, idle: 507766388 };
  const TYPES = { RunAnimation: "run", WalkAnimation: "walk", IdleAnimation: "idle" };
  const cache = new Map();
  const idIn = (s) => { const m = /(\d{4,})/.exec(s || ""); return m && m[1]; };

  // fichier d'un pack : Folder > StringValue (« run », « walk », « idle ») > Animation (AnimationId)
  function packAnimationId(inst, kind) {
    const anims = [...inst.values()].filter((o) => o.cls === "Animation" && idIn(o.props.AnimationId));
    const named = anims.filter((a) => { const p = inst.get(a.parent); return p && String(p.props.Name).toLowerCase() === kind; });
    const pick = (named.length ? named : anims).sort((a, b) => String(a.props.Name).localeCompare(String(b.props.Name)))[0];
    return pick ? idIn(pick.props.AnimationId) : null;
  }

  // matrice de rotation 3×3 (ligne par ligne) → quaternion [x, y, z, w]
  function toQuat(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    let s;
    if (a + e + i > 0) { s = Math.sqrt(a + e + i + 1) * 2; return [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; }
    if (a > e && a > i) { s = Math.sqrt(1 + a - e - i) * 2; return [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; }
    if (e > i) { s = Math.sqrt(1 + e - a - i) * 2; return [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; }
    s = Math.sqrt(1 + i - a - e) * 2; return [(c + g) / s, (f + h) / s, s / 4, (d - b) / s];
  }

  // ---------- format récent (CurveAnimation), celui des nouveaux packs ----------
  // Folder « partie du corps » > Vector3Curve « Position » / EulerRotationCurve > FloatCurve « X », « Y », « Z »
  const TICKS = 2400; // unités de temps par seconde
  // points d'une courbe : version, nombre, [mode, drapeau, valeur, tangentes] × n, version, nombre, temps × n
  function curvePoints(bytes) {
    if (!bytes || bytes.length < 16) return [];
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = v.getUint32(4, true), times = 8 + n * 14;
    if (bytes.length < times + 8 + n * 4) return [];
    return Array.from({ length: n }, (_, i) => [v.getUint32(times + 8 + i * 4, true) / TICKS, v.getFloat32(8 + i * 14 + 2, true)]);
  }
  function valueAt(points, t) {
    if (!points || !points.length) return 0;
    let i = 0;
    while (i < points.length && points[i][0] <= t) i++;
    if (!i) return points[0][1];
    if (i === points.length) return points[i - 1][1];
    const a = points[i - 1], b = points[i];
    return a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0] || 1));
  }
  const times_ = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const ORDERS = ["XYZ", "XZY", "YZX", "YXZ", "ZXY", "ZYX"]; // Enum.RotationOrder
  function eulerQuat(angles, order) {
    return [...(ORDERS[order] || "XYZ")].reduce((q, axis) => {
      const i = "XYZ".indexOf(axis), turn = [0, 0, 0, Math.cos(angles[i] / 2)];
      turn[i] = Math.sin(angles[i] / 2);
      return times_(q, turn);
    }, [0, 0, 0, 1]);
  }
  function curveClip(inst) {
    const parts = {};
    for (const o of inst.values()) {
      if (o.cls !== "FloatCurve") continue;
      const group = inst.get(o.parent), folder = group && inst.get(group.parent);
      const kind = group && (group.cls === "EulerRotationCurve" ? "rot" : group.cls === "Vector3Curve" ? "pos" : null);
      const axis = "XYZ".indexOf(o.props.Name);
      if (!kind || !folder || folder.cls !== "Folder" || axis < 0) continue;
      const part = parts[folder.props.Name] || (parts[folder.props.Name] = { rot: [], pos: [], order: 0 });
      part[kind][axis] = curvePoints(o.props.ValuesAndTimes);
      if (kind === "rot") part.order = group.props.RotationOrder || 0;
    }
    const tracks = {};
    let length = 0;
    for (const name in parts) {
      const p = parts[name];
      const when = [...new Set([...p.rot, ...p.pos].flatMap((c) => (c || []).map((k) => k[0])))].sort((a, b) => a - b);
      if (!when.length) continue;
      length = Math.max(length, when[when.length - 1]);
      tracks[name] = when.map((t) => ({ t, pos: [0, 1, 2].map((i) => valueAt(p.pos[i], t)), q: eulerQuat([0, 1, 2].map((i) => valueAt(p.rot[i], t)), p.order) }));
    }
    return Object.keys(tracks).length ? { length: length || 1, tracks } : null;
  }

  // KeyframeSequence → { length, tracks: { partie: [{ t, pos, q }] } }
  function clip(inst) {
    const frames = [...inst.values()].filter((o) => o.cls === "Keyframe");
    if (!frames.length) return curveClip(inst);
    const tracks = {};
    let length = 0;
    for (const f of frames) length = Math.max(length, f.props.Time || 0);
    for (const o of inst.values()) {
      if (o.cls !== "Pose" || !o.props.CFrame || o.props.Weight === 0) continue;
      let p = o;
      while (p && p.cls !== "Keyframe") p = inst.get(p.parent);
      if (!p) continue;
      (tracks[o.props.Name] = tracks[o.props.Name] || []).push({ t: p.props.Time || 0, pos: o.props.CFrame.pos, q: o.props.CFrame.rot ? toQuat(o.props.CFrame.rot) : [0, 0, 0, 1] });
    }
    for (const k in tracks) tracks[k].sort((a, b) => a.t - b.t);
    return { length: length || 1, tracks };
  }

  function mix(a, b, k) {
    const sign = a.q[0] * b.q[0] + a.q[1] * b.q[1] + a.q[2] * b.q[2] + a.q[3] * b.q[3] < 0 ? -1 : 1;
    const q = a.q.map((v, i) => v + (b.q[i] * sign - v) * k);
    const n = Math.hypot(...q) || 1;
    return { pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k), q: q.map((v) => v / n) };
  }
  // pose d'une partie à un instant (l'animation tourne en boucle)
  function sample(c, part, time) {
    const tr = c && c.tracks[part];
    if (!tr) return null;
    const t = time % c.length;
    let i = 0;
    while (i < tr.length && tr[i].t <= t) i++;
    const a = tr[(i - 1 + tr.length) % tr.length], b = tr[i % tr.length];
    let span = b.t - a.t, d = t - a.t;
    if (span <= 0) span += c.length;
    if (d < 0) d += c.length;
    return mix(a, b, span ? Math.min(1, d / span) : 0);
  }

  // assets : [{ id, type }] portés ; bytes(id) : télécharge un fichier Roblox
  async function forAssets(assets, bytes) {
    const out = { own: false };
    await Promise.all(Object.keys(DEFAULTS).map(async (kind) => {
      const worn = (assets || []).find((a) => TYPES[a.type] === kind);
      const key = worn ? "pack:" + worn.id : "def:" + kind;
      if (!cache.has(key)) {
        cache.set(key, (async () => {
          let id = DEFAULTS[kind];
          if (worn) id = packAnimationId(root.RSRBX.parse(await bytes(worn.id)), kind) || id;
          const read = async (x) => clip(root.RSRBX.parse(await bytes(x)));
          // pack illisible (format inconnu, fichier refusé) : la démarche de Roblox plutôt qu'un avatar figé
          const own = await read(id).catch(() => null);
          return own || (id === DEFAULTS[kind] ? null : read(DEFAULTS[kind]));
        })().catch(() => { cache.delete(key); return null; }));
      }
      out[kind] = await cache.get(key);
      if (worn && kind !== "idle") out.own = true;
    }));
    return out;
  }

  root.RSANIM = { forAssets, sample, mix, clip, packAnimationId };
  if (typeof module !== "undefined") module.exports = root.RSANIM;
})(typeof window !== "undefined" ? window : globalThis);
