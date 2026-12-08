/*
 * Route ORGANISATEUR d'une session Avis (en-tête x-avis-admin : jeton de
 * l'organisateur ou du super-admin). Body : { action, ... }
 *   open | close        → ouvrir / fermer les réponses
 *   title { title }     → modifier le titre de l'atelier
 *   newcode             → nouveau code organisateur (autres appareils déconnectés)
 *   reset               → effacer toutes les réponses
 *   delete              → supprimer la session
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { loadSession, canManage, isSuperToken, presenterToken, newPresenterCode } from "@/lib/avisServer";
import { MAX_TITLE_LEN } from "@/lib/avis";
import { metered } from "@/lib/usageMeter";

export const runtime = "nodejs";

async function POST_(req, { params }) {
  const { code } = await params;
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  try {
    const s = await loadSession(code);
    if (!s) return Response.json({ error: "Session introuvable." }, { status: 404 });
    const tok = req.headers.get("x-avis-admin");
    if (!canManage(tok, s)) return Response.json({ error: "Accès refusé." }, { status: 401 });

    const sb = getSupabaseAdmin();
    const update = (patch) => sb.from("avis_sessions").update({ ...patch, active_at: new Date().toISOString() }).eq("id", s.id);
    let res;
    switch (body?.action) {
      case "open":
      case "close":
        res = await update({ status: body.action === "open" ? "open" : "closed" });
        break;
      case "title": {
        const title = String(body.title || "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LEN);
        if (!title) return Response.json({ error: "Titre vide." }, { status: 400 });
        res = await update({ title });
        break;
      }
      case "newcode": {
        const presenter_code = newPresenterCode();
        res = await update({ presenter_code });
        if (res.error) throw res.error;
        return Response.json({ ok: true, ...(isSuperToken(tok) ? {} : { token: presenterToken({ ...s, presenter_code }) }) });
      }
      case "reset":
        res = await sb.from("avis_responses").delete().eq("session_id", s.id);
        break;
      case "delete":
        res = await sb.from("avis_sessions").delete().eq("id", s.id);
        break;
      default:
        return Response.json({ error: "Action inconnue." }, { status: 400 });
    }
    if (res.error) throw res.error;
    return Response.json({ ok: true });
  } catch (e) {
    console.error("avis admin:", e);
    return Response.json({ error: "Action impossible." }, { status: 502 });
  }
}

// mesure de consommation (lib/usageMeter.js)
export const POST = metered(POST_);
