"use client";
/*
 * Super-admin — statistiques. Période au choix (30 jours, 12 mois, tout),
 * lue dans les stats par jour écrites la nuit (lib/jukeboxStats.js, SQL v47) :
 * les soirées supprimées restent comptées. Le jour en cours est calculé en
 * direct. En plus : quota YouTube jour par jour, chansons les plus jouées et
 * les plus zappées (→ revue), titres demandés sans vidéo (→ pré-remplissage),
 * couverture du catalogue, blind test, ❤️ J'aime, exports CSV.
 * Sans le SQL v47 : tout est calculé en direct sur les soirées encore présentes.
 */
import { useCallback, useEffect, useState } from "react";
import { formatCode, getSuperToken } from "../storage";
import { SongMemory } from "./SongMemory";

const monthLabel = (k) => new Date(`${k}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
const monthShort = (k) => new Date(`${k}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
const dayLabel = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const dayShort = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const pc = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const QUOTA_UNITS = 10000; // quota YouTube du jour
const INCIDENTS = {
  player_error: "erreurs du lecteur", stuck: "chargements bloqués", retry_next: "relances réseau",
  false_end: "fins annoncées trop tôt", duplicate_tab: "lecteurs en double", autoplay_blocked: "lectures automatiques bloquées",
};
const PERIODS = [{ id: 30, label: "30 jours" }, { id: 365, label: "12 mois" }, { id: 0, label: "Tout" }];

function csv(rows) {
  const cell = (v) => {
    const s = v == null ? "" : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(";")).join("\n"); // BOM + « ; » : ouverture directe dans Excel
}
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : "");

const Box = ({ title, right, children }) => (
  <div className="bg-white rounded-2xl border border-purple-100 p-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
      <h2 className="font-bold text-gray-900">{title}</h2>
      {right}
    </div>
    {children}
  </div>
);
const Tile = ({ label, value, sub, warn, onClick }) => {
  const C = onClick ? "button" : "div";
  return (
    <C onClick={onClick} className={`text-left bg-white rounded-2xl border px-4 py-3 ${warn ? "border-red-200 bg-red-50" : "border-purple-100"} ${onClick ? "hover:border-fuchsia-400" : ""}`}>
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`text-2xl font-black tabular-nums ${warn ? "text-red-700" : "text-gray-900"}`}>{value}</p>
      {sub && <p className="text-xs text-gray-400">{sub}</p>}
    </C>
  );
};

/* Barres verticales d'une seule série : survol = détail (title), quelques dates sous l'axe. */
function Bars({ items, limit = null, height = "h-28" }) {
  const max = Math.max(1, limit || 0, ...items.map((x) => x.v));
  const every = Math.max(1, Math.ceil(items.length / 6));
  return (
    <div>
      <div className={`relative flex items-end gap-[2px] ${height} border-b border-gray-200`}>
        {limit != null && <div className="absolute left-0 right-0 border-t border-dashed border-red-300" style={{ bottom: `${(100 * limit) / max}%` }} title="limite du jour" />}
        {items.map((x) => (
          <div key={x.k} title={x.tip} className="group flex-1 h-full flex items-end min-w-0 cursor-default">
            <div className={`w-full rounded-t ${x.warn ? "bg-red-400 group-hover:bg-red-600" : "bg-fuchsia-400 group-hover:bg-fuchsia-700"} ${x.live ? "opacity-60" : ""}`}
              style={{ height: `${x.v ? Math.max(2, (100 * x.v) / max) : 0}%` }} />
          </div>
        ))}
      </div>
      <div className="flex gap-[2px] mt-1">
        {items.map((x, i) => (
          <div key={x.k} className="flex-1 min-w-0 text-[10px] text-gray-400 text-center whitespace-nowrap overflow-visible">
            {i % every === 0 || i === items.length - 1 ? x.label : ""}
          </div>
        ))}
      </div>
    </div>
  );
}

