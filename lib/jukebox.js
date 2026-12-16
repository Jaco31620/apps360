/*
 * Jukebox — helpers PURS partagés client + serveur (aucun accès base ici).
 */

import { normalizeBlind } from "@/lib/jukeboxBlind";

export const MAX_NAME_LEN = 80;

/* Seuil d'inactivité (réglage global) à partir duquel le super-admin se
 * voit proposer de supprimer une soirée (jamais de suppression automatique). */
export const RETENTION_CHOICES = [1, 2, 3, 7, 14, 30, 90, 365];
export const retentionLabel = (n) => (n >= 365 ? "1 an" : n >= 90 ? "3 mois" : `${n} jour${n > 1 ? "s" : ""}`);
/* Durée d'utilisation d'une soirée, comptée depuis sa création (activation) :
 * propre à la soirée (options.validDays) ou héritée de son code d'activation.
 * Au-delà, la soirée est terminée (plus accessible) ; le super-admin la
 * prolonge ou la supprime. null : sans limite. */
export const VALID_CHOICES = [1, 2, 3, 7, 14, 30, 90, 180, 365];
export const validLabel = (n) => (n >= 365 ? "1 an" : n >= 180 ? "6 mois" : n >= 90 ? "3 mois" : n === 30 ? "1 mois" : `${n} jour${n > 1 ? "s" : ""}`);
export const cleanValid = (v) => (VALID_CHOICES.includes(Number(v)) ? Number(v) : null);
export const CLOSE_HOUR = 8; // fermeture le lendemain de l'expiration, à 8 h (Paris)
/* 8 h (heure de Paris) le lendemain du jour (à Paris) de l'instant ms,
 * ou `plusDays` jours calendaires plus tard (pas N × 24 h : un changement
 * d'heure ne décale pas le jour). */
export function morningAfter(ms, plusDays = 0) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const guess = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + 1 + plusDays, CLOSE_HOUR);
  const w = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const wall = Date.UTC(Number(w.year), Number(w.month) - 1, Number(w.day), Number(w.hour), Number(w.minute));
  return guess - (wall - guess); // décalage de Paris (heure d'été / d'hiver)
}
/* Fermeture automatique pour une durée de N jours à partir de `from`. */
export const autoCloseAt = (from, days) => (cleanValid(days) ? morningAfter(from, cleanValid(days)) : null);
/* Fermeture (ms) d'une ligne jukebox_sessions, ou null :
 *  - automatique : le lendemain à 8 h de (création + validDays), ou la date
 *    fixée en prolongeant (options.closesAt) ;
 *  - manuelle : options.closedAt (super-admin) ; la plus proche l'emporte. */
export function sessionEndsAt(s) {
  const auto = Number(s?.options?.closesAt) || autoCloseAt(Date.parse(s?.created_at), s?.options?.validDays);
  const manual = Number(s?.options?.closedAt) || null;
  return auto && manual ? Math.min(auto, manual) : auto || manual;
}
/* Pourquoi la soirée est fermée : "manual" | "auto" | null. */
export function closedReason(s, now = Date.now()) {
  const end = sessionEndsAt(s);
  if (!end || end > now) return null;
  return Number(s?.options?.closedAt) && Number(s.options.closedAt) <= end ? "manual" : "auto";
}
export const MAX_AUTHOR_LEN = 24;
export const MAX_QUERY_LEN = 80;
/* Au-delà, on refuse (mix d'une heure, live…). */
export const MAX_DURATION = 15 * 60;
/* En dessous, ce n'est pas une chanson (extrait, Short…). */
export const MIN_SONG_DURATION = 45;
export const DEFAULT_MAX_PER_PARTICIPANT = 3;

/* Titres en attente par participant ; 0 = illimité. */
export const MAX_CHOICES = [1, 2, 3, 5, 10, 0];
export const maxLabel = (n) => (n === 0 ? "Illimité" : String(n));
/* Garde-fou anti-abus en mode « illimité ». */
export const UNLIMITED_CAP = 50;

export function normalizeMax(v) {
  const n = parseInt(v, 10);
  if (n === 0) return 0;
  if (!Number.isFinite(n)) return DEFAULT_MAX_PER_PARTICIPANT;
  return Math.min(10, Math.max(1, n));
}

