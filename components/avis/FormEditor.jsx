"use client";
/*
 * Avis — préparation / modification du questionnaire (organisateur), plein
 * écran : l'éditeur à gauche, l'aperçu en direct à droite (le vrai formulaire
 * participant dans un cadre de téléphone, rien n'est envoyé ; sur téléphone :
 * onglets Modifier / Aperçu).
 *   prepare : étape qui suit la création (session « en préparation ») — titre,
 *             modèle de questionnaire, programme, puis « C'est prêt » (ouvre
 *             les réponses et affiche le QR) ou « Enregistrer pour plus tard ».
 *   sinon   : ⚙️ › Modifier les questions (Enregistrer / Annuler).
 * Éditeur : type de session, questions standard activables et libellés
 * modifiables, questions ajoutées (jusqu'à 5), case de citation, message de
 * remerciement + lien, enregistrement comme modèle (sur l'appareil). Une fois
 * des réponses reçues, le type d'une question ajoutée ne change plus.
 */
import { useEffect, useState } from "react";
import { WORDS, TYPES, MAX_CUSTOM, MAX_OPTIONS, MAX_LABEL_LEN, MAX_TITLE_LEN, normalizeForm, formError, defaultLabel, thanksText, newQuestionId, brandOf } from "@/lib/avis";
import { saveModel, myModels, deleteModel, mySessions } from "./storage";
import { AvisForm } from "./Participant";

const input = "w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-[#4C6CAE] outline-none bg-white";
const STD = [
  ["sat", "Satisfaction (visages 1 à 5)"],
  ["rec", "Recommandation (0 à 10)"],
  ["liked", "Texte libre n° 1"],
  ["improve", "Texte libre n° 2"],
];

