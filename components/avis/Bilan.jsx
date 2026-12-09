"use client";
/*
 * Avis — bilan imprimable (/avis/bilan?codes=123456,654321[&super]) : une ou
 * plusieurs sessions (un programme). Accès : jeton organisateur de chaque
 * session gardé sur l'appareil, ou jeton du super-admin (?super). Résultats
 * cumulés, détail par session, commentaires (tous par défaut, ceux sans accord
 * de citation marqués « non citable » ; case décochée : seulement les verbatims
 * à citation acceptée, pour un document à transmettre), impression / PDF par le navigateur, export CSV.
 * Mis en page comme un DOCUMENT A4 (lecture de près, pas de projection) :
 * tailles en points, synthèse compacte, verbatims enchaînés à la suite, un
 * bloc par question texte, réparti sur 1 à 3 colonnes selon la longueur des
 * réponses ; à l'impression, titre en tête et « Page n / total » en pied.
 */
import { useEffect, useState } from "react";
import { getAdminToken } from "./storage";
import { appToken } from "@/components/admin/session";
import { brandOf, normalizeForm, mergeForms, statsOf, labelOf, faceOf, fmtNum, pct, FACES, formatCode, isValidCode, toCsv, downloadCsv, wordOf, textQuestions, textOf } from "@/lib/avis";

const fmtDay = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

