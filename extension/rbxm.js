// Lecteur minimal de fichiers d'accessoires Roblox (.rbxm binaire et XML) : en extrait les ParticleEmitter
// et les points d'attache. Aucune dépendance. Expose window.RSRBX.emitters(bytes) / RSRBX.parse(bytes).
(function (root) {
  "use strict";

  // ---------- LZ4 (bloc) ----------
  function lz4(src, outLen) {
    const dst = new Uint8Array(outLen);
    let s = 0, d = 0;
    while (s < src.length && d < outLen) {
      const tok = src[s++];
      let lit = tok >> 4;
      if (lit === 15) { let b; do { b = src[s++]; lit += b; } while (b === 255); }
      for (let i = 0; i < lit; i++) dst[d++] = src[s++];
      if (s >= src.length) break;
      const off = src[s] | (src[s + 1] << 8); s += 2;
      let ml = tok & 15;
      if (ml === 15) { let b; do { b = src[s++]; ml += b; } while (b === 255); }
      ml += 4;
      let m = d - off;
      for (let i = 0; i < ml; i++) dst[d++] = dst[m++];
    }
    return dst;
  }

  // ---------- lecture binaire ----------
  function Reader(u8) {
    this.u = u8; this.p = 0;
    this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  }
  Reader.prototype.u8 = function () { return this.u[this.p++]; };
  Reader.prototype.u32 = function () { const v = this.dv.getUint32(this.p, true); this.p += 4; return v; };
  Reader.prototype.f32 = function () { const v = this.dv.getFloat32(this.p, true); this.p += 4; return v; };
  Reader.prototype.str = function () { const n = this.u32(); const s = new TextDecoder().decode(this.u.subarray(this.p, this.p + n)); this.p += n; return s; };
  // n entiers de 32 bits dont les octets sont entrelacés (poids fort d'abord)
  Reader.prototype.il = function (n) {
    const out = new Uint32Array(n), b = this.u, base = this.p;
    for (let i = 0; i < n; i++) out[i] = ((b[base + i] << 24) | (b[base + n + i] << 16) | (b[base + 2 * n + i] << 8) | b[base + 3 * n + i]) >>> 0;
    this.p += 4 * n;
    return out;
  };
  Reader.prototype.ints = function (n) { const a = this.il(n), o = new Int32Array(n); for (let i = 0; i < n; i++) o[i] = (a[i] >>> 1) ^ -(a[i] & 1); return o; };
  Reader.prototype.refs = function (n) { const a = this.ints(n); let acc = 0; for (let i = 0; i < n; i++) { acc += a[i]; a[i] = acc; } return a; };
  Reader.prototype.floats = function (n) {
    const a = this.il(n), o = new Float32Array(n), dv = new DataView(new ArrayBuffer(4));
    for (let i = 0; i < n; i++) { dv.setUint32(0, ((a[i] >>> 1) | (a[i] << 31)) >>> 0); o[i] = dv.getFloat32(0); }
    return o;
  };

  function parseBinary(u8) {
    const r = new Reader(u8);
    r.p = 8 + 6 + 2 + 4 + 4 + 8;
    const classes = {}, inst = new Map();
    while (r.p + 16 <= u8.length) {
      const name = String.fromCharCode(u8[r.p], u8[r.p + 1], u8[r.p + 2], u8[r.p + 3]).replace(/\0/g, "");
      r.p += 4;
      const cl = r.u32(), ul = r.u32(); r.p += 4;
      let data;
      if (cl) { data = lz4(u8.subarray(r.p, r.p + cl), ul); r.p += cl; } else { data = u8.subarray(r.p, r.p + ul); r.p += ul; }
      if (name === "END") break;
      const c = new Reader(data);
      if (name === "INST") {
        const id = c.u32(), cname = c.str(), service = c.u8(), n = c.u32();
        const refs = Array.from(c.refs(n));
        classes[id] = { name: cname, refs };
        for (const ref of refs) inst.set(ref, { cls: cname, props: {}, parent: null, ref });
      } else if (name === "PROP") {
        const id = c.u32(), pname = c.str(), type = c.u8(), K = classes[id];
        if (!K) continue;
        const n = K.refs.length;
        let vals = null;
        // « ValuesAndTimes » (points d'une courbe d'animation) est un bloc d'octets, pas du texte
        try { vals = type === 1 && pname === "ValuesAndTimes" ? readBytes(c, n) : readProp(c, type, n); } catch (e) { vals = null; }
        if (vals) K.refs.forEach((ref, i) => { inst.get(ref).props[pname] = vals[i]; });
      } else if (name === "PRNT") {
        c.u8();
        const n = c.u32(), ch = c.refs(n), pa = c.refs(n);
        for (let i = 0; i < n; i++) { const o = inst.get(ch[i]); if (o) o.parent = pa[i] === -1 ? null : pa[i]; }
      }
    }
    return inst;
  }

  // les 24 orientations « droites » sont codées sur un octet : axe droit et axe haut ; l'arrière = droit × haut
  const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
  function basicRotation(id) {
    const r = AXES[Math.floor((id - 1) / 6)], u = AXES[(id - 1) % 6];
    if (!r || !u) return null;
    const b = [r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]];
    return [r[0], u[0], b[0], r[1], u[1], b[1], r[2], u[2], b[2]];
  }

  function readBytes(c, n) {
    const out = new Array(n);
    for (let i = 0; i < n; i++) { const len = c.u32(); out[i] = c.u.slice(c.p, c.p + len); c.p += len; }
    return out;
  }

  function readProp(c, type, n) {
    const out = new Array(n);
    switch (type) {
      case 1: for (let i = 0; i < n; i++) out[i] = c.str(); return out;
      case 2: for (let i = 0; i < n; i++) out[i] = !!c.u8(); return out;
      case 3: { const a = c.ints(n); for (let i = 0; i < n; i++) out[i] = a[i]; return out; }
      case 4: { const a = c.floats(n); for (let i = 0; i < n; i++) out[i] = a[i]; return out; }
      case 5: for (let i = 0; i < n; i++) { out[i] = c.dv.getFloat64(c.p, true); c.p += 8; } return out;
      case 13: { const x = c.floats(n), y = c.floats(n); for (let i = 0; i < n; i++) out[i] = [x[i], y[i]]; return out; }
      case 14: { const x = c.floats(n), y = c.floats(n), z = c.floats(n); for (let i = 0; i < n; i++) out[i] = [x[i], y[i], z[i]]; return out; }
      case 16: {
        const rot = new Array(n);
        for (let i = 0; i < n; i++) { const id = c.u8(); if (id === 0) { rot[i] = []; for (let k = 0; k < 9; k++) rot[i].push(c.f32()); } else rot[i] = basicRotation(id); }
        const x = c.floats(n), y = c.floats(n), z = c.floats(n);
        for (let i = 0; i < n; i++) out[i] = { pos: [x[i], y[i], z[i]], rot: rot[i] };
        return out;
      }
      case 18: { const a = c.il(n); for (let i = 0; i < n; i++) out[i] = a[i]; return out; }
      case 21: for (let i = 0; i < n; i++) { const k = c.u32(), a = []; for (let j = 0; j < k; j++) { a.push([c.f32(), c.f32()]); c.f32(); } out[i] = a; } return out;
      case 22: for (let i = 0; i < n; i++) { const k = c.u32(), a = []; for (let j = 0; j < k; j++) { const t = c.f32(), rr = c.f32(), g = c.f32(), b = c.f32(); c.f32(); a.push([t, rr, g, b]); } out[i] = a; } return out;
      case 23: for (let i = 0; i < n; i++) out[i] = [c.f32(), c.f32()]; return out;
      default: return null;
    }
  }

  // ---------- XML ----------
  function parseXml(text) {
    const doc = new DOMParser().parseFromString(text, "text/xml");
    const inst = new Map();
    let ref = 0;
    const nums = (s) => (s || "").trim().split(/\s+/).filter(Boolean).map(Number);
    const walk = (el, parent) => {
      for (const it of el.children) {
        if (it.tagName !== "Item") continue;
        const o = { cls: it.getAttribute("class"), props: {}, parent, ref: ++ref };
        inst.set(o.ref, o);
        const pr = [...it.children].find((c) => c.tagName === "Properties");
        for (const p of pr ? pr.children : []) {
          const nm = p.getAttribute("name"), tag = p.tagName;
          const sub = (k) => { const e = [...p.children].find((c) => c.tagName === k); return e ? Number(e.textContent) : 0; };
          if (tag === "string" || tag === "ProtectedString") o.props[nm] = p.textContent;
          else if (tag === "bool") o.props[nm] = p.textContent.trim() === "true";
          else if (tag === "float" || tag === "double" || tag === "int" || tag === "token") o.props[nm] = Number(p.textContent);
          else if (tag === "Content") { const u = [...p.children].find((c) => c.tagName === "url"); o.props[nm] = u ? u.textContent : p.textContent; }
          else if (tag === "Vector2") o.props[nm] = [sub("X"), sub("Y")];
          else if (tag === "Vector3") o.props[nm] = [sub("X"), sub("Y"), sub("Z")];
          else if (tag === "CoordinateFrame") o.props[nm] = { pos: [sub("X"), sub("Y"), sub("Z")], rot: [...p.children].some((c) => c.tagName === "R00") ? ["R00", "R01", "R02", "R10", "R11", "R12", "R20", "R21", "R22"].map(sub) : null };
          else if (tag === "NumberRange") { const v = nums(p.textContent); o.props[nm] = [v[0], v[1]]; }
          else if (tag === "NumberSequence") { const v = nums(p.textContent), a = []; for (let i = 0; i + 2 < v.length + 1; i += 3) if (v[i + 1] != null) a.push([v[i], v[i + 1]]); o.props[nm] = a; }
          else if (tag === "ColorSequence") { const v = nums(p.textContent), a = []; for (let i = 0; i + 3 < v.length + 1; i += 5) if (v[i + 3] != null) a.push([v[i], v[i + 1], v[i + 2], v[i + 3]]); o.props[nm] = a; }
        }
        walk(it, o.ref);
      }
    };
    walk(doc.documentElement, null);
    return inst;
  }

  function parse(u8) {
    const head = String.fromCharCode.apply(null, u8.subarray(0, 8));
    if (head === "<roblox!") return parseBinary(u8);
    return parseXml(new TextDecoder().decode(u8));
  }

  // ---------- extraction des émetteurs ----------
  const DIRS = [[0, 1, 0], [0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1]]; // Top, Bottom, Left, Right, Back, Front
  function emitters(u8) {
    const inst = parse(u8);
    const find = (cls) => [...inst.values()].filter((o) => o.cls === cls);
    const acc = find("Accessory")[0] || null;
    const handle = [...inst.values()].find((o) => o.cls === "Part" && o.props.Name === "Handle") || [...inst.values()].find((o) => o.props.Name === "Handle");
    // point d'attache de l'accessoire : l'Attachment du Handle qui porte le nom d'un point du corps
    let anchorName = null, anchorPos = [0, 0, 0];
    const atts = find("Attachment");
    for (const a of atts) if (/Attachment$/.test(a.props.Name || "") && handle && a.parent === handle.ref) { anchorName = a.props.Name; anchorPos = (a.props.CFrame && a.props.CFrame.pos) || anchorPos; break; }
    if (!anchorName && acc && acc.props.AttachmentPoint) anchorPos = acc.props.AttachmentPoint.pos;
    const out = [];
    for (const e of find("ParticleEmitter")) {
      const p = e.props;
      if (p.Enabled === false) continue;
      const par = inst.get(e.parent);
      let pos = [0, 0, 0];
      if (par && par.cls === "Attachment" && par.props.CFrame) pos = par.props.CFrame.pos;
      const dirId = typeof p.EmissionDirection === "number" ? p.EmissionDirection : 0;
      out.push({
        name: p.Name || "", pos, anchorName, anchorPos,
        dir: DIRS[dirId] || DIRS[0],
        rate: p.Rate != null ? p.Rate : 20,
        life: p.Lifetime || [1, 2], speed: p.Speed || [0, 0], spread: p.SpreadAngle || [0, 0],
        accel: p.Acceleration || [0, 0, 0], drag: p.Drag || 0,
        rot: p.Rotation || [0, 0], rotSpeed: p.RotSpeed || [0, 0],
        size: p.Size && p.Size.length ? p.Size : [[0, 1], [1, 1]],
        trans: p.Transparency && p.Transparency.length ? p.Transparency : [[0, 0], [1, 1]],
        color: p.Color && p.Color.length ? p.Color : [[0, 1, 1, 1], [1, 1, 1, 1]],
        light: p.LightEmission || 0, texture: p.Texture || "", timeScale: p.TimeScale != null ? p.TimeScale : 1,
        lockedToPart: !!p.LockedToPart, shape: p.Shape || 0,
      });
    }
    return out;
  }

  root.RSRBX = { parse, emitters, lz4 };
  if (typeof module !== "undefined") module.exports = root.RSRBX;
})(typeof window !== "undefined" ? window : globalThis);
