/*
 * Jukebox — statistiques durables (SERVEUR uniquement, SQL v47).
 *  - jukebox_stats_daily : une ligne par jour (heure de Paris), écrite la nuit
 *    à partir des titres, du journal, des demandes et des codes. Les soirées
 *    supprimées ensuite restent comptées. La première nuit reprend tout
 *    l'historique encore présent ; le jour en cours est calculé en direct.
 *  - jukebox_misses : titres demandés en soirée restés sans vidéo
 *    (introuvables sur YouTube, ou hors catalogue quand la recherche est coupée).
 *  - classements des chansons (écoutes, zappés), couverture du catalogue,
 *    blind test (chansons trop faciles / trop dures).
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { songText } from "@/lib/jukebox";
import { catalog } from "@/lib/jukeboxCatalog";
import { blindStats } from "@/lib/jukeboxBlindServer";
import { ytUsage, ytUsageHistory } from "@/lib/jukeboxAdmin";
import { legacyStatusCounts } from "@/lib/jukeboxServer";
import { proposedKeys } from "@/lib/jukeboxChanges";
import { reportedKeys } from "@/lib/jukeboxReports";

const sb = () => getSupabaseAdmin();
const DAY = 864e5;
const INCIDENTS = ["player_error", "stuck", "retry_next", "false_end", "duplicate_tab", "autoplay_blocked"];
const missingTable = (e) => e && (e.code === "42P01" || e.code === "PGRST205" || e.code === "42703");

/* Jour de Paris (AAAA-MM-JJ) d'une date. */
export const parisDay = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/* Toutes les lignes d'une requête, 1000 par 1000. */
async function allRows(query, max = 200000) {
  const out = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/* ---------- Calcul des jours ---------- */

const emptyDay = () => ({
  v: 1, created: 0, createdWithCode: 0, played: 0, skipped: 0, addsGuest: 0, addsOrg: 0, addsBlind: 0, guests: 0,
  incidents: {}, blind: { games: 0, answers: 0, found: 0 }, requests: { received: 0, approved: 0, rejected: 0 }, codes: 0, sessions: [],
});

/* Stats des jours [first, last] (jours de Paris) à partir des données encore présentes. */
export async function computeDays(first, last) {
  const from = new Date(Date.parse(`${first}T00:00:00Z`) - 2 * 3600e3).toISOString(); // marge : décalage horaire de Paris
  const to = new Date(Date.parse(`${last}T23:59:59Z`)).toISOString();
  const inRange = (t) => { if (!t) return null; const d = parisDay(t); return d >= first && d <= last ? d : null; };
  const [sessions, tracks, events, answers, requests, codes] = await Promise.all([
    allRows(() => sb().from("jukebox_sessions").select("id,code,name,created_at,options").order("id")),
    allRows(() => sb().from("jukebox_tracks").select("id,session_id,status,participant_id,author,created_at,played_at,duration")
      .or(`created_at.gte.${from},played_at.gte.${from}`).lte("created_at", to).order("id")),
    allRows(() => sb().from("jukebox_events").select("id,session_id,at,kind").gte("at", from).lte("at", to)
      .in("kind", [...INCIDENTS, "blind_start"]).order("id")).catch(() => []),
    allRows(() => sb().from("jukebox_answers").select("id,created_at,artist_ok,title_ok").gte("created_at", from).lte("created_at", to).order("id")).catch(() => []),
    allRows(() => sb().from("jukebox_requests").select("id,created_at,handled_at,status").or(`created_at.gte.${from},handled_at.gte.${from}`).order("id")).catch(() => []),
    allRows(() => sb().from("jukebox_activations").select("id,created_at").gte("created_at", from).order("id")).catch(() => []),
  ]);
  const days = {};
  const dayOf = (d) => (days[d] ||= emptyDay());
  const sessById = new Map(sessions.map((s) => [s.id, s]));
  const per = {}; // « jour|soirée » → détail
  const perOf = (d, sid) => {
    const k = `${d}|${sid}`;
    if (!per[k]) {
      const s = sessById.get(sid);
      per[k] = { day: d, code: s?.code || "?", name: s?.name || "", org: s?.options?.organizer || null, played: 0, skipped: 0, adds: 0, guests: new Set(), inc: 0, first: Infinity, last: 0 };
    }
    return per[k];
  };

  for (const s of sessions) {
    const d = inRange(s.created_at);
    if (!d) continue;
    dayOf(d).created++;
    if (s.options?.activationId) dayOf(d).createdWithCode++;
  }
  for (const t of tracks) {
    const pid = String(t.participant_id || "");
    const blind = pid.startsWith("blind-");
    const org = !blind && (pid.startsWith("regie") || t.author === "Régie");
    const da = inRange(t.created_at);
    if (da && t.status !== "removed") {
      const p = perOf(da, t.session_id);
      if (blind) dayOf(da).addsBlind++;
      else if (org) { dayOf(da).addsOrg++; p.adds++; }
      else { dayOf(da).addsGuest++; p.adds++; p.guests.add(pid); }
    }
    const dp = inRange(t.played_at);
    if (dp && (t.status === "played" || t.status === "skipped")) {
      const p = perOf(dp, t.session_id);
      if (t.status === "played") { dayOf(dp).played++; p.played++; } else { dayOf(dp).skipped++; p.skipped++; }
      const at = Date.parse(t.played_at);
      p.first = Math.min(p.first, at);
      p.last = Math.max(p.last, at + (t.duration || 0) * 1000);
    }
  }
  for (const e of events) {
    const d = inRange(e.at);
    if (!d) continue;
    if (e.kind === "blind_start") { dayOf(d).blind.games++; continue; }
    const day = dayOf(d);
    day.incidents[e.kind] = (day.incidents[e.kind] || 0) + 1;
    perOf(d, e.session_id).inc++;
  }
  for (const a of answers) {
    const d = inRange(a.created_at);
    if (!d) continue;
    dayOf(d).blind.answers++;
    if (a.artist_ok || a.title_ok) dayOf(d).blind.found++;
  }
  for (const r of requests) {
    const d = inRange(r.created_at);
    if (d) dayOf(d).requests.received++;
    const h = inRange(r.handled_at);
    if (h && r.status === "approved") dayOf(h).requests.approved++;
    if (h && r.status === "rejected") dayOf(h).requests.rejected++;
  }
  for (const c of codes) { const d = inRange(c.created_at); if (d) dayOf(d).codes++; }
  for (const p of Object.values(per)) {
    const day = dayOf(p.day);
    day.sessions.push({
      code: p.code, name: p.name, org: p.org, played: p.played, skipped: p.skipped, adds: p.adds, guests: p.guests.size, inc: p.inc,
      min: p.last > p.first ? Math.round((p.last - p.first) / 60e3) : 0,
    });
  }
  for (const day of Object.values(days)) day.guests = day.sessions.reduce((n, s) => n + s.guests, 0);
  return days;
}

/* ---------- Tâche de nuit ---------- */

/* Écrit la veille (et l'avant-veille, au cas où la nuit précédente a manqué) ;
 * table vide : tout l'historique encore présent. */
export async function snapshotStats(now = Date.now()) {
  const today = parisDay(now);
  const yesterday = addDays(today, -1);
  const { data: last, error } = await sb().from("jukebox_stats_daily").select("day").order("day", { ascending: false }).limit(1);
  if (error) throw error;
  let first = addDays(yesterday, -1);
  if (!last?.length) first = await oldestDay(yesterday); // première fois : depuis la plus ancienne soirée encore présente
  else if (String(last[0].day) < first) first = addDays(String(last[0].day), 1); // nuits manquées
  if (first > yesterday) return { days: 0 };
  const days = await computeDays(first, yesterday);
  const rows = [];
  for (let d = first; d <= yesterday; d = addDays(d, 1)) rows.push({ day: d, data: days[d] || emptyDay(), updated_at: new Date().toISOString() });
  for (let i = 0; i < rows.length; i += 200) {
    const { error: e } = await sb().from("jukebox_stats_daily").upsert(rows.slice(i, i + 200));
    if (e) throw e;
  }
  return { days: rows.length, from: first, to: yesterday };
}

/* ---------- Lecture (onglet Stats) ---------- */

/* Jours de la période (null : tout) : lignes de la nuit + jours manquants
 * (aujourd'hui, veille pas encore écrite) calculés en direct. */
export async function statsRange(sinceDays = null, now = Date.now()) {
  const today = parisDay(now);
  const since = sinceDays ? addDays(today, -(sinceDays - 1)) : null;
  const { data, error } = await (since
    ? sb().from("jukebox_stats_daily").select("day,data").gte("day", since)
    : sb().from("jukebox_stats_daily").select("day,data")).order("day").limit(5000);
  if (error && !missingTable(error)) throw error;
  const days = (data || []).map((r) => ({ day: String(r.day), ...r.data }));
  const lastStored = days.length ? days[days.length - 1].day : null;
  // après la dernière ligne écrite : calculé en direct (3 jours au plus si la nuit a manqué ;
  // rien d'écrit encore : toute la période, sur les soirées encore présentes)
  const liveFrom = !lastStored ? since || await oldestDay(today) : addDays(lastStored, 1) < addDays(today, -3) ? addDays(today, -3) : addDays(lastStored, 1);
  const live = await computeDays(liveFrom, today);
  for (const [day, d] of Object.entries(live)) if (!since || day >= since) days.push({ day, live: true, ...d });
  days.sort((a, b) => a.day.localeCompare(b.day));
  return { days, today, ...(error ? { needSql: "v47" } : {}) };
}
async function oldestDay(today) {
  const { data } = await sb().from("jukebox_sessions").select("created_at").order("created_at").limit(1);
  return data?.[0] ? parisDay(data[0].created_at) : today;
}

/* Quota YouTube : jours archivés + jour en cours. */
export async function quotaHistory() {
  const [hist, cur] = await Promise.all([ytUsageHistory(), ytUsage().catch(() => null)]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  return [...hist.filter((h) => h.day !== today), ...(cur ? [{ day: today, ...cur, live: true }] : [])].slice(-400);
}

/* Clé d'une version (pour ouvrir la revue) de chaque chanson : paroles d'abord. */
async function keysOf(workIds) {
  const out = new Map();
  for (let i = 0; i < workIds.length; i += 200) {
    const { data } = await catalog("key,work_id,mode").in("work_id", workIds.slice(i, i + 200));
    for (const r of (data || []).sort((a, b) => (a.mode === "normal" ? -1 : 0) - (b.mode === "normal" ? -1 : 0)))
      if (!out.has(r.work_id)) out.set(r.work_id, r.key);
  }
  return out;
}

/* Chansons les plus jouées et les plus zappées (cumul depuis le début). */
export async function topSongs(limit = 30) {
  const cols = "id,label,artist_fix,title_fix,plays";
  const [played, skipped] = await Promise.all([
    sb().from("jukebox_works").select(cols).gt("plays", 0).order("plays", { ascending: false }).limit(limit),
    sb().from("jukebox_works").select(`${cols},skips`).gt("skips", 0).order("skips", { ascending: false }).limit(limit),
  ]);
  const rows = [...(played.data || []), ...(skipped.data || [])];
  const keys = await keysOf([...new Set(rows.map((w) => w.id))]);
  const shape = (w) => ({ id: w.id, key: keys.get(w.id) || null, ...songText(w), plays: w.plays || 0, skips: w.skips || 0 });
  return { played: (played.data || []).map(shape), skipped: skipped.error ? null : (skipped.data || []).map(shape) };
}

/* Couverture du catalogue et écoutes par décennie / langue (cache 10 min). */
let covCache = null;
export async function catalogCoverage() {
  if (covCache && Date.now() - covCache.at < 600e3) return covCache.value;
  const { data: cov, error: covError } = await Promise.resolve().then(() => sb().rpc("jukebox_coverage")).catch((e) => ({ error: e })); // SQL v48 : une requête
  if (!covError && cov) { covCache = { at: Date.now(), value: cov }; return cov; }
  const [works, versions] = await Promise.all([
    allRows(() => sb().from("jukebox_works").select("id,year,fr,plays").order("id"), 50000),
    allRows(() => catalog("work_id,mode,validated,no_clip,video_id,missing").in("mode", ["normal", "clip"]).order("key"), 50000),
  ]);
  const ok = new Set(), clip = new Set(), noClip = new Set();
  for (const v of versions) {
    if (v.validated && v.video_id && !v.missing) (v.mode === "clip" ? clip : ok).add(v.work_id);
    if (v.mode === "clip" && v.no_clip) noClip.add(v.work_id);
  }
  const decades = {}, langs = { fr: 0, intl: 0, unknown: 0 };
  for (const w of works) {
    const p = w.plays || 0;
    if (!p) continue;
    const dec = w.year ? `${Math.floor(w.year / 10) * 10}` : "?";
    decades[dec] = (decades[dec] || 0) + p;
    langs[w.fr === true ? "fr" : w.fr === false ? "intl" : "unknown"] += p;
  }
  const value = {
    songs: works.length, validated: ok.size, clip: clip.size, noClip: noClip.size,
    year: works.filter((w) => w.year).length, lang: works.filter((w) => w.fr != null).length, decades, langs,
  };
  covCache = { at: Date.now(), value };
  return value;
}

/* Blind test : chansons trop faciles / trop dures (au moins 5 réponses). */
export async function blindExtremes(limit = 10) {
  const stats = await blindStats().catch(() => ({}));
  const rows = Object.entries(stats).filter(([, s]) => s.n >= 5).map(([id, s]) => ({ id, n: s.n, found: s.found, rate: s.found / s.n }));
  const pick = [...rows].sort((a, b) => a.rate - b.rate || b.n - a.n).slice(0, limit);
  const easy = [...rows].sort((a, b) => b.rate - a.rate || b.n - a.n).slice(0, limit);
  const ids = [...new Set([...pick, ...easy].map((r) => r.id))];
  if (!ids.length) return { hard: [], easy: [], songs: rows.length };
  const { data } = await sb().from("jukebox_works").select("id,label,artist_fix,title_fix").in("id", ids);
  const keys = await keysOf(ids);
  const by = new Map((data || []).map((w) => [w.id, songText(w)]));
  const shape = (r) => ({ ...r, key: keys.get(r.id) || null, ...(by.get(r.id) || { artist: "", title: "?" }) });
  return { hard: pick.map(shape), easy: easy.map(shape), songs: rows.length };
}

/* ---------- Contrôle de nuit des compteurs des files ----------
 * Compteurs de la base (vue jukebox_open_points, SQL v49) comparés à l'ancien
 * calcul (règles en JavaScript) : un écart = une règle de la vue à corriger. */
export async function checkStatusCounts() {
  const { data: pts, error } = await sb().rpc("jukebox_point_counts");
  if (error) return { ok: true, skipped: "SQL v49 absent" };
  const [old, changes, reports] = await Promise.all([legacyStatusCounts(), proposedKeys(), reportedKeys()]);
  const want = { ...old, changes: changes.length, reports: reports.length };
  const got = { notfound: pts.notfound, noclip: pts.noclip, todo: pts.todo, missing: pts.missing, rerank: pts.rerank, blindq: pts.blindq, meta: pts.meta, yearq: pts.yearq, changes: pts.change, reports: pts.report };
  const diff = Object.keys(got).filter((k) => (Number(got[k]) || 0) !== (Number(want[k]) || 0)).map((k) => `${k} ${Number(got[k]) || 0}≠${Number(want[k]) || 0}`);
  return { ok: !diff.length, checked: Object.keys(got).length, ...(diff.length ? { diff: diff.join(", ") } : {}) };
}

/* « Tout traiter » : versions à revoir, chansons dans l'ordre d'urgence puis
 * les plus jouées, avec tous leurs points ouverts. null : SQL v49 absent. */
export async function openSongs(limit = 1000) {
  const { data, error } = await sb().rpc("jukebox_open_songs", { p_limit: limit });
  if (error) return null;
  return (data || []).map((r) => ({ key: r.key, kinds: r.kinds || [] }));
}

/* ---------- Titres demandés sans vidéo ---------- */

/* Noté au moment de l'échec d'un ajout ; jamais bloquant. reason :
 * notfound (rien sur YouTube) | blocked (hors catalogue, recherche coupée). */
export async function recordMiss(song, { reason, mode, session } = {}) {
  const id = Number(song?.deezerId);
  if (!(id > 0)) return;
  try {
    // SQL v48 : +1 en une opération ; sinon lecture puis écriture
    const { error: rpcError } = await Promise.resolve().then(() => sb().rpc("jukebox_miss_bump", { p_id: id, p_artist: song.channel || null, p_title: song.title || null,
      p_duration: song.duration || null, p_mode: mode || "normal", p_reason: reason, p_session: session || null })).catch((e) => ({ error: e }));
    if (!rpcError) return;
    const { data, error } = await sb().from("jukebox_misses").select("count,status").eq("deezer_id", id).maybeSingle();
    if (error) return; // table absente (SQL v47)
    const now = new Date().toISOString();
    await sb().from("jukebox_misses").upsert({
      deezer_id: id, artist: song.channel || null, title: song.title || null, duration: song.duration || null,
      mode: mode || "normal", reason, count: (data?.count || 0) + 1, last_session: session || null,
      status: data?.status === "queued" ? "queued" : "open", last_at: now, ...(data ? {} : { first_at: now }),
    });
  } catch (e) { /* stats facultatives */ }
}

export async function listMisses(limit = 100) {
  const { data, error } = await sb().from("jukebox_misses").select("deezer_id,artist,title,duration,mode,reason,count,last_session,last_at")
    .eq("status", "open").order("count", { ascending: false }).order("last_at", { ascending: false }).limit(limit);
  if (missingTable(error)) return null;
  if (error) throw error;
  return (data || []).map((r) => ({ deezerId: r.deezer_id, artist: r.artist, title: r.title, duration: r.duration, mode: r.mode, reason: r.reason, count: r.count, session: r.last_session, at: r.last_at }));
}

export async function setMisses(ids, status) {
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter((n) => n > 0).slice(0, 500);
  if (!list.length || !["queued", "dismissed"].includes(status)) return [];
  const { data, error } = await sb().from("jukebox_misses").update({ status }).in("deezer_id", list).select("deezer_id,artist,title,duration,mode");
  if (error) throw error;
  return data || [];
}
