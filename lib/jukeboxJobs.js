/*
 * Jukebox — journal des tâches de nuit (SERVEUR uniquement). Chaque tâche note
 * son dernier passage dans jukebox_config (« job:<nom> », une clé par tâche :
 * pas d'écriture concurrente) : quand, réussi ou non, résumé, dernier succès,
 * échecs d'affilée. Le super-admin les affiche sur un seul panneau ; une tâche
 * sans succès depuis plus de 2 nuits déclenche un e-mail (au plus un par jour),
 * envoyé en fin de nuit (dernier passage de /api/jukebox/enrich, 7 h 50).
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { sendMail, CONTACT_EMAIL, SITE } from "@/lib/clicclac/mail";
import { mailPage, para } from "@/lib/mail";

/* Tâches suivies, dans l'ordre de la nuit (crons vercel.json en UTC ; heures de Paris en hiver). */
export const JOBS = [
  { id: "refresh", label: "Revérification des vidéos", when: "5 h 30" },
  { id: "backup", label: "Sauvegarde du catalogue", when: "5 h 30" },
  { id: "stats", label: "Statistiques de la veille", when: "6 h" },
  { id: "counts", label: "Contrôle des compteurs des files", when: "6 h" },
  { id: "prefill", label: "Pré-remplissage", when: "6 h" },
  { id: "clips", label: "Recherche des versions manquantes", when: "6 h" },
  { id: "enrich", label: "Enrichissement (année, langue)", when: "6 h – 7 h 50, toutes les 10 min" },
];
const STALE_MS = 50 * 3600e3; // plus de 2 nuits sans succès : alerte
const sb = () => getSupabaseAdmin().from("jukebox_config");

/* Passage d'une tâche. ok : réussi (un arrêt sur quota est une réussite) ;
 * summary : quelques chiffres ; jamais bloquant. */
export async function noteJob(id, ok, summary = {}) {
  try {
    const { data } = await sb().select("value").eq("key", `job:${id}`).maybeSingle();
    const prev = data?.value ? JSON.parse(data.value) : {};
    const at = new Date().toISOString();
    const next = { at, ok: !!ok, summary, lastOk: ok ? at : prev.lastOk || null, fails: ok ? 0 : (prev.fails || 0) + 1, since: prev.since || at };
    await sb().upsert({ key: `job:${id}`, value: JSON.stringify(next) });
  } catch (e) { console.error("jukebox noteJob:", id, e?.message || e); }
}

/* État des tâches (une lecture) : [{ id, label, when, at, ok, summary, lastOk, fails, stale }]. */
export async function jobsState(now = Date.now()) {
  const { data } = await sb().select("key,value").like("key", "job:%");
  const by = Object.fromEntries((data || []).map((r) => { try { return [r.key.slice(4), JSON.parse(r.value)]; } catch (e) { return [r.key.slice(4), null]; } }));
  return JOBS.map((j) => {
    const s = by[j.id] || null;
    // jamais réussie : comptée depuis son 1er passage noté (pas d'alerte avant le 1er passage)
    const ref = s ? new Date(s.lastOk || s.since || s.at).getTime() : null;
    return { ...j, ...(s || {}), stale: ref != null && now - ref > STALE_MS };
  });
}

/* Alerte par e-mail : tâches sans succès depuis plus de 2 nuits, une fois par jour. */
export async function alertJobs() {
  try {
    const bad = (await jobsState()).filter((j) => j.stale);
    if (!bad.length) return { sent: false };
    const day = new Date().toISOString().slice(0, 10);
    const { data } = await sb().select("value").eq("key", "job_alert_day").maybeSingle();
    if (data?.value === day) return { sent: false, already: true };
    await sb().upsert({ key: "job_alert_day", value: day });
    const text = `Tâches de nuit du Jukebox sans succès depuis plus de 2 nuits :\n\n${bad.map((j) => `• ${j.label} : dernier succès ${j.lastOk ? new Date(j.lastOk).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) : "jamais"}${j.fails ? `, ${j.fails} échec${j.fails > 1 ? "s" : ""} d'affilée` : ", aucun passage noté depuis"}${j.summary?.error ? ` (${j.summary.error})` : ""}`).join("\n")}\n\nDétail : ${SITE}/jukebox/admin (panneau 🌙 Nuit).`;
    await sendMail({ from: "Jukebox <noreply@apps360.fr>", to: CONTACT_EMAIL, subject: "⚠️ Jukebox : tâches de nuit en échec", text, html: mailPage("jukebox", para(text)) });
    return { sent: true, jobs: bad.map((j) => j.id) };
  } catch (e) {
    console.error("jukebox alertJobs:", e?.message || e);
    return { sent: false, error: String(e?.message || e) };
  }
}
