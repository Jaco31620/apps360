"use client";
/*
 * Avis — éditeur du questionnaire (organisateur) : type de session, questions
 * standard activables et libellés modifiables, questions ajoutées (jusqu'à 5),
 * case de citation, message de remerciement + lien, enregistrement comme
 * modèle (sur l'appareil). Une fois des réponses reçues, le type d'une
 * question ajoutée ne change plus (on la supprime et on en crée une autre).
 */
import { useState } from "react";
import { backdropClose } from "@/lib/backdrop";
import { WORDS, TYPES, MAX_CUSTOM, MAX_OPTIONS, MAX_LABEL_LEN, normalizeForm, formError, defaultLabel, thanksText, newQuestionId } from "@/lib/avis";
import { saveModel } from "./storage";

const input = "w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-[#4C6CAE] outline-none";
const STD = [
  ["sat", "Satisfaction (visages 1 à 5)"],
  ["rec", "Recommandation (0 à 10)"],
  ["liked", "Texte libre n° 1"],
  ["improve", "Texte libre n° 2"],
];

export default function FormEditor({ form, answered = 0, previewUrl, onSave, onClose }) {
  const [f, setF] = useState(() => normalizeForm(form));
  const [initialIds] = useState(() => new Set(normalizeForm(form).custom.map((c) => c.id)));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const set = (p) => { setF((x) => ({ ...x, ...p })); setSaved(""); };
  const setStd = (k, p) => set({ [k]: { ...f[k], ...p } });
  const setQ = (i, p) => set({ custom: f.custom.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const move = (i, d) => { const c = [...f.custom]; [c[i], c[i + d]] = [c[i + d], c[i]]; set({ custom: c }); };
  const add = () => set({ custom: [...f.custom, { id: newQuestionId(), type: "rating", label: "", required: false, options: [] }] });
  const remove = (i) => {
    const c = f.custom[i];
    if (answered && initialIds.has(c.id) && !confirm(`Retirer « ${c.label || "cette question"} » ?\nSes réponses déjà reçues ne seront plus affichées ni exportées.`)) return;
    set({ custom: f.custom.filter((_, j) => j !== i) });
  };

  const clean = () => normalizeForm({ ...f, custom: f.custom.map((c) => ({ ...c, options: c.type === "choice" ? c.options : undefined })) });
  const save = async () => {
    const next = clean();
    const e = formError(next);
    if (e) return setErr(e);
    setBusy(true); setErr("");
    const r = await onSave(next);
    setBusy(false);
    if (r) setErr(r); else onClose();
  };
  const asModel = () => {
    const next = clean();
    const e = formError(next);
    if (e) return setErr(e);
    const name = prompt("Nom du modèle (gardé sur cet appareil) :", WORDS[next.word].label);
    if (!name?.trim()) return;
    saveModel(name, next);
    setSaved(`✓ Modèle « ${name.trim()} » enregistré`);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex justify-end" {...backdropClose(onClose)}>
      <div className="w-full max-w-xl h-full bg-white text-gray-900 overflow-y-auto p-6 space-y-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-[#14306B]">📝 Questionnaire</h2>
          <div className="flex items-center gap-3">
            {previewUrl && <a href={previewUrl} target="_blank" rel="noopener" className="text-sm underline text-[#4C6CAE]">Voir le formulaire ↗</a>}
            <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl" aria-label="Fermer">✕</button>
          </div>
        </div>
        {answered > 0 && <p className="text-sm bg-amber-50 text-amber-800 rounded-xl px-3 py-2">{answered} réponse{answered > 1 ? "s" : ""} déjà reçue{answered > 1 ? "s" : ""} : les modifications valent pour les prochaines.</p>}

        <section className="space-y-2">
          <label className="text-sm font-semibold text-gray-600" htmlFor="avis-word">Type de session</label>
          <select id="avis-word" value={f.word} onChange={(e) => set({ word: e.target.value })} className={input}>
            {Object.entries(WORDS).map(([k, w]) => <option key={k} value={k}>{w.label}</option>)}
          </select>
          <p className="text-xs text-gray-400">Accorde les phrases : « Votre avis sur {WORDS[f.word].the} », « Recommanderiez-vous {WORDS[f.word].this}… ».</p>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-gray-600">Questions standard</h3>
          {STD.map(([k, name]) => (
            <div key={k} className={`rounded-xl border p-3 space-y-2 ${f[k].on ? "border-gray-200" : "border-dashed border-gray-200 bg-gray-50"}`}>
              <label className="flex items-center gap-2 font-semibold text-sm">
                <input type="checkbox" checked={f[k].on} onChange={(e) => setStd(k, { on: e.target.checked })} className="w-4 h-4 accent-[#14306B]" />
                {name}
              </label>
              {f[k].on && (
                <input value={f[k].label} maxLength={MAX_LABEL_LEN} onChange={(e) => setStd(k, { label: e.target.value })}
                  placeholder={defaultLabel(k, f)} className={input} aria-label={`Intitulé : ${name}`} />
              )}
            </div>
          ))}
          <p className="text-xs text-gray-400">Intitulé vide = phrase proposée (en gris).</p>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-gray-600">Questions ajoutées ({f.custom.length}/{MAX_CUSTOM})</h3>
          {f.custom.map((c, i) => {
            const locked = answered > 0 && initialIds.has(c.id);
            return (
              <div key={c.id} className="rounded-xl border border-gray-200 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <select value={c.type} disabled={locked} onChange={(e) => setQ(i, { type: e.target.value })} className="border-2 border-gray-200 rounded-xl px-2 py-1.5 text-sm disabled:bg-gray-50" title={locked ? "Des réponses existent : type figé" : ""}>
                    {Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <label className="flex items-center gap-1.5 text-sm text-gray-600"><input type="checkbox" checked={c.required} onChange={(e) => setQ(i, { required: e.target.checked })} className="accent-[#14306B]" /> Obligatoire</label>
                  <span className="flex-1" />
                  <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="text-gray-400 disabled:opacity-30" aria-label="Monter">▲</button>
                  <button type="button" disabled={i === f.custom.length - 1} onClick={() => move(i, 1)} className="text-gray-400 disabled:opacity-30" aria-label="Descendre">▼</button>
                  <button type="button" onClick={() => remove(i)} className="text-red-500 text-sm underline">Retirer</button>
                </div>
                <input value={c.label} maxLength={MAX_LABEL_LEN} onChange={(e) => setQ(i, { label: e.target.value })} placeholder="Intitulé de la question" className={input} aria-label="Intitulé" />
                {c.type === "choice" && (
                  <label className="block space-y-1">
                    <span className="text-xs text-gray-500">Choix proposés, un par ligne ({MAX_OPTIONS} au plus)</span>
                    <textarea rows={4} value={(c.options || []).join("\n")} onChange={(e) => setQ(i, { options: e.target.value.split("\n").slice(0, MAX_OPTIONS) })}
                      className={`${input} resize-y`} placeholder={"Oui, tout à fait\nEn partie\nPas vraiment"} />
                  </label>
                )}
              </div>
            );
          })}
          {f.custom.length < MAX_CUSTOM && <button type="button" onClick={add} className="w-full border-2 border-dashed border-gray-300 rounded-xl py-2 text-sm font-semibold text-[#14306B] hover:bg-gray-50">+ Ajouter une question</button>}
          <p className="text-xs text-gray-400">Notes, choix et oui/non s'affichent en résultats ; les textes rejoignent les commentaires (jamais projetés sans votre clic).</p>
        </section>

        <section className="space-y-2">
          <label className="flex items-center gap-2 text-sm font-semibold text-gray-600">
            <input type="checkbox" checked={f.quote} onChange={(e) => set({ quote: e.target.checked })} className="w-4 h-4 accent-[#14306B]" />
            Proposer « J'accepte que mon commentaire soit cité de façon anonyme » (case jamais cochée d'avance)
          </label>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-600">Après l'envoi</h3>
          <textarea rows={2} maxLength={400} value={f.thanks.text} onChange={(e) => set({ thanks: { ...f.thanks, text: e.target.value } })}
            placeholder={thanksText({ ...f, thanks: { text: "" } })} className={`${input} resize-y`} aria-label="Message de remerciement" />
          <div className="grid sm:grid-cols-[1fr_12rem] gap-2">
            <input type="url" value={f.thanks.url} onChange={(e) => set({ thanks: { ...f.thanks, url: e.target.value } })} placeholder="Lien facultatif : https://…" className={input} aria-label="Lien" />
            <input value={f.thanks.label} maxLength={60} onChange={(e) => set({ thanks: { ...f.thanks, label: e.target.value } })} placeholder="Texte du bouton" className={input} aria-label="Texte du bouton" />
          </div>
          <p className="text-xs text-gray-400">Ex. : support de cours, prochaines dates, votre site. Adresse complète (https://…), sinon le lien est ignoré.</p>
        </section>

        <div className="sticky -bottom-6 -mx-6 px-6 bg-white pt-3 pb-6 border-t border-gray-100 space-y-2">
          {err && <p className="text-sm text-red-600">{err}</p>}
          {saved && <p className="text-sm font-semibold text-green-600">{saved}</p>}
          <div className="flex flex-wrap gap-2">
            <button onClick={save} disabled={busy} className="bg-[#14306B] disabled:opacity-40 text-white font-bold px-5 py-2 rounded-full">{busy ? "Enregistrement…" : "Enregistrer"}</button>
            <button onClick={onClose} className="border-2 border-gray-200 rounded-full px-4 py-2 font-semibold">Annuler</button>
            <span className="flex-1" />
            <button onClick={asModel} className="text-sm underline text-[#4C6CAE]">Enregistrer comme modèle</button>
          </div>
        </div>
      </div>
    </div>
  );
}
