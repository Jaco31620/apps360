/*
 * Catalogue pour les invités : titres VÉRIFIÉS (version validée de la soirée :
 * paroles, clip ou karaoké), à parcourir quand on n'a pas d'idée.
 * ?decade=1980,1990 (une ou plusieurs décennies) &lang=fr|intl &sort=random|plays|alpha &q=<texte> &offset=<n>
 * (random : mélange tiré de &seed=<n>, le même d'une page à l'autre)
 * → { results: [...], more } (30 par page ; format des résultats de recherche :
 * l'ajout passe par la fiche Deezer, sans recherche YouTube). Option de la
 * soirée « catalogue » (oui par défaut).
 *  &q : tous les mots, dans n'importe quel ordre ; rien trouvé (faute de frappe) → titres proches
 *  par Deezer, toujours pris dans le catalogue, avec near: true (lib/jukeboxNear.js)
 *  &artist=<nom> : les titres de cet interprète (tous, sans pages)
 *  &view=artists : les interprètes → { artists: [{ name, count }] }
 * Soirée clip : seulement les titres qui ont un clip validé (pas ceux qui
 * passeraient leur version paroles).
 */
import { tooMany, clientIp } from "@/lib/jukeboxRate";
import { loadSession, publicSession } from "@/lib/jukeboxServer";
import { catalog, worksOfDeezer } from "@/lib/jukeboxCatalog";
import { searchWords, nearRows } from "@/lib/jukeboxNear";
import { songText, PLAYED_RECENT_MS } from "@/lib/jukebox";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { sameArtist } from "@/lib/jukeboxBlind";
import { clipRows, deezerSearch } from "@/lib/jukeboxServer";
import { metered } from "@/lib/usageMeter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PAGE = 30;
const NEAR_MAX = 60; // titres proches : une seule page
const NEAR_WAIT_MS = 5000; // Deezer trop lent : tant pis pour les titres proches
// mélange reproductible (même graine → même ordre : « voir plus » continue le même tirage)
function shuffled(list, seed) {
  let a = (parseInt(seed, 10) || 1) >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const MAX_ROWS = 5000; // interprètes et titres d'un interprète : tout le catalogue du mode, par blocs de 1000
// texte tapé ou nom d'artiste, sans les caractères spéciaux de PostgREST (« _ » : n'importe quel caractère)
const safe = (x) => String(x || "").trim().slice(0, 80).replace(/[%,()*.:"\\]/g, "_").replace(/\s+/g, " ");
const norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/* Titres proches d'un texte introuvable ; Deezer en panne ou trop lent : aucun. */
async function nearest(term, loadRows) {
  let timer;
  try {
    const found = await Promise.race([deezerSearch(term), new Promise((_, no) => { timer = setTimeout(() => no(new Error("Deezer trop lent")), NEAR_WAIT_MS); })]);
    if (!found.length) return [];
    const [workOf, rows] = await Promise.all([worksOfDeezer(found.map((f) => f.deezerId)), loadRows()]);
    return nearRows(rows, found, workOf, term).slice(0, NEAR_MAX);
  } catch (e) {
    console.error("jukebox catalog near:", e.message);
    return [];
  } finally { clearTimeout(timer); }
}

async function GET_(req, { params }) {
  const { code } = await params;
  const url = new URL(req.url);
  const p = (k) => String(url.searchParams.get(k) || "");
  try {
    const s = await loadSession(code);
    if (!s) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
    const pub = publicSession(s);
    if (!pub.catalog) return Response.json({ error: "Catalogue non proposé pour ce jukebox." }, { status: 403 });
    if (await tooMany(`search:${clientIp(req)}`, 600, 600))
      return Response.json({ results: [], error: "Beaucoup de recherches : patientez quelques minutes." }, { status: 429 });

    const decs = [...new Set(p("decade").split(",").map((d) => parseInt(d, 10)).filter((d) => d >= 1900 && d <= 2100))].slice(0, 10);
    const term = p("q").trim().slice(0, 80);
    const words = searchWords(term);
    const artist = p("artist").trim().slice(0, 80);
    const clipMode = pub.searchMode === "clip";
    const query = (cols, text = true) => {
      // soirée clip : versions clip et paroles de chaque chanson (une ligne par chanson ensuite, clipRows)
      // chansons sans fiche Deezer (saisies à la main dans le super-admin) comprises : ajoutées par leur vidéo
      let q = clipMode ? catalog(`${cols},mode,missing,no_clip`).in("mode", ["clip", "normal"])
        : catalog(cols).eq("mode", pub.searchMode).eq("validated", true).eq("missing", false);
      // une ou plusieurs décennies (« 1980,1990 ») : l'une OU l'autre
      if (decs.length) q = q.or(decs.map((d) => `and(year.gte.${d},year.lte.${d + 9})`).join(","));
      if (p("lang") === "fr") q = q.eq("fr", true);
      if (p("lang") === "intl") q = q.eq("fr", false);
      if (text) for (const w of words) q = q.ilike("search", `%${w}%`); // sans accents ni majuscules, dans n'importe quel ordre
      // interprète : dégrossi par la base, puis comparé au nom affiché (featuring, majuscules…)
      if (artist) q = q.or(["label", "artist_fix"].map((c) => `${c}.ilike.*${safe(artist)}*`).join(","));
      return p("sort") === "alpha" ? q.order("label", { ascending: true }) : q.order("plays", { ascending: false }).order("rank", { ascending: false, nullsFirst: false }).order("label");
    };
    const all = async (cols, text = true) => {
      const rows = [];
      for (let from = 0; from < MAX_ROWS; from += 1000) {
        const { data, error } = await query(cols, text).range(from, from + 999);
        if (error) throw error;
        rows.push(...(data || []));
        if ((data || []).length < 1000) break;
      }
      if (!clipMode) return rows;
      return clipRows(rows).filter((r) => r.validated && !r.noClip);
    };

    // liste des interprètes (nombre de titres), dans l'ordre demandé
    if (p("view") === "artists") {
      const by = new Map();
      for (const r of await all("work_id,label,artist_fix,plays,rank,validated")) {
        const name = songText(r).artist;
        const k = norm(name);
        if (!k) continue;
        const a = by.get(k) || { name, count: 0, plays: 0 };
        a.count++;
        a.plays += Number(r.plays) || 0;
        by.set(k, a);
      }
      const list = [...by.values()];
      const artists = p("sort") === "random" ? shuffled(list, p("seed")) : list.sort(p("sort") === "alpha"
        ? (a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" })
        : (a, b) => b.plays - a.plays || b.count - a.count || a.name.localeCompare(b.name, "fr"));
      return Response.json({ artists: artists.map(({ name, count }) => ({ name, count })) }, { headers: { "cache-control": "no-store" } });
    }

    const cols = "key,work_id,deezer_id,video_id,label,artist_fix,title_fix,duration,year,fr,plays,validated";
    let data, near = false;
    if (artist) data = (await all(cols)).filter((r) => sameArtist(songText(r).artist, artist));
    else {
      const offset = Math.max(0, Math.min(5000, parseInt(p("offset"), 10) || 0));
      if (p("sort") === "random") data = shuffled(await all(cols), p("seed")).slice(offset, offset + PAGE + 1);
      else if (clipMode) data = (await all(cols)).slice(offset, offset + PAGE + 1); // une ligne de plus : y en a-t-il encore ?
      else {
        const res = await query(cols).range(offset, offset + PAGE);
        if (res.error) throw res.error;
        data = res.data;
      }
      if (!offset && words.length && !data?.length) {
        data = await nearest(term, () => all(cols, false));
        near = data.length > 0;
      }
    }

    // titres déjà passés ce soir
    const { data: played } = await getSupabaseAdmin().from("jukebox_tracks").select("title,channel,video_id,played_at")
      .eq("session_id", s.id).in("status", ["played", "skipped"]).gte("played_at", new Date(Date.now() - PLAYED_RECENT_MS).toISOString()).order("played_at", { ascending: false }).limit(500);
    const last = new Map();
    for (const t of played || []) for (const k of [`${norm(t.title)}|${norm(t.channel)}`, t.video_id]) if (!last.has(k)) last.set(k, t.played_at);

    const rows = artist || near ? data : (data || []).slice(0, PAGE);
    return Response.json({
      ...(near ? { near: true } : {}),
      more: !artist && !near && (data || []).length > PAGE,
      results: rows.map((r) => {
        const t = songText(r);
        const at = last.get(`${norm(t.title)}|${norm(t.artist)}`) || last.get(r.video_id);
        return {
          ...(r.deezer_id ? { id: `dz${r.deezer_id}`, deezerId: Number(r.deezer_id) } : { id: r.video_id }), title: t.title, channel: t.artist, year: r.year || null,
          thumb: `https://i.ytimg.com/vi/${r.video_id}/mqdefault.jpg`, duration: r.duration, known: 2,
          ...(r.noClip ? { noClip: true } : {}),
          ...(at ? { playedAt: at } : {}),
        };
      }),
    }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("jukebox catalog:", e);
    return Response.json({ error: "Catalogue indisponible." }, { status: 502 });
  }
}

// mesure de consommation (lib/usageMeter.js)
export const GET = metered(GET_);
