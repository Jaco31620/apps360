/*
 * Route serveur RÉGIE d'une soirée jukebox (en-tête x-jukebox-admin requis).
 * Body : { action, ... }
 *   open | close           → ouvrir / fermer les propositions
 *   max { max }            → titres en attente par participant (0 = illimité)
 *   searchMode { mode }    → recherche normale | paroles | karaoke
 *   options { screenQueue?, guestQueue?, fairQueue?, dedications?, votes?, authorReveal?, fade? } → file visible sur l'écran /
 *                            chez les invités, durée du fondu enchaîné
 *                            ; distance? → 📡 écoute à distance ouverte (« 🔊 Écouter ici » sur l'écran)
 *   photos { album?, on?, video? } → écran commun avec Clic-Clac : on = photos affichées ou coupées ; album affiché parmi ceux autorisés par le
 *                            super-admin (null = aucun ; un nouveau code : super-admin seulement, ajouté à la
 *                            liste), vidéo en vignette (true) ou son seul (false)
 *   name { name }          → renommer la soirée
 *   votesPodium { hide? }  → palmarès des ❤️ sur l'écran (quelques dizaines de secondes)
 *   votesReset             → nouveau palmarès (votes comptés à partir de maintenant)
 *   next { from, skip }    → titre suivant. `from` = id du titre que la régie
 *                            croit en cours (null si aucun) : si ce n'est plus
 *                            le cas, rien ne bouge (double appel, 2e onglet…)
 *   playback { id, pos, playing, volume } → état de lecture de la régie (pour
 *                            l'écran et la télécommande), horodaté par le serveur
 *   command { type, value } → ordre de la télécommande à la régie :
 *                            pause | play | volume (0-100)
 *   playnow { id }         → lancer tout de suite un titre de la file (le titre
 *                            en cours est interrompu)
 *   move { id, dir }       → up | down | top dans la file
 *   clearDedication { id } → effacer la dédicace d'un titre (modération)
 *   videos { id }          → autres vidéos possibles pour ce titre (« Mauvaise vidéo ? »)
 *   replaceVideo { id, videoId } → changer la vidéo d'un titre (en attente ou en
 *                            cours) et corriger la mémoire des titres
 *   reportInfo { id }      → version du catalogue de ce titre (libellés de 🚩 Signaler)
 *   report { id, reasons, comment } → signaler un problème sur la vidéo (super-admin, plus tard)
 *   remove { id }          → retirer un titre en attente
 *   reset                  → vider la file (titre en cours compris ; l'historique reste)
 *   theme { palette?, title?, message? } → thème de la soirée (fonction « thème »)
 *   logo { dataUrl | null } → logo du thème (image ≤ 400 Ko, en data URL)
 *   blind { on?, mode?, auto?, reveal?, after? } → blind test (fonction « blind test »)
 *   blindReveal            → dévoiler le titre en cours
 *   blindAccept { participantId, name, part } → accepter l'artiste ou le titre d'un invité
 *   blindReset             → remettre les scores à zéro
 *   history                → titres joués (fonction « historique »)
 *   replay { id }          → remettre un titre joué en fin de file
 *   clearHistory           → effacer l'historique
 *   delete                 → supprimer la soirée
 *   access                 → code régie et appareils autorisés
 *   joinPass               → passe à usage unique pour ajouter un appareil (QR, 10 min)
 *   revokeDevice { id }    → retirer un appareil
 *   regieCode { logoutAll } → nouveau code régie (appareils déconnectés si logoutAll)
 *   log { kind, detail }   → incident du lecteur (journal de la soirée)
 *   handoff { to: "screen", screen } → 📡 faire jouer la musique par cet écran « Diffuser » (identifiant
 *                            public de l'écran) : il la reprend dans les HANDOFF_MS (voir speakerAccess)
 *   screenName { screen, name } → nom d'un écran dans la liste de l'organisateur ("" : nom deviné)
 * Écran « Diffuser » qui joue la musique (en-tête x-jukebox-screen, sans accès régie) : seulement
 * playback, next et log (SPEAKER_ACTIONS) ; s'il n'est plus le lecteur, playback répond { ok: false, owner }.
 * Chaque action réussie est notée au journal (lib/jukeboxEvents) et signalée
 * aux écrans en temps réel (lib/jukeboxLive).
 */