/* Mode de recherche choisi par la régie : mot ajouté à chaque recherche.
 * Normale : la recherche favorise les versions avec les paroles à l'écran
 * (le clip si aucune ne convient) ; l'ancien mode « Avec paroles » y est
 * ramené. */
/* Version diffusée par la soirée (et versions du catalogue) :
 *  - normal (« Paroles ») : la meilleure vidéo pour chanter — avec les paroles
 *    si possible (étiquette 📝), sinon un clip ou autre visuel ;
 *  - clip : le clip officiel (catégorie Musique), sinon la meilleure vidéo trouvée ;
 *  - karaoke : version instrumentale avec paroles. */
/* Signalements de la régie (🚩) : problèmes vus en soirée sur une vidéo. */
export const REPORT_REASONS = [
  { id: "song", label: "🎵 Pas la bonne chanson" },
  { id: "version", label: "🔀 Mauvaise version", hint: "live, remix, reprise, version courte…" },
  { id: "start", label: "⏮️ Temps mort au début", hint: "blabla, intro trop longue" },
  { id: "end", label: "⏭️ Temps mort à la fin", hint: "blabla, générique" },
  { id: "lyrics", label: "📝 Paroles absentes ou décalées", lyricsOnly: true },
  { id: "sound", label: "🔉 Son mauvais ou trop faible" },
  { id: "image", label: "📺 Image mauvaise", hint: "floue, image fixe, logo ou pub incrustés" },
  { id: "text", label: "✏️ Titre ou artiste mal écrit" },
  { id: "year", label: "📅 Mauvaise année" },
  { id: "blind", label: "🕵️ Trop dur ou trop facile au blind test" },
  { id: "bad", label: "🚫 Contenu inapproprié" },
  { id: "other", label: "💬 Autre" },
];
export const SEARCH_MODES = [
  { id: "normal", label: "Paroles", suffix: "paroles lyrics" },
  // clip v2 (SQL v37, lib/jukeboxClipRules.js) : seul un clip validé passe, sinon la
  // version paroles (« pas de clip validé ») ; jamais pré-rempli (recherche de nuit)
  { id: "clip", label: "Clip", suffix: "official video", music: true },
  { id: "karaoke", label: "Karaoké", suffix: "karaoké" },
];
/* Modes à proposer dans un choix : les masqués seulement s'ils sont déjà choisis. */
export const pickModes = (...current) => SEARCH_MODES.filter((m) => !m.hidden || current.flat().includes(m.id));
export const normalizeMode = (m) => (SEARCH_MODES.some((x) => x.id === m) ? m : "normal");

/* Fondu enchaîné entre deux titres (secondes, 0 = sans fondu). */
export const FADE_CHOICES = [0, 3, 5, 8, 12];
export const DEFAULT_FADE = 3;
export const normalizeFade = (v) => (FADE_CHOICES.includes(Number(v)) ? Number(v) : DEFAULT_FADE);

/* Dédicaces (si la régie les active). */
export const MAX_DEDICATION_LEN = 80;

/* Nom de l'invité qui a choisi le titre : affiché tout de suite, après N
 * secondes de lecture du titre (0 = tout de suite, -1 = jamais). Dans la
 * file, il n'est affiché qu'en mode « tout de suite ». */
export const AUTHOR_REVEAL_CHOICES = [
  { v: 0, label: "Tout de suite" },
  { v: 30, label: "Après 30 s de lecture" },
  { v: 60, label: "Après 1 min de lecture" },
  { v: 120, label: "Après 2 min de lecture" },
  { v: -1, label: "Jamais" },
];
export const normalizeReveal = (v) => (AUTHOR_REVEAL_CHOICES.some((c) => c.v === Number(v)) ? Number(v) : 0);

export const isValidCode = (code) => /^\d{6}$/.test(String(code || ""));
export const isValidVideoId = (id) => /^[\w-]{11}$/.test(String(id || ""));

/* Identifiant vidéo d'un lien YouTube / YouTube Music collé, sinon null. */
export function parseVideoId(input) {
  const s = String(input || "").trim();
  if (!/youtu\.?be/i.test(s)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const id = u.hostname.endsWith("youtu.be")
      ? u.pathname.slice(1, 12)
      : u.searchParams.get("v") || (u.pathname.match(/\/(?:shorts|embed|live)\/([\w-]{11})/) || [])[1];
    return isValidVideoId(id) ? id : null;
  } catch (e) {
    return null;
  }
}

