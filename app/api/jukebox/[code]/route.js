/*
 * Route serveur PUBLIQUE d'une soirée jukebox.
 * - GET    : soirée, titre en cours et file d'attente. Avec ?pid=<participant>,
 *            marque ses titres (mine) et compte ceux en attente.
 *            Avec l'en-tête x-jukebox-admin (ou x-jukebox-super) valide, ajoute admin: true.
 *            Sans lui, la file est réduite selon les choix de la régie : vide
 *            pour ?view=ecran si l'écran ne l'affiche pas, limitée aux titres
 *            du participant si les invités ne voient pas toute la file.
 *            Chaque titre porte `ahead` (titres avant lui) ; `total` = taille
 *            de la file complète. `playback` (position de la régie, horodatée
 *            par le serveur) + `serverTime` : synchronisation de l'écran.
 *            Blind test en cours (`blind`) : tant que la réponse n'est pas
 *            dévoilée, le public ne voit ni le titre en cours (now.hidden)
 *            ni la file ; classement et réponses de l'invité.
 *            ?view=guest (page invité) : vue publique même avec les accès régie.
 *            ?view=ecran&engine=1 avec le jeton régie, ou un écran « 📡 Diffuser » choisi par l'organisateur (écran en mode son,
 *            qui joue la musique) : vue publique de l'écran + `engine`
 *            (titre en cours, file complète, ordre de la télécommande).
 * - POST   : ajout d'un titre { participantId, author, videoId | deezerId, dedication? }. Les infos
 *            sont relues chez YouTube (pas de confiance au client). Placement
 *            en file équitable (alternance des invités) si la régie l'a choisi. La régie
 *            (en-tête admin) n'est soumise ni à la limite ni à la fermeture.
 * - DELETE : retrait d'un de SES titres encore en attente { participantId, id }.
 */
import { tooMany, clientIp } from "@/lib/jukeboxRate";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { withTrims } from "@/lib/jukeboxTrim";
import { proposeClip } from "@/lib/jukeboxClip";
import { loadSession, publicSession, isAdminReq, fairPosition, hideAuthors, trackOut, ytVideo, deezerTrack, youtubeForSong, REJECT_MESSAGES, YoutubeError, SearchBlocked, SEARCH_BLOCKED, guestSearchBlock, catalogOnly } from "@/lib/jukeboxServer";
import { isValidVideoId, MAX_AUTHOR_LEN, MAX_DEDICATION_LEN, UNLIMITED_CAP, closedReason, songText, sessionEndsAt, HANDOFF_MS } from "@/lib/jukebox";
import { speakerAccess } from "@/lib/jukeboxAccess";
import { isJukeboxSuper } from "@/lib/jukeboxAdmin";
import { sessionBlind, blindView, blindFacets, AUTO_PID } from "@/lib/jukeboxBlindServer";
import { voteState, palmares } from "@/lib/jukeboxVotes";
import { logEvent, actorOf } from "@/lib/jukeboxEvents";
import { notify } from "@/lib/jukeboxLive";
import { catalog } from "@/lib/jukeboxCatalog";
import { metered } from "@/lib/usageMeter";
import { recordMiss } from "@/lib/jukeboxStats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// identifiants réservés au serveur (titres piochés par le blind test, rejoués par la régie)
const validPid = (pid) => /^[a-z0-9-]{8,64}$/i.test(String(pid || "")) && !/^(blind-|regie-)/i.test(String(pid));

// année du titre en cours (écran d'affichage), d'après le catalogue ; gardée 10 min par vidéo
const yearCache = new Map();
async function yearOf(videoId) {
  const hit = yearCache.get(videoId);
  if (hit && Date.now() - hit.at < 10 * 60e3) return hit.year;
  const { data } = await catalog("year").eq("video_id", videoId).not("year", "is", null).limit(1);
  const year = data?.[0]?.year || null;
  if (yearCache.size > 500) yearCache.clear();
  yearCache.set(videoId, { year, at: Date.now() });
  return year;
}

async function activeTracks(sb, sessionId) {
  const { data, error } = await sb.from("jukebox_tracks").select("*")
    .eq("session_id", sessionId).in("status", ["queued", "playing"]).order("position");
  if (error) throw error;
  return data;
}

