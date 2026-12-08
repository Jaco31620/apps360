"use client";
/*
 * Avis — formulaire participant (mobile, sans compte, une seule page) :
 * satisfaction (1-5), recommandation (0-10), deux textes facultatifs, accord
 * de citation anonyme (non coché). Une seule réponse par appareil (localStorage
 * + contrainte en base → 409).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { participantId, isDone, markDone } from "./storage";
import { FACES, MAX_TEXT_LEN, KEEP_MONTHS, formatCode } from "@/lib/avis";

const NAVY = "#14306B";

export default function Participant({ code }) {
  const [session, setSession] = useState(undefined); // undefined = chargement, null = introuvable
  const [loadErr, setLoadErr] = useState(false);
  const [done, setDone] = useState(false);
  const [sat, setSat] = useState(null);
  const [rec, setRec] = useState(null);
  const [liked, setLiked] = useState("");
  const [improve, setImprove] = useState("");
  const [quoteOk, setQuoteOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const pid = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/avis/${code}?lite=1`, { cache: "no-store" });
      if (res.status === 404) return setSession(null);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setLoadErr(true);
      setLoadErr(false);
      setSession(d.session);
    } catch (e) { setLoadErr(true); }
  }, [code]);

  useEffect(() => {
    pid.current = participantId();
    setDone(isDone(code));
    load();
  }, [code, load]);

  // envois fermés : on relit de temps en temps (réouverture), page visible seulement
  useEffect(() => {
    if (!session || session.status === "open" || done) return;
    const t = setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => clearInterval(t);
  }, [session, done, load]);

  const submit = async (e) => {
    e.preventDefault();
    setTried(true);
    if (sat == null || rec == null || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/avis/${code}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId: pid.current, satisfaction: sat, recommend: rec, liked, improve, quoteOk }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok || d.done) { markDone(code); setDone(true); window.scrollTo({ top: 0 }); return; }
      if (res.status === 403) await load();
      throw new Error(d.error || "Envoi impossible, réessayez.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (session === undefined) {
    return <Shell>{loadErr ? <Card><p className="text-center">Connexion impossible. <button onClick={load} className="underline font-semibold">Réessayer</button></p></Card> : <p className="text-center text-white/80 pt-10">Chargement…</p>}</Shell>;
  }
  if (session === null) {
    return (
      <Shell>
        <Card>
          <div className="text-center">
            <h1 className="text-xl font-extrabold mb-2" style={{ color: NAVY }}>Session introuvable</h1>
            <p className="text-gray-600 mb-6">Le code {formatCode(code)} ne correspond à aucun atelier.</p>
            <Link href="/avis" className="inline-block bg-[#2E8534] text-white font-bold px-6 py-3 rounded-full">Saisir un autre code</Link>
          </div>
        </Card>
      </Shell>
    );
  }

  const head = (
    <>
      <p className="text-xs font-semibold uppercase tracking-wider text-[#4C6CAE] mb-1">Votre avis sur l'atelier</p>
      <h1 className="text-2xl font-extrabold leading-tight mb-5" style={{ color: NAVY }}>{session.title}</h1>
    </>
  );

  if (done) {
    return (
      <Shell>
        <Card>
          {head}
          <div className="text-center bg-[#5CB531]/15 rounded-2xl px-4 py-7">
            <p className="text-5xl mb-3">🙏</p>
            <p className="text-xl font-extrabold" style={{ color: NAVY }}>Merci pour votre réponse !</p>
            <p className="text-gray-600 mt-2">Vos retours nous aident à améliorer nos ateliers.</p>
          </div>
        </Card>
        <Footer />
      </Shell>
    );
  }

  if (session.status !== "open") {
    return (
      <Shell>
        <Card>
          {head}
          <p className="text-center bg-[#E8EEF8] text-[#14306B] rounded-2xl py-5 px-4 font-semibold">🔒 Les réponses ne sont pas ouvertes pour le moment.</p>
          <p className="text-center text-sm text-gray-500 mt-3">Cette page se mettra à jour dès leur ouverture.</p>
        </Card>
        <Footer />
      </Shell>
    );
  }

  const missing = (v) => tried && v == null;
  return (
    <Shell>
      <form onSubmit={submit} className="space-y-4">
        <Card>
          {head}
          <Question n={1} label="Dans l'ensemble, êtes-vous satisfait(e) de l'atelier ?" error={missing(sat)}>
            <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Satisfaction">
              {FACES.map((f) => (
                <button key={f.v} type="button" role="radio" aria-checked={sat === f.v} aria-label={f.label} onClick={() => setSat(f.v)}
                  className={`flex flex-col items-center rounded-2xl py-2.5 border-2 transition-colors ${sat === f.v ? "border-[#2E8534] bg-[#5CB531]/15" : "border-gray-200 bg-white"}`}>
                  <span className={`text-4xl leading-none transition-transform ${sat === f.v ? "scale-110" : sat ? "opacity-50" : ""}`}>{f.emoji}</span>
                </button>
              ))}
            </div>
            <p className="text-center text-sm font-semibold mt-2 min-h-5" style={{ color: sat ? NAVY : "#9ca3af" }}>
              {sat ? FACES[sat - 1].label : "Touchez un visage"}
            </p>
          </Question>
        </Card>

        <Card>
          <Question n={2} label="Recommanderiez-vous cet atelier à un collègue ?" error={missing(rec)}>
            <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5" role="radiogroup" aria-label="Recommandation de 0 à 10">
              {Array.from({ length: 11 }, (_, i) => (
                <button key={i} type="button" role="radio" aria-checked={rec === i} onClick={() => setRec(i)}
                  className={`h-12 rounded-xl text-lg font-extrabold border-2 transition-colors ${rec === i ? "bg-[#14306B] border-[#14306B] text-white" : "bg-white border-gray-200 text-[#14306B]"}`}>
                  {i}
                </button>
              ))}
            </div>
            <div className="flex justify-between text-xs text-gray-500 mt-1.5 px-0.5">
              <span>0 = pas du tout</span><span>10 = sans hésiter</span>
            </div>
          </Question>
        </Card>

        <Card>
          <Question n={3} label="Ce que vous avez préféré, ou ce que vous allez refaire" optional>
            <TextArea value={liked} onChange={setLiked} placeholder="Un exercice, une idée, un conseil…" />
          </Question>
          <div className="h-5" />
          <Question n={4} label="Ce qui pourrait être amélioré" optional>
            <TextArea value={improve} onChange={setImprove} placeholder="Rythme, contenu, organisation…" />
          </Question>
          <label className="flex items-start gap-3 mt-5 text-[15px] text-gray-700 cursor-pointer">
            <input type="checkbox" checked={quoteOk} onChange={(e) => setQuoteOk(e.target.checked)} className="mt-0.5 w-6 h-6 shrink-0 accent-[#2E8534]" />
            <span>J'accepte que mon commentaire soit cité de façon anonyme.</span>
          </label>
        </Card>

        {error && <p className="text-center text-white font-semibold bg-red-600/90 rounded-2xl px-4 py-3">{error}</p>}
        {tried && (sat == null || rec == null) && <p className="text-center text-white font-semibold">Merci de répondre aux questions 1 et 2.</p>}
        <button disabled={busy}
          className="w-full bg-[#5CB531] hover:bg-[#53a32c] disabled:opacity-50 text-[#14306B] text-xl font-extrabold py-4 rounded-full shadow-lg transition-colors">
          {busy ? "Envoi…" : "Envoyer mon avis"}
        </button>
      </form>
      <Footer />
    </Shell>
  );
}

function Question({ n, label, optional, error, children }) {
  return (
    <fieldset>
      <legend className="font-bold text-[17px] leading-snug mb-3" style={{ color: NAVY }}>
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#2E8534] text-white text-sm mr-2 align-[2px]">{n}</span>
        {label}{optional && <span className="font-normal text-gray-400 text-sm"> (facultatif)</span>}
      </legend>
      {children}
      {error && <p className="text-sm text-red-600 font-semibold mt-2">Merci de choisir une réponse.</p>}
    </fieldset>
  );
}

function TextArea({ value, onChange, placeholder }) {
  return (
    <div>
      <textarea rows={3} maxLength={MAX_TEXT_LEN} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="w-full text-base border-2 border-gray-200 rounded-2xl px-4 py-3 focus:border-[#4C6CAE] outline-none resize-y" />
      {value.length > MAX_TEXT_LEN - 200 && <p className="text-right text-xs text-gray-400">{value.length}/{MAX_TEXT_LEN}</p>}
    </div>
  );
}

function Card({ children }) {
  return <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-xl">{children}</div>;
}

function Footer() {
  return (
    <p className="text-center text-xs text-white/75 mt-6 leading-relaxed">
      Réponses anonymes : ni nom, ni e-mail. Conservées {KEEP_MONTHS} mois après l'atelier.{" "}
      <Link href="/avis/confidentialite" className="underline">Vos données</Link>
    </p>
  );
}

function Shell({ children }) {
  return (
    <div className="min-h-screen bg-[#14306B] px-4 pt-6 pb-10">
      <div className="max-w-lg mx-auto">
        <div className="flex justify-center mb-5">
          <span className="bg-white rounded-2xl px-4 py-2 shadow"><img src="/brand/perf360/perf360-logo.png" alt="Perf360" className="h-8 w-auto" /></span>
        </div>
        {children}
      </div>
    </div>
  );
}