export function formatDuration(sec) {
  if (!sec && sec !== 0) return "";
  const m = Math.floor(sec / 60);
  const s = String(sec % 60).padStart(2, "0");
  return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/* Fonctions permises par le super-admin, jukebox par jukebox (options.features). Trois sortes :
 *  - outils Oui / Non : history, phonePlayer, blindtest ; contenu : search, modeXxx ;
 *  - droit de l'organisateur sur un réglage : dedications, votes, distance, theme et chaque réglage fin (FINE). Coupé, le
 *    réglage est figé : masqué chez l'organisateur, sa valeur (options) s'applique toujours. */
export const FEATURES = [
  // versions autorisées (au moins une, voir normalizeFeatures) : l'organisateur choisit parmi elles,
  // ou ne voit aucun choix s'il n'en reste qu'une (Karaoké coupé par défaut : catalogue à fournir)
  { id: "modeNormal", label: "Version Paroles", icon: "🎤", hint: "Le jukebox peut passer les vidéos avec les paroles (pour chanter)." },
  { id: "modeClip", label: "Version Clip", icon: "🎬", hint: "Le jukebox peut passer les clips officiels (parfois avec de longs passages sans musique)." },
  { id: "modeKaraoke", label: "Version Karaoké", icon: "🎙️", hint: "Le jukebox peut passer les versions karaoké (instrumental et paroles)." },
  { id: "search", label: "Recherche libre", icon: "🔎", hint: "Coupée : seulement les titres validés du catalogue, pour tout le monde (organisateur compris, sans lien YouTube). Activée : l'organisateur l'ouvre ou non aux invités." },
  { id: "dedications", label: "Dédicaces", icon: "💌", hint: "L'organisateur peut activer ou couper les petits mots des invités." },
  { id: "votes", label: "Votes", icon: "❤️", hint: "L'organisateur peut activer ou couper les « J'aime » des invités." },
  { id: "history", label: "Historique", icon: "🕘", hint: "L'organisateur voit les titres joués, les exporte et peut les rejouer." },
  { id: "phonePlayer", label: "Téléphone lecteur", icon: "📱", hint: "La page Organiser d'un téléphone peut jouer la musique elle-même (enceinte Bluetooth, petite soirée). Sinon, un téléphone pilote seulement la télé ou l'ordinateur." },
  { id: "authorReveal", label: "Nom de l'invité", icon: "👤", hint: "L'organisateur choisit quand le nom de l'invité s'affiche." },
  { id: "screenQueue", label: "File sur l'écran", icon: "📺", hint: "L'organisateur affiche ou masque la file à suivre sur l'écran." },
  { id: "guestQueue", label: "File des invités", icon: "👥", hint: "L'organisateur laisse ou non les invités voir toute la file." },
  { id: "fade", label: "Fondu", icon: "🎚️", hint: "L'organisateur règle le fondu enchaîné." },
  { id: "fairQueue", label: "File équitable", icon: "⚖️", hint: "L'organisateur active ou coupe l'alternance entre les invités." },
  { id: "distance", label: "Écoute à distance", icon: "🎧", hint: "L'organisateur peut ouvrir ou couper l'écoute avec le lien de l'écran." },
  { id: "theme", label: "Thème", icon: "🎨", hint: "L'organisateur choisit l'ambiance, et ajoute logo, titre et message d'accueil." },
  { id: "blindtest", label: "Blind test", icon: "🕵️", hint: "Titres masqués, réponses des invités sur téléphone ou animation par l'organisateur." },
];
/* Valeur d'une fonction absente de la liste enregistrée (jukebox d'avant cette fonction) : comme avant. */
export const DEFAULT_FEATURES = { history: true, theme: false, blindtest: false, search: true, phonePlayer: true, modeNormal: true, modeClip: true, modeKaraoke: false, dedications: true, votes: true, distance: true, authorReveal: true, screenQueue: true, guestQueue: true, fade: true, fairQueue: true };
const FINE = ["authorReveal", "screenQueue", "guestQueue", "fade", "fairQueue"]; // anciennement une seule fonction « fine »
/* Raccourcis du super-admin : cochent la liste d'un coup, rien d'autre (le nom n'est jamais enregistré). */
export const FEATURE_PRESETS = [
  { id: "simple", label: "Simple", hint: "Un vrai jukebox : choix dans le catalogue, version Paroles, dédicaces et votes.",
    features: { modeNormal: true, modeClip: false, modeKaraoke: false, search: false, dedications: true, votes: true, history: true, phonePlayer: true, authorReveal: true, screenQueue: true, guestQueue: true, fade: false, fairQueue: false, distance: false, theme: false, blindtest: false } },
  { id: "full", label: "Complet", hint: "Tout, sauf le karaoké.",
    features: { modeNormal: true, modeClip: true, modeKaraoke: false, search: true, dedications: true, votes: true, history: true, phonePlayer: true, authorReveal: true, screenQueue: true, guestQueue: true, fade: true, fairQueue: true, distance: true, theme: true, blindtest: true } },
];
export const presetOf = (features) => FEATURE_PRESETS.find((p) => FEATURES.every(({ id }) => !!features?.[id] === p.features[id]))?.id || null;
/* Réglages (options) que l'organisateur ne peut changer que si la fonction est permise ; sinon
 * ils sont figés : il ne les voit pas, et la valeur du super-admin s'applique. */
const LOCKS = { dedications: "dedications", votes: "votes", distance: "distance", guestSearch: "search", ...Object.fromEntries(FINE.map((k) => [k, k])) };
export function unlockedOptions(input, features) {
  const f = normalizeFeatures(features);
  return Object.fromEntries(Object.entries(input || {}).filter(([k]) => !LOCKS[k] || f[LOCKS[k]]));
}
export function normalizeFeatures(f, base = DEFAULT_FEATURES) {
  const out = {};
  for (const { id } of FEATURES) out[id] = typeof f?.[id] === "boolean" ? f[id] : typeof f?.fine === "boolean" && FINE.includes(id) ? f.fine : !!base[id];
  if (!out.modeNormal && !out.modeClip && !out.modeKaraoke) out.modeNormal = true; // toujours au moins une version
  return out;
}
/* Versions (searchMode) autorisées par les fonctions du jukebox, et version effective. */
export const MODE_FEATURE = { normal: "modeNormal", clip: "modeClip", karaoke: "modeKaraoke" };
export function allowedModes(features) {
  const f = normalizeFeatures(features);
  return SEARCH_MODES.map((m) => m.id).filter((id) => f[MODE_FEATURE[id]]);
}
export const clampMode = (mode, features) => {
  const ok = allowedModes(features);
  return ok.includes(mode) ? mode : ok[0];
};

/* Thème de soirée (fonction « theme ») : ambiance de couleurs, titre et
 * message d'accueil, logo (version = horodatage, image servie par
 * /api/jukebox/<code>/logo). Chaque ambiance fixe des variables CSS :
 * fond de la page invités et de l'écran, couleur d'accent, accent clair
 * (texte sur fond sombre), accent pâle (fond de ligne). */
export const THEMES = [
  { id: "festif", label: "Festif", guestBg: "linear-gradient(135deg,#c026d3,#7e22ce 50%,#312e81)", screenBg: "linear-gradient(135deg,rgba(112,26,117,.4),transparent 50%,rgba(30,27,75,.7))", accent: "#c026d3", accent2: "#4f46e5", light: "#f0abfc", soft: "#fdf4ff" },
  { id: "neon", label: "Néon", guestBg: "linear-gradient(135deg,#0f0c29,#302b63 55%,#0e7490)", screenBg: "linear-gradient(135deg,rgba(14,116,144,.45),transparent 50%,rgba(15,12,41,.85))", accent: "#0891b2", accent2: "#db2777", light: "#67e8f9", soft: "#ecfeff" },
  { id: "dore", label: "Doré", guestBg: "linear-gradient(135deg,#1c1917,#44403c 55%,#a16207)", screenBg: "linear-gradient(135deg,rgba(161,98,7,.45),transparent 50%,rgba(12,10,9,.85))", accent: "#b45309", accent2: "#78350f", light: "#fcd34d", soft: "#fffbeb" },
  { id: "pastel", label: "Pastel", guestBg: "linear-gradient(135deg,#f9a8d4,#c4b5fd 50%,#a5f3fc)", screenBg: "linear-gradient(135deg,rgba(244,114,182,.45),transparent 50%,rgba(129,140,248,.55))", accent: "#db2777", accent2: "#7c3aed", light: "#fbcfe8", soft: "#fdf2f8" },
  { id: "tropical", label: "Tropical", guestBg: "linear-gradient(135deg,#f97316,#e11d48 50%,#0f766e)", screenBg: "linear-gradient(135deg,rgba(249,115,22,.4),transparent 50%,rgba(15,118,110,.7))", accent: "#ea580c", accent2: "#0f766e", light: "#fdba74", soft: "#fff7ed" },
  { id: "nuit", label: "Nuit", guestBg: "linear-gradient(135deg,#020617,#1e293b 55%,#1e3a8a)", screenBg: "linear-gradient(135deg,rgba(30,58,138,.45),transparent 50%,rgba(2,6,23,.85))", accent: "#2563eb", accent2: "#475569", light: "#93c5fd", soft: "#eff6ff" },
];
export const MAX_THEME_TITLE_LEN = 60;
export const MAX_THEME_MESSAGE_LEN = 160;
export const MAX_LOGO_BYTES = 400 * 1024;
export function normalizeTheme(t) {
  return {
    palette: THEMES.some((x) => x.id === t?.palette) ? t.palette : "festif",
    title: String(t?.title || "").replace(/\s+/g, " ").trim().slice(0, MAX_THEME_TITLE_LEN),
    message: String(t?.message || "").trim().slice(0, MAX_THEME_MESSAGE_LEN),
    logo: Number(t?.logo) > 0 ? Number(t.logo) : null,
  };
}
/* Variables CSS d'une ambiance (thème désactivé : « festif », les couleurs d'origine). */
export function themeVars(theme) {
  const p = THEMES.find((x) => x.id === theme?.palette) || THEMES[0];
  return { "--jb-guest-bg": p.guestBg, "--jb-screen-bg": p.screenBg, "--jb-accent": p.accent, "--jb-accent2": p.accent2, "--jb-light": p.light, "--jb-soft": p.soft };
}

/* Réglages de départ des nouvelles soirées, choisis dans le super-admin :
 * réglages de la régie, limite par invité, ambiance (si thème activé) et
 * blind test (s'il est activé). La régie peut ensuite tout changer. */
/* Recherches YouTube du jour (quota partagé ≈ 99) au-delà desquelles les invités
 * ne lancent plus de recherche : catalogue ou lien YouTube ; la régie garde le reste. */
export const GUEST_SEARCH_MAX = 90;
/* Super-admin (Changer la vidéo, Chercher) : s'arrête plus tôt, pour laisser au moins
 * 30 recherches aux soirées du jour (le quota repart à 9 h, heure de Paris). La nuit
 * n'est pas limitée : elle passe juste avant la remise à zéro, sur le reste du jour. */
export const ADMIN_SEARCH_MAX = 60;
export const ADMIN_RESERVE_MSG = `Réserve des jukebox atteinte (${ADMIN_SEARCH_MAX} recherches YouTube sur ~100 utilisées aujourd'hui) : seulement les vidéos déjà en cache. Collez un lien YouTube, ou attendez 9 h (remise à zéro).`;

export const SOIREE_DEFAULTS = {
  maxPerParticipant: DEFAULT_MAX_PER_PARTICIPANT, searchMode: "normal", fade: DEFAULT_FADE, authorReveal: 0,
  dedications: true, votes: true, distance: false, fairQueue: true, screenQueue: true, guestQueue: true, catalog: true, guestSearch: true, palette: THEMES[0].id,
  blind: { mode: "phone", reveal: 30, after: 10, lang: "all", decades: [], validated: false, hard: 0 },
};
export function normalizeDefaults(v, base = SOIREE_DEFAULTS) {
  const pick = (k) => (v && k in v ? v[k] : base[k]);
  const out = {
    maxPerParticipant: normalizeMax(pick("maxPerParticipant")),
    searchMode: normalizeMode(pick("searchMode")),
    fade: normalizeFade(pick("fade")),
    authorReveal: normalizeReveal(pick("authorReveal")),
    palette: THEMES.some((t) => t.id === pick("palette")) ? pick("palette") : THEMES[0].id,
  };
  for (const k of ["dedications", "votes", "distance", "fairQueue", "screenQueue", "guestQueue"]) out[k] = !!pick(k);
  out.catalog = pick("catalog") !== false; // réglages enregistrés avant cette option : oui par défaut
  out.guestSearch = pick("guestSearch") !== false; // idem
  const { mode, reveal, after, lang, decades, validated, hard } = normalizeBlind({ ...base.blind, ...v?.blind });
  out.blind = { mode, reveal, after, lang, decades, validated, hard };
  return out;
}

/* ---------- Libellés propres ----------
 * Affichage des titres sans les mentions de version (« Radio Edit »,
 * « Remasterisé en 2006 », « Ragga Mix »…), le « feat. » étant gardé, et sans
 * les noms tout en majuscules (« MAGIC SYSTEM » → « Magic System » ; un seul
 * mot comme « ABBA » ou « IAM » reste tel quel). Le libellé Deezer d'origine
 * reste en mémoire ; une correction à la main (super-admin) l'emporte. */
const VERSION_RE = /\b(radio|edit|remaster\w*|mix|version|original|single|album|mono|st[eé]r[eé]o|bonus|extended|deluxe|19\d\d|20\d\d)\b/i;
const FEAT_RE = /\b(feat\.?|ft\.?|featuring)\s.*$/i;
const SMALL_WORDS = new Set(["de", "des", "du", "la", "le", "les", "et", "the", "of", "and", "a", "à", "en", "in", "on", "l", "d"]);

export function tidyCase(s) {
  s = String(s || "").trim();
  const letters = s.replace(/[^\p{L}]/gu, "");
  if (letters.length < 4 || letters !== letters.toUpperCase() || !/\s/.test(s)) return s;
  let first = true;
  return s.toLowerCase().replace(/[\p{L}]+/gu, (w, at, all) => {
    const prev = all[at - 1], next = all[at + w.length];
    let out;
    if (prev === "'" || prev === "’") out = w; // « qu'on », « l'amour »
    else if (!first && (SMALL_WORDS.has(w) || ((next === "'" || next === "’") && w.length <= 2))) out = w; // « des », « s'attache »
    else if (w.length <= 2 && next !== "'" && next !== "’" && !SMALL_WORDS.has(w)) out = w.toUpperCase(); // DJ, MC
    else out = w[0].toUpperCase() + w.slice(1);
    first = false;
    return out;
  });
}

export function tidyTitle(s) {
  const t = String(s || "")
    .replace(/\s*[([]([^)\]]*)[)\]]/g, (m, inner) => {
      if (!VERSION_RE.test(inner)) return m;
      const feat = inner.match(FEAT_RE);
      return feat ? ` (${feat[0]})` : "";
    })
    .replace(/\s+[-–—]\s+([^-–—]*)$/, (m, tail) => (VERSION_RE.test(tail) ? "" : m))
    .trim();
  return tidyCase(t || s);
}
export const tidyArtist = tidyCase;

