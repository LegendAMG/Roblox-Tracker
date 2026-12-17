// Page Transactions : bilan Robux (entrées, sorties, où c'est passé, solde au fil du temps).
// Lecture seule des relevés que Roblox donne à ton compte ; rien n'est envoyé ailleurs.
(() => {
  "use strict";
  const onPage = () => /^(\/[a-z]{2}(-[a-z]{2})?)?\/transactions/i.test(location.pathname);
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
  const svg = (tag, attrs) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const num = (v) => v.toLocaleString(RS.locale());
  const signed = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v));
  const date = (ms, hour, year) => new Date(ms).toLocaleDateString(RS.locale(), { day: "numeric", month: "short", year: year ? "numeric" : undefined }) + (hour ? " " + new Date(ms).toLocaleTimeString(RS.locale(), { hour: "2-digit", minute: "2-digit" }) : "");

  // total du bilan → [libellé, type de transaction pour la courbe]
  const KINDS = {
    salesTotal: ["Ventes d'objets", "Sale"],
    purchasesTotal: ["Achats", "Purchase"],
    groupPayoutsTotal: ["Versements de communautés", "GroupPayout"],
    currencyPurchasesTotal: ["Robux achetés", "CurrencyPurchase"],
    premiumStipendsTotal: ["Allocation Premium", "PremiumStipend"],
    publishingAdvanceRebatesTotal: ["Remises de publication", "PublishingAdvanceRebates"],
    incomingRobuxTransferTotal: ["Transferts reçus", "CurrencyTransfer"],
    outgoingRobuxTransferTotal: ["Transferts envoyés", "CurrencyTransfer"],
    affiliateSalesTotal: ["Ventes affiliées", "AffiliateSale"],
    affiliatePayoutTotal: ["Commissions d'affiliation", "AffiliatePayout"],
    developerExchangeTotal: ["DevEx", "DevEx"],
    premiumPayoutsTotal: ["Gains Premium", "EngagementPayout"],
    groupPremiumPayoutsTotal: ["Gains Premium de communautés", "GroupEngagementPayout"],
    tradeSystemEarningsTotal: ["Échanges reçus", "TradeRobux"],
    tradeSystemCostsTotal: ["Échanges payés", "TradeRobux"],
    adSpendTotal: ["Publicité", "AdSpend"],
    adRewardsTotal: ["Récompenses publicitaires", "AdRewards"],
    adsRevsharePayoutsTotal: ["Revenus publicitaires", "AdsRevsharePayout"],
    groupAdsRevsharePayoutsTotal: ["Revenus publicitaires de communautés", "GroupAdsRevsharePayout"],
    subscriptionsRevshareTotal: ["Abonnements", "SubscriptionsRevsharePayout"],
    groupSubscriptionsRevshareTotal: ["Abonnements de communautés", "GroupSubscriptionsRevsharePayout"],
    subscriptionsRevshareOutgoingTotal: ["Abonnements repris", "SubscriptionsRevshareClawback"],
    groupSubscriptionsRevshareOutgoingTotal: ["Abonnements de communautés repris", "GroupSubscriptionsRevshareClawback"],
    subscriptionReferralPayoutsTotal: ["Parrainages d'abonnement", "SubscriptionReferralPayout"],
    licensingPaymentTotal: ["Licences", "LicensingPayment"],
    licensingPaymentClawbackOutgoingTotal: ["Licences reprises", "LicensingPaymentClawback"],
    robloxSelectIncomingTotal: ["Roblox Select reçu", "RobloxSelectTransfer"],
    robloxSelectOutgoingTotal: ["Roblox Select envoyé", "RobloxSelectTransfer"],
    privateServerEngagementPayoutsTotal: ["Gains de serveurs privés", "PrivateServerEngagementPayout"],
    creatorRewardsPayoutsTotal: ["Récompenses créateur", "CreatorRewardsPayout"],
    individualToGroupTotal: ["Dons à une communauté", "IndividualToGroup"],
    csAdjustmentTotal: ["Ajustements Roblox", "CsAdjustment"],
  };
  const TOTALS = ["incomingRobuxTotal", "outgoingRobuxTotal", "pendingRobuxTotal"];
  const FRAMES = [["Day", "24 h", 1], ["Week", "7 jours", 7], ["Month", "30 jours", 30], ["Year", "1 an", 365], ["All", "Tout", 0]];
  // « Tout » : le résumé de Roblox s'arrête à 1 an, on additionne donc tes transactions une par une
  const COMMON = ["Sale", "Purchase", "CurrencyPurchase", "PremiumStipend", "GroupPayout", "CurrencyTransfer", "PublishingAdvanceRebates", "TradeRobux", "EngagementPayout", "AffiliateSale", "DevEx", "AdSpend", "IndividualToGroup"];
  const BOTH_WAYS = { CurrencyTransfer: ["Transferts reçus", "Transferts envoyés"], TradeRobux: ["Échanges reçus", "Échanges payés"], RobloxSelectTransfer: ["Roblox Select reçu", "Roblox Select envoyé"] };
  const DAY = 86400000;

  const CSS = `
    :host{all:initial;display:block;margin:0 0 24px;width:100%;--in:#199e70;--out:#d95926;--line:#3987e5}
    *{box-sizing:border-box}
    .card{background:var(--rs-bg,#1c1e20);color:var(--rs-fg,#f2f4f5);border:1px solid var(--rs-bd,#3a3d40);border-radius:12px;font:13px/1.4 "Builder Sans",Arial,sans-serif;padding:16px}
    .hd{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.hd b{font-size:17px;flex:1}
    button{all:unset;cursor:pointer;padding:4px 12px;border-radius:14px;background:var(--rs-hv2,#393b3d);font:600 12px "Builder Sans",Arial,sans-serif}
    button:hover{filter:brightness(1.2)}button:focus-visible{outline:2px solid #8fb0ff}button.on{background:var(--rs-fg,#f2f4f5);color:var(--rs-bg,#1c1e20)}
    .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:14px 0}
    .tile{padding:10px 12px;border-radius:10px;background:var(--rs-hv,#2f3133)}.tile span{display:block;color:var(--rs-mut,#9a9c9e);font-size:12px}.tile b{font-size:21px}
    h3{margin:18px 0 8px;font-size:14px}.mut{color:var(--rs-mut,#9a9c9e);font-size:12px}
    .bar{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;margin:8px 0}
    .bar .val{font-variant-numeric:tabular-nums}.bar .track{grid-column:1 / -1;height:6px}
    .bar i{display:block;height:6px;min-width:3px;border-radius:0 4px 4px 0}
    .legend{display:flex;gap:14px;margin-top:8px}.legend i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px}
    .plot{position:relative}.plot svg{display:block;width:100%;height:200px;overflow:visible}
    .tip{position:absolute;top:0;pointer-events:none;background:#111214;color:#fff;border-radius:8px;padding:4px 9px;font-size:12px;white-space:nowrap;display:none;transform:translateX(-50%)}
    .axis{display:flex;justify-content:space-between}
  `;

  let host = null, root = null, frame = "Month", turn = 0;
  // bilans et transactions déjà reçus, gardés sur ce PC : affichés tout de suite, complétés seulement avec le nouveau
  let balance = null, cache = null, tops = {};
  const FRESH = 10 * 60000;
  const keyOf = (userId) => "robux:" + userId;
  async function openCache(userId) {
    let kept = null;
    try { kept = (await chrome.storage.local.get(keyOf(userId)))[keyOf(userId)]; } catch (e) {}
    tops = {};
    return Object.assign({ sum: {}, hist: {} }, kept, { userId });
  }
  const save = () => { try { chrome.storage.local.set({ [keyOf(cache.userId)]: cache }); } catch (e) {} };
  const alive = (mine) => mine === turn && host && host.isConnected;

  const getJSON = async (url) => {
    const r = await fetch(url, { credentials: "include" });
    if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { status: r.status });
    return r.json();
  };

  // « vieux » par rapport au début de la lecture : une longue lecture ne recommence pas toutes les 10 minutes
  let since = 0;
  const stale = (h) => !h || h.at < since;
  // une page de transactions d'un type ; renvoie false si Roblox demande d'attendre
  async function step(userId, type) {
    const mem = cache, old = mem.hist[type];
    // d'abord le nouveau depuis la dernière fois (30 jours relus : les ventes en attente finissent par arriver)
    const top = stale(old) ? tops[type] || (tops[type] = { rows: [], cursor: "", newest: 0, until: old && !old.failed && old.newest ? old.newest - 30 * DAY : 0 }) : null;
    const cursor = top ? top.cursor : old.cursor;
    let d;
    try {
      d = await getJSON("https://economy.roblox.com/v2/users/" + userId + "/transactions?limit=100&transactionType=" + type + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    } catch (e) {
      if (!e.status || e.status === 429) return false;
      delete tops[type];
      if (!top && e.status === 400) delete mem.hist[type]; // repère périmé : ce relevé sera relu
      else mem.hist[type] = { rows: [], done: true, failed: true, at: Date.now() };
      return true;
    }
    const data = d.data || [];
    const rows = data.filter((x) => !x.isPending && x.currency).map((x) => [Date.parse(x.created), x.currency.amount]);
    const last = data.length ? Date.parse(data[data.length - 1].created) : 0;
    const next = (data.length && d.nextPageCursor) || "";
    if (!top) { // plus loin dans le passé
      old.rows.push(...rows);
      old.cursor = next; old.done = !next;
      if (last) old.oldest = last;
      return true;
    }
    if (!top.newest && data.length) top.newest = Date.parse(data[0].created);
    top.rows.push(...rows);
    const joins = top.until && (old.done || old.oldest <= top.until);
    if (joins && next && last > top.until) { top.cursor = next; return true; }
    if (joins && last && last <= top.until) {
      old.rows = top.rows.filter((r) => r[0] > top.until).concat(old.rows.filter((r) => r[0] <= top.until));
      old.at = Date.now(); old.newest = top.newest;
    } else mem.hist[type] = { rows: top.rows, cursor: next, done: !next, oldest: last, newest: top.newest, at: Date.now() };
    delete tops[type];
    return true;
  }
  const horizon = (types) => Math.max(0, ...types.map((k) => (cache.hist[k].done ? 0 : cache.hist[k].oldest)));
  // le prochain relevé à demander : le nouveau d'abord, puis le type qui remonte le moins loin
  const wanted = (types, from) => types.find((k) => stale(cache.hist[k])) ||
    types.filter((k) => !cache.hist[k].done && cache.hist[k].oldest > from).sort((a, b) => cache.hist[b].oldest - cache.hist[a].oldest)[0];
  async function loadHistory(mine, userId, types, from) {
    let calls = 0, refused = 0;
    while (alive(mine) && calls < (from ? 60 : 3000)) {
      const next = wanted(types, from);
      if (!next) break;
      if (document.hidden) { await wait(2000); continue; }
      if (await step(userId, next)) {
        calls++; refused = 0;
        if (!alive(mine)) return;
        save();
        draw(types, from, true);
        await wait(2500); // doucement : Roblox limite vite ces relevés
      } else {
        if (++refused > 20) break;
        note(t("Roblox demande d'attendre, la lecture continue toute seule…"));
        await wait(Math.min(60000, 15000 * refused));
      }
    }
    if (alive(mine)) draw(types, from, false);
  }

  const say = (cls, text) => { const n = root && root.querySelector(cls); if (n) n.textContent = text; };
  const note = (text) => say(".state", text);
  const inSummaries = () => new Set(Object.values(cache.sum).flatMap((x) => Object.keys(x.d).filter((k) => x.d[k] && KINDS[k]).map((k) => KINDS[k][1])));
  function draw(types, from, loading) {
    if (!root) return;
    const known = types.filter((k) => cache.hist[k]);
    const ok = known.filter((k) => !cache.hist[k].failed);
    if (!from) figures(fromHistory(ok));
    const count = ok.reduce((n, k) => n + cache.hist[k].rows.length, 0);
    if (balance === null || known.length < types.length) {
      note(!loading ? t("Roblox n'a pas donné assez de relevés pour la courbe. Réessaie dans une minute.") : from ? t("Chargement de la courbe…") : t("Lecture de ton historique : ") + num(count) + " transactions");
      return;
    }
    let start = Math.max(from, horizon(ok));
    const end = Date.now();
    const moves = [];
    for (const k of ok) for (const m of cache.hist[k].rows) if (m[0] > start) moves.push(m);
    moves.sort((a, b) => b[0] - a[0]);
    if (!start) start = moves.length ? moves[moves.length - 1][0] - 1 : end - DAY;
    // on remonte depuis le solde actuel
    const pts = [[end, balance]];
    let v = balance;
    for (const [when, amount] of moves) { pts.push([when, v]); v -= amount; pts.push([when, v]); }
    pts.push([start, v]);
    pts.reverse();
    paint(thin(pts));
    const old = end - start > 300 * DAY;
    const behind = types.some((k) => stale(cache.hist[k]));
    const lost = inSummaries();
    note([
      loading && !from ? t("Lecture de ton historique : ") + num(count) + " transactions, " + t("remonté jusqu'au ") + date(start, false, old) + ". " + t("Si tu quittes la page, la lecture reprendra là.") : "",
      loading && from && (behind || wanted(types, from)) ? t("Mise à jour de la courbe…") : "",
      !loading && from && start > from + 3600000 ? t("Courbe disponible depuis le ") + date(start, false, old) + "." : "",
      !loading && !from && wanted(types, from) ? t("Roblox demande d'attendre. Reviens plus tard pour lire le reste.") : "",
      types.some((k) => cache.hist[k].failed && lost.has(k)) ? t("Certains mouvements ne sont pas comptés dans la courbe.") : "",
    ].filter(Boolean).join(" "));
  }
  // des milliers de mouvements : on garde les hauts et les bas de chaque tranche
  function thin(pts) {
    if (pts.length <= 1500) return pts;
    const start = pts[0][0], size = (pts[pts.length - 1][0] - start) / 500 || 1, out = [];
    for (let i = 0, j = 0; i < pts.length; i = j) {
      const slot = Math.floor((pts[i][0] - start) / size);
      let low = pts[i], high = pts[i];
      for (j = i; j < pts.length && Math.floor((pts[j][0] - start) / size) === slot; j++) { if (pts[j][1] < low[1]) low = pts[j]; if (pts[j][1] > high[1]) high = pts[j]; }
      out.push(...[...new Set([pts[i], low, high, pts[j - 1]])].sort((a, b) => a[0] - b[0]));
    }
    return out;
  }
  function paint(pts) {
    const box = root && root.querySelector(".curve");
    if (!box) return;
    const start = pts[0][0], end = pts[pts.length - 1][0];
    const W = Math.max(320, box.clientWidth || 900), H = 200;
    const max = Math.max(1, ...pts.map((p) => p[1])), min = Math.min(0, ...pts.map((p) => p[1]));
    const x = (ts) => ((ts - start) / Math.max(1, end - start)) * W;
    const y = (n) => H - 4 - ((n - min) / (max - min)) * (H - 16);
    const line = pts.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join("");
    const s = svg("svg", { viewBox: "0 0 " + W + " " + H, preserveAspectRatio: "none", role: "img", "aria-label": t("Solde au fil du temps") });
    for (const n of [max, (max + min) / 2, min]) s.append(svg("line", { x1: 0, x2: W, y1: y(n), y2: y(n), stroke: "currentColor", "stroke-opacity": 0.12 }));
    s.append(svg("path", { d: line + "L" + W + " " + y(min) + "L0 " + y(min) + "Z", fill: "var(--line)", "fill-opacity": 0.16 }));
    s.append(svg("path", { d: line, fill: "none", stroke: "var(--line)", "stroke-width": 2, "vector-effect": "non-scaling-stroke", "stroke-linejoin": "round" }));
    const cross = svg("line", { y1: 0, y2: H, stroke: "currentColor", "stroke-opacity": 0.5, "vector-effect": "non-scaling-stroke", visibility: "hidden" });
    s.append(cross);
    const tip = el("div", { class: "tip" });
    s.addEventListener("pointermove", (e) => {
      const r = s.getBoundingClientRect(), ts = start + ((e.clientX - r.left) / r.width) * (end - start);
      let value = pts[0][1];
      for (const p of pts) { if (p[0] > ts) break; value = p[1]; }
      cross.setAttribute("x1", x(ts)); cross.setAttribute("x2", x(ts)); cross.setAttribute("visibility", "visible");
      tip.textContent = date(ts, true, end - start > 300 * DAY) + " · " + num(value) + " Robux";
      tip.style.display = "block";
      tip.style.left = Math.max(80, Math.min(r.width - 80, e.clientX - r.left)) + "px";
    });
    s.addEventListener("pointerleave", () => { tip.style.display = "none"; cross.setAttribute("visibility", "hidden"); });
    box.replaceChildren(el("div", { class: "mut" }, t("Plus haut : ") + num(max) + " Robux"), el("div", { class: "plot" }, s, tip), el("div", { class: "axis mut" }, el("span", {}, date(start, end - start < 3 * DAY, end - start > 300 * DAY)), el("span", {}, t("maintenant"))));
  }

  // les chiffres à afficher, d'après le résumé de Roblox…
  function fromSummary(d) {
    return {
      incoming: d.incomingRobuxTotal || 0, outgoing: Math.abs(d.outgoingRobuxTotal || 0), pending: d.pendingRobuxTotal || 0,
      rows: Object.keys(d).filter((k) => !TOTALS.includes(k) && d[k]).map((k) => ({ v: d[k], label: KINDS[k] ? t(KINDS[k][0]) : t("Autre") })),
    };
  }
  // … ou, pour « Tout », en additionnant les transactions lues
  function fromHistory(types) {
    let incoming = 0, outgoing = 0;
    const rows = [];
    for (const type of types) {
      let plus = 0, minus = 0;
      for (const [, amount] of cache.hist[type].rows) amount > 0 ? (plus += amount) : (minus -= amount);
      incoming += plus; outgoing += minus;
      const name = (Object.values(KINDS).find((x) => x[1] === type) || ["Autre"])[0];
      if (BOTH_WAYS[type]) rows.push({ v: plus, label: t(BOTH_WAYS[type][0]) }, { v: -minus, label: t(BOTH_WAYS[type][1]) });
      else rows.push({ v: plus - minus, label: t(name) });
    }
    const year = cache.sum.Year || cache.sum.Month || cache.sum.Week || cache.sum.Day;
    return { incoming, outgoing, pending: year ? year.d.pendingRobuxTotal || 0 : null, rows: rows.filter((r) => r.v) };
  }
  function figures(view) {
    const box = root && root.querySelector(".figures");
    if (!box) return;
    const rows = view.rows.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    const top = Math.max(1, ...rows.map((r) => Math.abs(r.v)));
    const tile = (label, value, cls) => el("div", { class: "tile" }, el("span", {}, label), el("b", { class: cls }, value));
    box.replaceChildren(
      el("div", { class: "tiles" }, tile(t("Solde"), balance === null ? "…" : num(balance), "bal"), tile(t("Entrées"), num(view.incoming)), tile(t("Sorties"), num(view.outgoing)), tile(t("Différence"), signed(view.incoming - view.outgoing)), view.pending === null ? "" : tile(t("En attente"), num(view.pending))),
      el("h3", {}, t("Où c'est passé")),
      rows.length ? el("div", {}, rows.map((r) => el("div", { class: "bar" }, el("span", {}, r.label), el("span", { class: "val" }, signed(r.v)),
        el("div", { class: "track" }, el("i", { style: "width:" + ((Math.abs(r.v) / top) * 100).toFixed(2) + "%;background:var(--" + (r.v > 0 ? "in" : "out") + ")" })))))
        : el("div", { class: "mut" }, t("Aucun mouvement sur cette période.")),
      rows.length ? el("div", { class: "legend mut" }, el("span", {}, el("i", { style: "background:var(--in)" }), t("Entrées")), el("span", {}, el("i", { style: "background:var(--out)" }), t("Sorties"))) : "");
  }

  function layout() {
    const head = el("div", { class: "hd" }, el("b", {}, t("Bilan Robux")), FRAMES.map(([k, label]) => el("button", { type: "button", class: k === frame ? "on" : "", onclick: () => { frame = cache.frame = k; save(); show(); } }, t(label))));
    root.querySelector(".card").replaceChildren(head, el("div", { class: "mut when" }), el("div", { class: "figures" }),
      el("h3", {}, t("Solde au fil du temps")), el("div", { class: "curve" }), el("div", { class: "mut state" }));
  }

  // Roblox n'accorde que quelques bilans par minute : on réessaie tout seul
  async function summary(mine, userId) {
    for (const pause of [15, 30, 60, 60, 60, 0]) {
      try { return await getJSON("https://economy.roblox.com/v2/users/" + userId + "/transaction-totals?timeFrame=" + frame + "&transactionType=summary"); }
      catch (e) {
        if (!pause || (e.status && e.status !== 429)) break;
        for (let left = pause; left > 0 && alive(mine); left--) { say(".when", t("Roblox limite les demandes, nouvel essai dans ") + left + " s"); await wait(1000); }
        while (document.hidden && alive(mine)) await wait(1000);
        if (!alive(mine)) return null;
      }
    }
    if (alive(mine)) say(".when", t("Roblox n'a pas donné le bilan. Réessaie dans une minute."));
    return null;
  }

  async function show() {
    const mine = ++turn, userId = myId();
    if (!host || !userId) return;
    if (!cache || cache.userId !== userId) { cache = await openCache(userId); frame = cache.frame || frame; }
    if (mine !== turn) return;
    const days = FRAMES.find((f) => f[0] === frame)[2];
    balance = typeof cache.balance === "number" ? cache.balance : null;
    since = Date.now() - FRESH;
    layout();
    const money = getJSON("https://economy.roblox.com/v1/users/" + userId + "/currency").then((m) => {
      balance = cache.balance = m.robux;
      say(".bal", num(balance));
      save();
    }, () => {});
    let types, from = 0;
    if (!days) {
      types = [...new Set([...COMMON, ...inSummaries()])];
      draw(types, 0, true);
    } else {
      let entry = cache.sum[frame];
      if (entry) figures(fromSummary(entry.d)); else say(".when", t("Chargement…"));
      if (!entry || Date.now() - entry.at > FRESH) {
        const d = await summary(mine, userId);
        if (mine !== turn) return;
        if (d) { entry = cache.sum[frame] = { at: Date.now(), d }; save(); figures(fromSummary(d)); }
        else if (!entry) return;
      }
      say(".when", (Date.now() - entry.at < FRESH ? t("Mis à jour à ") : t("Chiffres du ") + date(entry.at) + " ") + new Date(entry.at).toLocaleTimeString(RS.locale(), { hour: "2-digit", minute: "2-digit" }));
      types = [...new Set(Object.keys(entry.d).filter((k) => !TOTALS.includes(k) && entry.d[k] && KINDS[k]).map((k) => KINDS[k][1]))]; // reçus et envoyés : même relevé
      from = Date.now() - days * DAY;
      draw(types, from, true);
    }
    await money;
    if (mine !== turn) return;
    loadHistory(mine, userId, types, from);
  }

  let on = true;
  function ensure() {
    const anchor = onPage() && on && myId() ? document.getElementById("transactions-web-app") : null;
    if (!anchor) { if (host && (!onPage() || !on)) { host.remove(); host = null; turn++; } return; }
    if (host && host.isConnected) return;
    host = el("div", { id: "rsuivi-robux", class: "rs-themed" });
    root = host.attachShadow({ mode: "open" });
    root.append(el("style", {}, CSS), el("div", { class: "card" }));
    anchor.before(host);
    if (RS.retheme) RS.retheme();
    show();
  }
  const apply = (opts) => { on = !opts || opts.robuxStats !== false; };
  try {
    chrome.storage.local.get("opts").then((r) => { apply(r.opts); setInterval(() => { try { ensure(); } catch (e) { console.warn("[Roblox Suivi] bilan", e); } }, 1000); }, () => {});
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) apply(ch.opts.newValue); });
  } catch (e) { /* extension rechargée */ }
})();
