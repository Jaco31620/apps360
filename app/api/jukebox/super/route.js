/*
 * Route SUPER-ADMIN du jukebox (en-tête x-jukebox-super requis).
 * - GET  : toutes les soirées (activité, compteurs, date de suppression),
 *          réglages, recherches YouTube du jour.
 *          ?songs=1&q=…&status=all|todo|ok|missing|blind|lyrics|suspect|dups&mode=…&lang=fr|intl|unknown&decade=1980&sort=added|plays|rank|year|alpha : mémoire des titres.
 *          ?stats=N : statistiques des N derniers jours (0 : tout), quota, classements, catalogue.
 *          ?open=1 : « Tout traiter » (versions à revoir, points ouverts de chacune).
 *          ?prefill=1 : file du pré-remplissage ; ?playlists=… : playlists Deezer.
 * - POST : { action, ... }
 *     settings { retentionDays?, creationMode?, defaultFeatures?, defaultOptions? }
 *     features { code, features } → fonctions permises pour un jukebox
 *     options { code, options } → valeurs de ses réglages (seulement celles qui changent)
 *     trimVideo { videoId, start, end, source? } → rognage de la vidéo (toutes soirées)
 *     trimSuggest { videoId, duration } → suggestion SponsorBlock { start, end, segments }
 *     changeAccept / changeReject { id } → proposition de vidéo faite en soirée (adoptée : validée)
 *     changeRevert { id } → revenir à la vidéo d'avant un changement
 *     actCreate { label, maxParties?, expiresAt?, features?, validDays? } → nouveau code d'activation
 *     actUpdate { id, label?, maxParties?, expiresAt?, revoked?, features?, resetUsed? }
 *     actDelete { id } → supprimer un code (les soirées créées restent)
 *     reqApprove { id, label?, maxParties?, expiresAt?, features?, partiesText, expiresText?, origin } → demande d'accès validée : code créé + e-mail
 *     reqReopen { id } → demande refusée remise en attente ; actResend { id, email?, origin, partiesText… } → code renvoyé par e-mail
 *     reqReject { id, notify? } / reqDelete { id } → demande refusée (e-mail si notify) / supprimée
 *     regie { code, reset?, logoutAll? } → code régie de la soirée (reset : nouveau code ; logoutAll : appareils déconnectés)
 *     sendAccess { code, to, origin } → accès organisateur envoyé par e-mail (adresse non gardée)
 *     prolong { code, days } → +N jours (rouvre si fermée)
 *     close { code, closed, noLimit? } → fermer tout de suite / rouvrir
 *     validity { code, days|null } → durée d'utilisation depuis la création (null : sans limite)
 *     photoAlbums { code, albums, start } → albums Clic-Clac reliés, et celui affiché au départ
 *     albumCreate { code } → album Clic-Clac créé pour ce jukebox et relié → { album: { id, code, name } }
 *     delete { code }  → supprimer une soirée
 *     forgetSong { key } → oublier une correspondance de la mémoire
 *     songVideos { key, fresh? } → autres vidéos possibles pour un titre mémorisé (fresh : cache ignoré, ~101 unités)
 *     replaceSong { key, videoId } → changer la vidéo retenue (repasse « à vérifier »)
 *     deezerSearch { q } / retargetSong { key, deezerId } → rattacher la ligne au bon titre Deezer
 *     manualSong { key, artist, title } → chanson absente de Deezer : texte saisi, fiches Deezer retirées
 *     blindSong { key, blind } → titre (dans ce mode) utilisable par le blind test
 *     blindDecide { key, level } → décision blind test de la chanson : 0 non, 1 oui, 2 difficile
 *     lyricsSong { key, lyrics } → la vidéo retenue affiche les paroles
     songMeta { key, year?, fr? } → corriger année / langue (toutes les versions du titre)
     enrich → enrichir des titres tout de suite (année, langue ; ~45 s par appel)
 *     validateSong { key, validated } → marquer la vidéo retenue comme vérifiée
 *     prefill { lines? | playlist?, modes[], blind? } (playlist : id ou lien Deezer)
 *     prefillEdit { keys[], op: "remove" | "top" } → retirer / traiter en premier → titres à pré-chercher (cron de 6 h)
 *     clearPrefill → vider la file de pré-remplissage
 *     missQueue / missDismiss { ids[] } → titres demandés sans vidéo (stats) : à pré-remplir / écartés
 *     password { current, next } → changer le mot de passe super-admin
 *                      (commun avec Clic-Clac)
 */
