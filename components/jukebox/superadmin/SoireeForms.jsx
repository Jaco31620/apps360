"use client";
import { ValiditySelect } from "./shared";
import { useState } from "react";
import ShareActions from "../ShareActions";
import { MAX_NAME_LEN, SOIREE_DEFAULTS } from "@/lib/jukebox";
import OptionsPanel from "./OptionsPanel";

/* Création d'un jukebox déjà configuré : valeurs des réglages, et ceux que
 * l'organisateur pourra changer (panneau OptionsPanel, déplié avec le formulaire).
 * Fermé au départ : bouton « + Nouveau jukebox » ; refermé après la création. */
export function CreateForm({ token, defaults, defaultOptions, onCreated }) {
  const [open, setOpen] = useState(false); // formulaire ouvert par son bouton (« Fermer » garde la saisie)
  const [name, setName] = useState("");
  const [retention, setRetention] = useState(null); // durée d'utilisation, null : sans limite
  const [to, setTo] = useState(""); // accès envoyé à l'organisateur (facultatif)
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(true); // dépliée : on choisit avant de créer
  const [features, setFeatures] = useState(null);
  const [changed, setChanged] = useState(null); // réglages modifiés pour cette soirée
  const feats = features || defaults || {};
  const base = defaultOptions || SOIREE_DEFAULTS;
  const opts = { ...base, ...changed, blind: { ...base.blind, ...changed?.blind } };
  const change = (patch) => setChanged((c) => ({ ...c, ...patch, blind: { ...c?.blind, ...patch.blind } }));

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/jukebox", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-jukebox-super": token },
        body: JSON.stringify({ name, maxPerParticipant: opts.maxPerParticipant, features: feats, options: opts, validDays: retention }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Création impossible.");
      await onCreated(d.code, d.adminToken, name.trim(), to.trim());
      setName("");
      setTo("");
      setChanged(null);
      setRetention(null);
      setFeatures(null);
      setOpen(false);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className="bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-bold px-5 py-2.5 rounded-full">+ Nouveau jukebox</button>
  );
  return (
    <form onSubmit={create} className="bg-white rounded-2xl border border-purple-100 p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="font-bold text-gray-900">Nouveau jukebox</p>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-gray-500 hover:text-gray-900">Fermer ✕</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 text-sm">
        <label><span className="block text-xs font-semibold text-gray-500 mb-1">Nom du jukebox</span>
          <input autoFocus maxLength={MAX_NAME_LEN} value={name} onChange={(e) => setName(e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 focus:border-fuchsia-500 outline-none" />
        </label>
        <label><span className="block text-xs font-semibold text-gray-500 mb-1">Envoyer l'accès organisateur à <span className="font-normal">(facultatif)</span></span>
          <input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="adresse@exemple.fr (non gardée)" className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 focus:border-fuchsia-500 outline-none" />
        </label>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label><span className="block text-xs font-semibold text-gray-500 mb-1">Fermeture automatique</span>
          <ValiditySelect value={retention} onChange={setRetention} className="text-sm" />
        </label>
        <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="text-sm font-bold text-fuchsia-600 py-2">⚙️ Configuration {more ? "▲" : "▼"}</button>
        <button disabled={busy || !name.trim()} className="ml-auto bg-fuchsia-600 disabled:opacity-40 text-white font-bold px-5 py-2 rounded-full">
          {busy ? "Création…" : to.trim() ? "Créer et envoyer" : "+ Créer le jukebox"}
        </button>
      </div>
      {err && <p className="text-sm font-semibold text-red-600">{err}</p>}
      {more && (
        <div className="pt-3 border-t border-gray-100 space-y-3">
          <OptionsPanel features={feats} options={opts} onFeatures={(f) => setFeatures(f)} onOptions={change} />
          <button disabled={busy || !name.trim()} className="block ml-auto bg-fuchsia-600 disabled:opacity-40 text-white font-bold px-5 py-2 rounded-full">
            {busy ? "Création…" : to.trim() ? "Créer et envoyer" : "+ Créer le jukebox"}
          </button>
        </div>
      )}
    </form>
  );
}

/* Message à transmettre : copie, partage (téléphone) ou e-mail. */
export function ShareBox({ title, subject, message, onClose }) {
  return (
    <div className="bg-fuchsia-50 border border-fuchsia-200 rounded-2xl p-4 space-y-2">
      <div className="flex items-start gap-3">
        <p className="flex-1 font-bold text-gray-900">{title}</p>
        <button type="button" onClick={onClose} className="text-sm text-gray-400 hover:text-gray-700" aria-label="Fermer">✕</button>
      </div>
      <pre className="whitespace-pre-wrap break-words bg-white rounded-xl px-3 py-2 text-xs text-gray-700 font-sans">{message}</pre>
      <ShareActions subject={subject} message={message} />
    </div>
  );
}
