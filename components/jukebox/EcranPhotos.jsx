"use client";
/*
 * Réglages ⚙️ › 📺 Affichage de la soirée (page Organiser, régie) :
 *  - 📸 Photos Clic-Clac sur l'écran (seulement si le super-admin a autorisé des albums) : Oui / Non,
 *    album affiché parmi les autorisés, vidéo en vignette ou son seul ; le super-admin peut en ajouter un.
 * (📡 Écoute à distance : dans 📣 Inviter › 📡 Diffuser, components/jukebox/GuestShare.jsx.)
 */
import { useEffect, useState } from "react";
import { getSuperToken } from "./storage";
import { Toggle } from "./Controls";

export function PhotosSettings({ session, act }) {
  const [isSuper, setIsSuper] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setIsSuper(!!getSuperToken()); }, []);
  const albums = session.photoAlbums || [];
  const shown = session.photos?.album || null;
  const run = async (body) => { setBusy(true); const ok = await act("photos", body); setBusy(false); return ok; };
  const pick = async (album) => { if (album !== shown && await run({ album })) setInput(""); };
  if (!albums.length && !isSuper) return null; // rien à régler tant que le super-admin n'a autorisé aucun album
  const opt = (on) => `w-full text-left rounded-xl px-3 py-2 flex items-center gap-2 ${on ? "bg-fuchsia-600 font-bold" : "bg-white/10 hover:bg-white/20 text-white/80"}`;
  return (
    <div className="space-y-2">
      {albums.length > 0 ? (
        <Toggle label="📸 Photos Clic-Clac sur l'écran" on={!!shown} onClick={() => !busy && run({ on: !shown })}
          hint={shown ? null : "L'écran Jukebox habituel. « Oui » affiche les photos Clic-Clac au-dessus du bandeau de la musique."} />
      ) : <p className="text-white/70">📸 Photos Clic-Clac sur l'écran <span className="block text-xs text-white/40">Aucun album autorisé pour ce jukebox.</span></p>}
      {shown && albums.length > 1 && (
        <div className="space-y-1.5" role="radiogroup" aria-label="Album affiché sur l'écran">
          {albums.map((a) => (
            <button key={a.album} role="radio" aria-checked={shown === a.album} disabled={busy} onClick={() => pick(a.album)} className={opt(shown === a.album)}>
              <span className="flex-1 min-w-0 truncate">{a.name || "Album"}</span>
              <span className="shrink-0 text-xs font-mono opacity-60">{a.album}</span>
            </button>
          ))}
        </div>
      )}
      {shown && albums.length === 1 && <p className="text-xs text-white/50">Album : {albums[0].name || albums[0].album}</p>}
      {shown && (
        <div className="flex bg-white/10 rounded-full p-0.5">
          {[[true, "🎬 Vidéo en vignette"], [false, "🔊 Son seul"]].map(([v, l]) => (
            <button key={l} onClick={() => (session.photos.video !== false) !== v && act("photos", { video: v })}
              className={`flex-1 px-2 py-1 rounded-full font-bold ${(session.photos.video !== false) === v ? "bg-fuchsia-600" : "text-white/60 hover:text-white"}`}>{l}</button>
          ))}
        </div>
      )}
      {isSuper && (
        <>
          <form onSubmit={(e) => { e.preventDefault(); if (input.trim()) pick(input.trim().toUpperCase()); }} className="flex gap-2">
            <input value={input} onChange={(e) => setInput(e.target.value.toUpperCase())} placeholder="Ajouter un album (code)" autoCapitalize="characters"
              className="flex-1 min-w-0 bg-gray-900 border border-white/20 rounded-lg px-3 py-1.5 font-mono" />
            <button disabled={busy || !input.trim()} className="shrink-0 bg-fuchsia-600 hover:bg-fuchsia-700 disabled:opacity-40 font-bold rounded-full px-4">Ajouter</button>
          </form>
          <p className="text-xs text-white/40">Super-admin seulement : la liste des albums et celui du départ se règlent dans le super-admin Jukebox (fiche du jukebox, ✏️ Nom, fermeture et albums photo). Ici, un code ajouté s'affiche tout de suite.</p>
        </>
      )}
    </div>
  );
}
