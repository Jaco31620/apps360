/*
 * Perf360 — formulaire de contact de la page perf360.fr (middleware.js).
 * POST { name, email, who, topic, phone, message, web (piège à robots), ms (temps passé sur la page) }.
 * Version légère : le message part par e-mail à contact@perf360.fr (redirigée vers contact@comdev.net),
 * « Répondre » écrit directement au visiteur. Rien n'est enregistré en base, pas d'accusé de réception.
 */
import { Resend } from "resend";
import { esc, small, quote, table, mailPage } from "@/lib/mail";
import { isEmail } from "@/lib/contact";
import { tooMany, clientIp } from "@/lib/jukeboxRate";

export const runtime = "nodejs";

const TO = "contact@perf360.fr";
const WHO = { entreprise: "Entreprise", club: "Club", particulier: "Particulier" };
const TOPIC = { demande: "Demande", suite: "Après une formation", autre: "Autre" };
const line = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);
const bad = (error, field) => Response.json({ error, field }, { status: 400 });

export async function POST(req) {
  let b;
  try { b = await req.json(); } catch (e) { return bad("Requête invalide."); }
  if (b?.web) return Response.json({ ok: true }); // robot
  const name = line(b.name, 80);
  const email = line(b.email, 200);
  const phone = line(b.phone, 30);
  const who = Object.hasOwn(WHO, b.who) ? WHO[b.who] : "";
  const topic = Object.hasOwn(TOPIC, b.topic) ? TOPIC[b.topic] : "";
  const message = String(b.message ?? "").replace(/\u0000/g, "").trim();
  if (!isEmail(email)) return bad("Vérifiez votre adresse e-mail : elle nous sert à vous répondre.", "email");
  if (!message) return bad("Écrivez votre message.", "message");
  if (message.length > 4000) return bad("Votre message est un peu long : 4000 caractères au plus.", "message");
  if (!(Number(b.ms) >= 2000)) return bad("Encore un instant… appuyez de nouveau sur Envoyer.");
  if (await tooMany(`perf360:ip:${clientIp(req)}`, 10, 3600)) return Response.json({ error: "Beaucoup de messages viennent de votre connexion. Réessayez dans une heure." }, { status: 429 });
  if (await tooMany("perf360:mail", 60, 86400)) return Response.json({ error: "L'envoi n'est pas possible pour le moment. Réessayez demain." }, { status: 429 });

  const apiKey = process.env.RESEND_FFBB_KEY;
  if (!apiKey) return Response.json({ error: "L'envoi n'est pas possible pour le moment." }, { status: 502 });
  const rows = [["Nom", name || "—"], ["E-mail", email], ...(phone ? [["Téléphone", phone]] : []), ...(topic ? [["Sujet", topic]] : []), ...(who ? [["Vous êtes", who]] : [])];
  const { error } = await new Resend(apiKey).emails.send({
    from: "Perf360 · Contact <noreply@apps360.fr>", to: TO, replyTo: email,
    subject: `[Perf360${[topic, who].filter(Boolean).map((x) => ` · ${x}`).join("")}] Message de ${name || email}`,
    text: `${rows.map(([k, v]) => `${k} : ${v}`).join("\n")}\n\n${message}\n\n« Répondre » écrit directement à ${email}.`,
    html: mailPage("perf360", `${table(rows)}${quote(message, "#2E8534")}${small(`« Répondre » écrit directement à ${esc(email)}.`)}`),
  });
  if (error) {
    console.error("perf360 contact:", error.message || error);
    return Response.json({ error: "L'envoi n'a pas marché. Votre message est gardé sur la page : réessayez dans un instant." }, { status: 502 });
  }
  return Response.json({ ok: true });
}
