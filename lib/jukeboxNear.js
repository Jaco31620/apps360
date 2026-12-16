/*
 * Recherche dans le catalogue qui ne trouve rien (faute de frappe : « Toto cotugno ») :
 * Deezer corrige, on ne garde que le catalogue. D'abord les titres que Deezer propose,
 * puis toutes les chansons de l'artiste reconnu (Deezer ne renvoie que quelques titres).
 */
import { songText } from "@/lib/jukebox";
import { normalizeText, distance } from "@/lib/jukeboxBlind";

// mots cherchés, sans accents ni ponctuation (« l'été » → l, ete ; « AC/DC » → ac, dc)
export const searchWords = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 8);

const close = (a, b) => a === b || distance(a, b) <= (Math.min(a.length, b.length) >= 7 ? 2 : Math.min(a.length, b.length) >= 4 ? 1 : 0);

/* Le texte tapé est-il ce nom d'artiste, à une faute près ? Chaque mot tapé doit y être :
 * un titre ou « artiste + titre » n'amène pas toutes les chansons de l'artiste. */
export function looksLikeArtist(typed, name) {
  const t = normalizeText(typed).split(" ").filter(Boolean), n = normalizeText(name).split(" ").filter(Boolean);
  if (!t.length || !n.length) return false;
  return close(t.join(""), n.join("")) || (t.some((w) => w.length >= 4) && t.every((w) => n.some((x) => close(w, x))));
}

const songKey = (artist, title) => `${normalizeText(artist)}|${normalizeText(title)}`;

/* rows : catalogue (work_id, label…) ; found : résultats Deezer ({ deezerId, channel, title }) ;
 * workOf : fiche Deezer → chanson. → lignes du catalogue, les plus proches d'abord. */
export function nearRows(rows, found, workOf, typed) {
  const byWork = new Map(), byText = new Map();
  for (const r of rows) {
    byWork.set(r.work_id, r);
    const t = songText(r);
    byText.set(songKey(t.artist, t.title), r);
  }
  const out = new Set();
  for (const f of found) {
    const r = byWork.get(workOf.get(String(f.deezerId))) || byText.get(songKey(f.channel, f.title)); // autre fiche de la même chanson
    if (r) out.add(r);
  }
  const artists = [...new Set(found.map((f) => f.channel))].filter((a) => looksLikeArtist(typed, a));
  // nom entier : « Queen » prend « Queen & David Bowie », mais « Toto Cutugno » ne prend pas « Toto »
  const has = (name, a) => ` ${normalizeText(name)} `.includes(` ${normalizeText(a)} `);
  if (artists.length) for (const r of rows) if (artists.some((a) => has(songText(r).artist, a))) out.add(r);
  return [...out];
}
