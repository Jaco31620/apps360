/*
 * Rappels — service worker (portée /rappels). Affiche les notifications envoyées
 * par le serveur, même app fermée ; bouton « ✓ Fait » sans ouvrir l'app.
 * Pas de gestionnaire fetch : aucune page n'est interceptée.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: "Rappel", body: e.data ? e.data.text() : "" }; }
  const opts = {
    body: d.body || "",
    tag: d.tag || "rappel",
    renotify: true,
    requireInteraction: true,
    silent: !!d.silent,
    icon: "/icons/rappels-192.png",
    badge: "/icons/rappels-badge.png",
    data: { eid: d.eid, tok: d.tok, at: d.at, pid: d.pid },
    actions: d.eid ? [{ action: "done", title: "Fait" }] : [],
  };
  if (!d.silent) opts.vibrate = [400, 200, 400, 200, 400];
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || "Rappel", opts),
    // app ouverte : elle se met à jour
    self.clients.matchAll({ type: "window" }).then((cs) => cs.forEach((c) => c.postMessage({ rappels: "push" }))),
  ]));
});

const markDone = (data) => fetch("/api/rappels", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ action: "done", eid: data.eid, tok: data.tok }),
}).catch(() => null);

self.addEventListener("notificationclick", (e) => {
  const data = e.notification.data || {};
  e.notification.close();
  if (e.action === "done" && data.eid) {
    e.waitUntil(markDone(data).then(() => self.clients.matchAll({ type: "window" }).then((cs) => cs.forEach((c) => c.postMessage({ rappels: "done" })))));
    return;
  }
  // écran « Prise » de l'app : traitement à appliquer, heure, bouton « C'est fait »
  const prise = data.at ? { at: data.at, e: data.eid, t: data.tok, p: data.pid || "" } : null;
  const url = prise ? `/rappels?prise=${prise.at}&e=${prise.e}&t=${prise.t}&p=${prise.p}` : "/rappels";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    const c = cs.find((w) => new URL(w.url).pathname.startsWith("/rappels"));
    if (!c) return self.clients.openWindow(url);
    if (prise) c.postMessage({ rappels: "open", prise });
    return c.focus();
  }));
});
