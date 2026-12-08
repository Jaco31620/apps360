/*
 * Avis — super-admin (en-tête x-avis-super, jeton remis par /api/admin).
 * POST { action, … }
 *  - list                         → toutes les sessions (500 dernières actives) + statistiques
 *  - create { title, note, open }
 *  - open | close { code }
 *  - edit { code, title, note }
 *  - newcode { code }             → nouveau code organisateur (déconnecte les appareils)
 *  - send { code, kind: presenter | guest | view, to } → accès par e-mail (adresse non gardée)
 *  - delete { code }
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { COLS, isAvisSuper, loadSession, createSession, newPresenterCode, statsOf, purgeDate, mailText } from "@/lib/avisServer";
import { MAX_TITLE_LEN, avisMessage } from "@/lib/avis";
import { isEmail, SITE } from "@/lib/clicclac/mail";
import { metered } from "@/lib/usageMeter";

export const runtime = "nodejs";

const json = (body, status = 200) => Response.json(body, { status });
const view = (s) => ({
  code: s.code, title: s.title, status: s.status, note: s.note, presenterCode: s.presenter_code,
  stats: statsOf(s.avis_responses || []), createdAt: s.created_at, activeAt: s.active_at, purgeAt: purgeDate(s),
});
const cleanTitle = (t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LEN);

async function POST_(req) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "Requête invalide." }, 400); }
  try {
    if (!isAvisSuper(req)) return json({ error: "Session expirée." }, 401);
    const sb = getSupabaseAdmin();
    const note = String(body?.note || "").trim().slice(0, 300);
    const one = async (id) => {
      const { data, error } = await sb.from("avis_sessions").select(`${COLS},avis_responses(satisfaction,recommend)`).eq("id", id).single();
      if (error) throw error;
      return view(data);
    };

    if (body?.action === "list") {
      const { data, count, error } = await sb.from("avis_sessions").select(`${COLS},avis_responses(satisfaction,recommend)`, { count: "exact" })
        .order("active_at", { ascending: false }).limit(500);
      if (error) throw error;
      return json({ total: count ?? data.length, sessions: data.map(view) });
    }
    if (body?.action === "create") {
      const title = cleanTitle(body.title);
      if (!title) return json({ error: "Merci d'indiquer le titre de l'atelier." }, 400);
      const s = await createSession({ title, note, status: body.open === false ? "closed" : "open" });
      return json({ session: view({ ...s, avis_responses: [] }) });
    }

    const s = await loadSession(body?.code);
    if (!s) return json({ error: "Session introuvable." }, 404);
    const update = async (patch) => {
      const { error } = await sb.from("avis_sessions").update(patch).eq("id", s.id);
      if (error) throw error;
    };
    switch (body.action) {
      case "open":
      case "close":
        await update({ status: body.action === "open" ? "open" : "closed", active_at: new Date().toISOString() });
        return json({ session: await one(s.id) });
      case "edit": {
        const title = cleanTitle(body.title);
        if (!title) return json({ error: "Titre vide." }, 400);
        await update({ title, note });
        return json({ session: await one(s.id) });
      }
      case "newcode": {
        const presenter_code = newPresenterCode();
        await update({ presenter_code });
        return json({ presenterCode: presenter_code });
      }
      case "send": {
        const to = String(body.to || "").trim();
        if (!isEmail(to)) return json({ error: "Adresse e-mail invalide." }, 400);
        const kind = ["guest", "view"].includes(body.kind) ? body.kind : "presenter";
        await mailText({ to, ...avisMessage(kind, SITE, { code: s.code, title: s.title, presenterCode: s.presenter_code }) });
        return json({ ok: true });
      }
      case "delete": {
        const { error } = await sb.from("avis_sessions").delete().eq("id", s.id);
        if (error) throw error;
        return json({ ok: true });
      }
      default:
        return json({ error: "Action inconnue." }, 400);
    }
  } catch (e) {
    console.error("avis super:", e);
    return json({ error: "Service momentanément indisponible." }, 502);
  }
}

// mesure de consommation (lib/usageMeter.js)
export const POST = metered(POST_);
