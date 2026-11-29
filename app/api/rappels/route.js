/*
 * Rappels — un seul point d'entrée POST { action, … }.
 *   save  : crée ou remplace le traitement de l'appareil (abonnement + rappels à venir)
 *   state : rappels du traitement (envoyés, faits)
 *   done  : marque un rappel fait / pas fait (depuis l'app : id + clé ; depuis la notification : eid + tok)
 *   test  : notification d'essai immédiate
 *   stop  : supprime le traitement et ses rappels
 * Pas de compte : l'appareil détient l'identifiant et la clé de son traitement.
 */
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { planOf, hashKey, pushReady, sendPush, eventToken } from "@/lib/rappelsServer";
import { normalizePlan, MAX_MOMENTS } from "@/lib/rappels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (error, status) => Response.json({ error }, { status });
const str = (v, n) => String(v ?? "").slice(0, n);
const okSub = (s) => s && typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1000
  && typeof s.keys?.p256dh === "string" && typeof s.keys?.auth === "string";
const cleanSub = (s) => ({ endpoint: s.endpoint, keys: { p256dh: str(s.keys.p256dh, 200), auth: str(s.keys.auth, 100) } });

export async function POST(req) {
  let b;
  try {
    const text = await req.text();
    if (text.length > 2000000) return fail("Trop de données.", 413);
    b = JSON.parse(text);
  } catch (e) { return fail("Requête invalide.", 400); }
  const sb = getSupabaseAdmin();
  try {
    switch (b?.action) {
      case "save": {
        if (!pushReady()) return fail("Les notifications ne sont pas encore configurées sur le serveur.", 503);
        if (!okSub(b.sub)) return fail("Notifications non autorisées sur cet appareil.", 400);
        if (!/^[0-9a-f]{32,64}$/.test(String(b.key || ""))) return fail("Clé invalide.", 400);
        const now = Date.now();
        const events = (Array.isArray(b.events) ? b.events : []).slice(0, MAX_MOMENTS)
          .map((e) => ({ at: new Date(e?.at).getTime(), title: str(e?.title, 160), body: str(e?.body, 400), silent: !!e?.silent }))
          .filter((e) => Number.isFinite(e.at) && e.at > now - 60 * 1000 && e.at < now + 100 * 24 * 3600 * 1000 && e.title);
        const plan = normalizePlan(b.plan);
        const endsAt = events.length ? Math.max(...events.map((e) => e.at)) : now;
        const row = { sub: cleanSub(b.sub), plan, relance: plan.relance, ends_at: new Date(endsAt).toISOString(), updated_at: new Date().toISOString() };
        let id = null;
        if (b.id) {
          const p = await planOf(b.id, b.key);
          if (p) {
            id = p.id;
            const { error } = await sb.from("rappels_plans").update(row).eq("id", id);
            if (error) throw error;
            // rappels pas encore partis : remplacés ; l'historique (envoyés, faits) reste
            const { error: e2 } = await sb.from("rappels_events").delete().eq("plan_id", id).is("sent_at", null);
            if (e2) throw e2;
          }
        }
        if (!id) {
          const { data, error } = await sb.from("rappels_plans").insert({ ...row, key_hash: hashKey(b.key) }).select("id").single();
          if (error) throw error;
          id = data.id;
        }
        for (let i = 0; i < events.length; i += 500) {
          const rows = events.slice(i, i + 500).map((e) => ({ plan_id: id, at: new Date(e.at).toISOString(), title: e.title, body: e.body, silent: e.silent }));
          const { error } = await sb.from("rappels_events").insert(rows);
          if (error) throw error;
        }
        return Response.json({ ok: true, id, count: events.length });
      }
      case "state": {
        const p = await planOf(b.id, b.key);
        if (!p) return Response.json({ gone: true });
        // seules les prises marquées faites (le planning est recalculé sur l'appareil)
        const { data, error } = await sb.from("rappels_events").select("at,done_at").eq("plan_id", p.id).not("done_at", "is", null).order("at").limit(MAX_MOMENTS);
        if (error) throw error;
        return Response.json({ subscribed: !!p.sub, events: data });
      }
      case "done": {
        const done_at = b.done === false ? null : new Date().toISOString();
        let q;
        if (b.tok) {
          const eid = Number(b.eid);
          const a = Buffer.from(String(b.tok)), t = Buffer.from(eventToken(eid));
          if (!Number.isInteger(eid) || a.length !== t.length || !crypto.timingSafeEqual(a, t)) return fail("Lien invalide.", 403);
          q = sb.from("rappels_events").update({ done_at }).eq("id", eid);
        } else {
          const p = await planOf(b.id, b.key);
          if (!p) return fail("Traitement introuvable.", 404);
          const at = new Date(b.at);
          if (!Number.isFinite(at.getTime())) return fail("Heure invalide.", 400);
          q = sb.from("rappels_events").update({ done_at }).eq("plan_id", p.id).eq("at", at.toISOString());
        }
        const { error } = await q;
        if (error) throw error;
        return Response.json({ ok: true });
      }
      case "test": {
        if (!pushReady()) return fail("Les notifications ne sont pas encore configurées sur le serveur.", 503);
        if (!okSub(b.sub)) return fail("Notifications non autorisées sur cet appareil.", 400);
        const ok = await sendPush(cleanSub(b.sub), {
          title: "💧 Essai de rappel", body: b.silent ? "Notification silencieuse : c'est ainsi que vous serez prévenu." : "Si vous lisez ceci, les rappels arriveront même app fermée.",
          silent: !!b.silent, tag: "rappel-test",
        });
        return ok ? Response.json({ ok: true }) : fail("Abonnement expiré : réactivez les notifications.", 410);
      }
      case "stop": {
        const p = await planOf(b.id, b.key);
        if (p) {
          const { error } = await sb.from("rappels_plans").delete().eq("id", p.id);
          if (error) throw error;
        }
        return Response.json({ ok: true });
      }
      default:
        return fail("Action inconnue.", 400);
    }
  } catch (e) {
    console.error("rappels:", b?.action, e);
    return fail("Le serveur ne répond pas, réessayez.", 502);
  }
}
