/*
 * Jukebox — super-admin et fin de vie des soirées (SERVEUR uniquement).
 *  - Connexion avec le mot de passe super-admin de Clic-Clac → jeton signé de
 *    portée « jukebox:super » (en-tête x-jukebox-super), valable 3 jours.
 *  - Réglages dans jukebox_config : durée de conservation, mode de création
 *    (open = tout le monde, code = code d'activation individuel —
 *    lib/jukeboxActivation.js —, super = super-admin seul),
 *    moteur de recherche des invités (deezer = sans quota, ou youtube).
 *  - Pas de suppression automatique des soirées : après N jours d'inactivité
 *    (réglage), le super-admin se voit proposer de les supprimer. La purge
 *    (/api/keep-alive) ne nettoie que logos orphelins, compteurs et cache.
 */
import { photosOf } from "@/lib/jukeboxPhotos";
import { purgeRate } from "@/lib/jukeboxRate";
import { checkMasterPassword, signToken, verifyToken } from "@/lib/clicclac/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeBlind } from "@/lib/jukeboxBlind";
import { normalizeFeatures, FEATURE_PRESETS, normalizeDefaults, normalizeMax, normalizeFade, normalizeReveal, normalizeTheme, clampMode, normalizeMode, RETENTION_CHOICES, cleanValid, sessionEndsAt, closedReason } from "@/lib/jukebox";

const SCOPE = "jukebox:super";
const DAY = 24 * 3600 * 1000;

export const checkSuperPassword = checkMasterPassword;
export const superToken = () => signToken(SCOPE, 3 * DAY);
export const isJukeboxSuper = (req) => verifyToken(req.headers.get("x-jukebox-super"))?.scope === SCOPE;

/* ---------- Réglages ---------- */

export { RETENTION_CHOICES };
export const CREATION_MODES = ["open", "code", "super"];
const DEFAULTS = { retentionDays: 7, creationMode: "open" };
const KEYS = { retentionDays: "retention_days", creationMode: "creation_mode", defaultFeatures: "default_features", defaultOptions: "default_options" };

const parseJson = (v) => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };

export async function loadConfig() {
  const { data, error } = await getSupabaseAdmin()
    .from("jukebox_config").select("key,value").in("key", Object.values(KEYS));
  if (error) throw error;
  const raw = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
  const days = parseInt(raw.retention_days, 10);
  return {
    retentionDays: RETENTION_CHOICES.includes(days) ? days : DEFAULTS.retentionDays,
    creationMode: CREATION_MODES.includes(raw.creation_mode) ? raw.creation_mode : DEFAULTS.creationMode,
    defaultFeatures: normalizeFeatures(parseJson(raw.default_features) || FEATURE_PRESETS[0].features), // soirées créées par d'autres
    defaultOptions: normalizeDefaults(parseJson(raw.default_options)), // réglages de départ des nouvelles soirées
  };
}

export async function saveConfig(patch) {
  const rows = [];
  if (RETENTION_CHOICES.includes(Number(patch.retentionDays))) rows.push({ key: KEYS.retentionDays, value: String(patch.retentionDays) });
  if (CREATION_MODES.includes(patch.creationMode)) rows.push({ key: KEYS.creationMode, value: patch.creationMode });
  if (patch.defaultFeatures && typeof patch.defaultFeatures === "object") {
    const current = (await loadConfig()).defaultFeatures;
    rows.push({ key: KEYS.defaultFeatures, value: JSON.stringify(normalizeFeatures(patch.defaultFeatures, current)) });
  }
  if (patch.defaultOptions && typeof patch.defaultOptions === "object") {
    const current = (await loadConfig()).defaultOptions;
    rows.push({ key: KEYS.defaultOptions, value: JSON.stringify(normalizeDefaults(patch.defaultOptions, current)) });
  }
  if (!rows.length) return;
  const { error } = await getSupabaseAdmin().from("jukebox_config").upsert(rows);
  if (error) throw error;
}

/* ---------- Soirées et activité ---------- */

/* Toutes les lignes d'une requête, 1000 par 1000. */
async function allRows(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) return out;
  }
}

/* Compteurs des titres par soirée { id: { played, queued, last } } : calculés
 * par la base (SQL v48, une ligne par soirée) ; sinon tous les titres relus. */
