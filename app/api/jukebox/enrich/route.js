/*
 * Route de nuit — enrichissement de la mémoire des titres (année, langue, ISRC,
 * vérification des années ; lib/jukeboxEnrich.js). Appelée par le cron toutes
 * les 10 min de 5 h à 6 h 50 UTC (vercel.json) : chaque passage fait le tour
 * suivant de la nuit, ou rien si elle est finie ou qu'un tour est en cours.
 * Sans quota YouTube. Même protection que /api/jukebox/prefill (CRON_SECRET si défini).
 */
import { tooMany } from "@/lib/jukeboxRate";
import { enrichNightStep } from "@/lib/jukeboxEnrich";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (secret && (request.headers.get("authorization") || "") !== `Bearer ${secret}`)
    return Response.json({ status: "error", reason: "unauthorized" }, { status: 401 });
  const h = new Date().getUTCHours();
  if (!secret && (h < 5 || h > 6))
    return Response.json({ status: "error", reason: "outside window" }, { status: 403 });
  if (!secret && await tooMany("enrich", 16, 10800))
    return Response.json({ status: "error", reason: "too many" }, { status: 429 });
  try {
    return Response.json({ status: "ok", ...(await enrichNightStep()) });
  } catch (e) {
    console.error("jukebox enrich:", e);
    return Response.json({ status: "error", reason: String(e?.message || e) }, { status: 500 });
  }
}
