/*
 * Route PUBLIQUE — accès régie d'un nouvel appareil (lib/jukeboxAccess.js).
 * Body : { pin, link? } (code régie à 6 chiffres ; link : venu du lien direct de l'organisateur) ou { pass } (QR à usage unique)
 *        ou { album: code } : organisateur d'un album Clic-Clac autorisé pour la soirée par le super-admin
 *        (en-tête x-cc-auth, lien vérifié dans les deux sens).
 * Réponse : { token } (jeton propre à l'appareil, gardé en localStorage).
 */
import { loadSession } from "@/lib/jukeboxServer";
import { joinWithCode, joinWithPass } from "@/lib/jukeboxAccess";
import { logEvent } from "@/lib/jukeboxEvents";
import { deviceLabel } from "@/lib/jukeboxAccess";
import { metered } from "@/lib/usageMeter";
import { createDevice } from "@/lib/jukeboxAccess";
import { loadAlbum, roleFor } from "@/lib/clicclac/server";
import { photosOf } from "@/lib/jukeboxPhotos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function POST_(req, { params }) {
  const { code } = await params;
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  try {
    const s = await loadSession(code);
    if (!s) return Response.json({ error: "Jukebox introuvable." }, { status: 404 });
    const ua = req.headers.get("user-agent") || "";
    if (body?.album) {
      const c = String(body.album || "").toUpperCase();
      const a = photosOf(s.options).albums.some((x) => x.album === c) ? await loadAlbum(c) : null;
      const role = a && a.settings?.jukebox === s.code ? roleFor(req, a) : null;
      if (role !== "admin" && role !== "super") return Response.json({ error: "Accès refusé." }, { status: 401 });
      const token = await createDevice(s.id, `${deviceLabel(ua)} · via Clic-Clac`);
      await logEvent(s.id, "device_join", null, { device: deviceLabel(ua), via: "accès Clic-Clac" });
      return Response.json({ ok: true, token });
    }
    const r = body?.pass ? await joinWithPass(s, body.pass, ua) : await joinWithCode(s, body?.pin, ua);
    if (r.error && r.status === 403 && body?.link) r.error = "Ce lien n'est plus valable (le code organisateur a changé) : demandez le nouveau, ou tapez le code.";
    if (r.error) return Response.json({ error: r.error }, { status: r.status });
    await logEvent(s.id, "device_join", null, { device: deviceLabel(ua), via: body?.pass ? "QR" : body?.link ? "lien organisateur" : "code organisateur" });
    return Response.json({ ok: true, token: r.token });
  } catch (e) {
    console.error("jukebox join:", e);
    return Response.json({ error: "Connexion impossible, réessayez." }, { status: 502 });
  }
}

// mesure de consommation (lib/usageMeter.js)
export const POST = metered(POST_);
