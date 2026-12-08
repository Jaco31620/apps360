/*
 * Avis — helpers SERVEUR (à n'importer que depuis les route handlers).
 * Même modèle d'accès que Nuage de mots : jeton signé « avis:<id> » de 30 jours
 * par appareil (en-tête x-avis-admin), obtenu avec le code organisateur
 * (8 caractères) ; il porte l'empreinte du code : changer le code déconnecte
 * tous les appareils. Super-admin : jeton « avis:super » (3 jours, /api/admin),
 * accepté partout (x-avis-admin ou x-avis-super).
 */
import { createHash, randomInt, timingSafeEqual } from "crypto";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isValidCode, statsOf, KEEP_MONTHS } from "@/lib/avis";
import { signToken, verifyToken } from "@/lib/clicclac/server";
import { sendMail } from "@/lib/clicclac/mail";
import { mailPage, para } from "@/lib/mail";

const DAY = 24 * 3600 * 1000;
const SUPER = "avis:super";
const TOKEN_TTL = 30 * DAY;
const FROM = "Perf360 — Avis <noreply@apps360.fr>";
const sha = (t) => createHash("sha256").update(String(t)).digest("hex");

export const superToken = () => signToken(SUPER, 3 * DAY);
export const isSuperToken = (token) => verifyToken(token)?.scope === SUPER;
export const isAvisSuper = (req) => isSuperToken(req.headers.get("x-avis-super"));

/* ── Accès organisateur ─────────────────────────────────────────── */
const stamp = (s) => sha(`${s.id}|${s.presenter_code}`).slice(0, 16);
export const presenterToken = (s) => signToken(`avis:${s.id}`, TOKEN_TTL, { h: stamp(s) });
const presenterOf = (token, s) => {
  const p = verifyToken(token);
  return p?.scope === `avis:${s.id}` && p.h === stamp(s) ? p : null;
};
export const canManage = (token, s) => isSuperToken(token) || !!presenterOf(token, s);

/* Jeton bientôt expiré (moins de 15 jours) : un neuf, sinon null. */
export function renewToken(token, s) {
  const p = presenterOf(token, s);
  return p && p.exp - Date.now() < 15 * DAY ? presenterToken(s) : null;
}

export function checkPresenterCode(input, s) {
  const given = Buffer.from(sha(String(input || "").toUpperCase().replace(/[^A-Z0-9]/g, "")));
  return timingSafeEqual(given, Buffer.from(sha(s.presenter_code)));
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans 0/O, 1/I
export const newPresenterCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/* Compteur anti-abus pour les actions sensibles : en cas de panne, limite atteinte. */
export async function overLimit(key, max, windowSec) {
  const { data, error } = await getSupabaseAdmin().rpc("jukebox_hit", { p_key: key, p_window_s: windowSec });
  if (error) { console.error("avis limite:", error.message); return true; }
  return Number(data) > max;
}

/* ── Sessions ───────────────────────────────────────────────────── */
export const COLS = "id,code,title,status,presenter_code,note,created_at,active_at";

export async function loadSession(code) {
  if (!isValidCode(code)) return null;
  const { data, error } = await getSupabaseAdmin().from("avis_sessions").select(COLS).eq("code", code).maybeSingle();
  if (error) throw error;
  return data;
}

export async function createSession(fields) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const { data, error } = await getSupabaseAdmin().from("avis_sessions")
      .insert({ ...fields, code: String(randomInt(100000, 1000000)), presenter_code: newPresenterCode() }).select(COLS).single();
    if (!error) return data;
    if (error.code !== "23505") throw error; // code déjà pris → on retente
  }
  throw new Error("Aucun code libre.");
}

export const touch = (s) => getSupabaseAdmin().from("avis_sessions").update({ active_at: new Date().toISOString() }).eq("id", s.id);

export const publicSession = (s) => ({ code: s.code, title: s.title, status: s.status });

/* Réponses d'une session : notes seules (statistiques) ou complètes. */
export async function responsesOf(s, full = false) {
  const { data, error } = await getSupabaseAdmin().from("avis_responses")
    .select(full ? "satisfaction,recommend,liked,improve,quote_ok,created_at" : "satisfaction,recommend")
    .eq("session_id", s.id).order("created_at", { ascending: true }).limit(5000);
  if (error) throw error;
  return data || [];
}

export const fullResponse = (r) => ({
  satisfaction: r.satisfaction, recommend: r.recommend, liked: r.liked, improve: r.improve,
  quoteOk: r.quote_ok, createdAt: r.created_at,
}); // participant_id jamais renvoyé

export { statsOf };

/* ── E-mails ────────────────────────────────────────────────────── */
export async function mailText({ to, subject, text }) {
  await sendMail({ from: FROM, to, subject: subject.replace(/[\r\n]+/g, " "), text, html: mailPage("perf360", para(text)) });
}

/* ── Purge (cron quotidien /api/keep-alive) : sessions sans activité depuis 12 mois. */
export const PURGE_DAYS = Math.round(KEEP_MONTHS * 30.5);
export const purgeDate = (s) => new Date(Date.parse(s.active_at) + PURGE_DAYS * DAY).toISOString();

export async function purgeAvis() {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("avis_sessions").delete()
    .lt("active_at", new Date(Date.now() - PURGE_DAYS * DAY).toISOString()).select("id");
  if (error) throw error;
  return { deleted: data?.length || 0 };
}
