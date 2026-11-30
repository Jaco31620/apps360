"use client";
/*
 * Réglages ⚙️ › 📺 Affichage de la soirée (page Organiser, régie) :
 *  - 📸 Photos Clic-Clac sur l'écran : album relié par le SUPER-ADMIN seulement (action « photos ») ;
 *    une fois relié, l'organisateur choisit vidéo en vignette ou son seul ;
 *  - 📡 Écoute à distance (option « distance », non par défaut) : lien /jukebox/<code>/distance à partager.
 */
import { useEffect, useState } from "react";
import { getSuperToken } from "./storage";
import { Toggle } from "./Controls";

/* Albums Clic-Clac administrés depuis cet appareil (raccourcis pour le super-admin). */
function localAlbums() {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const m = /^cc_admin_(.+)$/.exec(localStorage.key(i) || "");
      if (m) out.push(m[1]);
    }
  } catch (e) { /* stockage indisponible */ }
  return out.sort();
}

export function PhotosSettings({ session, act }) {
  const [isSuper, setIsSuper] = useState(false);
  const [mine, setMine] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setIsSuper(!!getSuperToken()); setMine(localAlbums()); }, []);
  const p = session.photos;
  const link = async (album) => { setBusy(true); const ok = await act("photos", { album }); setBusy(false); if (ok) setInput(""); };
  if (!p && !isSuper) return null; // rien à régler tant que le super-admin n'a pas relié d'album
  return (
    <div className="space-y-2">
      <span className="text-white/70">📸 Photos Clic-Clac sur l'écran</span>
      {p ? (
        <div className="bg-white/10 rounded-xl px-3 py-2 flex items-center gap-2">
          <span className="flex-1 min-w-0"><span className="block font-bold truncate">{p.name || "Album"}</span><span className="block text-xs text-white/50">album {p.album}</span></span>
          {isSuper && <button disabled={busy} onClick={() => link(null)} className="shrink-0 text-xs font-bold bg-white/10 hover:bg-white/20 rounded-full px-3 py-1.5">Retirer</button>}
        </div>
      ) : <p className="text-xs text-white/40">Aucun album relié : écran habituel.</p>}
      {isSuper && (
        <>
          <form onSubmit={(e) => { e.preventDefault(); if (input.trim()) link(input.trim()); }} className="flex gap-2">
            <input value={input} onChange={(e) => setInput(e.target.value.toUpperCase())} placeholder="Code de l'album" autoCapitalize="characters"
              className="flex-1 min-w-0 bg-gray-900 border border-white/20 rounded-lg px-3 py-1.5 font-mono" />
            <button disabled={busy || !input.trim()} className="shrink-0 bg-fuchsia-600 hover:bg-fuchsia-700 disabled:opacity-40 font-bold rounded-full px-4">{p ? "Changer" : "Relier"}</button>
          </form>
          {mine.filter((c) => c !== p?.album).length > 0 && (
            <div className="flex flex-wrap gap-1.5 items-center text-xs">
              <span className="text-white/40">Sur cet appareil :</span>
              {mine.filter((c) => c !== p?.album).map((c) => (
                <button key={c} disabled={busy} onClick={() => link(c)} className="bg-white/10 hover:bg-white/20 rounded-full px-2.5 py-1 font-mono font-bold">{c}</button>
              ))}
            </div>
          )}
          <p className="text-xs text-white/40">Réservé au super-admin. Un nouvel album démarre en pêle-mêle « photos seules » ; ses réglages se changent ensuite depuis la télécommande Clic-Clac.</p>
        </>
      )}
      {p && (
        <div className="flex bg-white/10 rounded-full p-0.5">
          {[[true, "🎬 Vidéo en vignette"], [false, "🔊 Son seul"]].map(([v, l]) => (
            <button key={l} onClick={() => (p.video !== false) !== v && act("photos", { video: v })}
              className={`flex-1 px-2 py-1 rounded-full font-bold ${(p.video !== false) === v ? "bg-fuchsia-600" : "text-white/60 hover:text-white"}`}>{l}</button>
          ))}
        </div>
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
