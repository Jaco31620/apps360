/*
 * Route CRON — pré-remplissage de la mémoire des titres du jukebox (voir
 * lib/jukeboxPrefill.js). Déclenchée chaque jour à 5 h UTC (vercel.json),
 * avant la remise à zéro du quota YouTube : utilise le reste du quota du jour,
 * puis la recherche des versions manquantes (paroles, clips : lib/jukeboxClip.js).
 * Avant tout : les stats de la veille (lib/jukeboxStats.js).
 * Puis lance l'enrichissement de la mémoire, sur ses propres fonctions
 * (/api/jukebox/enrich), quoi qu'il soit arrivé ici.
 * Même protection que /api/keep-alive (CRON_SECRET si défini).
 */
import { tooMany } from "@/lib/jukeboxRate";
import { runPrefill } from "@/lib/jukeboxPrefill";
import { launchEnrichRound } from "@/lib/jukeboxEnrich";
import { scanVersions } from "@/lib/jukeboxClip";
import { noteJob, alertJobs } from "@/lib/jukeboxJobs";
import { snapshotStats, checkStatusCounts } from "@/lib/jukeboxStats";
import { findDuplicates } from "@/lib/jukeboxLibrary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (secret && (request.headers.get("authorization") || "") !== `Bearer ${secret}`)
    return Response.json({ status: "error", reason: "unauthorized" }, { status: 401 });
  // sans secret : seulement dans le créneau du cron (ne pas vider le quota d'une soirée)
  const h = new Date().getUTCHours();
  if (!secret && (h < 5 || h > 6))
    return Response.json({ status: "error", reason: "outside window" }, { status: 403 });
  if (!secret && await tooMany("prefill", 2, 7200)) // sans secret : pas d'appels répétés dans le créneau
    return Response.json({ status: "error", reason: "too many" }, { status: 429 });
  try {
    const start = Date.now();
    await alertJobs(); // tâches sans succès depuis 2 nuits : e-mail (la revérification et la sauvegarde de 4 h 30 sont passées)
    // stats de la veille (rapide, sans quota) : avant que des soirées soient supprimées
    await snapshotStats().then((r) => noteJob("stats", true, r), (e) => noteJob("stats", false, { error: String(e?.message || e) }));
    // doublons recalculés (nombre noté pour les compteurs) puis compteurs de la base contrôlés
    await findDuplicates().catch(() => {});
    await checkStatusCounts().then((r) => noteJob("counts", r.ok, r), (e) => noteJob("counts", false, { error: String(e?.message || e) }));
    const prefill = await runPrefill(150e3).catch(async (e) => { await noteJob("prefill", false, { error: String(e?.message || e) }); throw e; });
    await noteJob("prefill", prefill.stop !== "error", { found: prefill.found, failed: prefill.failed, remaining: prefill.remaining, stop: prefill.stop, ...(prefill.error ? { error: prefill.error } : {}) });
    // versions manquantes : après le pré-remplissage (prioritaire), avec le reste du quota
    const scan = prefill.stop === "quota" ? { stop: "quota", skipped: true }
      : await scanVersions(Math.max(0, 270e3 - (Date.now() - start))).catch((e) => ({ error: String(e?.message || e) }));
    if (!scan.skipped) await noteJob("clips", !scan.error && scan.stop !== "error", { paroles: scan.paroles, clips: scan.clips, review: scan.review, failed: scan.failed, remaining: scan.remaining, stop: scan.stop, ...(scan.error ? { error: scan.error } : {}) });
    else await noteJob("clips", true, { stop: "quota" }); // quota épuisé par le pré-remplissage : rien à chercher ce soir
    return Response.json({ status: "ok", ...prefill, scan });
  } catch (e) {
    console.error("jukebox prefill:", e);
    return Response.json({ status: "error", reason: String(e?.message || e) }, { status: 500 });
  } finally {
    await launchEnrichRound(new URL(request.url).origin, 1);
  }
}
