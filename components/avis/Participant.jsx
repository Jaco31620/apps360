"use client";
/*
 * Avis — formulaire participant (mobile, sans compte, une seule page), d'après
 * le questionnaire de la session : satisfaction (1-5), recommandation (0-10),
 * deux textes, questions ajoutées, accord de citation anonyme (non coché).
 * Une seule réponse par appareil (localStorage + contrainte en base → 409).
 * Habillage apps360 par défaut, ou la marque réglée par le super-admin.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { participantId, isDone, markDone } from "./storage";
import { FACES, MAX_TEXT_LEN, KEEP_MONTHS, formatCode, normalizeForm, labelOf, wordOf, hasText, thanksText, brandOf } from "@/lib/avis";

export default function Participant({ code }) {
  const [session, setSession] = useState(undefined); // undefined = chargement, null = introuvable
  const [loadErr, setLoadErr] = useState(false);
  const [done, setDone] = useState(false);
  const pid = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/avis/${code}?lite=1`, { cache: "no-store" });
      if (res.status === 404) return setSession(null);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return setLoadErr(true);
      setLoadErr(false);
      setSession({ ...d.session, form: normalizeForm(d.session.form) });
    } catch (e) { setLoadErr(true); }
  }, [code]);

  useEffect(() => {
    pid.current = participantId();
    setDone(isDone(code));
    load();
  }, [code, load]);

  // réponses fermées (ou en préparation) : on relit de temps en temps, page visible seulement
  useEffect(() => {
    if (!session || session.status === "open" || done) return;
    const t = setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => clearInterval(t);
  }, [session, done, load]);

  const send = async (body) => {
    try {
      const res = await fetch(`/api/avis/${code}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ participantId: pid.current, ...body }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok || d.done) { markDone(code); setDone(true); window.scrollTo({ top: 0 }); return null; }
      if (res.status === 403 || res.status === 400) await load(); // fermé, ou questionnaire modifié entre-temps
      return d.error || "Envoi impossible, réessayez.";
    } catch (err) { return "Envoi impossible, réessayez."; }
  };

  const brand = brandOf(session?.brand);
  if (session === undefined) {
    return <Shell brand={brand}>{loadErr ? <Card><p className="text-center">Connexion impossible. <button onClick={load} className="underline font-semibold">Réessayer</button></p></Card> : <p className="text-center text-white/80 pt-10">Chargement…</p>}</Shell>;
  }
  if (session === null) {
    return (
      <Shell brand={brand}>
        <Card>
          <div className="text-center">
            <h1 className="text-xl font-extrabold mb-2 text-[#14306B]">Session introuvable</h1>
            <p className="text-gray-600 mb-6">Le code {formatCode(code)} ne correspond à aucune session.</p>
            <Link href="/avis" className="inline-block bg-[var(--av-accent)] text-[var(--av-accent-ink)] font-bold px-6 py-3 rounded-full">Saisir un autre code</Link>
          </div>
        </Card>
      </Shell>
    );
  }

  if (done) {
    return (
      <Shell brand={brand}>
        <ThanksCard session={session} />
        <Footer brand={brand} />
      </Shell>
    );
  }

  if (session.status !== "open") {
    return (
      <Shell brand={brand}>
        <Card>
          <Head session={session} />
          <p className="text-center bg-[#E8EEF8] text-[#14306B] rounded-2xl py-5 px-4 font-semibold">
            {session.status === "draft" ? "📝 Le questionnaire n'est pas encore ouvert." : "🔒 Les réponses ne sont pas ouvertes pour le moment."}
          </p>
          <p className="text-center text-sm text-gray-500 mt-3">Cette page se mettra à jour dès leur ouverture.</p>
        </Card>
        <Footer brand={brand} />
      </Shell>
    );
  }

  return (
    <Shell brand={brand}>
      <AvisForm session={session} onSend={send} />
      <Footer brand={brand} />
    </Shell>
  );
}

function Head({ session }) {
  return (
    <>
      <p className="text-xs font-semibold uppercase tracking-wider text-[#4C6CAE] mb-1">Votre avis sur {wordOf(session.form).the}</p>
      <h1 className="text-2xl font-extrabold leading-tight mb-5 text-[#14306B] break-words">{session.title}</h1>
    </>
  );
}

/* Écran de remerciement (après l'envoi ; aussi montré dans l'aperçu). */
export function ThanksCard({ session, preview }) {
  const f = session.form;
  return (
    <Card>
      <Head session={session} />
      <div className="text-center bg-[#E8EEF8] rounded-2xl px-4 py-7">
        <p className="text-5xl mb-3">🙏</p>
        <p className="text-xl font-extrabold text-[#14306B]">Merci pour votre réponse !</p>
        <p className="text-gray-600 mt-2 whitespace-pre-line">{thanksText(f)}</p>
        {f.thanks.url && (
          <a href={f.thanks.url} target="_blank" rel="noopener noreferrer" tabIndex={preview ? -1 : undefined}
            className="inline-block mt-5 bg-[var(--av-accent)] text-[var(--av-accent-ink)] font-bold px-6 py-3 rounded-full break-all">
            {f.thanks.label || "Ouvrir le lien"} ↗
          </a>
        )}
      </div>
    </Card>
  );
}

