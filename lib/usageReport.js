/*
 * Backoffice « 📊 Consommation » : mise en forme des lignes du compteur
 * (table usage_meter, lib/usageMeter.js). Fonctions pures, sans lecture en base.
 * Ordres de grandeur : le compteur mesure le temps de calcul (CPU) des routes des
 * apps ; Vercel en compte un peu plus (démarrages, pages), et l'egress Supabase n'y est pas.
 */

export const APP_LABELS = { jukebox: "Jukebox", clicclac: "Clic-Clac", nuage: "Nuage de mots", _autre: "Reste du site" };
export const appLabel = (a) => APP_LABELS[a] || a;

/* Type de page appelante (suffixe « ?… » ajouté par le compteur) */
const CALLERS = {
  guest: "invités", ecran: "écran", "ecran+son": "télé qui joue la musique", "ecran+distance": "soirée à distance",
  tv: "télé jumelée", jukebox: "intégré à l'écran Jukebox", "tv+jukebox": "intégré à l'écran Jukebox",
};
/* Route principale ou sous-route, en clair */
const ROUTES = {
  jukebox: { "": "État de la soirée", admin: "Actions de l'organisateur", answer: "Réponses au blind test", search: "Recherche de titres", catalog: "Catalogue", playlist: "Playlist", skip: "Passer son titre", tv: "Jumelage télé" },
  clicclac: { "": "Album", live: "Diaporama", photos: "Photos", "photos/*": "Photo", "photos/*/hd": "Photo HD", book: "Livre d'or" },
  nuage: { "": "Nuage" },
};
const VERBS = { GET: "lecture", POST: "envoi", DELETE: "suppression", PATCH: "modification", PUT: "envoi" };

export function routeLabel(app, route, method) {
  const [path, caller] = String(route || "").split("?");
  const base = ROUTES[app]?.[path] ?? (path || "principale");
  const who = caller ? CALLERS[caller] || caller : app === "jukebox" && path === "" && method === "GET" ? "organisateur, affiche…" : "";
  const verb = VERBS[method] || method;
  return `${base}${verb && !(method === "GET" && path === "") ? ` (${verb})` : ""}${who ? ` · ${who}` : ""}`;
}

/* Jour à Paris (AAAA-MM-JJ), pour regrouper par date locale */
const parisDay = (iso) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

const add = (m, k, init) => { if (!m.has(k)) m.set(k, init()); return m.get(k); };
const bySize = (a, b) => b.cpu - a.cpu || b.calls - a.calls;

/* rows : [{ hour, app, code, route, method, calls, cpu_ms }] ; names : { "jukebox:611623": "Anniversaire" } */
export function buildReport(rows, names = {}) {
  const total = { cpu: 0, calls: 0 };
  const apps = new Map(), days = new Map(), events = new Map();
  for (const r of rows || []) {
    const cpu = Number(r.cpu_ms) / 1000 || 0, calls = Number(r.calls) || 0;
    total.cpu += cpu; total.calls += calls;
    const a = add(apps, r.app, () => ({ app: r.app, cpu: 0, calls: 0 }));
    a.cpu += cpu; a.calls += calls;
    const day = parisDay(r.hour);
    const d = add(days, day, () => ({ day, cpu: 0, calls: 0, apps: {} }));
    d.cpu += cpu; d.calls += calls; d.apps[r.app] = (d.apps[r.app] || 0) + cpu;
    if (r.app === "_autre" || !r.code || r.code === "-" || r.code === "?") continue;
    const key = `${r.app}:${r.code}`;
    const e = add(events, key, () => ({ key, app: r.app, code: r.code, name: names[key] || null, cpu: 0, calls: 0, first: r.hour, last: r.hour, routes: new Map(), hours: new Map() }));
    e.cpu += cpu; e.calls += calls;
    if (r.hour < e.first) e.first = r.hour;
    if (r.hour > e.last) e.last = r.hour;
    const label = routeLabel(r.app, r.route, r.method);
    const rt = add(e.routes, label, () => ({ label, cpu: 0, calls: 0 }));
    rt.cpu += cpu; rt.calls += calls;
    const h = add(e.hours, r.hour, () => ({ hour: r.hour, cpu: 0, calls: 0 }));
    h.cpu += cpu; h.calls += calls;
  }
  return {
    total,
    apps: [...apps.values()].sort(bySize),
    days: [...days.values()].sort((a, b) => (a.day < b.day ? 1 : -1)),
    events: [...events.values()].sort(bySize).map((e) => ({
      ...e,
      routes: [...e.routes.values()].sort(bySize),
      hours: [...e.hours.values()].sort((a, b) => (a.hour < b.hour ? -1 : 1)),
    })),
  };
}

/* Durée de calcul lisible : « 42 s », « 3,5 min », « 16 min », « 1 h 05 » */
export function fmtCpu(s) {
  if (!(s > 0)) return "0 s";
  if (s < 1) return "< 1 s";
  if (s < 60) return `${Math.round(s)} s`;
  const m = s / 60;
  if (m < 10) return `${m.toFixed(1).replace(".", ",")} min`;
  if (m < 60) return `${Math.round(m)} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${String(Math.round(m - h * 60)).padStart(2, "0")}`;
}