import { setAlbums, listAlbums, createAlbumFor } from "@/lib/jukeboxPhotosServer";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { withTrims, saveTrim, sponsorBlockTrim } from "@/lib/jukeboxTrim";
import { withReports, reportedKeys, closeReports } from "@/lib/jukeboxReports";
import { jobsState } from "@/lib/jukeboxJobs";
import { linkedVideos, linkedCount, addLink, ignoreLink } from "@/lib/jukeboxLinks";
import { withChanges, proposedKeys, acceptChange, rejectChange, revertChange, logChange, settleTitle } from "@/lib/jukeboxChanges";
import { listActivations, createActivation, updateActivation, deleteActivation, ActivationError } from "@/lib/jukeboxActivation";
import { listRequests, approveRequest, rejectRequest, deleteRequest, reopenRequest, resendActivation, sendAccessMail, RequestError } from "@/lib/jukeboxRequests";
import { isJukeboxSuper, loadConfig, saveConfig, sessionsWithActivity, ytUsage } from "@/lib/jukeboxAdmin";
import { setSongText, mergeSongs, ignoreDuplicates, exportSongs, importSongs } from "@/lib/jukeboxLibrary";
import { loadSession, regieOptions, songsCount, songStatusCounts, listSongs, withBlindStats, blindDecide, forgetSong, songCandidates, replaceSongVideo, validateSong, blindSong, lyricsSong, retargetSong, manualSong, deezerSearch, deezerPlaylistSearch, deezerPlaylistId, YoutubeError } from "@/lib/jukeboxServer";
import { changeMasterPassword } from "@/lib/clicclac/server";
import { ensureRegieCode, resetRegieCode } from "@/lib/jukeboxAccess";
import { normalizeBlind } from "@/lib/jukeboxBlind";
import { normalizeFeatures, normalizeMax, normalizeTheme, MAX_NAME_LEN, cleanValid, sessionEndsAt, morningAfter, ADMIN_RESERVE_MSG } from "@/lib/jukebox";
import { enrichSongs, enrichPending, enrichNight, editSongMeta, checkYears, yearsToCheck, answerYear } from "@/lib/jukeboxEnrich";
import { prefillState, prefillFromLines, prefillFromPlaylist, prefillItems, editPrefill, clearPrefill } from "@/lib/jukeboxPrefill";
import { logEvent, listEvents } from "@/lib/jukeboxEvents";
import { notify } from "@/lib/jukeboxLive";
import { likeStats } from "@/lib/jukeboxVotes";
import { getVersion, parseKey } from "@/lib/jukeboxCatalog";
import { withSiblings, searchVersion, copyVersion, songFacets, noClipSong, validateWithClip, markSongsChanged, adminReserveHit } from "@/lib/jukeboxServer";
import { scanVersions, scanState } from "@/lib/jukeboxClip";
import { runBackup, backupLast } from "@/lib/jukeboxBackup";
import { statsRange, quotaHistory, topSongs, catalogCoverage, blindExtremes, listMisses, setMisses, openSongs, checkStatusCounts } from "@/lib/jukeboxStats";
import { noteJob } from "@/lib/jukeboxJobs";
import { prefillSongs } from "@/lib/jukeboxPrefill";
import { compareSearch, compareCached } from "@/lib/jukeboxCompare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60; // pré-remplissage : jusqu'à 100 recherches Deezer
const BUILD = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || "dev"; // version en ligne


