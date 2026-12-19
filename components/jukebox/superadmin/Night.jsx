"use client";
/*
 * Super-admin — panneau « 🌙 Nuit » : les tâches de nuit (lib/jukeboxJobs.js)
 * sur une ligne, dépliée d'office si l'une est en échec ou sans succès depuis
 * plus de 2 nuits (un e-mail part aussi dans ce cas).
 */
import { useState } from "react";
import { getSuperToken } from "../storage";

const n = (v, one, many = `${one}s`) => `${v || 0} ${(v || 0) > 1 ? many : one}`;
const STOPS = { quota: "arrêt : quota YouTube", time: "arrêt : temps écoulé", error: "arrêt sur erreur", done: "terminé", empty: "rien à faire", stalled: "arrêté sans progrès", rounds: "limite de tours" };

/* Résumé d'un passage, selon la tâche. */
function summary(j) {
  const s = j.summary || {};
  const stop = s.stop && STOPS[s.stop] ? ` · ${STOPS[s.stop]}` : "";
  switch (j.id) {
    case "refresh": return `${n(s.checked, "vidéo revérifiée", "vidéos revérifiées")}${s.missing ? `, ${n(s.missing, "disparue")}` : ""}${s.forgotten ? `, ${n(s.forgotten, "oubliée")}` : ""}`;
    case "backup": return s.bytes ? `${(s.bytes / 1048576).toFixed(1).replace(".", ",")} Mo${s.pruned ? `, ${n(s.pruned, "ancienne supprimée", "anciennes supprimées")}` : ""}` : "";
    case "stats": return s.days ? `${n(s.days, "jour enregistré", "jours enregistrés")}` : "déjà à jour";
    case "counts": return s.skipped ? "SQL v49 pas encore appliqué" : s.ok ? `${s.checked} compteurs identiques à l'ancien calcul` : `écart : ${s.diff}`;
    case "prefill": return `${n(s.found, "titre trouvé", "titres trouvés")}${s.failed ? `, ${n(s.failed, "introuvable")}` : ""}${s.remaining ? `, ${s.remaining} en attente` : ""}${s.page ? ` (page youtube.com ${s.byPage || 0}, API ${s.byApi || 0}${s.pageErrors ? `, page illisible ×${s.pageErrors}` : ""})` : ""}${stop}`;
    case "clips": return s.stop === "quota" && s.paroles == null ? "quota épuisé par le pré-remplissage" : `${n(s.paroles, "paroles")} et ${n(s.clips, "clip")} trouvés${s.review ? `, ${s.review} en revue` : ""}${s.remaining ? `, ${s.remaining} restants` : ""}${stop}`;
    case "enrich": return `${n(s.enriched, "titre complété", "titres complétés")}, ${n(s.years, "année vérifiée", "années vérifiées")}${s.left ? `, ${s.left} restants` : ""}${stop}`;
    default: return "";
  }
}
const fmt = (iso) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Night({ jobs: initial }) {
  const [fresh, setFresh] = useState(null); // jobs relus après « Contrôler maintenant »
  const [checking, setChecking] = useState(false);
  const jobs = fresh || initial;
  const bad = (jobs || []).filter((j) => j.stale || (j.at && !j.ok));
  const [open, setOpen] = useState(null); // null : selon l'état (déplié si problème)
  const checkNow = async () => {
    setChecking(true);
    try {
      const r = await fetch("/api/jukebox/super?countsCheck=1", { cache: "no-store", headers: { "x-jukebox-super": getSuperToken() || "" } });
      const d = await r.json().catch(() => null);
      if (d?.jobs) setFresh(d.jobs);
    } finally { setChecking(false); }
  };
  if (!jobs) return null;
  const shown = open ?? bad.length > 0;
  const noted = jobs.filter((j) => j.at).length;
  return (
    <div className={`rounded-2xl border mb-4 text-sm ${bad.length ? "bg-red-50 border-red-200" : "bg-white border-purple-100"}`}>
      <button onClick={() => setOpen(!shown)} className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left">
        <span className={`font-bold ${bad.length ? "text-red-700" : "text-gray-700"}`}>
          🌙 Nuit : {bad.length ? `${n(bad.length, "tâche")} à regarder` : noted ? "tout s'est bien passé" : "pas encore de passage noté (première nuit à venir)"}
        </span>
        <span className="text-gray-400 text-xs">{shown ? "▲" : "▼"}</span>
      </button>
      {shown && (
        <ul className="px-4 pb-3 space-y-1.5">
          {jobs.map((j) => {
            const ko = j.stale || (j.at && !j.ok);
            return (
              <li key={j.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                <span className="w-4">{!j.at ? "·" : ko ? "⚠️" : "✓"}</span>
                <span className={`font-bold ${ko ? "text-red-700" : "text-gray-800"}`}>{j.label}</span>
                <span className="text-gray-400">(vers {j.when})</span>
                <span className="text-gray-600">
                  {!j.at ? "pas encore passée" : <>{fmt(j.at)}{j.ok ? "" : " · échec"} · {summary(j)}</>}
                  {j.summary?.error && <span className="text-red-700"> · {j.summary.error}</span>}
                  {j.stale && <span className="text-red-700 font-bold"> · aucun succès depuis {j.lastOk ? fmt(j.lastOk) : "son premier passage"}</span>}
                  {j.id === "counts" && <button onClick={checkNow} disabled={checking} className="ml-2 underline text-purple-700 disabled:opacity-50">{checking ? "contrôle…" : "contrôler maintenant"}</button>}
                </span>
              </li>
            );
          })}
          <li className="text-[11px] text-gray-400 pt-1">Une tâche sans succès pendant plus de 2 nuits envoie aussi un e-mail à contact@apps360.fr en fin de nuit, vers 7 h 50 (au plus un par jour).</li>
        </ul>
      )}
    </div>
  );
}
