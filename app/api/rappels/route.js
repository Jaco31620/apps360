/*
 * Rappels — un seul point d'entrée POST { action, … }.
 *   save  : crée ou remplace le traitement (rappels à venir) ; ajoute l'appareil aux notifications s'il envoie son abonnement
 *   state : traitement, prises faites, appareils prévenus (et si celui-ci l'est)
 *   unsub : retire un appareil des notifications (cet appareil, ou un autre par son identifiant)
 *   done  : marque un rappel fait / pas fait (depuis l'app : id + clé ; depuis la notification : eid + tok)
 *   test  : notification d'essai immédiate
 *   stop  : supprime le traitement et ses rappels
 * Pas de compte : l'identifiant et la clé du traitement sont sur l'appareil, et dans le
 * lien privé « Ouvrir sur un autre appareil » (plusieurs appareils pour un traitement).
 */
import crypto from "crypto";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { planOf, hashKey, pushReady, sendPush, eventToken, subsOf, MAX_DEVICES } from "@/lib/rappelsServer";
import { normalizePlan, MAX_MOMENTS } from "@/lib/rappels";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (error, status) => Response.json({ error }, { status });
const str = (v, n) => String(v ?? "").slice(0, n);
const okSub = (s) => s && typeof s.endpoint === "string" && /^https:\/\//.test(s.endpoint) && s.endpoint.length < 1000
  && typeof s.keys?.p256dh === "string" && typeof s.keys?.auth === "string";
