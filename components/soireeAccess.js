"use client";
/*
 * Soirée Jukebox + Clic-Clac reliée par le super-admin : les accès organisateur d'une app
 * ouvrent l'autre sans redemander de code. Le serveur vérifie le lien dans les deux sens
 * (soirée → album : options.photos.album ; album → soirée : settings.jukebox) et les accès
 * présentés. Sans accès ou sans lien : rien (le code est demandé comme d'habitude).
 */
import { getAdminToken as jbAdmin, getSuperToken as jbSuper, authHeaders as jbHeaders, setAdminToken as setJbAdmin } from "@/components/jukebox/storage";
import { adminToken as ccAdmin, superToken as ccSuper, storage as ccStorage } from "@/components/clicclac/client";

async function post(url, headers, body) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), cache: "no-store" });
  const d = await res.json().catch(() => ({}));
  return res.ok ? d.token || null : null;
}

/* Espace organisateur de l'album, depuis les accès de la soirée Jukebox reliée → jeton album ou null. */
export async function clicclacFromJukebox(album, jukebox) {
  if (!album || !jukebox || !(jbAdmin(jukebox) || jbSuper())) return null;
  const t = await post(`/api/clicclac/${album}/auth`, jbHeaders(jukebox), { jukebox: true }).catch(() => null);
  if (t) ccStorage.set(`cc_admin_${album}`, t);
  return t;
}

/* Page Organiser de la soirée, depuis les accès d'un des albums autorisés → jeton régie ou null. */
export async function jukeboxFromClicclac(jukebox, albums) {
  if (!jukebox) return null;
  for (const album of albums || []) {
    const cc = ccAdmin(album) || ccSuper();
    if (!cc) continue;
    const t = await post(`/api/jukebox/${jukebox}/join`, { "x-cc-auth": cc }, { album }).catch(() => null);
    if (t) { setJbAdmin(jukebox, t); return t; }
  }
  return null;
}
