"use client";
/* ESSAI (19/12/2026) : résultats de l'API YouTube (requête du pré-remplissage) à côté de ceux de la
 * page youtube.com, pour quelques titres. Rien n'est enregistré. lib/jukeboxCompare.js */
import { useState } from "react";
import { formatDuration } from "@/lib/jukebox";

const WHY = { blocked: "bloquée hors YouTube", live: "direct", long: "trop longue", short: "trop courte", notMusic: "hors musique" };

function Column({ label, side, current }) {
  return (
    <div className="flex-1 min-w-[240px]">
      <p className="text-xs font-bold text-gray-700">{label}</p>
      <p className="text-[11px] text-gray-400 mb-1">« {side.query} »</p>
      {side.error && <p className="text-xs text-red-700">{side.error}</p>}
      <ol className="space-y-1">
        {side.results.slice(0, 10).map((v, i) => (
          <li key={v.id + i} className={`flex gap-2 items-start text-xs ${v.rejected || v.missing ? "opacity-40" : ""}`}>
            <span className="w-4 text-gray-400 tabular-nums">{i + 1}</span>
            <img src={`https://i.ytimg.com/vi/${v.id}/default.jpg`} alt="" className="w-12 rounded" />
            <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" className="flex-1 min-w-0 hover:underline">
              <span className="font-semibold">{v.title}</span>
              <span className="text-gray-500"> · {v.channel} · {v.duration ? formatDuration(v.duration) : v.length}</span>
              {v.rejected && <span className="text-red-600"> · écartée ({WHY[v.rejected] || v.rejected})</span>}
              {v.missing && <span className="text-red-600"> · indisponible</span>}
              {current === v.id && <span className="text-fuchsia-700 font-bold"> · ← retenue par le pré-remplissage</span>}
            </a>
          </li>
        ))}
        {!side.error && side.results.length === 0 && <li className="text-xs text-gray-400">aucun résultat</li>}
      </ol>
    </div>
  );
}

export function SearchCompare({ call }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 5);

  const run = async (cached = false) => {
    setBusy(true); setError(""); setRows(null);
    try { setRows((await call("POST", { action: "compareSearch", ...(cached ? { cached: true } : { lines }) })).rows); } catch (e) { setError(e.message); }
    setBusy(false);
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4">
      <button onClick={() => setOpen((v) => !v)} className="text-sm font-bold text-gray-800">{open ? "▾" : "▸"} 🧪 Essai : recherche par l'API YouTube ou par la page youtube.com</button>
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-gray-500">Un titre par ligne, « Artiste - Titre » (5 au plus). Rien n'est enregistré : ni cache, ni catalogue. Coût : ~101 unités par titre pour l'API (~1 % du quota), ~1 pour la page.</p>
          <button onClick={() => run(true)} disabled={busy} className="text-sm font-bold text-white bg-emerald-600 disabled:opacity-40 px-4 py-1.5 rounded-full">
            {busy ? "Comparaison…" : "Comparer les 5 derniers titres pré-remplis (sans quota : recherche de l'API relue dans le cache)"}
          </button>
          <p className="text-xs text-gray-500">Ou des titres au choix (recherche de l'API refaite) :</p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={"Santana - Black Magic Woman\nAvicii - The Nights"}
            className="w-full border border-gray-200 rounded-xl p-2 text-sm" />
          <button onClick={() => run(false)} disabled={busy || !lines.length} className="text-sm font-bold text-white bg-fuchsia-600 disabled:opacity-40 px-4 py-1.5 rounded-full">
            {busy ? "Comparaison…" : `Comparer ${lines.length || ""} titre${lines.length > 1 ? "s" : ""} (~${lines.length} % du quota)`}
          </button>
          {error && <p className="text-sm text-red-700">{error}</p>}
          {rows?.map((r) => (
            <div key={r.text} className="border-t border-gray-100 pt-3">
              <p className="font-bold text-sm mb-2">{r.text}</p>
              <div className="flex flex-wrap gap-4">
                <Column label="API YouTube (pré-remplissage actuel)" side={r.api} current={r.current} />
                <Column label="Page youtube.com" side={r.page} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
