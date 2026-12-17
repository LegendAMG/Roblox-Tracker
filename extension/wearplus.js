// Éditeur d'avatar : un clic sur un chapeau, un cheveu ou un accessoire l'AJOUTE à ce que tu portes déjà.
// L'éditeur de Roblox remplace l'objet du même type (un seul cheveu) alors que son serveur en accepte plusieurs.
// Seul ce cas est détourné (objet pas encore porté, du même type qu'un objet déjà porté) ; tout le reste se passe comme d'habitude.
// Rien n'est envoyé ailleurs qu'à Roblox, et seulement quand tu cliques.
(() => {
  "use strict";
  if (window.__rsWearPlus || !/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?my\/avatar/i.test(location.pathname)) return;
  window.__rsWearPlus = true;
  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(Object.assign({ lang: RS.lang() }, m), (r) => res(r || { ok: false, error: (chrome.runtime.lastError || {}).message })); }
    catch (e) { res({ ok: false, error: e.message }); }
  });
  const MULTI = new Set([8, 41, 42, 43, 44, 45, 46, 47]); // chapeaux et accessoires
  let opts = {}, worn = null, busy = false, toast = null, toastT = 0, scanT = 0, stateT = 0;
  const types = new Map();
  const asked = new Set();
  const on = () => opts.wearPlus !== false;

  function say(text, err) {
    if (!toast || !toast.isConnected) {
      toast = document.createElement("div");
      toast.id = "rsuivi-wearplus";
      toast.style.cssText = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483000";
      const root = toast.attachShadow({ mode: "open" });
      const st = document.createElement("style");
      st.textContent = ".m{font:600 13px/1.3 Arial,sans-serif;color:#fff;background:#1c1e22;border:1px solid #3a3d40;border-radius:10px;padding:9px 14px;max-width:340px;box-shadow:0 4px 16px rgba(0,0,0,.55)}.m.err{background:#5a1d1d;border-color:#a33}";
      const m = document.createElement("div"); m.className = "m";
      root.append(st, m);
      document.body.append(toast);
    }
    const m = toast.shadowRoot.querySelector(".m");
    m.className = "m" + (err ? " err" : "");
    m.textContent = text;
    toast.style.display = "";
    clearTimeout(toastT);
    if (err) toastT = setTimeout(() => { toast.style.display = "none"; }, 6000);
  }

  async function loadState() {
    const r = await send({ type: "wear:state" });
    if (r.ok) worn = new Map(r.worn);
  }
  const idOf = (a) => { const m = /\/catalog\/(\d+)/.exec(a.getAttribute("href") || ""); return m ? Number(m[1]) : 0; };
  async function scan() {
    const ids = [];
    for (const a of document.querySelectorAll('.item-card-container a[href*="/catalog/"]')) {
      const id = idOf(a);
      if (id && !types.has(id) && !asked.has(id)) { asked.add(id); ids.push(id); }
    }
    for (let i = 0; i < ids.length; i += 100) {
      const r = await send({ type: "wear:types", ids: ids.slice(i, i + 100) });
      if (r.ok) for (const [id, ty] of r.types) types.set(id, ty);
    }
  }
  const schedScan = () => { clearTimeout(scanT); scanT = setTimeout(() => { scan().catch(() => {}); }, 500); };

  function tileOf(target) {
    if (!target || !target.closest) return 0;
    const tile = target.closest(".item-card-container");
    if (!tile) return 0;
    const a = tile.querySelector('a[href*="/catalog/"]');
    return a ? idOf(a) : 0;
  }

  document.addEventListener("click", async (e) => {
    if (!on() || busy || e.button !== 0 || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    // le petit « ✕ » rouge de « Currently Wearing » et les objets déjà portés restent à Roblox
    const id = tileOf(e.target);
    if (!id || !worn || worn.has(id)) { stateT = setTimeout(() => loadState().catch(() => {}), 1500); return; }
    const ty = types.get(id);
    if (!MULTI.has(ty)) { stateT = setTimeout(() => loadState().catch(() => {}), 1500); return; }
    let same = 0;
    for (const t2 of worn.values()) if (t2 === ty) same++;
    if (!same) { stateT = setTimeout(() => loadState().catch(() => {}), 1500); return; }
    e.preventDefault();
    e.stopImmediatePropagation();
    busy = true;
    say(t("Ajout en cours…"));
    const r = await send({ type: "wear:add", id });
    if (!r.ok) { busy = false; say(t("Impossible d'ajouter : ") + (r.error || ""), true); loadState().catch(() => {}); return; }
    say(r.already ? t("Tu le portes déjà.") : t("Ajouté, la page se recharge…"));
    if (r.already) { busy = false; return; }
    setTimeout(() => location.reload(), 500);
  }, true);

  try {
    chrome.storage.local.get("opts").then((r) => { opts = r.opts || {}; }, () => {});
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) opts = ch.opts.newValue || {}; });
  } catch (e) { /* tant pis */ }
  loadState().catch(() => {});
  scan().catch(() => {});
  new MutationObserver(schedScan).observe(document.documentElement, { childList: true, subtree: true });
})();
