/*
 * Jukebox — écran commun avec Clic-Clac : albums de la soirée (PUR, client + serveur).
 * options.photos = { albums: [{ album, name }], album, start, video }
 *  - albums : albums autorisés par le super-admin (backoffice) ;
 *  - start  : celui affiché au départ (choisi par le super-admin) ;
 *  - album  : celui affiché maintenant (l'organisateur choisit parmi les autorisés ; null = aucun) ;
 *  - video  : vidéo en vignette (true, défaut) ou son seul (false).
 * Ancien format (beta) { album, name, video } : un seul album, autorisé et affiché.
 */
export const MAX_ALBUMS = 12;
const isCode = (c) => typeof c === "string" && /^[A-Z0-9]{4,12}$/.test(c);

export function photosOf(options) {
  const p = options?.photos || {};
  let albums = Array.isArray(p.albums)
    ? p.albums.filter((x) => isCode(x?.album)).map((x) => ({ album: x.album, name: String(x.name || "").slice(0, 80) }))
    : isCode(p.album) ? [{ album: p.album, name: String(p.name || "").slice(0, 80) }] : [];
  albums = albums.filter((x, i) => albums.findIndex((y) => y.album === x.album) === i).slice(0, MAX_ALBUMS);
  const has = (c) => albums.some((x) => x.album === c);
  const album = has(p.album) ? p.album : null;
  const start = has(p.start) ? p.start : album;
  return { albums, album, start, video: p.video !== false };
}

/* Album vers lequel envoyer les invités (« 📸 Photos ») : celui affiché, sinon celui du départ, sinon le premier. */
export const guestAlbum = (ph) => ph.album || ph.start || ph.albums[0]?.album || null;