async function GET_(req, { params }) {
  const { code } = await params;
  try {
    // une seule lecture ; super-admin : aussi les soirées fermées (dépannage)
    const any = await loadSession(code, { any: true });
    const s = any && (isJukeboxSuper(req) || (sessionEndsAt(any) ?? Infinity) > Date.now()) ? any : null;
    if (!s) {
      // closed : la soirée existe mais elle est fermée (reason : "manual" à la main, "auto" par son délai)
      return Response.json({ session: null, closed: !!any, reason: any ? closedReason(any) : null }, { status: 404 });
    }
    const url = new URL(req.url);
    // pages invité / écran (sans lecteur) : rien n'a changé depuis la version `rev` reçue (SQL v45 :
    // soirée, titres, votes) → réponse courte, sans relire la file (egress Supabase, CPU). Jamais
    // pendant un blind test (affichage qui dépend de l'heure) ; la page ne l'envoie pas non plus
    // quand l'auteur du titre en cours doit être dévoilé au bout d'un délai.
    const rev = url.searchParams.get("rev");
    if (rev != null && s.rev != null && rev === String(s.rev) && !sessionBlind(s)?.on) {
      const pub = publicSession(s);
      const guestLimited = url.searchParams.get("view") === "ecran" ? undefined
        : catalogOnly(pub) ? "closed" : await guestSearchBlock(pub, { cached: true });
      return Response.json({ same: true, rev: s.rev, serverTime: Date.now(), playback: s.playback || null, ...(guestLimited !== undefined ? { guestLimited } : {}) },
        { headers: { "cache-control": "no-store" } });
    }
    const pid = url.searchParams.get("pid");
    const me = validPid(pid) ? pid : null;
    const rows = await activeTracks(getSupabaseAdmin(), s.id);
    const now = rows.find((r) => r.status === "playing");
    const queue = rows.filter((r) => r.status === "queued");
    const session = publicSession(s);
    const isAdmin = await isAdminReq(req, s);
    // écran « 📡 Diffuser » choisi pour jouer la musique : l'état du lecteur, sans aucun droit régie
    const engine = url.searchParams.get("engine") === "1" && (isAdmin || !!speakerAccess(req, s, HANDOFF_MS));
    // mode son : l'écran reste vu comme le public ; page invité (?view=guest) d'un
    // appareil qui a aussi les accès régie / super-admin : vue publique (noms masqués…)
    const regie = !engine && isAdmin;
    const admin = regie && url.searchParams.get("view") !== "guest";
    // invités : recherche limitée au catalogue (option coupée, réserve de quota, soirée limitée) connue dès
    // le chargement, pour que la page propose d'emblée la recherche dans le catalogue
    if (!admin) session.guestLimited = catalogOnly(session) ? "closed" : await guestSearchBlock(session, { cached: true });
    // régie : réserve de quota du jour atteinte (les invités sont alors limités au catalogue), pour l'afficher
    else if (session.guestSearch && !catalogOnly(session)) session.guestReserve = (await guestSearchBlock(session, { cached: true })) === "quota";
    let list = queue.map((r, i) => ({ ...trackOut(r, me), ahead: i }));
    if (!admin) {
      if (url.searchParams.get("view") === "ecran") { if (!session.screenQueue) list = []; }
      else if (!session.guestQueue) list = list.filter((t) => t.mine);
    }
    let nowOut = now ? trackOut(now, me) : null;
    if (!admin) hideAuthors(nowOut, list, now, session.authorReveal);
    const authorHidden = !!nowOut && !nowOut.author && !nowOut.mine; // le palmarès DJ ne doit pas le trahir
    const blind = sessionBlind(s);
    const blindOut = blind?.on ? await blindView(s, blind, now, { admin, pid: me })
      : blind && admin ? { on: false, facets: await blindFacets(s) } : null; // régie : nombres de la pioche avant le lancement
    if (blindOut && !admin) {
      list = []; // la file trahirait les prochains titres
      if (nowOut && !blindOut.revealed) nowOut = { id: nowOut.id, hidden: true, duration: nowOut.duration };
    }
    if (blind?.on) { // blind test : « proposé par » n'a pas de sens (titres piochés)
      for (const t of [nowOut, ...list]) if (t) { t.author = null; delete t.revealIn; }
    }
    if (nowOut && !nowOut.hidden && now.video_id && url.searchParams.get("view") === "ecran") {
      const year = await yearOf(now.video_id).catch(() => null);
      if (year) nowOut.year = year;
    }
    // ❤️ votes (option de la régie) : cœurs du titre en cours, vote de l'invité, palmarès
    let palmaresOut = null;
    if (session.votes) {
      if (nowOut && !nowOut.hidden && !blind?.on) Object.assign(nowOut, await voteState(nowOut.id, me));
      palmaresOut = await palmares(s.id, Number(s.options?.votesSince) || 0, { hideTrackId: authorHidden ? now.id : null });
    }
    const out = {
      session,
      now: nowOut,
      queue: list,
      total: queue.length,
      pending: me ? queue.filter((r) => r.participant_id === me).length : 0,
      playback: s.playback || null,
      serverTime: Date.now(),
      blind: blindOut,
      palmares: palmaresOut,
      rev: s.rev ?? null, // version de la soirée (SQL v45), renvoyée ensuite par les pages invité / écran
    };
    if (engine) out.engine = {
      now: now ? trackOut(now, null) : null,
      // blind test : le lecteur ne précharge que les titres piochés (ceux des invités attendent la fin
      // de la partie, même s'ils sont placés entre deux titres piochés — voir advanceTrack)
      queue: (blind?.on ? queue.filter((r) => r.participant_id === AUTO_PID) : queue).map((r) => trackOut(r, null)),
      command: s.command || null,
    };
    // rognage (début / fin d'habillage) : pour les lecteurs et la télécommande
    // rognage selon l'usage : version de la soirée ; titres piochés par le blind test : version paroles, sinon clip
    const autoIds = new Set(rows.filter((r) => r.participant_id === AUTO_PID).map((r) => r.id));
    const mode = publicSession(s).searchMode;
    const kinds = (t) => (autoIds.has(t.id) ? ["normal", "clip"] : [mode]);
    if (admin) await withTrims([out.now, ...out.queue], kinds);
    if (engine) await withTrims([out.engine.now, ...out.engine.queue], kinds);
    if (regie) out.admin = true; // page invité d'un appareil régie : droits (sans limite) mais affichage public
    if (admin) {
      out.command = s.command || null; // dernier ordre de la télécommande
      out.screenNames = s.options?.screenNames || {}; // 📡 noms des écrans donnés par l'organisateur
    }
    return Response.json(out, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("jukebox GET:", e);
    return Response.json({ error: "Chargement impossible." }, { status: 502 });
  }
}

const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
class AddLimit extends Error {}
const sameSong = (r, song) => norm(r.title) === norm(song.title) && norm(r.channel) === norm(song.channel);

async function POST_(req, { params }) {
  const { code } = await params;
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }

  const pid = body?.participantId;
  const author = String(body?.author || "").replace(/\s+/g, " ").trim().slice(0, MAX_AUTHOR_LEN);
  const videoId = String(body?.videoId || "");
  const deezerId = parseInt(body?.deezerId, 10) || 0; // titre trouvé via la recherche Deezer
  const dedication = String(body?.dedication || "").replace(/\s+/g, " ").trim().slice(0, MAX_DEDICATION_LEN);
  if (!validPid(pid)) return Response.json({ error: "Participant invalide." }, { status: 400 });
  if (!isValidVideoId(videoId) && deezerId <= 0) return Response.json({ error: "Titre invalide." }, { status: 400 });

  let miss = null; // titre Deezer demandé (stats : resté sans vidéo)
  try {
    const s = await loadSession(code);
    if (!s) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
    const admin = await isAdminReq(req, s);
    if (!admin && s.status !== "open") return Response.json({ error: "Les ajouts de titres sont bloqués pour le moment." }, { status: 403 });
    if (!admin && sessionBlind(s)?.on) return Response.json({ error: "Blind test en cours : les ajouts reprendront après." }, { status: 403 });
    if (!admin && !author) return Response.json({ error: "Merci d'indiquer votre prénom." }, { status: 400 });

    const sb = getSupabaseAdmin();
    const rows = await activeTracks(sb, s.id);
    if (!admin) {
      const mine = rows.filter((r) => r.status === "queued" && r.participant_id === pid).length;
      const limit = s.max_per_participant > 0 ? s.max_per_participant : UNLIMITED_CAP;
      if (mine >= limit)
        return Response.json({ error: `Vous avez déjà ${mine} titre${mine > 1 ? "s" : ""} en attente : patientez qu'il${mine > 1 ? "s" : ""} passe${mine > 1 ? "nt" : ""}.` }, { status: 429 });
    }

    // anti-abus large, sur toutes les tentatives (les invités d'une salle partagent souvent la même adresse IP)
    if (!admin && await tooMany(`addip:${clientIp(req)}`, 120, 600))
      return Response.json({ error: "Beaucoup d'ajouts en ce moment : réessayez dans quelques minutes." }, { status: 429 });
    // quota YouTube partagé par toutes les soirées : seuls les ajouts qui lancent une vraie recherche
    // YouTube (titre absent du catalogue et du cache) comptent, par invité et par soirée
    const pub = publicSession(s);
    const closed = catalogOnly(pub); // limitée au catalogue par le super-admin : tout le monde, régie comprise
    const beforeSearch = closed ? async () => { throw new SearchBlocked(SEARCH_BLOCKED.closed); } : admin ? undefined : async () => {
      // option « Recherche libre » coupée, ou réserve de quota atteinte : catalogue ou lien seulement
      const block = await guestSearchBlock(publicSession(s));
      if (block) throw new SearchBlocked(SEARCH_BLOCKED[block]);
      if (await tooMany(`addp:${s.id}:${pid}`, 10, 600))
        throw new AddLimit("Vous avez proposé beaucoup de nouveaux titres d'un coup : réessayez dans quelques minutes.");
      if (await tooMany(`add:${s.id}`, 150, 600))
        throw new AddLimit("Beaucoup d'ajouts en ce moment : réessayez dans quelques minutes.");
    };

    // doublons : la file d'attente ; la régie peut remettre le titre en cours (il repassera)
    const waiting = admin ? rows.filter((r) => r.status !== "playing") : rows;
    let v;
    miss = { session: s.name || s.code, mode: pub.searchMode }; // stats : titre demandé resté sans vidéo
    if (deezerId > 0) {
      // titre Deezer → sa vidéo YouTube (affichage : titre, artiste et pochette Deezer)
      const song = await deezerTrack(deezerId);
      if (!song) return Response.json({ error: "Titre introuvable." }, { status: 422 });
      miss.song = song;
      // déjà dans la file (même titre, même artiste) : refusé avant toute recherche YouTube
      if (waiting.some((r) => sameSong(r, song))) return Response.json({ error: "Ce titre est déjà dans la file." }, { status: 409 });
      // recherche limitée (super-admin, ou option des invités coupée) : seulement un titre validé du catalogue
      const only = closed ? SEARCH_BLOCKED.closed : !admin && !pub.guestSearch ? SEARCH_BLOCKED.off : null;
      const yt = await youtubeForSong(song, pub.searchMode, { beforeSearch, catalogOnly: only, source: admin ? "regie" : "guest", session: s.name || s.code, author: admin ? null : author });
      if (!yt) {
        await recordMiss(song, { ...miss, reason: "notfound" });
        return Response.json({ error: "Impossible de trouver ce titre sur YouTube." }, { status: 422 });
      }
      v = { id: yt.id, title: yt.text?.title || song.title, channel: yt.text?.artist || song.channel, thumb: song.thumb || yt.thumb, duration: yt.duration, videoTitle: yt.title || null, noClip: !!yt.noClip };
    } else {
      // vidéo d'un titre validé du catalogue (choisi dans 📚, chanson sans fiche Deezer comprise) : son texte
      const { data: known } = await catalog("label,artist_fix,title_fix,validated,missing,no_clip").eq("video_id", videoId).eq("mode", pub.searchMode).limit(5);
      const inCat = (known || []).find((r) => r.validated && !r.missing && !r.no_clip);
      // soirée limitée au catalogue : lien accepté seulement pour la vidéo d'un titre validé
      if (closed && !inCat) throw new SearchBlocked(SEARCH_BLOCKED.closedLink);
      // chansons uniquement pour les invités (sauf titre du catalogue) ; la régie peut ajouter n'importe quelle vidéo jouable
      const { video, reason } = await ytVideo(videoId, { musicOnly: !admin && !inCat });
      if (!video) return Response.json({ error: REJECT_MESSAGES[reason] }, { status: 422 });
      v = video;
      if (inCat) { const t = songText(inCat); v = { ...video, title: t.title || video.title, channel: t.artist || video.channel, videoTitle: video.title }; }
    }
    if (waiting.some((r) => r.video_id === v.id))
      return Response.json({ error: "Ce titre est déjà dans la file." }, { status: 409 });

    const queued = rows.filter((r) => r.status === "queued");
    const position = publicSession(s).fairQueue ? fairPosition(queued, pid) : Date.now();
    const ahead = queued.filter((r) => Number(r.position) < position).length; // titres avant le sien (message de l'invité)
    const { error } = await sb.from("jukebox_tracks").insert({
      session_id: s.id, video_id: v.id, title: v.title, channel: v.channel, thumb: v.thumb,
      duration: v.duration, video_title: v.videoTitle || v.title || null, participant_id: pid, author: author || "Régie",
      ...(dedication && publicSession(s).dedications ? { dedication } : {}),
      ...(v.noClip ? { no_clip: true } : {}), // soirée clip : la version paroles passe faute de clip validé
      position,
    });
    if (error) throw error;
    await Promise.all([
      logEvent(s.id, "add", admin ? actorOf(req, { isSuper: true }) : `Invité · ${author}`, { title: `${v.channel} – ${v.title}`, via: deezerId > 0 ? "Deezer" : "YouTube" }),
      notify(s.code, "queue"),
    ]);
    return Response.json({ ok: true, ahead });
  } catch (e) {
    if (e instanceof AddLimit) return Response.json({ error: e.message }, { status: 429 });
    if (e instanceof SearchBlocked) {
      if (miss?.song) await recordMiss(miss.song, { ...miss, reason: "blocked" });
      return Response.json({ error: e.message, blocked: true }, { status: 409 });
    }
    if (e instanceof YoutubeError) return Response.json({ error: e.message }, { status: 503 });
    console.error("jukebox POST:", e);
    return Response.json({ error: "Ajout impossible." }, { status: 502 });
  }
}