/* Cumul des jours : totaux + soirées (une soirée sur plusieurs jours comptée une fois). */
function aggregate(days) {
  const t = { played: 0, skipped: 0, addsGuest: 0, addsOrg: 0, created: 0, createdWithCode: 0, codes: 0, incidents: {}, blind: { games: 0, answers: 0, found: 0 }, req: { received: 0, approved: 0, rejected: 0 } };
  const parties = new Map();
  for (const d of days) {
    for (const k of ["played", "skipped", "addsGuest", "addsOrg", "created", "createdWithCode", "codes"]) t[k] += d[k] || 0;
    for (const [k, v] of Object.entries(d.incidents || {})) t.incidents[k] = (t.incidents[k] || 0) + v;
    for (const k of ["games", "answers", "found"]) t.blind[k] += d.blind?.[k] || 0;
    for (const k of ["received", "approved", "rejected"]) t.req[k] += d.requests?.[k] || 0;
    for (const s of d.sessions || []) {
      if (!s.played && !s.skipped && !s.adds && !s.inc) continue;
      const p = parties.get(s.code) || parties.set(s.code, { code: s.code, name: s.name, org: s.org, day: d.day, played: 0, skipped: 0, adds: 0, guests: 0, inc: 0, min: 0 }).get(s.code);
      p.played += s.played; p.skipped += s.skipped; p.adds += s.adds; p.inc += s.inc; p.min += s.min;
      p.guests = Math.max(p.guests, s.guests); // mêmes invités d'un jour sur l'autre
    }
  }
  t.incTotal = Object.values(t.incidents).reduce((n, v) => n + v, 0);
  t.parties = [...parties.values()].filter((p) => p.played + p.skipped > 0 || p.adds > 0).sort((a, b) => b.day.localeCompare(a.day));
  return t;
}

