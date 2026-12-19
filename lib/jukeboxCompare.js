/*
 * Jukebox — ESSAI de comparaison (super-admin, 19/12/2026) : pour quelques titres, résultats de
 * l'API YouTube (requête du pré-remplissage) à côté de ceux de la page publique youtube.com
 * (« artiste titre paroles », comme le bouton « Chercher sur YouTube »). N'écrit RIEN (ni cache,
 * ni catalogue) : sert seulement à décider s'il vaut mieux lire la page que l'API.
 */
import { apiSearchRaw, videosChecked, adminReserveHit, cachedSearchSamples } from "@/lib/jukeboxServer";
import { SEARCH_MODES } from "@/lib/jukebox";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/* Vidéos de la page de résultats, dans l'ordre affiché (objets videoRenderer de ytInitialData). */
function pageVideos(html) {
  const m = html.match(/var ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s) || html.match(/ytInitialData"\]\s*=\s*(\{.+?\});/s);
  if (!m) return null;
  let data;
  try { data = JSON.parse(m[1]); } catch { return null; }
  const out = [];
  const walk = (o) => {
    if (!o || typeof o !== "object" || out.length >= 20) return;
    if (Array.isArray(o)) { for (const x of o) walk(x); return; }
    if (o.videoRenderer?.videoId) {
      const v = o.videoRenderer;
      out.push({ id: v.videoId, title: v.title?.runs?.map((r) => r.text).join("") || "", channel: v.ownerText?.runs?.[0]?.text || "", length: v.lengthText?.simpleText || "" });
      return;
    }
    for (const k in o) walk(o[k]);
  };
  walk(data);
  return out;
}

export async function pageSearch(query) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=fr&gl=FR`;
  const res = await fetch(url, { cache: "no-store", headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9", Cookie: "SOCS=CAI; CONSENT=YES+" } });
  const html = await res.text();
  const list = res.ok ? pageVideos(html) : null;
  if (!list) return { error: `page illisible (HTTP ${res.status}${/consent|captcha|unusual traffic/i.test(html) ? ", consentement ou blocage" : ""})`, results: [] };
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
