"use client";
/*
 * Réglages ⚙️ › 📺 Affichage de la soirée (page Organiser, régie) :
 *  - 📸 Photos Clic-Clac sur l'écran (seulement si le super-admin a autorisé des albums) : Oui / Non,
 *    album affiché parmi les autorisés, vidéo en vignette ou son seul ; le super-admin peut en ajouter un ;
 *  - 📡 Écoute à distance (option « distance », non par défaut) : lien /jukebox/<code>/distance à partager.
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
          hint={shown ? null : "L'écran Jukebox habituel. « Oui » affiche les photos de la soirée au-dessus du bandeau de la musique."} />
      ) : <p className="text-white/70">📸 Photos Clic-Clac sur l'écran <span className="block text-xs text-white/40">Aucun album autorisé pour la soirée.</span></p>}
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
          <p className="text-xs text-white/40">Super-admin seulement : la liste des albums et celui du départ se règlent dans le super-admin Jukebox (fiche de la soirée, ⚙️ Réglages). Ici, un code ajouté s'affiche tout de suite.</p>
        </>
      )}
    </div>
  );
}

/* 📡 Écoute à distance : pour ceux qui n'ont pas pu venir (musique synchronisée, photos, proposer un titre / une photo). */
export function DistanceSettings({ session, act }) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  useEffect(() => { setUrl(`${window.location.origin}/jukebox/${session.code}/distance`); setCanShare(!!navigator.share); }, [session.code]);
  const text = `📡 ${session.name ? `« ${session.name} »` : "La soirée"} en direct : la musique, les photos, et vous pouvez proposer un titre ou envoyer une photo !\n👉 ${url}`;
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (e) { /* refusé */ } };
  const share = async () => { try { await navigator.share({ text }); } catch (e) { /* annulé */ } };
  return (
    <div className="space-y-2">
      <Toggle label="📡 Écoute à distance" on={session.distance} onClick={() => act("options", { distance: !session.distance })}
        hint={session.distance ? "Ceux qui ont le lien suivent la soirée en direct : musique, photos, et ils peuvent proposer un titre." : "Pour ceux qui n'ont pas pu venir : un lien pour suivre la soirée en direct."} />
      {session.distance && (
        <>
          <p className="text-xs font-mono bg-white/10 rounded-lg px-3 py-2 break-all">{url}</p>
          <div className="flex gap-2">
            <button onClick={copy} className="flex-1 bg-fuchsia-600 hover:bg-fuchsia-700 font-bold rounded-full py-2 text-sm">{copied ? "✓ Message copié" : "📋 Copier le message"}</button>
            {canShare && <button onClick={share} className="flex-1 bg-white/10 hover:bg-white/20 font-bold rounded-full py-2 text-sm">📤 Partager</button>}
            <a href={url} target="_blank" rel="noopener" className="bg-white/10 hover:bg-white/20 font-bold rounded-full px-4 py-2 text-sm">Ouvrir</a>
          </div>
          <p className="text-xs text-white/40">Chacun écoute sur son appareil (YouTube) : une publicité peut le décaler de quelques secondes, il se recale ensuite.</p>
        </>
      )}
    </div>
  );
}