/* onSave({ form, title, series }) → message d'erreur ou null ; onLaunch() après « C'est prêt ». */
export default function FormEditor({ session, form, series = "", answered = 0, prepare = false, onSave, onLaunch, onClose }) {
  const [f, setF] = useState(() => normalizeForm(form));
  const [initialIds] = useState(() => new Set(normalizeForm(form).custom.map((c) => c.id)));
  const [title, setTitle] = useState(session.title);
  const [prog, setProg] = useState(series);
  const [models, setModels] = useState([]);
  const [allSeries, setAllSeries] = useState([]);
  const [tab, setTab] = useState("edit"); // sur téléphone : edit | preview
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setModels(myModels()); setAllSeries([...new Set(mySessions().map((x) => x.series).filter(Boolean))]); }, []);
  const set = (p) => { setF((x) => ({ ...x, ...p })); setSaved(""); setDirty(true); };
  const setStd = (k, p) => set({ [k]: { ...f[k], ...p } });
  const setQ = (i, p) => set({ custom: f.custom.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const move = (i, d) => { const c = [...f.custom]; [c[i], c[i + d]] = [c[i + d], c[i]]; set({ custom: c }); };
  const add = () => set({ custom: [...f.custom, { id: newQuestionId(), type: "rating", label: "", required: false, options: [] }] });
  const remove = (i) => {
    const c = f.custom[i];
    if (answered && initialIds.has(c.id) && !confirm(`Retirer « ${c.label || "cette question"} » ?\nSes réponses déjà reçues ne seront plus affichées ni exportées.`)) return;
    set({ custom: f.custom.filter((_, j) => j !== i) });
  };
  const pickModel = (name) => {
    const m = models.find((x) => x.name === name);
    if (!m) return;
    if (dirty && !confirm(`Remplacer le questionnaire par le modèle « ${name} » ?`)) return;
    set(normalizeForm(m.form));
  };
  const close = () => { if (!dirty || confirm("Quitter sans enregistrer les modifications ?")) onClose(); };

  const clean = () => normalizeForm({ ...f, custom: f.custom.map((c) => ({ ...c, options: c.type === "choice" ? c.options : undefined })) });
  const save = async (launch = false) => {
    const next = clean();
    const e = !title.trim() ? "Merci d'indiquer un titre." : formError(next);
    if (e) { setTab("edit"); return setErr(e); }
    setBusy(true); setErr("");
    const r = await onSave({ form: next, title: title.trim(), series: prog.trim() });
    if (r) { setBusy(false); return setErr(r); }
    if (launch) await onLaunch();
    setBusy(false);
    onClose();
  };
  const asModel = () => {
    const next = clean();
    const e = formError(next);
    if (e) return setErr(e);
    const name = prompt("Nom du modèle (gardé sur cet appareil) :", WORDS[next.word].label);
    if (!name?.trim()) return;
    saveModel(name, next);
    setModels(myModels());
    setSaved(`✓ Modèle « ${name.trim()} » enregistré`);
  };

  const preview = { title: title.trim() || "Titre", form: clean(), brand: session.brand };
  const tabBtn = (k, l) => (
    <button type="button" onClick={() => setTab(k)} className={`flex-1 py-2 rounded-full text-sm font-bold ${tab === k ? "bg-[#14306B] text-white" : "text-[#14306B]"}`}>{l}</button>
  );
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#F4F7FC] text-gray-900">
      <header className="flex items-center gap-3 px-4 sm:px-8 py-3 bg-white border-b border-[#8FAADC]/40">
        <h2 className="flex-1 min-w-0 text-lg sm:text-xl font-extrabold text-[#14306B] truncate">{prepare ? "📝 Préparer le questionnaire" : "📝 Questionnaire"}</h2>
        <button onClick={close} className="text-gray-400 hover:text-gray-700 text-xl" aria-label="Fermer">✕</button>
      </header>
      <div className="lg:hidden flex gap-1 mx-4 mt-3 p-1 bg-white rounded-full border border-[#8FAADC]/40">{tabBtn("edit", "✏️ Modifier")}{tabBtn("preview", "👁 Aperçu")}</div>

      <div className="flex-1 min-h-0 flex gap-8 px-4 sm:px-8 py-4 max-w-6xl w-full mx-auto">
        {/* Éditeur */}
        <div className={`flex-1 min-w-0 overflow-y-auto space-y-6 pb-6 ${tab === "edit" ? "" : "hidden lg:block"}`}>
          {prepare && <p className="text-sm bg-[#E8EEF8] text-[#14306B] rounded-xl px-3 py-2">Vérifiez le questionnaire et adaptez-le si besoin : personne ne peut répondre avant « C'est prêt ».</p>}
          {answered > 0 && <p className="text-sm bg-amber-50 text-amber-800 rounded-xl px-3 py-2">{answered} réponse{answered > 1 ? "s" : ""} déjà reçue{answered > 1 ? "s" : ""} : les modifications valent pour les prochaines. Pour un questionnaire très différent, dupliquez plutôt la session (⚙️ › Dupliquer).</p>}

        <section className="space-y-2">
          <label className="text-sm font-semibold text-gray-600" htmlFor="avis-word">Type de session</label>
          <select id="avis-word" value={f.word} onChange={(e) => set({ word: e.target.value })} className={input}>
            {Object.entries(WORDS).map(([k, w]) => <option key={k} value={k}>{w.label}</option>)}
          </select>
          <p className="text-xs text-gray-400">Accorde les phrases : « Votre avis sur {WORDS[f.word].the} », « Recommanderiez-vous {WORDS[f.word].this}… ».</p>
        </section>

          {prepare && (
            <section className="space-y-2">
              <label className="text-sm font-semibold text-gray-600" htmlFor="avis-ptitle">Titre</label>
              <input id="avis-ptitle" name="avis-session-title" autoComplete="off" data-1p-ignore data-lpignore="true" maxLength={MAX_TITLE_LEN} value={title} onChange={(e) => { setTitle(e.target.value); setDirty(true); }} className={input} />
            </section>
          )}
          {prepare && models.length > 0 && (
            <section className="space-y-2">
              <label className="text-sm font-semibold text-gray-600" htmlFor="avis-model">Partir d'un de mes modèles <span className="font-normal text-gray-400">(facultatif)</span></label>
              <select id="avis-model" value="" onChange={(e) => pickModel(e.target.value)} className={input}>
                <option value="">Choisir un modèle…</option>
                {models.map((m) => <option key={m.name} value={m.name}>{m.name}</option>)}
              </select>
              <details className="text-xs text-gray-400">
                <summary className="cursor-pointer">Gérer mes modèles</summary>
                <ul className="mt-1 space-y-1">
                  {models.map((m) => (
                    <li key={m.name} className="flex items-center gap-2">
                      <span className="flex-1 truncate text-gray-600">{m.name}</span>
                      <button type="button" onClick={() => { if (confirm(`Supprimer le modèle « ${m.name} » de cet appareil ?`)) { deleteModel(m.name); setModels(myModels()); } }} className="text-red-500 underline">Supprimer</button>
                    </li>
                  ))}
                </ul>
              </details>
            </section>
          )}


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

          {prepare && (
            <section className="space-y-2">
              <label className="text-sm font-semibold text-gray-600" htmlFor="avis-pseries">Programme <span className="font-normal text-gray-400">(facultatif)</span></label>
              <input id="avis-pseries" maxLength={80} value={prog} onChange={(e) => { setProg(e.target.value); setDirty(true); }} list="avis-pseries-list" placeholder="Pour un bilan commun à plusieurs sessions" className={input} />
              <datalist id="avis-pseries-list">{allSeries.map((x) => <option key={x} value={x} />)}</datalist>
            </section>
          )}
        </div>

        {/* Aperçu en direct */}
        <div className={`lg:w-[400px] shrink-0 min-h-0 flex-col ${tab === "preview" ? "flex flex-1" : "hidden lg:flex"}`}>
          <p className="hidden lg:block text-center text-sm font-semibold text-[#4C6CAE] mb-2">👁 Aperçu : ce que verront les participants</p>
          <PhonePreview session={preview} />
        </div>
      </div>

      <footer className="bg-white border-t border-[#8FAADC]/40 px-4 sm:px-8 py-3">
        <div className="max-w-6xl mx-auto space-y-2">
          {err && <p className="text-sm text-red-600">{err}</p>}
          {saved && <p className="text-sm font-semibold text-green-600">{saved}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {prepare ? (
              <>
                <button onClick={() => save(true)} disabled={busy} className="bg-[var(--av-accent)] text-[var(--av-accent-ink)] disabled:opacity-40 font-extrabold px-6 py-2.5 rounded-full">{busy ? "Un instant…" : "✓ C'est prêt : afficher le QR code"}</button>
                <button onClick={() => save(false)} disabled={busy} className="border-2 border-gray-200 rounded-full px-4 py-2 text-sm font-semibold">Enregistrer pour plus tard</button>
              </>
            ) : (
              <>
                <button onClick={() => save(false)} disabled={busy} className="bg-[#14306B] disabled:opacity-40 text-white font-bold px-5 py-2 rounded-full">{busy ? "Enregistrement…" : "Enregistrer"}</button>
                <button onClick={close} className="border-2 border-gray-200 rounded-full px-4 py-2 font-semibold">Annuler</button>
              </>
            )}
            <span className="flex-1" />
            <button onClick={asModel} className="text-sm underline text-[#4C6CAE]">Enregistrer comme modèle</button>
          </div>
        </div>
      </footer>
    </div>
  );
}

/* Le formulaire participant dans un cadre de téléphone (défile à l'intérieur). */
export function PhonePreview({ session }) {
  const brand = brandOf(session.brand);
  return (
    <div className="flex-1 min-h-0 mx-auto w-full max-w-[400px] rounded-[2.5rem] border-[10px] border-gray-900 bg-gray-900 shadow-2xl overflow-hidden">
      <div className="h-full overflow-y-auto bg-[#14306B] px-3 pt-5 pb-8 rounded-[1.8rem]" style={brand.vars}>
        {brand.logo && (
          <div className="flex justify-center mb-4">
            <span className="bg-white rounded-2xl px-4 py-2 shadow"><img src={brand.logo} alt={brand.label} className="h-7 w-auto" /></span>
          </div>
        )}
        <AvisForm session={session} preview />
      </div>
    </div>
  );
}
