"use client";
/*
 * Page Organiser, onglet 📡 Diffuser : « 📸 Photos sur l'écran » (seulement si le super-admin a
 * relié un album Clic-Clac) — Oui / Non, album affiché parmi les autorisés, vidéo du titre
 * petite dans un coin ou cachée, accès direct à la télécommande du diaporama. Les albums se
 * relient dans le super-admin (fiche du jukebox, 📷 Albums photo).
 */
import { useState } from "react";
import { Toggle } from "./Controls";

export function PhotosPanel({ session, act, blindOn }) {
  const [busy, setBusy] = useState(false);
  const albums = session.photoAlbums || [];
  if (!albums.length) return null;
  const shown = session.photos?.album || null;
  const video = session.photos?.video !== false;
  const run = async (body) => { setBusy(true); await act("photos", body); setBusy(false); };
  const opt = (on) => `w-full text-left rounded-xl px-3 py-2 ${on ? "bg-fuchsia-600 font-bold" : "bg-white/10 hover:bg-white/20 text-white/80"}`;
  return (
    <div className="bg-white/5 rounded-2xl p-3 space-y-3">
      <Toggle label="📸 Photos sur l'écran" on={!!shown} onClick={() => !busy && run({ on: !shown })}
        hint={!shown ? "Avec « Oui », les photos des invités occupent l'écran, et la musique se réduit à un bandeau en bas."
          : blindOn ? "⏸️ En pause pendant le blind test : les photos reviendront à la fin."
            : albums.length === 1 ? `Album « ${albums[0].name || albums[0].album} ».` : null} />
      {shown && (
        <>
          {albums.length > 1 && (
            <div className="space-y-1.5" role="radiogroup" aria-label="Album affiché">
              <p className="text-white/70">Album affiché</p>
              {albums.map((a) => (
                <button key={a.album} role="radio" aria-checked={shown === a.album} disabled={busy} onClick={() => a.album !== shown && run({ album: a.album })} className={opt(shown === a.album)}>
                  <span className="block truncate">{a.name || a.album}</span>
                </button>
              ))}
            </div>
          )}
          <div className="space-y-1.5" role="radiogroup" aria-label="Vidéo du titre">
            <p className="text-white/70">🎬 Vidéo du titre en cours</p>
            <div className="grid grid-cols-2 bg-white/10 rounded-2xl p-0.5">
              {[[true, "Petite, dans un coin"], [false, "Cachée"]].map(([v, l]) => (
                <button key={l} role="radio" aria-checked={video === v} onClick={() => video !== v && act("photos", { video: v })}
                  className={`px-2 py-1.5 rounded-2xl font-bold ${video === v ? "bg-fuchsia-600" : "text-white/60 hover:text-white"}`}>{l}</button>
              ))}
            </div>
            <p className="text-xs text-white/50">La musique continue dans les deux cas.</p>
          </div>
          <a href={`/clic-clac/${shown}/telecommande`} target="_blank" rel="noopener"
            className="block text-center font-bold bg-white/10 hover:bg-white/20 rounded-2xl py-2.5">🎛️ Régler le diaporama ↗</a>
        </>
      )}
    </div>
  );
}
