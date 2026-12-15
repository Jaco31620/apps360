/*
 * Rechargement automatique après une mise à jour du site.
 * Un onglet resté ouvert longtemps réclame les fichiers de son ancienne
 * version, que Vercel ne garde pas indéfiniment : 404, puis plantage. Ce script
 * est placé dans le <head> (app/layout.jsx) pour agir même si le reste de la
 * page ne se charge pas. Un seul rechargement par minute (pas de boucle) ; au-delà,
 * ou si le navigateur refuse sessionStorage, la page d'erreur s'affiche :
 * components/ErreurPage.jsx, ou panne() ci-dessous (même texte) quand la page
 * n'a pas fini de charger — Next resterait sinon muet 2 minutes, écran vide.
 * En texte : il ne doit dépendre d'aucun fichier à charger.
 */
export const RECHARGE_AUTO = `(function(){
var K="apps360_recharge";
function go(){
  if(window.__recharge)return;
  if(navigator.onLine===false)return panne();
  try{
    if(Date.now()-Number(sessionStorage.getItem(K)||0)<60000)return panne();
    sessionStorage.setItem(K,String(Date.now()));
  }catch(e){return panne()}
  window.__recharge=true;
  location.reload();
}
function panne(){
  if(document.readyState==="complete"||document.getElementById("apps360-panne"))return;
  var d=document.createElement("div"),b="font:inherit;font-weight:700;border-radius:12px;padding:12px 22px;cursor:pointer;text-decoration:none;border:2px solid #14306B;";
  d.id="apps360-panne";d.setAttribute("role","alert");
  d.style.cssText="position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;background:#f9fafb;color:#1f2937;font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center";
  d.innerHTML='<div style="max-width:440px"><h1 style="font-size:24px;font-weight:800;margin:0 0 10px;color:#14306B">Un problème est survenu</h1><p style="margin:0 0 24px">La page n’a pas pu s’afficher correctement. La recharger suffit le plus souvent.</p><div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap"><button type="button" onclick="location.reload()" style="'+b+'background:#14306B;color:#fff">Recharger</button><a href="/" style="'+b+'background:#fff;color:#14306B">Accueil</a></div></div>';
  document.documentElement.appendChild(d);
}
function chunk(e){return !!e&&(e.name==="ChunkLoadError"||/Loading (CSS )?chunk .+ failed/i.test(e.message||""))}
addEventListener("error",function(e){
  var t=e.target;
  if(t&&t!==window){
    var u=t.tagName==="SCRIPT"?t.src:t.tagName==="LINK"&&t.rel==="stylesheet"?t.href:"";
    if(u&&u.indexOf(location.origin+"/_next/static/")===0)go();
  }else if(chunk(e.error))go();
},true);
addEventListener("load",function(){ /* feuille de style manquante : absente ou vide selon le navigateur */
  var l=document.querySelectorAll('link[rel="stylesheet"][href*="/_next/static/"]');
  for(var i=0;i<l.length;i++){var n=0;try{n=l[i].sheet.cssRules.length}catch(e){}if(!n)return go()}
});
addEventListener("unhandledrejection",function(e){if(chunk(e.reason))go()});
})();`;
