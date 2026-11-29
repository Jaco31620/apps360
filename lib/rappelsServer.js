/*
 * Rappels — helpers SERVEUR : traitements, envoi des notifications (Web Push),
 * purge. Clés VAPID : NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (Vercel).
 */
import crypto from "crypto";
import webpush from "web-push";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

const MIN = 60 * 1000;
export const hashKey = (k) => crypto.createHash("sha256").update(String(k)).digest("hex");

let ready = null;
export function pushReady() {
  if (ready !== null) return ready;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (ready = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:contact@apps360.fr", pub, priv);
  return (ready = true);
}

/* Jeton du bouton « ✓ Fait » d'une notification (le service worker n'a pas la clé). */
export const eventToken = (eid) => crypto.createHmac("sha256", process.env.VAPID_PRIVATE_KEY || "x").update(`rappel:${eid}`).digest("hex").slice(0, 32);

/* Traitement dont l'appareil présente la clé, sinon null. */
export async function planOf(id, key) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || "")) || !key) return null;
  const { data, error } = await getSupabaseAdmin().from("rappels_plans").select("id,key_hash,sub,relance,ends_at,plan,updated_at").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const a = Buffer.from(data.key_hash), b = Buffer.from(hashKey(key));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? data : null;
}

/* Appareils prévenus d'un traitement (ancienne forme : un seul abonnement). */
export const MAX_DEVICES = 6;
export const subsOf = (sub) => (Array.isArray(sub) ? sub : sub?.endpoint ? [sub] : []);

/* Envoi d'une notification ; false si l'abonnement n'existe plus. */
export async function sendPush(sub, payload) {
  try {
    await webpush.sendNotification(sub, JSON.stringify(payload), { TTL: 3600, urgency: "high" });
    return true;
  } catch (e) {
    if (e?.statusCode === 404 || e?.statusCode === 410) return false;
    throw e;
  }
}

/*
 * Appelé chaque minute (cron) : rappels arrivés à l'heure (jusqu'à 20 s d'avance,
 * 2 h de retard au plus), puis relances des rappels non marqués « fait ».
 */
export async function sendDue(now = Date.now()) {
  if (!pushReady()) return { skipped: "VAPID absent" };
  const sb = getSupabaseAdmin();
  const cols = "id,plan_id,at,title,body,silent,rappels_plans(sub,relance)";
  const [{ data: due, error: e1 }, { data: again, error: e2 }] = await Promise.all([
    sb.from("rappels_events").select(cols).is("sent_at", null)
      .lte("at", new Date(now + 20 * 1000).toISOString()).gt("at", new Date(now - 120 * MIN).toISOString()).limit(200),
    sb.from("rappels_events").select(cols).is("done_at", null).eq("relanced", false)
      .not("relance_at", "is", null).lte("relance_at", new Date(now + 20 * 1000).toISOString()).limit(200),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const gone = new Map(); // plan → abonnements expirés
  let sent = 0, relanced = 0;
  const one = async (ev, relance) => {
    const p = ev.rappels_plans;
    const payload = {
      title: relance ? `⏰ Rappel : ${ev.title.replace(/^💧 /, "")}` : ev.title,
      body: relance ? `${ev.body} — pas encore marqué fait` : ev.body,
      silent: ev.silent, tag: `rappel-${ev.id}`, eid: ev.id, tok: eventToken(ev.id), at: new Date(ev.at).getTime(),
    };
    const dead = gone.get(ev.plan_id) || new Set();
    await Promise.all(subsOf(p?.sub).filter((s) => !dead.has(s.endpoint)).map(async (s) => {
      const ok = await sendPush(s, payload).catch((e) => { console.error("rappels push:", e?.statusCode || e); return true; });
      if (!ok) { dead.add(s.endpoint); gone.set(ev.plan_id, dead); }
    }));
    // marqué envoyé même sans appareil : le rappel ne sera pas renvoyé en retard
    if (relance) {
      relanced++;
      await sb.from("rappels_events").update({ relanced: true }).eq("id", ev.id);
    } else {
      sent++;
      const relance_at = p.relance ? new Date(new Date(ev.at).getTime() + p.relance * MIN).toISOString() : null;
      await sb.from("rappels_events").update({ sent_at: new Date().toISOString(), relance_at }).eq("id", ev.id);
    }
  };
  for (const ev of due || []) await one(ev, false);
  for (const ev of again || []) await one(ev, true);
  for (const [id, dead] of gone) {
    const { data } = await sb.from("rappels_plans").select("sub").eq("id", id).maybeSingle();
    if (data) await sb.from("rappels_plans").update({ sub: subsOf(data.sub).filter((s) => !dead.has(s.endpoint)) }).eq("id", id);
  }
  return { sent, relanced, gone: gone.size };
}

/* Purge : traitements terminés depuis 30 jours. */
export async function purgeRappels() {
  const limit = new Date(Date.now() - 30 * 24 * 60 * MIN).toISOString();
  const { error, count } = await getSupabaseAdmin().from("rappels_plans").delete({ count: "exact" }).lt("ends_at", limit);
  if (error) return { skipped: error.message };
  return { deleted: count || 0 };
}
