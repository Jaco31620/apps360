"use client";
/*
 * Avis — bilan imprimable (/avis/bilan?codes=123456,654321[&super]) : une ou
 * plusieurs sessions (un programme). Accès : jeton organisateur de chaque
 * session gardé sur l'appareil, ou jeton du super-admin (?super). Résultats
 * cumulés, détail par session, commentaires (par défaut seulement ceux dont
 * la citation est acceptée), impression / PDF par le navigateur, export CSV.
 */
import { useEffect, useState } from "react";
import { getAdminToken } from "./storage";
import { appToken } from "@/components/admin/session";
import { Tile, Distribution, CustomResults, Comments } from "./Results";
import { brandOf, normalizeForm, mergeForms, statsOf, labelOf, faceOf, fmtNum, formatCode, isValidCode, toCsv, downloadCsv, wordOf, textQuestions, textOf } from "@/lib/avis";

const fmtDay = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

export default function Bilan() {
  const [items, setItems] = useState(null); // [{ code, session, form, responses, series, createdAt }]
  const [failed, setFailed] = useState([]); // codes sans accès
  const [allComments, setAllComments] = useState(false);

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
  // Impression A4 : marges, en-tête (titre) et pied (page n / total) sur chaque page,
  // texte resserré (rem à 12 px) pour que la synthèse tienne en page 1.
  // verbatims en page 2 seulement s'il y en a (sinon la mention tient en page 1)
  const shownComments = textQuestions(form).some((c) => responses.some((r) => textOf(r, c) && (allComments || r.quoteOk)));
  const cssText = (t) => `"${String(t).replace(/[\\"]/g, "\\$&").replace(/\s+/g, " ").slice(0, 90)}"`;
  const pageCss = `@page { size: A4; margin: 15mm 13mm 16mm;
    @top-left { content: ${cssText(heading)}; font: 600 8pt Outfit, sans-serif; color: #4C6CAE; }
    @top-right { content: "Bilan des avis"; font: 600 8pt Outfit, sans-serif; color: #4C6CAE; }
    @bottom-left { content: "Avis — apps360.fr"; font: 8pt Outfit, sans-serif; color: #4C6CAE; }
    @bottom-right { content: "Page " counter(page) " / " counter(pages); font: 8pt Outfit, sans-serif; color: #4C6CAE; } }
  @media print { html { font-size: 12px; } html, body { background: #fff !important; min-height: 0 !important; } }`;
  const btn = "px-4 py-2 rounded-full text-sm font-semibold bg-white border border-[#8FAADC] text-[#14306B] hover:bg-[#E8EEF8]";

  return (
    <div className="min-h-screen print:min-h-0 bg-[#F4F7FC] text-[#14306B] print:bg-white" style={brand.vars}>
      <style>{pageCss}</style>
      <div className="max-w-5xl mx-auto px-6 py-8 print:p-0 print:max-w-none">
        <div className="print:hidden flex flex-wrap items-center gap-2 mb-6 bg-white rounded-2xl border border-[#8FAADC]/50 p-3">
          <button onClick={() => window.print()} className="bg-[#14306B] text-white font-bold px-4 py-2 rounded-full text-sm">🖨 Imprimer / PDF</button>
          <button onClick={csv} className={btn}>⬇ CSV</button>
          <label className="flex items-center gap-2 text-sm ml-2">
            <input type="checkbox" checked={allComments} onChange={(e) => setAllComments(e.target.checked)} className="accent-[#14306B]" />
            Inclure tous les commentaires (usage interne)
          </label>
          <span className="text-xs text-[#4C6CAE] w-full">Pour un PDF : « Imprimer », puis la destination « Enregistrer au format PDF ».</span>
          {failed.length > 0 && <p className="text-sm text-amber-700 w-full">Sans accès depuis cet appareil : {failed.map(formatCode).join(", ")}.</p>}
        </div>

        <header className="mb-6 print:mb-4">
          {brand.logo && <img src={brand.logo} alt={brand.label} className="h-10 w-auto mb-3" />}
          <p className="text-sm font-semibold uppercase tracking-wider text-[#4C6CAE]">Bilan des avis{single ? ` — ${wordOf(items[0].form).label.toLowerCase()}` : ""}</p>
          <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight">{heading}</h1>
          <p className="text-[#4C6CAE] mt-1">
            {period}{period && " · "}{st.count} réponse{st.count > 1 ? "s" : ""}{!single && ` · ${items.length} sessions`} · édité le {fmtDay(new Date().toISOString())}
          </p>
        </header>

        <div className={`grid gap-4 print:gap-3 ${form.sat.on && form.rec.on ? "md:grid-cols-[1fr_1.6fr_1fr] print:grid-cols-[1fr_1.6fr_1fr]" : "md:grid-cols-2 print:grid-cols-2"}`}>
          <Tile label="Réponses"><p className="text-6xl font-black tabular-nums">{st.count}</p></Tile>
          {form.sat.on && (
            <Tile label="Satisfaction" title={labelOf(form, "sat")}>
              <p className="text-6xl font-black tabular-nums">{st.satN > 0 && <span className="mr-2">{faceOf(st.satisfaction).emoji}</span>}{fmtNum(st.satisfaction)}<span className="text-2xl font-bold text-[#4C6CAE]"> /5</span></p>
              {st.satN > 0 && <Distribution dist={st.dist} count={st.satN} small />}
            </Tile>
          )}
          {form.rec.on && (
            <Tile label="Recommandation" title={labelOf(form, "rec")}>
              <p className="text-6xl font-black tabular-nums">{fmtNum(st.recommend)}<span className="text-2xl font-bold text-[#4C6CAE]"> /10</span></p>
              {st.nps != null && <p className="mt-2 text-sm text-[#4C6CAE]">NPS {st.nps > 0 ? "+" : ""}{st.nps} <span className="text-xs">(% de 9-10 moins % de 0-6)</span></p>}
            </Tile>
          )}
        </div>
        <CustomResults form={form} stats={st} />

        {!single && (
          <section className="mt-6 print:mt-4 bg-white rounded-3xl border border-[#8FAADC]/40 p-5 print:p-4">
            <h2 className="font-extrabold text-lg mb-3 break-after-avoid">Détail par session</h2>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[#4C6CAE]"><th className="py-1 pr-2">Date</th><th className="pr-2">Titre</th><th className="text-right pr-2">Réponses</th>{form.sat.on && <th className="text-right pr-2">/5</th>}{form.rec.on && <th className="text-right">/10</th>}</tr></thead>
              <tbody>
                {items.map((i) => {
                  const s = statsOf(i.responses, i.form);
                  return (
                    <tr key={i.code} className="border-t border-gray-100 break-inside-avoid">
                      <td className="py-1.5 pr-2 whitespace-nowrap">{i.createdAt ? fmtDay(i.createdAt) : ""}</td>
                      <td className="pr-2">{i.session.title} <span className="text-xs text-[#4C6CAE]">({formatCode(i.code)})</span></td>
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

        <section className={`mt-6 ${shownComments ? "print:mt-0 print:break-before-page" : ""}`}>
          <h2 className="font-extrabold text-xl break-after-avoid">{allComments ? "Commentaires (tous, usage interne)" : "Verbatims (citation anonyme acceptée)"}</h2>
          <Comments form={form} responses={responses} onlyQuotable={!allComments} meta={allComments} />
        </section>

        <footer className="mt-8 flex items-center gap-3 text-xs text-[#4C6CAE] break-inside-avoid">
          {brand.footLogo && <img src={brand.footLogo} alt="apps360" className="h-5 w-auto opacity-70" />}
          <span>Réponses anonymes recueillies avec Avis{brand.footLogo ? "" : " — apps360.fr"}.</span>
        </footer>
      </div>
    </div>
  );
}
