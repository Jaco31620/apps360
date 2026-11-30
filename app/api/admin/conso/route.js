/* Backoffice — consommation (compteur usage_meter). POST { token, days } (jeton du backoffice).
 * Rend les lignes brutes de la période et le nom des soirées / albums / nuages concernés. */
import { verifyToken } from "@/lib/clicclac/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

const TABLES = { jukebox: ["jukebox_sessions", "name"], clicclac: ["clicclac_albums", "name"], nuage: ["nuage_sessions", "question"] };
const PAGE = 1000, MAX = 30000;

export async function POST(req) {
  let b;
  try { b = await req.json(); } catch (e) { return Response.json({ error: "Requête invalide." }, { status: 400 }); }
  if (verifyToken(b?.token)?.scope !== "apps360:admin") return Response.json({ error: "Session expirée : reconnectez-vous." }, { status: 401 });
  const days = [1, 7, 30, 92].includes(Number(b.days)) ? Number(b.days) : 7;
  const since = new Date(Date.now() - days * 86400e3);
  since.setUTCMinutes(0, 0, 0);
  try {
    const sb = getSupabaseAdmin();
    const rows = [];
    for (let from = 0; from < MAX; from += PAGE) {
      const { data, error } = await sb.from("usage_meter").select("hour,app,code,route,method,calls,cpu_ms")
        .gte("hour", since.toISOString()).order("hour").range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < PAGE) break;
    }
    // noms : une requête par app, seulement pour les codes présents
    const names = {};
    await Promise.all(Object.entries(TABLES).map(async ([app, [table, col]]) => {
      const codes = [...new Set(rows.filter((r) => r.app === app && r.code && r.code !== "-" && r.code !== "?").map((r) => r.code))].slice(0, 300);
      if (!codes.length) return;
      const { data } = await sb.from(table).select(`code,${col}`).in("code", codes);
      for (const x of data || []) names[`${app}:${x.code}`] = x[col];
    }));
    return Response.json({ since: since.toISOString(), days, rows, names, truncated: rows.length >= MAX });
  } catch (e) {
    console.error("admin conso:", e);
    const missing = e?.code === "42P01" || e?.code === "PGRST205";
    return Response.json({ error: missing ? "Table absente : SQL scripts/usage.sql à exécuter dans Supabase." : "Lecture impossible, réessayez." }, { status: 502 });
  }
}