import { tooMany } from "@/lib/jukeboxRate";
import { logEvent, actorOf } from "@/lib/jukeboxEvents";
import { notify } from "@/lib/jukeboxLive";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { soireeVideoChange } from "@/lib/jukeboxChanges";
import { createReport, versionOfTrack } from "@/lib/jukeboxReports";
import { isJukeboxSuper } from "@/lib/jukeboxAdmin";
import { adminAccess, speakerAccess, screenIdOf, SPEAKER_ACTIONS, ensureRegieCode, listDevices, createJoinPass, revokeDevice, resetRegieCode } from "@/lib/jukeboxAccess";
import { catalogOnly, markSongsChanged } from "@/lib/jukeboxServer";
import { loadSession, publicSession, regieOptions, songAlternatives, findSongKey, rememberSong, ytVideo, REJECT_MESSAGES, YoutubeError } from "@/lib/jukeboxServer";
import { MAX_NAME_LEN, MAX_LOGO_BYTES, normalizeMax, normalizeMode, normalizeTheme, allowedModes, unlockedOptions, HANDOFF_MS, PLAYER_ALIVE_MS } from "@/lib/jukebox";
import { normalizeBlind } from "@/lib/jukeboxBlind";
import { proposeClip } from "@/lib/jukeboxClip";
import { advanceTrack } from "@/lib/jukeboxAdvance";
import { sessionBlind, topUpBlind, dropBlindPicks, acceptAnswer, playPos, AUTO_PID } from "@/lib/jukeboxBlindServer";
import { metered } from "@/lib/usageMeter";
import { loadAlbum } from "@/lib/clicclac/server";
import { photosOf } from "@/lib/jukeboxPhotos";
import { setAlbums } from "@/lib/jukeboxPhotosServer";

// soirée limitée au catalogue : « changer de vidéo » et « Proposer le clip » refusés (décision 22/11)
const CATALOG_ONLY_FIX = "Jukebox limité au catalogue : signalez le problème (🚩), il sera corrigé dans le catalogue.";

export const runtime = "nodejs";