async function trackStats(sb) {
  const data = await allRows(() => sb.rpc("jukebox_session_stats").order("session_id")).catch(() => null);
  if (data) return Object.fromEntries(data.map((r) => [r.session_id, { played: r.played || 0, queued: r.queued || 0, last: Date.parse(r.last_at) || 0 }]));
  const tracks = await allRows(() => sb.from("jukebox_tracks").select("id,session_id,status,created_at,played_at").order("id"));
  const stats = {};
  for (const t of tracks) {
    const st = (stats[t.session_id] ||= { played: 0, queued: 0, last: 0 });
    if (t.status === "queued") st.queued++;
    else if (t.status !== "removed") st.played++; // removed : écarté du blind test
    st.last = Math.max(st.last, Date.parse(t.created_at) || 0, Date.parse(t.played_at) || 0);
  }
  return stats;
}

/* Toutes les soirées avec leur dernière activité (création, ajout, titre
 * lancé, position envoyée par la régie) et leurs compteurs. */
export async function sessionsWithActivity() {
  const sb = getSupabaseAdmin();
  const sessions = await allRows(() => sb.from("jukebox_sessions") // au-delà de 1000 soirées aussi
    .select("id,code,name,status,created_at,playback,options,regie_code,max_per_participant").order("created_at", { ascending: false }).order("id"));
  // lecture par pages : une réponse Supabase est plafonnée à 1000 lignes (compteurs faux au-delà)
  const [stats, devices] = await Promise.all([
    trackStats(sb),
    allRows(() => sb.from("jukebox_devices").select("id,session_id,label,created_at,last_seen").order("id")).catch(() => []),
  ]);
  // appareils autorisés (liens régie / télécommande ouverts, télés en mode son)
  const devs = {};
  for (const d of devices || []) (devs[d.session_id] ||= []).push({ label: d.label || "Appareil", createdAt: d.created_at, lastSeen: d.last_seen });
  return sessions.map((s) => {
    const st = stats[s.id] || { played: 0, queued: 0, last: 0 };
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      status: s.status,
      regieCode: s.regie_code || null,
      createdAt: s.created_at,
      features: normalizeFeatures(s.options?.features),
      themeTitle: normalizeTheme(s.options?.theme).title || "", // remplace le nom sur l'écran et l'affiche
      options: optionValues(s), // valeurs des réglages (panneau « Fonctions et réglages »)
      organizer: s.options?.organizer || null, // code d'activation utilisé
      activationId: s.options?.activationId || null,
      validDays: cleanValid(s.options?.validDays), // durée d'utilisation (null : sans limite)
      distance: !!s.options?.distance, // 📡 écoute à distance ouverte
      photos: photosOf(s.options), // écran commun : albums Clic-Clac autorisés, celui du départ, celui affiché
      endsAt: sessionEndsAt(s), // fermeture (ms) ou null
      closedManually: !!s.options?.closedAt,
      closedReason: closedReason(s), // "manual" | "auto" | null (ouverte)
      played: st.played,
      queued: st.queued,
      lastActivity: Math.max(Date.parse(s.created_at) || 0, st.last, Number(s.playback?.at) || 0),
      devices: (devs[s.id] || []).sort((a, b) => Date.parse(b.lastSeen) - Date.parse(a.lastSeen)),
      // lecteur qui joue le son : { kind: "tv" | "pc", at, playing }
      player: s.playback?.at ? { kind: s.playback.player?.kind || "pc", at: Number(s.playback.at), playing: !!s.playback.playing } : null,
    };
  });
}

/* Valeurs des réglages d'un jukebox (mêmes défauts que publicSession). */
function optionValues(s) {
  const o = s.options || {};
  const { mode, reveal, after, lang, hard } = normalizeBlind(o.blind);
  return {
    maxPerParticipant: normalizeMax(s.max_per_participant), searchMode: clampMode(normalizeMode(o.searchMode), o.features),
    fade: normalizeFade(o.fade), authorReveal: normalizeReveal(o.authorReveal), palette: normalizeTheme(o.theme).palette,
    dedications: !!o.dedications, votes: !!o.votes, distance: !!o.distance,
    fairQueue: o.fairQueue !== false, screenQueue: o.screenQueue !== false, guestQueue: o.guestQueue !== false, guestSearch: o.guestSearch !== false,
    blind: { mode, reveal, after, lang, hard },
  };
}

/* Consommation du quota YouTube, comptée par l'app à chaque appel réel
 * (recherche : 100 unités, détails de vidéos : 1), depuis la remise à zéro
 * (minuit heure du Pacifique). Google ne donne pas ce chiffre à une clé
 * d'API : seule la console Google Cloud a le chiffre exact. */
