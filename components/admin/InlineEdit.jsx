"use client";
/*
 * Super-admins — modifier une information là où elle s'affiche (nom ✏️, date, e-mail…) :
 * le champ remplace le texte. Entrée : enregistrer, Échap : annuler.
 * onSave(valeur) → vrai si c'est fait ; refusé, le champ reste ouvert (l'erreur s'affiche dans la fiche).
 * Couleur de l'app : variable CSS --opt (fuchsia sinon).
 */
import { useState } from "react";
import DateInput from "@/components/DateInput";

export default function InlineEdit({ label, value, type = "text", maxLength, placeholder, optional = false, big = false, onSave, onClose, children }) {
  const [v, setV] = useState(value || "");
  const [busy, setBusy] = useState(false);
  const next = v.trim();
  const submit = async (e) => {
    e.preventDefault();
    if (busy || (!next && !optional)) return;
    if (next === (value || "")) return onClose();
    setBusy(true);
    if (await onSave(next)) onClose();
    else setBusy(false);
  };
  const Field = type === "date" ? DateInput : "input";
  return (
    <form onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onClose()} className="flex-1 min-w-0 flex flex-wrap items-center gap-2 text-sm">
      <Field autoFocus type={type} maxLength={maxLength} placeholder={placeholder} value={v} onChange={(e) => setV(e.target.value)} aria-label={label}
        className={`${type === "date" ? "" : "flex-1 min-w-48"} border-2 border-gray-200 rounded-xl px-3 py-1.5 ${big ? "text-base font-bold" : ""} focus:border-[color:var(--opt,#c026d3)] outline-none`} />
      <button disabled={busy || (!next && !optional)} className="bg-gray-900 disabled:opacity-30 text-white font-bold px-4 py-2 rounded-full">{busy ? "…" : "Enregistrer"}</button>
      <button type="button" onClick={onClose} className="font-bold text-gray-500 hover:text-gray-900 px-2 py-2">Annuler</button>
      {children}
    </form>
  );
}
