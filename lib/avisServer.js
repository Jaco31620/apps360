/*
 * Avis — helpers SERVEUR (à n'importer que depuis les route handlers).
 * Même modèle d'accès que Nuage de mots : jeton signé « avis:<id> » de 30 jours
 * par appareil (en-tête x-avis-admin), obtenu avec le code organisateur
 * (8 caractères) ; il porte l'empreinte du code : changer le code déconnecte
 * tous les appareils. Super-admin : jeton « avis:super » (3 jours, /api/admin),
 * accepté partout (x-avis-admin ou x-avis-super).
 *
 * SQL v2 (habillage, questionnaire, programme, réponses aux questions ajoutées) :
 * tant qu'il n'est pas appliqué, lectures et écritures repassent sur les
 * colonnes de la v1 (questionnaire par défaut).
 */
import { createHash, randomInt, timingSafeEqual } from "crypto";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isValidCode, statsOf, normalizeForm, normalizeBrand, KEEP_MONTHS } from "@/lib/avis";
import { signToken, verifyToken } from "@/lib/clicclac/server";
import { sendMail } from "@/lib/clicclac/mail";
import { mailPage, para } from "@/lib/mail";

const DAY = 24 * 3600 * 1000;
const SUPER = "avis:super";
const TOKEN_TTL = 30 * DAY;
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

/* ── Compatibilité SQL v1 ───────────────────────────────────────── */
const V1 = "id,code,title,status,presenter_code,note,created_at,active_at";
const V2 = `${V1},brand,form,series`;
const V2_FIELDS = ["brand", "form", "series"];
let v2 = true; // passe à false (pour l'instance) si les colonnes v2 manquent
const missingCol = (e) => e?.code === "42703" || e?.code === "PGRST204" || /column .*(does not exist|could not find)/i.test(e?.message || "");
export const cols = () => (v2 ? V2 : V1);
export const hasV2 = () => v2;

/* Exécute une requête construite avec les colonnes du moment ; colonnes v2
 * absentes → nouvel essai en v1. */
export async function withCols(run) {
  const res = await run(cols());
  if (res.error && v2 && missingCol(res.error)) { v2 = false; return run(cols()); }
  return res;
}
const stripV2 = (fields) => (v2 ? fields : Object.fromEntries(Object.entries(fields).filter(([k]) => !V2_FIELDS.includes(k))));

/* Session lue en base → champs complétés (questionnaire et habillage normalisés). */
export const shape = (s) => s && ({ ...s, form: normalizeForm(s.form), brand: normalizeBrand(s.brand), series: s.series || "" });

/* ── Sessions ───────────────────────────────────────────────────── */
export async function loadSession(code) {
  if (!isValidCode(code)) return null;
  const { data, error } = await withCols((c) => getSupabaseAdmin().from("avis_sessions").select(c).eq("code", code).maybeSingle());
  if (error) throw error;
  return shape(data);
}

/* Nouvelle session : « en préparation » (draft) par défaut — personne ne peut
 * répondre avant « C'est prêt ». Tant que le SQL v3 manque (statut draft
 * refusé par la contrainte), elle est créée ouverte, comme avant. */
let draftOk = true;
export async function createSession(fields) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const status = fields.status || (draftOk ? "draft" : "open");
    const row = () => stripV2({ ...fields, status, code: String(randomInt(100000, 1000000)), presenter_code: newPresenterCode() });
    const { data, error } = await withCols((c) => getSupabaseAdmin().from("avis_sessions").insert(row()).select(c).single());
    if (!error) return shape(data);
    if (error.code === "23514" && status === "draft") { draftOk = false; continue; } // SQL v3 absent
    if (error.code !== "23505") throw error; // code déjà pris → on retente
  }
  throw new Error("Aucun code libre.");
}

/* Copie d'une session (questionnaire, habillage, programme), sans les réponses. */
export const duplicateSession = (s, extra = {}) =>
  createSession({ title: s.title, form: s.form, brand: s.brand, series: s.series, note: s.note, ...extra });

/* Mise à jour (les champs v2 sont ignorés tant que le SQL v2 manque). */
export async function updateSession(s, patch) {
  const p = stripV2(patch);
  if (!Object.keys(p).length) return;
  const { error } = await getSupabaseAdmin().from("avis_sessions").update(p).eq("id", s.id);
  if (error) throw error;
}

export const touch = (s) => getSupabaseAdmin().from("avis_sessions").update({ active_at: new Date().toISOString() }).eq("id", s.id);

/* Vue publique : titre, statut, questionnaire, habillage (ni note, ni programme). */
export const publicSession = (s) => ({ code: s.code, title: s.title, status: s.status, form: s.form, brand: s.brand });

/* Réponses d'une session : notes seules (statistiques) ou complètes. */
export async function responsesOf(s, full = false) {
  const base = full ? "satisfaction,recommend,liked,improve,quote_ok,created_at" : "satisfaction,recommend";
  const sb = getSupabaseAdmin();
  let { data, error } = await sb.from("avis_responses").select(`${base},answers`).eq("session_id", s.id).order("created_at", { ascending: true }).limit(5000);
  if (error && missingCol(error)) ({ data, error } = await sb.from("avis_responses").select(base).eq("session_id", s.id).order("created_at", { ascending: true }).limit(5000));
  if (error) throw error;
  return data || [];
}

export async function insertResponse(row) {
  const sb = getSupabaseAdmin();
  let { error } = await sb.from("avis_responses").insert(row);
  if (error && missingCol(error)) {
    const { answers, ...v1 } = row; // SQL v2 absent : pas de questions ajoutées
    ({ error } = await sb.from("avis_responses").insert(v1));
  }
  return error;
}

export const fullResponse = (r) => ({
  satisfaction: r.satisfaction, recommend: r.recommend, liked: r.liked, improve: r.improve,
  answers: r.answers || {}, quoteOk: r.quote_ok, createdAt: r.created_at,
}); // participant_id jamais renvoyé

export { statsOf };

/* ── E-mails (au nom de l'habillage de la session) ──────────────── */
export async function mailText({ to, subject, text }, brand) {
  const perf = brand === "perf360";
  await sendMail({
    from: perf ? "Perf360 — Avis <noreply@apps360.fr>" : "apps360 — Avis <noreply@apps360.fr>",
    to, subject: subject.replace(/[\r\n]+/g, " "), text,
    html: mailPage(perf ? "perf360" : "apps360", para(text)),
  });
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
