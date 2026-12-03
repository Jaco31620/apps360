"use client";
/* Organiser, « 📣 Inviter » : faire venir les invités (QR code en grand, message à envoyer
 * dans le groupe de la soirée, affiche à imprimer) ; 📡 Diffuser : un seul lien d'écran
 * (sans aucun accès : télé, vidéoprojecteur, 2e ordinateur, ou quelqu'un à distance), avec
 * l'option « 🔊 Écoute à distance » (« Écouter ici » sur l'écran) ; télé connectée ; mode d'emploi. */
import { useEffect, useState } from "react";
import Link from "next/link";
import ShareActions from "./ShareActions";
import { useBackClose } from "./useBackClose";
import { guestText, diffuseText } from "@/lib/jukeboxMessages";
import { Toggle } from "./Controls";

export default function GuestShare({ code, name, endsAt, onQr, onTv, distance, act }) {
  const [open, setOpen] = useState(null); // "guests" | "screen" | null
  useBackClose(!!open, () => setOpen(null)); // retour du téléphone : referme le panneau
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const tile = "flex items-center justify-center gap-1.5 text-center font-bold bg-white/10 hover:bg-white/20 active:bg-white/20 rounded-2xl py-3 text-sm";
  const toggle = (k) => setOpen((v) => (v === k ? null : k));
  const screenUrl = `${origin}/jukebox/${code}/ecran`;
  const diffuse = diffuseText({ origin, code, name, distance });
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => toggle("guests")} className={`${tile} ${open === "guests" ? "!bg-fuchsia-600" : ""}`}>📣 Inviter</button>
        <Link href={`/jukebox/${code}/affiche`} target="_blank" className={tile}>🖨️ Affiche à imprimer</Link>
      </div>
      {open === "guests" && origin && (
        <div className="bg-white/5 rounded-2xl p-3 space-y-2">
          {onQr && <button type="button" onClick={onQr} className="w-full font-bold bg-white/10 hover:bg-white/20 rounded-full py-2 text-sm">🔳 Montrer le QR code en grand</button>}
          <pre className="whitespace-pre-wrap break-words text-xs text-white/80 font-sans">{guestText({ origin, code, name })}</pre>
          <ShareActions dark subject={`Jukebox « ${name} »`} message={guestText({ origin, code, name })} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => toggle("screen")} className={`${tile} ${onTv ? "" : "col-span-2"} ${open === "screen" ? "!bg-fuchsia-600" : ""}`}>📡 Diffuser</button>
        {onTv && <button type="button" onClick={onTv} className={tile}>📺 Connecter une télé</button>}
      </div>
      {open === "screen" && origin && (
        <div className="bg-white/5 rounded-2xl p-3 space-y-3">
          <p className="text-xs text-white/60">Un seul lien pour montrer la soirée : télé, vidéoprojecteur, 2e ordinateur… ou quelqu'un qui n'a pas pu venir. L'écran est muet : le son reste sur l'appareil qui joue la musique. Pour qu'il la joue lui-même : en haut de cette page, 📡 Écrans ouverts › 🔊 Le son ici.</p>
          <p className="font-mono text-sm text-white break-all">{screenUrl}</p>
          <div className="flex flex-wrap gap-2 items-center">
            <Link href={`/jukebox/${code}/ecran`} target="_blank" className="text-sm font-bold px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/20">Ouvrir ici</Link>
            <ShareActions dark subject={`Jukebox « ${name} »`} message={diffuse} />
          </div>
          {act && (
            <Toggle label="🔊 Écoute à distance" on={!!distance} onClick={() => act("options", { distance: !distance })}
              hint={distance
                ? "Ceux qui ont le lien peuvent « 🔊 Écouter ici » : ils entendent la musique en direct sur leur appareil (une publicité YouTube peut les décaler de quelques secondes)."
                : "Pour ceux qui n'ont pas pu venir : avec « Oui », l'écran propose « 🔊 Écouter ici »."} />
          )}
          {onTv && <p className="text-xs text-white/50">Pour une télé connectée qui joue aussi la musique : « 📺 Connecter une télé ».</p>}
        </div>
      )}
      {endsAt && <p className="text-center text-xs text-white/60">⏳ Soirée ouverte jusqu'au {new Date(endsAt).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · <Link href={`/jukebox?prolonger=${code}`} className="underline">demander une prolongation</Link></p>}
      <Link href="/jukebox/aide" target="_blank" className="block text-center text-xs text-white/50 hover:text-white underline">❓ Mode d'emploi</Link>
    </div>
  );
}
