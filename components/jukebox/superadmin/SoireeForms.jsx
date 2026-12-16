"use client";
import { ValiditySelect } from "./shared";
import { useState } from "react";
import ShareActions from "../ShareActions";
import { MAX_NAME_LEN, MAX_CHOICES, pickModes, FADE_CHOICES, AUTHOR_REVEAL_CHOICES, FEATURES, FEATURE_PRESETS, presetOf, allowedModes, THEMES, SOIREE_DEFAULTS, maxLabel } from "@/lib/jukebox";
import { BLIND_MODES, BLIND_REVEAL_CHOICES, BLIND_AFTER_CHOICES, BLIND_LANGS, BLIND_HARD_CHOICES } from "@/lib/jukeboxBlind";

/* Création d'une soirée déjà configurée : fonctions activées et réglages de
 * la régie (modifiables ensuite par la régie, sauf les fonctions). */
export function CreateForm({ token, defaults, defaultOptions, onCreated }) {
  const [name, setName] = useState("");
  const [retention, setRetention] = useState(null); // durée d'utilisation, null : sans limite
  const [to, setTo] = useState(""); // accès envoyé à l'organisateur (facultatif)
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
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
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={create} className="bg-white rounded-2xl border border-purple-100 p-4 space-y-3">
      <p className="font-bold text-gray-900">Nouveau jukebox</p>
      <div className="grid gap-3 sm:grid-cols-2 text-sm">
        <label><span className="block text-xs font-semibold text-gray-500 mb-1">Nom du jukebox</span>
          <input maxLength={MAX_NAME_LEN} value={name} onChange={(e) => setName(e.target.value)} className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 focus:border-fuchsia-500 outline-none" />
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
        <div className="grid gap-5 md:grid-cols-2 text-sm pt-2 border-t border-gray-100">
          <div className="space-y-2">
            <p className="font-bold text-gray-900">Fonctions du jukebox</p>
            <p className="text-xs text-gray-400 -mt-1">L'organisateur ne peut pas les changer.</p>
            <FeatureToggles value={feats} onChange={(f) => setFeatures(f)} />
          </div>
          <div className="space-y-2.5">
            <p className="font-bold text-gray-900">Réglages de départ de l'organisateur</p>
            <SoireeFields value={opts} features={feats} onChange={change} />
          </div>
        </div>
      )}
    </form>
  );
}

/* Réglages d'une soirée (création, ou réglages de départ par défaut) :
 * onChange reçoit seulement ce qui change. `features` : n'affiche l'ambiance
 * et le blind test que si la fonction est activée (tous sinon). */