/* PATCH { participantId, id, link } : « 🎬 Proposer le clip » d'un de ses titres
 * (soirée clip, titre qui passe sa version paroles) : le lien passe pour ce
 * titre ; la mémoire le reçoit à vérifier (lib/jukeboxClip.js). */
async function PATCH_(req, { params }) {
  const { code } = await params;
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  const pid = body?.participantId;
  if (!validPid(pid)) return Response.json({ error: "Participant invalide." }, { status: 400 });
  if (!/^[0-9a-f-]{36}$/i.test(String(body?.id || ""))) return Response.json({ error: "Titre introuvable." }, { status: 404 });
  try {
    const s = await loadSession(code);
    if (!s) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
    if (catalogOnly(publicSession(s))) return Response.json({ error: "Ce jukebox est limité au catalogue." }, { status: 403 });
    if (await tooMany(`clip:${s.id}:${pid}`, 10, 600)) return Response.json({ error: "Beaucoup de liens proposés : réessayez dans quelques minutes." }, { status: 429 });
    const { data: t, error } = await getSupabaseAdmin().from("jukebox_tracks").select("*")
      .eq("session_id", s.id).eq("id", String(body.id)).eq("participant_id", pid).maybeSingle();
    if (error) throw error;
    const out = await proposeClip(s, t, body.link);
    if (out.error) return Response.json({ error: out.error }, { status: 422 });
    await Promise.all([
      logEvent(s.id, "clip_proposed", `Invité · ${t.author}`, { title: `${t.channel} – ${t.title}`, video: out.video.id }),
      notify(s.code, "queue"),
    ]);
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof YoutubeError) return Response.json({ error: e.message }, { status: 503 });
    console.error("jukebox PATCH:", e);
    return Response.json({ error: "Proposition impossible." }, { status: 502 });
  }
}

async function DELETE_(req, { params }) {
  const { code } = await params;
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  const pid = body?.participantId;
  if (!validPid(pid)) return Response.json({ error: "Participant invalide." }, { status: 400 });
  if (!/^[0-9a-f-]{36}$/i.test(String(body?.id || ""))) return Response.json({ error: "Titre introuvable." }, { status: 404 });

  try {
    const s = await loadSession(code);
    if (!s) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
    const { data: gone, error } = await getSupabaseAdmin().from("jukebox_tracks").delete()
      .eq("session_id", s.id).eq("id", String(body?.id || "")).eq("participant_id", pid).eq("status", "queued").select("title,channel,author");
    if (error) throw error;
    if (gone?.length) await Promise.all([
      logEvent(s.id, "unadd", `Invité · ${gone[0].author}`, { title: `${gone[0].channel} – ${gone[0].title}` }),
      notify(s.code, "queue"),
    ]);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("jukebox DELETE:", e);
    return Response.json({ error: "Retrait impossible." }, { status: 502 });
  }
}

// mesure de consommation (lib/usageMeter.js)
export const GET = metered(GET_);
export const POST = metered(POST_);
export const PATCH = metered(PATCH_);
export const DELETE = metered(DELETE_);
