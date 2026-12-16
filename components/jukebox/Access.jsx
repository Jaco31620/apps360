"use client";
/*
 * Jukebox — accès régie côté navigateur (lib/jukeboxAccess.js) :
 *  - JoinForm : code régie à 6 chiffres sur un appareil pas encore autorisé ;
 *  - useJoinPass : QR « Ajouter un appareil » (#j=<passe>) ou lien direct de l'organisateur (#c=<code>) ;
 *  - AccessPanel : code régie à communiquer, invitation, ajout d'un appareil
 *    par QR à usage unique, appareils autorisés (retrait), nouveau code ;
 *  (message pour l'organisateur : lib/jukeboxMessages.js)
 */
import { useBackClose } from "./useBackClose";
import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { setAdminToken, authHeaders, formatCode } from "./storage";
import { inviteText } from "@/lib/jukeboxMessages";

const TARGETS = [ // destination du QR « Ajouter un téléphone »
  ["", "🎤 Participer", "la page invité"],
  ["organiser", "🎛️ Organiser", "la page Organiser"],
];

export const fmtRegieCode = (c) => (c ? `${c.slice(0, 3)} ${c.slice(3)}` : "…");


async function join(code, body) {
  const res = await fetch(`/api/jukebox/${code}/join`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(d.error || "Connexion impossible.");
  setAdminToken(code, d.token);
}

/* Connexion par l'adresse, retirée de la barre aussitôt :
 *  - #j=<passe> : QR à usage unique ;
 *  - #c=<code organisateur> : lien direct de l'organisateur (organiserLink). Un appareil qui a
 *    déjà l'accès n'est pas ajouté une seconde fois.
 * → { error, joining }. */
export function useJoinPass(code, onJoined) {
  const [state, setState] = useState({ error: "", joining: false });
  const done = useRef(onJoined);
  done.current = onJoined;
  useEffect(() => {
    const read = async () => {
      const pass = window.location.hash.match(/[#&]j=([a-f0-9]{32})/)?.[1];
      const pin = window.location.hash.match(/[#&]c=(\d{6})(?!\d)/)?.[1];
      if (!pass && !pin) return;
      history.replaceState(null, "", window.location.pathname + window.location.search);
      setState({ error: "", joining: true });
      let error = "";
      try {
        const known = pin && await fetch(`/api/jukebox/${code}`, { cache: "no-store", headers: authHeaders(code) })
          .then((r) => r.json()).then((d) => !!d.admin, () => false);
        if (!known) await join(code, pass ? { pass } : { pin, link: true });
        await done.current();
      } catch (e) { error = e.message; }
      setState({ error, joining: false });
    };
    read();
    window.addEventListener("hashchange", read); // lien collé dans un onglet déjà ouvert sur cette page
    return () => window.removeEventListener("hashchange", read);
  }, [code]);
  return state;
}

export function JoinForm({ code, name, onJoined, error: passError }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (pin.replace(/\D/g, "").length !== 6 || busy) return;
    setBusy(true);
    setError("");
    try { await join(code, { pin }); onJoined(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="w-full max-w-xs space-y-3">
      <p className="text-4xl">🔑</p>
      <p className="font-bold text-xl">{name}</p>
      <p className="text-white/70 text-sm">Saisissez le code organisateur du jukebox (dans le message reçu à la création, ou sur la page Organiser, onglet 📣 Inviter › 🔑 Co-organisateurs).</p>
      <input autoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="000 000" value={pin}
        onChange={(e) => setPin(e.target.value.replace(/[^\d ]/g, "").slice(0, 7))}
        className="w-full text-center text-3xl font-bold tracking-[0.3em] bg-gray-900 border-2 border-white/20 rounded-2xl py-3 focus:border-fuchsia-500 outline-none" />
      <button disabled={busy || pin.replace(/\D/g, "").length !== 6}
        className="w-full bg-fuchsia-600 hover:bg-fuchsia-700 disabled:opacity-40 text-white font-bold py-3 rounded-full">
        {busy ? "Vérification…" : "Se connecter"}
      </button>
      {(error || passError) && <p className="text-sm text-red-400">{error || passError}</p>}
      <p className="text-xs text-white/40">Vous êtes invité ? <a href={`/jukebox/${code}`} className="underline">Proposez vos titres ici</a>.</p>
    </form>
  );
}

const ago = (t) => {
  const m = Math.round((Date.now() - Date.parse(t)) / 60000);
  return m < 2 ? "actif à l'instant" : m < 60 ? `actif il y a ${m} min` : m < 1440 ? `actif il y a ${Math.round(m / 60)} h` : `actif il y a ${Math.round(m / 1440)} j`;
};

/* Panneau « 🔑 Co-organisateurs » (onglet 📣 Inviter de la page Organiser) : code organisateur, appareils autorisés. */
export function AccessPanel(props) {
  const [open, setOpen] = useState(false); // replié : chargé à l'ouverture seulement
  return (
    <div className="bg-white/5 rounded-2xl p-4 space-y-3 text-sm">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-3 text-left">
        <span className="flex-1 font-bold">🔑 Co-organisateurs <span className="block text-xs font-normal text-white/50">Code organisateur : piloter à plusieurs, ou depuis un autre appareil.</span></span>
        <span className="text-white/50">{open ? "▴" : "▾"}</span>
      </button>
      {open && <AccessBody {...props} />}
    </div>
  );
}

function AccessBody({ code, name }) {
  const [info, setInfo] = useState(null); // { regieCode, devices }
  const [error, setError] = useState("");
  const [qr, setQr] = useState(null); // passe du QR à usage unique
  useBackClose(!!qr, () => { setQr(null); run({ action: "access" }); }); // retour du téléphone : referme le QR
  const [target, setTarget] = useState("organiser"); // "" (participer) | organiser
  const [copied, setCopied] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const post = async (body) => {
    const res = await fetch(`/api/jukebox/${code}/admin`, {
      method: "POST", headers: { "Content-Type": "application/json", ...authHeaders(code) }, body: JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || "Action impossible.");
    return d;
  };
  const run = async (body) => {
    setError("");
    try { const d = await post(body); setInfo((i) => ({ ...i, ...d })); return d; } catch (e) { setError(e.message); return null; }
  };
  useEffect(() => { run({ action: "access" }); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  const addDevice = async () => {
    const d = await run({ action: "joinPass" });
    if (d?.pass) setQr(d.pass);
  };
  const copyInvite = async () => {
    const text = inviteText({ origin, code, name, regieCode: info?.regieCode });
    try {
      if (navigator.share) await navigator.share({ title: `Jukebox « ${name} »`, text });
      else { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch (e) { /* partage annulé */ }
  };
  const newCode = () => {
    if (!confirm("Créer un nouveau code organisateur ? L'ancien et les liens déjà envoyés ne fonctionneront plus.")) return;
    run({ action: "regieCode", logoutAll: confirm("Déconnecter aussi tous les appareils déjà autorisés (sauf le super-admin) ?") });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-white/40">Code organisateur</p>
          <p className="font-mono text-3xl font-black tracking-widest">{fmtRegieCode(info?.regieCode)}</p>
        </div>
        <button onClick={copyInvite} className="font-bold bg-fuchsia-600 hover:bg-fuchsia-700 rounded-full px-3 py-2 text-xs">
          {copied ? "✓ Copiée" : "📨 Envoyer l'invitation"}
        </button>
      </div>
      <p className="text-xs text-white/40">
        Sur un autre appareil : ouvrir la page Organiser du jukebox et taper ce code. Ne le donnez pas aux invités.
      </p>
      <button onClick={addDevice} className="w-full font-bold bg-white/10 hover:bg-white/20 rounded-full py-2">📱 Ajouter un téléphone (QR code)</button>

      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-white/40 mb-1">Appareils autorisés</p>
        {!info?.devices ? <p className="text-xs text-white/40">Chargement…</p> : info.devices.length === 0 ? (
          <p className="text-xs text-white/40">Aucun.</p>
        ) : (
          <ul className="space-y-1">
            {info.devices.map((d) => (
              <li key={d.id} className="flex items-center gap-2 bg-white/5 rounded-xl px-3 py-2">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate">{d.label}{d.me && <span className="ml-1.5 text-[11px] text-green-400">· cet appareil</span>}</p>
                  <p className="text-[11px] text-white/40">{ago(d.lastSeen)}</p>
                </div>
                {!d.me && (
                  <button onClick={() => confirm(`Retirer l'accès de « ${d.label} » ?`) && run({ action: "revokeDevice", id: d.id })}
                    className="text-xs text-white/40 hover:text-red-400 shrink-0">Retirer</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <button onClick={newCode} className="text-xs text-white/40 hover:text-white underline">Changer le code organisateur</button>
      {error && <p className="text-xs text-red-400">{error}</p>}

      {qr && (
        <div onClick={() => { setQr(null); run({ action: "access" }); }} className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center gap-5 p-6 cursor-pointer text-center">
          <p className="text-2xl font-bold">📱 Ajouter un téléphone</p>
          <div onClick={(e) => e.stopPropagation()} className="flex gap-1.5 justify-center flex-wrap">
            {TARGETS.map(([v, l]) => (
              <button key={v} onClick={() => setTarget(v)}
                className={`px-3 py-1.5 rounded-full text-sm font-semibold ${target === v ? "bg-fuchsia-600 text-white" : "bg-white/10 text-white/70"}`}>{l}</button>
            ))}
          </div>
          <div onClick={(e) => e.stopPropagation()} className="bg-white p-4 rounded-3xl cursor-default"><QRCodeSVG value={`${origin}/jukebox/${code}${target ? `/${target}` : ""}#j=${qr}`} size={280} /></div>
          <p className="text-white/70 max-w-sm">Scannez avec le téléphone à autoriser : il ouvre {TARGETS.find(([v]) => v === target)[2]} du jukebox, connecté sans code, et passe d'un écran à l'autre avec la barre du haut.</p>
          <p className="text-amber-300 text-sm max-w-sm">QR code valable 10 minutes, pour un seul appareil.</p>
        </div>
      )}
    </div>
  );
}