export function SoireeFields({ value, features, onChange }) {
  const v = value || SOIREE_DEFAULTS;
  const check = "flex items-center justify-between gap-3";
  const select = "border-2 border-gray-200 rounded-xl px-2 py-1 font-semibold";
  const num = (k) => (e) => onChange({ [k]: Number(e.target.value) });
  const blind = (k, val) => onChange({ blind: { [k]: val } });
  return (
    <div className="space-y-2.5">
      <label className={check}><span>Titres en attente / invité</span>
        <select value={v.maxPerParticipant} onChange={num("maxPerParticipant")} className={select}>
          {MAX_CHOICES.map((n) => <option key={n} value={n}>{maxLabel(n)}</option>)}
        </select>
      </label>
      <label className={check}><span>Versions proposées</span>
        <select value={v.searchMode} onChange={(e) => onChange({ searchMode: e.target.value })} className={select}>
          {pickModes(v.searchMode).filter((m) => !features || allowedModes(features).includes(m.id)).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <label className={check}><span>Fondu enchaîné</span>
        <select value={v.fade} onChange={num("fade")} className={select}>
          {FADE_CHOICES.map((n) => <option key={n} value={n}>{n ? `${n} s` : "Non"}</option>)}
        </select>
      </label>
      <label className={check}><span>Nom de l'invité</span>
        <select value={v.authorReveal} onChange={num("authorReveal")} className={select}>
          {AUTHOR_REVEAL_CHOICES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
        </select>
      </label>
      {[["dedications", "Dédicaces"], ["votes", "Votes des invités"], ["fairQueue", "File équitable"], ["screenQueue", "File à suivre sur l'écran"], ["guestQueue", "Invités : voir toute la file"], ["guestSearch", "Invités : recherche libre (hors catalogue)"]].filter(([k]) => !features || !({ dedications: 1, votes: 1 }[k] && !features[k]) && !(k === "guestSearch" && !features.search)).map(([k, label]) => (
        <label key={k} className={check}><span>{label}</span>
          <input type="checkbox" checked={!!v[k]} onChange={(e) => onChange({ [k]: e.target.checked })} className="w-5 h-5 accent-fuchsia-600" />
        </label>
      ))}
      {(!features || features.theme) && (
        <label className={check}><span>🎨 Ambiance</span>
          <select value={v.palette} onChange={(e) => onChange({ palette: e.target.value })} className={select}>
            {THEMES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
      )}
      {(!features || features.blindtest) && (
        <>
          <label className={check}><span>🕵️ Blind test</span>
            <select value={v.blind.mode} onChange={(e) => blind("mode", e.target.value)} className={select}>
              {BLIND_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <label className={check}><span className="pl-6">Dévoiler la réponse</span>
            <select value={v.blind.reveal} onChange={(e) => blind("reveal", Number(e.target.value))} className={select}>
              {BLIND_REVEAL_CHOICES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
            </select>
          </label>
          <label className={check}><span className="pl-6">Titre suivant</span>
            <select value={v.blind.after} onChange={(e) => blind("after", Number(e.target.value))} className={select}>
              {BLIND_AFTER_CHOICES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
            </select>
          </label>
          <label className={check}><span className="pl-6">Titres piochés</span>
            <select value={v.blind.lang} onChange={(e) => blind("lang", e.target.value)} className={select}>
              {BLIND_LANGS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
          <label className={check}><span className="pl-6">🎓 Titres difficiles</span>
            <select value={v.blind.hard || 0} onChange={(e) => blind("hard", Number(e.target.value))} className={select}>
              {BLIND_HARD_CHOICES.map((c) => <option key={c.v} value={c.v}>{c.v ? `Inclus, au plus ${c.label}` : "Exclus"}</option>)}
            </select>
          </label>
        </>
      )}
    </div>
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

/* Raccourcis « Simple » / « Complet » : cochent toute la liste, modifiable ensuite case par case. */
export function FeaturePresets({ value, onChange }) {
  const cur = presetOf(value);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {FEATURE_PRESETS.map((p) => (
        <button key={p.id} type="button" title={p.hint} aria-pressed={cur === p.id} onClick={() => cur !== p.id && onChange({ ...p.features }, p)}
          className={`text-xs font-bold px-3 py-1.5 rounded-full ${cur === p.id ? "bg-fuchsia-600 text-white" : "bg-gray-100 hover:bg-gray-200 text-gray-800"}`}>{p.label}</button>
      ))}
      {!cur && <span className="text-xs text-gray-400">personnalisé</span>}
    </span>
  );
}

/* Fonctions en pastilles (fiche d'un jukebox, code d'activation) : un clic change une fonction.
 * onChange(liste complète, fonction changée ou raccourci). */
export function FeatureChips({ value, onChange, note = "" }) {
  return (
    <div className="space-y-2">
      <FeaturePresets value={value} onChange={onChange} />
      <div className="flex flex-wrap gap-1.5">
        {FEATURES.map((f) => {
          const on = !!value?.[f.id];
          return (
            <button key={f.id} type="button" aria-pressed={on} title={`${f.hint}\n${note || `Cliquer pour ${on ? "désactiver" : "activer"}.`}`}
              onClick={() => onChange({ ...value, [f.id]: !on }, f)}
              className={`text-xs font-bold px-3 py-1.5 rounded-full whitespace-nowrap ${on ? "bg-fuchsia-100 text-fuchsia-700" : "bg-gray-100 text-gray-400 line-through"}`}>
              {f.icon} {f.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* Interrupteurs des fonctions, avec leur explication (création, réglages par défaut). */
export function FeatureToggles({ value, onChange }) {
  return (
    <div className="space-y-2">
      <FeaturePresets value={value} onChange={onChange} />
      {FEATURES.map((f) => (
        <label key={f.id} className="flex items-start gap-2.5 cursor-pointer">
          <input type="checkbox" checked={!!value?.[f.id]} onChange={(e) => onChange({ ...value, [f.id]: e.target.checked })}
            className="w-5 h-5 mt-0.5 accent-fuchsia-600 shrink-0" />
          <span><span className="font-semibold">{f.icon} {f.label}</span><span className="block text-xs text-gray-400">{f.hint}</span></span>
        </label>
      ))}
    </div>
  );
}
