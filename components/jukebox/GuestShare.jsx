"use client";
/* Organiser, onglets « 📣 Inviter » et « 📡 Diffuser ».
 *  - GuestShare (📣 Inviter) : faire venir les invités (QR code en grand, message à envoyer
 *    dans le groupe de la soirée, affiche à imprimer), fin de la soirée, mode d'emploi.
 *  - DiffuseShare (📡 Diffuser) : un seul lien d'écran (sans aucun accès : télé, vidéoprojecteur,
 *    2e ordinateur, ou quelqu'un à distance), télé connectée, option « 🔊 Écoute à distance »
 *    (« Écouter ici » sur l'écran). Les écrans ouverts sont listés au-dessus (Organiser, ScreensPanel). */
import { useEffect, useState } from "react";
import Link from "next/link";
import ShareActions from "./ShareActions";
import { useBackClose } from "./useBackClose";
import { guestText, diffuseText } from "@/lib/jukeboxMessages";
import { Toggle } from "./Controls";

const tile = "flex items-center justify-center gap-1.5 text-center font-bold bg-white/10 hover:bg-white/20 active:bg-white/20 rounded-2xl py-3 text-sm";

function useOrigin() {
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  return origin;
}

export default function GuestShare({ code, name, endsAt, onQr, photos }) {
  const [open, setOpen] = useState(false);
  useBackClose(open, () => setOpen(false)); // retour du téléphone : referme le panneau
  const origin = useOrigin();
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setOpen((v) => !v)} className={`${tile} ${open ? "!bg-fuchsia-600" : ""}`}>💬 Message aux invités</button>
        <Link href={`/jukebox/${code}/affiche`} target="_blank" className={tile}>🖨️ Affiche à imprimer</Link>
      </div>
      {onQr && <button type="button" onClick={onQr} className={`${tile} w-full`}>🔳 Montrer le QR code en grand</button>}
      {open && origin && (
        <div className="bg-white/5 rounded-2xl p-3 space-y-2">
          <pre className="whitespace-pre-wrap break-words text-xs text-white/80 font-sans">{guestText({ origin, code, name, photos })}</pre>
          <ShareActions dark subject={`Jukebox « ${name} »`} message={guestText({ origin, code, name, photos })} />
        </div>
      )}
      {endsAt && <p className="text-center text-xs text-white/60">⏳ Jukebox ouvert jusqu'au {new Date(endsAt).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · <Link href={`/jukebox?prolonger=${code}`} className="underline">demander une prolongation</Link></p>}
      <Link href="/jukebox/aide" target="_blank" className="block text-center text-xs text-white/50 hover:text-white underline">❓ Mode d'emploi</Link>
    </div>
  );
}

export function DiffuseShare({ code, name, onTv, distance, act, photos }) {
  const origin = useOrigin();
  const screenUrl = `${origin}/jukebox/${code}/ecran`;
  const diffuse = diffuseText({ origin, code, name, distance, photos });
  return (
    <div className="space-y-3">
      <div className="bg-white/5 rounded-2xl p-3 space-y-3">
        <p className="font-bold">🔗 Lien de l'écran</p>
        <p className="text-xs text-white/60">Un seul lien pour montrer le jukebox : télé, vidéoprojecteur, 2e ordinateur… ou quelqu'un qui n'a pas pu venir. Ouvert, l'écran apparaît dans 📡 Écrans ouverts : « 🔊 Le son ici » lui fait jouer la musique. Sinon il reste muet.</p>
        {origin && <p className="font-mono text-sm text-white break-all">{screenUrl}</p>}
        <div className="flex flex-wrap gap-2 items-center">
          <Link href={`/jukebox/${code}/ecran`} target="_blank" className="text-sm font-bold px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20">Ouvrir ici</Link>
          {origin && <ShareActions dark subject={`Jukebox « ${name} »`} message={diffuse} />}
        </div>
      </div>
      {onTv && (
        <button type="button" onClick={onTv} className={`${tile} w-full`}>📺 Connecter une télé (apps360.fr/tv)</button>
      )}
      {act && ( /* fonction « distance » permise par le super-admin */
        <div className="bg-white/5 rounded-2xl p-3">
          <Toggle label="🔊 Écoute à distance" on={!!distance} onClick={() => act("options", { distance: !distance })}
            hint={distance
              ? "Ceux qui ont le lien peuvent « 🔊 Écouter ici » : ils entendent la musique en direct sur leur appareil (une publicité YouTube peut les décaler de quelques secondes)."
              : "Pour ceux qui n'ont pas pu venir : avec « Oui », l'écran propose « 🔊 Écouter ici »."} />
        </div>
      )}
    </div>
  );
}
