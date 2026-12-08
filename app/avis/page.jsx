"use client";
/*
 * Avis — accueil : répondre avec un code, créer une session (titre de
 * l'atelier ; le créateur devient organisateur sur cet appareil), « Mes sessions ».
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { mySessions, rememberSession, setAdminToken, forgetSession } from "@/components/avis/storage";
import { MAX_TITLE_LEN, formatCode } from "@/lib/avis";
import SuperBanner from "@/components/admin/SuperBanner";

export default function AvisHome() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mine, setMine] = useState([]);

  useEffect(() => setMine(mySessions()), []);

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
      const res = await fetch("/api/avis", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Création impossible.");
      setAdminToken(d.code, d.token);
      rememberSession(d.code, title.trim());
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

  const field = "w-full border-2 border-gray-200 rounded-2xl px-4 py-3 focus:border-[#4C6CAE] outline-none";
  return (
    <>
      <SuperBanner app="avis" />
      <div className="min-h-screen bg-[#14306B] px-4 py-10">
        <div className="max-w-3xl mx-auto">
          <div className="text-center text-white mb-10">
            <span className="inline-block bg-white rounded-2xl px-5 py-3 shadow mb-5"><img src="/brand/perf360/perf360-logo.png" alt="Perf360" className="h-10 w-auto" /></span>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight">Votre avis</h1>
            <p className="mt-3 text-white/85 text-lg">Les retours d'atelier en moins d'une minute, depuis le téléphone. Anonymes.</p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <form onSubmit={join} className="bg-white rounded-3xl p-7 shadow-xl space-y-4">
              <h2 className="text-xl font-extrabold text-[#14306B]">Donner mon avis</h2>
              <p className="text-sm text-gray-500">Saisissez le code affiché à l'écran.</p>
              <input inputMode="numeric" autoComplete="off" placeholder="123 456" value={code} aria-label="Code de l'atelier"
                onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, "").slice(0, 7))}
                className="w-full text-center text-3xl font-bold tracking-[0.3em] border-2 border-gray-200 rounded-2xl py-3 focus:border-[#4C6CAE] outline-none" />
              <button disabled={code.replace(/\D/g, "").length !== 6}
                className="w-full bg-[#5CB531] disabled:opacity-40 text-[#14306B] font-extrabold py-3 rounded-full">Continuer</button>
            </form>

            <form onSubmit={create} className="bg-white rounded-3xl p-7 shadow-xl space-y-4">
              <h2 className="text-xl font-extrabold text-[#14306B]">Créer une session</h2>
              <label className="block space-y-1">
                <span className="text-sm font-semibold text-gray-600">Titre de l'atelier</span>
                <input maxLength={MAX_TITLE_LEN} placeholder="Ex. : Gestes et postures — 10 décembre" value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
              </label>
              {error && <p className="text-sm text-red-600">{error}</p>}
              <button disabled={busy || !title.trim()} className="w-full bg-[#2E8534] disabled:opacity-40 text-white font-bold py-3 rounded-full">
                {busy ? "Création…" : "Créer et afficher le QR code"}
              </button>
            </form>
          </div>

          {mine.length > 0 && (
            <div className="mt-8 bg-white rounded-3xl p-6 shadow-xl">
              <h2 className="font-extrabold text-[#14306B] mb-3">Mes sessions</h2>
              <ul className="divide-y divide-gray-100">
                {mine.map((c) => (
                  <li key={c.code} className="flex items-center gap-3 py-3">
                    <span className="font-mono font-bold text-[#2E8534] shrink-0">{formatCode(c.code)}</span>
                    <span className="flex-1 min-w-0 truncate text-gray-700">{c.title}</span>
                    <Link href={`/avis/${c.code}/presenter`} className="text-sm font-semibold text-[#14306B] hover:underline shrink-0">Organiser</Link>
                    <button onClick={() => remove(c.code)} className="text-gray-300 hover:text-red-500 shrink-0" aria-label="Retirer">✕</button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mt-6 text-center text-sm text-white/70">
            <Link href="/avis/confidentialite" className="underline">Vos données</Link> · Perf360, une marque de COMDEV
          </p>
        </div>
      </div>
    </>
  );
}
