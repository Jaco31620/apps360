/*
 * Super-admin — liste des albums (avec utilisation), création, et valeurs de départ
 * des nouveaux albums (PATCH { defaults: { settings?, live? } }).
 * À la création, le code admin (PIN) est renvoyé UNE seule fois (seule son
 * empreinte est stockée) ; il peut être régénéré ensuite.
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isSuper, createAlbum, useR2, fetchAll } from "@/lib/clicclac/server";
import { normalizeSettings, MAX_NAME } from "@/lib/clicclac/settings";
import { loadDefaults, saveDefaults } from "@/lib/clicclac/defaults";
import { isEmail } from "@/lib/clicclac/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req) {
  if (!isSuper(req)) return Response.json({ error: "Accès refusé." }, { status: 401 });
  try {
    const sb = getSupabaseAdmin();
    const { data: albums, error } = await sb.from("clicclac_albums").select("id,code,name,event_date,admin_email,settings,expires_at,created_at").order("created_at", { ascending: false });
    if (error) throw error;
    const photos = await fetchAll(() => sb.from("clicclac_photos").select("album_id,bytes,status").order("id"));
    const usage = {};
    for (const p of photos) {
      const u = (usage[p.album_id] ??= { photos: 0, pending: 0, bytes: 0 });
      u.photos++; u.bytes += p.bytes || 0; if (p.status === "pending") u.pending++;
    }
    return Response.json({
      albums: albums.map((a) => ({ ...a, settings: normalizeSettings(a.settings), usage: usage[a.id] || { photos: 0, pending: 0, bytes: 0 } })),
      defaults: await loadDefaults(),
      totalBytes: photos.reduce((s, p) => s + (p.bytes || 0), 0),
      storage: useR2() ? "r2" : "supabase",
    }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("clicclac albums GET:", e);
    return Response.json({ error: "Chargement impossible." }, { status: 502 });
  }
}

export async function POST(req) {
  if (!isSuper(req)) return Response.json({ error: "Accès refusé." }, { status: 401 });
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  const name = String(body?.name || "").normalize("NFC").trim().slice(0, MAX_NAME);
  if (!name) return Response.json({ error: "Nom de l'événement requis." }, { status: 400 });
  const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(body?.eventDate || "") ? body.eventDate : null;
  try {
    const r = await createAlbum({ name, eventDate, adminEmail: isEmail(body?.adminEmail) ? body.adminEmail.trim() : null, settings: body?.settings, live: body?.live });
    if (r) return Response.json(r);
    return Response.json({ error: "Génération du code impossible, réessayez." }, { status: 503 });
  } catch (e) {
    console.error("clicclac albums POST:", e);
    return Response.json({ error: "Création impossible." }, { status: 502 });
  }
}

export async function PATCH(req) {
  if (!isSuper(req)) return Response.json({ error: "Accès refusé." }, { status: 401 });
  let body;
  try { body = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  try {
    return Response.json({ defaults: await saveDefaults(body?.defaults || {}) });
  } catch (e) {
    console.error("clicclac defaults PATCH:", e);
    return Response.json({ error: "Enregistrement impossible." }, { status: 502 });
  }
}
