/*
 * Route PUBLIQUE — accès organisateur d'un appareil : { pin } (code
 * organisateur) → { token } (30 jours, propre à l'appareil).
 */
import { loadSession, presenterToken, checkPresenterCode, overLimit } from "@/lib/avisServer";
import { clientIp } from "@/lib/jukeboxRate";
import { metered } from "@/lib/usageMeter";

export const runtime = "nodejs";

const fail = (error, status) => Response.json({ error }, { status });

async function POST_(req, { params }) {
  const { code } = await params;
  let body;
  try { body = await req.json(); } catch (e) { return fail("Requête invalide.", 400); }
  try {
    const s = await loadSession(code);
    if (!s) return fail("Session introuvable.", 404);
    // par adresse et par session : un inconnu ne peut pas bloquer l'organisateur
    if (await overLimit(`avis:pin:${s.id}:${clientIp(req)}`, 20, 600))
      return fail("Trop d'essais : réessayez dans 10 minutes.", 429);
    if (!checkPresenterCode(body?.pin, s)) return fail("Code organisateur incorrect.", 403);
    return Response.json({ token: presenterToken(s) });
  } catch (e) {
    console.error("avis join:", e);
    return fail("Connexion impossible, réessayez.", 502);
  }
}

// mesure de consommation (lib/usageMeter.js)
export const POST = metered(POST_);
