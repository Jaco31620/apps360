/*
 * Rappels — envoi des notifications arrivées à l'heure. Vercel Cron, chaque minute
 * (vercel.json). Exige « Authorization: Bearer <CRON_SECRET> » si le secret est défini.
 */
import { sendDue } from "@/lib/rappelsServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (secret && (request.headers.get("authorization") || "") !== `Bearer ${secret}`) {
    return Response.json({ status: "error", reason: "unauthorized" }, { status: 401 });
  }
  try {
    return Response.json({ status: "ok", ...(await sendDue()) });
  } catch (e) {
    console.error("rappels cron:", e);
    return Response.json({ status: "error", reason: String(e?.message || e) }, { status: 500 });
  }
}