export async function GET(req) {
  if (!isJukeboxSuper(req)) return Response.json({ error: "Accès refusé." }, { status: 401 });
  try {
    const url = new URL(req.url);
    if (url.searchParams.get("prefill"))
      return Response.json({ items: await prefillItems() }, { headers: { "cache-control": "no-store" } });
    if (url.searchParams.get("playlists"))
      return Response.json({ playlists: await deezerPlaylistSearch(url.searchParams.get("playlists")) }, { headers: { "cache-control": "no-store" } });
    if (url.searchParams.get("events")) { // journal d'une soirée (code)
      const sess = await loadSession(url.searchParams.get("events"), { any: true });
      if (!sess) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
      return Response.json({ events: await listEvents(sess.id) }, { headers: { "cache-control": "no-store" } });
    }
    if (url.searchParams.get("facets")) { // nombre de titres par option des menus + total des filtres
      const params = Object.fromEntries(url.searchParams);
      const keys = params.status === "changes" ? await proposedKeys() : params.status === "reports" ? await reportedKeys() : undefined;
      return Response.json(await songFacets({ ...params, status: keys ? "all" : params.status, keys }), { headers: { "cache-control": "no-store" } });
    }
    if (url.searchParams.get("stats")) { // onglet Stats : jours de la période (0 : tout), quota, classements, catalogue
      const n = parseInt(url.searchParams.get("stats"), 10);
      const safe = (p) => p.catch((e) => { console.error("jukebox stats:", e?.message || e); return null; });
      const [range, quota, top, coverage, blind, misses] = await Promise.all([
        statsRange(n > 0 ? Math.min(n, 3660) : null), safe(quotaHistory()), safe(topSongs()), safe(catalogCoverage()), safe(blindExtremes()), safe(listMisses()),
      ]);
      return Response.json({ ...range, quota, top, coverage, blind, misses }, { headers: { "cache-control": "no-store" } });
    }
    if (url.searchParams.get("countsCheck")) { // 🌙 Nuit : contrôle des compteurs des files tout de suite
      const r = await checkStatusCounts().catch((e) => ({ ok: false, error: String(e?.message || e) }));
      await noteJob("counts", r.ok, r);
      return Response.json({ jobs: await jobsState() }, { headers: { "cache-control": "no-store" } });
    }
    if (url.searchParams.get("open")) { // « Tout traiter » : versions à revoir et leurs points ouverts (SQL v49)
      const items = await openSongs();
      if (!items) return Response.json({ error: "SQL v49 à appliquer." }, { status: 409 });
      return Response.json({ items }, { headers: { "cache-control": "no-store" } });
    }
    if (url.searchParams.get("likes")) // ❤️ J'aime cumulés par chanson (onglet Stats)
      return Response.json({ likes: await likeStats() }, { headers: { "cache-control": "no-store" } });
    if (url.searchParams.get("albums")) // albums Clic-Clac existants (écran commun : albums autorisés d'une soirée)
      return Response.json({ albums: await listAlbums() }, { headers: { "cache-control": "no-store" } });
    if (url.searchParams.get("links")) // vidéos ajoutées par lien, hors mémoire
      return Response.json(await linkedVideos(), { headers: { "cache-control": "no-store" } });
    if (url.searchParams.get("songCounts"))
      return Response.json({ ...(await songStatusCounts()), changes: (await proposedKeys()).length, reports: (await reportedKeys()).length, links: await linkedCount() }, { headers: { "cache-control": "no-store" } });
    if (url.searchParams.get("songs")) {
      const params = Object.fromEntries(url.searchParams);
      // titres précis (revue : titres sortis du filtre en cours de route)
      if (params.keys) { params.keys = params.keys.split(",").filter(Boolean).slice(0, 200); params.status = "all"; }
      let songs = params.status === "changes" // changements de vidéo proposés en soirée
        ? await listSongs({ ...params, status: "all", keys: await proposedKeys() })
        : params.status === "reports" // signalés par la régie
        ? await listSongs({ ...params, status: "all", keys: await reportedKeys() })
        : await listSongs(params);
      if (params.status !== "dups" && !params.keys) songs = await withSiblings(songs); // vue par chanson : ses autres versions
      await withTrims(songs, (t) => [t.mode]); // rognage de chaque version (propre à la version, sinon commun)
      await withChanges(songs); // propositions en attente, dernier changement
      await withReports(songs); // signalements de la régie en attente
      await withBlindStats(songs); // blind test : réponses des invités (trouvé par X sur Y)
      return Response.json({ songs }, { headers: { "cache-control": "no-store" } });
    }
    const [config, sessions, usage, songs, prefill, enrich] = await Promise.all([loadConfig(), sessionsWithActivity(), ytUsage().catch(() => ({ units: 0, searches: 0, videos: 0 })), songsCount(), prefillState(), enrichPending().catch(() => null)]);
    const clips = await scanState().catch(() => null); // versions manquantes (paroles, clips), dernier passage
    const years = await yearsToCheck().catch(() => null); // chansons dont l'année n'est pas encore vérifiée
    // null : table jukebox_activations absente (SQL v19 à appliquer)
    const activations = await listActivations().catch(() => null);
    const requests = await listRequests().catch(() => null); // null : SQL v23 à appliquer
    const night = await enrichNight().catch(() => null); // dernier enrichissement de nuit
    const backup = await backupLast().catch(() => null); // dernière sauvegarde du catalogue (R2)
    const proposals = (await proposedKeys()).length; // titres avec un changement de vidéo proposé
    const jobs = await jobsState().catch(() => null); // tâches de nuit : dernier passage de chacune
    return Response.json({
      build: BUILD, // version en ligne : la page signale qu'elle doit être rechargée
      jobs,
      config,
      searches: Math.floor(usage.units / 100), // équivalent en recherches (100 unités)
      ytUsage: usage,
      songs,
      prefill,
      enrich, // titres pas encore enrichis (année, langue)
      night,
      backup,
      clips,
      years,
      activations,
      requests,
      proposals,
      sessions: sessions.map(({ id, ...s }) => s),
    }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("jukebox super GET:", e);
    return Response.json({ error: "Chargement impossible." }, { status: 502 });
  }
}

export async function POST(req) {
  if (!isJukeboxSuper(req)) return Response.json({ error: "Accès refusé." }, { status: 401 });
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  try {
    switch (body?.action) {
      case "backupNow": // sauvegarde du catalogue tout de suite (remplace celle du jour)
        return Response.json(await runBackup({ force: true }));
      case "missQueue": { // titres demandés sans vidéo → file de pré-remplissage
        const rows = await setMisses(body.ids, "queued");
        const byMode = {};
        for (const r of rows) (byMode[r.mode || "normal"] ||= []).push({ deezerId: Number(r.deezer_id), channel: r.artist, title: r.title, duration: r.duration || 0 });
        let added = 0;
        for (const [mode, songs] of Object.entries(byMode)) added += (await prefillSongs(songs, [mode]))?.added || 0;
        return Response.json({ ok: true, added });
      }
      case "missDismiss":
        await setMisses(body.ids, "dismissed");
        return Response.json({ ok: true });
      case "settings":
        await saveConfig(body);
        return Response.json({ ok: true });
      case "compareSearch": { // ESSAI : API YouTube / page youtube.com, rien n'est écrit
        if (body.cached) return Response.json({ ok: true, rows: await compareCached(5) }); // sans quota
        const lines = (Array.isArray(body.lines) ? body.lines : []).map(String).slice(0, 5);
        return Response.json({ ok: true, rows: await compareSearch(lines) });
      }
      case "songVideos": {
        const d = await songCandidates(body.key, { reserve: await adminReserveHit(), fresh: !!body.fresh });
        if (!d) return Response.json({ error: "Titre introuvable." }, { status: 404 });
        return Response.json({ ok: true, ...d });
      }
      case "deezerSearch":
        return Response.json({ ok: true, results: await deezerSearch(String(body.q || "").slice(0, 200)) });
      case "retargetSong": {
        const r = await retargetSong(body.key, body.deezerId);
        if (typeof r === "string") return Response.json({ error: r }, { status: 422 });
        return Response.json({ ok: true, key: r.key });
      }
      case "manualSong": { // chanson absente de Deezer : artiste et titre saisis
        const r = await manualSong(body.key, body.artist, body.title);
        if (typeof r === "string") return Response.json({ error: r }, { status: 422 });
        return Response.json({ ok: true, key: r.key });
      }
      case "replaceSong": {
        const before = await getVersion(String(body.key || ""));
        const err = await replaceSongVideo(body.key, body.videoId);
        if (err) return Response.json({ error: err }, { status: 422 });
        if (before?.video_id && before.video_id !== body.videoId) // « pas de clip » sans vidéo : pas d'ancienne vidéo
          await logChange({ key: body.key, oldVideo: before.video_id, video: { id: body.videoId }, status: "applied", bySuper: true });
        await settleTitle(body.key, body.videoId); // points ouverts du titre fermés par ce choix
        return Response.json({ ok: true });
      }
      case "changeAccept":
      case "changeReject":
      case "changeRevert": {
        const fn = { changeAccept: acceptChange, changeReject: rejectChange, changeRevert: revertChange }[body.action];
        const err = await fn(body.id);
        if (err) return Response.json({ error: err }, { status: 422 });
        return Response.json({ ok: true });
      }
      case "blindSong":
        await blindSong(body.key, body.blind);
        return Response.json({ ok: true });
      case "addLink": { // vidéo ajoutée par lien → version d'une chanson de la mémoire
        const r = await addLink(body);
        if (r.error) return Response.json({ error: r.error }, { status: 422 });
        return Response.json({ ok: true, ...r });
      }
      case "ignoreLink":
        try { await ignoreLink(body.videoId); }
        catch (e) { return Response.json({ error: /jukebox_link_ignore/.test(e.message || "") ? "Appliquez d'abord le SQL v35." : e.message }, { status: 422 }); }
        return Response.json({ ok: true });
      case "closeReports": // signalements d'une version : traités ou refusés
        await closeReports(body.key, body.status);
        return Response.json({ ok: true });
      case "checkYears": // années à vérifier, à la main (≈ 45 s par appel ; relancé par le client jusqu'au bout)
        try { return Response.json({ ok: true, ...(await checkYears(45e3)), left: await yearsToCheck() }); }
        catch (e) { return Response.json({ error: /year_/.test(e.message || "") ? "Appliquez d'abord le SQL v32 (années à vérifier)." : e.message }, { status: 422 }); }
      case "answerYear":
        await answerYear(body.key, !!body.accept);
        return Response.json({ ok: true });
      case "blindDecide":
        try { await blindDecide(body.key, body.level); }
        catch (e) { return Response.json({ error: /blind_|difficulty/.test(e.message || "") ? "Appliquez d'abord le SQL v31 (décision blind test)." : e.message }, { status: 422 }); }
        return Response.json({ ok: true });
      case "lyricsSong":
        await lyricsSong(body.key, body.lyrics);
        return Response.json({ ok: true });
      case "songMeta":
        await editSongMeta(body.key, body);
        return Response.json({ ok: true });
      case "searchVersion": { // version manquante d'une chanson, cherchée tout de suite (1 recherche YouTube)
        if (await adminReserveHit()) return Response.json({ error: ADMIN_RESERVE_MSG }, { status: 429 });
        const err = await searchVersion(body.key, body.kind);
        return err ? Response.json({ error: err }, { status: 422 }) : Response.json({ ok: true });
      }
      case "copyVersion": { // même vidéo qu'une autre version (pas de clip officiel)
        const err = await copyVersion(body.key, body.kind);
        return err ? Response.json({ error: err }, { status: 422 }) : Response.json({ ok: true });
      }
      case "validateWithClip": { // revue : valider la version paroles + même vidéo en clip
        const err = await validateWithClip(body.key);
        if (err) return Response.json({ error: err }, { status: 422 });
        const row = await getVersion(String(body.key || "")).catch(() => null);
        await settleTitle(body.key, row?.video_id || null);
        return Response.json({ ok: true });
      }
      case "noClip": { // « 🚫 Pas de clip » (revue d'une version clip)
        const err = await noClipSong(body.key);
        if (!err) await settleTitle(body.key); // clip proposé refusé, signalements traités
        return err ? Response.json({ error: err }, { status: 422 }) : Response.json({ ok: true });
      }
      case "scanVersions": { // à la main : quelques versions manquantes sur le quota du jour (1 à 20)
        if (await adminReserveHit()) return Response.json({ error: ADMIN_RESERVE_MSG }, { status: 429 });
        const n = Math.max(1, Math.min(20, parseInt(body.max, 10) || 5));
        return Response.json({ ok: true, report: await scanVersions(50e3, n), clips: await scanState() });
      }
      case "enrich":
        return Response.json({ ok: true, ...(await enrichSongs(45e3)), pending: await enrichPending() });
      case "validateSong":
      {
        const err = await validateSong(body.key, body.validated);
        if (err) return Response.json({ error: err }, { status: 422 });
        if (body.validated) { // vidéo actuelle validée : signalements traités, autres propositions refusées
          const row = await getVersion(String(body.key || "")).catch(() => null);
          await settleTitle(body.key, row?.video_id || null);
        }
        return Response.json({ ok: true });
      }
      case "prefill": {
        if (body.playlist) {
          const id = await deezerPlaylistId(body.playlist);
          const r = id && await prefillFromPlaylist(id, body.modes, !!body.blind);
          if (!r) return Response.json({ error: "Playlist Deezer introuvable (vérifiez le lien, elle doit être publique)." }, { status: 404 });
          return Response.json({ ok: true, ...r });
        }
        return Response.json({ ok: true, ...(await prefillFromLines(body.lines, body.modes, !!body.blind)) });
      }
      case "prefillEdit":
        await editPrefill(body.keys, body.op);
        return Response.json({ ok: true });
      case "clearPrefill":
        await clearPrefill();
        return Response.json({ ok: true });
      case "songText":
        await setSongText(body.key, body.artist, body.title);
        return Response.json({ ok: true });
      case "mergeSongs": {
        const err = await mergeSongs(String(body.keep || ""), body.keys);
        if (err) return Response.json({ error: err }, { status: 422 });
        return Response.json({ ok: true });
      }
      case "ignoreDup":
        await ignoreDuplicates(body.keys);
        return Response.json({ ok: true });
      case "exportSongs":
        return Response.json({ ok: true, rows: await exportSongs() });
      case "importSongs":
        return Response.json({ ok: true, ...(await importSongs(body.rows)) });
      case "forgetSong": {
        // clip : seulement s'il est la dernière version de la chanson (sinon « 🚫 Pas de clip »)
        const p = parseKey(body.key);
        if (p?.kind === "clip") {
          const { count } = await getSupabaseAdmin().from("jukebox_versions").select("work_id", { count: "exact", head: true }).eq("work_id", p.workId).neq("kind", "clip");
          if (count) return Response.json({ error: "Cette chanson a d'autres versions : pour le clip, utilisez « 🚫 Pas de clip »." }, { status: 409 });
        }
        await settleTitle(body.key); // rien ne reste ouvert sur un titre oublié
        await forgetSong(body.key);
        return Response.json({ ok: true });
      }
      case "trimVideo":
        return Response.json({ ok: true, trim: await saveTrim(body.videoId, body) });
      case "trimSuggest":
        return Response.json({ ok: true, hint: await sponsorBlockTrim(body.videoId, body.duration) });
      case "actCreate":
        return Response.json({ ok: true, activation: await createActivation(body) });
      case "actUpdate":
        await updateActivation(body.id, body);
        return Response.json({ ok: true });
      case "reqApprove":
        return Response.json({ ok: true, ...(await approveRequest(body)) });
      case "reqReject":
        await rejectRequest(body);
        return Response.json({ ok: true });
      case "reqReopen":
        await reopenRequest(body.id);
        return Response.json({ ok: true });
      case "actResend": {
        // renvoyer le code par e-mail (adresse gardée sur le code, ou saisie)
        const a = (await listActivations()).find((x) => x.id === body.id);
        if (!a) return Response.json({ error: "Code introuvable." }, { status: 404 });
        const to = String(body.email || a.email || "").trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return Response.json({ error: "Adresse e-mail invalide." }, { status: 400 });
        if (to !== a.email) await updateActivation(a.id, { email: to });
        await resendActivation({ activation: a, to, origin: body.origin, partiesText: body.partiesText, expiresText: body.expiresText, validText: body.validText });
        return Response.json({ ok: true, email: to });
      }
      case "sendAccess": {
        const to = String(body.to || "").trim();
        if (to.length > 120 || !/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(to)) return Response.json({ error: "Adresse e-mail invalide." }, { status: 400 });
        const s = await loadSession(body.code, { any: true });
        if (!s) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
        try {
          await sendAccessMail({ to, origin: body.origin, code: s.code, name: s.name, regieCode: await ensureRegieCode(s) });
        } catch (e) {
          console.error("jukebox sendAccess:", e);
          return Response.json({ error: "E-mail non envoyé. Réessayez ou copiez le message." }, { status: 502 });
        }
        return Response.json({ ok: true, to });
      }
      case "reqDelete":
        await deleteRequest(body.id);
        return Response.json({ ok: true });
      case "actDelete":
        await deleteActivation(body.id);
        return Response.json({ ok: true });
      case "password": {
        const err = await changeMasterPassword(body.current, body.next);
        if (err) {
          await new Promise((r) => setTimeout(r, 600)); // ralentit les essais
          return Response.json({ error: err }, { status: 400 });
        }
        return Response.json({ ok: true });
      }
      case "regie":
      case "albumCreate":
      case "photoAlbums": { // écran commun : albums Clic-Clac autorisés pour la soirée + celui affiché au départ
        const s = await loadSession(body.code, { any: true });
        if (!s) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
        let photos, album;
        try {
          if (body.action === "albumCreate") ({ photos, album } = await createAlbumFor(s));
          else photos = await setAlbums(s, Array.isArray(body.albums) ? body.albums : [], body.start === "" ? "" : body.start || null);
        }
        catch (e) { if (e.status) return Response.json({ error: e.message }, { status: e.status }); throw e; }
        const { error } = await getSupabaseAdmin().from("jukebox_sessions").update({ options: { ...(s.options || {}), photos } }).eq("id", s.id);
        if (error) throw error;
        await Promise.all([logEvent(s.id, "setting", "Super-admin", { photos: photos ? photos.albums.map((x) => x.album).join(", ") + (photos.start ? ` (départ ${photos.start})` : " (aucun au départ)") : "aucun" }), notify(s.code, "session")]);
        return Response.json({ ok: true, ...(album ? { album } : {}) });
      }
      case "features":
      case "options":
      case "rename":
      case "validity":
      case "close":
      case "prolong":
      case "delete": {
        const s = await loadSession(body.code, { any: true });
        if (!s) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
        const sb = getSupabaseAdmin();
        // journal de la soirée + signal aux écrans (fermeture, fonctions, nom…)
        const superLog = async () => {
          if (body.action === "delete") return; // journal supprimé avec la soirée
          if (body.action === "regie" && !body.reset) return; // simple lecture du code
          const data = body.action === "prolong" ? { days: parseInt(body.days, 10) || 1 }
            : body.action === "close" ? { closed: body.closed ? "fermé" : "rouvert" }
            : body.action === "validity" ? { days: cleanValid(body.days) || "sans limite" }
            : body.action === "options" ? { options: Object.keys(body.options || {}).join(", ") }
            : body.action === "rename" ? { name: String(body.name || "").slice(0, 60) }
            : body.action === "regie" ? { logoutAll: body.logoutAll ? "oui" : null } : null;
          await Promise.all([logEvent(s.id, `super_${body.action}`, "Super-admin", data), body.action !== "regie" && notify(s.code, "session")]);
        };
        if (body.action === "features") {
          const options = { ...(s.options || {}), features: normalizeFeatures(body.features, normalizeFeatures(s.options?.features)) };
          const { error } = await sb.from("jukebox_sessions").update({ options }).eq("id", s.id);
          if (error) throw error;
          await superLog();
          return Response.json({ ok: true });
        }
        if (body.action === "options") {
          // valeurs des réglages (celles qui changent) : appliquées même figées pour l'organisateur
          const o = body.options && typeof body.options === "object" ? body.options : {};
          const options = regieOptions(o, s.options || {});
          if ("palette" in o) options.theme = normalizeTheme({ ...s.options?.theme, palette: o.palette });
          if (o.blind && typeof o.blind === "object") {
            const { mode, reveal, after, lang, hard } = normalizeBlind({ ...s.options?.blind, ...o.blind });
            options.blind = { ...s.options?.blind, mode, reveal, after, lang, hard };
          }
          const { error } = await sb.from("jukebox_sessions").update({ options, ...("maxPerParticipant" in o ? { max_per_participant: normalizeMax(o.maxPerParticipant) } : {}) }).eq("id", s.id);
          if (error) throw error;
          await superLog();
          return Response.json({ ok: true });
        }
        if (body.action === "prolong") {
          // +N jours : à partir de la fermeture prévue, ou d'aujourd'hui 8 h si déjà fermée ; rouvre la soirée
          const days = Math.max(1, Math.min(365, parseInt(body.days, 10) || 1));
          const end = sessionEndsAt(s);
          const base = end && end > Date.now() ? end : morningAfter(Date.now()) - 864e5;
          const options = { ...(s.options || {}), closesAt: base + days * 864e5 };
          delete options.closedAt;
          const { error } = await sb.from("jukebox_sessions").update({ options }).eq("id", s.id);
          if (error) throw error;
          await superLog();
          return Response.json({ ok: true, endsAt: options.closesAt });
        }
        if (body.action === "close") {
          // fermer tout de suite, ou rouvrir (noLimit : retire aussi la fermeture automatique dépassée)
          const options = { ...(s.options || {}) };
          if (body.closed) options.closedAt = Date.now();
          else { delete options.closedAt; if (body.noLimit) { delete options.validDays; delete options.closesAt; } }
          const { error } = await sb.from("jukebox_sessions").update({ options }).eq("id", s.id);
          if (error) throw error;
          await superLog();
          return Response.json({ ok: true });
        }
        if (body.action === "validity") {
          const options = { ...(s.options || {}) };
          delete options.retentionDays;
          delete options.closesAt; // nouveau délai : la prolongation éventuelle est remplacée
          if (cleanValid(body.days)) options.validDays = cleanValid(body.days); else delete options.validDays;
          const { error } = await sb.from("jukebox_sessions").update({ options }).eq("id", s.id);
          if (error) throw error;
          await superLog();
          return Response.json({ ok: true });
        }
        if (body.action === "rename") {
          const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LEN);
          if (!name) return Response.json({ error: "Nom vide." }, { status: 400 });
          const { error } = await sb.from("jukebox_sessions").update({ name }).eq("id", s.id);
          if (error) throw error;
          await superLog();
          return Response.json({ ok: true });
        }
        if (body.action === "delete") {
          const { error } = await sb.from("jukebox_sessions").delete().eq("id", s.id);
          if (error) throw error;
          await superLog();
          return Response.json({ ok: true });
        }
        // regie : code régie de la soirée (reset : nouveau code, logoutAll : appareils déconnectés)
        const regieCode = body.reset ? await resetRegieCode(s, !!body.logoutAll) : await ensureRegieCode(s);
        await superLog();
          return Response.json({ ok: true, regieCode });
      }
      default:
        return Response.json({ error: "Action inconnue." }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof RequestError) return Response.json({ error: e.message }, { status: 409 });
    if (e instanceof ActivationError) return Response.json({ error: e.message }, { status: 400 });
    if (e instanceof YoutubeError) return Response.json({ error: e.message }, { status: 503 });
    console.error("jukebox super POST:", e);
    return Response.json({ error: "Action impossible." }, { status: 502 });
  } finally {
    // compteurs des filtres (et doublons) à recalculer à la prochaine demande (egress Supabase)
    if (COUNT_ACTIONS.has(body?.action)) markSongsChanged({ dups: DUP_ACTIONS.has(body.action) });
  }
}

/* Actions qui changent les compteurs des filtres de la mémoire ; DUP_ACTIONS :
 * aussi les doublons (texte, vidéo, chansons ajoutées, fusionnées ou oubliées). */
const DUP_ACTIONS = new Set(["songText", "mergeSongs", "ignoreDup", "importSongs", "forgetSong", "replaceSong", "changeAccept",
  "changeRevert", "retargetSong", "addLink", "noClip", "searchVersion", "copyVersion", "validateWithClip", "prefill", "scanVersions"]);
const COUNT_ACTIONS = new Set([...DUP_ACTIONS, "changeReject", "blindSong", "ignoreLink", "closeReports", "checkYears", "answerYear",
  "blindDecide", "songMeta", "enrich", "validateSong", "prefillEdit", "clearPrefill"]);