/* Le questionnaire lui-même. onSend(body) → message d'erreur ou null.
 * preview : aperçu de l'organisateur (on peut cliquer, rien n'est envoyé ;
 * « Envoyer » montre l'écran de remerciement). */
export function AvisForm({ session, onSend, preview = false }) {
  const f = session.form;
  const [sat, setSat] = useState(null);
  const [rec, setRec] = useState(null);
  const [liked, setLiked] = useState("");
  const [improve, setImprove] = useState("");
  const [answers, setAnswers] = useState({});
  const [quoteOk, setQuoteOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);
  const [thanked, setThanked] = useState(false);

  const missingRequired = () => {
    if (f.sat.on && sat == null) return true;
    if (f.rec.on && rec == null) return true;
    return f.custom.some((c) => c.required && (answers[c.id] == null || answers[c.id] === ""));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (preview) { setThanked(true); return; }
    setTried(true);
    if (missingRequired() || busy) return;
    setBusy(true);
    setError("");
    const err = await onSend({ satisfaction: sat, recommend: rec, liked, improve, answers, quoteOk });
    setBusy(false);
    if (err) setError(err);
  };

  if (preview && thanked) {
    return (
      <div className="space-y-4">
        <ThanksCard session={session} preview />
        <button type="button" onClick={() => setThanked(false)} className="w-full text-white/80 underline text-sm">← Revenir au questionnaire</button>
      </div>
    );
  }

  let n = 0;
  const num = () => ++n;
  const setA = (id, v) => setAnswers((a) => ({ ...a, [id]: v }));
  const missing = (v) => tried && (v == null || v === "");
  return (
    <form onSubmit={submit} className="space-y-4">
      <Card>
        <Head session={session} />
        {f.sat.on && (
          <Question n={num()} label={labelOf(f, "sat")} error={missing(sat)}>
            <Faces value={sat} onChange={setSat} />
          </Question>
        )}
        {!f.sat.on && <p className="text-sm text-gray-500">Quelques questions, moins d'une minute. Réponses anonymes.</p>}
      </Card>

      {f.rec.on && (
        <Card>
          <Question n={num()} label={labelOf(f, "rec")} error={missing(rec)}>
            <div className={`grid grid-cols-6 gap-1.5 ${preview ? "" : "sm:grid-cols-11"}`} role="radiogroup" aria-label="Note de 0 à 10">
              {Array.from({ length: 11 }, (_, i) => (
                <button key={i} type="button" role="radio" aria-checked={rec === i} onClick={() => setRec(i)}
                  className={`h-12 rounded-xl text-lg font-extrabold border-2 transition-colors ${rec === i ? "bg-[#14306B] border-[#14306B] text-white" : "bg-white border-gray-200 text-[#14306B]"}`}>
                  {i}
                </button>
              ))}
            </div>
            <div className="flex justify-between text-xs text-gray-500 mt-1.5 px-0.5"><span>0 = pas du tout</span><span>10 = sans hésiter</span></div>
          </Question>
        </Card>
      )}

      {f.custom.filter((c) => c.type !== "text").length > 0 && (
        <Card>
          <div className="space-y-6">
            {f.custom.filter((c) => c.type !== "text").map((c) => (
              <Question key={c.id} n={num()} label={c.label || (preview ? "(intitulé à saisir)" : "")} optional={!c.required} error={c.required && missing(answers[c.id])}>
                <CustomInput q={c} value={answers[c.id]} onChange={(v) => setA(c.id, v)} />
              </Question>
            ))}
          </div>
        </Card>
      )}

      {hasText(f) && (
        <Card>
          <div className="space-y-5">
            {f.liked.on && <Question n={num()} label={labelOf(f, "liked")} optional><TextArea value={liked} onChange={setLiked} /></Question>}
            {f.improve.on && <Question n={num()} label={labelOf(f, "improve")} optional><TextArea value={improve} onChange={setImprove} /></Question>}
            {f.custom.filter((c) => c.type === "text").map((c) => (
              <Question key={c.id} n={num()} label={c.label || (preview ? "(intitulé à saisir)" : "")} optional={!c.required} error={c.required && missing(answers[c.id])}>
                <TextArea value={answers[c.id] || ""} onChange={(v) => setA(c.id, v)} />
              </Question>
            ))}
          </div>
          {f.quote && (
            <label className="flex items-start gap-3 mt-5 text-[15px] text-gray-700 cursor-pointer">
              <input type="checkbox" checked={quoteOk} onChange={(e) => setQuoteOk(e.target.checked)} className="mt-0.5 w-6 h-6 shrink-0 accent-[#14306B]" />
              <span>J'accepte que mon commentaire soit cité de façon anonyme.</span>
            </label>
          )}
        </Card>
      )}

      {error && <p className="text-center text-white font-semibold bg-red-600/90 rounded-2xl px-4 py-3">{error}</p>}
      {tried && missingRequired() && <p className="text-center text-white font-semibold">Merci de répondre aux questions obligatoires.</p>}
      <button disabled={busy}
        className="w-full bg-[var(--av-accent)] hover:brightness-95 disabled:opacity-50 text-[var(--av-accent-ink)] text-xl font-extrabold py-4 rounded-full shadow-lg transition">
        {busy ? "Envoi…" : "Envoyer mon avis"}
      </button>
      {preview && <p className="text-center text-xs text-white/70">Aperçu : rien n'est envoyé.</p>}
    </form>
  );
}

function Faces({ value, onChange }) {
  return (
    <>
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Note de 1 à 5">
        {FACES.map((x) => (
          <button key={x.v} type="button" role="radio" aria-checked={value === x.v} aria-label={x.label} onClick={() => onChange(x.v)}
            className={`flex flex-col items-center rounded-2xl py-2.5 border-2 transition-colors ${value === x.v ? "border-[var(--av-mark)] bg-[#E8EEF8]" : "border-gray-200 bg-white"}`}>
            <span className={`text-4xl leading-none transition-transform ${value === x.v ? "scale-110" : value ? "opacity-50" : ""}`}>{x.emoji}</span>
          </button>
        ))}
      </div>
      <p className={`text-center text-sm font-semibold mt-2 min-h-5 ${value ? "text-[#14306B]" : "text-gray-400"}`}>{value ? FACES[value - 1].label : "Touchez un visage"}</p>
    </>
  );
}

function CustomInput({ q, value, onChange }) {
  const pill = (on) => `rounded-2xl border-2 px-4 py-3 text-left font-semibold transition-colors ${on ? "border-[#14306B] bg-[#14306B] text-white" : "border-gray-200 bg-white text-[#14306B]"}`;
  if (q.type === "rating") return <Faces value={value ?? null} onChange={onChange} />;
  if (q.type === "yesno")
    return (
      <div className="grid grid-cols-2 gap-2" role="radiogroup">
        {[[true, "Oui"], [false, "Non"]].map(([v, l]) => (
          <button key={l} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`${pill(value === v)} text-center text-lg`}>{l}</button>
        ))}
      </div>
    );
  return (
    <div className="grid gap-2" role="radiogroup">
      {q.options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => onChange(value === o && !q.required ? null : o)} className={pill(value === o)}>{o}</button>
      ))}
    </div>
  );
}

