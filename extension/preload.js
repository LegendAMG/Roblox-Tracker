// Pages instantanées : quand la souris reste sur un lien de Roblox (≈ 0,2 s), Chrome prépare la page en arrière-plan (« prérendu »).
// En cliquant, elle s'affiche tout de suite. Rien n'est envoyé ailleurs : ce sont les pages de Roblox, chargées comme d'habitude.
// Réglage « preload ». Chrome le fait seulement si « Précharger les pages » est actif dans ses réglages.
(() => {
  "use strict";
  if (window.__rsPreload || document.prerendering) return;
  window.__rsPreload = true;
  const NO = ["/logout*", "/*/logout*", "/login*", "/Login*", "/NewLogin*", "/newlogin*", "/RequestAuth*", "/download*", "/game/*", "/my/account*", "/account/*", "/sign*", "/reward*", "/*/request-error*", "/request-error*"];
  // les profils s'ouvrent sans recharger la page (profils rapides) : inutile de les préparer
  const PROFILES = ["/users/*/profile*", "/*/users/*/profile*"];
  const rules = (skip) => ({
    prerender: [{
      where: { and: [{ href_matches: "/*" }, { not: { href_matches: skip ? NO.concat(PROFILES) : NO } }, { not: { selector_matches: "[target=_blank],[rel~=nofollow],[download]" } }] },
      eagerness: "moderate",
    }],
  });
  let tag = null, tagSkip = null;
  function set(on, skip) {
    if (tag && (!on || tagSkip !== skip)) { tag.remove(); tag = null; }
    if (!on || tag || !HTMLScriptElement.supports || !HTMLScriptElement.supports("speculationrules")) return;
    tag = document.createElement("script");
    tag.type = "speculationrules";
    tag.id = "rsuivi-preload";
    tagSkip = skip;
    tag.textContent = JSON.stringify(rules(skip));
    RS.hang(tag);
  }
  const apply = (o) => set(!(o && o.preload === false), !(o && (o.spaProfile === false || o.ownProfile === false)));
  try {
    chrome.storage.local.get("opts").then((r) => apply(r.opts), () => apply(null));
    chrome.storage.onChanged.addListener((ch) => { if (ch.opts) apply(ch.opts.newValue); });
  } catch (e) { apply(null); }
})();
