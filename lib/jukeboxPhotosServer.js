/*
 * Jukebox — écran commun avec Clic-Clac, côté SERVEUR : albums autorisés pour une soirée.
 * L'album connaît sa soirée (settings.jukebox, bouton « 🎵 Titres » et accès croisés) : un album
 * n'est relié qu'à une soirée à la fois ; l'ajouter à une autre le retire de la première.
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { loadAlbum } from "@/lib/clicclac/server";
import { updateLive } from "@/lib/clicclac/live";
import { notify } from "@/lib/jukeboxLive";
import { photosOf, MAX_ALBUMS } from "@/lib/jukeboxPhotos";

async function tie(a, code) {
  if ((a.settings?.jukebox || null) === code) return;
  await getSupabaseAdmin().from("clicclac_albums").update({ settings: { ...(a.settings || {}), jukebox: code } }).eq("id", a.id);
}

/* Retire un album d'une autre soirée (relié ailleurs maintenant). */
async function dropFrom(sessionCode, albumCode) {
  const sb = getSupabaseAdmin();
  const { data: o } = await sb.from("jukebox_sessions").select("id,code,options").eq("code", sessionCode).maybeSingle();
  if (!o) return;
  const ph = photosOf(o.options);
  if (!ph.albums.some((x) => x.album === albumCode)) return;
  const albums = ph.albums.filter((x) => x.album !== albumCode);
  const next = { ...ph, albums, album: ph.album === albumCode ? null : ph.album, start: ph.start === albumCode ? null : ph.start };
  await sb.from("jukebox_sessions").update({ options: { ...(o.options || {}), photos: albums.length ? next : null } }).eq("id", o.id);
  await notify(o.code, "session").catch(() => {});
}

/*
 * Albums autorisés pour la soirée `s` (codes), album affiché au départ (`start` ; "" = aucun au départ).
 * changeCurrent : l'album affiché devient `start` (backoffice) ; sinon il est gardé s'il reste autorisé.
 * → options.photos à enregistrer (null : plus aucun album). Erreur { status, message } si un code est inconnu.
 */
export async function setAlbums(s, codes, start, { changeCurrent = true } = {}) {
  const cur = photosOf(s.options);
  const list = [...new Set((codes || []).map((c) => String(c || "").trim().toUpperCase()).filter(Boolean))].slice(0, MAX_ALBUMS);
  const albums = [];
  for (const c of list) {
    const a = await loadAlbum(c);
    if (!a) throw Object.assign(new Error(`Album Clic-Clac « ${c} » introuvable.`), { status: 404 });
    albums.push(a);
  }
  // retirés : l'album ne pointe plus vers cette soirée
  for (const x of cur.albums) {
    if (albums.some((a) => a.code === x.album)) continue;
    const a = await loadAlbum(x.album).catch(() => null);
    if (a && a.settings?.jukebox === s.code) await tie(a, null).catch((e) => console.warn("clicclac album:", e?.message));
  }
  // ajoutés : relié ici (retiré d'une autre soirée), pêle-mêle « photos seules » par défaut
  for (const a of albums) {
    if (a.settings?.jukebox && a.settings.jukebox !== s.code) await dropFrom(a.settings.jukebox, a.code).catch((e) => console.warn("jukebox photos:", e?.message));
    await tie(a, s.code).catch((e) => console.warn("clicclac album:", e?.message));
    if (!cur.albums.some((x) => x.album === a.code)) await updateLive(a.id, { cfg: { layout: "collage" } }).catch((e) => console.warn("clicclac live:", e?.message));
  }
  if (!albums.length) return null;
  const has = (c) => albums.some((a) => a.code === c);
  const off = start === "";
  const st = off ? null : has(start) ? start : albums[0].code;
  const album = changeCurrent ? st : has(cur.album) ? cur.album : null;
  return {
    albums: albums.map((a) => ({ album: a.code, name: String(a.name || "").slice(0, 80) })),
    start: st,
    startOff: off,
    album,
    last: album || (has(cur.last) ? cur.last : st || albums[0].code),
    video: cur.video,
  };
}

/* Albums Clic-Clac existants et non expirés (backoffice) : les plus récents d'abord, avec la soirée reliée. */
export async function listAlbums() {
  const { data, error } = await getSupabaseAdmin().from("clicclac_albums")
    .select("code,name,event_date,created_at,expires_at,settings").order("created_at", { ascending: false }).limit(500);
  if (error) throw error;
  const now = Date.now();
  return (data || []).filter((a) => !a.expires_at || Date.parse(a.expires_at) > now).map((a) => ({ code: a.code, name: a.name, eventDate: a.event_date || null, createdAt: a.created_at, jukebox: a.settings?.jukebox || null }));
}
