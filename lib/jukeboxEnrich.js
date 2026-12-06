/*
 * Jukebox — enrichissement de la mémoire des titres (sans quota YouTube) :
 * année de première sortie et chanson française ou non, pour les filtres du
 * blind test.
 *  - Deezer (track/<id>) donne l'ISRC et une date de sortie, souvent celle
 *    d'une réédition ou d'une compilation (secours seulement).
 *  - MusicBrainz (isrc/<ISRC>) donne la vraie date de première sortie et la
 *    langue des paroles (œuvre liée) ; à défaut de langue, le pays de
 *    l'artiste (France, Belgique, Suisse… = français).
 * MusicBrainz impose 1 requête par seconde et un User-Agent identifiable.
 * Une fois par chanson (catalogue v28 : toutes ses versions et fiches), via sa
 * fiche Deezer principale. Les corrections faites à la main dans le
 * super-admin ne sont jamais écrasées (enriched_at déjà posé).
 */
import { noteJob } from "@/lib/jukeboxJobs";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { cleanTitle, sameArtist } from "@/lib/jukeboxBlind";
import { parseKey, updateWork } from "@/lib/jukeboxCatalog";
import { songText } from "@/lib/jukebox";

const UA = "apps360-jukebox/1.0 (https://apps360.fr)";
const FR_COUNTRIES = ["FR", "BE", "CH", "LU", "MC"];
const MB_GAP = 1100; // ms entre deux requêtes MusicBrainz

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/* Échéance (dl, horodatage en ms) : chaque appel réseau est coupé au plus
 * tard à l'échéance (10 s au plus par appel), pour que la fonction Vercel
 * finisse à temps et écrive son rapport au lieu d'être tuée en plein travail
 * (nuit restée « en cours… », tours suivants jamais lancés). */
export const DEADLINE = "échéance atteinte";
function signal(dl, max = 10e3) {
  const t = dl - Date.now();
  if (t < 1500) throw new Error(DEADLINE);
  return AbortSignal.timeout(Math.min(max, t));
}
let lastMb = 0;
/* 503 = trop de requêtes (MusicBrainz est souvent chargé) : on patiente et
 * on réessaie, jusqu'à 3 fois. */
async function mb(path, dl = Infinity) {
  for (let attempt = 0; ; attempt++) {
    const wait = lastMb + MB_GAP - Date.now();
    if (wait > 0) await sleep(wait);
    lastMb = Date.now();
    const res = await fetch(`https://musicbrainz.org/ws/2/${path}${path.includes("?") ? "&" : "?"}fmt=json`, {
      cache: "no-store", headers: { "User-Agent": UA, Accept: "application/json" }, signal: signal(dl),
    });
    if (res.status === 404) return null;
    if (res.ok) return res.json();
    if ((res.status !== 503 && res.status !== 429) || attempt >= 3) throw new Error(`musicbrainz ${res.status}`);
    if (Date.now() + 1500 * (attempt + 1) > dl) throw new Error(DEADLINE);
    await sleep(1500 * (attempt + 1));
  }
}

const yearOf = (d) => {
  const y = parseInt(String(d || "").slice(0, 4), 10);
  return y >= 1900 && y <= 2100 ? y : null;
};