function Question({ n, label, optional, error, children }) {
  return (
    <fieldset>
      <legend className="font-bold text-[17px] leading-snug mb-3 text-[#14306B]">
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[var(--av-mark)] text-[var(--av-mark-ink)] text-sm mr-2 align-[2px]">{n}</span>
        {label}{optional && <span className="font-normal text-gray-400 text-sm"> (facultatif)</span>}
      </legend>
      {children}
      {error && <p className="text-sm text-red-600 font-semibold mt-2">Merci de choisir une réponse.</p>}
    </fieldset>
  );
}

function TextArea({ value, onChange }) {
  return (
    <div>
      <textarea rows={3} maxLength={MAX_TEXT_LEN} value={value} onChange={(e) => onChange(e.target.value)}
        className="w-full text-base border-2 border-gray-200 rounded-2xl px-4 py-3 focus:border-[#4C6CAE] outline-none resize-y" />
      {value.length > MAX_TEXT_LEN - 200 && <p className="text-right text-xs text-gray-400">{value.length}/{MAX_TEXT_LEN}</p>}
    </div>
  );
}

function Card({ children }) {
  return <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-xl">{children}</div>;
}

export function Footer({ brand }) {
  return (
    <div className="text-center text-xs text-white/75 mt-6 leading-relaxed space-y-3">
      <p>
        Réponses anonymes : ni nom, ni e-mail. Conservées {KEEP_MONTHS} mois au plus.{" "}
        <Link href="/avis/confidentialite" className="underline">Vos données</Link>
      </p>
      {brand.footLogo && <a href="/" className="inline-block opacity-80 hover:opacity-100"><img src="/brand/apps360-logo-fond-sombre.svg" alt="apps360" className="h-5 w-auto mx-auto" /></a>}
    </div>
  );
}

export function Shell({ brand, children }) {
  return (
    <div className="min-h-screen bg-[#14306B] px-4 pt-6 pb-10" style={brand.vars}>
      <div className="max-w-lg mx-auto">
        {brand.logo && (
          <div className="flex justify-center mb-5">
            <span className="bg-white rounded-2xl px-4 py-2 shadow"><img src={brand.logo} alt={brand.label} className="h-8 w-auto" /></span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