export default function Bilan() {
  const [items, setItems] = useState(null); // [{ code, session, form, responses, series, createdAt }]
  const [failed, setFailed] = useState([]); // codes sans accès
  const [showNotes, setShowNotes] = useState(false); // notes de l'auteur sous chaque commentaire
  const [allComments, setAllComments] = useState(true); // décoché : verbatims à citation acceptée seulement (à envoyer au client)

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const codes = [...new Set((sp.get("codes") || "").split(",").filter(isValidCode))].slice(0, 60);
    const superTok = sp.has("super") ? appToken("avis") : null;
    (async () => {
      const ok = [], ko = [];
      await Promise.all(codes.map(async (code) => {
        const tok = superTok || getAdminToken(code);
        if (!tok) return ko.push(code);
        try {
          const res = await fetch(`/api/avis/${code}?adm=1&full=1`, { cache: "no-store", headers: { "x-avis-admin": tok } });
          const d = await res.json();
          if (!res.ok || !d.responses) return ko.push(code);
          ok.push({ code, session: d.session, form: normalizeForm(d.session.form), responses: d.responses, series: d.series || "", createdAt: d.createdAt });
        } catch (e) { ko.push(code); }
      }));
      ok.sort((a, b) => Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0));
      setItems(ok);
      setFailed(ko);
    })();
  }, []);

  if (!items) return <p className="text-center text-[#4C6CAE] py-20">Chargement du bilan…</p>;
  if (!items.length) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] text-[#14306B] p-8 text-center">
        <p className="text-xl font-semibold">Aucune session accessible depuis cet appareil.</p>
        <p className="text-[#4C6CAE] mt-2">Le bilan s'ouvre depuis l'écran organisateur (📄 Bilan) ou depuis « Mes sessions » sur apps360.fr/avis.</p>
      </div>
    );
  }

  const form = mergeForms(items.map((i) => i.form));
  const responses = items.flatMap((i) => i.responses);
  const st = statsOf(responses, form);
  const brands = new Set(items.map((i) => i.session.brand || ""));
  const brand = brandOf(brands.size === 1 ? [...brands][0] : null);
  const single = items.length === 1;
  const series = new Set(items.map((i) => i.series));
  const heading = single ? items[0].session.title : (series.size === 1 && items[0].series) || `Bilan de ${items.length} sessions`;
  const dates = items.map((i) => i.createdAt).filter(Boolean);
  const period = dates.length ? (single || fmtDay(dates[0]) === fmtDay(dates[dates.length - 1]) ? fmtDay(dates[0]) : `du ${fmtDay(dates[0])} au ${fmtDay(dates[dates.length - 1])}`) : "";
  const csv = () => {
    const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
    downloadCsv(`avis-bilan-${single ? items[0].code : `${items.length}-sessions`}-${day}.csv`, toCsv(items));
  };
  const cssText = (t) => `"${String(t).replace(/[\\"]/g, "\\$&").replace(/\s+/g, " ").slice(0, 90)}"`;
  const pageCss = `@page { size: A4; margin: 14mm 14mm 15mm;
    @top-left { content: ${cssText(heading)}; font: 600 7.5pt Outfit, sans-serif; color: #4C6CAE; }
    @top-right { content: "Bilan des avis"; font: 600 7.5pt Outfit, sans-serif; color: #4C6CAE; }
    @bottom-left { content: "Avis — apps360.fr"; font: 7.5pt Outfit, sans-serif; color: #4C6CAE; }
    @bottom-right { content: "Page " counter(page) " / " counter(pages); font: 7.5pt Outfit, sans-serif; color: #4C6CAE; } }
  @media print { html, body { background: #fff !important; min-height: 0 !important; } }`;
  const btn = "px-4 py-2 rounded-full text-sm font-semibold bg-white border border-[#8FAADC] text-[#14306B] hover:bg-[#E8EEF8]";
  const kpis = 1 + (form.sat.on ? 1 : 0) + (form.rec.on ? 1 : 0);
  const customs = form.custom.filter((c) => c.type !== "text");
  const texts = textQuestions(form);

  return (
    <div className="min-h-screen print:min-h-0 bg-[#E8EEF8] text-[#14306B] print:bg-white" style={{ ...brand.vars, printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
      <style>{pageCss}</style>
      <div className="print:hidden sticky top-0 z-10 bg-white border-b border-[#8FAADC]/50">
        <div className="max-w-[210mm] mx-auto flex flex-wrap items-center gap-2 px-4 py-3">
          <button onClick={() => window.print()} className="bg-[#14306B] text-white font-bold px-4 py-2 rounded-full text-sm">🖨 Imprimer / PDF</button>
          <button onClick={csv} className={btn}>⬇ CSV</button>
          <label className="flex items-center gap-2 text-sm ml-2">
            <input type="checkbox" checked={allComments} onChange={(e) => setAllComments(e.target.checked)} className="accent-[#14306B]" />
            Inclure tous les commentaires (usage interne) — décochez pour un document à transmettre
          </label>
          {(form.sat.on || form.rec.on) && (
            <label className="flex items-center gap-2 text-sm ml-2">
              <input type="checkbox" checked={showNotes} onChange={(e) => setShowNotes(e.target.checked)} className="accent-[#14306B]" />
              Notes de l'auteur sous chaque commentaire
            </label>
          )}
          <span className="text-xs text-[#4C6CAE] w-full">Pour un PDF : « Imprimer », puis la destination « Enregistrer au format PDF ».</span>
          {failed.length > 0 && <p className="text-sm text-amber-700 w-full">Sans accès depuis cet appareil : {failed.map(formatCode).join(", ")}.</p>}
        </div>
      </div>

      {/* La feuille : A4 à l'écran, pleine page (marges @page) à l'impression */}
      <article className="bg-white max-w-[210mm] mx-auto my-6 px-[14mm] py-[12mm] shadow-lg print:shadow-none print:m-0 print:p-0 print:max-w-none text-[9.5pt] leading-snug">
        <header className="flex items-start gap-4 pb-3 border-b-2 border-[var(--av-mark)]">
          <div className="flex-1 min-w-0">
            <p className="text-[7.5pt] font-bold uppercase tracking-wider text-[#4C6CAE]">Bilan des avis{single ? ` — ${wordOf(items[0].form).label.toLowerCase()}` : ""}</p>
            <h1 className="text-[16pt] font-extrabold leading-tight mt-0.5">{heading}</h1>
            <p className="text-[8.5pt] text-[#4C6CAE] mt-1">
              {period}{period && " · "}{st.count} réponse{st.count > 1 ? "s" : ""}{!single && ` · ${items.length} sessions`} · édité le {fmtDay(new Date().toISOString())}
            </p>
          </div>
          {brand.logo && <img src={brand.logo} alt={brand.label} className="h-[9mm] w-auto shrink-0" />}
        </header>

        {/* Chiffres clés */}
        <div className={`grid gap-2.5 mt-4 ${kpis === 3 ? "grid-cols-[0.7fr_1.3fr_1fr]" : kpis === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
          <Box label="Réponses">
            <p className="text-[22pt] font-black tabular-nums leading-none">{st.count}</p>
          </Box>
          {form.sat.on && (
            <Box label="Satisfaction" title={labelOf(form, "sat")}>
              <p className="text-[22pt] font-black tabular-nums leading-none">{fmtNum(st.satisfaction)}<span className="text-[11pt] font-bold text-[#4C6CAE]"> /5</span>{st.satN > 0 && <span className="ml-2 text-[16pt]">{faceOf(st.satisfaction).emoji}</span>}</p>
              {st.satN > 0 && <Bars rows={[...FACES].reverse().map((f) => [f.emoji, st.dist[f.v - 1], f.label])} total={st.satN} />}
            </Box>
          )}
          {form.rec.on && (
            <Box label="Recommandation" title={labelOf(form, "rec")}>
              <p className="text-[22pt] font-black tabular-nums leading-none">{fmtNum(st.recommend)}<span className="text-[11pt] font-bold text-[#4C6CAE]"> /10</span></p>
              {st.nps != null && <p className="mt-1.5 text-[8.5pt] text-[#4C6CAE]"><b className="text-[#14306B]">NPS {st.nps > 0 ? "+" : ""}{st.nps}</b> (% de 9-10 moins % de 0-6)</p>}
              {st.recN > 0 && <p className="text-[8pt] text-[#4C6CAE]">{st.recN} note{st.recN > 1 ? "s" : ""}</p>}
            </Box>
          )}
        </div>

        {/* Questions ajoutées */}
        {customs.length > 0 && (
          <div className={`grid gap-2.5 mt-2.5 ${customs.length === 1 ? "grid-cols-1" : customs.length % 3 === 0 || customs.length > 4 ? "grid-cols-3" : "grid-cols-2"}`}>
            {customs.map((c) => {
              const r = st.custom?.[c.id] || { n: 0 };
              return (
                <Box key={c.id} label={c.label} plain sub={`${r.n} réponse${r.n > 1 ? "s" : ""}`}>
                  {c.type === "rating" && (
                    <>
                      <p className="text-[14pt] font-black tabular-nums leading-none">{fmtNum(r.avg)}<span className="text-[9pt] font-bold text-[#4C6CAE]"> /5</span></p>
                      {r.n > 0 && <Bars rows={[...FACES].reverse().map((f) => [f.emoji, r.dist[f.v - 1], f.label])} total={r.n} />}
                    </>
                  )}
                  {c.type === "yesno" && <Bars rows={[["Oui", r.yes || 0], ["Non", (r.n || 0) - (r.yes || 0)]]} total={r.n} wide />}
                  {c.type === "choice" && <Bars rows={c.options.map((o) => [o, r.counts?.[o] || 0])} total={r.n} wide />}
                </Box>
              );
            })}
          </div>
        )}

        {!single && (
          <section className="mt-4">
            <H2>Détail par session</H2>
            <table className="w-full text-[8.5pt]">
              <thead><tr className="text-left text-[#4C6CAE] border-b border-[#8FAADC]"><th className="py-1 pr-2 font-semibold">Date</th><th className="pr-2 font-semibold">Titre</th><th className="text-right pr-2 font-semibold">Réponses</th>{form.sat.on && <th className="text-right pr-2 font-semibold">/5</th>}{form.rec.on && <th className="text-right font-semibold">/10</th>}</tr></thead>
              <tbody>
                {items.map((i) => {
                  const s = statsOf(i.responses, i.form);
                  return (
                    <tr key={i.code} className="border-b border-gray-100 break-inside-avoid">
                      <td className="py-1 pr-2 whitespace-nowrap">{i.createdAt ? fmtDay(i.createdAt) : ""}</td>
                      <td className="pr-2">{i.session.title} <span className="text-[7.5pt] text-[#4C6CAE]">({formatCode(i.code)})</span></td>
                      <td className="text-right pr-2 tabular-nums">{s.count}</td>
                      {form.sat.on && <td className="text-right pr-2 tabular-nums">{fmtNum(s.satisfaction)}</td>}
                      {form.rec.on && <td className="text-right tabular-nums">{fmtNum(s.recommend)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}

        {/* Verbatims : à la suite, un bloc par question texte */}
        {texts.length > 0 && (
          <section className="mt-5">
            <H2>{allComments ? "Commentaires" : "Verbatims"}<span className="font-normal text-[8.5pt] text-[#4C6CAE]">{allComments ? (form.quote ? " — tous (usage interne) ; « non citable » : l'auteur n'a pas accepté la citation" : " — tous (usage interne)") : " — réponses dont l'auteur a accepté la citation anonyme"}</span></H2>
            {texts.map((t) => {
              const list = responses.filter((r) => textOf(r, t) && (allComments || r.quoteOk)).slice().reverse();
              return <Quotes key={t.key} label={t.label} list={list.map((r) => ({ text: textOf(r, t), r }))} mark={allComments && form.quote} notes={showNotes} form={form} />;
            })}
          </section>
        )}

        <footer className="mt-6 pt-2 border-t border-gray-200 flex items-center gap-2 text-[7.5pt] text-[#4C6CAE] break-inside-avoid">
          {brand.footLogo && <img src={brand.footLogo} alt="apps360" className="h-3.5 w-auto opacity-70" />}
          <span>Réponses anonymes recueillies avec Avis{brand.footLogo ? "" : " — apps360.fr"}.</span>
        </footer>
      </article>
    </div>
  );
}

function H2({ children }) {
  return <h2 className="text-[11pt] font-extrabold mb-1.5 break-after-avoid">{children}</h2>;
}

/* Encadré compact (chiffre clé ou question ajoutée). */
function Box({ label, title, sub, plain = false, children }) {
  return (
    <section className="rounded-lg border border-[#8FAADC]/60 px-3 py-2.5 break-inside-avoid" title={title}>
      <h3 className={plain ? "text-[9pt] font-bold leading-snug" : "text-[7.5pt] font-bold uppercase tracking-wider text-[var(--av-mark)]"}>{label}</h3>
      {sub && <p className="text-[7.5pt] text-[#4C6CAE]">{sub}</p>}
      <div className="mt-1.5">{children}</div>
    </section>
  );
}

/* Barres horizontales fines : [libellé, nombre, info-bulle?] en part du total. */
function Bars({ rows, total, wide = false }) {
  return (
    <div className="mt-1.5 space-y-[3px]">
      {rows.map(([l, n, tip]) => (
        <div key={l} className="flex items-center gap-1.5 text-[8pt]" title={tip}>
          <span className={wide ? "w-[38%] truncate" : "w-4 text-center"}>{l}</span>
          <span className="flex-1 h-[6px] bg-[#E8EEF8] rounded-full overflow-hidden"><span className="block h-full bg-[var(--av-bar)] rounded-full" style={{ width: `${total ? (n / total) * 100 : 0}%` }} /></span>
          <span className="w-14 text-right tabular-nums"><b>{pct(n, total)} %</b> <span className="text-[#4C6CAE]">({n})</span></span>
        </div>
      ))}
    </div>
  );
}

/* Un bloc de verbatims : réparti sur 1 à 3 colonnes selon la longueur moyenne. */
function Quotes({ label, list, mark, notes, form }) {
  const avg = list.length ? list.reduce((a, x) => a + x.text.length, 0) / list.length : 0;
  const cols = list.length < 3 ? 1 : avg < 70 ? 3 : avg < 260 ? 2 : 1;
  return (
    <div className="mt-3">
      <h3 className="text-[9.5pt] font-bold break-after-avoid border-b border-[#8FAADC]/50 pb-0.5 mb-1.5">{label} <span className="font-normal text-[#4C6CAE]">({list.length})</span></h3>
      {list.length === 0 && <p className="text-[8.5pt] text-[#4C6CAE]">Aucun commentaire.</p>}
      <ul className="gap-x-4" style={{ columnCount: cols }}>
        {list.map(({ text, r }, i) => (
          <li key={i} className={`break-inside-avoid mb-1.5 pl-2 border-l-2 text-[8.5pt] text-gray-800 ${mark && !r.quoteOk ? "border-gray-300" : "border-[var(--av-mark)]"}`}>
            <p className="whitespace-pre-line break-words">« {text} »{mark && !r.quoteOk && <span className="ml-1.5 text-[7pt] text-gray-500 whitespace-nowrap">non citable</span>}</p>
            {notes && (form.sat.on && r.satisfaction != null || form.rec.on && r.recommend != null) && (
              <p className="text-[7pt] text-[#4C6CAE]">
                {form.sat.on && r.satisfaction != null && <>{FACES[r.satisfaction - 1].emoji} {r.satisfaction}/5</>}
                {form.sat.on && r.satisfaction != null && form.rec.on && r.recommend != null && " · "}
                {form.rec.on && r.recommend != null && <>recommandation {r.recommend}/10</>}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