const cleanSub = (s, device) => ({
  endpoint: s.endpoint, keys: { p256dh: str(s.keys.p256dh, 200), auth: str(s.keys.auth, 100) },
  label: str(device, 60) || "Appareil", since: new Date().toISOString(),
});
/* identifiant d'un appareil montré aux autres (l'adresse de notification reste sur le serveur) */
const devId = (endpoint) => crypto.createHash("sha256").update(String(endpoint)).digest("hex").slice(0, 16);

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
        if (b.sub && !pushReady()) return fail("Les notifications ne sont pas encore configurées sur le serveur.", 503);
        if (b.sub && !okSub(b.sub)) return fail("Notifications non autorisées sur cet appareil.", 400);
        if (!/^[0-9a-f]{32,64}$/.test(String(b.key || ""))) return fail("Clé invalide.", 400);
        const now = Date.now();
        const events = (Array.isArray(b.events) ? b.events : []).slice(0, MAX_MOMENTS)
          .map((e) => ({ at: new Date(e?.at).getTime(), title: str(e?.title, 160), body: str(e?.body, 400), silent: !!e?.silent }))
          .filter((e) => Number.isFinite(e.at) && e.at > now - 60 * 1000 && e.at < now + 100 * 24 * 3600 * 1000 && e.title);
        const plan = normalizePlan(b.plan);
        const endsAt = events.length ? Math.max(...events.map((e) => e.at)) : now;
        const row = { plan, relance: plan.relance, ends_at: new Date(endsAt).toISOString(), updated_at: new Date().toISOString() };
        let id = null;
        if (b.id) {
          const p = await planOf(b.id, b.key);
          // jamais de nouveau traitement à la place d'une modification
          if (!p) return fail("Ce traitement n'existe plus (arrêté sur un autre appareil ?). Rouvrez le lien privé, ou arrêtez-le ici puis recréez-le.", 404);
          {
            id = p.id;
            const subs = subsOf(p.sub);
            const known = b.sub && subs.find((x) => x.endpoint === b.sub.endpoint);
            if (known && b.device && !known.label) Object.assign(known, { label: str(b.device, 60), since: known.since || new Date().toISOString() }); // inscrit avant les noms d'appareils
            else if (b.sub && !known) subs.push(cleanSub(b.sub, b.device));
            const { error } = await sb.from("rappels_plans").update({ ...row, sub: subs.slice(-MAX_DEVICES) }).eq("id", id);
            if (error) throw error;
            // rappels pas encore partis : remplacés ; l'historique (envoyés, faits) reste
            const { error: e2 } = await sb.from("rappels_events").delete().eq("plan_id", id).is("sent_at", null).is("done_at", null);
            if (e2) throw e2;
            // prises déjà cochées : gardées telles quelles, pas de doublon
            const { data: kept, error: e3 } = await sb.from("rappels_events").select("at").eq("plan_id", id).not("done_at", "is", null).gt("at", new Date(now - 60 * 1000).toISOString());
            if (e3) throw e3;
            const keep = new Set((kept || []).map((k) => new Date(k.at).getTime()));
            for (let i = events.length - 1; i >= 0; i--) if (keep.has(events[i].at)) events.splice(i, 1);
          }
        }
        if (!id) {
          const { data, error } = await sb.from("rappels_plans").insert({ ...row, sub: b.sub ? [cleanSub(b.sub, b.device)] : [], key_hash: hashKey(b.key) }).select("id").single();
          if (error) throw error;
          id = data.id;
        }
        for (let i = 0; i < events.length; i += 500) {
          const rows = events.slice(i, i + 500).map((e) => ({ plan_id: id, at: new Date(e.at).toISOString(), title: e.title, body: e.body, silent: e.silent }));
          const { error } = await sb.from("rappels_events").insert(rows);
          if (error) throw error;
        }
        return Response.json({ ok: true, id, count: events.length, updated_at: row.updated_at });
      }
      case "state": {
        const p = await planOf(b.id, b.key);
        if (!p) return Response.json({ gone: true });
        // seules les prises marquées faites (le planning est recalculé sur l'appareil)
        const { data, error } = await sb.from("rappels_events").select("at,done_at").eq("plan_id", p.id).not("done_at", "is", null).order("at").limit(MAX_MOMENTS);
        if (error) throw error;
        const subs = subsOf(p.sub);
        return Response.json({
          plan: p.plan, updated_at: p.updated_at, events: data,
          devices: subs.length, here: !!b.endpoint && subs.some((x) => x.endpoint === b.endpoint),
          list: subs.map((x) => ({ id: devId(x.endpoint), label: x.label || "Appareil", since: x.since || null, here: !!b.endpoint && x.endpoint === b.endpoint })),
        });
      }
      case "unsub": {
        const p = await planOf(b.id, b.key);
        // cet appareil (endpoint) ou un autre, désigné par son identifiant (device)
        if (p && (b.endpoint || b.device)) {
          const keep = (x) => (b.endpoint ? x.endpoint !== b.endpoint : devId(x.endpoint) !== String(b.device));
          const { error } = await sb.from("rappels_plans").update({ sub: subsOf(p.sub).filter(keep) }).eq("id", p.id);
          if (error) throw error;
        }
        return Response.json({ ok: true });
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
          const { data, error } = await sb.from("rappels_events").update({ done_at }).eq("plan_id", p.id).eq("at", at.toISOString()).select("id");
          if (error) throw error;
          // prise sans rappel en base (passée avant l'enregistrement du traitement) : on la crée, déjà « envoyée »
          if (!data?.length && done_at && Math.abs(at.getTime() - Date.now()) < 100 * 24 * 3600 * 1000) {
            const { error: e2 } = await sb.from("rappels_events").insert({ plan_id: p.id, at: at.toISOString(), title: "Prise", body: "", sent_at: done_at, done_at });
            if (e2) throw e2;
          }
          return Response.json({ ok: true });
        }
        const { error } = await q;
        if (error) throw error;
        return Response.json({ ok: true });
      }
      case "test": {
        if (!pushReady()) return fail("Les notifications ne sont pas encore configurées sur le serveur.", 503);
        if (!okSub(b.sub)) return fail("Notifications non autorisées sur cet appareil.", 400);
        const ok = await sendPush(cleanSub(b.sub), {
          title: "Rappels", body: b.silent ? "Test de notification silencieuse." : "Test de notification.",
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
