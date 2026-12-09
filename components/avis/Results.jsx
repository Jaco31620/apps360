"use client";
/*
 * Avis — blocs de résultats partagés par l'écran organisateur et le bilan
 * imprimable : tuile, répartition 1 → 5, résultats des questions ajoutées,
 * commentaires.
 */
import { FACES, fmtNum, pct, textQuestions, textOf } from "@/lib/avis";

export function Tile({ label, title, children, className = "" }) {
  return (
    <section className={`bg-white rounded-3xl shadow-md border border-[#8FAADC]/40 p-6 print:p-4 print:shadow-none text-center flex flex-col justify-center break-inside-avoid ${className}`}>
      <h2 className="text-lg sm:text-xl font-bold uppercase tracking-wider text-[var(--av-mark)] mb-2" title={title}>{label}</h2>
      {children}
    </section>
  );
}

function Bar({ n, max }) {
  return (
    <div className="flex-1 h-5 bg-[#E8EEF8] rounded-full overflow-hidden print:border print:border-[#8FAADC]">
      <div className="h-full rounded-full bg-[var(--av-bar)] transition-all duration-500 print:[print-color-adjust:exact]" style={{ width: `${max ? (n / max) * 100 : 0}%` }} />
    </div>
  );
}

/* Répartition des notes 1 → 5 (barres horizontales, en part du total). */
export function Distribution({ dist, count, small = false }) {
  return (
    <div className={`${small ? "mt-3" : "mt-5"} space-y-1.5 max-w-md mx-auto w-full`}>
      {[...FACES].reverse().map((f) => {
        const n = dist[f.v - 1];
        return (
          <div key={f.v} className="flex items-center gap-3" title={`${f.label} : ${n}`}>
            <span className={`${small ? "text-xl w-7" : "text-2xl w-8"}`}>{f.emoji}</span>
            <Bar n={n} max={count} />
            <span className="w-20 text-right font-bold tabular-nums">{n} <span className="text-xs font-normal text-[#4C6CAE]">({pct(n, count)} %)</span></span>
          </div>
        );
      })}
    </div>
  );
}

/* Résultats des questions ajoutées (hors textes). */
export function CustomResults({ form, stats }) {
  const qs = form.custom.filter((c) => c.type !== "text");
  if (!qs.length) return null;
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3 mt-5 print:grid-cols-3 print:gap-3 print:mt-3">
      {qs.map((c) => {
        const r = stats.custom?.[c.id] || { n: 0 };
        return (
          <section key={c.id} className="bg-white rounded-3xl shadow-md border border-[#8FAADC]/40 p-5 print:p-4 print:shadow-none break-inside-avoid">
            <h2 className="font-extrabold text-lg leading-snug break-after-avoid">{c.label}</h2>
            <p className="text-xs text-[#4C6CAE] mb-2">{r.n} réponse{r.n > 1 ? "s" : ""}</p>
            {c.type === "rating" && (
              <>
                <p className="text-5xl font-black tabular-nums text-center">{fmtNum(r.avg)}<span className="text-2xl font-bold text-[#4C6CAE]"> /5</span></p>
                {r.n > 0 && <Distribution dist={r.dist} count={r.n} small />}
              </>
            )}
            {c.type === "yesno" && (
              <div className="space-y-2 mt-2">
                {[["Oui", r.yes || 0], ["Non", (r.n || 0) - (r.yes || 0)]].map(([l, n]) => (
                  <div key={l} className="flex items-center gap-3">
                    <span className="w-10 font-bold">{l}</span>
                    <Bar n={n} max={r.n} />
                    <span className="w-20 text-right font-bold tabular-nums">{pct(n, r.n)} % <span className="text-xs font-normal text-[#4C6CAE]">({n})</span></span>
                  </div>
                ))}
              </div>
            )}
            {c.type === "choice" && (
              <div className="space-y-2 mt-2">
                {c.options.map((o) => {
                  const n = r.counts?.[o] || 0;
                  return (
                    <div key={o}>
                      <div className="flex justify-between text-sm"><span className="font-semibold">{o}</span><span className="tabular-nums font-bold">{pct(n, r.n)} % <span className="text-xs font-normal text-[#4C6CAE]">({n})</span></span></div>
                      <Bar n={n} max={r.n} />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

/* Commentaires (organisateur seulement) : une colonne par question texte.
 * onlyQuotable : seulement ceux dont la citation est acceptée (bilan). */
export function Comments({ form, responses, onlyQuotable = false, meta = true }) {
  if (!responses) return <p className="text-center text-[#4C6CAE] mt-8">Chargement des commentaires…</p>;
  const cols = textQuestions(form);
  if (!cols.length) return <p className="text-center text-[#4C6CAE] mt-8">Ce questionnaire n'a pas de question texte.</p>;
  return (
    <div className="grid gap-5 md:grid-cols-2 mt-6 print:grid-cols-2 print:gap-3 print:mt-3 print:items-start">
      {cols.map((c) => {
        const list = responses.filter((r) => textOf(r, c) && (!onlyQuotable || r.quoteOk)).slice().reverse();
        return (
          <section key={c.key} className="bg-white rounded-3xl shadow-md border border-[#8FAADC]/40 p-5 print:p-0 print:border-0 print:rounded-none print:shadow-none">
            <h2 className="font-extrabold text-lg mb-3 print:mb-2 break-after-avoid">{c.icon} {c.label} <span className="text-sm font-semibold text-[#4C6CAE]">({list.length})</span></h2>
            {list.length === 0 && <p className="text-[#4C6CAE]">Aucun commentaire.</p>}
            <ul className="space-y-2.5 print:space-y-2">
              {list.map((r, i) => (
                <li key={i} className="bg-[#F4F7FC] rounded-2xl px-4 py-3 print:px-3 print:py-2 print:[print-color-adjust:exact] break-inside-avoid">
                  <p className="whitespace-pre-line break-words text-gray-800">{onlyQuotable ? `« ${textOf(r, c)} »` : textOf(r, c)}</p>
                  {meta && (
                    <p className="text-xs mt-1.5 text-[#4C6CAE]">
                      {r.satisfaction != null && <>{FACES[r.satisfaction - 1].emoji} {r.satisfaction}/5</>}
                      {r.satisfaction != null && r.recommend != null && " · "}
                      {r.recommend != null && <>{r.recommend}/10</>}
                      {r.quoteOk && form.quote && <span className="ml-2 inline-block bg-[var(--av-mark)] text-[var(--av-mark-ink)] font-semibold rounded-full px-2 py-0.5">citation acceptée</span>}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
