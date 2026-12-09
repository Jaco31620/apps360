/*
 * Route ORGANISATEUR d'une session Avis (en-tête x-avis-admin : jeton de
 * l'organisateur ou du super-admin). Body : { action, ... }
 *   open | close        → ouvrir / fermer les réponses
 *   title { title }     → modifier le titre
 *   form { form }       → questionnaire (type, questions, remerciement)
 *   series { series }   → programme (regroupement pour les bilans)
 *   brand { brand }     → habillage — SUPER-ADMIN seulement
 *   duplicate           → nouvelle session, même questionnaire, sans réponses
 *                         → { code, token, presenterCode }
 *   newcode             → nouveau code organisateur (autres appareils déconnectés)
 *   reset               → effacer toutes les réponses
 *   delete              → supprimer la session
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { loadSession, canManage, isSuperToken, presenterToken, newPresenterCode, updateSession, duplicateSession, hasV2 } from "@/lib/avisServer";
import { MAX_TITLE_LEN, normalizeForm, formError, normalizeBrand } from "@/lib/avis";
import { tooMany, clientIp } from "@/lib/jukeboxRate";
import { metered } from "@/lib/usageMeter";

export const runtime = "nodejs";

const bad = (error, status = 400) => Response.json({ error }, { status });
const oneLine = (v, max) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);

async function POST_(req, { params }) {
  const { code } = await params;
  let body;
  try { body = await req.json(); } catch (e) { return bad("Requête invalide."); }
  try {
    const s = await loadSession(code);
    if (!s) return bad("Session introuvable.", 404);
    const tok = req.headers.get("x-avis-admin");
    if (!canManage(tok, s)) return bad("Accès refusé.", 401);
    const isSuper = isSuperToken(tok);
    const now = { active_at: new Date().toISOString() };

    switch (body?.action) {
      case "open":
      case "close":
        await updateSession(s, { status: body.action === "open" ? "open" : "closed", ...now });
        break;
      case "title": {
        const title = oneLine(body.title, MAX_TITLE_LEN);
        if (!title) return bad("Titre vide.");
        await updateSession(s, { title, ...now });
        break;
      }
      case "form": {
        if (!hasV2()) return bad("Questionnaire modifiable bientôt (mise à jour en cours).", 503);
        const form = normalizeForm(body.form);
        const err = formError(form);
        if (err) return bad(err);
        await updateSession(s, { form, ...now });
        break;
      }
      case "series":
        await updateSession(s, { series: oneLine(body.series, 80), ...now });
        break;
      case "brand":
        if (!isSuper) return bad("Réservé à l'administrateur.", 403);
        await updateSession(s, { brand: normalizeBrand(body.brand) });
        break;
      case "duplicate": {
        if (!isSuper && await tooMany(`avis:new:${clientIp(req)}`, 30, 3600))
          return bad("Trop de sessions créées : réessayez dans une heure.", 429);
        const copy = await duplicateSession(s);
        return Response.json({ code: copy.code, token: isSuper ? null : presenterToken(copy), presenterCode: copy.presenter_code });
      }
      case "newcode": {
        const presenter_code = newPresenterCode();
        await updateSession(s, { presenter_code });
        return Response.json({ ok: true, ...(isSuper ? {} : { token: presenterToken({ ...s, presenter_code }) }) });
      }
      case "reset": {
        const { error } = await getSupabaseAdmin().from("avis_responses").delete().eq("session_id", s.id);
        if (error) throw error;
        break;
      }
      case "delete": {
        const { error } = await getSupabaseAdmin().from("avis_sessions").delete().eq("id", s.id);
        if (error) throw error;
        break;
      }
      default:
        return bad("Action inconnue.");
    }
    return Response.json({ ok: true });
  } catch (e) {
    console.error("avis admin:", e);
    return bad("Action impossible.", 502);
  }
}

// mesure de consommation (lib/usageMeter.js)
export const POST = metered(POST_);
