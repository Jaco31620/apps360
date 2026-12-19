/*
 * Jukebox — ESSAI de comparaison (super-admin, 19/12/2026) : pour quelques titres, résultats de
 * l'API YouTube (requête du pré-remplissage) à côté de ceux de la page publique youtube.com
 * (« artiste titre paroles », comme le bouton « Chercher sur YouTube »). N'écrit RIEN (ni cache,
 * ni catalogue) : sert seulement à décider s'il vaut mieux lire la page que l'API.
 */
import { apiSearchRaw, videosChecked, adminReserveHit, cachedSearchSamples } from "@/lib/jukeboxServer";
import { SEARCH_MODES } from "@/lib/jukebox";
import { ytPageSearch } from "@/lib/jukeboxYtPage";

export async function pageSearch(query) {
  const list = await ytPageSearch(query);
  const checked = list.length ? await videosChecked(list.map((v) => v.id)).catch(() => []) : [];
  const byId = new Map(checked.map((v) => [v.id, v]));
  return { results: list.map((v) => ({ ...v, ...(byId.get(v.id) || {}), missing: !byId.has(v.id) })) };
}

export async function compareSearch(lines) {
  const reserve = await adminReserveHit();
  const suffix = SEARCH_MODES.find((m) => m.id === "normal").suffix;
  const items = lines.map((l) => String(l || "").replace(/\s+[-–]\s+/, " ").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 5);
  return Promise.all(items.map(async (text) => {
    const apiQ = `${text} ${suffix}`, pageQ = `${text} paroles`;
    const [api, page] = await Promise.all([
      reserve ? { error: "réserve du jour atteinte : API non interrogée", results: [] }
        : apiSearchRaw(apiQ).then((r) => ({ results: r })).catch((e) => ({ error: e.message, results: [] })),
      pageSearch(pageQ).catch((e) => ({ error: e.message, results: [] })),
    ]);
    return { text, api: { query: apiQ, ...api }, page: { query: pageQ, ...page } };
  }));
}

/* Sans quota : derniers titres pré-remplis, recherche de l'API relue dans le cache (0 unité),
 * page youtube.com sur le même texte + « paroles » (~1 unité pour les détails). */
export async function compareCached(limit = 5) {
  const samples = await cachedSearchSamples(limit);
  return Promise.all(samples.map(async (x) => {
    const pageQ = `${x.search} paroles`;
    const page = await pageSearch(pageQ).catch((e) => ({ error: e.message, results: [] }));
    return { text: x.text, current: x.current, api: { query: `${x.query} (cache du pré-remplissage)`, results: x.results }, page: { query: pageQ, ...page } };
  }));
}
