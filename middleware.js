import { NextResponse } from "next/server";

/*
 * Domaine perf360.fr (et www) : page vitrine de la marque Perf360 (formation,
 * ateliers, conseil, accompagnement — marque de COMDEV), servie ici en HTML autonome.
 * Ressources de la page : public/brand/perf360/. Toute autre adresse
 * perf360.fr/… renvoie vers la page (les anciens liens vers les applis ne sont
 * plus redirigés vers apps360.fr, choix du 08/12/2026).
 *
 * Le domaine blackroll-codes.com est dédié à l'app multi-instances de codes.
 * - Racine "/" → page d'accueil interne (/accueil) via rewrite (l'URL reste "/").
 * - /admin → super-admin du dispositif (/ffbb-test/super) via rewrite.
 * - /manifest.json → manifeste non-installable (pas de proposition d'installer
 *   la PWA "apps360" quand on scanne un QR / ouvre le formulaire).
 * Les autres chemins passent normalement. Sur les autres domaines (apps360.fr…), rien n'est modifié.
 */
const PERF360_CONTACT = "contact@perf360.fr";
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
body{margin:0;min-height:100vh;display:flex;flex-direction:column;background:#F4F6FA;color:#3A3A40;font-family:Outfit,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{flex:1;display:flex;align-items:center;justify-content:center;padding:32px 20px}
.card{width:100%;max-width:640px;background:#fff;border:1px solid #DDE3EE;border-radius:24px;padding:56px 40px 48px;text-align:center}
.logo{display:block;width:100%;max-width:420px;height:auto;margin:0 auto}
.kick{margin:28px 0 0;font-size:18px;font-weight:600;letter-spacing:.04em;color:#2E8534}
p.lead{margin:14px auto 0;max-width:460px;font-size:18px;line-height:1.5;color:#14306B}
.cta{display:inline-block;margin-top:32px;background:#14306B;color:#fff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 30px;border-radius:999px}
.cta:hover,.cta:focus-visible{background:#2E8534}
.mail{margin:14px 0 0;font-size:15px;color:#4C6CAE}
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
    <a class="cta" href="mailto:${PERF360_CONTACT}">Nous contacter</a>
    <p class="mail">${PERF360_CONTACT}</p>
  </div>
</main>
<footer>Perf360 est une marque de COMDEV</footer>
</body>
</html>`;
}

export function middleware(request) {
  const host = (request.headers.get("host") || "").toLowerCase();

  if (host === "perf360.fr" || host === "www.perf360.fr") {
    const { pathname } = request.nextUrl;
    if (pathname.startsWith(PERF360_ASSETS)) return NextResponse.next();
    if (pathname === "/favicon.ico") {
      const url = request.nextUrl.clone();
      url.pathname = PERF360_ASSETS + "perf360-favicon-48.png";
      return NextResponse.rewrite(url);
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
