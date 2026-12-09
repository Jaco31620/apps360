"use client";
/*
 * Avis — accueil : répondre avec un code ; créer une session (titre, type,
 * modèle de questionnaire, programme) — le créateur devient organisateur sur
 * cet appareil ; « Mes sessions » regroupées par programme, avec bilans.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { mySessions, rememberSession, setAdminToken, forgetSession, myModels, deleteModel } from "@/components/avis/storage";
import { MAX_TITLE_LEN, WORDS, DEFAULT_FORM, formatCode, bilanLink } from "@/lib/avis";
import SuperBanner from "@/components/admin/SuperBanner";

export default function AvisHome() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [word, setWord] = useState("atelier");
  const [model, setModel] = useState(""); // nom du modèle ("" = questionnaire standard)
  const [series, setSeries] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mine, setMine] = useState([]);
  const [models, setModels] = useState([]);

  useEffect(() => { setMine(mySessions()); setModels(myModels()); }, []);

  const pickModel = (name) => {
    setModel(name);
    const m = models.find((x) => x.name === name);
    if (m?.form?.word && WORDS[m.form.word]) setWord(m.form.word);
  };

  const join = (e) => {
    e.preventDefault();
    const c = code.replace(/\D/g, "");
    if (c.length === 6) router.push(`/avis/${c}`);
  };

  const create = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError("");
    try {
      const base = models.find((x) => x.name === model)?.form || DEFAULT_FORM;
      const res = await fetch("/api/avis", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, series, form: { ...base, word } }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Création impossible.");
      setAdminToken(d.code, d.token);
      rememberSession(d.code, title.trim(), series.trim());
      router.push(`/avis/${d.code}/presenter`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const remove = (c) => {
    if (!confirm(`Retirer la session ${formatCode(c)} de cette liste ?\n(Gardez le code organisateur pour la retrouver.)`)) return;
    forgetSession(c);
    setMine(mySessions());
  };

  // regroupement par programme (sans programme : à la fin)
  const groups = [];
  for (const s of mine) {
    const k = s.series || "";
    let g = groups.find((x) => x.name === k);
    if (!g) groups.push((g = { name: k, list: [] }));
    g.list.push(s);
  }
  groups.sort((a, b) => (!a.name) - (!b.name));
  const allSeries = groups.map((g) => g.name).filter(Boolean);

  const field = "w-full border-2 border-gray-200 rounded-2xl px-4 py-3 focus:border-[#4C6CAE] outline-none";
  const label = "text-sm font-semibold text-gray-600";
  return (
    <>
      <SuperBanner app="avis" />
      <div className="min-h-screen bg-[#14306B] px-4 py-10">
        <div className="max-w-3xl mx-auto">
          <div className="text-center text-white mb-10">
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">Avis</h1>
            <p className="mt-3 text-white/85 text-lg">Les retours d'un atelier, d'une formation ou d'une conférence, en moins d'une minute, depuis le téléphone. Anonymes. Résultats en direct.</p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <form onSubmit={join} className="bg-white rounded-3xl p-7 shadow-xl space-y-4 self-start">
              <h2 className="text-xl font-extrabold text-[#14306B]">Donner mon avis</h2>
              <p className="text-sm text-gray-500">Saisissez le code affiché à l'écran.</p>
              <input inputMode="numeric" autoComplete="off" placeholder="123 456" value={code} aria-label="Code de la session"
                onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, "").slice(0, 7))}
                className="w-full text-center text-3xl font-bold tracking-[0.3em] border-2 border-gray-200 rounded-2xl py-3 focus:border-[#4C6CAE] outline-none" />
              <button disabled={code.replace(/\D/g, "").length !== 6}
                className="w-full bg-[#FF7A1A] disabled:opacity-40 text-[#14306B] font-extrabold py-3 rounded-full">Continuer</button>
            </form>

            <form onSubmit={create} className="bg-white rounded-3xl p-7 shadow-xl space-y-4">
              <h2 className="text-xl font-extrabold text-[#14306B]">Créer une session</h2>
              <label className="block space-y-1">
                <span className={label}>Titre</span>
                <input maxLength={MAX_TITLE_LEN} placeholder="Ex. : Gestes et postures — 10 décembre" value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
              </label>
              <label className="block space-y-1">
                <span className={label}>Type</span>
                <select value={word} onChange={(e) => setWord(e.target.value)} className={field}>
                  {Object.entries(WORDS).map(([k, w]) => <option key={k} value={k}>{w.label}</option>)}
                </select>
              </label>
              <label className="block space-y-1">
                <span className={label}>Questionnaire</span>
                <select value={model} onChange={(e) => pickModel(e.target.value)} className={field}>
                  <option value="">Standard (satisfaction, recommandation, 2 textes)</option>
                  {models.map((m) => <option key={m.name} value={m.name}>Mon modèle : {m.name}</option>)}
                </select>
                {model && <button type="button" onClick={() => { if (confirm(`Supprimer le modèle « ${model} » de cet appareil ?`)) { deleteModel(model); setModels(myModels()); setModel(""); } }} className="text-xs text-gray-400 underline">Supprimer ce modèle</button>}
                <span className="block text-xs text-gray-400">Questions modifiables ensuite (⚙️ › Modifier les questions), et enregistrables comme modèle.</span>
              </label>
              <label className="block space-y-1">
                <span className={label}>Programme <span className="font-normal text-gray-400">(facultatif)</span></span>
                <input list="avis-series" maxLength={80} placeholder="Pour un bilan commun à plusieurs sessions" value={series} onChange={(e) => setSeries(e.target.value)} className={field} />
                <datalist id="avis-series">{allSeries.map((s) => <option key={s} value={s} />)}</datalist>
              </label>
              {error && <p className="text-sm text-red-600">{error}</p>}
              <button disabled={busy || !title.trim()} className="w-full bg-[#14306B] disabled:opacity-40 text-white font-bold py-3 rounded-full">
                {busy ? "Création…" : "Créer et afficher le QR code"}
              </button>
            </form>
          </div>

          {groups.length > 0 && (
            <div className="mt-8 bg-white rounded-3xl p-6 shadow-xl space-y-5">
              <h2 className="font-extrabold text-[#14306B]">Mes sessions</h2>
              {groups.map((g) => (
                <div key={g.name || "_"}>
                  {(g.name || groups.length > 1) && (
                    <div className="flex items-center gap-3 mb-1">
                      <h3 className="flex-1 text-sm font-bold text-[#4C6CAE]">{g.name ? `📁 ${g.name}` : "Sans programme"}</h3>
                      {g.name && g.list.length > 1 && <a href={bilanLink("", g.list.map((s) => s.code))} target="_blank" rel="noopener" className="text-sm font-semibold text-[#14306B] underline">📄 Bilan du programme</a>}
                    </div>
                  )}
                  <ul className="divide-y divide-gray-100">
                    {g.list.map((c) => (
                      <li key={c.code} className="flex items-center gap-3 py-3">
                        <span className="font-mono font-bold text-[#4C6CAE] shrink-0">{formatCode(c.code)}</span>
                        <span className="flex-1 min-w-0 truncate text-gray-700">{c.title}</span>
                        <a href={bilanLink("", [c.code])} target="_blank" rel="noopener" className="text-sm text-gray-500 hover:underline shrink-0">Bilan</a>
                        <Link href={`/avis/${c.code}/presenter`} className="text-sm font-semibold text-[#14306B] hover:underline shrink-0">Organiser</Link>
                        <button onClick={() => remove(c.code)} className="text-gray-300 hover:text-red-500 shrink-0" aria-label="Retirer">✕</button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          <div className="mt-8 text-center text-sm text-white/70 space-y-4">
            <p><Link href="/avis/confidentialite" className="underline">Vos données</Link></p>
            <a href="/" className="inline-block opacity-80 hover:opacity-100"><img src="/brand/apps360-logo-fond-sombre.svg" alt="apps360" className="h-6 w-auto" /></a>
          </div>
        </div>
      </div>
    </>
  );
}