export function Stats({ sessions = [], requests, activations, call }) {
  // revue d'un ou plusieurs titres, ouverte par-dessus les Stats (sans passer par le catalogue)
  const [rv, setRv] = useState(null); // { keys, title, blind }
  const onReview = (keys, title, blind = false) => keys.length && setRv({ keys, title, blind, at: Date.now() });
  const reviewHost = rv && <SongMemory reviewOnly call={call} focusReview={rv} />;
  const [period, setPeriod] = useState(() => { try { return Number(localStorage.getItem("jukebox:statsPeriod") ?? 30); } catch (e) { return 30; } });
  const [d, setD] = useState(undefined); // undefined : chargement ; null : erreur
  const load = useCallback(() => {
    setD(undefined);
    fetch(`/api/jukebox/super?stats=${period}`, { cache: "no-store", headers: { "x-jukebox-super": getSuperToken() || "" } })
      .then((r) => (r.ok ? r.json() : null)).then((j) => setD(j)).catch(() => setD(null));
  }, [period]);
  useEffect(load, [load]);
  const choose = (p) => { setPeriod(p); try { localStorage.setItem("jukebox:statsPeriod", String(p)); } catch (e) { /* ignoré */ } };

  const acts = activations || [];
  const req = requests || [];
  const exportSessions = () => download(`jukebox-soirees-${day(Date.now())}.csv`, csv([
    ["Code", "Nom", "Organisateur", "Créée le", "Titres joués", "En attente", "Dernière activité", "Fermeture", "État"],
    ...sessions.map((s) => [formatCode(s.code), s.name, s.organizer || "", day(Date.parse(s.createdAt)), s.played, s.queued, day(s.lastActivity), day(s.endsAt),
      s.closedReason ? "fermée" : "ouverte"]),
  ]));
  const exportRequests = () => download(`jukebox-demandes-${day(Date.now())}.csv`, csv([
    ["Reçue le", "Nom", "E-mail", "Date de la fête", "Invités", "Message", "État", "Traitée le", "Code"],
    ...req.map((r) => [day(Date.parse(r.createdAt)), r.name, r.email, r.date || "", r.guests || "", r.message || "",
      { pending: "en attente", approved: "validée", rejected: "refusée" }[r.status] || r.status, day(Date.parse(r.handledAt)), acts.find((a) => a.id === r.activationId)?.code || ""]),
  ]));
  const exportDays = () => download(`jukebox-stats-jours-${day(Date.now())}.csv`, csv([
    ["Jour", "Jukebox", "Titres joués", "Zappés", "Ajouts invités", "Ajouts organisateur", "Invités actifs", "Incidents", "Blind test : parties", "Réponses", "Trouvées", "Demandes reçues", "Jukebox créés"],
    ...(d?.days || []).map((x) => [x.day, (x.sessions || []).filter((s) => s.played + s.skipped + s.adds > 0).length, x.played, x.skipped, x.addsGuest, x.addsOrg, x.guests,
      Object.values(x.incidents || {}).reduce((n, v) => n + v, 0), x.blind?.games || 0, x.blind?.answers || 0, x.blind?.found || 0, x.requests?.received || 0, x.created]),
  ]));

  const pending = req.filter((r) => r.status === "pending").length;
  const exports = (
    <div className="flex flex-wrap gap-2">
      {d?.days?.length > 0 && <button onClick={exportDays} className="font-bold bg-gray-900 text-white px-4 py-2 rounded-full text-sm">⬇️ Stats jour par jour (CSV)</button>}
      <button onClick={exportSessions} className="font-bold bg-gray-100 px-4 py-2 rounded-full text-sm">⬇️ Jukebox présents (CSV)</button>
      {requests != null && <button onClick={exportRequests} className="font-bold bg-gray-100 px-4 py-2 rounded-full text-sm">⬇️ Demandes (CSV)</button>}
    </div>
  );
  const head = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex bg-gray-100 rounded-full p-0.5 text-sm">
        {PERIODS.map((p) => (
          <button key={p.id} onClick={() => choose(p.id)} className={`px-3 py-1 rounded-full font-bold ${period === p.id ? "bg-white shadow text-gray-900" : "text-gray-500"}`}>{p.label}</button>
        ))}
      </div>
      <button onClick={load} className="text-sm font-semibold text-purple-700 underline">Actualiser</button>
    </div>
  );

  if (d === undefined) return <div className="space-y-4">{head}<p className="text-sm text-gray-400">Chargement…</p></div>;
  if (d === null) return <div className="space-y-4">{head}<p className="text-sm text-red-600">Stats indisponibles pour le moment.</p>{exports}</div>;

  const t = aggregate(d.days || []);
  const parties = t.parties;
  const withMin = parties.filter((p) => p.min > 0);
  const avgMin = withMin.length ? Math.round(withMin.reduce((n, p) => n + p.min, 0) / withMin.length) : 0;
  const guestsAvg = parties.length ? Math.round(parties.reduce((n, p) => n + p.guests, 0) / parties.length) : 0;
  const plays = t.played + t.skipped;

  // barres : jour par jour (30 jours), sinon mois par mois
  const byMonth = period !== 30;
  const buckets = new Map();
  for (const x of d.days || []) {
    const k = byMonth ? x.day.slice(0, 7) : x.day;
    const b = buckets.get(k) || buckets.set(k, { k, played: 0, codes: new Set(), live: false }).get(k);
    b.played += x.played || 0;
    for (const s of x.sessions || []) if (s.played + s.skipped > 0) b.codes.add(s.code);
    b.live ||= !!x.live;
  }
  const bars = [...buckets.values()].map((b) => ({
    k: b.k, v: b.played, live: b.live, label: byMonth ? monthShort(b.k) : dayShort(b.k),
    tip: `${byMonth ? monthLabel(b.k) : dayLabel(b.k)} : ${plural(b.played, "titre joué", "titres joués")}, ${plural(b.codes.size, "jukebox", "jukebox")}${b.live ? " (en cours)" : ""}`,
  }));

  // par organisateur (code d'activation ; sans code : créée par le super-admin ou en mode ouvert)
  const orgs = new Map();
  for (const p of parties) {
    const k = p.org || "—";
    const o = orgs.get(k) || orgs.set(k, { org: k, parties: 0, played: 0, last: "" }).get(k);
    o.parties++; o.played += p.played; if (p.day > o.last) o.last = p.day;
  }
  const orgRows = [...orgs.values()].sort((a, b) => b.parties - a.parties || b.played - a.played);

  return (
    <div className="space-y-4">
      {reviewHost}
      {head}
      {d.needSql && (
        <p className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-3 py-2">
          SQL v47 à appliquer : en attendant, chiffres calculés sur les jukebox encore présents ; pas encore de titres zappés ni de titres introuvables.
        </p>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Tile label="🎵 Jukebox" value={parties.length} sub={`${plural(t.created, "créé")}${t.createdWithCode ? `, dont ${t.createdWithCode} avec un code` : ""}`} />
        <Tile label="🎵 Titres joués" value={t.played} sub={plays ? `${parties.length ? Math.round(plays / parties.length) : 0} par jukebox · ${pc(t.skipped, plays)} % zappés` : null} />
        <Tile label="🙋 Invités actifs" value={guestsAvg} sub={`par jukebox · ${pc(t.addsGuest, t.addsGuest + t.addsOrg)} % des ajouts par les invités`} />
        <Tile label="⏱️ Durée moyenne" value={avgMin ? `${Math.floor(avgMin / 60)} h ${String(avgMin % 60).padStart(2, "0")}` : "—"} sub="du 1er au dernier titre" />
        <Tile label="⚠️ Incidents" value={t.incTotal} warn={t.incTotal > 0} sub={t.incTotal ? Object.entries(t.incidents).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${v} ${INCIDENTS[k] || k}`).join(", ") : "lecteur sans erreur"} />
        <Tile label="📥 Demandes reçues" value={t.req.received} sub={`${t.req.approved} validées · ${t.req.rejected} refusées${pending ? ` · ${pending} en attente` : ""}`} />
        <Tile label="🎟️ Codes" value={`${acts.filter((a) => a.used > 0).length} / ${acts.length}`} sub={`utilisés (tous) · ${plural(t.codes, "créé")} sur la période`} />
        <Tile label="🕵️ Blind test" value={t.blind.games} sub={t.blind.answers ? `parties · ${pc(t.blind.found, t.blind.answers)} % de réponses trouvées` : "parties"} />
      </div>

      <Box title={byMonth ? "Titres joués par mois" : "Titres joués par jour"}>
        {bars.some((b) => b.v) ? <Bars items={bars} /> : <p className="text-sm text-gray-400">Aucun titre joué sur la période.</p>}
        <p className="text-xs text-gray-400 mt-2">Survolez une barre pour le détail ; plus pâle : jour en cours.</p>
      </Box>

      <Parties parties={parties} />
      {orgRows.length > 1 && (
        <Box title="Par organisateur">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-gray-400"><th className="py-1 font-semibold">Code d'activation</th><th className="font-semibold text-right">Jukebox</th><th className="font-semibold text-right">Titres joués</th><th className="font-semibold text-right">Dernière</th></tr></thead>
            <tbody>
              {orgRows.map((o) => (
                <tr key={o.org} className="border-t border-gray-100">
                  <td className="py-1.5 pr-2">{o.org === "—" ? <span className="text-gray-400">sans code (super-admin ou création libre)</span> : o.org}</td>
                  <td className="text-right tabular-nums">{o.parties}</td><td className="text-right tabular-nums">{o.played}</td>
                  <td className="text-right text-gray-500 whitespace-nowrap">{dayShort(o.last)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Box>
      )}

      <Quota quota={d.quota} />
      <TopSongs top={d.top} onReview={onReview} />
      <Misses misses={d.misses} call={call} onDone={load} />
      <Coverage c={d.coverage} />
      <BlindBox b={d.blind} onReview={onReview} />
      <LikeStats />
      {exports}
    </div>
  );
}

/* Soirées de la période : une ligne chacune, incidents en rouge. */
function Parties({ parties }) {
  const [all, setAll] = useState(false);
  if (!parties.length) return null;
  const shown = all ? parties : parties.slice(0, 10);
  return (
    <Box title={`Jukebox de la période (${parties.length})`}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-gray-400">
            <th className="py-1 font-semibold">Jour</th><th className="font-semibold">Jukebox</th><th className="font-semibold text-right">Joués</th>
            <th className="font-semibold text-right">Zappés</th><th className="font-semibold text-right">Invités</th><th className="font-semibold text-right">Durée</th><th className="font-semibold text-right">Incidents</th>
          </tr></thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.code} className="border-t border-gray-100">
                <td className="py-1.5 pr-2 whitespace-nowrap text-gray-500">{dayShort(p.day)}</td>
                <td className="pr-2"><span className="font-semibold text-gray-900">{p.name || formatCode(p.code)}</span>{p.org && <span className="text-gray-400"> · {p.org}</span>}</td>
                <td className="text-right tabular-nums">{p.played}</td>
                <td className="text-right tabular-nums text-gray-500">{p.skipped}</td>
                <td className="text-right tabular-nums">{p.guests}</td>
                <td className="text-right tabular-nums text-gray-500 whitespace-nowrap">{p.min ? `${Math.floor(p.min / 60)} h ${String(p.min % 60).padStart(2, "0")}` : "—"}</td>
                <td className={`text-right tabular-nums ${p.inc ? "text-red-700 font-bold" : "text-gray-400"}`}>{p.inc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {parties.length > 10 && <button onClick={() => setAll(!all)} className="mt-2 text-sm font-semibold text-purple-700 underline">{all ? "Afficher les 10 dernières" : `Tout afficher (${parties.length})`}</button>}
      <p className="text-xs text-gray-400 mt-2">Incidents : erreurs du lecteur, chargements bloqués, relances… — le détail est dans le journal du jukebox (onglet Jukebox créés), tant qu'il existe.</p>
    </Box>
  );
}

/* Quota YouTube des 30 derniers jours (jours de Google : remise à zéro à 9 h, heure de Paris). */
function Quota({ quota }) {
  if (!quota) return null;
  const last = quota.slice(-30);
  if (!last.length) return <Box title="📺 Quota YouTube"><p className="text-sm text-gray-400">L'historique se remplit à partir d'aujourd'hui (un jour archivé à chaque remise à zéro).</p></Box>;
  const full = last.filter((x) => x.units >= QUOTA_UNITS * 0.95).length;
  const avg = Math.round(last.reduce((n, x) => n + x.units, 0) / last.length);
  return (
    <Box title="📺 Quota YouTube" right={<span className="text-xs text-gray-500">{last.length} jours · moyenne {pc(avg, QUOTA_UNITS)} % · {plural(full, "jour")} au plafond</span>}>
      <Bars limit={QUOTA_UNITS} items={last.map((x) => ({
        k: x.day, v: x.units, live: x.live, warn: x.units >= QUOTA_UNITS * 0.95, label: dayShort(x.day),
        tip: `${dayLabel(x.day)} : ${x.units} unités (${pc(x.units, QUOTA_UNITS)} %) · ${plural(x.searches, "recherche")}${x.live ? " (en cours)" : ""}`,
      }))} />
      <p className="text-xs text-gray-400 mt-2">Compté par l'app (la console Google a le chiffre exact). Trait rouge : limite du jour ; la nuit utilise volontairement le reste du quota.</p>
    </Box>
  );
}

/* Les plus jouées / les plus zappées : un clic ouvre la revue. */
function TopSongs({ top, onReview }) {
  if (!top) return null;
  const list = (rows, field, title, empty) => (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <h3 className="text-sm font-bold text-gray-700">{title}</h3>
        {rows?.length > 0 && <button onClick={() => onReview(rows.map((r) => r.key).filter(Boolean), title)} className="text-xs font-semibold text-purple-700 underline">Revoir ces titres</button>}
      </div>
      {!rows ? <p className="text-xs text-gray-400">SQL v47 à appliquer.</p> : !rows.length ? <p className="text-xs text-gray-400">{empty}</p> : (
        <ol className="text-sm space-y-0.5">
          {rows.slice(0, 15).map((r, i) => (
            <li key={r.id}>
              <button disabled={!r.key} onClick={() => onReview([r.key], r.title)} className="w-full flex items-baseline gap-2 text-left hover:bg-purple-50 rounded px-1">
                <span className="text-xs text-gray-400 w-5 text-right tabular-nums">{i + 1}</span>
                <span className="flex-1 min-w-0 truncate"><span className="font-semibold text-gray-900">{r.title}</span> <span className="text-gray-500">— {r.artist}</span></span>
                <span className="tabular-nums font-bold">{r[field]}</span>
                {field === "skips" && <span className="text-xs text-gray-400 tabular-nums w-14 text-right" title="part des passages zappés">{pc(r.skips, r.skips + r.plays)} %</span>}
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
  return (
    <Box title="🎶 Chansons (depuis le début)">
      <div className="grid sm:grid-cols-2 gap-4">
        {list(top.played, "plays", "Les plus jouées", "Pas encore d'écoute comptée.")}
        {list(top.skipped, "skips", "Les plus zappées", "Pas encore de titre zappé compté (compté depuis le SQL v47).")}
      </div>
      <p className="text-xs text-gray-400 mt-2">Zappé : passé avant le dernier quart du titre, hors blind test. Beaucoup de zappés : mauvaise vidéo, ou titre qui vide la piste — à revoir.</p>
    </Box>
  );
}

/* Titres demandés en soirée restés sans vidéo → pré-remplissage. */
function Misses({ misses, call, onDone }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (misses === undefined) return null;
  const act = async (action, ids) => {
    setBusy(true); setErr("");
    try { await call("POST", { action, ids }); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Box title={`🔎 Demandés sans vidéo${misses?.length ? ` (${misses.length})` : ""}`}
      right={misses?.length > 1 && <button disabled={busy} onClick={() => act("missQueue", misses.map((m) => m.deezerId))} className="text-xs font-bold bg-fuchsia-600 text-white px-3 py-1 rounded-full disabled:opacity-50">🌅 Tout pré-remplir</button>}>
      {misses === null ? <p className="text-sm text-gray-400">SQL v47 à appliquer.</p> : !misses.length ? <p className="text-sm text-gray-400">Aucun : chaque titre demandé a trouvé sa vidéo.</p> : (
        <ul className="text-sm divide-y divide-gray-100">
          {misses.map((m) => (
            <li key={m.deezerId} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
              <span className="flex-1 min-w-0"><span className="font-semibold text-gray-900">{m.title}</span> <span className="text-gray-500">— {m.artist}</span>
                <span className="block text-xs text-gray-400">{m.count > 1 ? `${m.count} demandes · ` : ""}{m.reason === "blocked" ? "hors catalogue (recherche coupée)" : "rien trouvé sur YouTube"}{m.mode === "clip" ? " · mode clip" : m.mode === "karaoke" ? " · karaoké" : ""}{m.session ? ` · ${m.session}` : ""}</span>
              </span>
              <button disabled={busy} onClick={() => act("missQueue", [m.deezerId])} className="text-xs font-bold bg-gray-100 px-2.5 py-1 rounded-full disabled:opacity-50">🌅 Pré-remplir</button>
              <button disabled={busy} onClick={() => act("missDismiss", [m.deezerId])} className="text-xs font-semibold text-gray-500 px-2 py-1 disabled:opacity-50">Écarter</button>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="text-sm text-red-600 mt-1">{err}</p>}
      <p className="text-xs text-gray-400 mt-2">Pré-remplir : le titre part dans la file de la nuit. Écarté : retiré d'ici (il revient s'il est encore demandé).</p>
    </Box>
  );
}

/* Couverture du catalogue + ce qui est écouté (décennies, langue). */
function Coverage({ c }) {
  if (!c) return null;
  const Gauge = ({ label, n, of = c.songs }) => (
    <div>
      <div className="flex justify-between text-xs"><span className="text-gray-600">{label}</span><span className="tabular-nums font-bold">{pc(n, of)} % <span className="font-normal text-gray-400">({n})</span></span></div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-fuchsia-400 rounded-full" style={{ width: `${pc(n, of)}%` }} /></div>
    </div>
  );
  const decs = Object.entries(c.decades).filter(([k]) => k !== "?").sort((a, b) => a[0].localeCompare(b[0]));
  const totalPlays = Object.values(c.langs).reduce((n, v) => n + v, 0);
  return (
    <Box title={`📚 Catalogue (${c.songs} chansons)`}>
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
        <Gauge label="Version paroles validée" n={c.validated} />
        <Gauge label="Clip validé" n={c.clip} />
        <Gauge label="Année connue" n={c.year} />
        <Gauge label="Langue connue" n={c.lang} />
      </div>
      {c.noClip > 0 && <p className="text-xs text-gray-400 mt-1">+ {plural(c.noClip, "chanson")} décidée{c.noClip > 1 ? "s" : ""} « pas de clip ».</p>}
      {totalPlays > 0 && (
        <div className="grid sm:grid-cols-2 gap-6 mt-4">
          <div>
            <h3 className="text-sm font-bold text-gray-700 mb-1">Écoutes par décennie</h3>
            <Bars height="h-20" items={decs.map(([k, v]) => ({ k, v, label: `${k.slice(2)}s`, tip: `Années ${k} : ${plural(v, "écoute")} (${pc(v, totalPlays)} %)` }))} />
            {c.decades["?"] > 0 && <p className="text-xs text-gray-400 mt-1">{pc(c.decades["?"], totalPlays)} % des écoutes sans année connue.</p>}
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-700 mb-1">Écoutes par langue</h3>
            {[["fr", "Français"], ["intl", "Autres langues"], ["unknown", "Inconnue"]].map(([k, l]) => (
              <div key={k} className="mb-1.5">
                <div className="flex justify-between text-xs"><span className="text-gray-600">{l}</span><span className="tabular-nums font-bold">{pc(c.langs[k], totalPlays)} %</span></div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden"><div className="h-full bg-fuchsia-400 rounded-full" style={{ width: `${pc(c.langs[k], totalPlays)}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-gray-400 mt-2">Pour orienter le pré-remplissage et le blind test vers ce qui est vraiment écouté.</p>
    </Box>
  );
}

/* Blind test : chansons trop dures / trop faciles (au moins 5 réponses) → revue blind test. */
function BlindBox({ b, onReview }) {
  if (!b || !b.songs) return null;
  const list = (rows, title) => (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <h3 className="text-sm font-bold text-gray-700">{title}</h3>
        {rows.length > 0 && <button onClick={() => onReview(rows.map((r) => r.key).filter(Boolean), `Blind test : ${title.toLowerCase()}`, true)} className="text-xs font-semibold text-purple-700 underline">Reclasser</button>}
      </div>
      <ol className="text-sm space-y-0.5">
        {rows.map((r) => (
          <li key={r.id} className="flex items-baseline gap-2">
            <span className="flex-1 min-w-0 truncate"><span className="font-semibold text-gray-900">{r.title}</span> <span className="text-gray-500">— {r.artist}</span></span>
            <span className="tabular-nums font-bold">{pc(r.found, r.n)} %</span>
            <span className="text-xs text-gray-400 tabular-nums w-10 text-right">{r.found}/{r.n}</span>
          </li>
        ))}
      </ol>
    </div>
  );
  return (
    <Box title={`🕵️ Blind test (${plural(b.songs, "chanson")} avec au moins 5 réponses)`}>
      <div className="grid sm:grid-cols-2 gap-4">
        {list(b.hard, "Les plus dures")}
        {list(b.easy, "Les plus faciles")}
      </div>
      <p className="text-xs text-gray-400 mt-2">% de réponses trouvées (artiste ou titre), depuis le début.</p>
    </Box>
  );
}

/* ❤️ J'aime cumulés par chanson : taux = cœurs / votants présents aux passages
 * (lib/jukeboxVotes recordPassLikes). Classement par score lissé : une chanson
 * part du taux moyen et ne s'en écarte qu'avec assez de votants (20 votants
 * fictifs au taux moyen ajoutés), pour qu'un 2 sur 2 ne passe pas devant un 40 sur 50. */
const LIKE_SORTS = [
  { id: "score", label: "Score" },
  { id: "likes", label: "Cœurs" },
  { id: "passes", label: "Passages" },
];
const PRIOR = 20;
const pct = (s) => (s.audience ? Math.round((100 * s.likes) / s.audience) : 0);

function LikeStats() {
  const [d, setD] = useState(undefined);
  const [sort, setSort] = useState("score");
  const [minPasses, setMinPasses] = useState(1); // 1 : rien de masqué
  const [all, setAll] = useState(false);
  useEffect(() => {
    fetch("/api/jukebox/super?likes=1", { cache: "no-store", headers: { "x-jukebox-super": getSuperToken() || "" } })
      .then((r) => (r.ok ? r.json() : null)).then((j) => setD(j?.likes ?? null)).catch(() => setD(null));
  }, []);
  const box = (body) => <Box title="❤️ J'aime par chanson">{body}</Box>;
  if (d === undefined) return box(<p className="text-sm text-gray-400">Chargement…</p>);
  if (d === null) return box(<p className="text-sm text-gray-400">Indisponible (colonnes SQL v39 absentes ?).</p>);
  if (!d.songs.length) return box(<p className="text-sm text-gray-400">Pas encore de données : elles s'accumulent à la fin de chaque titre joué dans un jukebox avec les votes activés.</p>);
  const t = d.totals;
  const mean = t.audience ? t.likes / t.audience : 0;
  const score = (x) => (x.likes + PRIOR * mean) / (x.audience + PRIOR);
  const key = { score, likes: (x) => x.likes, passes: (x) => x.passes }[sort];
  const rows = d.songs.filter((x) => x.passes >= minPasses).sort((a, b) => key(b) - key(a) || b.likes - a.likes || b.passes - a.passes);
  const shown = all ? rows : rows.slice(0, 30);
  const exportCsv = () => download(`jukebox-jaime-${day(Date.now())}.csv`, csv([
    ["Interprète", "Titre", "Passages comptés", "Cœurs", "Votants présents", "Taux %", "Score %", "Écoutes"],
    ...[...d.songs].sort((a, b) => score(b) - score(a)).map((x) => [x.artist, x.title, x.passes, x.likes, x.audience, pct(x), Math.round(100 * score(x)), x.plays]),
  ]));
  return box(
    <>
      <div className="grid grid-cols-3 gap-3 mb-3 text-center">
        <div><p className="text-xl font-black tabular-nums">{t.likes}</p><p className="text-xs text-gray-500">cœurs</p></div>
        <div><p className="text-xl font-black tabular-nums">{Math.round(100 * mean)} %</p><p className="text-xs text-gray-500">taux moyen</p></div>
        <div><p className="text-xl font-black tabular-nums">{t.songs}</p><p className="text-xs text-gray-500">chansons · {t.passes} passages</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-2 text-sm">
        <span className="text-gray-500">Trier par</span>
        <div className="flex bg-gray-100 rounded-full p-0.5">
          {LIKE_SORTS.map((o) => (
            <button key={o.id} onClick={() => setSort(o.id)}
              className={`px-3 py-1 rounded-full font-bold ${sort === o.id ? "bg-white shadow text-gray-900" : "text-gray-500"}`}>{o.label}</button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 text-gray-500">
          au moins
          <select value={minPasses} onChange={(e) => setMinPasses(Number(e.target.value))} className="border border-gray-200 rounded-lg px-1.5 py-0.5 font-semibold text-gray-900">
            {[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          passage{minPasses > 1 ? "s" : ""}
        </label>
      </div>
      {rows.length === 0 ? <p className="text-sm text-gray-400">Aucune chanson avec autant de passages.</p> : (
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs text-gray-400">
          <th className="py-1 font-semibold">Chanson</th><th className="font-semibold text-right">Passages</th>
          <th className="font-semibold text-right">❤️</th><th className="font-semibold text-right" title="Votants présents cumulés">Votants</th>
          <th className="font-semibold text-right">Taux</th><th className="font-semibold text-right" title="Taux lissé : tient compte du nombre de votants">Score</th>
        </tr></thead>
        <tbody>
          {shown.map((x) => (
            <tr key={x.id} className="border-t border-gray-100">
              <td className="py-1.5 pr-2"><span className="font-semibold text-gray-900">{x.title}</span> <span className="text-gray-500">— {x.artist}</span></td>
              <td className="text-right tabular-nums">{x.passes}</td>
              <td className="text-right tabular-nums">{x.likes}</td>
              <td className="text-right tabular-nums text-gray-500">{x.audience}</td>
              <td className="text-right tabular-nums text-gray-500">{pct(x)} %</td>
              <td className="text-right tabular-nums font-bold">{Math.round(100 * score(x))} %</td>
            </tr>
          ))}
        </tbody>
      </table>
      )}
      <div className="flex flex-wrap items-center gap-3 mt-2">
        {rows.length > 30 && <button onClick={() => setAll(!all)} className="text-sm font-semibold text-purple-700 underline">{all ? "Afficher les 30 premières" : `Tout afficher (${rows.length})`}</button>}
        <button onClick={exportCsv} className="text-sm font-bold bg-gray-100 px-3 py-1.5 rounded-full">⬇️ CSV</button>
      </div>
      <p className="text-xs text-gray-400 mt-2">Taux = cœurs ÷ votants présents (invités ayant voté dans le jukebox depuis 30 min avant le titre, hors auteur du titre), cumulé sur tous les passages. Score = taux lissé : une chanson part du taux moyen et ne s'en écarte qu'avec assez de votants (un 2 sur 2 ne passe plus devant un 40 sur 50). Gardé même quand les soirées sont supprimées.</p>
    </>
  );
}