// France, Belgique, Suisse, Luxembourg, Monaco et outre-mer
const FR_AREAS = new Set([...FR_COUNTRIES, "GP", "MQ", "GF", "RE", "YT", "PF", "NC", "PM", "BL", "MF", "WF"]);
const esc = (s) => String(s || "").replace(/["\\]/g, " ").trim();

/* Langue unique des œuvres liées à un enregistrement (relations work-rels). */
function workLang(r) {
  for (const rel of r?.relations || []) {
    const langs = rel.work?.languages || (rel.work?.language ? [rel.work.language] : []);
    if (langs.length === 1) return langs[0];
  }
  return null;
}

/* Titre manifestement en français (dernier recours, jamais « international »). */
const FR_WORDS = /\b(le|la|les|un|une|des|du|de|et|est|ce|que|qui|pas|mon|ma|mes|ton|ta|tes|tu|je|il|elle|nous|vous|dans|sur|pour|avec|toi|moi|quand|comme|plus|petit|petite)\b/;
const looksFrench = (title) => /[àâçéèêëîïôûùœ]/i.test(title) || /\b[ldjmtsnqc]'/i.test(title) || FR_WORDS.test(String(title).toLowerCase());

/* Infos d'un titre Deezer : { year, lang, country, fr }.
 * 1. MusicBrainz par ISRC (le plus sûr) ; 2. sinon recherche artiste + titre ;
 * 3. pays de l'artiste si la langue reste inconnue ; 4. Deezer pour l'année
 * d'un titre récent seulement (sinon souvent la date d'une compilation). */
async function lookup(deezerId, artistCountry, dl = Infinity) {
  const mb_ = (path) => mb(path, dl);
  const res = await fetch(`https://api.deezer.com/track/${deezerId}`, { cache: "no-store", signal: signal(dl) });
  const t = await res.json().catch(() => ({}));
  if (!t?.id) return { year: null, lang: null, country: null, fr: null };
  const isrc = t.isrc || ""; // "" : pas d'ISRC chez Deezer (ne pas redemander)
  const rank = Number(t.rank) || null; // popularité Deezer (ordre de la revue)
  const artistName = t.artist?.name || "";
  const title = cleanTitle(t.title_short || t.title).trim();
  let year = null, lang = null, country = null, artistId = null;
  if (t.isrc) {
    const d = await mb_(`isrc/${encodeURIComponent(t.isrc)}?inc=artist-credits+work-rels`);
    for (const r of d?.recordings || []) {
      const y = yearOf(r["first-release-date"]);
      if (y && (!year || y < year)) year = y;
      artistId ||= r["artist-credit"]?.[0]?.artist?.id || null;
      lang ||= workLang(r);
    }
  }
  // toujours aussi par artiste + titre : l'ISRC est parfois celui d'une réédition (remaster), datée de sa sortie
  if (title && artistName) {
    const q = `recording:"${esc(title)}" AND artist:"${esc(artistName)}"`;
    const d = await mb_(`recording?query=${encodeURIComponent(q)}&limit=25`);
    let best = null;
    for (const r of d?.recordings || []) {
      if (Number(r.score) < 90) continue;
      const y = yearOf(r["first-release-date"]);
      if (y && (!year || y < year)) { year = y; best = r; }
      artistId ||= r["artist-credit"]?.[0]?.artist?.id || null;
    }
    if (best && !lang) lang = workLang(await mb_(`recording/${best.id}?inc=work-rels`).catch(() => null));
  }
  if (!lang || lang === "mul") {
    if (!artistId && artistName) {
      const d = await mb_(`artist?query=${encodeURIComponent(`artist:"${esc(artistName)}"`)}&limit=1`).catch(() => null);
      const a = d?.artists?.[0];
      if (a && Number(a.score) >= 95) { artistId = a.id; artistCountry.set(a.id, a.country || null); }
    }
    if (artistId) {
      if (!artistCountry.has(artistId)) {
        const a = await mb_(`artist/${artistId}`).catch(() => null);
        artistCountry.set(artistId, a?.country || null);
      }
      country = artistCountry.get(artistId);
    }
  }
  // Wikidata (les dates de Wikipédia) : la plus fiable quand la chanson y est
  if (title && artistName) {
    const wy = await wikidataYear(artistName, title, dl).catch((e) => { if (e?.message === DEADLINE) throw e; return null; });
    if (wy) year = wy;
  }
  if (!year) {
    const y = yearOf(t.release_date) || yearOf(t.album?.release_date);
    if (y && y >= new Date().getFullYear() - 2) year = y;
  }
  // zxx = sans paroles ; mul = plusieurs langues
  const fr = lang && lang !== "mul" ? lang === "fra"
    : country ? FR_AREAS.has(country)
    : looksFrench(title) ? true : null;
  return { year, lang, country, fr, rank, isrc };
}

/* Lignes à compléter : année / langue pas encore cherchées, ou ISRC manquant. */
export async function enrichPending() {
  const { count } = await getSupabaseAdmin().from("jukebox_works").select("id", { count: "exact", head: true }).or("enriched_at.is.null,isrc.is.null");
  return count || 0;
}

/* Chansons à traiter → fiche Deezer principale (la plus petite), pour interroger Deezer. */
async function pendingWorks(filter) {
  const sb = getSupabaseAdmin();
  const { data, error } = await filter(sb.from("jukebox_works").select("id")).limit(1000);
  if (error) throw error;
  const ids = (data || []).map((w) => w.id);
  const out = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const { data: al, error: e2 } = await sb.from("jukebox_work_aliases").select("deezer_id,work_id").in("work_id", ids.slice(i, i + 200)).order("deezer_id");
    if (e2) throw e2;
    for (const a of al || []) if (!out.has(a.work_id)) out.set(a.work_id, a.deezer_id);
  }
  return [...out.entries()]; // [workId, deezerId]
}

/* Chansons sans fiche Deezer (lien collé, vidéo choisie à la main…) : rien à
 * interroger, marquées traitées (année et langue vides) → file « Année ou
 * langue manquante » du super-admin, au lieu de rester « à compléter ». */
async function settleOrphans() {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("jukebox_works").select("id,enriched_at,isrc").or("enriched_at.is.null,isrc.is.null").limit(1000);
  if (error) throw error;
  const ids = (data || []).map((w) => w.id);
  const has = new Set();
  for (let i = 0; i < ids.length; i += 200) {
    const { data: al, error: e2 } = await sb.from("jukebox_work_aliases").select("work_id").in("work_id", ids.slice(i, i + 200));
    if (e2) throw e2;
    for (const a of al || []) has.add(a.work_id);
  }
  const now = new Date().toISOString();
  let n = 0;
  for (const w of data || []) {
    if (has.has(w.id)) continue;
    await sb.from("jukebox_works").update({ ...(w.enriched_at ? {} : { enriched_at: now }), ...(w.isrc == null ? { isrc: "" } : {}) }).eq("id", w.id);
    n++;
  }
  return n;
}

/* Enrichit les titres pas encore traités, jusqu'à la limite de temps. */
export async function enrichSongs(budgetMs = 45e3, dl = Date.now() + budgetMs + 8e3) {
  const start = Date.now();
  const sb = getSupabaseAdmin();
  await settleOrphans().catch((e) => console.error("jukebox enrich orphans:", e.message));
  const todo = await pendingWorks((q) => q.is("enriched_at", null));
  const artistCountry = new Map();
  let done = 0;
  for (const [workId, id] of todo) {
    if (Date.now() - start > budgetMs || dl - Date.now() < 5e3) break;
    let info;
    try { info = await lookup(id, artistCountry, dl); } catch (e) {
      if (dl - Date.now() < 5e3) break; // échéance : titre repris au prochain passage
      console.error("jukebox enrich:", id, e.message); // MusicBrainz saturé : titre repris au prochain passage
      await sleep(3000);
      continue;
    }
    // une fois par chanson (toutes ses versions) ; une correction faite entre-temps n'est pas écrasée
    await sb.from("jukebox_works").update({ ...info, enriched_at: new Date().toISOString() }).eq("id", workId).is("enriched_at", null);
    done++;
  }
  const isrc = await backfillIsrc(Math.max(0, budgetMs - (Date.now() - start)), dl).catch((e) => ({ error: String(e?.message || e) }));
  return { done, left: Math.max(0, todo.length - done), isrc };
}

/* Passage de nuit : enrichissement puis vérification des années, en plusieurs
 * tours (une fonction Vercel dure 5 min au plus). Chaque tour est lancé par un
 * cron (vercel.json : toutes les 10 min de 5 h à 6 h 50 UTC) qui reprend où la
 * nuit en est — plus de relance d'une fonction par elle-même (le tour relancé
 * était abandonné par Vercel : nuits jamais terminées depuis le 03/12/2026).
 * Rapport (jukebox_config « enrich_night ») : { started, at, rounds, running,
 * enriched, years, suggested, left, stop, error, cuts } ; running = début du
 * tour en cours (resté posé : tour coupé avant la fin). */
const NIGHT_KEY = "enrich_night";
export const MAX_ROUNDS = 8;
const MAX_CUTS = 3; // tours coupés dans la nuit : on arrête
const NIGHT_MS = 4 * 3600e3; // un rapport commencé depuis moins longtemps = la nuit en cours
const RUNNING_MS = 6 * 60e3; // tour encore en cours (une fonction dure 5 min au plus)
export const nightStop = (round, { done, left }) => (left <= 0 ? "done" : done <= 0 ? "stalled" : round >= MAX_ROUNDS ? "rounds" : null);

/* Que faire à ce passage du cron ? { skip } | { round, cut, unfinished }
 *  - cut : le tour précédent a été coupé avant la fin ;
 *  - unfinished : la nuit précédente ne s'est pas terminée (à noter). */
export function nextRound(report, now = Date.now()) {
  const started = report?.started ? new Date(report.started).getTime() : null;
  if (started == null || now - started >= NIGHT_MS)
    return { round: 1, cut: false, unfinished: !!report && report.stop == null };
  if (report.stop) return { skip: "finished" };
  if (report.running && now - new Date(report.running).getTime() < RUNNING_MS) return { skip: "running" };
  const cut = !!report.running;
  const cuts = (report.cuts || 0) + (cut ? 1 : 0);
  if (cuts >= MAX_CUTS) return { skip: "cuts", cut, cuts };
  if ((report.rounds || 0) >= MAX_ROUNDS) return { skip: "rounds", cut, cuts };
  return { round: (report.rounds || 0) + 1, cut, cuts };
}

export async function enrichNight() {
  const { data } = await getSupabaseAdmin().from("jukebox_config").select("value").eq("key", NIGHT_KEY).maybeSingle();
  try { return data?.value ? JSON.parse(data.value) : null; } catch (e) { return null; }
}
const writeNight = (report) => getSupabaseAdmin().from("jukebox_config").upsert({ key: NIGHT_KEY, value: JSON.stringify(report) });
const jobSummary = (r, extra = {}) => ({ rounds: r.rounds || 0, enriched: r.enriched || 0, years: r.years || 0, left: r.left ?? null, stop: r.stop ?? null, ...(r.cuts ? { cuts: r.cuts } : {}), ...extra });

/* Un passage du cron : décide (nextRound), note les tours coupés dans le
 * journal des tâches de nuit, puis fait un tour. */
export async function enrichNightStep(now = Date.now()) {
  const prev = await enrichNight();
  const step = nextRound(prev, now);
  const at = new Date(now).toISOString();
  if (step.unfinished)
    await noteJob("enrich", false, jobSummary(prev, { error: `nuit du ${new Date(prev.started || prev.at).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })} pas terminée (tour coupé avant la fin)` }));
  if (step.cut) {
    const msg = `tour ${prev.rounds} coupé avant la fin`;
    if (step.skip) { // trop de tours coupés (ou plus de tours) : la nuit s'arrête là
      const report = { ...prev, at, running: null, cuts: step.cuts, stop: "cut", error: `${msg} (${step.cuts} cette nuit) : arrêt, repris la nuit suivante` };
      await writeNight(report);
      await noteJob("enrich", false, jobSummary(report, { error: report.error }));
      return { skipped: step.skip, stop: "cut" };
    }
    await noteJob("enrich", false, jobSummary({ ...prev, cuts: step.cuts }, { error: msg }));
  } else if (step.skip === "rounds" || step.skip === "cuts") {
    const report = { ...prev, at, stop: "rounds" };
    await writeNight(report);
    await noteJob("enrich", true, jobSummary(report));
    return { skipped: step.skip, stop: "rounds" };
  }
  if (step.skip) return { skipped: step.skip };
  const base = step.round === 1
    ? { started: at, rounds: 0, enriched: 0, years: 0, suggested: 0, cuts: 0, left: null, stop: null, error: null }
    : { ...prev, cuts: step.cuts, error: null };
  return enrichRound(step.round, base);
}

/* Un tour. Le rapport est écrit au début (running : un tour coupé se voit au
 * passage suivant) et à la fin, en cumulant les tours de la nuit. */
export async function enrichRound(round, base, budgetMs = 240e3) {
  const start = Date.now();
  const dl = start + 275e3; // maxDuration 300 s : de quoi écrire le rapport
  const fail = (e) => ({ error: String(e?.message || e) });
  await writeNight({ ...base, at: new Date().toISOString(), running: new Date().toISOString(), rounds: round });
  const enrich = await enrichSongs(budgetMs, dl).catch(fail);
  const years = await checkYears(Math.max(0, budgetMs - (Date.now() - start)), dl).catch(fail);
  const isrc = enrich.isrc || {};
  const done = (enrich.done || 0) + (isrc.done || 0) + (years.done || 0);
  const left = (enrich.left || 0) + (isrc.left || 0) + (years.left || 0);
  const stop = nightStop(round, { done, left });
  const error = enrich.error || isrc.error || years.error || null;
  const report = {
    ...base, at: new Date().toISOString(), running: null, rounds: round,
    enriched: (base.enriched || 0) + (enrich.done || 0),
    years: (base.years || 0) + (years.done || 0),
    suggested: (base.suggested || 0) + (years.suggested || 0),
    left, stop, error,
  };
  await writeNight(report);
  if (stop) await noteJob("enrich", !error, jobSummary(report, error ? { error } : {}));
  return { round, done, left, stop, error };
}

/* ISRC des titres enrichis avant la colonne (SQL v26) : Deezer seul, rapide
 * (limite Deezer : 50 requêtes / 5 s). "" = Deezer n'en a pas. */
export async function backfillIsrc(budgetMs = 20e3, dl = Infinity) {
  const start = Date.now();
  const sb = getSupabaseAdmin();
  const todo = await pendingWorks((q) => q.is("isrc", null));
  let done = 0;
  for (const [workId, id] of todo) {
    if (Date.now() - start > budgetMs || dl - Date.now() < 3e3) break;
    const t = await fetch(`https://api.deezer.com/track/${id}`, { cache: "no-store", signal: AbortSignal.timeout(Math.min(10e3, Math.max(1e3, dl - Date.now()))) }).then((r) => r.json()).catch(() => null);
    if (t?.error?.code === 4) { await sleep(5000); continue; } // quota Deezer : on patiente
    if (!t) continue;
    await sb.from("jukebox_works").update({ isrc: t.isrc || "" }).eq("id", workId).is("isrc", null);
    done++;
    await sleep(120);
  }
  return { done, left: Math.max(0, todo.length - done) };
}

/* Correction à la main (super-admin) : année, français ou non ; appliquée
 * à toutes les versions (modes) du titre. */
export async function editSongMeta(key, patch) {
  const p = parseKey(key);
  if (!p) return;
  const row = {};
  if (!("year" in patch) && !("fr" in patch)) return;
  row.enriched_at = new Date().toISOString(); // plus d'enrichissement auto
  // année choisie à la main, ou « inconnue » (décidé) : plus jamais vérifiée ; vidée : pas encore
  // décidée (reste dans « Année ou langue manquante », revérifiée la nuit)
  const year = patch.year === "unknown" ? null : yearOf(patch.year);
  if ("year" in patch) Object.assign(row, { year, year_suggest: null, year_suggest_src: year || patch.year === "unknown" ? "manual" : null, year_checked_at: year || patch.year === "unknown" ? row.enriched_at : null });
  if ("fr" in patch) row.fr = typeof patch.fr === "boolean" ? patch.fr : null;
  await updateWork(p.workId, row); // la chanson : toutes ses versions
}

/* ---------- Années à vérifier ----------
 * Année la plus ancienne connue de MusicBrainz, par ISRC et par artiste +
 * titre (score ≥ 90) : { year, src } ou null. */
async function earliestYear({ isrc, artist, title }, dl = Infinity) {
  let best = null;
  if (isrc) {
    const d = await mb(`isrc/${encodeURIComponent(isrc)}`, dl);
    for (const r of d?.recordings || []) {
      const y = yearOf(r["first-release-date"]);
      if (y && (!best || y < best.year)) best = { year: y, src: "MusicBrainz (ISRC)" };
    }
  }
  if (title && artist) {
    const d = await mb(`recording?query=${encodeURIComponent(`recording:"${esc(title)}" AND artist:"${esc(artist)}"`)}&limit=25`, dl);
    for (const r of d?.recordings || []) {
      if (Number(r.score) < 90) continue;
      const y = yearOf(r["first-release-date"]);
      if (y && (!best || y < best.year)) best = { year: y, src: `MusicBrainz (artiste + titre${r.disambiguation ? ` : ${r.disambiguation}` : ""})` };
    }
  }
  return best;
}

/* Wikidata : date de publication (P577) de la chanson dont l'interprète
 * (P175) correspond — ce sont les dates de Wikipédia. Plusieurs fiches
 * (single, rééditions…) : la plus ancienne. null si la chanson n'y est pas. */
const WD_UA = { "User-Agent": UA, Accept: "application/json" };
async function wd(params, dl = Infinity) {
  const res = await fetch(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ ...params, format: "json" })}`, {
    cache: "no-store", headers: WD_UA, signal: signal(dl, 15e3),
  });
  if (!res.ok) throw new Error(`wikidata ${res.status}`);
  return res.json();
}
export async function wikidataYear(artist, title, dl = Infinity) {
  if (!artist || !title) return null;
  const ids = [];
  for (const language of ["en", "fr"]) {
    const d = await wd({ action: "wbsearchentities", search: title, language, type: "item", limit: "10" }, dl);
    for (const r of d.search || []) if (!ids.includes(r.id)) ids.push(r.id);
  }
  if (!ids.length) return null;
  const ents = (await wd({ action: "wbgetentities", ids: ids.slice(0, 50).join("|"), props: "claims" }, dl)).entities || {};
  const cands = [];
  const perf = new Set();
  for (const e of Object.values(ents)) {
    const ps = (e.claims?.P175 || []).map((x) => x.mainsnak?.datavalue?.value?.id).filter(Boolean);
    const ys = (e.claims?.P577 || []).map((x) => yearOf(String(x.mainsnak?.datavalue?.value?.time || "").slice(1))).filter(Boolean);
    if (ps.length && ys.length) { cands.push({ ps, year: Math.min(...ys) }); ps.forEach((p) => perf.add(p)); }
  }
  if (!cands.length) return null;
  const labels = (await wd({ action: "wbgetentities", ids: [...perf].slice(0, 50).join("|"), props: "labels|aliases", languages: "en|fr" }, dl)).entities || {};
  const names = (p) => [...Object.values(labels[p]?.labels || {}), ...Object.values(labels[p]?.aliases || {}).flat()].map((l) => l.value);
  const years = cands.filter((c) => c.ps.some((p) => names(p).some((n) => sameArtist(n, artist)))).map((c) => c.year);
  return years.length ? Math.min(...years) : null;
}

/* Chansons enrichies pas encore vérifiées : une autre année est PROPOSÉE
 * (year_suggest), à confirmer dans le super-admin. Wikidata d'abord (les
 * dates de Wikipédia : toute différence est proposée) ; sinon MusicBrainz,
 * seulement 2 ans plus tôt ou davantage (± 1 an : sortie de l'album ou du
 * single, souvent du bruit). Une fois par chanson ; jamais une année choisie
 * à la main (year_suggest_src = « manual »). */
export async function checkYears(budgetMs = 45e3, dl = Date.now() + budgetMs + 8e3) {
  const start = Date.now();
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.from("jukebox_works").select("id,label,artist_fix,title_fix,isrc,year,year_suggest_src")
    .not("enriched_at", "is", null).is("year_checked_at", null).limit(1000);
  if (error) throw error;
  let done = 0, suggested = 0;
  for (const w of data || []) {
    if (Date.now() - start > budgetMs || dl - Date.now() < 5e3) break;
    const text = songText(w);
    const title = cleanTitle(text.title).trim();
    let sug = null;
    try {
      const wy = await wikidataYear(text.artist, title, dl).catch((e) => { if (e?.message === DEADLINE) throw e; return null; });
      if (wy) sug = wy !== w.year ? { year: wy, src: "Wikidata (Wikipédia)" } : null;
      else {
        const best = await earliestYear({ isrc: w.isrc, artist: text.artist, title }, dl);
        sug = best && (w.year == null || best.year <= w.year - 2) ? best : null;
      }
    } catch (e) {
      if (dl - Date.now() < 5e3) break; // échéance : chanson reprise au prochain passage
      console.error("jukebox year check:", w.id, e.message);
      await sleep(3000);
      continue;
    }
    if (w.year_suggest_src === "manual") sug = null;
    await sb.from("jukebox_works").update({
      year_checked_at: new Date().toISOString(),
      ...(sug ? { year_suggest: sug.year, year_suggest_src: sug.src } : {}),
    }).eq("id", w.id);
    done++;
    if (sug) suggested++;
  }
  return { done, suggested, left: Math.max(0, (data || []).length - done) };
}
export async function yearsToCheck() {
  const { count } = await getSupabaseAdmin().from("jukebox_works").select("id", { count: "exact", head: true })
    .not("enriched_at", "is", null).is("year_checked_at", null);
  return count || 0;
}

/* Année proposée : acceptée (devient l'année) ou refusée (plus reproposée). */
export async function answerYear(key, accept) {
  const p = parseKey(key);
  if (!p) return;
  const { data: w } = await getSupabaseAdmin().from("jukebox_works").select("year_suggest").eq("id", p.workId).maybeSingle();
  await updateWork(p.workId, {
    ...(accept && w?.year_suggest ? { year: w.year_suggest } : {}),
    year_suggest: null, year_suggest_src: "manual", // décidé : plus reproposé
  });
}