const USAGE_KEY = "yt_usage";
const quotaDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

async function readUsage() {
  const { data, error } = await getSupabaseAdmin().from("jukebox_config").select("value").eq("key", USAGE_KEY).maybeSingle();
  if (error) throw error;
  try { return data?.value ? JSON.parse(data.value) : null; } catch (e) { return null; }
}

export async function ytUsage() {
  const u = await readUsage();
  return u?.day === quotaDay() ? { units: u.units || 0, searches: u.searches || 0, videos: u.videos || 0 } : { units: 0, searches: 0, videos: 0 };
}

/* Historique du quota (jours de Google, 400 derniers) : le compteur d'un jour
 * y est archivé au premier appel du jour suivant. */
const HIST_KEY = "yt_usage_hist";
export async function ytUsageHistory() {
  const { data } = await getSupabaseAdmin().from("jukebox_config").select("value").eq("key", HIST_KEY).maybeSingle();
  let h = [];
  try { h = data?.value ? JSON.parse(data.value) : []; } catch (e) { h = []; }
  return Array.isArray(h) ? h : [];
}
async function archiveUsage(u) {
  const h = (await ytUsageHistory()).filter((x) => x.day !== u.day);
  h.push({ day: u.day, units: u.units || 0, searches: u.searches || 0, videos: u.videos || 0 });
  h.sort((a, b) => a.day.localeCompare(b.day));
  await getSupabaseAdmin().from("jukebox_config").upsert({ key: HIST_KEY, value: JSON.stringify(h.slice(-400)) });
}

/* Appel réel à YouTube (lib/jukeboxServer.js) : ajouté au compteur du jour,
 * en une opération verrouillée (SQL v48 : pas d'appel perdu). */
export async function noteYtUsage(kind) {
  try {
    const search = kind === "search";
    // SQL v48 : ajout verrouillé en base ; renvoie le compteur de la veille au changement de jour
    const { data: prev, error } = await Promise.resolve().then(() => getSupabaseAdmin().rpc("jukebox_yt_bump", { p_day: quotaDay(), p_units: search ? 100 : 1, p_searches: search ? 1 : 0, p_videos: search ? 0 : 1 }))
      .catch((e) => ({ error: e }));
    if (!error) {
      if (prev) { try { await archiveUsage(JSON.parse(prev)); } catch (e) { /* historique facultatif */ } }
      return;
    }
    // fonction absente : ancien calcul (lecture puis écriture)
    const raw = await readUsage();
    const today = quotaDay();
    if (raw?.day && raw.day !== today) await archiveUsage(raw).catch(() => {}); // nouveau jour : la veille archivée
    const u = raw?.day === today ? raw : { units: 0, searches: 0, videos: 0 };
    const next = { day: today, units: (u.units || 0) + (kind === "search" ? 100 : 1), searches: (u.searches || 0) + (kind === "search" ? 1 : 0), videos: (u.videos || 0) + (kind === "search" ? 0 : 1) };
    await getSupabaseAdmin().from("jukebox_config").upsert({ key: USAGE_KEY, value: JSON.stringify(next) });
  } catch (e) { console.error("jukebox ytUsage:", e?.message || e); } // compteur facultatif
}

/* Équivalent en recherches (100 unités chacune) de la consommation du jour :
 * limites des invités et des soirées clip, compteur du super-admin. */
export async function searchesToday() {
  return Math.floor((await ytUsage()).units / 100);
}

/* ---------- Purge (appelée par /api/keep-alive) ---------- */

export async function purgeJukebox() {
  const sb = getSupabaseAdmin();
  // les soirées ne sont plus supprimées automatiquement : le super-admin voit
  // celles inactives depuis N jours (réglage) et les supprime d'un bouton
  // logos des soirées supprimées (jukebox_config « logo:<id de la soirée> »)
  const { data: logos } = await sb.from("jukebox_config").select("key").like("key", "logo:%");
  if (logos?.length) {
    const { data: alive } = await sb.from("jukebox_sessions").select("id");
    const ids = new Set((alive || []).map((r) => r.id));
    const orphans = logos.map((r) => r.key).filter((k) => !ids.has(k.slice(5)));
    if (orphans.length) await sb.from("jukebox_config").delete().in("key", orphans);
  }
  await purgeRate(); // compteurs anti-abus expirés
  // cache des recherches YouTube : 30 jours maximum
  await sb.from("jukebox_cache").delete().lt("created_at", new Date(Date.now() - 30 * DAY).toISOString());
  return { ok: true };
}
