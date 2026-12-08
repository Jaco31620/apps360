/*
 * Route PUBLIQUE — création d'une session Avis (sans compte). Renvoie le code
 * participant, le jeton organisateur de l'appareil et le code organisateur.
 */
import { createSession, presenterToken } from "@/lib/avisServer";
import { tooMany, clientIp } from "@/lib/jukeboxRate";
import { MAX_TITLE_LEN } from "@/lib/avis";
import { metered } from "@/lib/usageMeter";

export const runtime = "nodejs";

async function POST_(req) {
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  const title = String(body?.title || "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LEN);
  if (!title) return Response.json({ error: "Merci d'indiquer le titre de l'atelier." }, { status: 400 });
  try {
    if (await tooMany(`avis:new:${clientIp(req)}`, 30, 3600))
      return Response.json({ error: "Trop de sessions créées : réessayez dans une heure." }, { status: 429 });
    const s = await createSession({ title });
    return Response.json({ code: s.code, token: presenterToken(s), presenterCode: s.presenter_code });
  } catch (e) {
    console.error("avis create:", e);
    return Response.json({ error: "Création impossible pour le moment." }, { status: 502 });
  }
}

// mesure de consommation (lib/usageMeter.js)
export const POST = metered(POST_);