async function POST_(req, { params }) {
  const receivedAt = Date.now(); // horodatage de `playback` : avant tout accès base
  const { code } = await params;
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }

  try {
    const s = await loadSession(code, { any: isJukeboxSuper(req) }); // super-admin : aussi une soirée fermée
    if (!s) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
    const access = await adminAccess(req, s);
    let speaker = null; // écran « 📡 Diffuser » qui joue la musique : droits de lecteur seulement
    if (!access.ok) {
      speaker = SPEAKER_ACTIONS.includes(body?.action) ? speakerAccess(req, s, HANDOFF_MS) : null;
      if (!speaker) {
        // écran qui n'est plus le lecteur (l'organisateur a choisi un autre appareil) : il se coupe
        if (body?.action === "playback" && screenIdOf(req.headers.get("x-jukebox-screen")))
          return Response.json({ ok: false, owner: s.playback?.player || { id: "", kind: "pc" } });
        return Response.json({ error: "Accès refusé." }, { status: 401 });
      }
    }

    // identifiant de titre (uuid) : refusé proprement plutôt qu'une erreur base
    if (body?.action !== "playback" && body?.id !== undefined && !/^[0-9a-f-]{36}$/i.test(String(body.id)))
      return Response.json({ error: "Titre introuvable." }, { status: 404 });

    const sb = getSupabaseAdmin();
    const update = (patch) => sb.from("jukebox_sessions").update(patch).eq("id", s.id);
    const tracks = () => sb.from("jukebox_tracks");
    const queued = async () => {
      const { data, error } = await tracks().select("id,position")
        .eq("session_id", s.id).eq("status", "queued").order("position");
      if (error) throw error;
      return data;
    };
    let res = { error: null };
    // journal + signal temps réel après une action réussie
    const actor = actorOf(req, { isSuper: isJukeboxSuper(req) });
    let ev = null; // { kind, data } noté au journal
    let live = "queue"; // signal aux écrans (null : rien n'a changé pour eux)
    const after = () => Promise.all([ev && logEvent(s.id, ev.kind, actor, ev.data), live && notify(s.code, live)]);
    // `playback` (lecteur qui joue le son, position, renvoi vers la télé) : écrit
    // par plusieurs appareils à la fois → mise à jour conditionnelle (version `v`)
    // recalculée sur la valeur relue en cas de conflit. make(prev) → nouvel état
    // ou Response (refus).
    const casPlayback = async (make) => {
      let prev = s.playback || null;
      for (let i = 0; i < 4; i++) {
        const next = make(prev);
        if (next instanceof Response) return { response: next };
        let q = sb.from("jukebox_sessions").update({ playback: { ...next, v: (Number(prev?.v) || 0) + 1 } }).eq("id", s.id);
        q = !prev ? q.is("playback", null) : prev.v != null ? q.eq("playback->>v", String(prev.v)) : q.eq("playback->>at", String(prev.at));
        const { data, error } = await q.select("id");
        if (error) return { error };
        if (data?.length) return { next, prev };
        const { data: row, error: e2 } = await sb.from("jukebox_sessions").select("playback").eq("id", s.id).maybeSingle();
        if (e2) return { error: e2 };
        prev = row?.playback || null;
      }
      // conflits répétés (ou filtre JSON refusé) : écriture simple, comme avant
      const next = make(prev);
      if (next instanceof Response) return { response: next };
      const { error } = await update({ playback: { ...next, v: (Number(prev?.v) || 0) + 1 } });
      return error ? { error } : { next, prev };
    };

    switch (body?.action) {
      case "open":
      case "close":
        res = await update({ status: body.action === "open" ? "open" : "closed" });
        ev = { kind: body.action === "open" ? "adds_open" : "adds_blocked" }; live = "session";
        break;
      case "max":
        res = await update({ max_per_participant: normalizeMax(body.max) });
        ev = { kind: "setting", data: { max: normalizeMax(body.max) } }; live = "session";
        break;
      case "searchMode":
        if (!allowedModes(s.options?.features).includes(normalizeMode(body.mode)))
          return Response.json({ error: "Cette version n'est pas proposée pour ce jukebox." }, { status: 403 });
        res = await update({ options: { ...(s.options || {}), searchMode: normalizeMode(body.mode) } });
        ev = { kind: "setting", data: { searchMode: normalizeMode(body.mode) } }; live = "session";
        break;
      case "options": {
        const { searchMode, ...sent } = body; // le mode a sa propre action
        const rest = unlockedOptions(sent, s.options?.features); // réglages figés par le super-admin : ignorés
        res = await update({ options: regieOptions(rest, s.options || {}) });
        ev = { kind: "setting", data: { options: Object.keys(rest).filter((k) => k !== "action").join(", ") } }; live = "session";
        break;
      }
      case "name": {
        const name = String(body.name || "").trim().slice(0, MAX_NAME_LEN);
        if (!name) return Response.json({ error: "Nom vide." }, { status: 400 });
        res = await update({ name });
        ev = { kind: "rename", data: { name } }; live = "session";
        break;
      }
      case "votesPodium": // palmarès des ❤️ affiché sur l'écran (PALMARES_SHOW_MS)
        if (!s.options?.votes) return Response.json({ error: "Votes non activés." }, { status: 409 });
        res = await update({ options: { ...(s.options || {}), votesShowAt: body.hide ? 0 : Date.now() } });
        ev = body.hide ? null : { kind: "votes_podium" }; live = "session";
        break;
      case "votesReset": // « 🔄 Nouveau palmarès » : votes comptés à partir de maintenant (rien n'est effacé)
        if (!s.options?.votes) return Response.json({ error: "Votes non activés." }, { status: 409 });
        res = await update({ options: { ...(s.options || {}), votesSince: Date.now() } });
        ev = { kind: "votes_reset" }; live = "session";
        break;
      case "next": {
        const r = await advanceTrack(s, { from: body.from || null, skip: !!body.skip });
        if (!r) { live = null; break; }
        ev = r.ev;
        break;
      }
      case "playback": {
        const pos = Number(body.pos);
        if (typeof body.id !== "string" || !Number.isFinite(pos) || pos < 0 || pos > 86400)
          return Response.json({ error: "Position invalide." }, { status: 400 });
        const volume = Math.min(100, Math.max(0, Math.round(Number(body.volume))));
        // Un seul lecteur à la fois (télé ou ordinateur) : `player` = appareil qui
        // joue le son. Un autre lecteur ne peut le remplacer qu'en le demandant
        // (claim : « Prendre le son ici ») ; sinon son état est ignoré et il
        // apprend qui joue (il se coupe). Lecteur muet depuis PLAYER_ALIVE_MS : place libre.
        const me = speaker ? { id: `s-${speaker.id}`, kind: "screen" } // écran « Diffuser » : son identifiant, jamais un autre
          : body.player && typeof body.player.id === "string"
            ? { id: body.player.id.slice(0, 40), kind: ["tv", "screen"].includes(body.player.kind) ? body.player.kind : "pc" } : null;
        const r = await casPlayback((prev) => {
          const holder = prev?.player || null;
          const alive = !!prev && receivedAt - (Number(prev.at) || 0) < PLAYER_ALIVE_MS;
          if (me && holder && holder.id !== me.id && alive && !body.claim)
            return Response.json({ ok: false, owner: holder });
          const player = me ? { ...me, since: body.claim || !holder || holder.id !== me.id ? receivedAt : holder.since } : holder;
          // demande « renvoyer le son sur la télé » gardée HANDOFF_MS (jusqu'à ce qu'une télé le prenne)
          const ho = prev?.handoff;
          const handoff = ho && !body.claim && receivedAt - (Number(ho.at) || 0) < HANDOFF_MS ? { handoff: ho } : {};
          return { id: body.id, pos, playing: !!body.playing, at: receivedAt, ...(Number.isFinite(volume) ? { volume } : {}), ...(player ? { player } : {}), ...handoff };
        });
        if (r.response) return r.response;
        if (r.error) { res = r; break; }
        // signal temps réel seulement si quelque chose a changé (pas pour un simple signe de vie :
        // chaque signal fait relire l'état complet par tous les écrans abonnés)
        const was = r.prev, nx = r.next;
        const drift = was && was.id === nx.id ? Math.abs(nx.pos - ((Number(was.pos) || 0) + (was.playing ? (nx.at - (Number(was.at) || 0)) / 1000 : 0))) : Infinity;
        const owner = (x) => `${x?.player?.id || ""}|${x?.player?.since || ""}`;
        if (!was || was.id !== nx.id || !!was.playing !== nx.playing || was.volume !== nx.volume || owner(was) !== owner(nx) || drift > 2.5
          || receivedAt - (Number(was.at) || 0) >= PLAYER_ALIVE_MS) live = "playback"; // lecteur revenu après une absence
        if (r.next.player && r.next.player.since === receivedAt) { // le son vient d'être pris
          const device = r.next.player.kind === "tv" ? "télé" : r.next.player.kind === "screen" ? "écran" : "ordinateur";
          // même appareil qu'avant (page rechargée, relancée) : noté à part, le journal ne montre
          // en « Son pris sur » que les vrais changements d'appareil
          ev = was?.player?.id && was.player.id === r.next.player.id
            ? { kind: "player_reload", data: { device } }
            : { kind: "sound", data: { device, claim: body.claim ? "oui" : null } };
        }
        await after();
        return Response.json({ ok: true, since: r.next.player?.since ?? null });
      }
      case "handoff": { // 📡 écran « Diffuser » choisi par l'organisateur pour jouer la musique (même sans lecteur en cours)
        if (body.to !== "screen" || !/^[a-f0-9]{12}$/.test(String(body.screen || "")))
          return Response.json({ error: "Choisissez l'écran dans 📡 Écrans ouverts (page Organiser)." }, { status: 400 });
        const r = await casPlayback((prev) => ({ ...(prev || {}), handoff: { to: "screen", id: body.screen, at: receivedAt } }));
        if (r.error) res = r;
        ev = { kind: "handoff", data: { to: "écran" } }; live = "playback";
        break;
      }
      case "screenName": { // nom d'un écran « Diffuser » dans la liste de l'organisateur
        if (!/^[a-f0-9]{12}$/.test(String(body.screen || ""))) return Response.json({ error: "Écran inconnu." }, { status: 400 });
        const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
        const names = { ...(s.options?.screenNames || {}) };
        delete names[body.screen];
        if (name) names[body.screen] = name;
        const kept = Object.fromEntries(Object.entries(names).slice(-30)); // les 30 derniers
        res = await update({ options: { ...(s.options || {}), screenNames: kept } });
        live = null;
        break;
      }
      case "command": {
        if (!["pause", "play", "volume"].includes(body.type))
          return Response.json({ error: "Commande inconnue." }, { status: 400 });
        const value = body.type === "volume" ? Math.min(100, Math.max(0, Math.round(Number(body.value) || 0))) : null;
        // les 6 derniers ordres sont gardés : pause puis volume dans la même seconde ne s'écrasent plus
        const cmd = { id: `${receivedAt}-${Math.random().toString(36).slice(2, 8)}`, type: body.type, value };
        const list = [...(Array.isArray(s.command?.list) ? s.command.list : []), cmd].slice(-6);
        res = await update({ command: { ...cmd, list } });
        if (body.type !== "volume") ev = { kind: body.type === "pause" ? "pause" : "resume" };
        live = "command";
        break;
      }
      case "playnow": {
        const { data: t, error } = await tracks().select("id,title,channel")
          .eq("session_id", s.id).eq("id", String(body.id || "")).eq("status", "queued").maybeSingle();
        if (error) throw error;
        if (!t) return Response.json({ error: "Titre introuvable." }, { status: 404 });
        ev = { kind: "playnow", data: { title: `${t.channel} – ${t.title}` } };
        res = await tracks().update({ status: "skipped" }).eq("session_id", s.id).eq("status", "playing");
        if (!res.error) res = await tracks().update({ status: "playing", played_at: new Date().toISOString() }).eq("id", t.id).eq("status", "queued");
        break;
      }
      case "move": {
        const q = await queued();
        const i = q.findIndex((t) => t.id === body.id);
        if (i < 0) return Response.json({ error: "Titre introuvable." }, { status: 404 });
        if (body.dir === "top") {
          if (i > 0) res = await tracks().update({ position: q[0].position - 1 }).eq("id", q[i].id);
          break;
        }
        if (Number.isInteger(body.to)) { // glisser-déposer : place `to` dans la file
          const rest = q.filter((t) => t.id !== body.id);
          const to = Math.max(0, Math.min(rest.length, body.to));
          if (to === i) break;
          const prev = rest[to - 1], next = rest[to];
          const position = prev && next ? (Number(prev.position) + Number(next.position)) / 2
            : prev ? Number(prev.position) + 1 : Number(next.position) - 1;
          res = await tracks().update({ position }).eq("id", body.id);
          break;
        }
        const j = body.dir === "up" ? i - 1 : i + 1;
        if (j < 0 || j >= q.length) break;
        res = await tracks().update({ position: q[j].position }).eq("id", q[i].id);
        if (!res.error) res = await tracks().update({ position: q[i].position }).eq("id", q[j].id);
        break;
      }
      case "clearDedication":
        res = await tracks().update({ dedication: null }).eq("session_id", s.id).eq("id", String(body.id || ""));
        ev = { kind: "dedication_cleared" };
        break;
      case "videos":
      case "replaceVideo": {
        // soirée limitée au catalogue (super-admin) : pas d'autre vidéo que celles du catalogue validé
        if (catalogOnly(publicSession(s))) return Response.json({ error: CATALOG_ONLY_FIX }, { status: 403 });
        if (body.action === "videos" && await tooMany(`videos:${s.id}`, 30, 3600)) // recherche YouTube : 100 unités
          return Response.json({ error: "Trop de recherches de vidéos pour ce jukebox : réessayez dans une heure." }, { status: 429 });
        const { data: t, error } = await tracks().select("*")
          .eq("session_id", s.id).eq("id", String(body.id || "")).in("status", ["queued", "playing"]).maybeSingle();
        if (error) throw error;
        if (!t) return Response.json({ error: "Titre introuvable." }, { status: 404 });
        const mode = publicSession(s).searchMode;
        if (body.action === "videos") {
          live = null;
          const { candidates } = await songAlternatives(t, mode);
          return Response.json({ ok: true, current: t.video_id, candidates });
        }
        const { video, reason } = await ytVideo(String(body.videoId || ""), { musicOnly: false });
        if (!video) return Response.json({ error: REJECT_MESSAGES[reason] }, { status: 422 });
        const key = await findSongKey(t.video_id, mode);
        res = await tracks().update({
          video_id: video.id, duration: video.duration, video_title: video.title || null,
          ...(String(t.thumb || "").includes("ytimg") ? { thumb: video.thumb } : {}), // pochette Deezer conservée
        }).eq("id", t.id);
        if (res.error) break;
        // mémoire (prochaines soirées) : titre validé → proposition au super-admin ; sinon vidéo retenue, à vérifier (trace dans les deux cas).
        // Soirée clip : dépannage de cette soirée seulement (la mémoire passe par « 🎬 Proposer le clip » et 🚩)
        const memory = key && mode !== "clip" ? await soireeVideoChange({
          key, video, session: s, bySuper: isJukeboxSuper(req), remember: () => rememberSong(key, video, null, false, { source: "regie", session: s.name || s.code }),
        }) : null;
        ev = { kind: "video_changed", data: { title: `${t.channel} – ${t.title}`, video: video.id } };
        await after();
        return Response.json({ ok: true, memory });
      }
      case "proposeClip": { // soirée clip : lien du clip pour un titre qui passe sa version paroles
        if (catalogOnly(publicSession(s))) return Response.json({ error: CATALOG_ONLY_FIX }, { status: 403 });
        const { data: t, error } = await tracks().select("*").eq("session_id", s.id).eq("id", String(body.id || "")).maybeSingle();
        if (error) throw error;
        const out = await proposeClip(s, t, body.link, { admin: true });
        if (out.error) return Response.json({ error: out.error }, { status: 422 });
        ev = { kind: "clip_proposed", data: { title: `${t.channel} – ${t.title}`, video: out.video.id } };
        await after();
        return Response.json({ ok: true, memory: out.memory });
      }
      case "reportInfo":
      case "report": {
        const { data: t, error } = await tracks().select("*").eq("session_id", s.id).eq("id", String(body.id || "")).maybeSingle();
        if (error) throw error;
        if (!t) return Response.json({ error: "Titre introuvable." }, { status: 404 });
        const mode = publicSession(s).searchMode;
        if (body.action === "reportInfo") {
          const v = await versionOfTrack(t, mode).catch(() => null);
          return Response.json({ ok: true, known: !!v, validated: !!v?.validated, lyrics: !!v?.lyrics });
        }
        let err;
        try { err = await createReport(s, t, mode, { reasons: body.reasons, comment: body.comment }); }
        catch (e) { return Response.json({ error: /jukebox_reports/.test(e.message || "") ? "Signalements pas encore activés (SQL v34)." : e.message }, { status: 500 }); }
        if (err) return Response.json({ error: err }, { status: 422 });
        ev = { kind: "reported", data: { title: `${t.channel} – ${t.title}`, reasons: (body.reasons || []).join(", ") } }; live = null;
        await after();
        return Response.json({ ok: true });
      }
      case "access":
        return Response.json({ ok: true, regieCode: await ensureRegieCode(s), devices: await listDevices(s, access.deviceId) });
      case "joinPass":
        return Response.json({ ok: true, pass: await createJoinPass(s) });
      case "revokeDevice":
        await revokeDevice(s, body.id);
        ev = { kind: "device_revoked" }; live = null;
        await after();
        return Response.json({ ok: true, devices: await listDevices(s, access.deviceId) });
      case "regieCode": {
        const regieCode = await resetRegieCode(s, !!body.logoutAll);
        ev = { kind: "regie_code", data: { logoutAll: body.logoutAll ? "oui" : null } }; live = null;
        await after();
        return Response.json({ ok: true, regieCode, devices: body.logoutAll ? [] : await listDevices(s, access.deviceId) });
      }
      case "remove": {
        // titre pioché par le blind test : écarté (pas repioché ce soir), un autre le remplace
        const { data: t } = await tracks().select("participant_id,title,channel").eq("session_id", s.id).eq("id", String(body.id || "")).eq("status", "queued").maybeSingle();
        if (!t) { live = null; break; }
        ev = { kind: "remove", data: { title: `${t.channel} – ${t.title}` } };
        res = t.participant_id === AUTO_PID
          ? await tracks().update({ status: "removed" }).eq("id", String(body.id))
          : await tracks().delete().eq("id", String(body.id));
        if (!res.error && t.participant_id === AUTO_PID) await topUpBlind(s);
        break;
      }
      case "reset":
        res = await tracks().delete().eq("session_id", s.id).in("status", ["queued", "playing"]);
        ev = { kind: "reset" };
        break;
      case "theme":
      case "logo": {
        if (!publicSession(s).features.theme) return Response.json({ error: "Thème non activé pour ce jukebox." }, { status: 403 });
        const theme = normalizeTheme(s.options?.theme);
        if (body.action === "theme") {
          for (const k of ["palette", "title", "message"]) if (k in body) theme[k] = body[k];
        } else {
          const key = `logo:${s.id}`;
          if (body.dataUrl) {
            const url = String(body.dataUrl);
            if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url) || url.length * 0.75 > MAX_LOGO_BYTES)
              return Response.json({ error: "Image invalide ou trop lourde." }, { status: 400 });
            const { error } = await sb.from("jukebox_config").upsert({ key, value: url });
            if (error) throw error;
            theme.logo = Date.now();
          } else {
            await sb.from("jukebox_config").delete().eq("key", key);
            theme.logo = null;
          }
        }
        res = await update({ options: { ...(s.options || {}), theme: normalizeTheme(theme) } });
        ev = { kind: "theme" }; live = "session";
        break;
      }
      case "blind":
      case "blindReveal":
      case "blindAccept":
      case "blindNewGame":
      case "blindReset": {
        if (body.action === "blindAccept" && (!/^[a-z0-9-]{8,64}$/i.test(String(body.participantId || "")) || !["artist", "title"].includes(body.part)))
          return Response.json({ error: "Requête invalide." }, { status: 400 });
        const blind = sessionBlind(s);
        if (!blind) return Response.json({ error: "Blind test non activé pour ce jukebox." }, { status: 403 });
        live = "blind";
        ev = {
          blind: { kind: "on" in body ? (body.on ? "blind_start" : "blind_stop") : "blind_settings", data: "mode" in body ? { mode: body.mode } : null },
          blindReveal: { kind: "blind_reveal" },
          blindAccept: { kind: "blind_accept", data: { name: String(body.name || "").slice(0, 40), part: body.part === "title" ? "titre" : "artiste" } },
          blindNewGame: { kind: "blind_new_game", data: { scores: body.scores ? "remis à zéro" : null } },
          blindReset: { kind: "blind_reset" },
        }[body.action];
        if (body.action === "blindReset") {
          res = await sb.from("jukebox_answers").delete().eq("session_id", s.id);
          break;
        }
        if (body.action === "blindNewGame") {
          // tous les titres redeviennent piochables (scores remis à zéro si demandé)
          res = await update({ options: { ...(s.options || {}), blind: { ...blind, since: Date.now(), holdId: null } } });
          if (res.error) break;
          if (body.scores) await sb.from("jukebox_answers").delete().eq("session_id", s.id);
          await dropBlindPicks(s);
          await topUpBlind(await loadSession(code, { any: true }));
          break;
        }
        const { data: cur } = await tracks().select("id").eq("session_id", s.id).eq("status", "playing").maybeSingle();
        if (body.action === "blindAccept") {
          // trackId obligatoire (titre dont la régie voit la réponse) : titre en cours,
          // ou le précédent (réponse jugée après l'enchaînement). Sans lui, un clic
          // au moment où le titre change créditait le NOUVEAU titre.
          const trackId = String(body.trackId || "");
          if (!trackId) return Response.json({ error: "Titre changé entre-temps, réessayez." }, { status: 409 });
          if (trackId !== cur?.id) {
            const { data: prev } = await tracks().select("id").eq("session_id", s.id).eq("status", "played")
              .order("played_at", { ascending: false }).limit(1).maybeSingle();
            if (prev?.id !== trackId) return Response.json({ error: "Trop tard pour ce titre." }, { status: 409 });
          }
          await acceptAnswer(s, trackId, String(body.participantId || ""), String(body.name || ""), body.part === "title" ? "title" : "artist");
          break;
        }
        const next = body.action === "blindReveal"
          ? { ...blind, revealedId: cur?.id || null, revealedPos: cur ? playPos(s, cur) : null }
          : normalizeBlind({ ...blind, ...Object.fromEntries(["on", "mode", "reveal", "after", "lang", "decades", "validated", "hard", "holdId"].filter((k) => k in body).map((k) => [k, body[k]])) });
        res = await update({ options: { ...(s.options || {}), blind: next } });
        if (!res.error && body.action === "blind") {
          // arrêt ou filtres changés : titres piochés pas encore joués retirés, puis nouvelle pioche
          if (["on", "lang", "decades", "validated", "hard"].some((k) => k in body)) await dropBlindPicks(s);
          const sNext = { ...s, options: { ...(s.options || {}), blind: next } };
          await topUpBlind(sNext);
          // début de partie pendant le titre d'un invité : il retourne en tête de file (rejoué après la
          // partie) et le blind test démarre tout de suite sur un titre pioché — jamais une question
          if (next.on && !blind.on && cur) {
            const { data: playing } = await tracks().select("id,participant_id").eq("id", cur.id).maybeSingle();
            if (playing && playing.participant_id !== AUTO_PID) {
              await tracks().update({ status: "queued", played_at: null }).eq("id", cur.id).eq("status", "playing");
              await advanceTrack(sNext, { from: null });
            }
          }
        }
        break;
      }
      case "history":
      case "replay":
      case "clearHistory": {
        if (!publicSession(s).features.history) return Response.json({ error: "Historique non activé pour ce jukebox." }, { status: 403 });
        const played = () => tracks().select("*").eq("session_id", s.id).in("status", ["played", "skipped"]);
        if (body.action === "clearHistory") {
          res = await tracks().delete().eq("session_id", s.id).in("status", ["played", "skipped"]);
          ev = { kind: "history_cleared" }; live = null;
          break;
        }
        if (body.action === "history") {
          const { data, error } = await played().order("played_at", { ascending: false }).limit(500);
          if (error) throw error;
          return Response.json({ ok: true, history: data.map((t) => ({
            id: t.id, videoId: t.video_id, title: t.title, channel: t.channel, thumb: t.thumb, duration: t.duration,
            author: t.author, dedication: t.dedication || null, playedAt: t.played_at, skipped: t.status === "skipped",
          })) });
        }
        const { data: t, error } = await played().eq("id", String(body.id || "")).maybeSingle();
        if (error) throw error;
        if (!t) return Response.json({ error: "Titre introuvable." }, { status: 404 });
        const { data: active } = await tracks().select("id").eq("session_id", s.id).eq("video_id", t.video_id).in("status", ["queued", "playing"]);
        if (active?.length) return Response.json({ error: "Ce titre est déjà dans la file." }, { status: 409 });
        res = await tracks().insert({
          session_id: s.id, video_id: t.video_id, title: t.title, channel: t.channel, thumb: t.thumb,
          duration: t.duration, video_title: t.video_title || null, participant_id: "regie-replay", author: t.author, position: Date.now(),
        });
        ev = { kind: "replay", data: { title: `${t.channel} – ${t.title}` } };
        break;
      }
      case "photos": { // écran commun : album affiché parmi ceux autorisés (super-admin : en ajouter), vidéo ou son seul
        const ph = photosOf(s.options);
        let next = ph.albums.length ? { ...ph } : null;
        if (body.album !== undefined) {
          const c = body.album === null ? null : String(body.album || "").trim().toUpperCase();
          if (c && !ph.albums.some((x) => x.album === c)) { // pas encore autorisé : seul le super-admin l'ajoute
            if (!isJukeboxSuper(req)) return Response.json({ error: "Cet album n'est pas autorisé pour ce jukebox (réglage du super-admin)." }, { status: 403 });
            try { next = await setAlbums(s, [...ph.albums.map((x) => x.album), c], ph.start || c, { changeCurrent: false }); }
            catch (e) { if (e.status) return Response.json({ error: e.message }, { status: e.status }); throw e; }
          }
          if (!next) return Response.json({ error: "Aucun album autorisé pour ce jukebox." }, { status: 400 });
          next.album = c; // null : aucun album affiché (écran habituel)
          if (c) next.last = c;
        }
        if (body.on !== undefined) { // « 📸 Photos sur l'écran : Oui / Non » (Oui : le dernier album affiché)
          if (!next) return Response.json({ error: "Aucun album autorisé pour ce jukebox." }, { status: 400 });
          next.album = body.on ? next.last || next.start || next.albums[0].album : null;
        }
        if (body.video !== undefined) {
          if (!next) return Response.json({ error: "Aucun album autorisé pour ce jukebox." }, { status: 400 });
          next.video = !!body.video;
        }
        res = await update({ options: { ...(s.options || {}), photos: next } });
        ev = { kind: "setting", data: { photos: body.on !== undefined ? (body.on ? "affichées" : "coupées") : body.album === null ? "aucun" : body.album !== undefined ? String(body.album).slice(0, 12) : body.video === false ? "son seul" : "vidéo" } }; live = "session";
        break;
      }
      case "delete":
        res = await sb.from("jukebox_sessions").delete().eq("id", s.id);
        live = "session"; // journal supprimé avec la soirée
        break;
      case "log": { // incident signalé par un lecteur (régie ou télé avec le son)
        const kinds = ["player_error", "stuck", "duplicate_tab", "autoplay_blocked", "retry_next", "false_end"];
        if (!kinds.includes(body.kind)) return Response.json({ error: "Requête invalide." }, { status: 400 });
        if (await tooMany(`log:${s.id}`, 60, 600)) return Response.json({ ok: true }); // trop d'incidents : on n'en note plus
        ev = { kind: body.kind, data: body.detail && typeof body.detail === "object" ? Object.fromEntries(Object.entries(body.detail).slice(0, 6).map(([k, v]) => [String(k).slice(0, 20), typeof v === "number" ? v : String(v ?? "").slice(0, 120)])) : null };
        live = null;
        // 101 / 150 : lecture intégrée interdite par le propriétaire de la vidéo → elle passera
        // de nouveau à côté à chaque soirée : rangée dans « ⚠️ Vidéos disparues » (super-admin)
        if (body.kind === "player_error" && [101, 150].includes(Number(body.detail?.code)) && body.detail?.track) {
          const sb = getSupabaseAdmin();
          const { data: t } = await sb.from("jukebox_tracks").select("video_id").eq("session_id", s.id).eq("id", String(body.detail.track)).maybeSingle();
          if (t?.video_id) {
            const { data: hit, error } = await sb.from("jukebox_versions").update({ missing: true, validated: false })
              .eq("video_id", t.video_id).eq("missing", false).select("work_id");
            if (error) console.error("jukebox embed refusé:", error);
            else if (hit?.length) { markSongsChanged(); ev.data = { ...ev.data, video: `${t.video_id} → à remplacer` }; }
          }
        }
        break;
      }
      default:
        return Response.json({ error: "Action inconnue." }, { status: 400 });
    }
    if (res.error) throw res.error;
    await after();
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof YoutubeError) return Response.json({ error: e.message }, { status: 503 });
    console.error("jukebox admin:", e);
    return Response.json({ error: "Action impossible." }, { status: 502 });
  }
}

// mesure de consommation (lib/usageMeter.js)
export const POST = metered(POST_);
