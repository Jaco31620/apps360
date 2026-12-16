"use client";
/*
 * Super-admins — lignes communes des panneaux « Fonctions et réglages » (Jukebox, Clic-Clac) :
 * libellé · valeur · droit de l'organisateur (👤 Modifiable / 🔒 Figé).
 * Couleur de l'app : variables CSS --opt et --opt-soft posées par le panneau (fuchsia sinon).
 */
export function Card({ title, children }) {
  return (
    <section className="border border-gray-200 rounded-2xl bg-white">
      <h4 className="px-3 py-2 bg-gray-50 rounded-t-2xl border-b border-gray-100 font-bold text-gray-900">{title}</h4>
      <div className="px-3 py-1 divide-y divide-gray-100">{children}</div>
    </section>
  );
}

/* Une ligne : libellé · valeur · droit de l'organisateur (sous le libellé sur téléphone). */
export function Row({ label, hint, lock, children }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5 py-2">
      <div className="flex-1 min-w-[9rem]">
        <p className="font-semibold text-gray-800">{label}</p>
        {hint && <p className="text-xs text-gray-400">{hint}</p>}
      </div>
      <div className="flex items-center gap-2 max-w-full">{children}{lock}</div>
    </div>
  );
}

/* Réglages dépendant de la ligne du dessus : en retrait, grisés quand ils ne servent pas. */
export function Sub({ off, note, children }) {
  return (
    <fieldset disabled={off} className={`ml-2 pl-3 my-1 border-l-2 min-w-0 ${off ? "border-gray-200 opacity-40" : "!border-l-[color:var(--opt-soft,#f0abfc)]"}`}>
      {note && <p className="text-xs text-gray-400 pt-1">{note}</p>}
      <div className="divide-y divide-gray-100">{children}</div>
    </fieldset>
  );
}

const pill = "shrink-0 w-28 text-center text-xs font-bold px-2 py-1.5 rounded-full whitespace-nowrap";
export function Lock({ label, on, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={`${label} : ${on ? "modifiable par l'organisateur" : "figé"}`}
      title={on ? "L'organisateur voit ce réglage et peut le changer. Cliquer pour le figer." : "L'organisateur ne voit pas ce réglage. Cliquer pour le lui laisser."}
      className={`${pill} border ${on ? "bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100" : "bg-white border-gray-300 text-gray-500 hover:bg-gray-100"}`}>{on ? "👤 Modifiable" : "🔒 Figé"}</button>
  );
}
export const Always = () => <span className={`${pill} text-emerald-800`} title="L'organisateur peut toujours changer ce réglage">👤 Modifiable</span>;

export function Yes({ label, on, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} onClick={() => onChange(!on)}
      className={`shrink-0 w-14 text-center text-xs font-bold px-2 py-1.5 rounded-full ${on ? "bg-[var(--opt,#c026d3)] text-white" : "bg-gray-100 hover:bg-gray-200 text-gray-500"}`}>{on ? "Oui" : "Non"}</button>
  );
}

export function Seg({ value, onChange, choices }) {
  return (
    <div className="flex bg-gray-100 rounded-full p-0.5">
      {choices.map(([val, label]) => (
        <button key={label} type="button" aria-pressed={val === value} onClick={() => val !== value && onChange(val)}
          className={`text-xs font-bold px-2.5 py-1 rounded-full whitespace-nowrap ${val === value ? "bg-[var(--opt,#c026d3)] text-white" : "text-gray-500 hover:text-gray-900"}`}>{label}</button>
      ))}
    </div>
  );
}

/* Liste de choix : la valeur garde son type (nombre ou texte). */
export function Pick({ label, value, onChange, choices }) {
  return (
    <select aria-label={label} value={String(value)} onChange={(e) => onChange(choices.find(([c]) => String(c) === e.target.value)[0])}
      className="min-w-0 max-w-[12rem] border-2 border-gray-200 rounded-xl px-2 py-1 font-semibold bg-white">
      {choices.map(([c, l]) => <option key={c} value={String(c)}>{l}</option>)}
    </select>
  );
}
