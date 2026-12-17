// Tourne dans la page elle-même : le seul endroit d'où l'on peut demander à Roblox de lancer « rejoindre ».
// C'est son propre lanceur : Roblox décide si la personne peut être rejointe.
// Nos pages s'affichent avant la fin du chargement de Roblox : si son lanceur n'est pas encore là, on l'attend (10 s au plus).
function rsuiviLaunch(name, args, failed, tries = 0) {
  const g = window.Roblox && window.Roblox.GameLauncher;
  if (g && g[name]) g[name](...args);
  else if (tries < 50) setTimeout(() => rsuiviLaunch(name, args, failed, tries + 1), 200);
  else window.postMessage({ rsuiviJoinFailed: failed }, location.origin);
}
window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== location.origin) return;
  // un serveur précis d'un lieu (liste des serveurs du panneau d'amis) : lanceur de Roblox, qui décide si c'est possible
  const srv = e.data && e.data.rsuiviServer;
  if (srv) {
    if (Number.isSafeInteger(srv.place) && srv.place > 0 && typeof srv.id === "string" && /^[0-9a-f-]{36}$/i.test(srv.id)) rsuiviLaunch("joinGameInstance", [srv.place, srv.id], srv.place);
    return;
  }
  const place = e.data && e.data.rsuiviPlay;
  if (Number.isSafeInteger(place) && place > 0) { rsuiviLaunch("joinMultiplayerGame", [place], place); return; }
  const chat = e.data && e.data.rsuiviChat;
  if (Number.isSafeInteger(chat) && chat > 0) {
    // même demande que le bouton « Discuter » de Roblox : ouvre la conversation, n'envoie rien
    if (window.jQuery) window.jQuery(document).triggerHandler("Roblox.Chat.StartChat", { userId: chat });
    else document.dispatchEvent(new CustomEvent("Roblox.Chat.StartChat", { detail: { userId: chat } }));
    return;
  }
  const uid = e.data && e.data.rsuiviJoin;
  if (!Number.isSafeInteger(uid) || uid <= 0) return;
  rsuiviLaunch("followPlayerIntoGame", [uid], uid);
});
