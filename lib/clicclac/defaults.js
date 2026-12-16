/*
 * Clic-Clac — valeurs de départ des nouveaux albums (super-admin), côté SERVEUR :
 * { settings (droits compris), live (écran d'affichage) }, rangées dans jukebox_config
 * « clicclac_defaults » (pas de SQL dédié). Rien d'enregistré : droits « Simple ».
 */
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeSettings, normalizeLive, RIGHT_PRESETS } from "./settings";

const KEY = "clicclac_defaults";
/* Propres à un album : jamais dans les valeurs de départ. */
const clean = (s) => normalizeSettings({ ...s, customFrame: null, jukebox: null, uploadsOpen: true });

export async function loadDefaults() {
  const { data, error } = await getSupabaseAdmin().from("jukebox_config").select("value").eq("key", KEY).maybeSingle();
  if (error) throw error;
  let v = null;
  try { v = data ? JSON.parse(data.value) : null; } catch (e) { v = null; }
  return { settings: clean({ ...v?.settings, rights: v?.settings?.rights || RIGHT_PRESETS[0].rights }), live: normalizeLive(v?.live) };
}

export async function saveDefaults({ settings, live }) {
  const cur = await loadDefaults();
  const next = {
    settings: clean({ ...cur.settings, ...settings, rights: { ...cur.settings.rights, ...settings?.rights } }),
    live: normalizeLive({ ...cur.live, ...live }),
  };
  const { error } = await getSupabaseAdmin().from("jukebox_config").upsert({ key: KEY, value: JSON.stringify(next) });
  if (error) throw error;
  return next;
}
