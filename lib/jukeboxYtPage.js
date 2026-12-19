/*
 * Jukebox — résultats de la page publique youtube.com (sans compte, sans clé, 0 unité de quota),
 * dans l'ordre affiché : ce que trouve le bouton « Chercher sur YouTube ». Utilisé par « Changer la
 * vidéo » (super-admin) et l'essai de comparaison. Page illisible (format changé, consentement,
 * blocage des serveurs) : erreur, l'appelant garde l'API / le cache.
 * Attention : lecture du site par un programme, hors des règles de l'API — ne jamais demander de
 * hausse de quota à Google (audit). Décision utilisateur du 19/12/2026.
 */
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export function pageVideos(html, max = 20) {
  const m = html.match(/var ytInitialData\s*=\s*(\{.+?\});\s*<\/script>/s) || html.match(/ytInitialData"\]\s*=\s*(\{.+?\});/s);
  if (!m) return null;
  let data;
  try { data = JSON.parse(m[1]); } catch { return null; }
  const out = [];
  const walk = (o) => {
    if (!o || typeof o !== "object" || out.length >= max) return;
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

/* → [{ id, title, channel, length }] ; lève une erreur si la page est illisible. */
export async function ytPageSearch(query, { max = 20, timeout = 8000 } = {}) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=fr&gl=FR`;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeout), headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9", Cookie: "SOCS=CAI; CONSENT=YES+" } });
  const html = await res.text();
  const list = res.ok ? pageVideos(html, max) : null;
  if (!list) throw new Error(`page youtube.com illisible (HTTP ${res.status}${/consent|captcha|unusual traffic/i.test(html) ? ", consentement ou blocage" : ""})`);
  return list;
}
