import { NextResponse } from "next/server";
import { perf360LegalPage } from "@/lib/perf360Legal";

/*
 * Domaine perf360.fr (et www) : page vitrine de la marque Perf360 (formation,
 * ateliers, conseil, accompagnement — marque de COMDEV), servie ici en HTML autonome.
 * Ressources de la page : public/brand/perf360/ ; formulaire de contact (sans adresse
 * affichée, contre le spam) → app/api/perf360/contact. Toute autre adresse
 * perf360.fr/… renvoie vers la page (sauf /mentions-legales : lib/perf360Legal.js) (les anciens liens vers les applis ne sont
 * plus redirigés vers apps360.fr, choix du 08/12/2026).
 *
 * Le domaine blackroll-codes.com est dédié à l'app multi-instances de codes.
 * - Racine "/" → page d'accueil interne (/accueil) via rewrite (l'URL reste "/").
 * - /admin → super-admin du dispositif (/ffbb-test/super) via rewrite.
 * - /manifest.json → manifeste non-installable (pas de proposition d'installer
 *   la PWA "apps360" quand on scanne un QR / ouvre le formulaire).
 * Les autres chemins passent normalement. Sur les autres domaines (apps360.fr…), rien n'est modifié.
 */
const PERF360_ASSETS = "/brand/perf360/";