/* Interprète et titre affichés d'une ligne de la mémoire. */
export function songText(r) {
  const [a, ...rest] = String(r?.label || "").split(" – ");
  return {
    artist: r?.artist_fix || tidyArtist(rest.length ? a : ""),
    title: r?.title_fix || tidyTitle(rest.length ? rest.join(" – ") : r?.label || ""),
  };
}

/* Partie jouée d'un titre (rognage, lib/jukeboxTrim.js) : de `start` à `end`
 * en secondes de la vidéo ; `length` = durée affichée. Sans rognage : toute
 * la vidéo. */
/* « Renvoyer le son sur la télé » : demande valable ce temps-là (ms). */
export const HANDOFF_MS = 30000;
/* Lecteur (appareil qui joue le son) considéré présent : il envoie un signe de
 * vie toutes les 15 s (30 s sans titre en cours), voir usePlayerEngine report. */
export const PLAYER_ALIVE_MS = 45000;
export const TV_PAIRED_KEY = (code) => `jukebox:tvpaired:${code}`; // télé jumelée par apps360.fr/tv

export function playSpan(t) {
  const full = Number(t?.duration) || 0;
  const start = Math.max(0, Number(t?.start) || 0);
  const end = t?.end != null && t.end > start ? (full ? Math.min(t.end, full) : t.end) : full;
  return { start, end, length: Math.max(0, end - start), trimmed: start > 0 || (t?.end != null && t.end < full) };
}

/* « 🔁 déjà passé à … » (recherche, catalogue) : seulement les passages
 * récents — une soirée qui dure plusieurs jours ne signale pas ceux de la
 * veille. 12 h glissantes : une soirée qui passe minuit reste couverte. */
export const PLAYED_RECENT_MS = 12 * 3600e3;
