/*
 * Avis — super-admin (en-tête x-avis-super, jeton remis par /api/admin).
 * POST { action, … }
 *  - list                         → toutes les sessions (500 dernières actives) + statistiques
 *  - create { title, note, series, brand, open }
 *  - open | close { code }
 *  - edit { code, title, note, series, brand }
 *  - duplicate { code }           → copie sans les réponses
 *  - newcode { code }             → nouveau code organisateur (déconnecte les appareils)
 *  - send { code, kind: presenter | guest | view, to } → accès par e-mail (adresse non gardée)
 *  - delete { code }
 * Questions et commentaires : écran organisateur (bouton Organiser, ?super).
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { withCols, shape, isAvisSuper, loadSession, createSession, duplicateSession, updateSession, newPresenterCode, statsOf, purgeDate, mailText } from "@/lib/avisServer";
import { MAX_TITLE_LEN, avisMessage, normalizeBrand } from "@/lib/avis";
import { isEmail, SITE } from "@/lib/clicclac/mail";
import { metered } from "@/lib/usageMeter";

export const runtime = "nodejs";

const json = (body, status = 200) => Response.json(body, { status });
const oneLine = (v, max) => String(v || "").replace(/\s+/g, " ").trim().slice(0, max);
const view = (raw) => {
  const s = shape(raw);
  return {
    code: s.code, title: s.title, status: s.status, note: s.note, series: s.series, brand: s.brand || "",
    word: s.form.word, presenterCode: s.presenter_code,
    stats: statsOf(raw.avis_responses || [], null), createdAt: s.created_at, activeAt: s.active_at, purgeAt: purgeDate(s),
  };
};

async function POST_(req) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ error: "Requête invalide." }, 400); }
  try {
    if (!isAvisSuper(req)) return json({ error: "Session expirée." }, 401);
    const sb = getSupabaseAdmin();
    const fields = () => ({
      title: oneLine(body.title, MAX_TITLE_LEN), note: String(body.note || "").trim().slice(0, 300),
      series: oneLine(body.series, 80), brand: normalizeBrand(body.brand),
    });
    const one = async (id) => {
      const { data, error } = await withCols((c) => sb.from("avis_sessions").select(`${c},avis_responses(satisfaction,recommend)`).eq("id", id).single());
      if (error) throw error;
      return view(data);
    };

    if (body?.action === "list") {
      const { data, count, error } = await withCols((c) => sb.from("avis_sessions").select(`${c},avis_responses(satisfaction,recommend)`, { count: "exact" })
        .order("active_at", { ascending: false }).limit(500));
      if (error) throw error;
      return json({ total: count ?? data.length, sessions: data.map(view) });
    }
    if (body?.action === "create") {
      const f = fields();
      if (!f.title) return json({ error: "Merci d'indiquer un titre." }, 400);
      const s = await createSession(f); // en préparation : « Organiser ↗ » ouvre l'étape de préparation
      return json({ session: await one(s.id) });
    }

    const s = await loadSession(body?.code);
    if (!s) return json({ error: "Session introuvable." }, 404);
    switch (body.action) {
      case "open":
      case "close":
        await updateSession(s, { status: body.action === "open" ? "open" : "closed", active_at: new Date().toISOString() });
        return json({ session: await one(s.id) });
      case "edit": {
        const f = fields();
        if (!f.title) return json({ error: "Titre vide." }, 400);
        await updateSession(s, f);
        return json({ session: await one(s.id) });
      }
      case "duplicate":
        return json({ session: await one((await duplicateSession(s)).id) });
      case "newcode": {
        const presenter_code = newPresenterCode();
        await updateSession(s, { presenter_code });
        return json({ presenterCode: presenter_code });
      }
      case "send": {
        const to = String(body.to || "").trim();
        if (!isEmail(to)) return json({ error: "Adresse e-mail invalide." }, 400);
        const kind = ["guest", "view"].includes(body.kind) ? body.kind : "presenter";
        await mailText({ to, ...avisMessage(kind, SITE, { code: s.code, title: s.title, presenterCode: s.presenter_code }) }, s.brand);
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
