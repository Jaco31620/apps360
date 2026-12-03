"use client";
/*
 * Backoffice — « 📊 Consommation » (/admin/conso) : qui consomme quoi côté Vercel,
 * d'après le compteur interne (lib/usageMeter.js, table usage_meter). Ordres de grandeur.
 * Une lecture à l'ouverture et à chaque changement de période (bouton Actualiser), rien de répété.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppIcon from "@/components/AppIcon";
import { appLabel, buildReport, fmtCpu } from "@/lib/usageReport";
import AdminBar from "./AdminBar";
import Login from "./Login";
import { adminToken } from "./session";

const PERIODS = [[1, "24 h"], [7, "7 jours"], [30, "30 jours"], [92, "3 mois"]];
const fmtN = (n) => Math.round(n).toLocaleString("fr-FR");
const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100)} %` : "");
const dayFr = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const hourFr = (iso) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const hh = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit" }).replace(/\s/g, "");

export default function Conso() {
  const [authed, setAuthed] = useState(undefined);
  useEffect(() => { setAuthed(!!adminToken()); }, []);
  if (authed === undefined) return null;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;
  return <Report onExpired={() => setAuthed(false)} />;
}

function Bar({ value, max, label }) {
  const w = max > 0 ? Math.max(value > 0 ? 1.5 : 0, (value / max) * 100) : 0;
  return (
    <div className="h-2.5 w-full rounded-full bg-brand-navy/10 overflow-hidden" role="img" aria-label={label}>
      <div className="h-full rounded-full bg-brand-navy" style={{ width: `${w}%` }} />
    </div>
  );
}

function Report({ onExpired }) {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);

  const load = useCallback(async (d) => {
    const token = adminToken();
    if (!token) return onExpired();
    setErr(""); setBusy(true);
    try {
      const res = await fetch("/api/admin/conso", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, days: d }) });
      const r = await res.json().catch(() => ({}));
      if (res.status === 401) return onExpired();
      if (!res.ok) throw new Error(r.error || "Lecture impossible, réessayez.");
      setData(r);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }, [onExpired]);
  useEffect(() => { load(days); }, [days, load]);

  const rep = useMemo(() => (data ? buildReport(data.rows, data.names) : null), [data]);
  const perDay = rep && rep.days.length ? rep.total.cpu / Math.max(1, days === 1 ? 1 : days) : 0;
  const maxApp = rep ? Math.max(0, ...rep.apps.map((a) => a.cpu)) : 0;
  const maxDay = rep ? Math.max(0, ...rep.days.map((d) => d.cpu)) : 0;
  const maxEv = rep ? Math.max(0, ...rep.events.map((e) => e.cpu)) : 0;

  return (
    <div className="min-h-screen bg-brand-cream text-gray-900">
      <AdminBar current="admin" />
      <main className="max-w-5xl mx-auto px-4 pt-6 pb-10 space-y-6">
        <div>
          <Link href="/admin" className="text-sm text-brand-navy underline">← Backoffice</Link>
          <h1 className="font-outfit text-3xl font-extrabold text-brand-navy mt-2">📊 Consommation</h1>
          <p className="text-sm text-gray-600 mt-1">Temps de calcul des serveurs (Vercel) par app et par jukebox, album ou nuage, d'après le compteur interne. Ce sont des ordres de grandeur.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {PERIODS.map(([d, l]) => (
            <button key={d} onClick={() => { setOpen(null); setDays(d); }} aria-pressed={days === d}
              className={`text-sm font-semibold px-3 py-1.5 rounded-full border ${days === d ? "bg-brand-navy text-white border-brand-navy" : "bg-white border-gray-300 hover:border-brand-navy/50"}`}>{l}</button>
          ))}
          <button onClick={() => load(days)} disabled={busy} className="text-sm font-semibold px-3 py-1.5 rounded-full border border-gray-300 bg-white hover:bg-gray-50 disabled:opacity-40">{busy ? "Lecture…" : "↻ Actualiser"}</button>
        </div>

        {err && <p className="text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{err}</p>}
        {!rep && !err && <p className="text-sm text-gray-500">Lecture…</p>}

        {rep && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Tile label="Temps de calcul" value={fmtCpu(rep.total.cpu)} />
              <Tile label="Appels" value={fmtN(rep.total.calls)} />
              <Tile label={days === 1 ? "Sur 24 h" : "Moyenne par jour"} value={fmtCpu(perDay)} />
            </div>
            {data.truncated && <p className="text-sm text-amber-800">Période très chargée : seules les premières lignes sont comptées. Choisissez une période plus courte.</p>}
            {!rep.apps.length && <p className="text-sm text-gray-600">Rien de mesuré sur cette période.</p>}

            {!!rep.apps.length && (
              <Section title="Par app">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-gray-500"><th className="font-medium py-1">App</th><th className="font-medium w-2/5 hidden sm:table-cell" /><th className="font-medium text-right">Calcul</th><th className="font-medium text-right">Part</th><th className="font-medium text-right">Appels</th></tr></thead>
                  <tbody>
                    {rep.apps.map((a) => (
                      <tr key={a.app} className="border-t border-gray-100">
                        <td className="py-2 pr-2"><span className="inline-flex items-center gap-2">{a.app === "_autre" ? <span className="w-5 h-5 inline-block" /> : <AppIcon app={a.app} className="w-5 h-5" />}{appLabel(a.app)}</span></td>
                        <td className="pr-3 hidden sm:table-cell"><Bar value={a.cpu} max={maxApp} label={`${appLabel(a.app)} : ${fmtCpu(a.cpu)}`} /></td>
                        <td className="text-right font-semibold tabular-nums whitespace-nowrap">{fmtCpu(a.cpu)}</td>
                        <td className="text-right tabular-nums text-gray-600 pl-2">{pct(a.cpu, rep.total.cpu)}</td>
                        <td className="text-right tabular-nums text-gray-600 pl-2">{a.calls ? fmtN(a.calls) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-xs text-gray-500 mt-2">« Reste du site » : pages et appels non comptés app par app.</p>
              </Section>
            )}

            {!!rep.events.length && (
              <Section title="Jukebox, albums et nuages">
                <ul className="divide-y divide-gray-100">
                  {rep.events.map((e) => (
                    <li key={e.key}>
                      <button onClick={() => setOpen(open === e.key ? null : e.key)} aria-expanded={open === e.key} className="w-full text-left py-2.5 flex items-center gap-3 text-sm">
                        <AppIcon app={e.app} className="w-6 h-6" />
                        <span className="flex-1 min-w-0">
                          <span className="block font-semibold text-brand-navy truncate">{open === e.key ? "▾" : "▸"} {e.name || `${appLabel(e.app)} ${e.code}`}</span>
                          <span className="block text-xs text-gray-500">{appLabel(e.app)} · {e.code} · {hourFr(e.first)} → {hourFr(e.last)}</span>
                          <span className="block mt-1 sm:hidden"><Bar value={e.cpu} max={maxEv} label={fmtCpu(e.cpu)} /></span>
                        </span>
                        <span className="w-1/4 hidden sm:block"><Bar value={e.cpu} max={maxEv} label={fmtCpu(e.cpu)} /></span>
                        <span className="text-right shrink-0"><span className="block font-semibold tabular-nums whitespace-nowrap">{fmtCpu(e.cpu)}</span><span className="block text-xs text-gray-500 tabular-nums">{fmtN(e.calls)} appels</span></span>
                      </button>
                      {open === e.key && <Detail ev={e} />}
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {rep.days.length > 1 && (
              <Section title="Par jour">
                <table className="w-full text-sm">
                  <tbody>
                    {rep.days.map((d) => (
                      <tr key={d.day} className="border-t border-gray-100 first:border-0">
                        <td className="py-2 pr-3 whitespace-nowrap capitalize">{dayFr(d.day)}</td>
                        <td className="w-1/2"><Bar value={d.cpu} max={maxDay} label={`${dayFr(d.day)} : ${fmtCpu(d.cpu)}`} /></td>
                        <td className="text-right font-semibold tabular-nums whitespace-nowrap pl-3">{fmtCpu(d.cpu)}</td>
                        <td className="text-right text-xs text-gray-500 pl-3 hidden sm:table-cell">
                          {Object.entries(d.apps).sort((a, b) => b[1] - a[1]).filter(([, v]) => v >= 1).map(([a, v]) => `${appLabel(a)} ${fmtCpu(v)}`).join(" · ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Section>
            )}

            <p className="text-xs text-gray-500 leading-relaxed">
              Vercel compte un peu plus que ce compteur (démarrage des serveurs, affichage des pages). Les données envoyées par Supabase (egress) n'y figurent pas : voir la page Usage de Supabase. Détail conservé 3 mois. Les appels sont classés par type de page depuis le 30/11/2026.
            </p>
          </>
        )}
      </main>
    </div>
  );
}

function Tile({ label, value }) {
  return (
    <div className="rounded-2xl bg-white border border-brand-navy/15 px-4 py-3">
      <p className="text-sm text-gray-600">{label}</p>
      <p className="font-outfit text-3xl font-extrabold text-brand-navy tabular-nums">{value}</p>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="rounded-2xl bg-white border border-brand-navy/15 p-4">
      <h2 className="font-outfit text-xl font-bold text-brand-navy mb-2">{title}</h2>
      {children}
    </section>
  );
}

/* Détail d'une soirée : par type d'appel, puis heure par heure */
function Detail({ ev }) {
  const maxR = Math.max(0, ...ev.routes.map((r) => r.cpu));
  const maxH = Math.max(0, ...ev.hours.map((h) => h.cpu));
  return (
    <div className="pb-4 pl-9 space-y-4">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-gray-500"><th className="font-medium py-1">Type d'appel</th><th className="font-medium w-1/3 hidden sm:table-cell" /><th className="font-medium text-right">Calcul</th><th className="font-medium text-right">Appels</th><th className="font-medium text-right hidden sm:table-cell">Par appel</th></tr></thead>
        <tbody>
          {ev.routes.map((r) => (
            <tr key={r.label} className="border-t border-gray-100">
              <td className="py-1.5 pr-2">{r.label}</td>
              <td className="pr-3 hidden sm:table-cell"><Bar value={r.cpu} max={maxR} label={`${r.label} : ${fmtCpu(r.cpu)}`} /></td>
              <td className="text-right tabular-nums font-semibold whitespace-nowrap">{fmtCpu(r.cpu)}</td>
              <td className="text-right tabular-nums text-gray-600 pl-2">{fmtN(r.calls)}</td>
              <td className="text-right tabular-nums text-gray-600 pl-2 hidden sm:table-cell">{r.calls ? `${Math.round((r.cpu * 1000) / r.calls)} ms` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {ev.hours.length > 1 && (
        <div>
          <p className="text-sm text-gray-600 mb-1">Heure par heure</p>
          <div className="flex items-end gap-0.5 h-24 overflow-x-auto">
            {ev.hours.map((h) => (
              <div key={h.hour} className="flex flex-col items-center justify-end h-full min-w-[14px] flex-1" title={`${hourFr(h.hour)} : ${fmtCpu(h.cpu)} · ${fmtN(h.calls)} appels`}>
                <div className="w-full rounded-t bg-brand-navy" style={{ height: `${maxH > 0 ? Math.max(2, (h.cpu / maxH) * 100) : 0}%` }} />
              </div>
            ))}
          </div>
          <div className="flex justify-between text-xs text-gray-500 mt-1"><span>{hh(ev.hours[0].hour)}</span><span>{hh(ev.hours.at(-1).hour)}</span></div>
          <p className="text-xs text-gray-500">Survolez une barre pour le détail. Les heures sans activité n'apparaissent pas.</p>
        </div>
      )}
    </div>
  );
}
