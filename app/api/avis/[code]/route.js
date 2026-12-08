/*
 * Route PUBLIQUE d'une session Avis.
 * - GET : session + statistiques (nombre de réponses, moyennes, répartition).
 *         ?lite=1 : session seule (page participant).
 *         Sans en-tête x-avis-admin ni ?adm, la réponse est la même pour tous
 *         → gardée 2 s par le CDN Vercel.
 *         Avec x-avis-admin valide (+ ?adm=1) : code organisateur ; ?full=1 en
 *         plus : réponses complètes (textes, accord de citation), jamais
 *         l'identifiant de l'appareil.
 * - POST : envoi d'une réponse { participantId, satisfaction, recommend, liked,
 *          improve, quoteOk } — une seule par appareil (409 sinon).
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { loadSession, publicSession, canManage, renewToken, responsesOf, fullResponse, statsOf, touch } from "@/lib/avisServer";
import { tooMany, clientIp } from "@/lib/jukeboxRate";
import { cleanText } from "@/lib/avis";
import { metered } from "@/lib/usageMeter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const validPid = (pid) => /^[a-z0-9-]{8,64}$/i.test(String(pid || ""));
const int = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);

async function GET_(req, { params }) {
  const { code } = await params;
  const url = new URL(req.url);
  const tok = req.headers.get("x-avis-admin");
  const wantsAdmin = url.searchParams.has("adm") || !!tok;
  const headers = { "cache-control": "no-store" };
  if (!wantsAdmin) headers["vercel-cdn-cache-control"] = "max-age=2";
  try {
    const s = await loadSession(code);
    if (!s) return Response.json({ session: null }, { status: 404, headers: { "cache-control": "no-store" } });
    if (url.searchParams.get("lite")) return Response.json({ session: publicSession(s) }, { headers });

    const admin = wantsAdmin && canManage(tok, s);
    const full = admin && url.searchParams.has("full");
    const rows = await responsesOf(s, full);
    const out = { session: publicSession(s), stats: statsOf(rows) };
    if (admin) {
      out.admin = true;
      out.presenterCode = s.presenter_code;
      const fresh = renewToken(tok, s);
      if (fresh) out.token = fresh;
      if (full) out.responses = rows.map(fullResponse);
    }
    return Response.json(out, { headers });
  } catch (e) {
    console.error("avis GET:", e);
    return Response.json({ error: "Chargement impossible." }, { status: 502 });
  }
}

async function POST_(req, { params }) {
  const { code } = await params;
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  const pid = body?.participantId;
  const satisfaction = int(body?.satisfaction, 1, 5);
  const recommend = int(body?.recommend, 0, 10);
  if (!validPid(pid)) return Response.json({ error: "Appareil non reconnu : rechargez la page." }, { status: 400 });
  if (satisfaction == null) return Response.json({ error: "Merci d'indiquer votre satisfaction." }, { status: 400 });
  if (recommend == null) return Response.json({ error: "Merci d'indiquer si vous recommanderiez l'atelier." }, { status: 400 });
  try {
    const s = await loadSession(code);
    if (!s) return Response.json({ error: "Session introuvable." }, { status: 404 });
    if (s.status !== "open") return Response.json({ error: "Les réponses sont fermées pour cet atelier." }, { status: 403 });
    // large : toute une salle partage souvent la même adresse
    if (await tooMany(`avis:r:${s.id}:${clientIp(req)}`, 300, 60))
      return Response.json({ error: "Trop d'envois d'un coup : réessayez dans une minute." }, { status: 429 });
    const { error } = await getSupabaseAdmin().from("avis_responses").insert({
      session_id: s.id, participant_id: pid, satisfaction, recommend,
      liked: cleanText(body?.liked), improve: cleanText(body?.improve), quote_ok: body?.quoteOk === true,
    });
    if (error?.code === "23505") return Response.json({ error: "Vous avez déjà répondu.", done: true }, { status: 409 });
    if (error) throw error;
    await touch(s);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("avis POST:", e);
    return Response.json({ error: "Envoi impossible, réessayez." }, { status: 502 });
  }
}

// mesure de consommation (lib/usageMeter.js)
export const GET = metered(GET_);
export const POST = metered(POST_);