function perf360Page() {
  const a = PERF360_ASSETS;
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Perf360 — formation, ateliers, conseil, accompagnement</title>
<meta name="description" content="Perf360 : formation, ateliers, conseil et accompagnement — santé, prévention et performance, en entreprise, en club ou à titre individuel. Une marque COMDEV.">
<meta name="theme-color" content="#14306B">
<link rel="icon" href="${a}perf360-favicon.svg" type="image/svg+xml">
<link rel="icon" href="${a}perf360-favicon-48.png" sizes="48x48" type="image/png">
<link rel="apple-touch-icon" href="${a}perf360-icone-carree-180.png">
<meta property="og:type" content="website">
<meta property="og:url" content="https://perf360.fr/">
<meta property="og:title" content="Perf360 — formation, ateliers, conseil, accompagnement">
<meta property="og:description" content="Santé, prévention et performance — en entreprise, en club ou à titre individuel.">
<meta property="og:image" content="https://perf360.fr${a}perf360-partage-1200x630.png?v=2">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<style>
@font-face{font-family:Outfit;src:url(${a}Outfit-VF.ttf) format("truetype");font-weight:100 900;font-display:swap}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:#F4F6FA;color:#3A3A40;font-family:Outfit,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{flex:1;display:flex;align-items:center;justify-content:center;padding:32px 20px}
.card{width:100%;max-width:640px;background:#fff;border:1px solid #DDE3EE;border-radius:24px;padding:56px 40px 48px;text-align:center}
.logo{display:block;width:100%;max-width:420px;height:auto;margin:0 auto}
.kick{margin:28px 0 0;font-size:18px;font-weight:600;letter-spacing:.04em;color:#2E8534}
p.lead{margin:14px auto 0;max-width:460px;font-size:18px;line-height:1.5;color:#14306B}
.cta{display:inline-block;margin-top:32px;background:#14306B;color:#fff;text-decoration:none;border:0;cursor:pointer;font:inherit;font-weight:700;font-size:16px;padding:14px 30px;border-radius:999px}
.cta:hover,.cta:focus-visible{background:#2E8534}
.cta[disabled]{opacity:.6;cursor:default}
form{margin-top:28px;text-align:left;border-top:1px solid #E8EEF8;padding-top:24px}
form h2{margin:0 0 16px;font-size:20px;font-weight:800;color:#14306B;text-align:center}
.f{margin:0 0 14px}
.f label,.f legend{display:block;font-size:14px;font-weight:600;color:#14306B;margin:0 0 6px;padding:0}
.f input,.f textarea{width:100%;font:inherit;font-size:16px;color:#3A3A40;border:1px solid #C9D3E6;border-radius:10px;padding:11px 12px;background:#fff}
.f input:focus,.f textarea:focus{outline:2px solid #4C6CAE;outline-offset:1px;border-color:#4C6CAE}
.f textarea{min-height:130px;resize:vertical}
.two{display:flex;gap:12px;flex-wrap:wrap}.two .f{flex:1 1 200px}
fieldset.f{border:0;padding:0}
.who{display:flex;gap:8px;flex-wrap:wrap}
.who label{display:inline-flex;align-items:center;gap:6px;margin:0;font-weight:500;color:#3A3A40;border:1px solid #C9D3E6;border-radius:999px;padding:8px 14px;cursor:pointer}
.who input{width:auto;margin:0;accent-color:#2E8534}
.opt{font-weight:400;color:#6B6B73}
.trap{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
.err{color:#B42318;font-size:14px;margin:4px 0 0;min-height:1em}
.note{font-size:13px;color:#6B6B73;margin:10px 0 0;text-align:center}
.send{text-align:center}
.again{font-size:15px;color:#4C6CAE;text-decoration:underline}
.ok{margin-top:28px;border-top:1px solid #E8EEF8;padding-top:24px;color:#14306B;font-size:17px}
footer{padding:20px;text-align:center;font-size:13px;color:#6B6B73}
@media (max-width:480px){.card{padding:40px 22px 36px}.kick,p.lead{font-size:16px}}
</style>
</head>
<body>
<main>
  <div class="card">
    <h1 style="margin:0"><img class="logo" src="${a}perf360-logo.png" alt="Perf360" width="1200" height="309"></h1>
    <p class="kick">Formation · Ateliers · Conseil · Accompagnement</p>
    <p class="lead">Santé, prévention et performance — en entreprise, en club ou à titre individuel.</p>
    <a class="cta" href="#contact" id="open">Nous contacter</a>
    <form id="contact" novalidate hidden>
      <h2>Nous contacter</h2>
      <div class="two">
        <div class="f"><label for="name">Nom <span class="opt">(facultatif)</span></label><input id="name" name="name" autocomplete="name" maxlength="80"></div>
        <div class="f"><label for="email">E-mail</label><input id="email" name="email" type="email" autocomplete="email" maxlength="200" required aria-describedby="email-err"><p class="err" id="email-err"></p></div>
      </div>
      <fieldset class="f"><legend>Votre message concerne</legend><div class="who">
        <label><input type="radio" name="topic" value="demande">Une demande (formation, atelier, accompagnement)</label>
        <label><input type="radio" name="topic" value="suite">Une question ou un retour après une formation</label>
        <label><input type="radio" name="topic" value="autre">Autre chose</label>
      </div></fieldset>
      <div class="two">
        <fieldset class="f"><legend>Vous êtes <span class="opt">(facultatif)</span></legend><div class="who">
          <label><input type="radio" name="who" value="entreprise">Une entreprise</label>
          <label><input type="radio" name="who" value="club">Un club</label>
          <label><input type="radio" name="who" value="particulier">Un particulier</label>
        </div></fieldset>
        <div class="f"><label for="phone">Téléphone <span class="opt">(facultatif)</span></label><input id="phone" name="phone" type="tel" autocomplete="tel" maxlength="30"></div>
      </div>
      <div class="f"><label for="message">Votre message</label><textarea id="message" name="message" maxlength="4000" required aria-describedby="message-err"></textarea><p class="err" id="message-err"></p></div>
      <div class="trap" aria-hidden="true"><label for="web">Ne pas remplir</label><input id="web" name="web" tabindex="-1" autocomplete="off"></div>
      <div class="send"><button class="cta" type="submit" id="go" style="margin-top:4px">Envoyer</button><p class="err" id="form-err" role="alert"></p>
      <p class="note">Vos coordonnées servent uniquement à vous répondre. Elles ne sont ni conservées sur ce site ni transmises à des tiers.</p></div>
    </form>
    <div class="ok" id="done" hidden><p role="status" style="margin:0">Merci, votre message est bien parti. Nous revenons vers vous dès que possible.</p><p style="margin:14px 0 0"><a href="#contact" id="again" class="again">Écrire un autre message</a></p></div>
  </div>
</main>
<footer>Perf360 est une marque de COMDEV · <a href="/mentions-legales" style="color:inherit">Mentions légales</a></footer>
<script>
(function(){
  var t0=Date.now(),f=document.getElementById("contact"),open=document.getElementById("open"),go=document.getElementById("go");
  function show(e){if(e)e.preventDefault();open.hidden=true;f.hidden=false;document.getElementById("email").focus();}
  open.addEventListener("click",show);
  var hints={demande:"Quel besoin, pour qui, combien de personnes, quelles dates envisagées ?",suite:"Quelle formation, à quelle date ? Votre question ou votre retour.",autre:""};
  f.querySelectorAll("input[name=topic]").forEach(function(r){r.addEventListener("change",function(){f.message.placeholder=hints[r.value]||"";});});
  if(location.hash==="#contact")show();
  document.getElementById("again").addEventListener("click",function(e){
    e.preventDefault();f.message.value="";f.message.placeholder="";
    f.querySelectorAll("input[name=topic]").forEach(function(r){r.checked=false;});
    document.getElementById("done").hidden=true;f.hidden=false;t0=Date.now();f.message.focus();
  });
  function err(id,m){document.getElementById(id).textContent=m||"";}
  f.addEventListener("submit",function(e){
    e.preventDefault();err("email-err");err("message-err");err("form-err");
    var d={name:f.name.value,email:f.email.value.trim(),phone:f.phone.value,message:f.message.value,web:f.web.value,ms:Date.now()-t0,who:(f.querySelector('input[name=who]:checked')||{}).value||"",topic:(f.querySelector('input[name=topic]:checked')||{}).value||""};
    if(!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]{2,}$/.test(d.email)){err("email-err","Vérifiez votre adresse e-mail : elle nous sert à vous répondre.");f.email.focus();return;}
    if(!d.message.trim()){err("message-err","Écrivez votre message.");f.message.focus();return;}
    go.disabled=true;go.textContent="Envoi…";
    fetch("/api/perf360/contact",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(d)})
      .then(function(r){return r.json().catch(function(){return {};}).then(function(j){return {ok:r.ok&&j.ok,j:j};});})
      .then(function(x){
        if(x.ok){f.hidden=true;document.getElementById("done").hidden=false;return;}
        var j=x.j||{};err(j.field==="email"?"email-err":j.field==="message"?"message-err":"form-err",j.error||"L'envoi n'a pas marché. Réessayez dans un instant.");
      })
      .catch(function(){err("form-err","Pas de connexion ? Votre message est gardé ici : réessayez dans un instant.");})
      .then(function(){go.disabled=false;go.textContent="Envoyer";});
  });
})();
</script>
</body>
</html>`;
}

export function middleware(request) {
  const host = (request.headers.get("host") || "").toLowerCase();

  if (host === "perf360.fr" || host === "www.perf360.fr") {
    const { pathname } = request.nextUrl;
    if (pathname.startsWith(PERF360_ASSETS) || pathname === "/api/perf360/contact") return NextResponse.next();
    if (pathname === "/favicon.ico") {
      const url = request.nextUrl.clone();
      url.pathname = PERF360_ASSETS + "perf360-favicon-48.png";
      return NextResponse.rewrite(url);
    }
    if (pathname === "/mentions-legales") {
      return new NextResponse(perf360LegalPage(PERF360_ASSETS), {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=600" },
      });
    }
    if (pathname !== "/") {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return NextResponse.redirect(url, 308);
    }
    return new NextResponse(perf360Page(), {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=600" },
    });
  }

  if (!host.includes("blackroll-codes.com")) return NextResponse.next();

  const path = request.nextUrl.pathname;

  if (path === "/manifest.json") {
    // display:"browser" + pas d'icônes → non installable (supprime le prompt PWA apps360).
    return new NextResponse(JSON.stringify({ name: "BLACKROLL Codes", display: "browser" }), {
      status: 200,
      headers: { "content-type": "application/manifest+json" },
    });
  }

  if (path === "/favicon.ico") {
    // Fallback favicon : servir l'icône BLACKROLL (et non celle de apps360).
    const url = request.nextUrl.clone();
    url.pathname = "/icon-blackroll.svg";
    return NextResponse.rewrite(url);
  }

  if (path === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/accueil";
    return NextResponse.rewrite(url);
  }

  if (path === "/admin") {
    // Super-admin du dispositif : /ffbb-test/super (sur apps360.fr, /admin = backoffice apps360).
    const url = request.nextUrl.clone();
    url.pathname = "/ffbb-test/super";
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

// Tous les chemins sauf les fichiers internes de Next (nécessaire pour perf360.fr) ;
// les requêtes des autres domaines ressortent aussitôt via NextResponse.next().
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
