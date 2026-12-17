/*
 * Mentions légales de perf360.fr (HTML autonome, servi par le middleware sur
 * perf360.fr/mentions-legales). Éditeur commun : lib/legal.js. Ne nomme que Perf360.
 */
import { EDITOR, HOST, editorLines } from "@/lib/legal";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function perf360LegalPage(a) {
  const rows = editorLines().map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Mentions légales — Perf360</title>
<meta name="theme-color" content="#14306B">
<link rel="icon" href="${a}perf360-favicon.svg" type="image/svg+xml">
<style>
@font-face{font-family:Outfit;src:url(${a}Outfit-VF.ttf) format("truetype");font-weight:100 900;font-display:swap}
*{box-sizing:border-box}
body{margin:0;background:#F4F6FA;color:#3A3A40;font-family:Outfit,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;line-height:1.55}
main{max-width:680px;margin:0 auto;padding:32px 16px}
.card{background:#fff;border:1px solid #DDE3EE;border-radius:24px;padding:36px 32px}
.logo{display:block;width:180px;height:auto;margin:0 0 20px}
h1{margin:0;font-size:30px;font-weight:800;color:#14306B}
h2{margin:28px 0 8px;font-size:19px;font-weight:800;color:#14306B}
p{margin:8px 0}
dl{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:10px 0}
dt{color:#6B6B73}dd{margin:0;font-weight:600;color:#14306B}
a{color:#4C6CAE}
footer{padding:20px;text-align:center;font-size:13px;color:#6B6B73}
@media (max-width:480px){.card{padding:28px 20px}dl{grid-template-columns:1fr}dd{margin-bottom:6px}}
</style>
</head>
<body>
<main><div class="card">
  <a href="/"><img class="logo" src="${a}perf360-logo.png" alt="Perf360 — retour à l'accueil" width="1200" height="309"></a>
  <h1>Mentions légales</h1>

  <h2>Éditeur</h2>
  <p>Le site perf360.fr est édité par :</p>
  <dl>${rows}<dt>Contact</dt><dd><a href="/#contact">formulaire de contact</a></dd></dl>
  <p>Directeur de la publication : ${esc(EDITOR.director)}.</p>
  <p>Perf360 est une marque de ${esc(EDITOR.name)}.</p>

  <h2>Hébergement</h2>
  <p>Les pages de ce site sont hébergées sur les serveurs de ${esc(HOST)}.</p>

  <h2>Vos données</h2>
  <p>Ce site ne collecte que ce que vous envoyez par le formulaire de contact (adresse e-mail, message et, si vous les donnez, nom, téléphone et profil). Ces informations servent uniquement à vous répondre : elles nous sont transmises par e-mail, ne sont pas conservées sur le site et ne sont ni revendues ni utilisées à des fins publicitaires.</p>
  <p>Nos prestataires techniques les hébergent ou les acheminent pour notre compte : Vercel (site) et Resend (envoi des e-mails).</p>
  <p>Vous pouvez accéder à vos données, les faire corriger ou effacer, et vous opposer à leur utilisation, par le formulaire de contact. En cas de désaccord, vous pouvez adresser une réclamation à la CNIL (<a href="https://www.cnil.fr" target="_blank" rel="noopener noreferrer">cnil.fr</a>).</p>

  <h2>Cookies</h2>
  <p>Aucun cookie : ni publicité, ni mesure d'audience.</p>

  <h2>Propriété</h2>
  <p>Les textes, le logo et la marque Perf360 appartiennent à ${esc(EDITOR.name)} : toute reproduction sans autorisation est interdite.</p>
</div></main>
<footer><a href="/">Retour à l'accueil</a></footer>
</body>
</html>`;
}
